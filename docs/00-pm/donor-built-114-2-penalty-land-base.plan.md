# 「건물(토지 제외)」 신축 자산 — 소득세법 §114조의2 가산세 기준에 부수토지가 들어감 (본인 신축 · 이월과세 증여자 신축) · 수정 계획서

- 상태: **사용자 결정 2026-12-24 모두 권장안 · 구현 §14 · §15** (PR-1 본인 신축 §14 · 리뷰 반영 §14.7 / PR-2 이월과세 증여자 신축 §15 · 리뷰 반영 §15.7 — PR-1 위에 쌓은 별도 PR)
- 버전: v1.1 (v1.0 검토 반영 — §13 「검토 반영(v1.1)」)
- 날짜: 2026-12-24
- 사용자 지시: 「수정계획서 작성해」 — V-10 리뷰 후속(§13.7 (2))에서 확인만 하고 고치지 않은 결함을 이 계획서로 따로 다룬다.
- 근거 문서
  - `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md`(#4735로 master에 들어옴) §13.7 (2) — 증여자 신축 건물의 가산세 기준에 토지분이 들어간다는 기록. 그 PR의 anchor `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts:11` 머리 주석이 가산세 15,625,000 · 14,705,882를 「현행 동작을 고정한 값이지 법령상 검증된 값이 아니다」라고 밝힌다.
  - `docs/00-pm/building-std-total-land-only.plan.md` — F-2: 「건물(토지 제외)」 자산(양쪽 소유·같은 날)의 기준시가 = 토지분(가목) + 건물분(나목). 사용자 결정 2026-12-23 Q-1 a.
  - `docs/00-pm/carryover-donor-built-114-2.plan.md` — D4 「건물 부분에만 적용(토지분 제외)」(:24) · 이월과세 일체 주택 산식(Q-2 · Q-6 b). 단 :110 표는 「건물 단독이라 토지 없음」을 전제로 썼다.
  - `docs/00-pm/self-built-housing-building-base-114-2.plan.md` — 본인 신축 일체 주택 Q-1 「건물분만」(:6 · :630, 사용자 확정·재론 금지). 단 :44 · :61 · :266은 「building = 토지 없는 건물 단독」을 전제로 썼다.
  - `docs/00-pm/gb-card-built-penalty-114-2.plan.md:58` — 같은 전제(「building 동일(건물 단독은 정상)」).
- 인용 기준: v1.0은 origin/master `802493714`에서 썼다. v1.1 기준은 origin/master **`6c22bebcb`**(#4734 · #4736 · #4735 머지 — `802493714`보다 3커밋 앞). 소스는 고치지 않았다.
  - 두 커밋 사이에 바뀐 파일 중 이 문서가 인용하는 것은 `lib/calc/building-std-two-parts.ts` · `app/api/calc/transfer/bundled-route.ts` · `lib/calc/transfer-tax-validate-asset.ts` · `components/calc/transfer/CompanionSaleModeBlock.tsx` 넷이다(`git diff --name-only 802493714 origin/master`). `building-std-two-parts.ts`의 인용 줄은 `git show origin/master:`로 다시 열어 고쳤다(:1-13 · :47-50 같음 · STALE 검사 줄 정정 §4.3). 나머지 file:line(엔진 · `lib/api/**` · scope · ④ · ⑤ · ⑧ · ⑬⑭)은 두 커밋에서 같다(`git diff --stat`).
  - probe는 워크트리 코드(`802493714`)에서 돌렸다. probe 경로 파일 중 바뀐 것은 `building-std-two-parts.ts`의 비매매 술어뿐이고, 매매 술어 `buildingStdTwoPartsApplies`(:38-46)는 같다.
- 실측 방법: 화면 폼 → ⑧ `validateStepDetailed`/`collectStepIssues` → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer`. 세율은 `makeMockRates`(mock). 본인 신축은 기존 픽스처 `__tests__/calc/_self-built-housing-fixture.ts`(`sbForm`·`calc`·`bundledForm`)를 썼다. 임시 probe 1개(`__tests__/calc/zz-probe-d2plan-penalty.test.ts`, 12건)는 돌린 뒤 지웠다(§12).
- 세액 영향: **있다.** 바뀌는 것은 §114조의2 가산세와 그에 붙는 지방소득세뿐이다. 양도차익과 가산세 전 결정세액은 그대로다(§1 표의 결정세액 열이 같은 값).

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 「건물(토지 제외)」 자산(양쪽 소유·같은 날·분리 계산 아님)의 §114조의2 기준에서 부수토지를 뺄지 | **(a)** 뺀다(건물분만) — 사용자 확정 해석 D4·Q-1을 이 자산에 적용하는 것. 정면 해석례는 확인 필요(V-1) |
| Q-2 | 건물분 기준 산식 | **(a)** 일체 주택 산식 재사용(S_b 법정 서열 × 취득 당시 건물분 ÷ 양도 당시 건물분 · 감정은 건물 감정가액 → 없으면 총액 × N ÷ (L+N)) |
| Q-3 | 본인 신축 건물의 ⑤ 입력 카드 | **(a)** ③에 이미 있는 부분 칸은 다시 그리지 않고 구분 기재·감정 건물분 칸만 보인다 |
| Q-4 | 증여자 취득 당시 토지·건물 구분 입력 | **(a)** 기존 이월과세 칸 3개 재사용 · ⑧이 「토지분 + 건물분 = 증여자 취득 당시 기준시가」를 요구 |
| Q-5 | 증여자 신축 건물의 양도 당시 정합 | **(b)** 잠정 — 별도 정합 검사 없이 일체 주택과 같은 비례 안분(V-10 Q-4 (a) 「§2.B-3은 별건」을 앞당기지 않음) · v1.1에서 (a) → (b)로 바꿈 |
| Q-6 | 증축 | **(a)** 현행 유지(기준시가 비례에서는 같은 값) · 구분 기재 시 차이는 한계로 기록 |
| Q-7 | 직접 API 호출에서 건물분 입력이 없을 때 | **(a)** 건물은 엔진이 던지지 않는다(종전 값) — 화면 경로는 ④·⑧이 보장 |
| Q-8 | PR 나눔 | **(a)** PR-1 본인 신축 → PR-2 증여자 신축 · PR-2 선행 조건(#4735 머지)은 **충족**(2026-12-24 머지) |

공통 관례(다시 묻지 않음): 총액 필드는 `withBuildingStdTotals`가 부분 값의 합으로 쓴다(F-2 · useEffect 미러링 아님). `lib/calc/building-std-two-parts.ts`는 고치지 않는다. scope 모듈도 그 파일을 새로 import하지 않는 것이 기본안이다(§4.3 · §4.4 · R-5 — 이미 같은 순환 묶음 안에 있다). `lib/tax-engine/transfer-tax-finalize.ts`(739줄)는 고치지 않는다.

## 0. 한 줄 요약

「건물(토지 제외)」은 §99①1호 나목의 공시 범위를 뜻할 뿐 토지가 없다는 뜻이 아니다(U-12 · `components/calc/transfer/asset-sections/AssetAreaSection.tsx:97-103`, `:320-326`). 양쪽을 본인이 갖고 같은 날 취득한 이 자산은 F-2로 기준시가 = 토지분 + 건물분이 되었다(`lib/calc/building-std-two-parts.ts:1-13`). 그런데 §114조의2 가산세 기준을 정하는 엔진 두 곳이 이 자산을 「건물 단독 = 전체가 건물분」으로 본다. 그래서 환산취득가액·감정가액 **총액(토지 포함)**의 5%가 붙는다. 같은 숫자를 일체 주택으로 넣으면 이미 건물분만 기준으로 쓴다(본인 신축 확정 Q-1 · 이월과세 D4).

## 1. 결함과 현상 (실측 — master `802493714`)

### 1.1 본인 신축 「건물(토지 제외)」 — 단건

시료 S: 매매 · 본인 신축 2022-01-10 · 양도 2026-03-01 · 양도가 10억 · 100㎡ · 환산.
- 취득 당시: ㎡당 100만(토지분 1억) + 건물 6천만 → 총액 160,000,000
- 양도 당시: ㎡당 240만(토지분 2.4억) + 건물 1.6억 → 총액 400,000,000
- `buildingStdTwoPartsApplies` = true, ⑧ 이슈 0건, ④ 본문 `propertyType: "building"` · `standardPriceAtAcquisition` 160,000,000 · `standardPriceAtTransfer` 400,000,000 · **`selfBuiltHousing` 키 없음**(`selfBuiltHousingScope` = null).

| # | 경우 | 가산세 기준 | 가산세 | 결정세액(가산세 전) | totalTax |
|---|---|---|---|---|---|
| S1 | 현행 — 건물(토지 제외), 환산 | **400,000,000** (= 10억 × 1.6억 ÷ 4억 · 토지 포함) | **20,000,000** | 192,995,280 | 234,294,808 |
| S2 | 같은 숫자를 일체 주택으로(대조) | **150,000,000** | **7,500,000** | 192,995,280 | 220,544,808 |
| S3b | 건물, 계약서 구분 기재(토지 7억 · 건물 3억 · `saleSplitMode: "actual"`) | 400,000,000 | 20,000,000 | 192,995,280 | 234,294,808 |
| S3h | 같은 구분 기재를 일체 주택으로(대조) | **112,500,000** | 5,625,000 | 192,995,280 | 218,482,308 |
| S4 | 건물, 증축(증축 부분 취득 당시 기준시가 1,500만 · 100㎡) | 37,500,000 | 1,875,000 | 192,995,280 | 214,357,308 |
| S5 | 건물, 실지거래가 3억(대조) | 0 | 0 | 233,490,000 | 256,839,000 |
| S6b | 건물, 감정가액 3억 | **300,000,000** (토지 포함 감정 총액) | **15,000,000** | 231,635,280 | 271,298,808 |
| S6h | 같은 감정을 일체 주택으로 · 건물 감정 구분 없음(대조) | **112,500,000** (= 3억 × 6천만 ÷ 1.6억) | 5,625,000 | 231,635,280 | 260,986,308 |

- S2 echo `housingSplit`: acquisitionLand 100,000,000 · acquisitionBuilding 60,000,000 · transferLand 240,000,000 · transferBuilding 160,000,000 · saleBuilding 400,000,000 → 400,000,000 × 6천만 ÷ 1.6억 = 150,000,000.
- S3b: 건물 비분리 단건은 ④가 구분 기재 가액을 싣지 않았다(본문에 `landTransferPrice`·`buildingTransferPrice` 없음). S3h echo saleBuilding 300,000,000.
- S4: 건물 증축은 `양도가 × 증축 기준시가 ÷ 자산 전체 분모`(10억 × 1,500만 ÷ 4억)다. 기준시가 비례로 나누면 건물분 산식(S_b 4억 × 1,500만 ÷ 1.6억)과 같은 37,500,000이다. 구분 기재(건물 3억)라면 3억 × 1,500만 ÷ 1.6억 = 28,125,000 — **산술값, probe로 돌리지 않음**.
- E: S1 본문에 `selfBuiltHousing`을 붙여 route에 보내면 400 — ⑫ 「일체 주택의 건물분 가산세 입력은 주택에만 보낼 수 있습니다 — 건물 단독은 전체가 건물분이라 필요 없습니다」.

### 1.2 본인 신축 「건물(토지 제외)」 — 함께 양도 두 번째 자산

픽스처 `bundledForm`(양도 2024-03-01 · 계약 총액 10억 · 첫 자산 주택) 두 번째 자산을 건물(토지 제외)로 바꿈: 취득 당시 토지 1억 + 건물 6천만 = 1.6억, 양도 당시 토지 6억 + 건물 4억 = 10억.

| # | 두 번째 자산 | 그 자산 가산세 기준 / 가산세 | 결정세액 | totalTax |
|---|---|---|---|---|
| C1 | 건물(토지 제외) — ⑧ 0건 · 컴패니언 본문 `selfBuiltHousing` 없음 | **80,000,000 / 4,000,000** | 302,874,000 | 337,561,400 |
| C1h | 같은 숫자를 일체 주택으로(대조) | **30,000,000 / 1,500,000** | 302,874,000 | 334,811,400 |

- C1h는 ⑧ 이슈 1건(「같은 날 양도하는 주택이 2채 함께양도로 묶여 있습니다」 §154⑨)이 있지만 가산세와 무관한 대조값이다. route는 200.

### 1.3 이월과세(증여) 증여자 신축 「건물(토지 제외)」

시료(V-10 계획서와 같다): 증여 등기 2024-05-01 · 증여자 취득·신축 2022-01-10 · 일반 환산(증여자 취득 당시 기준시가 2억 · 환산 분모 3억 4천만) · 100㎡ · 양도 당시 ㎡당 300만(토지분 3억) + 건물 4천만 · 양도 2026-02-16.

| # | 경우 | 가산세 기준 | 가산세 | 결정세액 | totalTax |
|---|---|---|---|---|---|
| D1 | 토지(2020-06-01 매수 1억)와 함께 양도 · 안분 · 계약 총액 10억 · 키 340M(`802493714`에서 총액 칸에 직접 입력 · ⑧ 통과) | 312,500,000 (= 531,250,000 × 2억 ÷ 3.4억) | **15,625,000** | 184,604,100 | 220,252,010 |
| D2 | 단건 · 양도가 531,250,000 | 312,500,000 | **15,625,000** | 53,487,400 | 76,023,640 |
| D2b | D2에서 양도 당시 부분 칸을 비움 | 312,500,000 | 15,625,000 | 53,487,400 | 76,023,640 |

- D1 안분 양도가액 531,250,000 / 468,750,000. 결정세액·가산세·totalTax가 #4735 anchor DB1 기대값과 같다.
- v1.1: #4735가 머지되어 master(`6c22bebcb`)에서는 이 자산의 키를 판매 블록 부분 칸(㎡당 300만 · 건물 4천만)으로 받는다. master의 anchor DB1(`__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts:100-108`)이 이 부분 칸 경로로 `[531_250_000, 184_604_100, 15_625_000, 220_252_010]`을 단언하고, #4735 머지 때 필수 체크 「CI 통과」가 SUCCESS였다(`gh pr view 4735 --json statusCheckRollup`). 이 워크트리(`802493714`)에서는 그 경로를 돌릴 수 없어 직접 재지는 않았다 — PR-2 착수 때 master에서 다시 잰다.
- D2 ④ 본문 `carryoverTaxation.donorBuilt` 키 = `buildingType`, `constructionDate`뿐(건물분 입력 `housing` 없음). echo `donorBuiltPenalty` = `{ applied: true, base: 312,500,000, penalty: 15,625,000 }`.
- D2b: 양도 당시 부분 칸은 지금 증여자 신축 건물 가산세에 쓰이지 않는다.
- **D2h (v1.1 실측)**: D2의 ④ 본문에 `carryoverTaxation.donorBuilt.housing`(취득 당시 ㎡당 170만 × 100㎡ · 건물 3천만 · 양도 당시 토지 3억 · 건물 4천만)을 덧붙여 route에 보냈다 → **200**, echo `{ applied: true, base: 312,500,000, penalty: 15,625,000 }` · 결정세액 53,487,400 · totalTax 76,023,640 — D2와 같고 echo에 `housingSplit`이 없다. ⑫가 건물의 `housing`을 이미 받고, 엔진(`transfer-tax-carryover-donor-penalty.ts:225` `propertyType === "housing"` 분기)이 조용히 무시한다(§2.3).

**D3 — 건물분 기준(가설 입력 · helper 실측).** 이 시료에는 증여자 취득 당시 토지·건물 구분이 없다. 그래서 가설 값(토지 1.7억 + 건물 3천만 = 2억)을 넣고 일체 주택 `housingBase`와 같은 helper(`resolveTransferPriceSplit` · `apportionByStdPrice` · `calculateEstimatedAcquisitionPrice`)로 쟀다.

| 양도가 S | S_b(기준시가 비례) | 취득 당시 건물분 | 양도 당시 건물분 | 건물분 기준 / 가산세 | 현행(토지 포함) 기준 / 가산세 |
|---|---|---|---|---|---|
| 531,250,000 | 62,500,000 | 30,000,000 | 40,000,000 | **46,875,000 / 2,343,750** | 312,500,000 / 15,625,000 |
| 1,000,000,000 | 117,647,059 | 30,000,000 | 40,000,000 | **88,235,294 / 4,411,764** | 588,235,294 / 29,411,764 |

- 두 경우 모두 `S × 취득 당시 건물분 ÷ 양도 당시 총액`(46,875,000 · 88,235,294)과 같았다.
- `apportionByStdPrice(H, L, N).building`은 H = L + N이면 N 그대로다: (1.6억, 1억, 6천만) → 60,000,000. H ≠ L + N이면 비례로 나뉜다: (2억, 1.5억, 3천만) → 33,333,334(N 3천만이 아니다) — Q-4·Q-5의 근거.
- ⚠ D3의 수치는 가설 입력의 결과다. 실제 건물분 가산세는 증여자 취득 당시 구분 값이 있어야 정해진다.

### 1.4 변형별 현황

| 변형 | 지금 가산세 기준 | 근거 |
|---|---|---|
| 일체 주택 본인 신축 | 건물분 | `lib/tax-engine/transfer-tax-self-built-housing-penalty.ts:196-292` · S2 |
| 일체 주택 증여자 신축 | 건물분 | `lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:126-178`(`housingBase`) · `:225-229` |
| 분리 계산(토지 취득일 다름·소유자 분리·파트 이월과세) | 건물 파트 | `lib/tax-engine/transfer-tax-finalize.ts:351`(`resolveSplitBuildingPenaltyAxis`) |
| 건물(토지 제외) · **건물만 소유**(`selfOwns: "building_only"` = 소유자 분리) · 본인 신축 환산 | 건물 파트 — 실측 **150,000,000 / 7,500,000** | v1.1 probe: S1에 `selfOwns: "building_only"`만 더함 → `buildingStdTwoPartsApplies` false · `isSplitPayloadActive` true · ⑧ 0건 · 200 · 본문 `landAcquisitionDate` 2022-01-10 · `selfBuiltHousing` 없음 · 결정세액 65,880,720 · totalTax 80,718,792. 위 「분리 계산」 행의 한 경우다 |
| 일반건물(GB) 본인·증여자 신축 | 건물 카드만 | `app/api/calc/transfer/general-building-route-cards.ts:230-243` — 토지 카드 `isSelfBuilt: false`, `penaltyAxis`는 건물 카드만. 숫자로는 재지 않음(V-4) |
| 상가(CB)·오피스텔 | 신축 칸 없음 | `lib/calc/self-built-scope.ts:28-30` · `lib/calc/donor-built-scope.ts:30` · 메모리 「상업용 건물·오피스텔 신축 §114의2(V-1)=완료 처리 · 화면 신축 칸 없음 유지」 → **재제안 금지** |
| **건물(토지 제외) · 양쪽 소유 · 같은 날 · 본인 신축(환산·감정)** | **자산 전체(토지 포함)** | **결함** — S1 · S6b · C1 |
| **건물(토지 제외) · 이월과세 증여자 신축** | **자산 전체(토지 포함)** | **결함** — D1 · D2 |
| 건물(토지 제외) 증축(본인·증여자) | `양도가 × 증축 기준시가 ÷ 자산 전체 분모` | 기준시가 비례면 건물분 산식과 같은 값(S4) · 구분 기재 시에만 다름 |
| 건물(토지 제외) 부담부증여 K-5/K-7 신축 | 재지 않음 | ④가 총액을 건물 자리에 토지 0으로 보낸다(`building-std-two-parts.ts:47-50` 주석) — 범위 밖 §10 · V-5 |

## 2. 원인 (file:line — `802493714`)

### 2.1 본인 신축 — 엔진 축이 주택만 연다

- `lib/tax-engine/transfer-tax-finalize.ts:351` 분리 계산 건물 파트 축 → `:354` `selfBuiltAxis = resolveSelfBuiltHousingPenaltyAxis(effectiveInput, …)` → `:355` 축이 없으면 `:356-360` 감정가액 총액(`appraisalValue`) 또는 `effectiveEstimatedBase`(자산 전체 환산취득가액)가 기준.
- 축 leaf `lib/tax-engine/transfer-tax-self-built-housing-penalty.ts:71-73` `unreachableReason`: `propertyType !== "housing"`이면 「건물 단독은 전체가 건물분이라 필요 없습니다」. 같은 사유로 입력을 거부한다(`assertSelfBuiltHousingInput` `:101-102`). 산식(`:196-292`)은 일체 주택 전용 표현이지만 계산은 H·L·N만 쓴다.
- 손실 조기반환 `lib/tax-engine/transfer-tax-loss-return.ts:131`이 같은 축 함수(`resolveSelfBuiltHousingPenaltyAxis`)를 읽는다(finalize `:352-353` 주석). 그래서 leaf만 고치면 두 경로가 함께 따라온다.

### 2.2 본인 신축 — ④⑤⑧⑫가 주택만 연다

- ④⑤⑧ 범위 술어 `lib/calc/self-built-housing-scope.ts:82` `if (!asset || asset.assetKind !== "housing" || !selfBuiltActive(asset)) return null;`. 호출처: ④ `lib/calc/transfer-tax-api-self-built-housing.ts:51` · ⑧ `lib/calc/transfer-tax-validate-self-built-housing.ts:27` · ⑤ `components/calc/transfer/SelfBuiltHousingShareBlock.tsx:41`.
- ④ 와이어 `buildSelfBuiltHousingPayload`(`transfer-tax-api-self-built-housing.ts:46-81`)는 자산 칸 `standardPricePerSqmAtAcq` · `acquisitionArea` · `buildingStandardPriceAtAcq` · `selfBuiltLandStdAtTransfer(asset)` · `buildingStandardPriceAtTransfer`를 읽는다. 「건물(토지 제외)」 F-2 부분 칸과 **같은 필드**다.
- ⑫ `lib/api/transfer-tax-schema-self-built-housing.ts:48`(v1.0의 :46 정정) `if (!f.isHousing) issue("… 건물 단독은 전체가 건물분이라 필요 없습니다")`. 사실(facts)은 **호출부가 따로** 만든다 — 단건·다건 `lib/api/transfer-tax-schema-refines.ts:486` `isHousing: data.propertyType === "housing"`(다건은 `lib/api/transfer-tax-schema.ts:538` `addPropertyRefines` 경유), 컴패니언 루프 `lib/api/transfer-tax-schema.ts:453-467`의 `:457` `isHousing: c.assetKind === "housing"`.
- ⑬⑭: 통과만 한다 — `app/api/calc/transfer/engine-input.ts:381` · `bundled-split-helpers.ts:334` · `multi/route-property-input.ts:439` 모두 `selfBuiltHousing`을 그대로 넘긴다.

### 2.3 증여자 신축 — 비주택 신축 분기가 자산 전체를 쓴다

- `lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:225-229` 주택 → `housingBase`. `:230-235` 증축 → `양도가 × 증축 기준시가 ÷ 환산 분모`. `:236-245` **비주택 신축**: 주석 「건물 단독 신축 — 증여자 환산취득가액 전체가 건물분이다」, 기준 = `detail.scenarioA.acquisitionPrice`(자산 전체). ← 결함 지점.
- 입력 검사 `assertDonorBuiltInput` `:113-129`: `propertyType === "housing"`일 때만 `db.housing`을 요구·검사.
- ⑫ `lib/api/transfer-tax-schema-donor-built.ts:253-254` 비주택이 `housing`을 보내면 거부(부담부증여 refine에만 있다) · `:277-279`(단건 `refineDonorBuiltOuter` `:263-285`) 주택이면 `housing` 필수. 단건 shape `donorBuiltShape`(`:44-54`)는 `housing`을 optional로 받고, `refineDonorBuiltOuter`는 건물의 `housing`을 거부하지 않는다 → 건물 + `housing`은 지금도 200이고 엔진이 무시한다(실측 D2h).
- ④ `lib/calc/transfer-tax-api-donor-built.ts:51` `donorBuiltNeedsHousingSplit(asset) ? { housing: … } : {}` · 술어 `lib/calc/donor-built-scope.ts:44-46` `asset?.assetKind === "housing"`.
- ⑤ `components/calc/transfer/CarryoverDonorBuiltSection.tsx:95` `const housing = !part && !gb && donorBuiltNeedsHousingSplit(asset) && …` — 이 값이 거짓이면 증여자 취득 당시 토지·건물 칸(가)과 양도 당시 칸(나)을 그리지 않는다.
- ⑧ `lib/calc/transfer-tax-validate-donor-built.ts:45` `if (donorBuiltNeedsHousingSplit(asset)) {…}`.
- 폼 칸은 이미 있다: `carryover.donorBuiltLandPricePerSqm` · `donorBuiltLandArea` · `donorBuiltBuildingStdAtAcq`(④ 와이어 `transfer-tax-api-donor-built.ts` 내 `buildHousing`이 읽음).

### 2.4 앞선 계획서의 전제

- `carryover-donor-built-114-2.plan.md:110` 「건물 단독이라 토지 없음」 · `self-built-housing-building-base-114-2.plan.md:44`(「토지 없는 건물 단독」) · `:61`(S-N 「정상 — 건물 단독이라 토지 없음」) · `:266`(「building은 건물 단독이라 전체=건물」) · `gb-card-built-penalty-114-2.plan.md:58`.
- 이 전제는 U-12(2026-07-30 · `AssetAreaSection.tsx:97-103` 「라벨 "건물(토지 제외)"는 … 나목의 *기준시가 공시 범위*를 뜻한다 — 토지가 없다는 뜻이 아니다」)와 F-2(2026-12-23)와 맞지 않는다.
- 엔진 anchor `__tests__/tax-engine/transfer-tax/self-built-housing-penalty.anchor.test.ts:284-286` 「비주택 건물 단독 500,000,000 / 25,000,000」은 엔진 입력에 토지 정보가 없는 시료라 수정 뒤에도 그대로다(Q-7 a — §7.4).

## 3. 법령 근거 (KoreanLaw MCP · 조회 2026-12-24 · verbatim)

### 3.1 「소득세법」 §114조의2 (법률)

- 현행 — 2026-07-01 시행본(공포 2025-12-23):
  > ① 거주자가 건물을 신축 또는 증축(증축의 경우 바닥면적 합계가 85제곱미터를 초과하는 경우에 한정한다)하고 그 건물의 취득일 또는 증축일부터 5년 이내에 해당 건물을 양도하는 경우로서 제97조제1항제1호나목에 따른 감정가액 또는 환산취득가액을 그 취득가액으로 하는 경우에는 **해당 건물의 감정가액**(증축의 경우 증축한 부분에 한정한다) 또는 **환산취득가액**(증축의 경우 증축한 부분에 한정한다)의 100분의 5에 해당하는 금액을 제92조제3항제2호에 따른 양도소득 결정세액에 더한다. <개정 2019.12.31, 2023.12.31>
  > ② 제1항은 제92조제3항제1호에 따른 양도소득 산출세액이 없는 경우에도 적용한다. <개정 2023.12.31>
- 2024-01-01 시행본(법률 제19933호 · MST 258015): ①·② 본문이 현행과 같다(인용 조문 제92조제3항). 2023.12.31 개정의 시행본 본문을 확인했다.
- 2018-01-01 시행본(법률 제15225호 · MST 199742 · 제목 「환산가액 적용에 따른 가산세」):
  > ① 거주자가 건물을 신축하고 그 신축한 건물의 취득일부터 5년 이내에 해당 건물을 양도하는 경우로서 제97조제1항제1호나목에 따른 환산가액을 그 취득가액으로 하는 경우에는 **해당 건물 환산가액**의 100분의 5에 해당하는 금액을 제93조제2호에 따른 양도소득 결정세액에 더한다.
- 모든 시행본이 기준을 「해당 건물(의)」로 한정한다. §114조의2에는 대통령령 위임 문구가 없다.

### 3.2 토지·건물 구분 — 「소득세법」 §100②·③ (법률) · 「소득세법 시행령」 §166⑥ (대통령령 · 2026-12-03 시행본)

- §100② 「… 토지와 건물 등을 함께 취득하거나 양도한 경우에는 이를 각각 구분하여 기장하되 토지와 건물 등의 가액 구분이 불분명할 때에는 취득 또는 양도 당시의 기준시가 등을 고려하여 대통령령으로 정하는 바에 따라 안분계산(按分計算)한다. …」
- §100③ 「… 구분 기장한 가액이 같은 항에 따라 안분계산한 가액과 100분의 30 이상 차이가 있는 경우에는 토지와 건물 등의 가액 구분이 불분명한 때로 본다. 다만, 다른 법령에서 정하는 바에 따라 가액을 구분한 경우 등 대통령령으로 정하는 사유에 해당하는 경우는 제외한다.」
- 영 §166⑥ 「법 제100조제2항의 규정을 적용함에 있어서 토지와 건물 등의 가액의 구분이 불분명한 때에는 「부가가치세법 시행령」 제64조제1항에 따라 안분계산 하며, …」
- 일체 주택 산식(`resolveTransferPriceSplit` 법정 서열 — 구분 기재 → §100③ 30% → 감정 → 기준시가 비례, 사용자 확정 Q-6 b)이 이 서열을 따른다. 이번 수정은 그 산식을 그대로 쓴다(Q-2 a).

### 3.3 해석례·심판례

| 자료 | 본문(verbatim) | 이 쟁점에 대한 의미 |
|---|---|---|
| 기획재정부 재산세제과-939(2018.11.01) — 국세청 부동산납세과-2631(2022.09.07, 서면-2022-부동산-3466)이 원문 인용 | 「…고가주택(이에 딸린 토지 포함)에 대한 같은 법 제114조의2 규정에 의한 환산가액 적용에 따른 가산세는 **해당 건물분**에 대한 같은 법 제97조 제1항 제1호 나목에 따른 환산가액 전체의 100분의 5에 해당하는 금액으로 하는 것입니다.」 | 부수토지가 딸린 주택에서 기준을 「해당 건물분」으로 명시. 「전체」는 고가주택 과세분만이 아니라는 뜻 |
| 국세청 법령해석과-1461(2018.05.29, 기준-2018-법령해석재산-0119) | 「…전체 양도가액에 대한 같은 법 제97조제1항제1호나목에 따른 환산가액의 100분의 5에 해당하는 금액을…」 | 쟁점은 9억 이하 부분 포함 여부. 토지 포함 여부는 판단하지 않음. 문구만 보면 토지 포함으로 읽힐 여지가 있다 → 위험 §9 R-1 |
| 국세청 법규과-3154(2023.12.19, 서면-2023-법규재산-2584) | 「…전체 양도가액에 대한 같은 법 제97조제1항제1호나목에 따른 환산취득가액의 100분의 5…」 · 사실관계 토지 취득 '18.7.20. · 건물 '19.1.23.(신축) · 질의 「건물취득가액을 … 환산취득가액을 적용할 경우」 | 고가 겸용주택 쟁점. 토지 제외 여부 정면 판단 아님 |
| 조심 2019인2281(2019.09.09) | 「소득세법 제114조의2 의 문언상 가산세 적용대상을 '해당 건물'의 환산가액으로 규정하고 있을 뿐 건물의 과세부분이나 비과세부분으로 구분하고 있지 아니한 점…」 | 쟁점은 9억 초과분인지 전체인지. 부수토지는 판단 안 함 |
| 조심 2021구0695(2021.03.23) | 사실관계: 「쟁점건물 및 부속토지 양도에 대한 양도소득세 예정신고시, 부속토지의 취득가액은 실지거래가액인 OOO으로 하였으나, 쟁점건물의 취득가액은 환산가액인 OOO으로 산정하였고, 여기에 … 환산취득가액의 100분의 5에 해당하는 가산세…」 | 토지는 실가·건물만 환산한 신고에 가산세가 건물 환산가액에 붙은 사례(기각). 같은 날 일체 취득에서 토지를 빼라는 판단은 아님 |

- 검색: 국세청 「114조의2 가산세 건물분」 · 「환산가액 적용에 따른 가산세 토지」 → [NOT_FOUND]. 국세청 「환산가액 가산세」 1건 · 「환산취득가액 가산세」 2건(위 표) · 조세심판 「환산가액 가산세 건물」 3건 · 「고가주택 환산가액 가산세」 2건을 모두 봤다.
- ⇒ **같은 날 토지·건물을 함께 취득한 자산에서 부수토지를 기준에서 빼야 한다는 정면 해석례는 찾지 못했다(V-1 · 확인 필요).** 근거는 법문 「해당 건물의」와 재산세제과-939 「해당 건물분」이다. 이 해석은 이미 사용자가 확정했다(이월과세 D4 · 본인 신축 Q-1, 재론 금지). 이번 건은 **새 해석이 아니라 그 확정 해석을 「건물 단독」으로 잘못 분류된 자산에 적용하는 일**이다.

## 4. 설계

### 4.1 선택지 비교 (Q-1 · Q-2)

| 안 | 내용 | S1 | S3(구분 기재) | S6 감정 | 비고 |
|---|---|---|---|---|---|
| 현행 | 자산 전체 | 400,000,000 / 20,000,000 | 400,000,000 / 20,000,000 | 300,000,000 / 15,000,000 | 일체 주택과 불일치 |
| **A (추천)** | 일체 주택 leaf 재사용 — S_b(법정 서열) × 취득 당시 건물분 ÷ 양도 당시 건물분 · 감정은 건물 감정 → 없으면 총액 × N ÷ (L+N) | 150,000,000 / 7,500,000 | 112,500,000 / 5,625,000 | 112,500,000 / 5,625,000 | 일체 주택 실측값(S2·S3h·S6h)과 같은 산식 |
| B | 비율 방식 — 자산 전체 환산 × 취득 당시 N ÷ (L+N) | 150,000,000 | 150,000,000 (산술) | — | 구분 기재를 무시 — 일체 주택 Q-6 b와 다르다 |

- 기준시가 비례에서는 A = B다(실측 S2 = 산술 B). 구분 기재가 채택되면 갈린다.

### 4.2 PR 나눔과 순서 (Q-8 a)

| PR | 범위 | 선행 |
|---|---|---|
| PR-1 | 본인 신축 「건물(토지 제외)」 — 엔진 축 개방 + ④⑤⑧⑫⑦ | 없음(열린 PR과 파일 겹침 없음 — §4.5) |
| PR-2 | 이월과세 증여자 신축 「건물(토지 제외)」 — 엔진 분기 + ④⑤⑧⑦ (+ 정합 ⑧은 Q-4 (a) 취득 당시만 · Q-5는 (b) 잠정) | #4735(V-10) 머지 — **충족**(2026-12-24T03:34:52Z · merge `6c22bebcb`). 그 PR의 anchor 가산세 기대값(15,625,000 · 14,705,882)이 이 PR에서 바뀐다 |

### 4.3 PR-1 — 본인 신축

- **엔진** `transfer-tax-self-built-housing-penalty.ts`(294줄)
  - `unreachableReason`: `propertyType`이 `"housing"` 또는 `"building"`이면 통과. 문구 「일체 주택」을 「주택·건물(토지 제외)」로.
  - 입력 부재 처리(`missingInputDisposition`): 건물은 `"none"`(Q-7 a) — 입력이 없으면 종전 기준(자산 전체). 주택은 지금처럼 던진다.
  - 산식은 그대로다. 건물은 H = L + N이라 `apportionByStdPrice(H, L, N).building` = N(실측 §1.3). H = L + N은 F-2 ⑧의 STALE 검사가 지킨다 — origin/master `building-std-two-parts.ts:243`(`STALE`) · `:274`(`buildingStdTwoPartsError`) · `:283`(`buildingStdAcqPartsError`)(v1.0의 :210-235는 틀린 줄이었다). 매매·본인 신축 건물의 옛 저장값까지 막는지는 V-12.
  - finalize·손실 조기반환은 같은 축을 읽으므로 손대지 않는다.
- **④** `self-built-housing-scope.ts:82` 종류 조건을 넓힌다. 범위 결과에 `partsElsewhere`(부분 칸을 ③이 그린다) 플래그를 더한다. 두 안(v1.1):
  - **기본안 — 새 import 없음**: `assetKind === "housing" || (assetKind === "building" && transferType !== "burdened_gift")`. `buildingStdTwoPartsApplies`(`building-std-two-parts.ts:38-46`)의 나머지 조건은 이 함수에 이미 있다 — 매매는 `selfBuiltActive`(`self-built-scope.ts:43` `acquisitionCause === "purchase"`), 소유자 분리·토지 취득일 다름은 `:96` `isSplitPayloadActive`(`transfer-tax-api-split.ts:100` `hasSeperateLandAcquisitionDate || effectiveSelfOwns !== "both"` → `null`). 부담부증여는 `:84`가 `bgSelfBuiltHousingScope`로 먼저 보내므로 건물 조건에 따로 빼야 한다. 단 `buildingStdTwoPartsApplies`는 날짜 플래그 원본(`asset.hasSeperateLandAcquisitionDate`)을, `isSplitPayloadActive`는 정규화 사본(`normalizeBuildingCauseInputs` · `:90`)을 읽는다 — 매매에서 두 값이 같은지는 단정하지 않고 parity anchor(같은 자산 격자에서 두 판정이 같은 집합)로 고정한다.
  - import 안 — scope → `building-std-two-parts.ts` `buildingStdTwoPartsApplies`. 이 안을 고르면 **V-7이 착수 조건**이다(R-5 — 이미 같은 순환 묶음 안에서 직접 간선이 하나 는다).
- **⑤** `SelfBuiltHousingShareBlock.tsx`: 건물이면 「가 취득 당시 토지·건물 기준시가」와 양도 당시 기준시가 칸은 그리지 않는다(③ `CompanionAcqStdPriceSection.tsx:96` `twoParts`가 같은 `data-field`를 이미 그림 — `:208` 등). 안내 카드 문구, 구분 기재(`LandBuildingSaleSplitSection`)·감정 건물분 칸만 보인다(Q-3 a). `LandBuildingSaleSplitSection` 안에 양도 당시 기준시가 칸이 같이 있는지는 착수 시 DOM으로 확인(V-3).
- **⑧** `transfer-tax-validate-self-built-housing.ts:27` — 같은 술어라 자동으로 따라온다. 부분 칸 요구는 F-2 ⑧이 이미 한다 — 이중 오류 메시지가 생기지 않는지 확인.
- **⑫** `transfer-tax-schema-self-built-housing.ts:48`: `!f.isHousing` → 주택·건물이 아니면 거부. 문구 정리. 사실(facts)은 호출부 **두 곳**에서 만든다 — `transfer-tax-schema-refines.ts:486`(단건·다건)과 컴패니언 루프 `lib/api/transfer-tax-schema.ts:457`(`isHousing: c.assetKind === "housing"`). 두 곳 모두에 건물 사실을 더한다. refines 쪽만 고치면 함께 양도 두 번째 자산(B5)이 ⑧ 통과 · ⑫ 400이 된다(M-10).
- **⑦** `components/calc/results/transfer/SelfBuiltPenaltyCard.tsx`(32줄)는 `selfBuiltPenaltyView`(`lib/tax-engine/transfer-tax-self-built-display.ts`)의 문구를 그린다 — 「일체 주택」 문구를 건물에 맞게 나눈다(echo에 `propertyType` 또는 건물 여부 표시 필요). PDF·상세명세서 소비처는 착수 시 `selfBuiltHousingPenalty` grep으로 전수 점검(V-8).

### 4.4 PR-2 — 증여자 신축

- **엔진** `transfer-tax-carryover-donor-penalty.ts`(465줄)
  - `assertDonorBuiltInput :113-129`: 건물이 `db.housing`을 보내면 주택과 같은 검사(필수 칸·양수). 보내지 않으면 종전(Q-7 a).
  - `withDonorBuiltPenalty :225-245`: 조건을 `propertyType === "housing" || (propertyType === "building" && db.housing)`으로 넓혀 `housingBase`를 쓴다. 비주택 신축 분기의 주석 「건물 단독 신축 — 증여자 환산취득가액 전체가 건물분이다」를 「건물분 입력이 없을 때(건물만 소유 등)」로 고친다.
- **⑫ 변경 없음**(v1.1) — 단건 shape `donorBuiltShape`(`:44-54`)는 `housing`을 optional로 받고 `refineDonorBuiltOuter`(`:263-285`)는 건물의 `housing`을 거부하지 않는다. 지금도 건물 + `housing`이 200으로 통과하고 엔진이 조용히 무시한다(D2h). 부담부증여 refine `:253-254`는 그대로(범위 밖). 수정 전 실패는 Pre-Do anchor DB-0(직접 API)으로 확보한다.
- **④** `donor-built-scope.ts:44-46` `donorBuiltNeedsHousingSplit`: `housing` 또는 「건물 · 양쪽 소유 · 같은 날」. `building-std-two-parts.ts`는 고치지 않는다(#4737이 그 파일을 고친다 — §4.5). 두 안(v1.1):
  - **기본안 — 새 import 없음**: ④(`transfer-tax-api-donor-built.ts:38`)·⑧(`transfer-tax-validate-donor-built.ts:20`) 호출처는 `donorBuiltActive` 안에서만 부른다. 그 범위 `donorBuiltApplicable`(`donor-built-scope.ts:26-36`)이 이미 부담부증여(`:32`)·파트 이월과세(`:33-34`)·소유자 분리·토지 취득일 다름(`:35` `isSplitPayloadActive`)을 뺀다. ⑤(`CarryoverDonorBuiltSection.tsx:95`)는 부담부증여(`bg`)에서도 이 술어를 부르므로 건물은 `!bg`를 함께 걸어야 한다. 기존 술어(`buildingStdTransferTwoPartsApplies`)와 같은 집합인지는 parity anchor로 고정한다.
  - import 안 — scope → `building-std-two-parts.ts` `buildingStdTransferTwoPartsApplies`. 이 안이면 V-7이 착수 조건이다(R-5).
- **⑤** `CarryoverDonorBuiltSection.tsx:95` 같은 술어. 건물이면 「가 증여자 취득 당시 토지·건물 기준시가」(기존 칸 3개)를 그리고, 양도 당시 부분 칸은 판매 블록(`BuildingSaleStdParts` — #4735로 master에 들어옴)이 그리므로 다시 그리지 않는다. 단건에서 양도 당시 부분 칸이 어디에 그려지는지 확인(V-3). 「주택공시가격」 문구를 건물용으로.
- **⑧** `transfer-tax-validate-donor-built.ts:45` 같은 술어 + 정합:
  - 증여자 취득 당시 토지분(㎡당 × 면적) + 건물분 = `carryover.donorStandardPriceAtAcquisition`(Q-4 a) — 다르면 해당 칸을 지목해 막는다(자동 채움·자동 안분 없음).
  - 양도 당시 토지분 + 건물분 = `carryover.donorStandardPriceAtTransfer`(이월과세 환산 분모) — **Q-5 (b) 잠정이면 검사하지 않는다.** 일체 주택 `housingBase`와 같이 `apportionByStdPrice(conv.denominator, L_T, N_T)`(`transfer-tax-carryover-donor-penalty.ts:146`)로 비례 안분한다. 일체 주택 ⑧(`transfer-tax-validate-donor-built.ts:45-58`)에도 이 정합 검사는 없다. Q-5 (a)를 고르면 이 검사를 넣는다.
- **⑦** `components/calc/results/transfer/CarryoverDonorBuiltPenaltyCard.tsx`(33줄)와 PDF·명세서 echo 소비처 문구.

### 4.5 관련 PR과의 관계 (v1.1 — `gh pr view` · `git diff --stat`)

| PR | 바꾸는 파일 | 이 계획과 |
|---|---|---|
| #4735 V-10 — **머지됨** 2026-12-24T03:34:52Z (`6c22bebcb`) | `building-std-two-parts.ts` · `transfer-tax-validate-asset.ts` · `CompanionSaleModeBlock.tsx` · 테스트 · 계획서 | 가산세 경로 파일은 건드리지 않았다. 안분 키를 부분 칸으로 받게 고쳤고, 그 키에서 결과가 D1과 같다(anchor DB1). PR-2는 그 anchor(DB1·DB2·헤드라인·DB8b)의 가산세 기대값을 바꾼다. PR-2 선행 조건 **충족** |
| #4736 V-9 PR-A — **머지됨** 2026-12-24T03:33:51Z (`5ce3328f3`) | `bundled-route.ts` +9줄 · 테스트 · 계획서 | diff 판독: `engineInput.inheritedAcquisition?.transferPrice`가 있을 때(의제취득일 전 상속·증여)만 주 자산 `inheritedAcquisition.transferPrice`를 안분 양도가액으로 바꾼다. 본인 신축(매매)·이월과세 증여자 신축 경로와 무관 |
| #4737 V-9 PR-B `fix/pre-deemed-key-cb-gb` | `building-std-two-parts.ts` 14줄 · `selling-std-price-scope.ts` · `transfer-tax-validate-asset.ts` 등 | `building-std-two-parts.ts`를 고치지 않으므로 충돌 없음 |
| #4738 `fix/transfer-multi-penalty-prior-usage` · #4691 | #4738: `multi/route.ts` · `multi-gb-expansion.ts` · `transfer-tax-preliminary-filing.ts` 등 — 예정신고 감면세액의 5년 한도(조특법 §133) 이력 전달(diff 판독). §114조의2 경로 파일 없음 | 무관 |

## 5. 14 동기화 지점

| # | 지점 | PR-1 본인 신축 | PR-2 증여자 신축 |
|---|---|---|---|
| ① | 폼 상태 | 변경 없음(F-2 부분 칸·구분 기재·감정 건물분 칸 재사용) | 변경 없음(이월과세 칸 3개 재사용) |
| ② | initial | 없음 | 없음 |
| ③ | normalize | 없음 | 없음 |
| ④ | API 변환 | `self-built-housing-scope.ts:82` 종류 조건 · 와이어는 같은 함수(단건·함께 양도·다건) | `donor-built-scope.ts:44-46` · `transfer-tax-api-donor-built.ts:51` |
| ⑤ | UI | `SelfBuiltHousingShareBlock` 건물 분기(부분 칸 숨김) | `CarryoverDonorBuiltSection.tsx:95` 건물 분기 · 문구 |
| ⑥ | 사이드바 | 없음 — `lib/stores/transfer-per-asset-summary.ts`에 가산세 표시 없음(grep 0건) | 없음 |
| ⑦ | 결과 카드 | `SelfBuiltPenaltyCard` · `selfBuiltPenaltyView` 문구 · PDF/명세서 | `CarryoverDonorBuiltPenaltyCard` · 문구 |
| ⑧ | validation | 같은 술어(자동) · 이중 메시지 점검 | 같은 술어 + 취득 당시 정합(Q-4 a) · 양도 당시 정합은 Q-5 (a)일 때만 |
| ⑨ | Zod enum 메인 | 없음 | 없음 |
| ⑩ | 컴패니언 + `addPropertyRefines` | **컴패니언 facts `lib/api/transfer-tax-schema.ts:457`**(`isHousing: c.assetKind === "housing"`)에 건물 사실 추가 — 함수는 같아도 facts를 따로 만든다(v1.1) | 변경 없음 |
| ⑪ | 자산 `acquisitionDate` fallback | 없음 | 없음 |
| ⑫ | Zod 입력 객체 | `refineSelfBuiltHousing`(`:48`) 건물 허용 · `schema-refines.ts:486` 사실 추가 | **변경 없음** — 이미 통과(지금은 엔진이 조용히 무시 · D2h) |
| ⑬ | body spread | 없음(키 이름 그대로) | 없음 |
| ⑭ | Route 매핑 | 없음 — `engine-input.ts:381` · `bundled-split-helpers.ts:334` · `multi/route-property-input.ts:439` 통과 | 없음 — 건물의 `housing`이 엔진까지 닿는지는 DB-0(수정 뒤 건물분 기준이 나오는지)이 확인한다 |

## 6. 사용자 결정

**Q-1 전제 정정** — 「건물(토지 제외)」 자산(양쪽 소유 · 같은 날 · 분리 계산 아님)의 §114조의2 기준에서 부수토지를 뺄지.
- **(a) 추천: 뺀다(건물분만).** 법문 「해당 건물의」(2018 이후 모든 시행본), 재산세제과-939 「해당 건물분」, 사용자 확정 D4 · Q-1과 같은 해석이다. 정면 해석례는 확인 필요(V-1) — 일체 주택과 같은 「확인 필요」 고지를 결과 화면에 둔다.
- (b) 현행 유지 — 같은 숫자를 주택으로 넣으면 가산세가 7,500,000, 건물로 넣으면 20,000,000인 불일치가 남는다(S1·S2).
- 영향(시료): 본인 신축 S1 가산세 −12,500,000 · totalTax −13,750,000 · 감정 S6 가산세 −9,375,000 · 함께 양도 C1 −2,500,000. 증여자 신축은 증여자 취득 당시 구분 값에 따라 다르다(가설 D3: 15,625,000 → 2,343,750).
- 근거 보강(v1.1 실측): 같은 숫자에서 **건물만 소유**(`selfOwns: "building_only"` = 소유자 분리)한 건물은 지금도 분리 계산 건물 파트 축으로 기준 150,000,000 · 가산세 7,500,000이다. 양쪽을 소유한 건물만 400,000,000이다(§1.4).

**Q-2 산식**
- **(a) 추천: 일체 주택 산식 재사용**(§4.1 A). 사용자 확정 Q-6 b(법정 서열)와 같고 새 산식 분기가 없다.
- (b) 비율 방식(자산 전체 환산 × N ÷ (L+N)) — 구분 기재를 무시해 S3에서 150,000,000(A는 112,500,000).

**Q-3 본인 신축 건물의 ⑤**
- **(a) 추천:** ③에 이미 있는 부분 칸은 다시 그리지 않고, 안내·구분 기재·감정 건물분 칸만 보인다.
- (b) 일체 주택 카드를 그대로 그린다 — 같은 `data-field`가 두 번 그려진다. (v1.1 정정: V-10 Q-2 (a)는 이중 렌더를 **고치지 않기로** 한 결정이다 — ⑧·⑫가 막은 상태에서만 보이고 세액 영향이 0이어서 남겼다. 여기는 정상 계산 경로라 사정이 다르다.)

**Q-4 증여자 취득 당시 토지·건물 구분 입력**
- **(a) 추천:** 기존 칸 3개(`donorBuiltLandPricePerSqm` · `donorBuiltLandArea` · `donorBuiltBuildingStdAtAcq`)를 쓰고, ⑧이 「토지분 + 건물분 = 증여자 취득 당시 기준시가」를 요구한다. 자동 채움 없음.
- (b) 증여자 취득 당시 총액을 부분 칸 합으로 쓰게 바꾼다 — 기존 필드 의미가 바뀌고 주택 경로와 갈린다.
- 이유: 합이 다르면 `apportionByStdPrice`가 비례로 나눠 N과 다른 값이 된다(실측 (2억, 1.5억, 3천만) → 33,333,334).

**Q-5 증여자 신축 건물의 양도 당시 정합** (v1.1 개정)
- 관계: 이 검사는 V-10 계획서 §2.B-3(이월과세 건물의 안분 키와 환산 분모 이중 입력)의 「⑧ 정합 검사」를 증여자 신축 건물에만 먼저 들이는 것이다. 사용자는 V-10 Q-4 (a)에서 §2.B-3을 「묶지 않는다 — 별건」으로 정했다(`docs/00-pm/building-std-carryover-c-donor-built-key.plan.md:23` · `:247-263`). 그 절에 남은 법령 질문 — 안분 키의 기준시가(부가령 §64①1호 → 소득세법 §99)와 환산 분모의 양도 당시 기준시가(영 §176의2 위임)가 같은 값이어야 하는지 · 영 §176의2 본문 미확인(V-10 계획서 V-7) — 을 이 계획서도 풀지 않았다.
- (a) ⑧이 「이월과세 환산 분모(`donorStandardPriceAtTransfer`) = 양도 당시 토지분 + 건물분」을 요구한다. 별건 §2.B-3의 결정을 이 PR로 앞당기는 것이다. 고르면 영 §176의2 본문 확인(V-14)이 착수 조건이다.
- **(b) 추천(잠정): 별도 정합 검사 없이 비례 안분** — 일체 주택 `housingBase`가 이미 쓰는 방식이다(`transfer-tax-carryover-donor-penalty.ts:146` `apportionByStdPrice(conv.denominator, L_T, N_T)` · 일체 주택 ⑧ `transfer-tax-validate-donor-built.ts:45-58`에도 정합 검사 없음). 두 칸이 같으면 건물분 = N_T 그대로다(§1.3 — H = L + N이면 N). 다르면 환산 분모 칸 값을 L_T : N_T로 나눈다. §2.B-3 결정이 나면 그 결정을 따른다.
- 추천을 (a)에서 (b)로 바꾼 이유: 사용자가 별건으로 둔 설계 결정과 미확인 법령 질문을 이 PR이 먼저 정하지 않기 위해서다.

**Q-6 증축**
- **(a) 추천: 현행 유지.** 기준시가 비례면 같은 값(S4 37,500,000)이고 일체 주택 Q-4도 증축을 이 축에서 뺐다. 구분 기재 시 차이(37,500,000 vs 28,125,000 — 산술)는 한계로 기록한다.
- (b) 증축도 S_b × 증축 기준시가 ÷ 양도 당시 건물분으로 바꾼다 — 증축 4경로(본인·증여자·분리·부담부증여)를 함께 다시 봐야 한다.

**Q-7 직접 API 호출에서 건물분 입력이 없을 때**
- **(a) 추천: 건물은 던지지 않는다(종전 기준).** 엔진은 건물 기준시가가 나목만인지(건물만 소유) 토지분이 합쳐진 것인지 구별할 수 없다. 화면 경로는 ④가 싣고 ⑧이 요구한다.
- (b) 주택처럼 던진다(PR-4 선례) — 건물 직접 호출이 400이 된다. 토지 정보 없이 `propertyType: "building"`만 보내는 직접 API 호출(건물만 소유를 소유자 분리 없이 보내는 경우 포함)에도 거짓 요구를 한다. (v1.1 정정: 화면 경로의 「건물만 소유」는 소유자 분리라 ④가 `landAcquisitionDate`를 싣고 분리 계산 건물 파트로 간다 — 실측 §1.4. finalize는 분리 축(`transfer-tax-finalize.ts:351`)을 먼저 보고 없을 때만 본인 신축 축(`:354`)을 본다 — 코드 판독.)

**Q-8 PR 나눔**
- **(a) 추천:** PR-1(본인 신축)과 PR-2(증여자 신축)로 나눈다. PR-2의 선행 조건이던 #4735 머지는 **충족**(2026-12-24 · `6c22bebcb`) — 순서 제약은 없어졌다. 나누는 이유는 남는다: 엔진 파일·⑤ 컴포넌트·anchor 파일이 서로 다르고, PR-2만 Q-4 · Q-5 결정과 #4735 anchor 기대값 변경을 갖는다.
- (b) 한 PR — 선행 조건은 없지만 두 경로의 변경과 기존 anchor 기대값 변경이 한 리뷰에 모인다.

### 6.1 기존 사용자 결정과의 관계

- 이월과세 D4 · 본인 신축 Q-1(건물분만) — 그대로 따른다(재론 아님).
- F-2(건물 기준시가 = 토지분 + 건물분) — 이 계획의 입력 근거.
- 상가·오피스텔 신축 칸 없음 — 재제안하지 않는다.
- 이월과세 Q-2 · Q-6 b(일체 주택 산식) — Q-2 a가 그대로 쓴다.

## 7. 테스트 계획

### 7.1 Pre-Do anchor (수정 전 실패를 먼저 확인)

PR-1 — `__tests__/api/transfer.route.self-built-building-base.anchor.test.ts`(새 파일 · 경로: 폼 → ⑧ → ④ → route)

| ID | 시료 | 기대(수정 뒤) | 수정 전 |
|---|---|---|---|
| B1 | S1 단건 환산 | ⑧ 0건 · 본문 `selfBuiltHousing` 있음 · 기준 150,000,000 · 가산세 7,500,000 · 결정세액 192,995,280 · totalTax 220,544,808 | 400,000,000 / 20,000,000 / 234,294,808 → **실패** |
| B2 | S3 구분 기재(토지 7억 · 건물 3억) | 112,500,000 / 5,625,000 · totalTax 218,482,308 | 400,000,000 → 실패 |
| B3 | S6 감정 3억 · 건물 감정 구분 없음 | 112,500,000 / 5,625,000 · totalTax 260,986,308 | 300,000,000 / 15,000,000 → 실패 |
| B4 | S6 + 건물 감정가액 직접 1억 | 100,000,000 / 5,000,000(산술 — 착수 시 실측) | 실패 예상 |
| B5 | C1 함께 양도 두 번째 자산 | ⑧ 0건 · 컴패니언 본문 `selfBuiltHousing` 있음 · **route 200** · 그 자산 30,000,000 / 1,500,000 · totalTax 334,811,400 | 80,000,000 / 4,000,000 → 실패 |
| B6 | 증축(S4) | 37,500,000 / 1,875,000 그대로 · 본문 `selfBuiltHousing` 없음 | 통과(대조) |
| B7 | S1 + `selfOwns: "building_only"`(소유자 분리) | ⑧ 0건 · **200** · `selfBuiltHousing` 없음 · 본문 `landAcquisitionDate` 2022-01-10 · 기준 **150,000,000 / 7,500,000**(분리 계산 건물 파트) · 결정세액 65,880,720 · totalTax 80,718,792 (v1.1 실측) | 통과(대조) |
| B7b | 부담부증여 · 건물(토지 제외) · 본인 신축 K-5 | 본문 `selfBuiltHousing` 없음(수정 전·후 같음 · 범위 밖 §10) — 시료 값은 착수 시 실측 | 통과(대조) |
| B8 | 실가(S5) | 가산세 0 | 통과(대조) |
| B9 | 직접 API — 건물 · `selfBuiltHousing` 없음 | 200 · 종전 기준(Q-7 a) | 통과(대조) |
| B10 | 직접 API — 건물 + `selfBuiltHousing` | 200 · 건물분 기준 | 400(⑫) → 실패 |
| B11 | 다건(연간 합산) 같은 자산 | 건물분 기준 | 실패 예상 — 다건 경로 실측은 착수 시(V-6) |

PR-2 — `__tests__/api/transfer.route.carryover-donor-built-building-base.anchor.test.ts`(새 파일)

| ID | 시료 | 기대(수정 뒤) | 수정 전 |
|---|---|---|---|
| DB-0 | 직접 API — D2 ④ 본문 + `carryoverTaxation.donorBuilt.housing`(D2h와 같은 값) | 200 · 건물분 기준 46,875,000 / 2,343,750(helper 값 — V-2) · echo `housingSplit` 있음 | **200 · 312,500,000 / 15,625,000 · `housingSplit` 없음(받고 무시 — v1.1 실측)** → 실패 |
| DB-1 | D2 단건 + 증여자 취득 당시 토지 1.7억(㎡당 170만 × 100㎡) · 건물 3천만 | 기준 46,875,000 · 가산세 2,343,750(helper 값 — route 실측으로 확정) | 312,500,000 / 15,625,000 → 실패 |
| DB-2 | D1 함께 양도(키 340M) + 같은 구분 | 가산세 2,343,750 · 결정세액 184,604,100 그대로 | 15,625,000 → 실패 |
| DB-3 | ⑧ 정합 — 토지분 + 건물분 ≠ 2억 | 해당 칸 지목 | 통과(막지 않음) → 실패 |
| DB-4 | 양도 당시 토지분 + 건물분 ≠ 환산 분모 3.4억 | Q-5 (b): ⑧ 통과 · 기준 = S_b × 취득 당시 건물분 ÷ `apportionByStdPrice(3.4억, L_T, N_T).building`(값은 착수 시 실측) / Q-5 (a): 해당 칸 지목 | (b) 해당 없음 · (a) 실패 |
| DB-5 | 증여자 증축 | 종전 값 그대로 | 통과(대조) |
| DB-6 | 직접 API — 건물 · `housing` 없음 | 200 · 종전 기준 | 통과(대조) |

### 7.2 DOM anchor

- PR-1: 본인 신축 건물 카드에서 `data-field="standardPricePerSqmAtAcq"` · `buildingStandardPriceAtAcq` · `standardPricePerSqmAtTransfer` · `buildingStandardPriceAtTransfer`가 각 1개(이중 렌더 없음) · 구분 기재 라디오 · 감정 건물분 칸 노출.
- PR-2: 증여자 신축 건물에서 `carryover.donorBuiltLandPricePerSqm` 등 3칸 노출 · 양도 당시 부분 칸 각 1개.

### 7.3 E2E 1건씩

- `e2e/transfer-self-built-housing-base.spec.ts`에 건물 케이스 1건(Network 본문 `selfBuiltHousing` 확인 · 결과 가산세).
- `e2e/carryover-donor-built-114-2.spec.ts`에 건물 케이스 1건.

### 7.4 기존 시료 — 기대값이 바뀔 후보

- grep(「isSelfBuilt: true」 또는 「donorBuilt: true」 + `"building"`)으로 31개 파일이 걸린다(예: `__tests__/calc/self-built-housing-scope.anchor.test.ts` · `self-built-asset-kind-gate.anchor.test.ts` · `carryover-donor-built-114-2.anchor.test.ts` · `__tests__/api/transfer.route.self-built-housing-base.anchor.test.ts` · `__tests__/tax-engine/transfer-tax/integration.test.ts` · e2e 3개). 넓게 잡은 grep이라 실제로 값이 바뀌는 파일 수는 **확인 필요**(V-10).
- 엔진 단위 anchor(`self-built-housing-penalty.anchor.test.ts:284` 등 토지 정보 없는 엔진 입력)는 Q-7 a면 바뀌지 않는다.
- #4735 anchor(`building-std-donor-built-apportioned-two-parts.anchor.test.ts`) DB1·DB2·헤드라인·DB8b의 가산세·totalTax는 PR-2에서 바뀐다(그 파일 머리 주석이 예고).

## 8. 뮤테이션 목록 (각각 원복 · 잡혀야 할 anchor)

| # | 뮤테이션 | 잡는 anchor |
|---|---|---|
| M-1 | 엔진 `unreachableReason`에서 건물 허용 되돌림 | B1~B5 · B10 |
| M-2 | `self-built-housing-scope.ts` 종류 조건 되돌림(④ 미전송) | B1 · B5 |
| M-3 | 기본안의 건물 조건에서 부담부증여 제외를 뺌(부담부증여 건물이 `bgSelfBuiltHousingScope`로 감) | B7b. (v1.1 정정: v1.0의 「`buildingStdTwoPartsApplies` 제거 → 건물만 소유에도 전송」은 B7에서 **동치 뮤턴트**다 — 건물만 소유는 `self-built-housing-scope.ts:96` `isSplitPayloadActive`가 먼저 `null`을 돌려 ④가 싣지 않는다. 실측: B7 자산 `isSplitPayloadActive` true) |
| M-4 | 건물 입력 부재 시 던지게(Q-7 b) | B9 |
| M-5 | `resolveTransferPriceSplit` 대신 기준시가 비례만(Q-2 b) | B2 |
| M-6 | ⑤ 건물 분기 제거(부분 칸 이중 렌더) | DOM 7.2 |
| M-7 | 증여자 엔진 분기를 주택만으로 되돌림 | DB-1 · DB-2 |
| M-8 | ⑧ 취득 당시 정합 검사 제거(Q-5 (a)를 고르면 양도 당시 검사 제거도) | DB-3 (· DB-4 — (a)일 때) |
| M-9 | `donorBuiltNeedsHousingSplit` 건물 조건 되돌림 | DB-1 · DOM |
| M-10 | 컴패니언 facts(`lib/api/transfer-tax-schema.ts:457`)만 되돌림(주택만) | B5 — route 400(⑫ 「주택에만」) |
| M-11 | 증여자 엔진에서 건물 `housing` 무시로 되돌림 | DB-0 |

## 9. 위험

- **R-1 법령 해석**: 국세청 법령해석과-1461 · 법규과-3154의 「전체 양도가액에 대한 … 환산가액」 문구는 토지 포함으로 읽힐 여지가 있다. 기재부 재산세제과-939(「해당 건물분」)가 더 구체적이고 사용자 확정 해석도 같다. 결과 화면에 「확인 필요」 고지를 유지한다(V-1).
- **R-2 세액 방향**: 수정은 가산세만 줄인다. 표현 중립 원칙에 따라 결과 문구에 「절감」 등의 말을 쓰지 않는다.
- **R-3 옛 저장값**: F-2 이전 저장값(건물 총액만 · 부분 칸 빈칸)을 매매·본인 신축 건물에서 F-2 ⑧이 막는지는 이번에 재지 않았다(V-12 · 확인 필요 — 비매매는 기존 anchor `building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V5가 건물분 칸을 지목함). 증여자 신축 건물의 새 칸 3개는 옛 저장값에 비어 있어 ⑧이 막는다 — 이력 재계산 시 입력을 더 요구한다.
- **R-4 파일 크기**: `transfer-tax-finalize.ts` 739줄은 손대지 않는다. 엔진 두 파일(294 · 465)은 여유 있음.
- **R-5 순환 import** (v1.1 정정 — v1.0의 「역방향 import 없음」은 직접 import만 본 말이다): 정적 import 도달성(type-only 제외 · scratchpad 스크립트 실측)으로 보면 두 scope와 `building-std-two-parts.ts`는 **이미 같은 순환 묶음**이다.
  - `building-std-two-parts.ts:25` → `transfer-tax-api-helpers.ts:426`(`export { buildAssetPayload } from "./transfer-tax-api-companion-payload"`) → `transfer-tax-api-companion-payload.ts:22` → `transfer-tax-api-donor-built.ts` → `donor-built-scope.ts`, 같은 파일 `:35` → `transfer-tax-api-self-built-housing.ts` → `self-built-housing-scope.ts`.
  - 반대 방향: `self-built-housing-scope.ts` → `transfer-tax-api-primary-context.ts` → `transfer-tax-api-gb-shares.ts` → `transfer-tax-api-gb.ts` → `burdened-gift-expense-scope.ts` → `transfer-tax-validate-split.ts` → `building-std-two-parts.ts`. `donor-built-scope.ts` → `transfer-tax-api-split.ts` → `transfer-tax-api-helpers.ts` → `transfer-tax-api-gb.ts` → … → `building-std-two-parts.ts`.
  - 그래서 import 안은 같은 묶음 안에 직접 간선을 하나 더하는 것이다. origin/master `building-std-two-parts.ts` 주석에 같은 묶음을 넓혀 madge 4 → 33과 `RENTAL_HOUSING_EXCEPTION_DEFAULTS before initialization` 초기화 순서 오류가 났던 선례가 있다. madge는 `node_modules/.bin`에 없어 순환 수를 재지 못했다(V-7).
  - 대응: 기본안은 새 import 없이 scope 안의 기존 판정으로 같은 집합을 만든다(§4.3 · §4.4 ④). import 안을 고르면 V-7(madge 순환 수 전후 + 전체 테스트에서 초기화 순서 오류 없음)이 착수 조건이다.

## 10. 범위 밖

- 「건물(토지 제외)」 부담부증여 K-5/K-7 신축의 기준에 토지가 들어가는지 — 재지 않았다(V-5 · 별건 후보).
- 일반건물(GB) 건물 카드 — 코드상 건물분만(§1.4). 숫자 확인은 V-4.
- 상가·오피스텔 신축 칸 — 재제안 금지.
- 증축의 구분 기재 차이(Q-6 a의 한계).
- 소유자 분리·토지 취득일이 다른 자산 — 이미 건물 파트가 축이다.

## 11. 확인 필요 (V-n 레지스터)

| V | 내용 | 착수 조건? |
|---|---|---|
| V-1 | 같은 날 일체 취득 자산에서 부수토지를 기준에서 빼는 정면 해석례 — 찾지 못함(§3.3 검색 목록) | 아니오(사용자 확정 해석 적용) · 결과 화면 고지 |
| V-2 | B4(건물 감정가액 직접 입력)와 DB-1·DB-2 수치 — helper·산술 값, route 실측 아님 | Pre-Do anchor에서 확정 |
| V-3 | 비분리 건물 화면에서 구분 기재·감정 건물분 칸이 그려지는 곳 · 단건 증여자 신축 건물의 양도 당시 부분 칸 위치(DOM 미측정) | PR 착수 시 DOM probe |
| V-4 | GB 건물 카드 기준 숫자 확인(코드만 읽음) | 아니오 |
| V-5 | 건물(토지 제외) 부담부증여 신축 기준 | 별건 |
| V-6 | 다건(연간 합산) 경로 실측 · 손실 조기반환(`transfer-tax-loss-return.ts:131`)에서 건물 시료 값 | PR-1 착수 시 |
| V-7 | scope → `building-std-two-parts.ts` import 후 madge 순환 수 · 전체 테스트 초기화 순서 오류 여부(madge 미설치로 미측정) | **import 안을 고를 때 착수 조건**(기본안은 해당 없음) |
| V-8 | `selfBuiltHousingPenalty` · `donorBuiltPenalty` echo 소비처(PDF·명세서) 전수 | 착수 시 grep |
| ~~V-9~~ | **닫음(v1.1)** — 단건 shape는 비주택 `housing`을 막지 않는다(`transfer-tax-schema-donor-built.ts:44-54` · `:263-285` · 실측 D2h 200). ⑭ 전달은 DB-0이 수정 뒤에 확인한다 | — |
| V-10 | §7.4의 31개 파일 중 실제로 값이 바뀌는 파일 수 | 회귀 실행으로 확정 |
| V-12 | 매매·본인 신축 건물의 옛 저장값(총액만)을 F-2 ⑧이 막는지 | PR-1 착수 시 |
| V-11 | `selfBuiltLandStdAtTransfer`(일부 면적 시나리오는 `acquisitionArea` 사용)와 F-2 양도 당시 토지분 기록이 건물에서 같은 값인지 | PR-1 착수 시 |
| V-13 | 기본안 술어(새 import 없음)가 기존 술어(`buildingStdTwoPartsApplies` · `buildingStdTransferTwoPartsApplies`)와 같은 집합인지 — 특히 날짜 플래그 원본 vs 정규화 사본(`normalizeBuildingCauseInputs`) | 착수 시 parity anchor |
| V-14 | 영 §176의2 본문(환산 분모의 양도 당시 기준시가 위임) — V-10 계획서 V-7과 같은 질문 | Q-5 (a)를 고를 때만 착수 조건 |
| V-15 | (리뷰 반영 §14.7) 본인 신축 건물 × 환산 × 영 §164⑨1호 공익수용의 가산세 기준 — 자산 전체 + ⑤ 고지로 둘지, 건물분으로 바꿀지. 이월과세 증여자 신축(PR-2)은 1호가 **실제로 엔진에 닿는** 자산에만 해당한다 — 화면 경로에서는 보통 닿지 않는다(§15.7) | 사용자 확인 필요(Q-1 a를 좁힘) |
| V-16 | (리뷰 반영 §14.7.4) 건물 × 영 §164⑨1호 ㎡당 단가 트랙 분모가 토지 ㎡당 단가 × 면적인 것 — 이 PR 전부터 있던 동작 | 확인 필요 · 범위 밖 |

## 12. 실측 probe 목록 (모두 지움)

- `__tests__/calc/zz-probe-d2plan-penalty.test.ts` — 12건: S1 · S2 · S3(b/h) · S4 · S5 · S6(b/h) · E · C1(+C1h) · D1 · D2 · D2b · D3(helper). 결과를 scratchpad 로그로 받아 이 문서에 옮겼다. 실행 뒤 삭제(`git status` 깨끗함 확인).
- v1.1 `__tests__/calc/zz-probe-d2rev-penalty.test.ts` — 2건: D2h(D2 ④ 본문 + `donorBuilt.housing` → route) · S1 양쪽 소유 / `selfOwns: "building_only"`(술어 · `isSplitPayloadActive` · ⑧ · 본문 · route). 실행 뒤 삭제.
- v1.1 import 도달성 — scratchpad `reach.mjs`(정적 `import`/`export … from` · type-only 제외 · BFS). 저장소에 넣지 않았다.

## 13. 검토 반영(v1.1)

v1.0 리뷰 지적 7건을 하나씩 다시 확인했다(file:line 재열람 · probe 실측 · `gh pr view`). 7건 모두 반영했다. 그중 1건(#4)은 고침 방향 일부를 바꿔 반영했다.

| # | 지적 | 재확인 결과 | 반영 |
|---|---|---|---|
| 1 | §4.2 · §4.5 · Q-8 — #4735 · #4736을 열린 PR로 적음 | `gh pr view`: #4735 MERGED 2026-12-24T03:34:52Z(`6c22bebcb`) · #4736 MERGED 03:33:51Z(`5ce3328f3`). 열린 PR은 #4738 · #4737 · #4691. #4736 diff는 `inheritedAcquisition.transferPrice`가 있을 때만 바뀜. #4737 · #4738은 §114조의2 경로 파일 없음 | 기준 커밋 `6c22bebcb` · PR-2 선행 조건 「충족」 · §4.5 표 · Q-8 이유 정정. D1은 master anchor DB1이 부분 칸 경로로 같은 값을 단언(CI 통과 SUCCESS) — 이 워크트리에서 직접 재지는 않았다(§1.3) |
| 2 | §4.3 ⑫ · §5 ⑩ — 컴패니언은 같은 함수라 따라온다 | `lib/api/transfer-tax-schema.ts:453-467` 루프가 `:457`에서 facts를 따로 만든다(`isHousing: c.assetKind === "housing"`). 다건은 `:538` `addPropertyRefines` → refines `:486` | §2.2 · §4.3 ⑫ · §5 ⑩ · B5 「route 200」 단언 · M-10 추가 |
| 3 | §4.4 ⑫ · V-9 — 단건 shape가 막는지 착수 시 확인 | 막지 않는다: `donorBuiltShape :44-54` optional · `refineDonorBuiltOuter :263-285`에 건물 거부 없음. 실측 D2h: 건물 + `housing` → 200 · 312,500,000 / 15,625,000 그대로 · `housingSplit` 없음 | V-9 닫음 · ⑫ 「변경 없음」 · Pre-Do DB-0 · M-11 |
| 4 | §1.4 「건물만 소유(소유자 분리 아님)」 · B7 | `selfOwns`는 `"both" \| "building_only" \| "land_only"`(`calc-wizard-asset-split-acq.ts:15`) — 건물만 소유 = 소유자 분리. 실측: S1 + `building_only` → 술어 false · ⑧ 0건 · 200 · `landAcquisitionDate` 2022-01-10 · 150,000,000 / 7,500,000 · 결정세액 65,880,720 | §1.4 행 교체 · B7 기대값 · Q-1 근거 보강 · Q-7 (b) 범위를 직접 API로 좁힘. **다르게 반영**: 「M-3을 B7이 잡으려면 200 단언이 필요」는 받지 않았다. M-3(술어 제거)은 B7에서 동치 뮤턴트다. `self-built-housing-scope.ts:96` `isSplitPayloadActive`가 먼저 `null`을 돌려(실측 true) ④가 싣지 않기 때문이다. 그래서 M-3을 부담부증여 건물(B7b)로 다시 정의했다 |
| 5 | §4.3 ④ · R-5 — 역방향 import 없음 | 직접 역 import는 없다. 정적 도달성으로는 이미 같은 순환 묶음이다(경로 R-5 — 리뷰가 든 경로와 중간 모듈이 조금 다르지만 결론은 같다). madge는 미설치라 순환 수를 재지 못했다 | R-5 정정. 기본안 = 새 import 없음(scope 안의 기존 판정 — PR-1은 `selfBuiltActive` + `:96` split 검사 + 부담부증여 제외, PR-2는 `donorBuiltApplicable` + ⑤ `!bg`) + parity anchor(V-13). import 안이면 V-7이 착수 조건 |
| 6 | Q-5 — (a) 추천 | V-10 계획서 `:23` · `:247-263`: Q-4 (a) 「§2.B-3과 묶지 않는다」 · 영 §176의2 미확인. 일체 주택 `housingBase`는 `:146` 비례 안분이고 그 ⑧(`:45-58`)에도 정합 검사가 없다 | Q-5 관계 서술. 추천 (a) → **(b) 잠정**. (a)는 V-14가 착수 조건. DB-4 · M-8 조건부로 |
| 7 | Q-3 (b) — 「V-10 Q-2 선례에서 피한 모양」 | V-10 Q-2 (a)는 「고치지 않는다 — 세액 영향 0」(`:21` · `:229-232`). 막힌 상태에서만 보이는 이중 렌더를 남긴 결정이다 | 선례 서술 정정 |

부수 정정(재확인 중 발견): `transfer-tax-schema-self-built-housing.ts`의 「주택에만」 거부 줄은 :46이 아니라 **:48**. F-2 STALE 검사 줄 `building-std-two-parts.ts:210-235`는 `802493714`에서도 틀린 줄이었다 → origin/master `:243` · `:274` · `:283`.

### 13.1 결정 색인(v1.1)

| Q | 추천 | v1.0 대비 |
|---|---|---|
| Q-1 | (a) 부수토지를 뺀다(건물분만) | 같음 · 근거 보강(건물만 소유는 이미 150,000,000) |
| Q-2 | (a) 일체 주택 산식 재사용 | 같음 |
| Q-3 | (a) ③에 있는 부분 칸은 다시 그리지 않음 | 같음 · (b) 선례 서술 정정 |
| Q-4 | (a) 기존 칸 3개 + ⑧ 취득 당시 정합 | 같음 |
| Q-5 | **(b) 잠정** — 정합 검사 없이 비례 안분(일체 주택과 같음) | **바뀜** (a) → (b) |
| Q-6 | (a) 증축 현행 유지 | 같음 |
| Q-7 | (a) 건물은 입력 없으면 던지지 않음 | 같음 · (b) 서술 범위 정정 |
| Q-8 | (a) PR-1 → PR-2 · 선행 조건 충족 | 이유 정정 |

### 13.2 헤드라인 수치(바뀐 것 없음 · v1.1 실측 추가)

- 본인 신축 S1: 현행 400,000,000 / 20,000,000 · totalTax 234,294,808 → 수정 뒤 150,000,000 / 7,500,000 · 220,544,808(일체 주택 대조 S2 실측). v1.1 probe에서 S1 현행값을 다시 재서 같은 값을 얻었다.
- 건물만 소유(소유자 분리) 대조: 150,000,000 / 7,500,000(v1.1 실측).
- 증여자 신축 D2: 312,500,000 / 15,625,000. 건물 + `housing` 직접 API도 같은 값(D2h · 무시). 건물분 기준은 가설 입력 helper 값 46,875,000 / 2,343,750(V-2).

## 14. 구현 — PR-1 본인 신축 (2026-12-24)

사용자 결정 2026-12-24 「모두 권장안으로」: Q-1 (a) · Q-2 (a) · Q-3 (a) · Q-4 (a) · Q-5 (b) · Q-6 (a) · Q-7 (a) · Q-8 (a). 이 절은 PR-1(본인 신축 「건물(토지 제외)」)만 다룬다. PR-2(증여자 신축 · Q-4 · Q-5)는 별도 PR이다.
기준 커밋은 origin/master `1273251b5`다. 착수 전에 이 문서가 인용한 file:line을 그 커밋에서 다시 열었다. 바뀐 줄은 아래 「인용 재확인」에 적었다.

### 14.1 바뀐 파일 (줄은 이 PR 기준)

| 지점 | 파일:줄 | 내용 |
|---|---|---|
| 엔진 | `lib/tax-engine/transfer-tax-self-built-housing-penalty.ts:79` | `unreachableReason`이 주택과 건물을 함께 받는다. 문구는 「일체 주택·건물(토지 제외)에만」 |
| 엔진 | 같은 파일 `:93` | 건물 × 환산 × 영 §164⑨ 공익수용·공매·경락은 받지 않는다(§14.6 한계 1). 조문은 상수 `TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1·2`로 썼다 |
| 엔진 | 같은 파일 `:99` · `:102` | `isBuilding`. 입력 검사 문구의 합계 이름을 건물이면 「기준시가(토지분 + 건물분)」, 주택이면 「주택공시가격」으로 쓴다(`:146` · `:148`) |
| 엔진 | 같은 파일 `:185` | `missingInputDisposition`: 건물은 `"none"`이다(Q-7 a). 입력이 없으면 던지지 않고 종전 기준을 쓴다 |
| 엔진 | 같은 파일 `:218` | 건물이면 echo에 `propertyKind: "building"`을 싣는다. 주택 echo는 키가 없어 바이트가 같다 |
| 타입 | `lib/tax-engine/types/transfer-self-built-housing.types.ts:43` | `SelfBuiltHousingPenaltyEcho.propertyKind?: "building"` |
| ④⑤⑧ 범위 | `lib/calc/self-built-housing-scope.ts:93-95` | 종류 조건: 주택, 또는 건물이면서 부담부증여가 아닐 것. **새 import는 없다**(기본안 · R-5). 매매는 `selfBuiltActive`가, 소유자 분리·토지 취득일 다름은 기존 `isSplitPayloadActive`(`:109`)가 거른다 |
| 같은 파일 | `:114` · `:116` · `:62` | 건물 × §164⑨ 특례는 `null`(엔진 `:93`과 같은 조건). 건물 × 환산이면 `partsInAcqSection: true`(부분 칸을 ③이 그린다) |
| ⑤ | `components/calc/transfer/SelfBuiltHousingShareBlock.tsx:48-50` · `:109` · `:115` · `:142` · `:151` | 건물 × 환산이면 (가) 카드와 양도 당시 기준시가 카드를 그리지 않는다. ③ 칸을 쓴다는 안내(`self-built-building-parts-note`)와 양도가액 구분 라디오만 둔다. 건물 × 감정 × 「구분 표시 없음」은 ③에 부분 칸이 없어서(총액 한 칸) (가) 카드를 그대로 그린다(V-3 실측 — §14.4) |
| ⑧ | `lib/calc/transfer-tax-validate-self-built-housing.ts:21` · `:31-32` · `:52` | 건물용 머리 문구. 「주택공시가격을 나누는 데」 대신 「감정가액을 토지분·건물분으로 나누는 데」. 요구 칸은 같은 술어를 따라 자동으로 바뀐다 |
| ⑫ | `lib/api/transfer-tax-schema-self-built-housing.ts:30` · `:51` | facts에 `isBuilding`을 더했다. 주택도 건물도 아니면 거부한다 |
| ⑫ 단건·다건 | `lib/api/transfer-tax-schema-refines.ts:475` | `isBuilding: propertyType === "building" && transferType !== "burdened_gift" && burdenedGiftInfo === undefined` |
| ⑩ 컴패니언 | `lib/api/transfer-tax-schema.ts:462` | `isBuilding: c.assetKind === "building" && c.burdenedGiftInfo === undefined`(M-10) |
| ⑦ | `lib/tax-engine/transfer-tax-self-built-display.ts:61` · `:89-103` · `:132` | 건물 echo는 「주택공시가격」 대신 「기준시가」로 쓴다. 고지 머리와 해석례 문장도 건물용이다(「확인 필요」 1회). 결과 카드·상세명세서·PDF는 `selfBuiltPenaltyView`를 읽고, 신고서 각주·자산별 줄(`selfBuiltPenaltyFilingNote` · `selfBuiltPenaltyBasisFormula`)은 「본인 신축 건물 가산세」·「건물분 환산취득가액」처럼 주택·건물 공통 문구라 고치지 않았다(V-8 — 소비처 `SelfBuiltPenaltyCard` · `DetailedStatementLateStages` · `DetailedStatementFormulaBuilders` · `FilingFormTableHelpers` · `FilingFormTableAggregateHelpers` · `lib/pdf/ResultPdfTransferSections` grep) |

고치지 않은 것: `lib/tax-engine/transfer-tax-finalize.ts`(739줄 그대로) · `transfer-tax-loss-return.ts` · `lib/calc/building-std-two-parts.ts` · ④ 와이어 `transfer-tax-api-self-built-housing.ts` · ⑬⑭. finalize와 손실 조기반환은 같은 축 함수를 읽으므로 leaf만 고쳐도 함께 따라온다. ⑥은 없다.

14 동기화 점검: ①②③ 변경 없음(F-2 부분 칸 재사용) · ④ 범위 술어 · ⑤ · ⑥ 없음 · ⑦ · ⑧ 같은 술어 + 문구 · ⑨ 없음 · ⑩ 컴패니언 facts · ⑪ 없음 · ⑫ refines facts · ⑬⑭ 키 이름이 같아 그대로 통과(B1 · B5 · B11 실측).

파일 크기: 엔진 leaf 294 → 311줄 · scope 122 → 137 · ⑤ 146 → 160 · 표시 153 → 174. 모두 700줄 아래다.

madge(`npx madge --circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 수정 전 **1220** · 수정 뒤 **1220**(같음). 제품 코드에 새 import가 없다.

### 14.2 인용 재확인 (`1273251b5`)

- `self-built-housing-scope.ts:82`(종류 조건) · `:96`(`isSplitPayloadActive`) · `transfer-tax-self-built-housing-penalty.ts:71-73` · `transfer-tax-finalize.ts:351-360` · `transfer-tax-schema-self-built-housing.ts:48` · `transfer-tax-schema-refines.ts:486` · `transfer-tax-schema.ts:457`: §2의 인용과 같은 내용이다. 단 refines의 facts 줄은 `:474`, 컴패니언 facts 줄은 `:461`로 옮겨 있었다.
- `building-std-two-parts.ts`: `buildingStdTwoPartsApplies` `:38-46` · STALE `:243` · `buildingStdTwoPartsError` `:274` · `buildingStdAcqPartsError` `:283`. 모두 §4.3 인용과 같다.
- V-11(양도 당시 토지분이 같은 값인지): 「건물(토지 제외)」은 면적 시나리오가 `same` 하나뿐이다(`AssetAreaSection.tsx:106` 주석 · 마이그레이션 `calc-wizard-asset-migrate.ts:381-382`가 `same`으로 되돌린다). 그래서 ④ `selfBuiltLandStdAtTransfer`(`resolveLandStdAtTransfer` = 양도시 ㎡당 × `transferArea`)와 F-2 `buildingTransferLandStd`(같은 곱)가 같은 값이다. 취득 당시 면적도 둘 다 `acquisitionArea`다. B1 본문의 `landStdPriceAtTransfer` 240,000,000으로 확인했다.
- V-12(옛 저장값): 환산이면 F-2 ⑧(`transfer-tax-validate-acquisition.ts:576`)이 이 축의 ⑧(`:692`)보다 먼저 빈 부분 칸을 지목한다 — B12.

### 14.3 테스트

새 파일 4개.

| 파일 | 건수 | 내용 |
|---|---|---|
| `__tests__/api/transfer.route.self-built-building-base.anchor.test.ts` | 16 | B1~B14(§7.1) — 폼 → ⑧ → ④ → route. B12(옛 저장값 ⑧) · B13(감정 ⑧ 문구) · B10b(부담부증여 건물 ⑫) · B14(§164⑨ 공매) · B1 안의 ⑦ 문구 단언을 더했다 |
| `__tests__/calc/self-built-building-scope-parity.anchor.test.ts` | 4 | V-13 parity — 건물 × 취득원인 5 × 양도유형 3 × 소유 3 × 날짜 플래그 4(원본 플래그만 켜진 잔재 · 날짜만 남은 잔재 포함) × 위치 2. 모든 칸에서 `selfBuiltHousingScope !== null` ⇔ `buildingStdTwoPartsApplies` |
| `__tests__/components/self-built-building-share-ui.anchor.test.tsx` | 5 | §7.2 DOM — `CompanionAcqPurchaseBlock` 실제 마운트. 부분 칸 4개 각 1개(첫 자산·함께 양도) · 감정 직접 · 감정 구분 없음 · 구별력 |
| `e2e/transfer-self-built-housing-base.spec.ts` SB-13(기존 파일에 추가) | 1 | 부분 칸 각 1개 · 본문 `selfBuiltHousing` 5값 · 신고서 가산세액 7,500,000 · 결과 카드 문구 · pageerror 0 |

수정 전 실패(소스 변경만 되돌리고 anchor 파일은 둔 채 실행): route anchor **7건 실패 / 7건 통과**(B13 · B14 추가 전 14건 기준). 실패한 것은 B1 · B2 · B3 · B4 · B5 · B10 · B11이다. B1~B4의 수정 전 값은 400,000,000 / 20,000,000(B1 · B2) · 300,000,000 / 15,000,000(B3 · B4)이고, B5 자산 2는 80,000,000 / 4,000,000, B10 · B11은 400(⑫ 「주택에만」)이었다 — §1 실측과 같다. 통과한 대조군은 B6 · B7 · B7b · B8 · B9 · B10b · B12였다. 되돌린 뒤 `git apply`로 복원했다(diff 9파일 같음).

뮤테이션(파이썬 치환 → 새 anchor 3파일 실행 → 원복 · 원복 뒤 `git diff --stat` 같음):

| # | 뮤테이션 | 잡은 anchor |
|---|---|---|
| M-1 | 엔진 건물 허용 되돌림 | B1 · B2 · B3 · B4 · B5 · B10 · B11 (7건) |
| M-2 | scope 종류 조건 되돌림 | parity · DOM · B1~B5 · B13 (14건) |
| M-3 | scope의 부담부증여 제외를 뺌 | B7b |
| M-4 | 건물 입력 부재 시 던지게(Q-7 b) | B9 |
| M-5 | 구분 기재 무시(Q-2 b) | B2 |
| M-6 | ⑤ 건물 분기 제거(부분 칸 이중 렌더) | DOM 환산 2건 |
| M-10 | 컴패니언 facts 되돌림 | B5(route 400) |
| M-12 | ⑦ 건물 문구 분기 제거 | B1 표시 단언 |
| M-13 | ⑫ 단건 facts의 부담부증여 제외를 뺌 | B10b — 처음엔 살아남았다(엔진도 400이라 상태 코드만으로는 못 가림). B10b가 ⑫ `fieldErrors`를 보도록 고친 뒤 잡힘 |
| M-14 | scope의 §164⑨ 건물 제외를 뺌 | parity §164⑨ 사례 |
| M-15 | 엔진의 §164⑨ 건물 제외를 뺌 | B14 — 처음엔 살아남았다(해당 anchor 없음). B14를 더한 뒤 잡힘 |

M-7 · M-8 · M-9 · M-11은 PR-2(증여자 신축) 몫이다. M-3은 §8대로 부담부증여 건물(B7b)로 쟀다.

기대값을 바꾼 기존 테스트(의도한 이유 — 「건물(토지 제외)」이 이제 범위 안이다). 모두 「범위 밖」 대조군을 건물에서 범위 밖으로 남는 다른 자산으로 바꿨다:

| 파일 | 옛 → 새 |
|---|---|
| `__tests__/api/transfer.route.self-built-housing-base.anchor.test.ts` RS-4 | 「비주택 건물」 400 → 「주택·건물 외 자산(토지)」 400 · 다건 「(비주택)」 건물 → 토지. 건물은 이제 200(B10 · B11) |
| `__tests__/tax-engine/transfer-tax/self-built-housing-penalty.anchor.test.ts` [G] | 「비주택 건물」 거부 → 「주택·건물 외 자산(토지)」 거부 |
| `__tests__/calc/self-built-housing-scope.anchor.test.ts` | 「비주택(건물 단독)」 null → 「건물만 소유(소유자 분리)」 null |
| `__tests__/calc/self-built-housing-ui-wiring.anchor.test.ts` N | 「비주택(건물 단독)」 → 「건물만 소유(소유자 분리)」 |
| `__tests__/components/self-built-housing-share-ui.anchor.test.tsx` | 「비주택」 카드 없음 → 「건물만 소유(소유자 분리)」 카드 없음 |
| `__tests__/components/self-built-housing-penalty-results.ui.anchor.test.tsx` | `OFF_BUILDING`(echo 없는 건물 · 가산세 25,000,000 · 종전 문구)을 화면 경로에서 직접 API 경로로 옮겼다 — ④ 본문에서 `selfBuiltHousing`을 뺀 채 보낸다(Q-7 a). 화면 경로의 같은 자산은 이제 건물분 echo가 생긴다(그 시료는 취득 당시 총액 2억 ≠ 토지분 1억 + 건물분 6천만이라 화면에서는 F-2 ⑧이 막는 조합이다). 기대값 25,000,000과 「종전 문구」 단언은 그대로다 |
| `e2e/transfer-self-built-housing-base.spec.ts` SB-5 | 「비주택(건물 단독)」 카드 없음 → 「건물(토지 제외) · 건물만 소유」 카드 없음 |

이 밖의 기존 시료 값은 바뀌지 않았다(V-10 — 아래 회귀에서 다른 실패 0건). 엔진 단위 anchor `self-built-housing-penalty.anchor.test.ts:284`(토지 정보 없는 건물 500,000,000 / 25,000,000)는 Q-7 a라 그대로다.

실행:
- 대상 묶음(이름에 self-built · donor-built · 114-2가 든 테스트 54파일): **964건 통과**.
- `npx tsc --noEmit -p .`: **0건**.
- 넓은 회귀 `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,921파일을 150개씩 40묶음으로: **5,920파일 통과 · 1파일 건너뜀 · 76,967건 통과 · 실패 0** (todo 307 · skip 14는 기존 표시).
- E2E(`E2E_PORT=3102 npx playwright test … --retries=0 --workers=1`): `transfer-self-built-housing-base.spec.ts` 12건(SB-13 포함) · `transfer-split-building-penalty.spec.ts` 2건 · `transfer-companion-self-built-penalty.spec.ts` · `transfer-extension-appraisal-penalty.spec.ts` · `transfer-self-built-housing-164-9.spec.ts` 16건 — **모두 통과**(headless · 사람이 브라우저로 직접 본 확인은 아님).
- 임시 probe(`__tests__/api/zz-probe-sb-building.test.ts` — 수정 전 B1~B5 값 실측)는 지웠다.

### 14.4 바뀐 시료 값 (옛 → 새)

| 시료 | 기준 | 가산세 | totalTax |
|---|---|---|---|
| B1 단건 환산 | 400,000,000 → **150,000,000** | 20,000,000 → **7,500,000** | 234,294,808 → **220,544,808** |
| B2 구분 기재(토지 7억 · 건물 3억) | 400,000,000 → **112,500,000** | 20,000,000 → **5,625,000** | 234,294,808 → **218,482,308** |
| B3 감정 3억 · 구분 표시 없음 | 300,000,000 → **112,500,000** | 15,000,000 → **5,625,000** | 271,298,808 → **260,986,308** |
| B4 감정 3억 · 건물 감정가액 1억 | 300,000,000 → **100,000,000** | 15,000,000 → **5,000,000** | (기준·가산세만 단언 — route 실측으로 V-2 닫음) |
| B5 함께 양도 자산 2 | 80,000,000 → **30,000,000** | 4,000,000 → **1,500,000** | 337,561,400 → **334,811,400** |
| B10 · B11 직접 API(단건 · 다건) + `selfBuiltHousing` | 400 → **200 · 150,000,000** | → **7,500,000** | — |

결정세액(가산세 전)은 모두 그대로다(B1 · B2 192,995,280 · B3 231,635,280). 그대로인 대조군: B6 증축 37,500,000 / 1,875,000 · B7 건물만 소유 150,000,000 / 7,500,000 · totalTax 80,718,792 · B8 실가 0 · B9 직접 API(입력 없음) 400,000,000 / 20,000,000.

V-3(DOM): 환산 건물은 ③(`CompanionAcqStdPriceSection` 두 칸)이 취득·양도 당시 부분 칸 4개를 그린다. `LandBuildingSaleSplitSection`도 `showStdCard`가 참이면 양도 당시 기준시가 카드를 같이 그린다(그래서 건물이면 끈다). 감정 건물은 ③에 총액 칸 하나뿐이라(`acq-std-field-single.anchor.test.tsx` 골든 「building/app」 1칸과 같음) 「구분 표시 없음」의 (가) 칸을 ⑤가 그린다.

### 14.5 계획과 달라진 점

- **감정 + 「구분 표시 없음」의 (가) 칸은 ⑤가 그린다.** §4.3 ⑤는 건물이면 (가) 카드를 그리지 않는다고 적었다. DOM으로 재 보니 감정 방식의 ③에는 부분 칸이 없었다(위 V-3). 그 카드를 숨기면 ⑧이 요구하는 칸이 화면에 없게 된다(막다른 길). 그래서 「그리지 않는다」를 환산에만 적용했다(`partsInAcqSection`). 감정에서 부분 칸을 고치면 F-2 기록(`withBuildingStdTotals` — `building-std-two-parts.ts:203`)이 취득시 총액을 토지분 + 건물분으로 다시 쓴다. F-2(건물 기준시가 = 토지분 + 건물분)와 같은 규칙이다.
- **건물 × 환산 × 영 §164⑨ 공익수용·공매·경락은 범위에서 뺐다**(scope `:114` · 엔진 `:93`). → 리뷰 반영(§14.7)으로 2호 공매·경락은 범위에 넣었다. 1호 공익수용만 뺀 채 ⑤에 고지를 띄운다. 건물의 1호 특례 분모는 ㎡당 단가 트랙(`applyExpropriationValuation` — 토지 ㎡당 단가 × 면적)이다. 「합계 × 토지:건물 비율」 규칙이 그 분모에 맞는지 확인하지 않았다. 그래서 이 조합은 종전 기준(자산 전체)으로 둔다. 감정은 양도 당시 기준시가를 쓰지 않아 범위 안이다.
- **⑫ 부담부증여 건물은 거부한다**(B10b). 엔진도 부담부증여 분기(`assertBgSelfBuiltHousingInput`)에서 주택이 아니면 던진다. ⑫가 먼저 같은 사유로 막는다.
- parity 격자에서 `selfOwns` 빈 값은 뺐다. 폼에는 그 값이 없다(타입이 필수이고 정규화 `calc-wizard-asset-migrate-rental-split.ts:428`이 `"both"`로 채운다). 넣으면 F-2는 `"both"`로, ④ `isSplitPayloadActive`는 분리로 읽어 둘이 갈린다. 이 차이는 이 PR 전부터 있었고 scope는 ④ 쪽을 따른다.

### 14.6 남은 한계

1. (§14.7로 바뀜) 건물 × 환산 × 영 §164⑨1호 공익수용만 자산 전체 기준이다 — ⑤가 고지한다. 2호 공매·경락은 건물분 기준이다. 건물의 1호 특례 분모 문제는 §14.7.4.
2. 직접 API로 건물을 보내면서 `selfBuiltHousing`을 빼면 종전 기준(자산 전체)이다(Q-7 a · B9). 엔진은 건물 기준시가가 나목만인지 토지분이 합쳐진 것인지 모른다.
3. 직접 API에서 건물 총액 ≠ 토지분 + 건물분이면 `apportionByStdPrice`가 비례로 나눈다(건물분 ≠ N). 화면 경로는 F-2 ⑧ STALE이 막는다. 표시 문구는 이 경우도 맞게 「비율로 나눈 값(합계가 같으면 건물 기준시가 그대로)」으로 썼다.
4. 증축의 구분 기재 차이(Q-6 a) — 37,500,000 vs 28,125,000(산술). 그대로다.
5. 부담부증여 K-5/K-7 건물(V-5) · GB 건물 카드 숫자(V-4)는 범위 밖이다.
6. 정면 해석례 미확보(V-1) — 결과 화면 고지에 「확인 필요」를 둔다.
7. PR-2(이월과세 증여자 신축 · Q-4 · Q-5 (b) · DB-0~DB-6 · M-7~M-9 · M-11)는 아직이다.

### 14.7 리뷰 반영 (2026-12-24)

리뷰 지적(중간): 본인 신축 「건물(토지 제외)」을 환산으로 계산하고 영 §164⑨(공익수용 1호 · 공매·경락 2호)로 양도하면, 가산세 기준에 토지분이 그대로 남는다. 화면 어디에도 그 사실이 보이지 않는다. 사용자 결정 Q-1 (a)는 같은 날 취득한 건물 전부에서 토지분을 빼는 것이고, §164⑨를 예외로 둔 Q는 없다.

#### 14.7.1 재확인 (임시 probe · 폼 → ⑧ → ④ → route · 수정 전)

| 시료(B1 숫자 + 아래) | ⑧ | 본문 `selfBuiltHousing` | 가산세 기준 / 가산세 | echo |
|---|---|---|---|---|
| 2호 공매·경락 · 경락가 350,000,000 | 0건 | 없음 | 457,142,857 / 22,857,142 · totalTax 213,314,386 | 없음 |
| 2호 · 경락가 500,000,000(특례 불발) | 0건 | 없음 | 400,000,000 / 20,000,000 | 없음 |
| 1호 공익수용 · 보상 ㎡당 2,000,000 · 보상 기초 ㎡당 2,200,000 | 0건 | 없음 | 800,000,000 / 40,000,000 | 없음 |
| 대조 — 같은 숫자의 일체 주택 · 2호 | 0건 | 있음 | 214,285,714 / 10,714,285 | 있음(`sec164_9: auction`) |

지적이 맞다(확인). 원인은 scope `self-built-housing-scope.ts:114`(옛 줄)와 엔진 `transfer-tax-self-built-housing-penalty.ts:93`(옛 줄)의 같은 제외 조건이다. echo가 없어서 결과 카드·상세명세서·PDF·신고서 각주가 모두 그리지 않았고, ⑤도 `null`이었다.

#### 14.7.2 판단

- **2호 공매·경락 — 축을 연다(선택지 1).** 이 특례의 분모는 `applyAuctionValuation`이 기준시가 **합계**에서 고른 min(합계, 경락가)이다(`transfer-tax-expropriation-valuation.ts:193-213`). 일체 주택의 2호와 같은 모양이라, 일체 주택 §164⑨ 축(Q-12 후속 PR-A — 사용자 확정)과 같은 규칙(H_T′ × N_T ÷ (L_T + N_T))을 그대로 쓸 수 있다. Q-1 (a)를 이 조합에도 적용하는 것이고 새 해석은 아니다.
- **1호 공익수용 — 범위 밖 그대로 두고 ⑤에 고지(선택지 2).** 건물의 1호 분모는 합계가 아니라 `applyExpropriationValuation`의 ㎡당 단가 × 면적이다(`transfer-tax-expropriation-valuation.ts:101-146`). 위 probe에서 그 분모는 200,000,000(보상 ㎡당 2,000,000 × 100㎡)이었고, 후보 「기준」 ㎡당 2,400,000은 토지 공시지가 칸 값이다. 합계(400,000,000)가 아닌 이 값을 토지분·건물분 비율로 나누는 것은 근거가 없다. 그래서 축을 열지 않고, 칸이 없는 대신 «가산세 기준에 토지분이 포함된다 · 확인 필요» 고지를 ⑤에 띄운다.
- 1호를 고지로만 남긴 것은 사용자 결정 Q-1 (a)를 좁힌 것이다. **사용자 확인 필요**(V-15): 1호 공익수용 건물의 가산세 기준을 (가) 지금처럼 자산 전체 + 고지로 둘지, (나) 1호 분모 문제(§14.7.4)를 먼저 풀고 건물분으로 바꿀지.

#### 14.7.3 바뀐 파일 (줄은 이 커밋 기준)

| 지점 | 파일:줄 | 내용 |
|---|---|---|
| 엔진 | `lib/tax-engine/transfer-tax-self-built-housing-penalty.ts:94-97` | 건물 × 환산 제외를 1호(`transferCause === "public_expropriation"`)로 좁혔다. 문구는 1호만 인용(`TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1`). 머리 주석 「건물(토지 제외)」 절 ② |
| ④⑤⑧ 범위 | `lib/calc/self-built-housing-scope.ts:130` | 건물 × 1호면 내부 표식을 돌려준다(공개 함수 `selfBuiltHousingScope` `:92-95`는 여전히 `null` — ④·⑧ 범위 밖 그대로). 2호는 범위 안 |
| 같은 파일 | `:101-103` | `selfBuiltBuildingExpropriationExcluded` — ⑤ 고지 전용 술어. 다른 조건(본인 신축·매매·신축·5년 창·분리 아님·PHD 아님)은 범위 함수와 같은 경로(`resolveScope`)로 판정한다 |
| 같은 파일 | `:132` | 특례와 `partsInAcqSection`을 함께 싣는다. 종전 식은 특례가 있으면 `partsInAcqSection`을 빠뜨려 ⑤가 부분 칸을 다시 그렸다(M-18) |
| ⑤ | `components/calc/transfer/SelfBuiltHousingShareBlock.tsx:46-56` | 범위 밖이고 1호 고지 술어가 참이면 고지 카드만 그린다(`self-built-building-sec164-9-1-excluded`). 칸은 없다 |
| 같은 파일 | `:77-85` | 건물 × 2호 특례 안내는 「양도 당시 기준시가는 … (기준시가·공매·경락가액 중 작은 금액)」 · 「위 «양도시 기준시가»의 토지분·건물분 비율」로 쓴다(주택공시가격 문구 아님) |
| ⑦ | `lib/tax-engine/transfer-tax-self-built-display.ts:36-43` | `sec164_9HousingLine`에 `building` 인자(기본 false — 증여자 신축 표시 호출은 그대로). 건물이면 「양도 당시 기준시가 … 기준시가 …·공매·경락가액 … 중 작은 금액」 |
| 같은 파일 | `:78-83` · `:111-117` | 건물 × 특례 고지(「확인 필요」 한 번) · 건물 산식에 특례 줄과 「(특례 적용 금액)」 |

고치지 않은 것: ⑧ · ⑫(정적 조건에 §164⑨가 없다 — 엔진이 1호를 거부한다) · ④ 와이어 · ⑬⑭ · finalize · `building-std-two-parts.ts`. 제품 코드 import 변화는 ⑤가 같은 모듈의 이름 하나를 더 가져온 것뿐이다. madge: 수정 전 **1220** · 수정 뒤 **1220**.

파일 크기: 엔진 leaf 311 → 314 · scope 137 → 153 · ⑤ 160 → 176 · 표시 174 → 189. 모두 700줄 아래다.

#### 14.7.4 범위 밖 기존 결함 (기록만)

- **건물(토지 제외) × 영 §164⑨1호 ㎡당 단가 트랙의 분모** — F-2 건물의 기준시가는 토지분 + 건물분인데, 1호 분모는 min(㎡당 기준, 보상 ㎡당, 보상 기초 ㎡당) × 면적이고 화면 경로의 ㎡당 기준은 토지 공시지가 칸 값(2,400,000)이다. probe: 분모 200,000,000(합계 400,000,000의 절반) · 환산취득가액·가산세 기준 800,000,000 · 가산세 40,000,000. 양도차익에도 같은 분모가 들어간다. 이 PR 전부터 있던 동작이고 F-2 이전 설계다 — **확인 필요**(V-16). 이 계획서는 고치지 않는다.

#### 14.7.5 테스트

anchor를 먼저 쓰고, 소스 4파일만 되돌린 채 실행했다: **5건 실패 / 25건 통과**(새 anchor 3파일 30건). 실패: B15 · B14(route) · parity §164⑨ 사례 · DOM 2호 · DOM 1호 고지. 통과한 대조군: B14b(1호 직접 API 400 — 종전에도 400) · B16(1호 폼 경로 본문 없음). 이어 함께 양도 B5b 2건을 더하고 다시 되돌려 재보니 **6건 실패 / 26건 통과**(B5b 2호가 더해짐 · B5b 1호는 대조군 통과). 되돌린 뒤 `git apply`로 복원했다(`git diff --stat` 같음).

| 파일 | 바뀐 것 |
|---|---|
| `__tests__/api/transfer.route.self-built-building-base.anchor.test.ts` | B15 추가(2호 폼 경로 — 171,428,571 / 8,571,428 · 결정세액 171,065,028 · totalTax 197,600,100 · echo · ⑦ 문구 · 「확인 필요」 1회) · B16 추가(1호 폼 경로 — 본문·echo 없음 · 200) · B14 기대값 **400 → 200 · 171,428,571 / 8,571,428**(2호 직접 API — 의도한 변경) · B14b 추가(1호 직접 API 400 · 「§164⑨ 1호」) |
| 같은 파일 B5b | 함께 양도 두 번째 자산 — 2호(경락가 7억): 컴패니언 본문 `selfBuiltHousing` 있음 · 그 자산 42,857,142 / 2,142,857 · echo 있음 / 1호: 본문·echo 없음 · 200 |
| `__tests__/calc/self-built-building-scope-parity.anchor.test.ts` | §164⑨ 사례: 2호 **null → `{ sec164_9: "auction", partsInAcqSection: true }`**(의도한 변경) · 1호 null 그대로 · 1호+2호 잔재는 1호 우선(null) · 고지 술어 참/거짓 5칸 |
| `__tests__/components/self-built-building-share-ui.anchor.test.tsx` | DOM 2호(카드·「양도 당시 기준시가는」·부분 칸 각 1개) · DOM 1호(카드 없음 · 고지 「토지분」「확인 필요」「§164⑨ 1호」) · 구별력 사례에 고지 없음 단언 |
| `e2e/transfer-self-built-housing-base.spec.ts` | SB-14(2호 — 카드 · 안내 · 부분 칸 각 1개 · 본문 · 결과 카드 산식 · 고지 「공매·경락 특례」 · 신고서 가산세액 8,571,428) · SB-15(1호 — 카드 0 · 고지 · 본문 없음) |

뮤테이션(파이썬 치환 → 새 anchor 3파일 → 원복 · 원복 뒤 `git diff --stat` 같음) — **9건 모두 잡힘**:

| # | 뮤테이션 | 잡은 anchor |
|---|---|---|
| M-16 | 엔진이 2호도 제외 | B15 · B14 |
| M-17 | scope가 2호도 제외 | B15 · parity · DOM 2호 |
| M-18 | 특례면 `partsInAcqSection` 빠짐(종전 식) | parity · DOM 2호(부분 칸 2개) |
| M-19 | ⑤ 1호 고지 제거 | DOM 1호 |
| M-20 | ⑦ 건물 특례 줄 제거 | B15 |
| M-21 | ⑦ 건물 특례 고지 → 일반 건물 고지 | B15 |
| M-22 | ⑤ 건물 특례 안내를 주택 문구로 | DOM 2호 |
| M-23 | 엔진 건물 1호 제외 제거 | B14b |
| M-24 | 1호 고지 술어가 2호에도 참 | B15 · parity · DOM 2호 |

바뀐 시료 값(옛 → 새): 2호 경락가 350,000,000 건물 — 가산세 기준 457,142,857 → **171,428,571** · 가산세 22,857,142 → **8,571,428** · totalTax 213,314,386 → **197,600,100**(결정세액 171,065,028 그대로). 1호 건물과 그 밖의 시료는 그대로다.

실행:
- `npx tsc --noEmit -p .`: **0건**.
- 대상 묶음(이름에 self-built · donor-built · 114-2 · 164-9 · expropriation · auction이 든 테스트 100파일): **1,306건 통과**(B5b 추가 전). B5b 추가 뒤 route anchor 단독 21건 통과.
- 넓은 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,921파일을 150개씩 40묶음으로: **5,919파일 통과 · 1파일 실패 · 1파일 건너뜀 · 76,973건 통과 · 1건 실패**(todo 307 · skip 14는 기존 표시). 실패 1건은 `__tests__/calc/gb-bg-carryover-donor-price-residue.test.ts`(부담부증여 ⑧ 안내 문구 — 이 변경과 무관한 경로)였고, 단독 실행 3건 통과 · 같은 묶음 150파일 재실행 1,843건 통과로 재현되지 않았다(부하 중 간헐).
- E2E: `E2E_PORT=3102 npx playwright test … --retries=0 --workers=1`: `transfer-self-built-housing-base.spec.ts` **14건 통과**(SB-14 · SB-15 포함) · `transfer-self-built-housing-164-9.spec.ts` + `transfer-companion-self-built-penalty.spec.ts` **13건 통과**(headless · 사람이 브라우저로 직접 본 확인은 아님).
- 임시 probe 2개(`__tests__/calc/zz-probe-bldg-164-9.test.ts` — §14.7.1 표 · `__tests__/calc/zz-probe-bldg-comp.test.ts` — 함께 양도 값 실측)는 지웠다.

#### 14.7.6 남은 한계

1. 1호 공익수용 건물은 자산 전체 기준 + ⑤ 고지다(사용자 확인 필요 V-15). 결과 화면·PDF·신고서에는 고지가 없다 — echo가 없는 경로라서다. 입력 화면에서만 보인다.
2. 1호 ㎡당 단가 트랙 분모(§14.7.4 · V-16)는 그대로다.
3. 2호 건물의 정면 해석례(특례 금액을 토지·건물로 나누는 것)는 확인하지 못했다 — 결과 고지에 「확인 필요」를 한 번 둔다(일체 주택 2호와 같은 문장 구조).

## 15. 구현 — PR-2 이월과세 증여자 신축 (2026-12-24)

사용자 결정 2026-12-24 「모두 권장안으로」: Q-1 (a) · Q-2 (a) · Q-4 (a) · Q-5 (b) · Q-6 (a) · Q-7 (a) · Q-8 (a). 이 절은 PR-2만 다룬다.
브랜치 `fix/donor-built-114-2-building-base`는 PR-1 브랜치(`fix/self-built-114-2-building-base` · `e6e23b0d3`) 위에 쌓았다. 기준은 origin/master `1273251b5` + PR-1 두 커밋이다.

### 15.1 인용 재확인

착수 전에 §2.3 · §4.4가 인용한 줄을 이 브랜치에서 다시 열었다. 내용은 모두 같았다.
- 엔진 `transfer-tax-carryover-donor-penalty.ts`: `assertDonorBuiltInput` `:113-129`(주택만 `db.housing` 검사) · `withDonorBuiltPenalty` `:225`(주택 → `housingBase`) · `:236-245`(비주택 신축 = 자산 전체) · `housingBase :146`(`apportionByStdPrice(conv.denominator, L_T, N_T)`).
- ④ `transfer-tax-api-donor-built.ts:51` · 범위 `donor-built-scope.ts:44-46` · ⑤ `CarryoverDonorBuiltSection.tsx:95` · ⑧ `transfer-tax-validate-donor-built.ts:45`.
- V-2(D2 재측정): 수정 전 실행에서 D2(단건 · 양도가 531,250,000 · 건물분 입력 없음)는 기준 312,500,000 · 가산세 15,625,000 · 결정세액 53,487,400 · totalTax 76,023,640이었다(DB-6 — 수정 전·후 같은 값). D2h(같은 본문 + `donorBuilt.housing`)도 수정 전에는 312,500,000 / 15,625,000이었다(DB-0 수정 전 실패 값). §1.3 표와 같다.
- V-3(DOM): 단건은 판매 블록이 양도가액 한 칸뿐이라(`AssetSectionTransfer` — 단건은 `"actual"` 모드) 양도 당시 토지분·건물분 칸이 화면 어디에도 없었다. 함께 양도·안분에서만 판매 블록(`BuildingSaleStdParts`)이 그렸다. 그래서 양도 당시 두 칸은 ③ 증여자 신축 카드 (나)가 그리고, 판매 블록은 읽기 전용 합계 + 안내로 바꿨다(아래 ⑤ · §15.5).

### 15.2 바뀐 파일 (줄은 이 PR 기준)

| 지점 | 파일:줄 | 내용 |
|---|---|---|
| 엔진 | `lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:102-112` | 건물이 `housing`을 보낼 때: 증축이면 거부(Q-6 a — 증축 부분 기준), 영 §164⑨1호 공익수용이면 거부(PR-1 §14.7과 같은 제외 · 조문은 상수 `TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1`) |
| 엔진 | 같은 파일 `:125` | 건물 + `housing`이면 일체 주택과 같은 입력 검사(필수 칸 · 양수). `housing`이 없으면 검사하지 않는다(Q-7 a) |
| 엔진 | 같은 파일 `:244` · `:303` | 건물 + `housing`이면 `housingBase`(일체 주택 산식 — Q-2 a)를 쓴다. echo에 `propertyKind: "building"`을 싣는다(주택 echo는 키가 없어 바이트가 같다). `housing`이 없는 건물은 종전 기준(`:257` 주석 정정) |
| 타입 | `lib/tax-engine/types/transfer-carryover.types.ts:531` | `DonorBuiltPenaltyEcho.propertyKind?: "building"` |
| ④⑤⑧ 범위 | `lib/calc/donor-built-scope.ts:48` · `:61` · `:71` | `donorBuiltNeedsHousingSplit` = 주택 또는 `donorBuiltBuildingBase === "split"`(건물 · 신축 · 부담부증여 아님 · 1호 공익수용 아님). 1호는 `"expropriation_excluded"`(⑤ 고지 전용). `donorBuiltBuildingTransferPartsInSection` = 범위 안 + 토글 ON + 건물 split — 판매 블록이 두 칸을 다시 그리지 않는 조건. **새 import 없음**(기본안 · R-5) |
| ⑧ | `lib/calc/transfer-tax-validate-donor-built.ts:48-77` | 건물용 문구. Q-4 a: 증여자 취득 당시 토지분(㎡당 × 면적 — `calcLandStdPriceAtAcq`) + 건물분 ≠ `donorStandardPriceAtAcquisition`이면 `carryover.donorBuiltBuildingStdAtAcq` 칸을 지목해 막는다(자동 채움 없음). 일체 주택은 결합 공시라 검사하지 않는다. 양도 당시 합계 검사는 없다(Q-5 b) |
| ⑤ | `components/calc/transfer/CarryoverDonorBuiltSection.tsx:101-102` · `:179-186` · `:188-203` · `:224-228` | 건물 신축이면 (가) 증여자 취득 당시 칸 3개 + (나) 양도 당시 두 칸·양도가액 구분(기존 `LandBuildingSaleSplitSection`)을 그린다. 안내 문구는 「주택공시가격」 대신 「기준시가(토지분 + 건물분)」. 1호 공익수용이면 칸 없이 고지(`donor-built-building-sec164-9-1-excluded`)만 |
| ⑤ 판매 블록 | `components/calc/transfer/BuildingSaleStdParts.tsx:40-51` · `CompanionSaleModeBlock.tsx:333` | 증여자 신축 건물(`donorBuiltBuildingTransferPartsInSection`)이면 두 칸 대신 읽기 전용 합계 + 안내(`sale-std-parts-donor-built`). 위치 인자 `isNonPrimary`를 넘긴다 |
| ⑦ | `lib/tax-engine/transfer-tax-carryover-donor-display.ts:47-48` · `:111-118` · `:133-134` | 건물 echo는 「기준시가」 문구 · §164⑨2호 줄도 건물용(`sec164_9HousingLine(…, true)`) · 고지는 건물용 한 문장(「확인 필요」 1회). 결과 카드·상세명세서·신고서·PDF는 모두 `donorBuiltPenaltyView`/`donorBuiltPenaltyFilingNote`를 읽는다(V-8 — `donorBuiltPenalty` 소비처 grep: `CarryoverDonorBuiltPenaltyCard` · `DetailedStatementLateStages` · `FilingFormTableHelpers` · `FilingFormTableAggregateHelpers` · `filing-head-pdf-rows` · `lib/pdf/ResultPdfTransferSections` · `BundledAllocationCard` · `MultiGbAssetGroup`. `housingSplit`을 직접 읽는 곳은 없다). 신고서 각주 「건물분 환산취득가액」은 공통 문구라 그대로다 |

고치지 않은 것: ⑫(`transfer-tax-schema-donor-built.ts` — 이미 건물의 `housing`을 받는다 · §4.4) · ④ 와이어 `transfer-tax-api-donor-built.ts`(같은 술어를 읽는다) · ⑬⑭ · `lib/calc/building-std-two-parts.ts` · `transfer-tax-finalize.ts` · 손실 조기반환(같은 `penaltyAxis`를 읽는다).

14 동기화 점검: ①②③ 변경 없음(이월과세 칸 3개 · 자산 수준 양도 당시 칸 재사용) · ④ 범위 술어 · ⑤ · ⑥ 없음 · ⑦ · ⑧ · ⑨⑩⑪ 없음 · ⑫ 변경 없음(DB-0 · DB-1 · DB-2가 200으로 확인) · ⑬⑭ 키 이름이 같아 그대로 통과(DB-1 · DB-2 본문 → 엔진 echo).

파일 크기: 엔진 465 → 487 · 범위 51 → 78 · ⑧ 60 → 82 · ⑤ 236 → 263 · 표시 170 → 183 · 판매 블록 71 → 87. 모두 700줄 아래다.

madge(`npx madge --circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 수정 전 **1220** · 수정 뒤 **1220**(같음). 새 lib import는 ⑧ → `transfer-tax-split-acq-mode`(④ 와이어가 이미 같은 모듈을 import한다) 하나뿐이다.

### 15.3 테스트

새 파일 2개 + 기존 파일 보강.

| 파일 | 건수 | 내용 |
|---|---|---|
| `__tests__/api/transfer.route.carryover-donor-built-building-base.anchor.test.ts` | 16 | DB-0~DB-7(§7.1). DB-1 단건 · DB-2 함께 양도(주·두 번째 자산) · DB-3 ⑧ 정합(합계 불일치 · 옛 저장값 · 양도 당시 건물분 빈칸 · 일체 주택 대조) · DB-4 Q-5 b 비례 안분 · DB-5 증축 · DB-6 직접 API(`housing` 없음 · 증축 + `housing` 400 · 1호 + `housing` 400 · 2호 공매·경락) · DB-7 엔진 입력 검사 · ⑦ 문구 단언 |
| `__tests__/calc/donor-built-building-scope-parity.anchor.test.ts` | 2 | V-13 — 양도 유형 2 × 소유 3 × 날짜 플래그 4 × 파트 이월과세 2 × 환산 잔재 2 × 신축·증축·미선택 3 × 양도 원인 2 × 위치 2 = 1,152칸. 건물분 입력을 받는 칸은 모두 `buildingStdTransferTwoPartsApplies`가 참이다 · 경로 판정 단위 단언 |
| `__tests__/components/building-std-donor-built-card.anchor.test.tsx` | +5 | §7.2 DOM — `CompanionAssetCard` 실제 마운트. 증여자 취득 당시 칸 3개 각 1 · 양도 당시 두 칸 각 1 · 단건(판매 블록은 양도가액만 · 두 칸은 (나)) · 증축 대조 · 1호 고지 |
| `e2e/carryover-donor-built-114-2.spec.ts` DB-E8(기존 파일에 추가) | 1 | 칸 각 1개 · ⑧ 합계 불일치 → 건물 기준시가 칸으로 초점 이동 |

수정 전 실패(소스 8파일만 `git checkout`으로 되돌리고 테스트는 둔 채 실행 · 되돌린 뒤 `git apply`로 복원 · `git diff --stat` 같음): 대상 8파일 **27건 실패 / 106건 통과**. 새 route anchor는 **11건 실패 / 3건 통과**였다(DB-7 추가 전 14건 기준 — 통과한 대조군은 DB-5 증축 · DB-6 `housing` 없음 · 일체 주택 ⑧ 대조). DB-7을 더한 뒤 같은 방식으로 다시 재니 **12건 실패 / 4건 통과**(16건 — DB-7 「던진다」가 실패, 「정상 값 통과」는 대조군 통과)였다. 수정 전 값: DB-0 312,500,000 / 15,625,000(받고 무시) · DB-1 본문에 `housing` 없음 · DB-2 가산세 15,625,000 · DB-3 ⑧ 통과 · DB-6b·6c 200. parity 파일은 새 함수가 없어 import에서 실패했다.

뮤테이션(파이썬 치환 → 대상 8파일 실행 → 원복 · 원복 뒤 `git diff --stat` 같음) — **14건 모두 잡힘**:

| # | 뮤테이션 | 잡은 anchor |
|---|---|---|
| M-7 · M-11 | 엔진 건물 분기를 주택만으로 되돌림(= 건물 `housing` 무시 — 이 코드에서는 같은 줄) | DB-0 · DB-1 · DB-2 · DB-4 · DB-6d · #4735 DB1 · DB2 등 11건 |
| M-8 | ⑧ 취득 당시 합계 검사 제거 | DB-3 |
| M-9 | `donorBuiltNeedsHousingSplit` 건물 조건 되돌림 | DB-1~DB-3 · DOM · ④ 단언 등 20건 |
| M-11b | 엔진 건물 `housing` 입력 검사 제거 | DB-7 — 처음엔 살아남았다(⑫가 0을 먼저 막아 route로는 못 가림). 엔진 직접 호출 anchor DB-7을 더한 뒤 잡힘 |
| M-25 | 판매 블록이 두 칸을 그대로 그림(이중 렌더) | DOM 2건 · 판매 블록 D8 |
| M-26 · M-33 · M-34 | ⑦ 건물 문구 · 건물 고지 · echo `propertyKind` 제거 | DB-1 · DB-6d · 결과 카드(각 3건) |
| M-27 · M-30 | 엔진 1호 거부 · 증축 + `housing` 거부 제거 | DB-6c · DB-6b |
| M-28 · M-29 · M-31 | 범위 술어의 1호 · 부담부증여 · 증축 제외 제거 | parity · DOM 1호 / parity / 증축 6건 |
| M-32 | ⑤ 1호 고지 제거 | DOM 1호 |

기대값을 바꾼 기존 테스트(의도한 이유 — 「건물(토지 제외)」 증여자 신축이 이제 건물분 기준이다):

| 파일 | 옛 → 새 |
|---|---|
| `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts`(#4735 · 머리 주석이 예고) | 시료에 증여자 취득 당시 구분(1.7억 + 3천만) 추가. DB1·DB2 가산세 15,625,000 → **2,343,750** · totalTax 220,252,010 → **205,642,635** · 헤드라인 옛 키 가산세 14,705,882 → **2,205,882** · totalTax 226,765,465 → **213,015,465** · totalTax 차이 6,513,455 → **7,372,830** · DB8b 15,625,000 → **2,343,750**. 결정세액(184,604,100 · 191,444,541 · 차이 6,840,441)은 그대로. DB6(총액이 비는 시료)은 토글을 끈 이월과세 건물로 · DB7은 양도 당시 두 칸을 채워 같은 결정세액 |
| `__tests__/calc/carryover-donor-built-114-2.anchor.test.ts` | 「비주택 건물 신축: housing 없이」 → 건물도 `housing`을 싣는다 · 건물 시료에 구분 입력(1.4억 + 6천만) · 양도 당시 두 칸 추가 · ⑧↔⑫ 격자의 누락 셀을 두 종류 모두로 |
| `__tests__/components/carryover-donor-built-section.test.tsx` | 「비주택 건물에는 없다」 → 건물 신축에는 있고 건물 증축에는 없다 |
| `__tests__/components/carryover-donor-built-results.ui.anchor.test.tsx` | 화면 경로 건물 N: 500,000,000 / 25,000,000(「(건물)」 문구) → **150,000,000 / 7,500,000**(기준시가 문구). 종전 문구는 직접 API에서 `housing`을 뺀 NL(Q-7 a)로 옮겨 그대로 단언 |
| `__tests__/components/building-sale-std-parts.anchor.test.tsx` D8 · D9 | D8 판매 블록 두 칸 1 · 1 → **0 · 0 + 읽기 전용 합계·안내**(토글 OFF · 증축은 1 · 1 그대로 — 대조 추가). D9(환산 잔재)는 토글을 끈 시료로 |
| `__tests__/components/building-std-donor-built-card.anchor.test.tsx` | 축 A 카드 0 → **1**(③ 증여자 신축 카드 (나)) · ㎡당·건물분 각 1 그대로 |
| `e2e/carryover-donor-built-114-2.spec.ts` DB-E2 · DB-E4 | 「비주택 건물 25,000,000」 → 건물분 **7,500,000** · 본문 `housing` |
| `e2e/building-std-apportioned-two-parts.spec.ts` BA-4 | 판매 블록에서 조회 → ③ 증여자 신축 카드 (나)에서 조회 · 판매 블록 합계 340,000,000 그대로 |

실행:
- 대상 묶음(이름에 donor-built · self-built · 114-2 · building-std · building-sale · 164-9 · carryover-donor가 든 테스트 115파일 — 새 2파일 포함): **1,596건 통과**.
- `npx tsc --noEmit -p .`: **0건**.
- 넓은 회귀 `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,923파일을 150개씩 40묶음으로: **5,922파일 통과 · 1파일 건너뜀 · 76,998건 통과 · 실패 0**(todo 307 · skip 14는 기존 표시). 위 기대값 변경 외에 바뀐 시료는 없었다(V-10).
- E2E(`E2E_PORT=3102 npx playwright test e2e/carryover-donor-built-114-2.spec.ts e2e/building-std-apportioned-two-parts.spec.ts --retries=0 --workers=1`): **12건 통과**(DB-E8 포함 · headless — 사람이 브라우저로 직접 본 확인은 아님).
- 임시 probe는 만들지 않았다(anchor를 먼저 쓰고 수정 전 실패로 값을 확인했다).

### 15.4 바뀐 시료 값 (옛 → 새)

| 시료 | 기준 | 가산세 | totalTax |
|---|---|---|---|
| DB-1 단건(D2 · 양도가 531,250,000) | 312,500,000 → **46,875,000** | 15,625,000 → **2,343,750** | 76,023,640 → **61,414,265** |
| DB-2 함께 양도(D1 · 주·두 번째 자산) | 312,500,000 → **46,875,000** | 15,625,000 → **2,343,750** | 220,252,010 → **205,642,635** |
| DB-0 직접 API + `housing` | 312,500,000 → **46,875,000** | 15,625,000 → **2,343,750** | — |
| DB-6d 직접 API + `housing` + 2호(경락가 2억) | 양도 당시 건물분 = 2억 − floor(2억 × 3억 ÷ 3.4억) = 23,529,412 · 기준 = floor(62,500,000 × 3천만 ÷ 23,529,412) | — | — |

결정세액(가산세 전)은 모두 그대로다(53,487,400 · 184,604,100). §1.3 D3의 helper 값(46,875,000 / 2,343,750)이 route 실측과 같았다(V-2 닫음). 그대로인 대조군: DB-5 증축 23,437,500 / 1,171,875 · DB-6 직접 API(`housing` 없음) 312,500,000 / 15,625,000.

### 15.5 계획과 달라진 점

- **양도 당시 두 칸은 ③ 증여자 신축 카드 (나)가 그린다.** §4.4 ⑤는 「판매 블록이 그리므로 다시 그리지 않는다」고 적었다. DOM으로 보니 판매 블록이 두 칸을 그리는 것은 함께 양도·안분일 때뿐이고, 단건·함께 양도 구분 기재에는 칸이 없었다(V-3). 그래서 일체 주택처럼 (나)가 정본이 되고, 판매 블록은 PR-1 매수·환산 건물과 같은 모양(읽기 전용 합계 + 안내)으로 바꿨다. 안분 키(합계)는 `withBuildingStdTotals`가 같은 칸에서 그대로 쓴다(DB-2 · BA-4 키 340,000,000).
- **영 §164⑨1호 공익수용 건물은 범위에서 뺐다**(엔진 거부 · 범위 `"expropriation_excluded"` · ⑤ 고지). PR-1 리뷰 반영(§14.7)과 같은 이유다 — 건물의 1호 분모는 ㎡당 단가 트랙이라 토지분·건물분 비율로 나누는 근거를 확인하지 않았다. 2호 공매·경락은 일체 주택과 같은 규칙으로 받는다(DB-6d). 이 제외는 사용자 결정 Q-1 (a)를 좁힌 것이라 V-15와 같은 질문(**사용자 확인 필요**)이다. → 리뷰 반영 §15.7에서 «양도 원인이 공익수용»이 아니라 «1호가 엔진에 닿는 자산»으로 더 좁혔다.
- **증축 + `housing`은 엔진이 거부한다**(DB-6b). §4.4는 「보내지 않으면 종전」만 적었다. 증축은 증축 부분 기준(Q-6 a)이라 받은 `housing`을 쓸 데가 없어, 조용히 무시하지 않고 막았다(엔진 주석의 「입력 거부 — 조용히 무시하지 않는다」 규칙). 화면 경로는 ④가 싣지 않는다.

### 15.6 남은 한계

1. 1호가 엔진에 닿는 공익수용 건물은 자산 전체 기준 + ⑤ 고지다(V-15와 같은 사용자 확인 필요 · §15.7에서 범위를 좁힘). 결과 화면·PDF에는 고지가 없다(echo 없는 경로).
2. 직접 API에서 건물을 보내면서 `housing`을 빼면 종전 기준(자산 전체)이다(Q-7 a · DB-6).
3. 양도 당시 토지분 + 건물분 ≠ 이월과세 환산 분모이면 환산 분모를 비례로 나눈다(Q-5 b · DB-4 — 건물분 56,666,667 ≠ 6천만). §2.B-3(V-10 계획서) 결정이 나면 따른다.
4. 옛 저장값(구분 칸 3개 빈칸)은 ⑧이 막는다 — 이력 재계산 때 입력을 더 요구한다(R-3 · DB-3b).
5. 증축의 구분 기재 차이(Q-6 a) · 부담부증여 K-5/K-7 건물(V-5) · GB 건물 카드(V-4)는 범위 밖 그대로다.
6. 정면 해석례 미확보(V-1) — 결과 고지에 「확인 필요」를 한 번 둔다.

### 15.7 리뷰 반영 (2026-12-24) — 1호 공익수용 제외를 «1호가 엔진에 닿는 자산»으로 좁힘

**지적(확인됨)**: `donorBuiltBuildingBase`가 양도 원인(`transferCause === "public_expropriation"`)만 보고 `"expropriation_excluded"`를 돌려줬다. 그런데 이월과세 화면 경로에서는 1호가 엔진에 닿지 않는다.
- 이유: 수용 블록(⑤ `ExpropriationBlock`)·⑧·④의 보상액 게이트는 `isExprPerSqmRequired` → `convertsAtAssetLevel`(`lib/calc/expropriation-required-gate.ts:89-91`)이고, 사실 어댑터 `exprFactsFromAsset`는 **자산 수준** `asset.useEstimatedAcquisition`을 읽는다(`lib/calc/transfer-tax-validate-expropriation.ts:50`). 이월과세는 환산 표시가 `carryover.useEstimatedAcquisition`에 있어 자산 수준 플래그가 꺼져 있다. 그래서 보상 칸이 뜨지 않고, ④가 보상액을 싣지 않으며, 엔진 `applyExpropriationValuation`은 보상액이 0이라 null이다(`lib/tax-engine/transfer-tax-expropriation-valuation.ts:112-127`). 환산 분모는 일반 기준시가 3억 4천만 그대로다.
- 실측(임시 probe · 지움): DB-1 시료 + 공익수용 + 숨은 보상액(㎡당 200만 · 보상 기초 250만) → ⑧ 통과 · 와이어에 보상액 없음 · `donorBuilt.housing` 없음 · route 200 · 기준 312,500,000 / 가산세 15,625,000(공익수용이 아니면 46,875,000 / 2,343,750). ⑤는 «㎡당 단가로 정한다»는 고지를 띄웠는데 계산은 그렇지 않았다.
- PR-1(본인 신축 §14.7)은 자산 수준 환산 플래그가 켜져 있고 ⑧이 보상액을 요구하므로 1호가 실제로 닿는다 — 그쪽은 고치지 않았다.

**수정** — ⑤·④·⑧과 엔진이 같은 사실(«1호가 엔진에 닿는가»)을 읽게 했다.

| 지점 | 파일:줄 | 내용 |
|---|---|---|
| ④⑤⑧ 범위 | `lib/calc/donor-built-scope.ts:65-69` | `donorBuiltBuildingBase(asset, ctx)` — `exprCompensationSendGates(asset, ctx.transferDate, ctx.isNonPrimary).perSqm`(④가 보상액을 싣는 조건 = ⑤ 보상 칸 · ⑧ 필수 요구와 같은 술어)이 참일 때만 `"expropriation_excluded"`, 아니면 `"split"`. import 1개 추가(`:17`) |
| ④⑤⑧ 범위 | 같은 파일 `:49` · `:76` | `donorBuiltNeedsHousingSplit(asset, ctx)` · `donorBuiltBuildingTransferPartsInSection`이 양도일·위치를 넘긴다 |
| ⑧ | `lib/calc/transfer-tax-validate-donor-built.ts:48` | 양도일·위치 전달 |
| ④ | `lib/calc/transfer-tax-api-donor-built.ts:51` | `ctx` 전달 |
| ⑤ | `components/calc/transfer/CarryoverDonorBuiltSection.tsx:99` · `:101` | 양도일·위치 전달 · 주석 정정 |
| 엔진 | `lib/tax-engine/transfer-tax-carryover-donor-penalty.ts:100-112` | 건물 + `housing` 거부 조건을 «양도 원인 공익수용»에서 «`resolveConversionDenominatorAtTransfer(rawInput).expropriationValuationDetail`이 있음(1호 분모가 실제로 발동)»으로. 보상액 없는 공익수용 + `housing`은 일반과 같다 |

madge(`npx madge --circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 수정 전 **1220** · 수정 뒤 **1220**(같음 — 새 간선은 이미 같은 순환 묶음 안이다, R-5). `lib/calc/building-std-two-parts.ts`는 고치지 않았다.

**테스트** (anchor를 먼저 쓰고 수정 전 실패 확인 · 소스 5파일만 되돌려 다시 재고 `git apply`로 복원 · `git diff` 같음)

| 파일 | 건 | 내용 | 수정 전 |
|---|---|---|---|
| `__tests__/api/transfer.route.carryover-donor-built-building-base.anchor.test.ts` DB-8a | 1 | 화면 경로 + 공익수용 + 숨은 보상액 → 보상액 미전송 · `housing` 전송 · route 200 · [기준, 가산세, 결정세액, totalTax] = [46,875,000, 2,343,750, 53,487,400, 61,414,265] · `sec164_9` 없음 | 실패(`housing` 없음 · 312,500,000 / 15,625,000) |
| 같은 파일 DB-8b | 1 | 대조 — 자산 수준 환산 잔재가 켜져 1호가 닿으면: 보상액 빈칸은 ⑧이 `compensationPerSqm` 지목 · 채우면 보상액 전송 · `housing` 미전송 · route 200 · 531,250,000 / 26,562,500(종전 동작 그대로) | 통과(대조) |
| 같은 파일 DB-8b2 | 1 | 대조 — 1호가 닿는 자산은 화면에 없는 구분 칸 3개를 ⑧이 요구하지 않는다 | 통과(대조) |
| 같은 파일 DB-8c | 1 | 직접 API — 건물 + `housing` + 공익수용 · 보상액 없음 → 200 · 46,875,000 / 2,343,750 | 실패(400) |
| `__tests__/calc/donor-built-building-scope-parity.anchor.test.ts` | 기존 2건 보강 | 격자(1,152칸)는 양도일을 넘긴다. 경로 판정: 공익수용 + 자산 수준 환산 꺼짐 → `"split"` · 켜짐 → `"expropriation_excluded"` · 양도일 2009-02-03 → `"split"` | 실패(`"expropriation_excluded"`) |
| `__tests__/components/building-std-donor-built-card.anchor.test.tsx` | 기존 1건 → 2건 | 화면 경로(자산 수준 환산 꺼짐): 보상 칸 0 · 고지 0 · 구분 칸 1 · 건물분 칸 1 / 대조(잔재 켜짐): 보상 칸 1 · 고지 1 · 구분 칸 0 · 건물분 칸 1 | 실패([0, 1, 0, 1]) |

수정 전 합계: 세 파일 31건 중 **4건 실패 / 27건 통과**(대조군 DB-8b · DOM 잔재 대조 등은 통과). DB-8b2는 뮤테이션 N6을 잡으려고 뒤에 더했다(수정 전에도 통과하는 대조군).

기대값을 바꾼 기존 테스트(의도한 이유 — 1호가 닿지 않는 공익수용은 일반과 같다):
- parity `건물 경로 판정`: `donorBuiltBuildingBase(공익수용)` `"expropriation_excluded"` → **`"split"`** · `donorBuiltNeedsHousingSplit(공익수용)` false → **true**(자산 수준 환산 꺼짐 시료). 켜짐 시료는 종전 값을 그대로 단언한다.
- DOM `영 §164⑨1호 공익수용`: [구분 칸, 고지] = [0, 1] → **[1, 0]**. 고지는 잔재 켜짐 대조 행으로 옮겼다.

뮤테이션(파이썬 치환 → 대상 4파일 실행 → 원복 · 원복 뒤 `git diff` 같음) — **9건 모두 잡힘**:

| # | 뮤테이션 | 잡은 anchor |
|---|---|---|
| N1 | 범위 술어를 양도 원인만으로 되돌림 | parity 경로 판정 · DB-8a · DOM 화면 경로 |
| N2 | 범위 술어를 항상 `"split"`으로 | parity · DB-8b · DB-8b2 · DOM 대조 |
| N3 (= 기존 M-27) | 엔진 1호 거부 제거 | DB-6c |
| N4 | 엔진 거부를 양도 원인만으로 되돌림 | DB-8a · DB-8c |
| N5 (= 기존 M-32) | ⑤ 1호 고지 제거 | DOM 대조 |
| N6 | ⑧이 양도일을 넘기지 않음 | DB-8b2 |
| N7 | ④가 `ctx`를 넘기지 않음 | DB-8b |
| N8 · N9 | ⑤ 두 호출이 양도일을 넘기지 않음 | DOM 대조 |

바뀐 시료 값(옛 → 새): DB-8a(D2 + 공익수용 · 화면 경로) 기준 312,500,000 → **46,875,000** · 가산세 15,625,000 → **2,343,750** · totalTax 76,023,640 → **61,414,265** · 결정세액 53,487,400 그대로. DB-8c 직접 API 400 → **200**(46,875,000 / 2,343,750). 그 밖의 기존 시료 값은 바뀌지 않았다.

실행:
- 대상 묶음(이름에 donor-built · self-built · 114-2 · building-std · building-sale · 164-9 · carryover-donor · expropriation이 든 테스트 157파일): **1,904건 통과**.
- `npx tsc --noEmit -p .`: **0건**.
- 넓은 회귀 `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,923파일을 150개씩 40묶음으로: **5,922파일 통과 · 1파일 건너뜀 · 77,003건 통과 · 실패 0**(todo 307 · skip 14는 기존 표시 · §15.3의 76,998건 + 이번 5건). 위 두 기대값 변경 외에 바뀐 시료는 없었다.
- E2E(`E2E_PORT=3102 npx playwright test e2e/carryover-donor-built-114-2.spec.ts e2e/building-std-apportioned-two-parts.spec.ts --retries=0 --workers=1`): **12건 통과**(회귀 확인 · headless). 이번 리뷰 반영용 새 E2E는 만들지 않았다 — 계획서 E2E 목록에 없고, 화면 경로는 DOM anchor(실제 `CompanionAssetCard` 마운트)와 route anchor DB-8a가 고정한다. 사람이 브라우저로 직접 본 확인은 아니다.
- 임시 probe(`__tests__/api/_probe/`)는 지웠다.

**V-15 정정**: §15.5·§15.6이 적은 «1호 공익수용 건물은 자산 전체 기준»은 PR-1과 같은 전제(1호가 닿는다)에서만 맞다. 이월과세 화면 경로는 보통 1호가 닿지 않으므로 V-15 질문의 대상은 «1호가 엔진에 닿는 이월과세 건물»뿐이다.

**범위 밖 — 기존 결함 후보(기록만 · 고치지 않음)**:
1. 이월과세(`carryover_gift`) 자산은 화면에서 영 §164⑨1호 보상액을 넣을 길이 없다 — 수용 블록의 보상 칸 게이트가 자산 수준 환산 플래그를 읽기 때문이다(`expropriation-required-gate.ts:89-91` · `transfer-tax-validate-expropriation.ts:50`). 증여자 환산취득가액에 1호가 적용되어야 하는지는 **확인 필요**(법령 해석 · 이 계획서 범위 밖). 그래서 이월과세에서 1호가 닿는지는 증여자 신축 여부와 무관하게 숨은 자산 수준 플래그에 달려 있다.
2. 매매(환산 켬) → 이월과세로 원인을 바꾸면 자산 수준 `useEstimatedAcquisition`이 남을 수 있다 — 원인 전환 patch `giftEstimationClearPatch`는 증여·상속일 때만 비운다(`lib/calc/transfer-tax-split-acq-mode.ts:147`). 남으면 보상 칸이 뜨고 1호가 닿는다(DB-8b가 그 동작을 고정). 실제 화면 조작으로 이 상태가 생기는지(다른 정리 경로 · 저장 후 다시 열기 `migrateAsset`)는 **확인 필요**.
