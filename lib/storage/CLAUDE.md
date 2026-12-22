# lib/storage/ — 로컬 데이터 저장소

IndexedDB(Dexie.js) 기반 로컬 저장소. 향후 Supabase 도입 시 **데이터 폐기 후 새로 시작** (마이그레이션 코드 불필요).

## 파일 구조

```
constants.ts              # LOCAL_USER_ID 상수
types.ts                  # UserProfile · CalculationRecord · LocalTaxType
db.ts                     # Dexie v10 (userProfile·calculations·clients·캐시) + 복합 인덱스 4종
current-user.ts           # getCurrentUserId() — Supabase 교체 단일 지점
user-repository.ts        # createUserRepository(uid) 클로저 패턴
calculation-repository.ts # createCalculationRepository(uid)
title-generator.ts        # 세목별 자동 title 생성
foreign-history.ts        # 국외자산 부동산 양도세 — 제목·dedup 키·빈 폼 판정·세율 기준일의 대표(foreignAssets[0]) 추출 단일 소스
use-auto-save-calculation.ts  # 결과 화면 마운트 시 자동 저장 훅
dev-history-inbox.ts      # 이력 받은편지함(개발 서버 전용 · HISTORY_INBOX_DEV=1) — data/history-inbox/*.json을
dev-history-inbox-client.ts #   /history 진입 시 병합 가져오기 → done/ 이동. Playwright 등 다른 브라우저 계산을 사용자 브라우저 이력에 넣는 경로
migrations/
  reduction-reclassification.ts  # 기존 이력 재분류: 'unsold_housing' → 'new_99_3' 또는 'unsold_98_3'(계약일·취득일 분기) 또는 취득일이 §98의3 기간(엔진 상수 `UNSOLD_98_3_PERIOD_*`) 뒤이면 `unsold_housing_unresolved`(조문 미정 — ⑧이 막고 사용자가 재선택, 리뷰 Q-28), 'long_term_rental' → 'rental_97_3', 'new_housing' → 'new_99'
                                 # db.ts v4 upgrade에서 migrateReductionReclassification() 호출로 배선 완료
  nbl-sigungu-code-recovery.ts   # NBL 재촌 시·군·구 코드를 **저장된 이름 기준**으로 현행에 재정렬
                                 # db.ts v7 upgrade 배선. 코드는 체계 판별이 불가(11680이 구·신 양쪽에
                                 # 존재)해 이름이 진실의 원천 — 현행 테이블에 **정확히 1건** 매칭될
                                 # 때만 교체하고, 폐지·분할·동명 충돌은 손대지 않는다
```

## 핵심 규칙

- **`LOCAL_USER_ID` 상수 필수**: `constants.ts` import. 문자열 `"local-user"` 직접 사용 금지.
- **userId 필터 강제**: 모든 SELECT는 `where("userId").equals(uid)` — `getCurrentUserId()` 경유.
- **수정 vs 신규 구분**: `sessionStorage["editingCalculationId"]` 있으면 `update()` (덮어쓰기), 없으면 `save()` (신규).
- **자동 저장 시점**: 결과 화면 마운트 1회. `useAutoSaveCalculation` 훅 사용 — 직접 `save()` 호출 금지.
- **200건 상한**: `save()` 내부 자동 관리 (oldest 삭제).

## Dexie 복합 인덱스

```ts
calculations: "id, userId, taxType, createdAt,
  [userId+createdAt], [userId+taxType+createdAt], [userId+linkedCalculationId], [userId+clientId+createdAt]"
```

## 세목별 결과 화면에 자동 저장 통합

```ts
useAutoSaveCalculation({
  taxType: "transfer",
  inputData: formData as unknown as Record<string, unknown>,
  resultData: isResult ? (result as unknown as Record<string, unknown>) : null,
  taxLawVersion: formData.transferDate || new Date().toISOString().split("T")[0],
});
```

구현 완료: 6대 세목 전부 + 주식 양도세 (결과 화면 자동 저장 + 수동 `SaveButton`). 세목별 Calculator/Form/page에 동일 패턴 적용 (이력 dedup은 businessKey 기반 — `extractBusinessKey` / `saveOrUpdateByBusinessKey`, `business-key.ts`).

## resultData 구조 주의

`TransferAPIResult`는 `{ mode: "single", result: TransferTaxResult }` 구조(국외자산 부동산은 `{ mode: "foreign", result: ForeignRealEstateResult }` — 제목·키·요약은 `foreign-history.ts`·`lib/calc/transfer-foreign-history.ts`를 거친다. 국내 `assets[0]`·폼 양도일을 읽으면 안 된다). `totalTax`는 최상위가 아닌 `resultData.result.totalTax`. 이력 화면 추출 시 `mode`별 분기 필수.

## `/history` 라우트

- `proxy.ts` 보호 없음 (인증 불필요). Supabase 도입 시 `PROTECTED_ROUTES`에 재추가.
- 데이터 소스: `calculationRepository.list()` (IndexedDB). Server Action 미사용.
- 세목별 날짜 필드명: `transferDate`(양도세, top-level), `targetDate`(취득세), `deathDate`(상속세), `giftDate`(증여세), `targetDate`/`assessmentYear`(재산세·종부세), `transferDate`(주식 양도세 top-level — 분할 lot 모드는 `transferLots` 마지막 요소의 `transferDate`, `extractStockTransferDate` 헬퍼 사용).

## Supabase 전환 체크리스트

1. `current-user.ts`의 `getCurrentUserId()` → `auth.uid()` 반환으로 교체
2. `proxy.ts`에 `/history` 재추가
3. `HistoryClient` 데이터 소스 → Server Action으로 전환
4. 로컬 DB 폐기 안내 모달 (첫 로그인 시)
