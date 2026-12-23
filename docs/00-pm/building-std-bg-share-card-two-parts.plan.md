# 부담부증여 지분 카드(축 B 둘째 지분부터) · 건물(토지 제외) 취득시 기준시가 — 토지분 + 건물분 두 칸 · 계획서

- 버전: v1.1 (2026-12-23 — 구현 §8)
- 출처: [building-std-land-only-other-paths.plan.md](building-std-land-only-other-paths.plan.md) §10.2 V-1(PR-3에서 제외한 지분 카드) · 사용자 지시 「1번 V-1(지분 카드)부터 세액 영향을 재」 → 「이 방향으로 V-1 수정 계획서를 작성」
- 상태: **Q-1 (a) · Q-2 (a) — 사용자 결정 2026-12-23 「Q-1과 Q-2를 (a)·(a)로 진행」** · 구현 §8
- 세액 영향: **있다.** 저장 전 검사(⑧)를 통과한 채 결정세액이 약 986만원 달라진다(§1).

## 0. 한 줄 요약

축 B(지분 분할) 부담부증여의 둘째 지분부터는 「이 지분의 취득시 기준시가 (물건 전체)」 칸 하나로 받는다. 건물(토지 제외)이면 이 칸이 토지용 「단가 × 면적」 위젯이라 조회하면 **토지분만** 총액에 들어가고, ④는 그 총액을 건물 기준시가 자리에 통째로 보낸다. PR-3(#4655)이 자산 1에 한 것과 같이 지분 카드도 **토지 공시지가 + 건물 기준시가 + 읽기 전용 합계**로 바꾼다.

## 1. 실측 (2026-12-23 probe — 임시 vitest, 실행 후 삭제)

시료: 건물(토지 제외) 부담부증여 · 축 B 자산 1 60%(2015-01-01 취득 · PR-3 두 칸) + 지분 2 40%(2018-01-01 매매). 시가 10억 · 양도시 기준시가 8억 · 채무 4억. `__tests__/api/transfer.route.bg-axis-b-share-std-transfer.anchor.test.ts`의 `primary`·`share`·`form` 재료.
지분 2 취득시 기준시가: 정상 = 토지 2,500,000 × 100㎡ + 건물 1.5억 = **4억** · 조회 결과(토지분만) = **2.5억**.

| 평가 방식 | 정상 결정세액 | 토지분만 결정세액 | 차이 | 양도차익 (정상 → 토지분만) | ⑧ |
|---|---|---|---|---|---|
| 기준시가 평가(`sangjeungbeop_standard`) | 38,380,880 | 48,244,160 | +9,863,280 | 194,000,000 → 224,900,000 | 둘 다 통과 |
| 시가 + 환산(K-5 `converted`) | 38,747,504 | 48,553,328 | +9,805,824 | 195,200,000 → 225,920,000 | 둘 다 통과 |

- 지분 2의 ④ 본문: `burdenedGiftInfo.landStdPriceAtAcquisition: 0` · `buildingStdPriceAtAcquisition` = 지분 카드 총액(4억 / 2.5억) — 「단일 공시가격」 경로(`transfer-tax-api-burdened-gift.ts:481-487`).
- 재지 않음: 시가 + 매매사례가액·감정가액(개산공제 base) 모드 · 화면에서 조회 버튼을 실제로 누르는 확인(위젯 경로는 코드 판독).

## 2. 원인 (코드 확인)

| 층 | 위치 | 내용 |
|---|---|---|
| ⑤ | `BurdenedGiftTrancheBasisBlock.tsx:68-92` | 건물이면 `toPropertyKind("building")` = `building_non_residential`(`CompanionSaleModeBlock.tsx:120-128`) — `StandardPriceInput` 단가 × 면적 위젯 |
| ⑤ | `StandardPriceInput.tsx:187-199` | 조회 → ㎡당 값 저장 후 총액 = ㎡당 × 면적(토지분만) |
| ④ | `transfer-tax-api-burdened-gift.ts:481-487` | 건물은 총액을 `buildingStdPriceAtAcquisition`에 통째로 · 토지 0 |
| ⑧ | `transfer-tax-validate-bg.ts:199-202` | PR-3의 두 칸 검사가 `!shareCard`로 지분 카드를 뺀다 |
| 기록 | `CompanionAssetsSection.tsx:146` | `withBuildingStdTotals(base, patch)`의 `base`는 **지분 카드 원본**이다 — 원본은 `makeDefaultAsset` 기본값(`assetKind: "housing"` · `transferType: "regular"`, `calc-wizard-asset-factory.ts:100,552`)이라 건물·부담부증여 술어가 서지 않는다. 지분 카드에서는 합계를 다시 쓰지 않는다 |

병합(`mergePrimaryBasic` · `transfer-tax-api-helpers.ts:169-283`) 확인:
- 자산 1에서 가져오는 것: `assetKind` · `acquisitionArea` · `transferArea` · `areaScenario` · `transferType` · 양도시 총액·㎡당 값(부담부증여 지분, `:182-185`) · `bgGiftBuildingStdPriceAtTransfer` 등.
- 지분 카드 자기 값: `acquisitionDate` · `standardPriceAtAcq` · `standardPricePerSqmAtAcq` · `buildingStandardPriceAtAcq` · `selfOwns`(기본 `"both"`) · `hasSeperateLandAcquisitionDate`.
- ⇒ 병합 자산에서 `buildingStdBgTwoPartsApplies`가 선다(건물 · 부담부증여 · 양쪽 소유 · 같은 날). 지분 카드 자기 `buildingStandardPriceAtAcq`를 그대로 쓸 수 있다.

## 3. 변경 (PR 1개)

1. ⑤ `BurdenedGiftTrancheBasisBlock` — `needsStd ∧ buildingStdBgTwoPartsApplies(merged)`이면 `StandardPriceInput` 대신:
   - `LandPriceLookupField`(㎡당 · 기준일 = **지분 카드 취득일** · 면적 = 병합 면적 · testid `share-land-std-acq` / `-persqm`)
   - `AcqBuildingStdField variant="bundled"`(asset = 병합 자산 — `acquisitionDate`·`assetId`가 지분 카드 값)
   - `BuildingStdTwoPartsTotal`(읽기 전용 · `expected = buildingAcqStdExpected(merged)` · testid `share-std-total-acq`)
   - 합계 기록: 이 카드의 `onChange`가 `withBuildingStdTotals(merged, patch)`를 거쳐 부른다(같은 사용자 이벤트 안 · useEffect 미러링 아님). 패치는 취득시 키만 닿으므로 양도시 총액은 쓰지 않는다.
   - 그 밖(주택·토지·상가·재개발)은 지금 위젯 그대로.
2. ⑧ `transfer-tax-validate-bg.ts`
   - 지분 카드 건물 두 칸: `shareCard ∧ buildingStdBgTwoPartsApplies(asset) ∧ needsBgAcqStdPriceInput(asset, true)`이면 `buildingStdAcqPartsError`(취득시 절반만 — 양도시 칸은 자산 1의 것이고 자산 1이 자기 검사를 받는다).
   - K-5 총액 검사(`:474-489`)는 이 경로에서 **취득시 절반만** 건너뛴다(빈 총액 대신 빠진 부분 칸을 지목 · 양도시 「자산 1 카드」 안내는 유지).
3. ④·⑫·엔진 변경 없음 — 총액 = 토지분 + 건물분이면 「단일 공시가격」 sum이 맞다(PR-3과 같은 구조).

## 4. 사용자 결정

- **Q-1 옛 저장값**(건물분이 비어 있고 총액만 있는 지분 카드)
  - **(a) 추천** ⑧이 막는다(건물분 칸 지목) — PR-3 Q-4 a와 같다. 토지분만일 수 있는 값을 구별할 방법이 없다.
  - (b) 총액이 있으면 통과 — 결함 값이 그대로 계산된다.
- **Q-2 자산 1 면적을 나중에 고칠 때**(지분 카드 합계의 토지분 = 지분 ㎡당 × **자산 1 면적**)
  - **(a) 추천** 지분 카드 합계를 따라 고치지 않는다 — ⑧ 「합계가 토지분 + 건물분과 다릅니다」가 그 지분의 건물분 칸을 지목하고, 칸을 다시 입력하면 다시 쓴다. 다른 카드에 쓰는 파생 기록을 만들지 않는다.
  - (b) 자산 1 면적 패치 때 모든 지분 카드 합계도 다시 쓴다 — `updateAsset`이 카드 경계를 넘는 쓰기를 갖게 된다.

## 5. 검증 계획

- anchor(수정 전 실패 확인):
  - route 결정세액 — §1 표 두 모드를 고정(정상 38,380,880 · 38,747,504). 토지분만(건물분 빈칸) → ⑧ `buildingStandardPriceAtAcq` · 지분 카드 라벨.
  - DOM — 지분 카드에 세 칸 · 조회 대신 ㎡당 입력 → `onChange` 패치에 `standardPriceAtAcq` = 토지분 + 건물분 · 주택 지분은 종전 위젯.
- 뮤테이션: ⑧ 지분 분기 제거 · `withBuildingStdTotals` 대신 원 패치 · 술어를 원본 자산으로 · K-5 건너뜀 제거.
- E2E 1건: 축 B 부담부증여 건물 · 지분 2 카드에 ㎡당·건물분 입력 → 합계 표시 · 저장값.
- 기존 시료: 지분 카드에 건물 총액만 넣은 시료가 ⑧에 막힌다(Q-1 a). PR-3 때 `__tests__/api` 7파일이 pre-push에서 처음 잡혔다 — 이번에는 `__tests__/calc`·`components`·`api`·BG E2E를 Do 단계에서 함께 돌린다. 조정은 같은 합의 부분 값(세액 불변).

## 6. 확인 필요

- V-1a: ✅ 측정(2026-12-23) — K-6·K-7 토지분만 총액 63,418,928 vs 정상 63,189,104(+229,824). #4668 뒤 ⑧이 막는다(`building-std-land-only-other-paths.plan.md` §12).
- V-1b: `AcqBuildingStdField` 계산기 prefill의 연면적(`buildingFloorArea`)은 병합하지 않는 값이라 지분 카드에서 비어 있다 — 모달 안에서 입력. 병합 대상에 넣을지는 이 PR 범위 밖.
- V-1c: `transfer-tax-validate-bg.ts`는 771줄 — 이 변경(+10줄 안팎)으로 800 미만. 분리하지 않는다(파일 크기 정책 트리거 800).
- V-1d: 지분 카드가 「토지·건물 취득일 다름」·소유자 분리를 따로 켤 수 있는지 — 켤 수 있으면 술어가 거른다(`isSeparateAcquisition`·`effectiveSelfOwns`). 화면 경로는 확인하지 않았다.

## 7. 검증 기록

- 2026-12-23 probe(§1) — `__tests__/api/_probe-v1.test.ts`(실행 후 삭제). 인용 줄 번호는 이 날 master(ff291806c)에서 직접 확인.

## 8. 구현 (2026-12-23)

| 파일 | 변경 |
|---|---|
| `components/calc/transfer/BurdenedGiftTrancheBasisBlock.tsx` | `needsStd ∧ buildingStdBgTwoPartsApplies(merged)` → 토지 ㎡당(`share-land-std-acq`) · `AcqBuildingStdField variant="bundled"`(병합 자산) · 읽기 전용 합계(`share-std-total-acq`). 세 칸의 `onChange`는 `withBuildingStdTotals(merged, patch)`를 거친다. 면적은 자산 1 값이라 이 카드에서 바꾸지 않는다(`onAreaChange` 없음) |
| `lib/calc/transfer-tax-validate-bg.ts` | `bgShareBuildingParts`(지분 카드 ∧ 두 칸 술어) — `needsBgAcqStdPriceInput(asset, true)`면 `buildingStdAcqPartsError`(취득시만). K-5 총액 검사의 취득시 절반을 이 경로에서 건너뛴다 |
| `lib/calc/building-std-two-parts.ts` | `buildingStdAcqPartsError`에 `areaWhere`(기본 「① 기본정보」) — 지분 카드는 「자산 1 ① 기본정보」(지분 카드에는 ①이 없다) |

### 8.1 검증

- route anchor `__tests__/api/transfer.route.bg-axis-b-share-building-two-parts.anchor.test.ts` 4건(B1 결정세액 38,380,880 · 38,747,504 · B2 옛 총액 ⑧ · B3 ㎡당 빈칸·K-5 빈 총액·자산 1 면적 변경 어긋남 ⑧ · B4 범위 밖). 수정 전 ⑧로 B2·B3 실패.
- DOM anchor `__tests__/components/bg-share-card-building-std-parts.anchor.test.tsx` 4건(S1 세 칸 · S2 원본 자산이 주택 기본값이어도 같은 패치에 합계 · S3 옛 총액 「—」 · S4 주택 종전 칸). 수정 전 3건 실패.
- 뮤테이션 4건 catch: ⑧ 지분 분기 제거 · K-5 건너뜀 제거(B3 빈 총액만 잡는다) · 합계 기록 제거 · 술어를 원본 자산으로.
- E2E `e2e/bg-axis-b-share-building-std-parts.spec.ts` SBE-1(화면 입력 → 합계 400,000,000 · 결정세액 38,380,880). 기존 축 B 부담부증여 E2E 112건 통과.
- 기존 시료 조정(Q-1 a로 막히는 건물 지분 카드 총액만 시료 — 같은 합의 부분 값 · 세액 불변): `transfer.route.bg-axis-b-share-own-acquisition-other-kinds` · `…bg-axis-b-share-std-transfer`. 문구 시료 `…bg-axis-b-share-card-wording` SW-1 건물은 빈 칸 지목이 ㎡당 칸 · 「자산 1 ① 기본정보」로 바뀜(「② 양도정보」 없음 단언 유지).
- 브라우저 수동 확인(조회 버튼 실제 클릭) 안 함 — SBE-1이 화면 입력 → 계산 결정세액을 고정.

