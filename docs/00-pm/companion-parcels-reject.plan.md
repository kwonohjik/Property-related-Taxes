# 함께 양도 자산의 `parcels` — ⑫ 침묵 strip — 계획서

- 작성: 2026-12-24 · 상태: **대체됨 — Q-1에서 사용자가 b(지원) 선택(2026-12-24) → `companion-multi-parcel-support.plan.md`**
- 출발점: `parcel-non-land-api-reject.plan.md` 리뷰 LOW-2(「`companionAssets[].parcels`는 에러 없이 조용히 버려진다」) · 사용자 지시 「남은 것 1번 수정 계획서」
- 검증 깊이: L2(세액 불변 — 이미 버리던 값을 거부로 바꿈 · **API 직접 호출 전용**)

## 1. 결함

`companionAssetSchema`(`lib/api/transfer-tax-schema-companion.ts:67`)는 `z.object` 기본(strip)이고 `parcels` 키가 없다 ⇒ 함께 양도 둘째 이후 자산에 `parcels`를 실어 보내면 **오류 없이 지워지고** 자산 칸으로 계산된다(200). 보낸 사람은 다필지로 계산됐다고 믿는다.

- 화면 경로는 닿지 않는다: ⑤ 다필지 토글은 첫 자산만(`AssetSectionAcquisition.tsx` `isFirst`) · ⑧ A12가 함께 양도 자산의 다필지를 막는다(`transfer-tax-validate-acquisition.ts:478` — 사용자 결정 2026-09-02 「명시 차단」) · ④ 컴패니언 빌더는 `parcels`를 싣지 않는다.
- 다른 진입점은 이미 거부한다: 다건 route `refineMultiUnsupported`(`transfer-tax-schema-multi-refines.ts:71`) · 단건·주 자산의 비토지 `refineParcelLandOnly`(#4727). **컴패니언만 strip**으로 남았다.
- 선례(침묵 strip → 400): 특수관계인 가격 키 — 컴패니언 스키마가 키를 받아 두고 `refineRelatedPartyPrice`가 400(`transfer-tax-schema-related-party-price.ts:57-68`).

## 2. 실측 (route probe · mock 세율)

주 자산 토지 매매 2015 · 1억 / 함께 양도 토지 매매 2015 · 3억 · 각 양도가 5억(④ 본문 그대로).

| # | 요청 | 상태 | 결정세액 | 자산 행(취득가 · 양도차익) |
|---|---|---|---|---|
| B0 | 컴패니언 `parcels` 없음 | 200 | 184,770,000 | 1억 · 4억 / 3억 · 2억 |
| B1 | 컴패니언 `parcels` 1개(2005 · 5천만) 추가 | **200** | 184,770,000(같음) | 같음 — `parcels` 무시 |
| B2 | 컴패니언 `parcels: []` | 200 | 같음 | 같음 |

## 3. 결정 게이트

| Q | 쟁점 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 | 컴패니언 `parcels` | **a ⑫ 거부** — 컴패니언 스키마가 `parcels`를 받아 두고(형식 검사 없이 배열만) 1개 이상이면 400(path `companionAssets.i.parcels` · ⑧ A12와 같은 뜻의 문구). 빈 배열은 통과(엔진·단건과 같은 기준) · b 컴패니언 다필지 **지원**(⑫⑬⑭·`firstParcelAcqDate` 규약 — A12 결정 당시 「신규 기능 규모」로 보류한 것) · c 그대로 | a — A12 사용자 결정(명시 차단)과 같은 방향을 ⑫까지 맞춘다. 화면 사용자 영향 없음 |

## 4. 설계 (권장 a)

- ⑫ `companionAssetSchema`에 `parcels: z.array(z.unknown()).optional()` — 받기만 한다(엔진에 넘기지 않음: 컴패니언 빌더가 읽지 않는다 · 확인 필요 V-1).
- refine `refineCompanionNoParcels(companions, ctx)` — `addCompanionAcquisitionCauseRefines`(`transfer-tax-schema-companion-refines.ts:27`)에서 호출. 문구 상수는 ⑧ A12 문구와 뜻을 맞춘 API용(「함께 양도 자산은 다필지(여러 필지) 계산을 지원하지 않습니다 — 다필지 토지는 첫 번째 자산(주 자산)으로 보내세요」).
- ⑧ 변경 없음(A12 이미 차단).

## 5. V-n

| ID | 항목 | 상태 |
|---|---|---|
| V-1 | 컴패니언 스키마에 `parcels`를 받으면 함께 양도 빌더(`bundled-split-helpers.ts` 등)가 `...c` 스프레드로 엔진 입력에 싣는지 — 실으면 엔진 다필지 분기가 컴패니언에서 돌 수 있다(거부 refine이 먼저라 400이지만, 빈 배열 통과 시 스프레드 영향 확인) | ⏳ Do 첫 단계 grep + probe |

## 6. 테스트 계획

- CP-1: 컴패니언 `parcels` 1개 → 400(path · 문구) · 없으면 200 · 184,770,000
- CP-2: 컴패니언 `parcels: []` → 200 · 같은 세액
- CP-3: 주 자산 토지 다필지 + 컴패니언(필지 없음) → 200(기존 다필지 함께 양도 무변경)
- 뮤테이션: refine 제거 → CP-1
