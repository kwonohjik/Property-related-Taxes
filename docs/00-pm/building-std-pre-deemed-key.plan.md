# 의제취득일(1985.1.1.) 전 상속·증여 건물·일반건물·상가 — 일괄양도 안분 키와 ③ 환산 분모가 한 칸을 나눠 씀 · 주 자산 ③이 계약 총액 기준 · 수정 계획서 (V-9)

- 상태: **사용자 결정 2026-12-24 모두 (a) · 구현 §13(PR-A) · §14(PR-B) · PR-B 코드 리뷰 반영 §14.8(축 B 지분 카드 막다른 길)** — PR-C(건물 두 칸)는 아직 시작하지 않았다(V-1·V-2 확인이 착수 조건) · 코드 리뷰 반영 §13.9(배율 분리 이중 공제 V-17 — 결함 확인 · 사용자 결정 대기)
- 버전: v1.1(검토 반영 — 맨 아래 「검토 반영(v1.1)」)
- 날짜: 2026-12-24
- 사용자 지시: 「별건 2건 계획서 작성해」 — 2026-12-24 사용자 결정으로 V-5 Q-2(의제취득일 전 상속·증여 건물)와 V-2가 뺀 의제취득일 전 일반건물·상가가 그 PR들의 범위 밖이 되어, 이 계획서로 따로 다룬다.
- 근거 문서
  - `docs/00-pm/building-std-remaining-fixes.plan.md` — §4 V-5(§4.3 표의 「의제취득일 전」 행, §4.5 Q-2, §4.7 V-9와 「범위 밖 관찰」, §4.8 구현), §5 V-2(§5.2 법령, §5.8 구현), §1.B·§2.B(PR 간 영향).
  - `docs/00-pm/building-std-total-land-only.plan.md` — F-2: 「건물(토지 제외)」 자산(양쪽 소유·같은 날)의 기준시가 = 토지분(가목) + 건물분(나목). 사용자 결정 2026-12-23 Q-1 a.
  - `docs/00-pm/building-163-9-proviso-164-5.plan.md` §9 — 의제취득일 전 건물의 ② = ③ 분자(§164⑤ 건물분 한 칸). 사용자 결정 Q-34 a · Q-35 a(2026-11-11). 그 계획은 부수토지를 다루지 않았다.
  - 같은 날 쓴 별건 계획서: `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md`(V-10).
