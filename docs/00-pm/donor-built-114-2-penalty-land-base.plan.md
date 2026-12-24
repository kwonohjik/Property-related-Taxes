# 「건물(토지 제외)」 신축 자산 — 소득세법 §114조의2 가산세 기준에 부수토지가 들어감 (본인 신축 · 이월과세 증여자 신축) · 수정 계획서

- 상태: **사용자 결정 대기** (Q-1 ~ Q-8)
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