- 인용 기준: 워크트리 `humming-sprouting-mist`, 브랜치 `docs/building-std-followup-plans` = origin/master `5ff184fac`(V-7/8 #4687 · V-5 #4703 · V-2 #4705 · V-6 #4706 머지 뒤). 소스는 고치지 않았다. 이 문서의 file:line은 모두 이 커밋에서 열어 확인했다.
- 실측 방법: 화면 폼 → ⑧ `validateStepDetailed` → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer`. 세율은 `makeMockRates`(mock). 안분 키와 ③ 분모를 따로 바꾸는 실험은 ④ 본문을 직접 고쳐서 했다. 임시 probe 5개는 돌린 뒤 모두 지웠다(§12).
- 세액 영향: **있다.** 두 갈래다.
  1. 판매 블록에서 토지 공시지가를 조회하면 안분 키와 ③ 분모가 함께 토지분으로 덮인다. ⑧은 통과한다. 결정세액이 시료에서 건물 2,625,000원 · 상가 8,400,000원 · 일반건물 12,146,400원 많다(§1.3·§1.4).
  2. 의제취득일 전 상속·증여 자산이 첫 자산(주 자산)이면 ③을 계약 총액으로 계산해 3자 max를 고른다. 같은 자산을 두 번째 자산 자리에 두면 결정세액이 654,150원 다르다(§1.6). 자산 종류와 안분 키와는 무관하다.

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 판매 블록 안분 키와 ③ 환산 분모를 어떻게 정리할지 | **(a)** 같은 사실은 한 칸 — 부분 칸 합계를 기존 총액 필드에 쓰고, ③ 분모와 판매 블록은 읽기 전용 합계를 보인다 |
| Q-2 | 건물(토지 제외)의 ③ 분자·②를 토지분 + 건물분으로 바꿀지 | **(a)** 분자도 토지분(§164④) + 건물분(§164⑤) 두 칸 — 단 해석례·집행기준 확인(V-1)을 **착수 조건**으로 둔다. 확인 전에는 건물 PR(PR-C)을 시작하지 않는다 |
| Q-3 | 옛 저장값(총액만 있고 부분 칸이 빈 이력) | **(a)** 관례대로 ⑧이 모든 모드에서 부분 칸을 지목해 막는다 |
| Q-4 | 일반건물 의제취득일 전 상속의 ③ 분자·분모 칸(계산에 쓰이지 않음) | **(a)** 일반건물에서는 숨긴다 |
| Q-5 | 주 자산 ③이 계약 총액 기준인 결함 | **(a)** 이 계획서의 독립 PR-A로 **먼저** 고친다(⑭ route에서 주 자산 항목의 ③ 양도가액을 안분 양도가액으로 덮는다) |

공통 관례(다시 묻지 않음): 합계는 자산 패치 시점에 `withBuildingStdTotals`가 쓴다(useEffect 미러링 아님). 엔진·⑫·⑬은 바꾸지 않는다. `lib/calc/building-std-two-parts.ts`에는 새 import를 넣지 않는다(§2.2).

## 0. 한 줄 요약

의제취득일 전 상속·증여의 건물(토지 제외)·일반건물·상가는 일괄양도 안분 모드에서 `standardPriceAtTransfer` 한 필드를 두 위젯이 함께 그린다. 하나는 판매 블록의 종전 「단가 × 면적」 위젯이고, 다른 하나는 ③ 환산 분모 칸이다. 판매 블록에서 공시지가를 조회하면 두 값이 함께 토지분으로 덮이고 ⑧은 통과한다. 엔진은 건물·상가에서 이 값을 안분 키와 ③ 분모 두 곳에서 읽는다. 일반건물은 안분 키로만 읽는다. 상가의 ③ 분자(§164⑥)는 다목(딸린 토지 포함) 척도라 분모 = 다목 = 안분 키가 같은 사실이다. 건물의 분자는 지금 「§164⑤ 건물분」 한 칸이다. 그래서 분모를 토지분 + 건물분으로 바꾸려면 분자 척도부터 정해야 한다(Q-2).

## 1. 결함과 현상 (실측)

공통 시료 S(V-5 §4.1 PD와 같다):
- 의제취득일 전 자산: 건물 100㎡, 양도시 ㎡당 3,000,000(토지분 300,000,000), 건물분 40,000,000
- ① 상속 평가액(증여는 증여 신고가액) 50,000,000 · 의제취득일 기준시가(③ 분자 = ②) 30,000,000
- 상속·증여일 1980-01-01(상속은 피상속인 취득일 1975-01-01)
- 동반 토지: 2020-06-01 매수 · 취득가 100,000,000 · 안분 키 300,000,000
- 계약 총액 1,000,000,000 · 안분 모드 · 양도일 2026-02-16
- 상가 시료: 전용 100㎡ · 공유 50㎡ · 양도시 ㎡당 호별고시가 3,000,000(다목 450,000,000)

### 1.1 화면 — 같은 필드 칸 수 (`CompanionAssetCard` 전체 렌더 · DOM probe)

| 모드 | 대상 | `[data-field="standardPriceAtTransfer"]` | 그 밖의 칸 |
|---|---|---|---|
| 안분 | 건물 상속 1980 | **3**(판매 블록 「㎡당 단가」 · 판매 블록 총액 「단가 × 면적 자동계산」 · ③ 「양도시 기준시가 … 환산취득가 공식 분모」) | `standardPriceAtAcq` 1 · 「건물 기준시가 계산」(§164⑤) 버튼 1 · `buildingStandardPriceAtTransfer` **0** |
| 안분 | 건물 증여 1980 | **3** | 위와 같다 |
| 안분 | 건물 상속 2005(V-5 대조) | 0 | 토지 ㎡당 1 · 건물분 1(두 칸) |
| 안분 | 건물 상속 1980 · 건물만 소유(소유자 분리) | 3 | ③ 소유자 분리 섹션에 부분 칸 1+1 — V-11 영역(범위 밖 §10) |
| 안분 | 일반건물 상속 1980 | **3** | `gbTransferLandPricePerSqm` 1 · `gbTransferBuildingValue` 1 · ③ 분자 안내 「국세청 기준시가 직접 입력.」 |
| 안분 | 일반건물 증여 1980 | 0 | V-2 파생 합계(`sale-derived-std-total-value`) · ③ 칸 없음 |
| 안분 | 상가 상속 1980 | **3** | `cbUnitPriceAtTransfer` **0** · ③ 분자 안내 「… §164⑥ 취득당시 기준시가 8개 항목 … 자동」 |
| 안분 | 상가 증여 1980 | **3** | `cbUnitPriceAtTransfer` **0** |
| 안분 | 상가 상속 2005(V-2 대조) | 0 | `cbUnitPriceAtTransfer` 1(판매 블록) |
| 구분 기재 | 건물·일반건물·상가 의제취득일 전 | **1**(③ 분모만) | 판매 블록에 키 칸 없음 |

- 판매 블록의 칸이 2개로 세지는 이유: `CompanionSaleModeBlock.tsx:176-177`에서 `data-field`와 `fieldPricePerSqm`이 같은 이름 `standardPriceAtTransfer`다.

### 1.2 덮어쓰기 (DOM probe)

- 건물 상속 1980 · 상가 증여 1980에서 ③ 분모에 340,000,000을 넣은 뒤, 판매 블록 ㎡당 칸에 3000000을 넣었다.
- onChange 호출 순서: `{standardPricePerSqmAtTransfer: "3000000"}` → `{standardPriceAtTransfer: "300000000"}`.
- **③ 분모 340,000,000이 토지분 300,000,000으로 덮인다.**
- 「공시가격 조회」 버튼도 같은 콜백을 쓴다(`components/calc/inputs/StandardPriceInput.tsx:190-202` — ㎡당 저장 뒤 `onTotalPriceChange(multiplyByArea(price, areaNum))` · 코드 판독).

### 1.3 결정세액 — 안분 키(K)와 ③ 분모(D)를 따로 바꿈 (route probe · ④ 본문 조작 · 단위 원)

건물(토지 제외)은 상속과 증여가 같은 값이다. 상가도 상속과 증여가 같은 값이고, 같은 K·D에서 건물과 같은 값이다.

| K(안분 키) | D(③ 분모) | 주 자산 위치 | 두 번째 자산 위치 | 비고 |
|---|---|---|---|---|
| 300M | 300M | 246,245,400 | 246,510,000 | **지금 조회하면 이 상태**(둘 다 토지분) |
| 340M | 340M | 244,539,150 | 243,885,000 | 건물: 토지분 + 건물분 |
| 340M | 300M | 242,701,650 | 242,701,650 | 키만 고침 |
| 300M | 340M | 247,974,812 | 246,510,000 | 분모만 고침 |
| 450M | 450M | 240,785,400 | 238,110,000 | 상가: 다목 |
| 450M | 300M | 234,905,400 | 234,905,400 | |
| 300M | 450M | 251,145,400 | 246,510,000 | |
| 500M | 500M | 239,420,400 | 236,010,000 | |

- 건물(340M 기준): 지금(300/300) → 340/340이면 주 자산 −1,706,250(V-5 §4.1 PD와 같은 값) · 두 번째 자산 −2,625,000.
- 상가(450M 기준): 주 자산 −5,460,000 · 두 번째 자산 −8,400,000.
- 응답의 `preDeemedBreakdown`(두 번째 자산 · 300/300): ① 50,000,000 · ③ 50,000,000 · 분모 300,000,000 · ② 30,000,000(건물) / 없음(상가) · 채택 ①(동점은 ①). 340/340이면 ③ 46,875,000 · 채택 ①.
- 주 자산과 두 번째 자산이 다른 이유는 §1.6 결함이다. 이 계획의 B 갈래 anchor는 **두 번째 자산 위치**로 단언한다(PR 순서와 무관하게 값이 안정적이다).

### 1.4 일반건물 상속 1980 (별도 시료)

시료: `__tests__/api/transfer.route.gb-pre-deemed-3way-max.routes.anchor.test.ts`의 상속 형태 — 토지 ㎡당 취득시 100,000 × 100㎡ · 건물 취득시 20,000,000 · 건물 상속 평가 20,000,000 · 평가액 50,000,000 · 양도시 토지 ㎡당 3,000,000 × 100㎡ + 건물 200,000,000 = 500,000,000.

| K | D | 주 자산 | 두 번째 자산 |
|---|---|---|---|
| 300M | 300M·340M·450M·500M 어느 것이든 | 240,630,000 | 240,630,000 |
| 340M | 300M 또는 340M | 237,461,100 | 237,461,100 |
| 450M | 300M 또는 450M | 230,877,600 | 230,877,600 |
| 500M(gb 부분 칸 합 = 바른 키) | 300M 또는 500M | 228,483,600 | 228,483,600 |

- **③ 분모(D)는 결정세액에 영향이 없다.** ③ 분자(`standardPriceAtAcq`)를 30,000,000 → 90,000,000으로 바꿔도 240,630,000으로 같다(안분·구분 기재 모두).
- 응답에 `preDeemedBreakdown`이 없다. 일반건물 엔진은 gb 부분 칸으로 파트별 3자 max를 따로 계산한다(`lib/tax-engine/general-building-pre-deemed.ts:1-20` 주석).
- 지금 조회 키(300M) → 바른 키(500M): **−12,146,400**.
- ⑧: 구분 기재 모드에서 ③ 분모를 비워도 막지 않는다. 안분 모드에서 비우면 `lib/calc/transfer-tax-validate-asset.ts:441-442`(안분 키 「양도시 기준시가를 입력하세요」)가 막는다. ⑧을 건너뛰면 ⑫가 `standardPriceAtTransferForApportion`으로 400.
- 이 결론은 시료 1벌(소유자 분리 꺼짐 · 토지·건물 모두 상속)에서만 쟀다. 다른 조합은 확인 필요(V-4).

### 1.5 단건 모드 — ③ 분모 칸이 세액에 닿는다

자산 1개 · 양도가 1,000,000,000(③이 이기는 구간). 건물 상속·증여, 상가 상속·증여 모두 같은 값이다.

| D | 결정세액 | ③ |
|---|---|---|
| 300M | 227,345,400 | 100,000,000 |
| 340M | 230,804,223 | 88,235,294 |
| 450M | 237,145,400 | 66,666,666 |

- 양도가 500,000,000 시료는 ① 50,000,000이 이겨 D와 무관하게 99,060,000이었다.
- V-2 §5의 「단건에서는 키가 세액에 닿지 않는다」와 다르다. ③ 분모 필드를 부분 칸 합계로 바꾸면 **단건·구분 기재 모드의 세액도 바뀐다**(§4.1 · Q-3).

### 1.6 주 자산의 ③이 계약 총액 기준 (V-5 §4.7 「범위 밖 관찰」을 다시 잼)

건물 상속 1980 시료 S. 칸은 양도가 / 취득가 / 양도차익 / 결과의 「상속 취득가액 의제」 금액 / 채택이다.

| 경우 | 주 자산(건물) | 결정세액 |
|---|---|---|
| K=D=340M · 계약 10억 · 첫 자산 | 531,250,000 / **46,875,000** / 483,475,000 / **88,235,294** / ③ | 244,539,150 |
| 같은 사실 · 두 번째 자산 | 531,250,000 / 50,000,000 / 481,250,000 / 50,000,000 / ① | 243,885,000 |
| K=D=300M · 첫 자산 | 500,000,000 / 50,000,000 / 449,100,000 / 100,000,000 / ③ | 246,245,400 |
| K=D=300M · 두 번째 자산 | 500,000,000 / 50,000,000 / 450,000,000 / 50,000,000 / ① | 246,510,000 |
| 계약 20억 · 340M — 첫 자산 = 두 번째 자산 | (③이 두 기준 모두 이김) | 576,995,250 = 576,995,250 |

- 기제:
  1. 첫 자산은 ③을 **계약 총액** 1,000,000,000 × 30,000,000 ÷ 340,000,000 = 88,235,294로 계산한다. 이 값이 ① 50,000,000보다 커서 ③을 채택한다.
  2. 채택 뒤 하류는 환산 모드로 바뀌어 **안분 양도가액** 531,250,000 × 30M/340M = 46,875,000에 개산공제 900,000(30,000,000 × 3%)을 붙인다.
  3. 안분 양도가액으로 잰 ③(46,875,000)은 ①(50,000,000)보다 작다. 그래서 두 번째 자산 경로는 ①을 채택한다.
- 차이 654,150 = 2,225,000 × (1 − 장기보유특별공제 30%) × 42%. 300M 시료에서는 반대 방향으로 264,600(= 900,000 × 0.7 × 0.42).
- 결과 화면의 「상속 취득가액 의제」 금액(88,235,294)과 실제로 쓴 취득가액(46,875,000)이 다르다.
- 범위(실측):
  - 토지 의제취득일 전 상속(첫 자산): 244,539,150 vs 두 번째 자산 243,885,000 — 같은 654,150.
  - 구분 기재(actual) 모드 건물 첫 자산: 244,539,150 vs 243,885,000. 이때 본문 `transferPrice`는 1,000,000,000(계약 총액)이다.
  - ⇒ 건물·자산 종류·안분 키와 **무관한 첫 자산 위치 결함**이다.
- 단건 모드는 `transferPrice`가 그 자산 양도가액이라 해당이 없다(코드 판독 · 실측 안 함).

## 2. 원인 (file:line — `5ff184fac`)

### 2.1 술어·기록 (`lib/calc/building-std-two-parts.ts`, 378줄)

| 위치 | 내용 |
|---|---|
| `:65-69` | 주석: 원래 술어(`selling-std-price-scope` `preDeemedConversionFieldShown` · `donor-built-scope` `donorBuiltActive`)를 import하지 않는다. import하면 순환이 4 → 33으로 늘고 초기화 순서 오류(`RENTAL_HOUSING_EXCEPTION_DEFAULTS`)가 났다. |
| `:71-75` | 지역 함수 `preDeemedGiftInheritBuilding`: 증여는 `acquisitionDate`, 상속은 `inheritanceStartDate \|\| acquisitionDate`가 "1985-01-01"보다 앞이면 참. |
| `:94-106` · `:102` | `buildingStdNonPurchaseSaleTwoPartsApplies`(V-5). `:102` `!preDeemedGiftInheritBuilding(asset)`이 **건물 의제취득일 전을 뺀다.** |
| `:112-114` | `buildingStdTransferTwoPartsApplies` = F-2 ∨ 부담부증여 ∨ V-5. 판매 블록(`CompanionSaleModeBlock.tsx:332`)·⑧(`validate-asset.ts:431`)·기록이 같은 술어다. |
| `:184-213` | `withBuildingStdTotals`. `:187-195` V-2 갈래(일반건물·상가 — 모드 게이트 없음) · `:205` 양도시 두 칸 합계(`TRANSFER_KEYS` `:176` 패치 때). |
| `:237-239` | `buildingTransferPartsInAcqSection` = F-2 ∧ 환산 ∧ ¬PHD. 판매 블록 「③에서 입력」 모드(`components/calc/transfer/BuildingSaleStdParts.tsx:36`). |
| `:247-269` | ⑧ 부분 칸 지목 `buildingStdTransferPartsError` / `transferPartsError`. 옛 총액은 `STALE` 문구. |
| `:312-317` | `derivedSaleStdKind`(V-2). `:315` 일반건물은 **상속 ∧ 의제취득일 전**이면 뺀다(증여는 넣는다). `:316` 상가는 **상속·증여 의제취득일 전**이면 뺀다. |
| `:324-344` | `gbTransferStdExpected` · `cbTransferStdExpected`(= ㎡당 호별고시가 × round2(전용 + 공유)) · `derivedSaleStdExpected`. |
| `:354-378` | `derivedSaleStdKeyError`(⑧ gb·cb 칸 지목 · `DERIVED_STALE`). |
| `:16-30` | import: number-parse · area-utils · self-owns-scope · transfer-tax-split-acq-mode · bg-house-split · transfer-tax-api-helpers · transfer-tax-validate-field · phd-toggle-scope · transfer-land-part-cause. |

### 2.2 순환 import 제약 (madge 실측 · v1.1에서 다시 잼)

madge 8.0.0(npx 캐시본)을 진입 파일 하나로 두 번 돌렸다. 한 번은 `import type`까지 세고, 한 번은 `skipTypeImports`로 뺐다. `import type`은 실행할 때 지워지므로, 초기화 순서 오류와 관련 있는 것은 뒤쪽(실행 시 그래프)이다. 스크립트는 저장소 밖 임시 폴더에 두었다(§12).

| 진입 `building-std-two-parts.ts` | 도달 모듈 | 순환(진입 기준) | 그중 `building-std-two-parts` 포함 | clause-a 도달 | `selling-std-price-scope` 도달 | `pre-deemed-auto-std-price` 도달 |
|---|---|---|---|---|---|---|
| `import type` 포함 | 1,822 | 1,116 | 4 | 예 | 예 | 예 |
| 실행 시(`import type` 제외) | 514 | 68 | 2 | **아니오** | **아니오** | 예 |

- v1.0이 든 경로 예 `building-std-two-parts → transfer-tax-api-helpers → stores/calc-wizard-store → transfer-tax-api → selling-std-price-scope → transfer-tax-validate-clause-a`는 **`import type` 간선을 지난다.**
  - `lib/calc/transfer-tax-api-helpers.ts:11` `import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store"`
  - `lib/stores/calc-wizard-store.ts:7` `import type { TransferAPIResult } from "@/lib/calc/transfer-tax-api"`
  - 그래서 실행 시에는 이 경로가 없다. 실행 시 그래프에서 `building-std-two-parts`는 clause-a에 닿지 않는다(위 표).
- 반대 방향은 실행 시에도 있다(madge 최단 경로 · 간선은 grep으로 확인):
  - `clause-a → transfer-tax-api-helpers → transfer-tax-api-gb → burdened-gift-expense-scope → transfer-tax-validate-split → building-std-two-parts`
  - `transfer-tax-validate-clause-a.ts:61`(api-helpers) · `transfer-tax-api-helpers.ts:144`(api-gb 재export) · `transfer-tax-api-gb.ts:8` · `burdened-gift-expense-scope.ts:17` · `transfer-tax-validate-split.ts:19-21`
- ⇒ v1.0의 「두 파일은 같은 강연결 요소다」는 `import type`까지 센 그래프에서만 맞다. **실행 시 그래프에서는 같은 강연결 요소가 아니다**(clause-a → `building-std-two-parts` 한 방향만 있다).
- 실행 시 `building-std-two-parts`가 든 순환 2개(madge 출력 그대로): 둘 다 `transfer-tax-api-helpers → transfer-tax-api-companion-payload → engine-std-price-at-transfer → transfer-tax-api-primary-context → transfer-tax-api-gb-shares → transfer-tax-api-gb → burdened-gift-expense-scope → transfer-tax-validate-split → building-std-two-parts`를 지난다(하나는 앞에 `transfer-tax-split-acq-mode → transfer-building-sec164-bridge → transfer-pre1990-housing-land-bridge`가 붙는다).
- 실행 시 `pre-deemed-auto-std-price`에는 이미 닿는다: `building-std-two-parts → transfer-tax-api-helpers → appurtenant-excess-facts → housing-excess-split → transfer-tax-api-inheritance → pre-deemed-auto-std-price`.
- V-5 교훈: `building-std-two-parts`가 `selling-std-price-scope`·`donor-built-scope`를 직접 import하자 초기화 순서 오류가 났다(284파일 실패 · `building-std-remaining-fixes.plan.md` §4.8).
- **설계 규칙**(v1.0과 같다 — 이 계획의 PR-B·PR-C는 조건을 지우거나 지역 술어를 넓힐 뿐 새 import가 없다)
  1. `building-std-two-parts.ts`에는 새 import를 넣지 않는다. 필요한 날짜 판정은 이미 지역 함수로 있다.
  2. ⑧이 부분 칸 합계를 봐야 하면, 이미 `building-std-two-parts`를 import하는 `lib/calc/transfer-tax-validate-asset.ts`(`:22-24`)에서 부른다. 또는 number-parse·area-utils만 import하는 새 leaf 모듈에 합계 함수를 두고 양쪽이 쓴다.
  3. clause-a에서 `building-std-two-parts`를 직접 import하는 대안: 실행 시 그래프에서 `building-std-two-parts`가 clause-a에 닿지 않으므로 **그 간선 하나로 새 실행 시 순환은 생기지 않는다**(그래프 성질 · 위 실측에서 도출). 다만 초기화 순서 오류가 나지 않는지는 테스트로 재지 않았다(확인 필요 V-6). 추천 설계는 여전히 이 import를 쓰지 않는다.
- 착수 전·후 비교는 실행 시 그래프(`skipTypeImports`)로 한다. 직전 기록 기준선(madge 1,134건 · `building-std-two-parts` 포함 4건 — `building-std-remaining-fixes.plan.md` §6 V-6 구현)은 `import type`을 센 값으로 보인다(그 계획이 옵션을 적지 않아 확인 필요).

### 2.3 화면 (⑤)

- 판매 블록
  - `components/calc/transfer/CompanionSaleModeBlock.tsx:332-334` 건물 두 칸 분기 · `:336-338` `derivedSaleStdKind` 분기 · 그 밖은 `ApportionedPriceBlock`(`:136`) → `StandardPriceInput`(`:176-177`).
  - `components/calc/transfer/DerivedSaleStdKey.tsx:23-25` `cbUnitFieldInAcqSection` = 상속 아님 ∧ 환산 ∧ `resolveCbEra`. 의제취득일 전 증여 상가는 환산이 아니라 거짓이다.
- ③ 환산 칸 `components/calc/transfer/inheritance/PreDeemedConversionFields.tsx`(181줄)
  - `:43-45` 건물 주석: 「건물 기준시가는 2001.1.1. 전에 고시된 적이 없어 1985.1.1. 기준시가는 §164⑤ … 로만 산정된다. 그 값이 ② §164⑤ 가액이자 ③ 분자다(사용자 결정 Q-34 a · Q-35 a)」.
  - `:54-55` 건물 분자 안내: 「§164⑤ — 국세청장이 처음 고시한 건물 기준시가 × 1985년 산정기준율. … 이 값이 ② §164⑤ 가액이자 ③ 환산취득가액의 분자입니다.」
  - `:52-53` 상가 분자 안내: 「… 아래 §164⑥ 취득당시 기준시가 8개 항목을 모두 입력하면 그 값이 자동으로 쓰입니다.」
  - `:137-177` 분모 칸: `FieldCard field="standardPriceAtTransfer" label="양도시 기준시가"`, hint 「환산취득가 공식 분모 — 양도일 직전 공시된 기준시가.」(`:146`), `CurrencyInput`이 같은 필드에 쓴다(`:150-160`).
  - `:34-35` `hideTransferField` — 기준시가 평가 부담부증여는 양도정보의 같은 칸이 받는다.
- 기록 지점: `components/calc/transfer/CompanionAssetsSection.tsx:152` `withBuildingStdTotals(base, rawPatch, { isNonPrimary: idx > 0, transferTotalIsApportionKey })`.

### 2.4 ④ · ⑭ · 엔진 — 키와 분모는 payload에서 이미 나뉘어 있다

| 층 | 위치 | 내용 |
|---|---|---|
| ④ 안분 키 | `lib/calc/transfer-tax-api-bundled.ts:63-67` | `standardPriceAtTransferForApportion` = `primary.standardPriceAtTransfer`(함께 양도 지분이면 × 지분율) |
| ④ ③ 분모 | `lib/calc/transfer-tax-api-inheritance.ts:93-114` → `lib/calc/pre-deemed-auto-std-price.ts:169-179` | `preDeemedSentStdPrices` — 자동값이 없으면 `parseAmount(asset.standardPriceAtTransfer)`. `inheritedAcquisition.standardPriceAtTransfer`로 싣는다. 컴패니언도 같은 함수(`transfer-tax-api-companion-payload-blocks.ts:104`). |
| ④ 트리거 | `transfer-tax-api-inheritance.ts:70-74` | `inheritanceAssetKind ∈ {land, house_individual, house_apart}`. 건물·상가는 기본값 `land`(`lib/stores/calc-wizard-asset-factory.ts:143`)라 통과한다. |
| ⑭ 주 자산 | `app/api/calc/transfer/engine-input.ts:450` | `...toEngineSec163_9Inputs(data, transferDate, data.transferPrice)` — **계약 총액** |
| ⑭ leaf | `app/api/calc/transfer/route-inherited-acquisition.ts:29-41` | pre-deemed면 받은 `transferPrice`를 그대로 싣는다 |
| ⑭ 컴패니언 | `app/api/calc/transfer/bundled-split-helpers.ts:450-454` | 주석 「pre-deemed ③(환산)의 분자는 **이 자산의 §166⑥ 안분 양도가액**이다(계약 총액이 아니다)」 · `toEngineSec163_9Inputs(c, ctx.transferDate, a.allocatedSalePrice)` |
| ⑭ 주 자산 안분 항목 | `app/api/calc/transfer/bundled-route.ts:231`(`if (a.assetId === "primary")`) · `:234`(`const primaryItem = {`) · `:236`(`transferPrice: a.allocatedSalePrice`) · 객체 끝 `:256` | `{ ...engineInput, transferPrice: a.allocatedSalePrice, … }` — 최상위만 덮고 `inheritedAcquisition.transferPrice`는 그대로다(이 파일에 `inheritedAcquisition` 언급 없음 · grep) |
| 엔진 ③ 양도가액 | `lib/tax-engine/inheritance-acquisition-helpers.ts:497` | `transferPrice: base.transferPrice ?? rawInput.transferPrice` — 첫 자산은 base(계약 총액)가 이긴다 |
| 엔진 ③ 분모 | 같은 파일 `:418` | `base.standardPriceAtTransfer ?? houseDenominator ?? currentInput.standardPriceAtTransfer` |
| 엔진 3자 max | `lib/tax-engine/inheritance-acquisition-price.ts:166-178` · `:192-201` | ③ = 양도가 × 분자 ÷ 분모. ② = 주택·상가·토지·건물 §164 값 중 하나. `clauseAWins = clauseA > 0 && clauseA >= converted` |
| 엔진 환산 전환 | `inheritance-acquisition-helpers.ts:529-536` | ③ 채택이면 하류를 환산 모드로 바꾼다(`standardPriceAtAcquisition` = 분자 · `standardPriceAtTransfer` = 분모). 하류는 **안분 양도가액**으로 다시 환산한다. |
| 엔진 안분 | `app/api/calc/transfer/bundled-apportionment.ts:146` · `:171-172` | 주 자산 키 `standardPriceAtTransferForApportion ?? 0` · 컴패니언 키(전용 필드 우선) |

### 2.5 ⑧ · ⑥

- ⑧ 안분 블록: `lib/calc/transfer-tax-validate-asset.ts:431`(건물 두 칸) · `:435-437`(일반건물·상가 파생) · `:441-442`(그 밖 「양도시 기준시가를 입력하세요」).
- ⑧ ③ 분모(`lib/calc/transfer-tax-validate-clause-a.ts` `preDeemedConversionInputError` `:293`) — 세 곳이 모두 필드 `standardPriceAtTransfer`를 지목한다.
  1. `:313-320` **상가 전용**: §164⑥ 8칸이 차서 `commercialInheritanceValuation`이 payload에 있고, 의제취득일 전(`mode === "pre-deemed"`)이고, 양도시 기준시가가 0 이하이면 「의제취득일(1985.1.1.) 전 상속·증여 상가는 §164⑥ 취득당시 기준시가로 환산취득가액도 비교합니다 — 양도시 기준시가를 입력하세요」로 막는다. 기준시가 평가 부담부증여·담보 승(첫 자산)은 뺀다(`:314-315`). (v1.0에서 빠뜨렸다.)
  2. `:349-350` 분자는 있는데 분모가 없으면 막는다.
  3. `:358-359` ①② 없을 때 분모 필수.
  - 주석 `:334`: 「양도시 기준시가 칸은 §167의3 판정·공익수용 블록과 함께 쓴다」.
- ⑧ 실행 순서(코드 판독): clause-a는 `validateAssetAcquisition` 안에서 돈다 — `transfer-tax-validate-asset.ts:467` → `transfer-tax-validate-acquisition.ts:206`(`preDeemedConversionInputError`). 안분 키 블록(`validate-asset.ts:431-442`)은 그보다 앞이지만 `if (form.assets.length > 1 && !axisBBundle)` 안이라 **단건·축 B에서는 돌지 않는다**. 구분 기재(actual)에서는 `:419-420`(계약서상 양도가액)만 보고 키 블록으로 가지 않는다.
- ⑥: `lib/stores/transfer-per-asset-summary-helpers.ts:121·156`이 `standardPriceAtTransfer`를 안분 미리보기에 쓴다(코드 판독).
- 판정 술어: `lib/calc/selling-std-price-scope.ts:104-111` `preDeemedConversionFieldShown`(private) — 상속은 자산 종류를 가리지 않는다(일반건물 포함). 증여는 `isGiftPreDeemedConversionAsset`(`lib/calc/gift-pre-deemed.ts:15-19` · `giftEstimationGenericScope` — 일반건물 제외).

## 3. 법령 근거 (KoreanLaw MCP `get_law_text` · 조회기준일 2026-12-24 · verbatim)

### 3.1 「소득세법 시행령」 §176의2 (대통령령 · 시행 2026.12.3.)

- ②2호: 「법 제94조제1항제1호 및 제2호가목에 따른 토지ㆍ건물 및 부동산을 취득할 수 있는 권리의 경우에는 다음 계산식에 따른 금액. 이 경우 「부동산 가격공시에 관한 법률」에 따른 개별주택가격 및 공동주택가격(이들에 부수되는 토지의 가격을 포함한다)이 최초로 공시되기 이전에 취득한 주택과 부수토지를 함께 양도하는 경우에는 다음 계산식 중 취득당시의 기준시가를 제164조제7항에 따라 계산한 가액으로 한다.」
  - 계산식: 「양도당시의 실지거래가액, 제3항제1호의 매매사례가액 또는 동항 제2호의 감정가액 × 취득당시의 기준시가 / 양도당시의 기준시가 (제164조제8항의 규정에 해당하는 경우에는 동항의 규정에 의한 양도당시의 기준시가」
- ③: 1호 매매사례가액 → 2호 감정가액 → 3호 「제2항의 규정에 의하여 환산한 취득가액」 → 4호 기준시가(순차 적용).
- ④ 본문: 「법률 제4803호 「소득세법개정법률」 부칙 제8조에서 정하는 날(이하 "의제취득일"이라 한다)전에 취득한 자산(상속 또는 증여받은 자산을 포함한다)에 대하여 제3항제1호부터 제3호까지의 규정을 적용할 때에 의제취득일 현재의 취득가액은 다음 각 호의 가액 중 많은 것으로 한다.」
  - 1호: 「의제취득일 현재 제3항제1호 내지 제3호의 규정에 의한 가액」
- ⇒ ③(환산)의 양도가액은 「양도당시의 실지거래가액」이다. 일괄양도에서 자산별 양도가액은 영 §166⑥으로 안분한 금액이다(V-2 §5.2에서 본문 확인). 첫 자산만 계약 총액을 쓰는 지금 동작은 컴패니언 경로의 주석(`bundled-split-helpers.ts:452`)과도 어긋난다(§1.6 · PR-A).

### 3.2 「소득세법 시행령」 §163⑨ (대통령령 · 시행 2026.12.3.)

- 본문: 상속·증여받은 자산은 「상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조부터 제66조까지의 규정에 따라 평가한 가액 … 을 취득당시의 실지거래가액으로 본다. 다만, 다음 각 호의 어느 하나에 해당하는 경우에는 각 호의 구분에 따라 계산한 금액으로 한다.」
- 1호: 「「부동산 가격공시에 관한 법률」에 따라 1990년 8월 30일 개별공시지가가 고시되기 전에 상속 또는 증여받은 토지의 경우에는 상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조 내지 제66조의 규정에 의하여 평가한 가액과 제164조제4항의 규정에 의한 가액중 많은 금액」
- 2호: 「「상속세 및 증여세법」 제61조제1항제2호 내지 제4호의 규정에 의한 건물의 기준시가가 고시되기전에 상속 또는 증여받은 건물의 경우에는 … 평가한 가액과 제164조제5항 내지 제7항의 규정에 의한 가액중 많은 금액」
- ⇒ 토지(1호)와 건물(2호)을 **따로** 비교하는 구조다. 부수토지를 함께 가진 「건물(토지 제외)」 자산의 ②를 토지 §164④ + 건물 §164⑤로 볼지, 토지·건물 파트별로 3자 max를 따로 할지는 이 문언만으로 정할 수 없다(확인 필요 V-2).
- 3자 max(① 평가액 · ② §164④~⑦ · ③ 환산)를 한꺼번에 비교하는 근거는 엔진 주석이 드는 상속증여세과-223(2013.6.17.)이다(`lib/tax-engine/inheritance-acquisition-price.ts:120-121`). 이번에 MCP로 다시 열지 않았다(V-3 · 이번 결정과 무관).

### 3.3 「소득세법」 §99①1호 (법률 · 시행 2026.7.1.)

- 가목 토지: 「「부동산 가격공시에 관한 법률」에 따른 개별공시지가(이하 "개별공시지가"라 한다).」
- 나목 건물: 「건물(다목 및 라목에 해당하는 건물은 제외한다)의 신축가격, 구조, 용도, 위치, 신축연도 등을 고려하여 매년 1회 이상 국세청장이 산정ㆍ고시하는 가액」 — 딸린 토지 문구가 없다.
- 다목 오피스텔 및 상업용 건물: 「… 대통령령으로 정하는 오피스텔(이에 딸린 토지를 포함한다) 및 상업용 건물(이에 딸린 토지를 포함한다)에 대해서는 건물의 종류, 규모, 거래상황, 위치 등을 고려하여 매년 1회 이상 국세청장이 토지와 건물에 대하여 일괄하여 산정ㆍ고시하는 가액」
- ③3호: 「제1항제1호나목에 따른 기준시가가 고시되기 전에 취득한 건물의 취득 당시의 기준시가」 · ③4호: 「제1항제1호다목 또는 같은 호 라목 단서에 따른 기준시가가 고시되기 전에 취득한 오피스텔(이에 딸린 토지를 포함한다), 상업용 건물(이에 딸린 토지를 포함한다) 또는 공동주택의 취득 당시의 기준시가」 — 대통령령에 위임.

### 3.4 「소득세법 시행령」 §164 (대통령령 · 시행 2026.12.3.)

- ④: 「「부동산 가격공시에 관한 법률」에 따라 1990년 8월 30일 개별공시지가가 고시되기 전에 취득한 토지의 취득당시의 기준시가는 다음 산식에 의하여 계산한 가액으로 한다.」 — 1990년 1월 1일 기준 개별공시지가 × 취득당시의 시가표준액 ÷ (1990년 8월 30일 현재 시가표준액과 그 직전 시가표준액의 합계액 ÷ 2).
- ⑤: 「법 제99조제1항제1호나목에 따른 기준시가가 고시되기 전에 취득한 건물의 취득당시의 기준시가는 다음 산식에 의하여 계산한 가액으로 한다.」 — 「국세청장이 해당 자산에 대하여 최초로 고시한 기준시가 ×해당 건물의 취득연도ㆍ신축연도ㆍ구조ㆍ내용연수 등을 고려하여 국세청장이 고시한 기준율」
- ⑥: 「법 제99조제1항제1호다목 또는 같은 호 라목 단서에 따른 기준시가가 고시되기 전에 취득한 오피스텔(이에 딸린 토지를 포함한다), 상업용 건물(이에 딸린 토지를 포함한다) 또는 공동주택의 취득당시의 기준시가」 = 최초 고시 기준시가 × (취득당시 가목 + 나목 합계) ÷ (최초 고시 당시 가목 + 나목 합계). 후단: 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시 또는 취득당시의 법 제99조제1항제1호나목의 가액이 없는 경우에는 제5항을 준용하여 계산한 가액에 따른다.」
- ⑨: 수용·공매·경매 가액이 가목~라목 가액보다 낮으면 차액을 빼서 양도 당시 기준시가를 계산한다.
- ⑩: 다목의 범위 = 「국세청장이 … 지정하는 지역에 소재하는 오피스텔(이에 딸린 토지를 포함한다) 및 상업용 건물(이에 딸린 토지를 포함한다)」.

### 3.5 참고 — 「소득세법 시행령」 §163⑥ 개산공제 기준

- 1호 토지: 「취득당시의 법 제99조제1항제1호 가목의 규정에 의한 개별공시지가×3／100」
- 2호 가목: 다목 건물(「그 부수토지를 포함한다」)·라목 주택은 「취득당시의 법 제99조제1항제1호 다목 또는 라목의 가액×3／100」 · 2호 나목 「가목외의 건물」은 「취득당시의 법 제99조제1항제1호 나목의 가액×3／100」
- ⇒ 토지·건물을 함께 양도하면 개산공제도 토지분(가목) + 건물분(나목)을 기준으로 한다. 엔진은 ③ 채택 시 개산공제를 「분자 × 3%」로 붙인다(§1.6 실측 900,000 = 30,000,000 × 3%). 건물 분자를 건물분만 두면 개산공제에서도 토지분이 빠진다. 이 점도 Q-2 판단 자료다(엔진 산식 판독은 §1.6 수치로만 확인).

### 3.6 종류별 척도 판단

| 대상 | 양도시 기준시가(③ 분모 · 안분 키) | ③ 분자(의제취득일 현재 취득당시 기준시가) | 척도 |
|---|---|---|---|
| 건물(토지 제외) · 양쪽 소유 · 같은 날 | F-2 결정: 부수토지를 함께 가진다 → 가목 + 나목 | 화면 안내(`PreDeemedConversionFields.tsx:54-55`): §164⑤ **건물분만** | **불일치 가능** — 아래 도출. 확인 필요(V-1) |
| 일반건물 | 가목 + 나목(+ 증축 건물2) — V-2 §5.2와 같다 | 일반건물 엔진이 gb 부분 칸으로 파트별 계산 | 엔진 안에서 파트 단위로 맞다. ③ 칸은 쓰이지 않는다(§1.4) |
| 상가 | 다목 = 양도시 ㎡당 호별고시가 × round2(전용 + 공유) (`building-std-two-parts.ts:333-339`) | §164⑥ = 최초 고시 다목 × (취득당시 가목 + 나목) ÷ (최초 고시 당시 가목 + 나목) → **다목 척도**(딸린 토지 포함). 8칸이 차면 자동값(`lib/calc/pre-deemed-auto-std-price.ts:150-156`) | 분모를 다목으로 두면 **맞는다** |

**건물(토지 제외) 척도 도출 — 산술 항등식이며 법령 문언이 직접 정한 것은 아니다.**
- 계약 안에서 토지·건물 양도가액을 양도시 기준시가 비율로 나누면(영 §166⑥), 다음 둘이 정확히 같다.
  - 토지·건물을 따로 환산한 합: P × L85/(Ltr + Btr) + P × B85/(Ltr + Btr)
  - 묶어서 환산한 값: P × (L85 + B85)/(Ltr + Btr)
- 그래서 분모를 가목 + 나목(Ltr + Btr)으로 두려면 분자도 토지분 L85(§164④ — 1990.8.30. 전이라 등급 환산) + 건물분 B85(§164⑤)여야 한다.
- 분자를 건물분만 두고 분모를 가목 + 나목으로 두면 ③이 토지분만큼 작아진다.
- 지금 상태도 맞지 않는다: 조회하면 분모가 토지분만(300M), 분자는 건물분만(30M)이다. 사용자가 분모에 건물분(나목)만 넣으면 ③은 계약 10억 기준 750,000,000이 된다(산술 · 실측 안 함).
- 내부 선례
  - 매수 건물(양쪽 소유·같은 날)은 취득시 기준시가도 두 칸(토지 ㎡당 + 건물분)이다. 1990.8.30. 전 취득 토지분에는 「§164④ 환산 계산」 버튼이 있다(`lib/calc/building-land-sec164.ts:1-12` 주석 · `buildingLandSec164ButtonShown` `:26-30`).
  - 일반건물 의제취득일 전은 파트별 3자 max다(`general-building-pre-deemed.ts:1-20`).
  - 의제취득일 전 상속·증여 「건물(토지 제외)」만 분자가 「§164⑤ 건물분」 한 칸이다(Q-34 a — 그 계획은 부수토지를 다루지 않았다).
- 이 자산의 ③ 척도를 직접 정한 해석례·집행기준은 이번에 찾지 않았다 → **확인 필요(V-1)**. 프로젝트 규칙(근거 본문 미확인이면 착수 조건)에 따라 건물 갈래는 Q-2에서 착수 조건을 둔다.

## 4. 설계

### 4.1 선택지 비교 (Q-1)

**(a) 같은 사실은 한 칸 — 추천**
- 정본 필드 `standardPriceAtTransfer`를 유지한다. 부분 칸(상가 ㎡당 호별고시가 · 일반건물 gb 칸 · 건물 토지 ㎡당 + 건물분)의 합계를 `withBuildingStdTotals`가 그 필드에 쓴다.
- ③ 분모 칸과 판매 블록은 그 합계를 **읽기 전용**으로 보인다. 부분 칸은 ③(모든 모드에 있는 곳)에 둔다. 판매 블록은 「③에서 입력」 안내를 띄운다(PR-1 Q-2 a 관례 · `BuildingSaleStdParts.tsx:36-46`).
- ④·⑫·⑬·⑭·엔진은 바꾸지 않는다. payload는 이미 두 키로 나뉘어 있고(§2.4), 두 키가 같은 값을 받는 것이 법령상 맞다(§3.6 — 상가·일반건물 확정, 건물은 Q-2).
- 단점: `withBuildingStdTotals`는 모드를 보지 않는다. 그래서 **단건·구분 기재 모드의 ③ 분모도 부분 칸 합계로 바뀐다**(§1.5 — 세액이 바뀐다). 옛 이력은 Q-3대로 막힌다.

**(b) ③ 분모를 새 필드로 분리(예: `preDeemedStdPriceAtTransfer`)**
- ①② 새 필드 · ③ normalize(옛 의제취득일 전 자산의 값을 옮길지 — 옛 값이 조회로 덮인 토지분일 수 있어 결함이 옮겨 간다).
- ④ `preDeemedSentStdPrices`·`buildInheritedAcquisitionPayload` · ⑤ `PreDeemedConversionFields`의 `field` 이름(E2E 셀렉터 변경) · ⑧ clause-a `:313-320`·`:349-350`·`:358-359` 필드명.
- 덮어쓰기는 끊긴다. 대신 같은 사실(상가 다목, 건물 가목 + 나목)을 두 번 받는다 → `components/calc/CLAUDE.md` 「같은 의미 폼 필드의 양방향 read/write 통합」에 어긋난다.
- 이 필드를 읽는 다른 곳(clause-a 주석의 §167의3·공익수용 블록)도 감사해야 한다(V-7).
- 판매 블록 키가 토지분만인 결함은 그대로 남는다(키 쪽은 따로 고쳐야 한다).

**(c) 지금대로 + 안내**
- 판매 블록 종전 위젯에 「이 칸은 ③ 환산 분모와 같은 값입니다」 경고를 달거나, 의제취득일 전에서 조회 버튼을 막는다.
- 키가 토지분만인 결함(건물 −2,625,000 · 상가 −8,400,000 · 일반건물 −12,146,400 · 두 번째 자산 시료)은 남는다.

### 4.2 PR 나눔과 순서

| PR | 범위 | 착수 조건 |
|---|---|---|
| **PR-A** (먼저) | 첫 자산 ③의 양도가액을 안분 양도가액으로(Q-5) | 없음 |
| **PR-B** | 상가 상속·증여 · 일반건물 상속의 키·분모를 (a)로 통일 + Q-4 | PR-A 머지 뒤(anchor는 두 번째 자산 위치라 순서와 무관하지만, 첫 자산 anchor는 PR-A 뒤 값으로 잰다) |
| **PR-C** | 건물(토지 제외) 상속·증여 — 분모·키 두 칸 + 분자 두 칸(Q-2 a) | V-1·V-2 확인(해석례·집행기준) 뒤 |

- PR-B와 PR-C를 나누는 이유: 상가·일반건물은 척도가 법령상 맞는 것으로 확인됐다(§3.6). 건물은 분자 척도가 미확인이라, 묶으면 확인 전 착수가 된다.

### 4.3 PR-A — 첫 자산 ③ 양도가액

- 변경: `app/api/calc/transfer/bundled-route.ts` 주 자산 항목(`:231` 분기 · `:234-256` `primaryItem` · `:236` `transferPrice`)에서 `engineInput.inheritedAcquisition`이 있으면 그 `transferPrice`를 `a.allocatedSalePrice`로 덮는다. 컴패니언(`bundled-split-helpers.ts:454`)이 leaf에 안분 양도가액을 넘기는 것과 같은 결과를 만든다.
- 대안: 엔진 `inheritance-acquisition-helpers.ts:497`의 우선순위를 `rawInput.transferPrice ?? base.transferPrice`로 바꾼다. 엔진은 다건(합산)·단건·컴패니언이 모두 지나가므로 영향 범위가 넓다(다건 영향 미측정 · V-8). 그래서 추천하지 않는다.
- 같은 첫 자산에 실리는 다른 §163⑨ 키(`inheritedHouseValuation` · `commercialInheritanceValuation` · `pre1990Land`)가 계약 총액을 쓰는지는 재지 않았다(V-9). 착수 때 grep·probe로 먼저 확인한다.
- `bundled-route.ts` 주 자산 항목에서 `transferDate`·원본 `data`를 쓸 수 있는지는 구현 때 확인한다(같은 항목의 `:239`가 `data.ownershipRatio`를 이미 쓴다 — 코드 판독).
- 14지점: ⑭만 바뀐다. ⑦ 「상속 취득가액 의제」 금액은 엔진 echo라 따라서 바르게 나온다. 나머지 변경 없음.

### 4.4 PR-B — 상가 · 일반건물

**상가(상속·증여 의제취득일 전)**
- `building-std-two-parts.ts:316`의 의제취득일 전 제외를 지운다(새 import 없음). 판매 블록이 `DerivedSaleStdKey`로 바뀐다.
- ③ `PreDeemedConversionFields` 분모 칸: 상가면 `CurrencyInput` 대신 「양도시 ㎡당 호별고시가」(`cbUnitPriceAtTransfer`) 입력 + 읽기 전용 합계(= ㎡당 × round2(① 전용 + 공유)).
  - 전용·공유면적 칸은 ①(`components/calc/transfer/asset-sections/AssetAreaCommercial.tsx`)에 있다(grep · 의제취득일 전 상속 상가에서 그 칸이 보이는지는 확인 필요 V-10).
- 판매 블록 `DerivedSaleStdKey`: `cbUnitFieldInAcqSection`(`DerivedSaleStdKey.tsx:23-25`)에 「의제취득일 전 상속·증여」를 더해 읽기 전용 합계 + 「③에서 입력」 모드로 둔다(같은 필드를 두 번 그리지 않음).
  - 날짜 판정은 `DerivedSaleStdKey.tsx`에서 하므로 `building-std-two-parts.ts` import 제약과 무관하다. 다만 이 컴포넌트가 새로 import하는 모듈의 순환은 madge로 잰다.
- 합계 기록은 V-2 갈래(`building-std-two-parts.ts:187-195`) 그대로다. 「제외 → 파생」 전환 패치 재기록(R-2)도 그 갈래가 한다.

**일반건물(상속 의제취득일 전)**
- `:315`의 상속 의제취득일 전 제외를 지운다 → 판매 블록이 V-2 파생 키(gb 부분 칸 합)가 된다.
- ③ 분모·분자 칸은 계산에 쓰이지 않는다(§1.4). Q-4 (a)면 일반건물에서 숨긴다(`PreDeemedConversionFields`에 자산 종류 조건 — 또는 렌더 위치 `inheritance/PreDeemedInputs.tsx:118`에서). 숨기지 않으면 파생 합계가 분모 칸에 보이고, 사용자가 그 칸을 고치면 ⑧ `DERIVED_STALE`이 막는다.
- 숨길 때 ⑧ clause-a가 숨은 칸을 요구하지 않는지 확인해야 한다(§1.4: 구분 기재에서 분모 빈칸은 막지 않았다 · 분자 칸까지 숨길 때의 ⑧은 확인 필요 V-4).

**⑧ (상가)**
- 안분 블록은 `derivedSaleStdKind`가 넓어지면 `validate-asset.ts:435-437`이 따라온다. 단 이 블록은 다건·축 B 아님에서만 돈다(§2.5).
- clause-a의 세 지목(`:313-320` 상가 전용 · `:349-350` · `:358-359`)은 모두 필드 `standardPriceAtTransfer`를 가리킨다. 상가에서 그 칸이 읽기 전용 합계가 되면 지목할 입력 칸이 없다(막다른 길).
  - 특히 `:313-320`: ㎡당 호별고시가가 비어 합계도 빈 채로 남으면(§4.1 — 부분 칸이 덜 차면 합계를 쓰지 않는다) 8칸을 채운 의제취득일 전 상가는 단건·구분 기재에서 이 검사에 걸린다. 지금은 입력 칸이 있으니 맞는 지목이지만, PR-B 뒤에는 칸 없는 지목이 된다.
- 그래서 의제취득일 전 상가는 `derivedSaleStdKeyError`와 같은 검사(빠진 칸·옛 총액 지목)를 **모든 모드**에서 clause-a보다 먼저 돌린다.
  - 위치: `transfer-tax-validate-asset.ts`(이미 `building-std-two-parts` import · §2.2 규칙 2)에서 **`:467`(`validateAssetAcquisition` 호출)보다 앞**, 그리고 `:409`의 다건 블록 **밖**이어야 한다. 다건 블록 안에 두면 단건·축 B에서 돌지 않고, `:467` 뒤에 두면 clause-a `:320`이 먼저 칸 없는 필드를 지목한다(코드 판독).
  - 범위: `derivedSaleStdKind`처럼 부담부증여는 뺀다(`building-std-two-parts.ts:313` — 부담부증여는 파생 키 범위 밖이고, 시가 평가 부담부증여는 ③ 분모 칸을 종전대로 쓴다). 빼지 않으면 `__tests__/api/transfer.route.commercial-pre-deemed-numerator.routes.anchor.test.ts` V-2(`:237-241` 부담부증여 시가 · ⑧ `standardPriceAtTransfer` 단언)가 엉뚱하게 뒤집힌다(코드 판독 · 실측 안 함).
  - 새 anchor B7(§7.1)로 순서를 잡는다.

### 4.5 PR-C — 건물(토지 제외) (Q-2 a · V-1·V-2 확인 뒤)

- `:102` `!preDeemedGiftInheritBuilding(asset)` 조건을 지운다 → V-5 두 칸 술어 범위에 들어간다.
- `buildingTransferPartsInAcqSection`(`:237-239`)을 의제취득일 전 상속·증여 건물로 넓힌다(지역 함수라 import 없음). 판매 블록이 「③에서 입력」 모드가 된다.
- ③ 분모: 토지 ㎡당(`standardPricePerSqmAtTransfer` · `LandPriceLookupField` 필수) + 면적 + 건물분(`buildingStandardPriceAtTransfer`) + 읽기 전용 합계. 기존 `TransferStdPriceCard`를 다시 쓸 수 있는지는 확인 필요(V-12).
  - `components/calc/transfer/ExpropriationBlock.tsx:114-123`은 건물의 §164⑨ 양도시 기준시가로 이미 `standardPricePerSqmAtTransfer`를 읽는다(코드 판독). 같은 칸을 채우게 된다.
- ③ 분자·②: 토지분(1985.1.1. 기준 §164④ ㎡당 — 「§164④ 환산 계산」 버튼 재사용) + 건물분(§164⑤ 모달 · 지금 칸) + 읽기 전용 합계 = `standardPriceAtAcq`.
  - 부분 칸 후보: `standardPricePerSqmAtAcq` · `buildingStandardPriceAtAcq`. 이 필드들이 상속 건물에서 다른 뜻으로 쓰이는지 확인 필요(V-5).
  - `withBuildingStdTotals`의 취득시 갈래(`:196` `const acq = buildingStdAcqTwoPartsApplies(next)`)가 분자 합계를 쓰게 해야 한다. **공유 술어 `buildingStdAcqTwoPartsApplies`(`:144`)는 넓히지 않는다(v1.1 추천).** 대신 `building-std-two-parts.ts` 안에 지역 술어(예: 의제취득일 전 상속·증여 · 건물 · 양쪽 소유 · 같은 날)를 새로 두고 `:196`에서만 `∨`로 붙인다. 새 import는 없다(`preDeemedGiftInheritBuilding` `:71-75` 재사용).
  - 이유: 공유 술어는 다른 소비처 5곳이 읽는다(grep). 넓히면 그 화면·⑧이 의제취득일 전 상속 건물에서 켜질 수 있다.

    | 층 | 위치 | 그 소비처의 바깥 게이트(코드 판독) |
    |---|---|---|
    | ⑤ | `components/calc/transfer/CompanionAcqStdPriceSection.tsx:105` | 부모 `CompanionAcqPurchaseBlock`은 `CompanionAcquisitionCauseSection.tsx:240` 「매수 ∨ D2(토지 원인 다름) ∨ 건물 이월과세 혼합」일 때만 그린다 |
    | ⑤ | `components/calc/transfer/NonPurchaseSplitInputsBlock.tsx:74` | `:56` 양쪽 소유면 `return null` |
    | ⑧ | `lib/calc/transfer-tax-validate-split.ts:218`(`hasTotal`) · `:228` | `:203` `selfOwnsSplit`(`:159` 소유자 분리)일 때만 |
    | ⑧ | `lib/calc/transfer-tax-validate-bg.ts:593` · `:602`(`buildingStdAcqPartsError` 안에서 공유 술어) | `:202`·`:204` `buildingStdBgTwoPartsApplies` — 부담부증여만 |
    | 기록 | `building-std-two-parts.ts:196` · `:285`(`buildingStdAcqPartsError`) | — |

  - 코드 판독으로는 양쪽 소유 · 같은 날 의제취득일 전 상속·증여 건물에서 위 ⑤⑧ 4곳의 바깥 게이트가 모두 닫힌다. 그래도 공유 술어를 넓히는 안을 고르면 PR-C 착수 때 DOM probe(두 ⑤ 컴포넌트가 렌더되지 않음)와 ⑧ probe(`validate-split`·`validate-bg` 지목 불변)로 재야 한다(확인 필요 V-5). 지역 술어 안이면 이 재측정이 필요 없다.
  - ② = 분자(Q-34 a 유지)라 ②도 토지분만큼 커진다. 3자 max 채택이 바뀔 수 있다(실측 안 함 · R-3).
- ⑧: V-5 술어가 넓어지면 안분 블록(`:431`)이 따라온다. clause-a의 분모·분자 요구는 상가와 같은 방식으로 부분 칸을 지목한다(모든 모드).

### 4.6 옛 저장값 (Q-3)

- 관례(F-2 Q-2 a · V-2 Q-3 a · V-5 Q-4 a): ⑧이 옛 총액을 막고 부분 칸을 지목한다.
- 이번에는 ③ 분모가 단건에서도 세액에 닿는다(§1.5). 그래서 (a)는 **단건·구분 기재의 옛 이력도 막는다**. 부분 칸을 다시 넣어야 계산된다.
- 안분 모드에서만 막는 대안(b)은 같은 필드의 기록 정책이 모드마다 갈린다(V-6 게이트 `building-std-two-parts.ts:197-200`처럼 복잡해진다). 막다른 길이 생기는지 재지 않았다(V-13).

## 5. 14 동기화 지점

| 지점 | PR-A | PR-B (상가·일반건물) | PR-C (건물) |
|---|---|---|---|
| ① 폼 타입 | 변경 없음 | 변경 없음(`cbUnitPriceAtTransfer`·gb 칸 기존) | 변경 없음(부분 칸 기존 필드 재사용 — V-5) |
| ② initial | 변경 없음 | 변경 없음 | 변경 없음 |
| ③ normalize | 변경 없음 | 변경 없음(옛 값은 ⑧이 막음) | 변경 없음 |
| ④ API 변환 | 변경 없음 | 변경 없음 — 키(`transfer-tax-api-bundled.ts:63-67`)와 분모(`preDeemedSentStdPrices`)가 같은 정본 총액을 읽는다 | 변경 없음(분자 합계도 `standardPriceAtAcq`) |
| ⑤ UI | 변경 없음 | `PreDeemedConversionFields`(상가 분모 → ㎡당 + 합계 · 일반건물 숨김) · `DerivedSaleStdKey`(「③에서 입력」) · `CompanionSaleModeBlock`(술어로 자동) | `PreDeemedConversionFields`(분모·분자 두 칸 + 합계) · `BuildingSaleStdParts`(자동) · 공유 술어 `buildingStdAcqTwoPartsApplies`를 읽는 `CompanionAcqStdPriceSection:105`·`NonPurchaseSplitInputsBlock:74`은 **변경 없음**(지역 술어 안 · §4.5) |
| ⑥ 사이드바 | 변경 없음 | 변경 없음(`transfer-per-asset-summary-helpers.ts:121·156`이 같은 총액을 읽음 — 값만 바르게 됨) | 같음 |
| ⑦ 결과 | echo가 실제 취득가액과 같아진다(코드 변경 없음) | 변경 없음(`convertedDenominator` echo는 같은 값) | 변경 없음 |
| ⑧ validation | 변경 없음 | 안분 블록 자동 · 모든 모드에서 상가 부분 칸·옛 총액 지목 — `validate-asset.ts:467` 앞 · 다건 블록 밖(clause-a `:313-320`·`:349-350`·`:358-359`의 `standardPriceAtTransfer` 지목보다 먼저) · 부담부증여 제외 | 안분 블록 자동 · 분모·분자 부분 칸 지목(같은 위치 규칙) · `validate-split:218·228`·`validate-bg:593·602`는 변경 없음(지역 술어 안) |
| ⑨⑩ Zod enum | 변경 없음 | 변경 없음 | 변경 없음 |
| ⑪ 자산 acquisitionDate fallback | 변경 없음 | 변경 없음 | 변경 없음 |
| ⑫ Zod 입력 | 변경 없음 | 변경 없음 | 변경 없음 |
| ⑬ body spread | 변경 없음 | 변경 없음 | 변경 없음 |
| ⑭ route 매핑 | **변경** — 주 자산 항목의 `inheritedAcquisition.transferPrice` = 안분 양도가액 | 변경 없음 | 변경 없음 |
| 엔진 | 변경 없음 | 변경 없음 | 변경 없음 |
| 기록(`withBuildingStdTotals`) | — | `:316`·`:315` 제외 삭제(V-2 갈래가 기록) | `:102` 삭제 · `:196` 취득시 갈래에 지역 술어 `∨`(공유 술어 `:144`는 그대로) |

## 6. 사용자 결정

| Q | 질문 | 선택지 |
|---|---|---|
| Q-1 | 판매 블록 안분 키와 ③ 환산 분모를 어떻게 정리할지 | **(a) 추천** 같은 사실은 한 칸(§4.1 a). 이유: payload가 이미 두 키를 나눠 같은 값을 싣고 있고, 법령상 두 값은 같은 「양도당시의 기준시가」다(§3.1 · §3.6). 필드 추가가 없다. / (b) ③ 분모 새 필드 — 같은 사실을 두 번 받고, 판매 키 결함은 따로 고쳐야 한다. / (c) 지금대로 + 안내 — 세액 결함이 남는다. |
| Q-2 | 건물(토지 제외) 의제취득일 전 ③ 분자·② 척도 | **(a) 추천** 분자도 토지분(§164④ ㎡당 — 기존 버튼 재사용) + 건물분(§164⑤ 모달) 두 칸, 합계 = 분자 = ②. 단 해석례·집행기준 확인(V-1·V-2)을 착수 조건으로 두고, 확인 전에는 PR-C를 시작하지 않는다(그동안 건물은 종전 위젯 · 지금 결함 유지). 이유: 분모를 가목 + 나목으로 두면 산술상 분자도 같은 척도여야 하고(§3.6), 개산공제 기준(§163⑥1호·2호나목)도 토지분 + 건물분이다(§3.5). / (b) 건물을 이 계획에서 아주 뺀다(PR-B만). / (c) 분자는 건물분 유지, 분모·키만 두 칸 — 척도가 갈려 ③이 토지분만큼 작아진다(비추천). / (d) 일반건물처럼 토지·건물 파트별 3자 max — ① 평가액을 파트로 나눠 받아야 해 새 칸이 생긴다(§163⑨ 1호·2호 분리 구조와는 가깝다 · 근거 확인 필요 V-2). |
| Q-3 | 옛 저장값 | **(a) 추천** 관례대로 ⑧이 모든 모드에서 부분 칸을 지목해 막는다. 이유: 정본 필드가 하나라 모드마다 기록 정책을 나누면 V-6 게이트처럼 복잡해진다. / (b) 안분 모드에서만 막는다 — 단건 옛 값은 계속 계산되지만 막다른 길 여부 미확인(V-13). |
| Q-4 | 일반건물 의제취득일 전 상속의 ③ 분자·분모 칸 | **(a) 추천** 일반건물에서 숨긴다. 이유: 값을 바꿔도 세액이 같다(§1.4 — 분모 4가지 · 분자 30M/90M). 쓰이지 않는 칸은 사용자를 헷갈리게 한다. / (b) 둔다 — 파생 합계가 보이고, 고치면 ⑧이 막는다. |
| Q-5 | 첫 자산 ③ 계약 총액 결함 | **(a) 추천** 이 계획서의 독립 PR-A로 먼저(§4.3 · ⑭ route). 이유: 원인 층(⑭)이 키·분모(⑤⑧)와 겹치지 않고, 범위가 더 넓으며(토지 등 모든 의제취득일 전 상속·증여 첫 자산 · 안분·구분 기재), B 갈래의 첫 자산 수치를 바꾼다. / (b) 별도 계획서로 뺀다. / (c) 엔진 `:497` 우선순위 변경 — 다건·단건 영향 미측정(V-8). |

### 6.1 기존 사용자 결정과의 관계

- V-5 Q-2 a(의제취득일 전 건물 제외)·V-2의 의제취득일 전 제외: 이 계획이 그 제외를 푸는 후속이다(2026-12-24 사용자 결정 — 별건 계획).
- Q-34 a(② = ③ 분자 · 새 칸 없음): Q-2 (a)는 이 원칙을 유지한다. 분자 칸을 두 부분 + 합계로 바꿀 뿐 ②를 따로 받지 않는다.
- 3자 max(상속증여세과-223 · 사용자 결정 C): 바꾸지 않는다. 메모리 「의제취득일 전 상속 취득가액 = 3자 max(C) 유지 · 재제안 금지」와 충돌하지 않는다.

## 7. 테스트 계획

### 7.1 Pre-Do anchor (수정 전 실패를 먼저 확인)

**PR-A** — 새 파일 `__tests__/api/transfer.route.pre-deemed-primary-allocated-price.anchor.test.ts`(route POST · mock 세율)
- A1 건물 상속 1980 · K=D=340M · 첫 자산: 결정세액 = 같은 시료 두 번째 자산 값(243,885,000 근사 기준). 수정 전 244,539,150 → **실패 예상**.
- A2 첫 자산 echo(「상속 취득가액 의제」 금액) = 실제 취득가액. 수정 전 88,235,294 ≠ 46,875,000 → **실패 예상**.
- A3 토지 의제취득일 전 상속 첫 자산: 수정 전 244,539,150 vs 두 번째 자산 243,885,000 → **실패 예상**.
- A4 구분 기재(actual) 모드 첫 자산: 같은 차이 → **실패 예상**.
- A5 계약 20억 시료: 576,995,250 불변(③이 두 기준 모두 이김 · 회귀).
- A6 단건 모드 불변(§1.5 값 · 회귀).
- 수정 후 정확한 값은 anchor로 다시 잰다. 지금 값은 「같은 사실을 두 번째 자산 자리에 둔 실측값」이라 근사 기준이다(V-14).

**PR-B** — 화면 패치 → ⑧ → ④ → route (두 번째 자산 위치)
- B1 상가 상속·증여 1980: ③에서 ㎡당 호별고시가 입력 → 총액 450,000,000 · 키·분모 450M · 결정세액 238,110,000. 수정 전: 그 칸이 없음 → **실패 예상**.
- B2 일반건물 상속 1980: gb 칸 → 키 500,000,000 · 228,483,600. 수정 전 판매 블록 조회 키 300M → 240,630,000 → **실패 예상**.
- B3 일반건물 상속: ③ 칸 값과 무관(Q-4 a면 칸 없음 · 결정세액 불변).
- B4 옛 총액 300M(상가 부분 칸 빈칸) → ⑧이 `cbUnitPriceAtTransfer` 지목. 수정 전 통과 → 246,510,000 → **실패 예상**.
- B5 단건 상가 1980: ③ 분모 = 부분 칸 합계 · 결정세액 237,145,400(D 450M 실측값). 수정 전 칸 값 그대로.
- B6 단건 상가 옛 이력(총액만) → ⑧ 부분 칸 지목(Q-3 a). 수정 전 통과 → **실패 예상**.
- B7(v1.1) 단건 · 의제취득일 전 상속 상가 · §164⑥ 8칸 채움 · `cbUnitPriceAtTransfer` 빈칸 → ⑧이 `cbUnitPriceAtTransfer`를 지목한다(`standardPriceAtTransfer` 아님). 수정 전에는 clause-a `:320`이 `standardPriceAtTransfer`를 지목한다(`commercial-pre-deemed-numerator` V-1 `:229-235`가 그 동작을 단언 · 코드 판독) → **실패 예상**. 같은 시료를 구분 기재 2건 묶음에서도 단언한다.
- B8(v1.1) 같은 시료 · 시가 평가 부담부증여 → ⑧ 지목 불변(`standardPriceAtTransfer` · 부담부증여 제외 회귀).

**PR-C** (Q-2 a 확정 뒤)
- C1 건물 상속·증여 1980: 분모 두 칸 → 340,000,000 · 두 번째 자산 243,885,000(분자 30M 유지 시 body 조작 실측값). 분자 두 칸 값은 V-1 결론에 따라 시료를 정한 뒤 수정 전에 다시 잰다.
- C2 옛 총액 → ⑧ 부분 칸 지목.

### 7.2 DOM anchor

- 의제취득일 전 건물(PR-C)·상가·일반건물(PR-B) 안분 모드: `[data-field="standardPriceAtTransfer"]` 입력 칸 3 → 0(읽기 전용 합계는 testid로). 수정 전 3 → **실패 예상**.
- 덮어쓰기 재현(§1.2): 판매 블록 ㎡당 입력이 ③ 값을 덮음 → 수정 뒤에는 판매 블록에 그 칸이 없다.
- 일반건물 상속 1980 · Q-4 a: ③ 분자·분모 칸 0개.

### 7.3 E2E 1건

- `e2e/bundled-apportion-key-gb-cb.spec.ts`(V-2 기존 spec)에 의제취득일 전 상속 상가 + 토지 안분 케이스 추가: ③ ㎡당 호별고시가 입력 → 판매 블록 합계 450,000,000 → Network 본문 `standardPriceAtTransferForApportion`·`inheritedAcquisition.standardPriceAtTransfer` 둘 다 450000000.

### 7.4 기존 시료 — 뒤집힐 후보 (몇 건인지는 확인 필요 V-15)

- `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V7·V7′(`:131`·`:162` — 의제취득일 전 술어 false 단언 · PR-C에서 뒤집힘)
- `__tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts` K10(`:224-234` — 의제취득일 전 상가·일반건물 상속 「총액 보존」 단언 · PR-B에서 뒤집힘)
- `__tests__/components/building-sale-std-parts.anchor.test.tsx` D6(`:83`) · `__tests__/components/derived-sale-std-key.anchor.test.tsx` D5(`:87` — 의제취득일 전 상속 상가 종전 위젯)
- `__tests__/api/transfer.route.gb-pre-deemed-3way-max.routes.anchor.test.ts` · `__tests__/api/transfer.route.building-163-9-proviso.anchor.test.ts`(PD 시료 · `building-163-9-proviso-164-5.plan.md` §9.5)
- (v1.1 추가) `__tests__/api/transfer.route.companion-inherit-valuation-share.anchor.test.ts` — 화면 → ⑧(`issuesOf` `:62-66` · `collectStepIssues`) → ④ → route를 구분 기재·안분 두 모드로 돌린다(`:209` 루프). V-5 때 이 파일의 건물 행을 고친 적이 있다(`building-std-remaining-fixes.plan.md` §4.8).
  - `:180` 「상가 상속 1983(의제 전)」 · `:202` 「상가 상속 1983 지분 70%」(PR-B): `FLAT`(`:145-150`)은 `standardPriceAtTransfer` 총액만 넣고 cb 칸은 1985년 이후에만 넣는다(`:150`). Q-3 (a)면 ⑧이 두 모드 모두에서 막는다(코드 판독).
  - `:182` 「건물(토지 제외) 상속 1983(의제 전)」(PR-C): 양도시 부분 칸(`:148` ㎡당 4,000,000 × 100㎡ + 건물분 200,000,000 = 600,000,000)은 총액과 맞는다. 분자 부분 칸은 없다(`standardPriceAtAcq`도 없다). PR-C ⑧ 설계에 따라 뒤집힐 수 있다(확인 필요).
  - `:185` 일반건물 상속 1983(PR-B): `GB`(`:151-155`)의 gb 칸 합(㎡당 5,514,000 × 205 + 259,072,400 = 1,389,442,400)이 `standardPriceAtTransfer`와 같다(산술). `derivedSaleStdKeyError`가 다른 칸까지 보는지에 따라 달라진다(확인 필요).
- (v1.1 추가) `__tests__/api/transfer.route.commercial-pre-deemed-numerator.routes.anchor.test.ts`(PR-B) — 1983 상속 상가(`:36-48`)가 cb 양도시 칸 없이 총액 600,000,000만 넣는다. ⑧을 `allIssues`(`:87`)로 본다.
  - V-1(`:229-235`)은 ⑧이 `standardPriceAtTransfer`를 지목한다고 단언한다 → PR-B 뒤 `cbUnitPriceAtTransfer`로 바뀐다(B7).
  - N-1~N-6·C-1·W-1(단건) 등 총액만 넣은 행은 Q-3 (a)면 ⑧에 막힌다. 이 파일은 ⑧ 결과를 단언하는 행과 아닌 행이 섞여 있어 몇 건인지는 확인 필요.
  - V-2(`:237-241` 부담부증여 시가)는 부담부증여 제외(§4.4)를 지키면 불변이어야 한다(B8).
- (v1.1 추가) `e2e/building-163-9-proviso-164-5.spec.ts` BD-4·BD-5(`:99-123`, PR-C) — 1983 상속 건물에 총액 `standardPriceAtTransfer` 400,000,000만 넣고, ③ 분자 안내 「이 값이 ② §164⑤ 가액이자 ③ 환산취득가액의 분자입니다」(`:106`·`:120`)를 단언한다. PR-C는 이 안내와 칸 구성을 바꾼다.
- e2e grep(`commercial_building` + 1950~1989 날짜): `e2e/transfer-dead-end-defects.spec.ts`(`:597` 상가는 매수 → 증여 전환 · 취득일은 바탕 자산 `2015-03-01` · 1980년대 날짜는 `inheritedLand` 토지 행), `e2e/_helpers/validation-field-jump-cases-leaf.ts`(1984 `preDeemed` 바탕은 토지 · `:237` 상가 행은 `sec` = 2000년), `e2e/_helpers/validation-field-jump-cases-commercial.ts`(`cbPre` 2003년 · `:118` 1988년), `e2e/bg-163-9-proviso-land-house.spec.ts`(상가 행 2003년). 모두 의제취득일 전 상가가 아니었다(파일 판독).
- 같은 grep을 `__tests__`·`e2e` 전체에 건물·일반건물·상가로 넓히면 160여 파일이 걸린다(1980년대 날짜가 아무 데나 있으면 걸리는 거친 grep). 위 목록 밖은 분류하지 않았다(V-15).

## 8. 뮤테이션 목록 (각각 원복 · 잡히는 anchor)

| # | 뮤테이션 | 잡아야 할 테스트 |
|---|---|---|
| M-1 | PR-A 덮기 제거 | A1~A4 |
| M-2 | PR-A 덮기를 컴패니언에도 적용(이중 축소) | 두 번째 자산 회귀 |
| M-3 | `:316` 상가 제외 되살림 | B1·B4·DOM |
| M-4 | `:315` 일반건물 제외 되살림 | B2·DOM |
| M-5 | 모든 모드 ⑧ 상가 부분 칸 검사 끔 | B4·B6 |
| M-6 | 그 검사를 안분 모드로만 한정 | B6 |
| M-7 | Q-4 숨김 조건 반전 | DOM(일반건물 ③ 칸) |
| M-8 | `DerivedSaleStdKey` 「③에서 입력」 조건 되돌림 | DOM(같은 필드 2회) |
| M-9 | (PR-C) `:102` 되살림 | C1·DOM |
| M-10 | (PR-C) 분자 합계에서 토지분 빼기 | C1 분자 단언 |
| M-11 | (v1.1) PR-B 상가 부분 칸 검사를 `validate-asset.ts:467` 뒤로 옮기거나 다건 블록 안으로 옮김 | B7 |
| M-12 | (v1.1) 그 검사에서 부담부증여 제외를 지움 | B8 · `commercial-pre-deemed-numerator` V-2 |

## 9. 위험

- R-1 단건 모드 세액 변화: ③ 분모 정본이 부분 칸 합계로 바뀐다(§1.5 · 상가 D 300M → 450M이면 227,345,400 → 237,145,400). 옛 이력 ⑧ 차단 범위가 단건까지 넓어진다(Q-3 a).
- R-2 순환 import: 실행 시 그래프에서 clause-a → `building-std-two-parts` 간선은 새 순환을 만들지 않지만(§2.2), 초기화 순서 오류 여부는 재지 않았다. 추천 설계는 validate-asset 쪽에 둬서 이 간선을 쓰지 않는다. 착수 전·후 madge(`skipTypeImports`) 비교 + 영향 테스트 전체(§2.2).
- R-3 건물 분자 척도를 바꾸면 ②(= 분자)가 토지분만큼 커져 3자 max 채택이 바뀔 수 있다(실측 안 함 · PR-C 착수 때 잰다).
- R-4 다건(합산 계산) 경로 미측정(`building-std-remaining-fixes.plan.md` §2.B-11과 같은 항목).
- R-5 지분(축 B · 함께 양도 지분) 의제취득일 전 시료 미측정 — ④ 안분 키는 × 지분율, ③ 분모는 `preDeemedSentStdPrices` 원값이다(코드 판독 · 척도 비교 안 함).
- R-6 부담부증여 의제취득일 전(`hideTransferField`)은 `derivedSaleStdKind`(`:313`)와 V-5 술어(`:98`)가 이미 뺀다(코드 판독). 이 계획은 건드리지 않는다.

## 10. 범위 밖

- 소유자 분리(건물만 소유 등) 의제취득일 전 건물 — §1.1 표의 부분 칸 1+1은 V-11 영역.
- 다건(합산 계산) 경로.
- 3자 max 자체(사용자 결정 C · 재제안 금지).

## 11. 확인 필요 (V-n 레지스터)

| V | 내용 | 막는 것 |
|---|---|---|
| V-1 | 토지·건물을 함께 가진 「건물(토지 제외)」 자산의 의제취득일 전 ③ 분자·분모 척도(해석례·집행기준) | PR-C 착수 |
| V-2 | §163⑨ 1호·2호를 그런 자산에 적용할 때 ②를 토지 §164④ + 건물 §164⑤ 합으로 볼지, 파트별 비교(Q-2 d)로 볼지 | PR-C 설계 |
| V-3 | 상속증여세과-223 본문 MCP 재확인(3자 max 근거) | 없음(이번 결정과 무관) |
| V-4 | 일반건물 ③ 칸 비소비가 다른 조합(소유자 분리 · 부분 상속 · 증여 파트)에서도 성립하는지 · 칸을 숨길 때 ⑧이 숨은 칸을 요구하지 않는지 | PR-B Q-4 |
| V-5 | `standardPricePerSqmAtAcq`·`buildingStandardPriceAtAcq`를 의제취득일 전 상속 건물 분자 부분 칸으로 재사용해도 다른 소비처와 충돌하지 않는지. (v1.1) 공유 술어 `buildingStdAcqTwoPartsApplies`를 넓히는 안을 고르면 소비처 5곳(§4.5 표)의 DOM·⑧ probe — 지역 술어 안(추천)이면 불필요 | PR-C |
| V-6 | clause-a에서 `building-std-two-parts`를 직접 import할 때 초기화 오류 여부. (v1.1) 실행 시 새 순환 수는 0으로 도출됨(§2.2 — `building-std-two-parts`가 실행 시 clause-a에 닿지 않음). 남은 것은 테스트 실측과 직전 기준선 1,134건의 측정 옵션 | 설계 대안 판단만 |
| V-7 | clause-a 주석의 「§167의3 판정·공익수용 블록」이 의제취득일 전 자산에서 이 필드를 읽는지 | Q-1 (b)를 고를 때 |
| V-8 | 엔진 `:497` 우선순위를 바꾸면 다건·단건에 생기는 영향 | Q-5 (c)를 고를 때 |
| V-9 | 첫 자산에 실리는 다른 §163⑨ 키(주택 3시점·상가 §164⑥·1990 토지)가 계약 총액을 쓰는지 — **해소(§13.3)**: 세 키는 양도가액을 싣지 않는다. ③ 양도가액은 `inheritedAcquisition.transferPrice` 한 길이다 | PR-A 범위 |
| V-10 | 의제취득일 전 상속 상가에서 ① 전용·공유면적 칸이 보이는지 | PR-B ⑤ |
| V-11 | (v1.1 코드 판독으로 좁힘) 다건 블록(`validate-asset.ts:409` 안)은 단건·축 B에서 돌지 않는다. 그래서 위치는 그 블록 밖 · `:467` 앞이다(§4.4). 남은 것: 그 위치에서 단건·구분 기재·축 B 세 경우를 B7 anchor로 실측 | PR-B ⑧ |
| V-12 | ③ 분모 두 칸에 `TransferStdPriceCard`를 다시 쓸 수 있는지 | PR-C ⑤ |
| V-13 | 안분 모드 한정 차단(Q-3 b)의 막다른 길 여부 | Q-3 (b)를 고를 때 |
| V-14 | PR-A 수정 후 수치(지금 값은 두 번째 자산 위치 근사) — **해소(§13.4)**: 수정 후 첫 자산 값이 두 번째 자산 값과 원 단위까지 같다 | PR-A anchor 기대값 |
| V-15 | §7.4 기존 시료가 실제로 몇 건 깨지는지 — v1.1에서 `companion-inherit-valuation-share`(:180·:182·:185·:202) · `commercial-pre-deemed-numerator`(V-1·단건 행) · e2e `building-163-9-proviso-164-5` BD-4·BD-5 추가. 거친 grep 160여 파일 중 나머지는 미분류 | PR-B·PR-C 범위 |
| V-16 | 다건·지분·부담부증여 의제취득일 전 | 범위 밖 판정 |
| V-17 | (2026-12-24 리뷰) 의제취득일 전 상속·증여 토지가 배율 초과로 두 카드로 나뉠 때 §163⑨ 입력(`inheritedAcquisition`)이 두 카드에 복사되어 ①·② 채택 시 취득가액이 이중 공제된다 — **결함 확인됨(§13.9)**. 고치는 방법(비율 안분 / ⑧·⑫ 차단)은 사용자 결정 대기. 역방향(첫 자산이 부수토지 · `splitReversePrimaryLand`)과 `pre1990Land`·`inheritedHouseValuation` 등 다른 §163⑨ 키의 분리 동작은 실측하지 않았다 | 별도 PR 착수 |

## 12. 실측 probe 목록 (모두 지움)

- `__tests__/calc/zz-probe-v9-body.test.ts` — 5종 × 위치의 ④ 본문·결정세액
- `__tests__/calc/zz-probe-v9-matrix.test.ts` — K·D 격자 · 일반건물 분모·분자 무관 · 단건 모드
- `__tests__/calc/zz-probe-v9-primary.test.ts` — 첫 자산 ③ 계약 총액 · 토지 · 구분 기재 · 20억
- `__tests__/components/zz-probe-v9-dom.test.tsx` — DOM 칸 수
- `__tests__/components/zz-probe-v9-dom2.test.tsx` — 판매 블록 ㎡당 입력이 ③ 값을 덮음
- (v1.1) madge 스크립트 2개 — 저장소 밖 임시 폴더(`madge-probe.cjs` · `madge-probe2.cjs`). madge 8.0.0 npx 캐시본을 `require`했고 새로 설치하지 않았다. 저장소에 파일을 만들지 않았다.
- 지운 뒤 `git status --short`에 probe 파일이 없음을 확인했다. 법령 본문(§176의2 · §163 · 소득세법 §99 · §164)은 이 문서를 쓰며 MCP로 다시 열어 §3의 인용과 대조했다.

## 검토 반영(v1.1)

검토 결과 5건을 하나씩 다시 확인한 뒤 고쳤다.

1. §4.3·§2.4 인용 정정 — `bundled-route.ts`에서 `data.ownershipRatio`를 처음 쓰는 줄은 `:236`이 아니라 `:239`다. 주 자산 항목은 `:231`(분기) · `:234`(`const primaryItem`) · `:236`(`transferPrice`) · `:256`(객체 끝)이다. 검토가 낸 범위 `:231-249`는 객체 끝이 `:256`이라 쓰지 않았다.
2. §2.5·§4.1(b)·§4.4·§5 ⑧ — clause-a의 상가 전용 검사 `:313-320`을 더했다(v1.0에서 빠뜨림). 줄 번호를 `:349-350`·`:358-359`로 고쳤다. PR-B 상가 검사 위치를 「`validate-asset.ts:467` 앞 · 다건 블록 밖 · 부담부증여 제외」로 못 박았다. anchor B7·B8과 뮤테이션 M-11·M-12를 더했다. V-11은 코드 판독으로 좁혔다.
3. §7.4 — `companion-inherit-valuation-share`(:180·:202 상가 PR-B · :182 건물 PR-C · :185 일반건물)를 더했다. grep 중에 찾은 `commercial-pre-deemed-numerator`(V-1이 clause-a `:320` 지목을 단언)와 e2e `building-163-9-proviso-164-5` BD-4·BD-5도 더했다. 검토가 짚은 e2e 두 파일은 열어 보니 의제취득일 전 상가가 아니었다. V-15를 고쳤다.
4. §2.2 — madge를 `import type` 포함·제외로 다시 쟀다. v1.0의 정방향 경로 예는 `import type` 간선 2개를 지난다. 실행 시 그래프에서는 `building-std-two-parts`가 clause-a에 닿지 않아 두 파일이 같은 강연결 요소가 아니다. 설계 규칙(새 import 금지)은 바뀌지 않는다. R-2·V-6을 고쳤다.
5. §4.5·§5 — 공유 술어 `buildingStdAcqTwoPartsApplies`를 넓히지 않고, PR-C는 `:196` 기록 갈래에만 지역 술어를 붙이도록 바꿨다. 공유 술어 소비처 5곳과 각자의 바깥 게이트를 표로 적었다(코드 판독). 공유 술어를 넓히는 안의 실측은 V-5에 넣었다.

- 결정 색인(Q-1~Q-5)과 추천은 바뀌지 않았다.
- 이번 검토 반영에서 세액 수치는 다시 재지 않았다(§1 수치는 v1.0 실측 그대로). 법령 인용도 새로 더하지 않았다.

## 13. 구현 (PR-A · 사용자 결정 2026-12-24 「모두 추천안으로」)

- 결정: Q-1 ~ Q-5 모두 (a). 이 PR은 Q-5 (a) — PR-A만 한다. PR-B(상가·일반건물)·PR-C(건물 두 칸)는 시작하지 않았다. PR-C는 V-1·V-2(해석례·집행기준) 확인 뒤에 시작한다.
- 브랜치: `fix/pre-deemed-primary-allocated-price`(origin/master `0810f911f`에서 시작).

### 13.1 바꾼 것

- `app/api/calc/transfer/bundled-route.ts:243-251` — 일괄양도 주 자산 항목(`primaryItem`)에서 `engineInput.inheritedAcquisition.transferPrice`가 있으면(= 의제취득일 전 모드 · `route-inherited-acquisition.ts`가 그 모드에만 싣는다) 그 값을 `a.allocatedSalePrice`(이 자산의 §166⑥ 안분 양도가액, 구분 기재면 그 자산 양도가액)로 바꾼다.
  - 컴패니언은 이미 `bundled-split-helpers.ts:455`에서 같은 값을 넘긴다. 이제 주 자산과 컴패니언이 같은 값으로 ③을 계산한다.
  - 엔진(`inheritance-acquisition-helpers.ts:497` — base 값 우선)·④·⑧·⑫·⑬은 바꾸지 않았다. 14지점 중 ⑭만 바뀐다. ⑦ 「상속 취득가액 의제」 금액은 엔진 echo라 따라서 바르게 나온다.
  - 새 import 없음(`building-std-two-parts.ts`도 건드리지 않았다).
- 겸용주택 주 자산은 파트 카드에서 `inheritedAcquisition`을 지운다(`mixed-use-part-cards.ts:283`). 일반건물 주 자산 파트 카드도 이 키를 쓰지 않는다(grep 0건). 그래서 이 변경은 두 경로의 값을 바꾸지 않는다.

### 13.2 테스트

새 파일 `__tests__/api/transfer.route.pre-deemed-primary-allocated-price.anchor.test.ts`(7건 · 화면 폼 → ⑧ → ④ → route POST · 세율 mock).

| # | 시료 | 수정 뒤 | 수정 전(실측) |
|---|---|---|---|
| A1 | 건물 상속 1980 · K=D=340M · 계약 10억 · 첫 자산 / 두 번째 자산 | 둘 다 243,885,000 | 첫 자산 244,539,150 → **실패** |
| A2 | A1 첫 자산 echo | 양도가액 531,250,000 · ③ 46,875,000 · ① 채택 · 취득가액 50,000,000 | ③ 88,235,294 · ③ 채택 → **실패** |
| A3 | 토지 의제취득일 전 상속(같은 사실) 첫 자산 / 두 번째 자산 | 둘 다 243,885,000 · ③ 46,875,000 | 첫 자산 244,539,150 → **실패** |
| A4 | 구분 기재(actual) · 건물 531,250,000 + 토지 468,750,000 | 둘 다 243,885,000 · ③ 46,875,000 · ① 채택 | 첫 자산 244,539,150 → **실패** |
| A5 | 계약 20억 | 둘 다 576,995,250 · 두 자리 모두 ③ 93,750,000 채택 | 결정세액은 같았다. 첫 자산 echo ③이 176,470,588(계약 총액 기준)이라 → **실패** |
| A6 | 단건 · 양도가 10억 · D 340M | 230,804,223 · ③ 88,235,294 채택 | 같음(회귀 — 통과) |
| A7 | 상가 상속 1983 · §164⑥ 8칸(②자동 509,090,909) · ① 7억 · 계약 10억 | 둘 다 46,243,333 · 양도가액 666,666,667 · ③ 565,656,565 · ① 채택 | 첫 자산 81,716,141(③ 848,484,848 채택) → **실패** |

- 수정 전 실패: 7건 중 6건(A1~A5 · A7). A6만 통과(단건은 해당 없음 — §1.6 코드 판독과 같다). 확인 방법: `bundled-route.ts`를 `git show HEAD:` 본으로 잠깐 되돌려 돌리고 다시 복원했다(`git diff`로 복원 확인).
- A5는 결정세액이 원래 같았다. ③이 두 기준 모두 이겨 하류가 안분 양도가액으로 다시 환산했기 때문이다. 다만 결과의 ③ 금액(echo)이 계약 총액 기준이었다. 이번 수정으로 echo도 실제 계산과 같아졌다.

### 13.3 V-9 해소 — 첫 자산의 다른 §163⑨ 키

- `route-inherited-acquisition.ts` `toEngineSec163_9Inputs`에서 `transferPrice` 인자를 쓰는 곳은 `buildInheritedAcquisition`(의제취득일 전 모드) 하나다(코드 판독).
- `pre1990Land`·`inheritedHouseValuation`·`commercialInheritanceValuation`·`inheritedBuildingSec164Value`는 기준시가·면적·날짜만 싣고 양도가액은 싣지 않는다(스키마 `transfer-tax-schema-sec163-9-shape.ts` · 엔진 타입 `inheritance-house-valuation.types.ts` 판독).
- 엔진은 ③을 `inheritedAcquisition.transferPrice ?? 항목 transferPrice`로 계산한다(`inheritance-acquisition-helpers.ts:497`). 상가 §164⑥ 자동 분자를 쓰는 경우도 같은 값을 쓴다.
- 실측: A7(상가 8칸 = `commercialInheritanceValuation` 첫 자산)이 수정 전에는 첫 자산만 계약 총액으로 ③을 계산했고(848,484,848), 수정 뒤 두 번째 자산과 같아졌다. 따라서 다른 키를 위한 별도 수정은 필요 없다. 이번 PR의 한 줄 덮기가 그 경우까지 고친다.
- 주택 3시점(`inheritedHouseValuation`)·1990 토지(`pre1990Land`) 첫 자산은 실측하지 않았다. 같은 운반 경로라 같은 결과로 판단한다(코드 판독 — 확인 필요로 남긴다).

### 13.4 V-14 해소 — 수정 뒤 수치

- 수정 뒤 첫 자산 값은 두 번째 자산 값과 원 단위까지 같다(A1·A3·A4·A5·A7). §1.3 표의 「주 자산 위치」 열은 이제 「두 번째 자산 위치」 열과 같은 값이 된다(K=D=340M 243,885,000 등). PR-B·PR-C의 첫 자산 anchor는 이 값으로 잰다.

### 13.5 뮤테이션(§8 · 각각 원복 · `git diff`로 원복 확인)

| # | 뮤테이션 | 잡은 테스트 |
|---|---|---|
| M-1 | 덮기 제거(`inheritedAcquisition: engineInput.inheritedAcquisition`) | A1 · A2 · A3 · A4 · A5 · A7 (6건 실패) |
| M-2 | 컴패니언 쪽에 안분 비율을 한 번 더 곱함(`bundled-split-helpers.ts:455` `a.allocatedSalePrice` → `Math.floor(a.allocatedSalePrice * a.displayRatio)` — 이중 축소) | A5(두 번째 자산 ③ 93,750,000 단언) · A7(두 번째 자산 ③ 565,656,565 단언) (2건 실패) |

- M-2는 A1·A3·A4의 결정세액 단언으로는 잡히지 않는다. 그 시료들은 두 번째 자산에서 ①이 이겨, ③이 더 작아져도 결과가 같다. 그래서 A5(③이 이김)와 A7에서 두 번째 자산의 ③ 금액을 원 단위로 단언한다.

### 13.6 회귀

- `__tests__/{calc,components,api,lib,stores,tax-engine}` 전체 5,864파일을 150파일씩 40묶음으로 돌렸다(수정 뒤 소스 · 새 anchor 포함).
  - 파일 5,863 통과 · 1 건너뜀(원래 skip) · 실패 0. 테스트 76,514건 중 실패 0(원래 skip 14).
- 기대값을 바꾼 기존 테스트: **없다**. 주 자산 위치의 의제취득일 전 상속·증여 일괄양도 시료를 단언한 기존 테스트가 없었다(`244_539_150`·`88_235_294` grep — 무관한 주식 테스트 2건뿐).

### 13.7 그 밖의 기록

- 타입 검사 `npx tsc --noEmit -p .` 0건.
- madge(`--circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 수정 전(master 본 `bundled-route.ts`) 1,150건 · 수정 뒤 1,150건. import 변경이 없다.
- E2E: 이 계획서 §7.3의 E2E는 PR-B 범위라 이번에 더하지 않았다. 돌리지 않았다.
- 임시 probe `__tests__/api/zz-probe-pra.test.ts`(수정 전 §1.6 수치 재현 · 수정 뒤 값 확인)는 지웠다.

### 13.8 남은 한계

- 다건(합산 계산) 경로(`multi/route-property-input.ts:456`)는 범위 밖이다. 그 경로의 `toEngineSec163_9Inputs` 양도가액 인자는 이번에 보지 않았다(확인 필요).
- 주 자산 토지가 배율 초과로 두 항목으로 나뉘는 경우(`splitReversePrimaryLand`)는 두 항목이 같은 안분 양도가액을 ③에 쓴다. 컴패니언 부수토지와 같은 동작이다. 의제취득일 전 상속 토지 × 배율 분리 시료는 재지 않았다.
  - **🔴 결함 — 확인됨(코드 리뷰 2026-12-24 · §13.9 · V-17)**: 「컴패니언과 같은 동작」은 문제가 없다는 뜻이 아니다. 배율 분리(`splitCompanionIntoTwo`)는 `inheritedAcquisition`(① 평가액 · ② 기준시가 · ③ 분자 양도가액)을 나누지 않고 두 카드에 그대로 복사한다. 그래서 ①이나 ②가 채택되면 **두 카드가 각각 자산 전체 취득가액을 공제한다(이중 공제)**. ③이 채택되면 하류가 카드 양도가액으로 다시 환산해 양도차익은 거의 맞지만, 결과 화면의 ③ 금액(echo)은 자산 전체 기준이다. PR-A가 만든 결함이 아니다(PR-A 전에도 같다). 고치는 방법을 사용자가 정해야 해서 이번 PR에서는 고치지 않았다.
- 지분(축 B · 함께 양도 지분) 첫 자산 시료는 재지 않았다. 안분 양도가액이 이미 지분 금액이고 컴패니언과 같은 값을 쓴다(코드 판독).
- 주택 3시점·1990 토지 첫 자산 실측 없음(§13.3).

### 13.9 코드 리뷰 반영(2026-12-24) — 배율 분리 × 의제취득일 전 상속 토지 (V-17)

리뷰 지적 1건. 다시 재어 결함을 확인했다. 코드는 고치지 않았고 이 계획서에 결함으로 적었다(리뷰의 권고안).

**지적 내용**: `app/api/calc/transfer/bundled-companion-split.ts:246` `splitCompanionIntoTwo`는 `{...base}`로 시작해 양도가액·취득가액·필요경비·자본적지출·양도비·감가상각비·면적·공매가액·이월과세 4필드만 나눈다. `inheritedAcquisition`(① `reportedValue` · ② `standardPriceAtDeemedDate`·`standardPriceAtTransfer` · ③ 분자 `transferPrice`)은 나누지 않아 두 카드에 자산 전체 값이 그대로 간다. 엔진 STEP 0.45(`applyResultToInput`)가 카드마다 그 값으로 취득가액을 정한다.

**다시 잰 결과(엔진 직접 · 임시 probe, 지움)**: 토지 · 1980 상속 · 양도가액 5억 · ② 의제취득일 기준시가 3천만 · 양도시 기준시가 3.4억 · `splitCompanionIntoTwo`(초과 비율 0.5)로 나눈 두 카드에 `calculateTransferTax`.

| 시료 | 나누지 않음 | 한도 내 카드 | 한도 초과 카드 | 판정 |
|---|---|---|---|---|
| ① 5천만 채택 | 양도차익 450,000,000 · 취득가액 50,000,000 | 양도가액 250,000,000 · 취득가액 50,000,000 · 양도차익 200,000,000 | 같음 | 취득가액 합 1억 = **2배** · 양도차익 합 4억(5천만 적음) |
| ③ 채택(① 1원) | 양도차익 454,982,353 · ③ 44,117,647 | 양도차익 227,041,177 · ③ echo 44,117,647 | 같음 | 양도차익 합 454,082,354(하류가 카드 양도가액으로 다시 환산 — 개산공제 절사 차이만) · **③ echo는 자산 전체 값** |

- 두 카드 모두 `inheritedAcquisition.transferPrice`가 500,000,000(자산 전체)이었다.
- 리뷰는 route 수준(화면 폼 → ⑧ → ④ → route · 첫 자산 주택 + 컴패니언 토지 1980 상속 ① 5천만 · 계약 10억)에서도 재현했다. ⑧ 이슈 0건 · 200 · 두 카드 취득가액 각 50,000,000 · 결정세액 229,185,000(나누지 않은 경우 243,885,000).
- PR-A는 `bundled-route.ts`(첫 자산 ③ 양도가액 덮기)만 바꿨고 분리 함수는 건드리지 않았다. 이 PR이 만든 결함이 아니다.

**고치지 않은 이유**: 고치는 방법이 두 가지이고 세액이 달라진다. 사용자 결정이 먼저 필요하다.
1. 분리할 때 §163⑨ 입력(또는 STEP 0.45 결과 취득가액)을 카드 비율로 floor 안분하고, 나머지는 한도 내 카드에 귀속한다. 같은 파일이 일반 취득가액·이월과세에 쓰는 방식과 같다.
2. 의제취득일 전 상속·증여 토지는 배율 분리를 ⑧·⑫에서 막는다.

**남은 확인 필요**: 역방향(첫 자산이 부수토지 · `bundled-reverse-appurtenant.ts:210`도 같은 함수)은 리뷰 시료에서 ⑧ `landNature` 이슈로 막혀 실측하지 못했다. `pre1990Land`·`inheritedHouseValuation`·`commercialInheritanceValuation`처럼 다른 §163⑨ 키에 면적·기준시가 총액이 있을 때 분리 동작도 재지 않았다.

**검증**: 문서만 바꿨다. 소스·테스트 변경 없음.

## 14. 구현 (PR-B · 사용자 결정 2026-12-24 「모두 추천안으로」)

- 결정: Q-1 (a) · Q-3 (a) · Q-4 (a). 범위는 의제취득일 전 상속·증여 **상가**와 의제취득일 전 상속 **일반건물**이다. 건물(토지 제외)은 PR-C 범위라 손대지 않았다(`building-std-two-parts.ts:102` 제외 그대로).
- 브랜치: `fix/pre-deemed-key-cb-gb`(PR-A 브랜치 `fix/pre-deemed-primary-allocated-price` 위에 쌓음).

### 14.1 바꾼 것

- `lib/calc/building-std-two-parts.ts:306-319` `derivedSaleStdKind` — 의제취득일 전 제외 두 줄(종전 `:315` 일반건물 상속 · `:316` 상가 상속·증여)을 지웠다. 부담부증여 제외(`:315`)만 남는다. 새 import 없음.
  - 그래서 `withBuildingStdTotals`의 V-2 갈래(`:187-195`)가 이 자산들에서도 부분 칸 패치 때 `standardPriceAtTransfer`(안분 키 = ③ 분모)를 합계로 쓴다. 모드 게이트가 없어 단건·구분 기재의 ③ 분모도 이 합계다(§4.1 · R-1).
- ⑤ ③ 분모(상가) — `components/calc/transfer/inheritance/PreDeemedConversionFields.tsx:49`·`:141-142`: 상가이고 부담부증여가 아니면 종전 `CurrencyInput`(총액) 대신 새 컴포넌트 `components/calc/transfer/inheritance/PreDeemedCbTransferStd.tsx`(60줄)를 그린다.
  - 「양도시 ㎡당 호별고시가」 입력(필드 `cbUnitPriceAtTransfer` — 판매 블록과 같은 필드) + 면적(전용 + 공유) 안내 + 읽기 전용 합계 + 옛 총액 안내.
- ⑤ 판매 블록(상가) — `components/calc/transfer/DerivedSaleStdKey.tsx:30-33`·`:44-45`: ③ 의제취득일 전 환산 칸이 호별고시가를 받으면(`preDeemedConversionFieldShown` — 그 칸의 노출 술어) 판매 블록은 같은 필드를 다시 그리지 않고 읽기 전용 합계와 「③ 의제취득일 전 환산 칸의 …」 안내만 둔다.
  - 이 술어를 쓰려고 `lib/calc/selling-std-price-scope.ts:104` `preDeemedConversionFieldShown`을 export했다(본문 변경 없음).
- ⑤ 일반건물(Q-4 a) — `components/calc/transfer/inheritance/PreDeemedInputs.tsx:63`·`:128`: 일반건물이면 ③ 분자·분모 칸을 숨긴다(`hideFields`). `:208-212`에 「토지·건물 파트마다 ①②③ 중 많은 금액 · ③은 일반건물 카드 칸으로 파트별 계산」 안내를 둔다.
- ⑧ — `lib/calc/transfer-tax-validate-asset.ts:457-460`(호출)·`:558-572`(`preDeemedCommercialStdKeyError`).
  - 위치: `:409` 다건 블록 **밖**, 취득 검증 호출(`validateAssetAcquisition` — 지금 `:475`)보다 **앞**. 그래서 단건·구분 기재·축 B에서도 돌고, clause-a가 입력 칸이 없는 `standardPriceAtTransfer`를 지목하기 전에 부분 칸을 지목한다.
  - 범위: 상가 ∧ `derivedSaleStdKind === "cb"`(부담부증여 제외) ∧ `preDeemedConversionFieldShown`.
  - 규칙: 호별고시가나 저장된 합계가 하나라도 있으면 `derivedSaleStdKeyError`(빠진 칸 · 옛 총액)를 그대로 낸다(Q-3 a — 모든 모드). 모두 비었으면 ③을 비교하지 않겠다는 입력일 수 있다. 그때는 clause-a(`preDeemedConversionInputError`)를 분모를 비운 사본으로 불러, clause-a가 `standardPriceAtTransfer`를 요구할 때만 그 대신 빠진 부분 칸을 지목한다(`collectWithFields`로 지목 필드를 읽는다 — 바깥 수집기에 섞이지 않는다).
  - 안분 모드는 다건 블록(`:435-437`)이 `derivedSaleStdKind`를 따라 먼저 같은 검사를 한다.
- 14지점: ⑤⑧과 기록(`withBuildingStdTotals` — 술어만 넓어짐)만 바뀐다. ①②③④⑥⑦⑨~⑭·엔진은 바꾸지 않았다(§5 표와 같다).
- `lib/calc/building-std-two-parts.ts`에는 새 import가 없다(§2.2 규칙 1). 새 import 간선은 `transfer-tax-validate-asset → transfer-tax-validate-clause-a`(이미 `transfer-tax-validate-acquisition`을 거쳐 닿던 모듈) · `DerivedSaleStdKey → selling-std-price-scope` 둘이다.

### 14.2 테스트

| 파일 | 건수 | 내용 |
|---|---|---|
| 새 `__tests__/api/transfer.route.pre-deemed-key-cb-gb.anchor.test.ts` | 16 | 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route. B1(상가 상속·증여 · 두 번째·첫 자산 · 키 = ③ 분모 = 450,000,000 · 238,110,000) · B2(일반건물 상속 키 500,000,000 · 228,483,600) · B3(③ 분자 빈칸·3천만·9천만 같은 세액 · 안분·구분 기재·단건 ⑧ 0건 — V-4) · B4·B6(옛 총액 300M → `cbUnitPriceAtTransfer` · 안분·단건·구분 기재) · B5(단건 ③ 분모 450M · 237,145,400) · B9(③ 칸 모두 빈칸이면 막지 않음)·B9′(분자만 있으면 호별고시가 지목) · B7(8칸 · 호별고시가 빈칸 → `cbUnitPriceAtTransfer` · 단건·구분 기재 첫·두 번째 자산) · B8(시가 평가 부담부증여 → `standardPriceAtTransfer` 불변) |
| 새 `__tests__/components/pre-deemed-key-cb-gb.anchor.test.tsx` | 9 | `CompanionAssetCard` 전체 렌더. 상가 상속·증여 1980 안분: `standardPriceAtTransfer` 칸 0 · `cbUnitPriceAtTransfer` 1(③ 안) · ① `cbExclusiveArea` 1(V-10) · 판매 블록·③ 합계 450,000,000. 단건·구분 기재도 같음. ③ 입력 패치는 `cbUnitPriceAtTransfer` 하나(덮어쓰기 없음 §1.2). 옛 총액 안내. 부담부증여 대조. 일반건물 상속 1980: 안분·구분 기재·단건 모두 `standardPriceAtTransfer`·`standardPriceAtAcq` 칸 0 |
| `e2e/bundled-apportion-key-gb-cb.spec.ts` V9-1 (추가) | 1 | 의제취득일 전 상속 상가 + 토지 안분 — ③ 호별고시가 3,000,000 입력 → ③·판매 블록 합계 450,000,000 · 판매 블록 입력 0 · 본문 `standardPriceAtTransferForApportion`·`inheritedAcquisition.standardPriceAtTransfer` 모두 450,000,000 |

- 수정 전 실패(소스 `lib`·`components`를 HEAD 본으로 잠깐 되돌려 돌리고 `git apply`로 복원 · `git diff --stat`으로 확인)
  - route anchor: 16건 중 **14건 실패**. 통과 2건은 회귀 대조(B8 부담부증여 · B9 빈칸 허용)다.
  - DOM anchor: 9건 중 **8건 실패**. 통과 1건은 부담부증여 대조다.
  - E2E V9-1: **실패**(`[data-field="cbUnitPriceAtTransfer"]` 0개).
- 계획서 수치와 비교: B1 238,110,000 · B2 228,483,600 · B5 237,145,400이 §1.3·§1.4·§1.5 probe 값과 원 단위로 같다. 첫 자산 B1도 238,110,000이다(PR-A 뒤 첫 자산 = 두 번째 자산 · §13.4).
- E2E: 워크트리 `node_modules`가 실제 폴더(심볼릭 링크 아님)라 `E2E_PORT=3102 npx playwright test e2e/bundled-apportion-key-gb-cb.spec.ts --retries=0 --workers=1`로 돌렸다 — 2건 통과(V2-1 기존 · V9-1 새). 서버는 playwright가 띄우고 내렸다.

### 14.3 뮤테이션(§8 · 각각 원복 · 파일 해시로 원복 확인)

돌린 테스트: 새 route·DOM anchor · `bundled-apportion-key-gb-cb` · `derived-sale-std-key` · `commercial-pre-deemed-numerator`(85건).

| # | 뮤테이션 | 잡은 테스트(실패 수) |
|---|---|---|
| M-3 | 상가 의제취득일 전 제외 되살림 | B1 4 · B4·B6·B5·B7·B9′ · K10′·K11 · D5 · DOM 상가 5 · numerator V-1 (22) |
| M-4 | 일반건물 의제취득일 전 상속 제외 되살림 | B2 · B3 · K10′ · K11 · DOM 일반건물 안분 (5) |
| M-5 | 모든 모드 ⑧ 상가 검사 끔 | B6 · B7 2 · B9′ · 옛 총액 · numerator V-1 (6) — B4(안분)는 다건 블록이 따로 잡아 통과 |
| M-6 | 그 검사를 안분 모드로만 한정 | M-5와 같은 6건(B6 포함) |
| M-7 | Q-4 숨김 끔 | DOM 일반건물 3 |
| M-8 | 판매 블록 「③에서 입력」 조건 되돌림 | D5 · DOM 상가 안분 2 (3) |
| M-11a | 검사를 취득 검증(`:475`) 뒤로 옮김 | B7 2 · B9′ · numerator V-1 (4) |
| M-11b | 검사를 다건 블록 안(축 B·단건 제외)으로 한정 | B7 단건 · B6 · B9′ · 옛 총액 · numerator V-1 (5) |
| M-12 | 검사에서 부담부증여 제외를 지움 | B8 · numerator V-2 · B-2 (3) |

### 14.4 기존 테스트 — 바꾼 것(옛 → 새)

기대값을 바꾼 것은 계획서 §7.4가 예고한 뒤집힘만이다.
- `__tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts`
  - K10 「상가 의제취득일 전 증여」·「상가 의제취득일 전 상속」·「일반건물 의제취득일 전 상속」: 칸을 고쳐도 총액 340,000,000 보존 → 새 묶음 K10′에서 칸 합계 450,000,000 · 450,000,000 · 500,000,000으로 다시 쓴다. K10에는 부담부증여 줄만 남았다.
  - K11 「일반건물 상속 1980 → 2005」·「상가 상속 1980 → 2005」: 패치 전 값 "" → "500000000"·"450000000"(1980에도 이미 파생 · 패치 뒤 값은 그대로). 「제외 → 파생」 전환을 지키려고 「일반건물 부담부증여 → 일반 양도」 줄을 더했다.
  - K11 대조(칸이 덜 찼으면 저장값 보존): 시료를 「상속 1980 → 2005」에서 「부담부증여 → 일반 양도」로 바꿨다(단언 340,000,000 보존은 같다 — 옛 시료는 이제 전환이 아니다).
- `__tests__/components/derived-sale-std-key.anchor.test.tsx` D5 의제취득일 전 상속 상가: 종전 `StandardPriceInput`(`standardPriceAtTransfer` 칸 있음 · 합계 없음) → 칸 0 · 입력 0 · 읽기 전용 합계 450,000,000 · 「③ 의제취득일 전 환산 칸」 안내.
- `__tests__/api/transfer.route.commercial-pre-deemed-numerator.routes.anchor.test.ts` V-1: ⑧ `["standardPriceAtTransfer"]`(V1 문구) → `["cbUnitPriceAtTransfer"]`(호별고시가 문구). ⑫ 400 · V1 문구는 그대로다(B7).
- 시료만 고치고 기대값은 그대로 둔 것(총액만 넣은 옛 이력 모양이라 Q-3 a로 ⑧에 막혔다)
  - 같은 numerator 파일 `CB`·`CB8`: 전용 50 + 공유 20(70㎡) → 50 + 30(80㎡) · 양도시 호별고시가 7,500,000 추가(× 80 = 600,000,000 — 총액 그대로) · 최초 고시 ㎡당 10,000,000 → 8,750,000(× 80 = 700,000,000 — §164⑥ 509,090,909 그대로). 600,000,000 ÷ 70은 정수가 아니어서 면적을 바꿨다. N-3은 양도시 4억 → 호별고시가 5,000,000. N-1~N-6·W-1·C-1·K-1·B-1~B-4·V-2~V-4·E-1 기대값은 하나도 바꾸지 않았고 모두 통과한다.
  - `__tests__/api/transfer.route.pre-deemed-primary-allocated-price.anchor.test.ts` A7 상가 시료: 같은 방법(80㎡ · 7,500,000 · 8,750,000). 기대값 46,243,333 등 그대로.
  - `__tests__/api/transfer.route.companion-inherit-valuation-share.anchor.test.ts` `FLAT`(`:180` 상가 1983 · `:202` 상가 1983 70%): cb 칸(100 + 100㎡ × 3,000,000 × 지분 배율 = 총액)을 의제취득일 후에만 넣던 조건을 지웠다. 기대값 그대로.
  - `:185` 일반건물 1983은 gb 칸 합이 총액과 같아 바꿀 필요가 없었다(실측 통과).

### 14.5 회귀 · 그 밖의 기록

- `__tests__/{calc,components,api,lib,stores,tax-engine}` 전체 5,866파일을 150파일씩 40묶음으로 돌렸다(수정 뒤 소스 · 새 anchor·기존 수정 포함). 파일 5,865 통과 · 1 건너뜀(원래 skip) · 실패 0. 테스트 76,540건 중 실패 0(skip 14 · todo 307).
- 회귀로 새로 찾은 실패: 없다. 위 §14.4의 기존 테스트는 회귀 전에 관련 파일 9개를 먼저 돌려 찾았다(20건 실패 → 고침).
- 타입 검사 `npx tsc --noEmit -p .` 0건. 바꾼 파일 eslint 0건 · 글꼴 크기·다크 짝 검사 통과.
- madge(`npx madge --circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 수정 전(이 브랜치 시작점 `ff32375db` — import는 master와 같다 · §13.7 master 1,150) **1,150건** · 수정 뒤 **1,150건**. 순환 목록도 한 줄도 다르지 않다(정렬 diff 0).
- 임시 probe: 만들지 않았다. 뮤테이션 스크립트·회귀 스크립트는 저장소 밖 임시 폴더에 두었다.

### 14.6 확인 필요 레지스터 갱신

- V-10 **해소**: 의제취득일 전 상속·증여 상가 카드에 ① 전용·공유면적 칸이 보인다(DOM `cbExclusiveArea` 1 — 상속·증여 1980 각 1시료).
- V-4 **일부 해소**: 일반건물 ③ 칸을 숨겨도 ⑧이 그 칸을 요구하지 않는다(B3 · 분자 빈칸 · 안분·구분 기재·단건). 소유자 분리·부분 상속·증여 파트 조합은 재지 않았다.
- V-11 **일부 해소**: 단건·구분 기재(첫·두 번째 자산)는 B7로 실측했다. 축 B(지분 분할 묶음)는 재지 않았다 — 검사 위치는 다건 블록 밖이라 축 B에서도 돈다(코드 판독).
- V-15: 이번 PR에서 깨진 기존 시료는 §14.4가 전부다(관련 파일 9개 + 전체 회귀로 확인).

### 14.7 남은 한계

- 단건·구분 기재 모드의 의제취득일 전 상가 ③ 분모가 부분 칸 합계로 바뀐다(R-1 · 설계대로). 총액만 저장된 옛 이력은 모든 모드에서 ⑧에 막힌다(Q-3 a) — 호별고시가를 넣어야 계산된다.
- 일반건물 의제취득일 전 상속의 ③ 분자·분모 칸은 숨겼을 뿐 저장값은 지우지 않는다. 그 값은 계산에 쓰이지 않는다(§1.4 실측 · B3).
- ③ 칸이 비어 있을 때 ⑧이 부분 칸을 요구하는지는 clause-a 판정을 그대로 빌려 쓴다. clause-a의 요구 조건이 바뀌면 이 검사도 함께 바뀐다(의도 — 같은 사실의 단일 판정).
- 판매 블록이 「③에서 입력」으로 바뀌는 조건(`preDeemedConversionFieldShown`)과 ③ 칸이 실제로 그려지는 마운트 조건이 같다는 것은 코드 판독 + DOM 2시료(상속·증여 1980)로만 확인했다. 어긋나도 판매 블록이 입력 칸을 직접 그려 막다른 길은 생기지 않는다(같은 필드가 두 번 보일 수는 있다).
- 다건(합산 계산) 경로 · 지분(축 B · 함께 양도 지분) 의제취득일 전 상가 · 부담부증여 의제취득일 전은 범위 밖이다(R-4~R-6 그대로).
- PR-C(건물(토지 제외) — 분모·키 두 칸 + 분자 두 칸)는 시작하지 않았다. V-1·V-2(해석례·집행기준) 확인이 착수 조건이다.

### 14.8 코드 리뷰 반영(2026-12-24) — 축 B 둘째 이후 지분 카드의 의제취득일 전 상가 ③ 분모

**결함(확인함).** 같은 상가를 지분으로 나눈 묶음(축 B)에서 둘째 이후 지분이 의제취득일 전 상속·증여 상가이면 계산을 끝낼 수 없었다. PR-B 전에는 됐다(회귀).
- 지분 카드 ③은 병합 자산(첫 카드의 자산 종류 + 상가 물건 단위 칸 `CB_SHARE_OBJECT_FIELDS`)을 받는다. 그래서 `derivedSaleStdKind`가 "cb"가 되어 PR-B의 「양도시 ㎡당 호별고시가」 칸(`cbUnitPriceAtTransfer`)을 그렸다.
- 그 칸은 물건 단위 칸이다. 지분 카드에서 넣은 값은 이 카드 저장값에만 들어가고, ④·⑧ 병합(`mergePrimaryBasic`)이 자산 1 값으로 덮는다. 저장된 자산 종류가 «주택»이라 `withBuildingStdTotals`도 합계를 쓰지 않는다.
- ⑧(`preDeemedCommercialStdKeyError`)은 병합 자산으로 이 칸을 지목했다. 자산 1(매매 · 실지거래가액)에는 축 B에서 이 칸이 화면에 없다(DOM 실측: 첫 카드 `[data-field="cbUnitPriceAtTransfer"]` 0개 · 판매 블록은 「지분 모드 — 양도시 기준시가(안분) 입력은 불필요」로 먼저 끝난다). 어디서도 풀 수 없었다.
- 실측(임시 probe · 지움): 자산 1 상가 매매 60% · 자산 2 같은 상가 40% 상속 1980(평가액 5천만 · ③ 분자 3천만) · 양도 10억 · 2023-02-16.
  - 이 브랜치(수정 전): 지분 카드 칸이 비면 ⑧ `cbUnitPriceAtTransfer:자산 2` · 지분 카드에 280,000,000을 넣어도 같은 지목.
  - PR-B 전 소스(`ff32375db`의 `lib`·`components`로 잠깐 되돌려 측정 후 복원): 빈칸이면 ⑧ `standardPriceAtTransfer:자산 2`(지분 카드에 있는 칸) · 280,000,000이면 ⑧ 0 · 200 · 양도차익 [540,000,000, 356,782,858] · 300,000,000이면 [540,000,000, 359,640,000]. 증여 1980 지분도 같은 값이다.
- 리뷰가 낸 고침 두 가지(지분 카드 ③ 분모 = 물건 합계로 병합 · 지분 카드 칸 읽기 전용)는 쓰지 않았다. 자산 1이 매매 · 실지거래가액이면 축 B에서 호별고시가를 넣을 칸이 자산 1에도 없어, 합계가 늘 빈칸이 되고 같은 막다른 길이 남는다(위 DOM 실측). 지분 카드에서 자산 1 값을 고치게 하는 것은 물건 단위 칸을 지분 카드에서 편집하지 않는다는 기존 설계(`CompanionAssetCard` `acquisitionAsset` 주석 · `commercial-share-object-fields.ts`)와 어긋난다.

**고침 — 축 B 둘째 이후 지분 카드는 PR-B 전처럼 자기 ③ 분모 칸(총액)을 받는다.** 이 계획의 범위(§9 R-5 · §14.7 「지분 의제취득일 전 상가는 범위 밖」)와 같다.
- ⑤ `components/calc/transfer/inheritance/PreDeemedConversionFields.tsx:38-39`(prop `shareCard`)·`:52` — `cbTransferStd = isCommercial && !shareCard && derivedSaleStdKind(asset) === "cb"`. 지분 카드면 종전 `standardPriceAtTransfer` 총액 칸을 그린다.
  - `shareCard`는 `AssetSectionAcquisition`이 이미 넘기는 `shareAcquisitionOnly`(= 축 B ∧ 첫 카드 아님)를 그대로 내려보낸다: `CompanionAcquisitionCauseSection.tsx:366`(상속)·`:422`(증여) → `CompanionAcqInheritanceBlock.tsx:50-54`·`:218` → `InheritedAcquisitionDeemedSection.tsx:47-51`·`:95` → `PreDeemedInputs.tsx:46-50`·`:132` → `PreDeemedConversionFields`. 증여는 `GiftPreDeemedConversionSection.tsx:25-29`·`:62`.
- ⑧ `lib/calc/transfer-tax-validate-asset.ts:457-462` — `index > 0 && axisBBundle`(축 B 둘째 이후)이면 `preDeemedCommercialStdKeyError`를 건너뛰고 clause-a(`preDeemedConversionInputError`)에 맡긴다. clause-a는 지분 카드에 있는 `standardPriceAtTransfer`를 지목한다(PR-B 전과 같다). `axisBBundle`은 같은 함수 `:409`의 값(병합 게이트 `isFullFractionalBundle`과 같다).
- ④·⑫~⑭·엔진은 바꾸지 않았다. 지분 카드의 `standardPriceAtTransfer`는 병합에서 덮이지 않아(부담부증여만 덮는다) PR-B 전처럼 그대로 ③ 분모로 간다. 축 B 첫 카드는 PR-B 그대로다.
- 새 import 없음. madge 순환: master 기준선 1,150건(§13.7) · 수정 전(이 브랜치 `fd038a64d`) 1,150건 · 수정 뒤 1,150건(정렬 diff 0 — 처리 시간 줄만 다름).

**테스트**
| 파일 | 건수 | 내용 |
|---|---|---|
| 새 `__tests__/api/transfer.route.pre-deemed-cb-axis-b-share.anchor.test.ts` | 8 | 화면 패치(`withBuildingStdTotals`) → ⑧ → ④ → route. S1 상속·증여 지분 카드 280,000,000 → ⑧ 0 · 200 · 본문 `inheritedAcquisition.standardPriceAtTransfer` 280,000,000 · [540,000,000, 356,782,858](PR-B 전 오라클과 같다). S2 자산 1 호별고시가 4,000,000이 있어도 지분 카드 300,000,000 그대로 → [540,000,000, 359,640,000] · 지분 카드에서 호별고시가를 넣어도(리뷰 재현) ⑧은 `standardPriceAtTransfer:자산 2`. S3 빈칸 → `standardPriceAtTransfer:자산 2`(상속·증여). S4 대조: 축 B 첫 카드가 의제취득일 전 상속 상가면 PR-B 그대로(호별고시가 → 280,000,000 · ⑧ 0 · 200 · 옛 총액만이면 `cbUnitPriceAtTransfer:자산 1`) |
| 새 `__tests__/components/pre-deemed-cb-axis-b-share.anchor.test.tsx` | 4 | `CompanionAssetCard` 전체 렌더(축 B). 지분 카드 상속·증여 1980: 총액 칸 1 · 호별고시가 칸 0 · PR-B 칸 0. 입력 → `{ standardPriceAtTransfer }` 패치(호별고시가 패치 없음). 대조: 첫 카드 의제취득일 전 상속 상가 → 호별고시가 1 · 총액 칸 0 |

- 수정 전 실패(anchor를 먼저 쓰고 수정 전 소스에서 돌림): route 8건 중 **6건 실패**(통과 2건은 S4 대조) · DOM 4건 중 **3건 실패**(통과 1건은 첫 카드 대조).
- 뮤테이션(각각 원복 · 파일 해시로 원복 확인 · 돌린 테스트: 새 anchor 2개 + PR-B anchor 2개 = 37건)

| # | 뮤테이션 | 잡은 테스트(실패 수) |
|---|---|---|
| X-1 | ⑧ 지분 카드 제외를 지움 | S1 2 · S2 2 · S3 2 (6) |
| X-2 | ⑧ 제외를 축 B 전체(첫 카드 포함)로 넓힘 | S4 옛 총액 (1) |
| X-3 | ⑧ 제외를 둘째 이후 전체(함께 양도·구분 기재 포함)로 넓힘 | PR-B B6 · B7 (2) |
| X-4 | ⑤ `shareCard` 게이트를 지움 | DOM 상속 · 증여 · 입력 (3) |
| X-5 | 상속 경로 전달 끊음(`CompanionAcquisitionCauseSection`) | DOM 상속 · 입력 (2) |
| X-6 | 증여 경로 전달 끊음 | DOM 증여 (1) |
| X-7 | `PreDeemedInputs` 전달 끊음 | DOM 상속 · 입력 (2) |

- 기존 테스트 기대값 변경: 없음.
- 타입 검사 `npx tsc --noEmit -p .` 0건.
- 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,868파일을 150파일씩 40묶음(새 anchor 포함). 파일 5,866 통과 · 1 건너뜀(원래 skip) · 1 실패 — 테스트 76,552건 중 76,230 통과 · 1 실패 · skip 14 · todo 307. 실패 1건(`__tests__/api/transfer.route.fractional-bundle-ratio-sum-guard.anchor.test.ts` 「⑧ 통과 ⇒ ⑫ 통과」)은 5초 시간 초과였다(기계 부하 평균 60 이상). 그 파일만 다시 돌리면 30건 모두 통과해 회귀가 아니다.
- E2E: 이번 고침용 E2E는 계획서에 없어 더하지 않았고 돌리지 않았다.
- 임시 probe(축 B 상가 route · 첫 카드·지분 카드 DOM 칸 수 · 축 B 일반건물 지분)는 모두 지웠다.
- 같이 잰 것: 축 B 둘째 이후 지분이 의제취득일 전 상속 **일반건물**인 경우(일반건물 병합 `mergeGbPropertyLevel`)는 PR-B 전·후 ⑧ 0 · 200 · 양도차익이 같았다(임시 probe 1시료) — 결함 없음.

**남은 한계**
- 축 B 지분 카드의 ③ 분모는 PR-B 전처럼 총액을 직접 넣는다. 자산 1에 호별고시가가 있어 물건 합계(호별고시가 × (전용 + 공유))와 다르게 넣어도 막지 않는다(S2 — PR-B 전과 같다). 「같은 사실은 한 칸」을 지분 카드까지 넓히려면 축 B 첫 카드(매매 · 실지)에 물건 단위 호별고시가 칸을 여는 설계가 따로 필요하다(사용자 결정 필요 · 이번 범위 밖).
- 축 B 첫 카드는 PR-B 그대로다. 첫 카드가 의제취득일 전 상가이면 그 카드의 호별고시가가 물건 단위 칸이라 지분 카드 병합값과도 같다.
- 지분 카드에 PR-B 기간에 넣은 호별고시가 저장값은 지우지 않는다(병합이 덮어 계산에 쓰이지 않는다).
