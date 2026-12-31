# 수정 계획 — 묶음 A 「카드만 선언 세대 · 주택 수 · 권리 · 12호」

- 대상: `docs/review/transfer-surcharge-2026-12-25/` 보고서의 WP-1 · WP-7, 항목 23건.
- 기준: master `e2238e328`. 아래 file:line은 이 시점의 코드에서 다시 확인했다.
- 결정: `docs/review/transfer-surcharge-2026-12-25/decisions.md`의 Q-5 · 7 · 20 · 21 · 22 · 23 · 24 · 25 · 26 · 43 · 44 · 45 · 53. 나머지 10건은 결정이 필요 없다.
- 실측: `probes/A/`의 probe 6개. 화면 폼 → ⑧ → ④ → ⑫ → ⑭ route → 엔진을 지나는 값이다. `*.obs.txt`는 **고치기 전 코드**, `*.sim.txt`는 **수정 초안을 덮어쓴 모사**의 값이다. 모사는 저장소 파일을 바꾸지 않았다.
- 이미 해결된 항목은 없다. 리뷰 기준 커밋(`255876089`) 뒤로 이 묶음의 핵심 파일은 바뀌지 않았고, high·medium 항목은 지금 코드에서 다시 재현했다.
- 금액은 따로 적지 않으면 지방소득세를 포함한 총액이다.
- (교차 검토) 독립 검토를 마쳤다. 검토 시점의 워크트리는 `edbba2ee9`이고 `e2238e328` 뒤 두 커밋은 문서만 바꿨다(소스 동일). 계획서 probe 01을 다시 돌려 `01_card.obs.txt`와 글자까지 같은 출력을 얻었다. 고친 줄에는 「(교차 검토)」를 붙였고, 새로 잰 값은 `probes/A/x1_verify.obs.txt` · `x2_nh.obs.txt` · `x3_phrp.obs.txt`에 있다.
- (교차 검토) 법령 원문 대조(KoreanLaw): 영 §167의3①4·6·8·10·12·12의2·13호와 ②2·3호, §167의4②③④, §167의11③, 규칙 §82①②, 영 §176조의2④, 법률 제18578호 부칙 §7①, 2028.1.1. 시행 법 §95②③④, 영 §156의2⑥⑦. 이 문서의 인용문은 원문과 같다. 바로잡은 곳은 SR-63의 공제 이름과 SR-06 · SR-45의 범위 서술이다.

## 0. 요약

| PR | 내용 | 항목 | 세액 변화 |
|---|---|---|---|
| **A1** | 카드만 적은 임대주택 세대와 판정 메뉴 ⑤ | SR-09 · 10 · 11 · 62 · 63 (5건) | SR-09 · 10 |
| **A2** | 분양권·입주권의 주택 수, 재고주택, 배제 근거 | SR-06 · 40 · 42 · 43 · 45 · 97 · 99 · 100 · 101 · 102 · 103 (11건) | SR-06 · 43(입력 차단) · 45 · 101 · 102 |
| **A3** | 12호(소형 신축 · 준공 후 미분양 · 세컨드홈) | SR-41 · 44 · 46 · 98 · 104 · 105 · 137 (7건) | SR-44 · 46 · 105 · 137 |

- 순서는 A1 → A2 → A3이다.
  - A2는 A1이 나눈 `legal-codes/transfer-house.ts`에 상수를 더한다.
  - A3은 A2와 `multi-house-surcharge-count.ts` · `transfer-tax-schema-sub.ts` · `types/multi-house-surcharge.types.ts`가 겹치고, A1과 `transfer-tax-api-houses.ts` · `multi-transfer-property-payload.ts`가 겹친다.
- 묶음 B와 겹치는 파일은 §6에 적었다.

## 1. 항목 표

| SR | 심각도 | 결정 | PR | 한 줄 |
|---|---|---|---|---|
| SR-06 | high | Q-5 | A2 | 공동상속 소수지분 권리도 주택 수에 넣는다 |
| SR-09 | medium | — | A1 | 1세대가 아닌 겸용주택 양도에서 카드 임대주택이 주택 수에서 빠진다 |
| SR-10 | medium | — | A1 | 임대주택을 카드에만 적으면 양도 주택 자신의 배제 사유가 엔진에 닿지 않는다 |
| SR-11 | medium | Q-7 (나) | A1 | 판정 메뉴 ⑤가 1985.1.1. 전 취득 주택의 취득가액을 의제하지 않는다 |
| SR-40 | medium | Q-20 (가) | A2 | 주택 1 + 권리 2 이상 세대에 §167의4③4호 확인 필요 고지가 없다 |
| SR-41 | medium | Q-21 (다) | A3 | 명부 행의 12호 가·나목에 시행규칙 §82 요건 안내가 없다 |
| SR-42 | medium | Q-22 (나) | A2 | 2022.1.1. 전 취득한 소규모 정비사업 지위를 조합원입주권으로 안내한다 |
| SR-43 | medium | Q-23 (나) | A2 | 가액기준 지역 권리의 가액이 비어도 묻지 않는다 |
| SR-44 | medium | Q-24 (가) | A3 | 세컨드홈 비교가 권리로 취득한 주택의 권리 취득일을 보지 않는다 |
| SR-45 | medium | Q-25 (가) | A2 | 재고주택을 비과세에서는 빼는데 중과의 §155 의제에서는 빼지 않는다 |
| SR-46 | medium | Q-26 (나) | A3 | 지역 유형을 모르는 세컨드홈 후보를 라목(4억)으로 읽어 특례를 준다 |
| SR-137 | medium | Q-53 (가) | A3 | 비교할 주소가 없어도 세컨드홈 특례를 준다 |
| SR-62 | low | — | A1 | 단기 보유 문구가 ⑤가 막힌 구성에서도 ⑤를 가리킨다 |
| SR-63 | low | — | A1 | 2028.1.1. 이후 양도에도 장기보유특별공제 배제 근거를 §95②로 적는다 |
| SR-97 | low | Q-43 (가) | A2 | 12호 주택이 따로 있는 세대에 10호를 단정한다 |
| SR-98 | low | Q-44 (가) | A3 | 같은 날 취득한 주택을 「취득 전 보유」로 단정한다 |
| SR-99 | low | — | A2 | 양도 주택 사원용 칸에 특수관계인 제외가 없다 |
| SR-100 | low | — | A2 | 양도 주택 자신의 배제 사유 6종에 근거 조문이 없다 |
| SR-101 | low(안전망) | — | A2 | 기준시가 0원을 10호는 「3억 이하」로, 1호는 「모름」으로 읽는다 |
| SR-102 | low(안전망) | — | A2 | 권리 가액 0원을 「3억 이하」로 읽는다 |
| SR-103 | low(안전망) | — | A2 | 2주택 3호의 3억 · 1년 경계 anchor가 없다 |
| SR-104 | low(안전망) | — | A3 | 12호 경계 7곳의 anchor가 없다 |
| SR-105 | low | Q-45 (가) | A3 | 자동 판정과 다른 지역 유형 라디오가 이긴다 |

## 2. PR A1 — 카드만 적은 임대주택 세대와 판정 메뉴 ⑤

### 2.1 커밋 순서

1. **분리만.** `lib/calc/transfer-tax-api.ts`(787줄)에서 세대 사실 조각을 새 파일로 옮긴다. 동작은 그대로다.
2. **분리만.** `lib/tax-engine/legal-codes/transfer-house.ts`(753줄)의 `LTHD_EXCLUSION_LABEL` 블록을 새 파일로 옮기고 재수출한다.
3. **SR-10** — 카드 임대 호 수 leaf와 게이트.
4. **SR-09** — 1세대가 아닌 겸용 경로.
5. **SR-11 · SR-62** — 판정 메뉴 ⑤의 범위와 안내.
6. **SR-63** — 양도일로 고르는 배제 라벨.

### 2.2 고칠 곳

**커밋 1 — `transfer-tax-api.ts` 분리**

- 새 파일 `lib/calc/transfer-tax-api-household.ts`에 두 조각을 옮긴다.
  - `:152-175` 부근의 세대 기준 자산 · 명부 · 권리 payload 조립
  - `:523-544`부터 이어지는 body의 세대 사실 조각(주택 수 · 권리 수 · 조정지역 · 일시적 2주택 · 합가 · 상속 권리 · 한시 유예)
- 스프레드 순서를 지킨다. 옮기기 전후의 요청 본문이 같은지(키 · 값) 기존 body anchor로 확인한다.

**SR-10 — 카드 임대 호 수**

원인은 `transfer-tax-api-houses.ts:177`의 게이트다. 명부와 권리가 모두 비면 양도 주택 행을 만들지 않는다. 엔진은 카드 임대주택으로 2주택을 만들면서도 양도 주택 자신의 사실(상속 5년 · 저당권 · 어린이집 · 사원용 · 공고 전 계약 · 9호 · 위기 취득)을 받지 못한다.

- 새 leaf `lib/calc/card-rental-house-count.ts`의 `cardRentalSurchargeHouseCount(form)`. 다음을 모두 만족하면 카드 임대 호 수, 아니면 0을 돌려준다.
  - 카드를 선언했고 자산 0번에 카드를 쓸 수 있다(`canDeclareRentalHousingException`).
  - 엔진과 같은 이중 계상 규칙을 통과한다. 명부가 있으면 장기임대 표시 행이 없어야 하고, 명부가 없으면 「세대 보유 주택 수」가 1이어야 한다.
- 이 함수를 쓰는 곳은 다음과 같다.

| 층 | 위치 | 바꿀 내용 |
|---|---|---|
| ④ | `lib/calc/transfer-tax-api-houses.ts:156` · `:177` · `:319` | 옵션 `cardRentalHouses`를 받고, 게이트와 11호 `houseRows`에 더한다 |
| ④ | `transfer-tax-api.ts:168` · `multi-transfer-property-payload.ts:173` · `multi-house-surcharge-api.ts:38-43` | 세 호출부가 같은 leaf 값을 넘긴다 |
| ⑤④⑧ | `lib/calc/house-count-inputs-scope.ts:35-40` | `housingPlusRightsOfForm`에 더한다 |
| ⑤⑧ | `lib/calc/selling-house-12ho-9ho.ts:129` | `sellingFactsQuestionScope`의 합에 더한다 |
| ⑤④⑧ | `lib/calc/grace-period-scope.ts:57-58` | 합과 「보유 항목 있음」 조건에 더한다 |
| ⑤⑧ | `lib/calc/pre-designation-contract-scope.ts:43-54` | `houseRows`에 더한다 |

- `housingPlusRightsAtTransfer` · `smallHouseZoneBasis`는 고치지 않는다. 다른 축(1주택 판정 · 9호 정비구역 기준)이 함께 쓴다.
- (교차 검토) `housingPlusRightsOfForm`을 읽는 곳은 위 표보다 많다. 값을 올리면 아래가 함께 바뀐다. 구현할 때 호출처마다 「카드 호를 세는 것이 맞는가」를 정하고, 맞지 않는 곳은 카드 호를 더하지 않은 값을 읽게 한다.
  - `lib/calc/house-count-inputs-scope.ts:121` · `:138` · `:155`와 `lib/calc/tax-incentive-rental-scope.ts:38` — 양도 주택 자체 배제 섹션 네 개(사원용 · 어린이집, 3호 · 7호, 2호 장기임대, 감면대상장기임대)가 열린다. SR-10의 목적과 같다.
  - `lib/calc/selling-co-inherited.ts:55` — 양도 주택 공동상속 질문이 열린다. 이 술어는 ⑤ 노출과 ⑧ 필수 범위를 함께 정한다(`:50-51` 주석). 상속으로 취득한 양도 주택 + 카드만 세대의 옛 이력을 불러오면 ⑧이 새로 답을 요구한다 — CARD-2의 시료가 이 갈래다.
  - `lib/calc/long-residence-scope.ts:66` — 2027.1.1. 이후 양도의 장기거주 기본공제(법 §103① 단서) 질문은 값이 1을 넘으면 닫히고 ④도 답을 보내지 않는다. 카드만 세대에서 이 질문이 닫히면 엔진은 연 250만원으로 계산한다. **세액이 바뀔 수 있는 갈래인데 재지 않았다(확인 필요).** 이 파일의 머리 주석은 「1주택으로 보는 특례도 묻지 않는다」이므로 닫히는 쪽이 그 규칙과 같지만, anchor로 전후 값을 먼저 잰다.
  - `lib/calc/amendment-2027-form-notices.ts:132-133` — 개정 고지의 「2주택 이상」 갈래가 카드만 세대에도 선다. 고지 문구만 바뀐다.
- (교차 검토) 새 leaf의 호 수는 엔진이 실제로 더하는 카드 행(`transfer-tax-surcharge-house-set.ts`의 R1~R5)과 같지 않다. 엔진은 ⑳ A 성립 · 명부 없음과 시나리오 B 성립에서는 카드 행을 다른 길로 다룬다. leaf는 「질문을 열고 양도 행을 싣는 범위」로만 쓰고, 주택 수 표시나 세액 판단에는 쓰지 않는다. 양도 행이 실리면 엔진이 「명부 있음」으로 읽는 조건(`qualifiesRentalResidenceDeeming`의 `houses.length === 0`, R2의 `roster &&`)이 달라지므로 ⑳ 성립 갈래는 값 불변 anchor로 고정한다(CARD-9 · 10 · 14 · 15).
- 보유세 완화 질문(`surcharge-relief-scope.ts`)은 `housingPlusRightsOfForm`을 읽으므로 함께 열린다. 모사에서 카드만 세대의 질문이 열리는 것을 확인했다(현재 `[]` → `[0]`, 명부 세대와 같음).
- 사실과 달라지는 주석을 고친다: `transfer-tax-surcharge-house-set.ts`의 `noRosterSellingHouse` 주석, `HousesListSection.tsx:206-210`, `transfer-tax-api-houses.ts`의 `includeSellingWithoutRoster` 설명, `grace-period-scope.ts`의 표.

**SR-09 — `lib/tax-engine/transfer-tax-mixed-use-rental-residence.ts:78`**

지금은 1세대가 아니거나 미등기면 곧바로 `undefined`를 돌려준다. 일반주택 경로는 같은 세대에서 카드 임대 호를 주택 수에 넣는다.

```ts
if (source.isUnregistered) return undefined;
if (!source.isOneHousehold) {
  const set = assembleSurchargeHouseSet(source, parsedRates, resolveMixedHouseCountExclusionDate(asset));
  return set?.cardRentalHouseIds
    ? { ...NONE, surchargeHouses: set.rawHouses, surchargeCardRentalHouseIds: set.cardRentalHouseIds, notices: [] }
    : undefined;
}
```

**SR-11 — 판정 메뉴 ⑤를 막는다(Q-7 나)**

- 화면: `lib/calc/surcharge-simulation-input.ts:70` `surchargeSimulationUnsupportedReason`에 「취득일이 1985.1.1. 전」을 더한다. 문구 상수도 이 파일에 둔다.
- 서버: `app/api/calc/multi-house-surcharge-judgment/surcharge-simulation.ts:59`의 `reason`에 `pre_deemed_purchase`를 더하고 `runSurchargeSimulation`에 같은 조건을 넣는다.
- 두 곳의 사유 순서를 같게 둔다: 주택 아님 → 상속·증여 → 비거주자 → 멸실 → 용도변경 → 의제취득일 전.
- `app/calc/multi-house-surcharge/steps/StepSimulation.tsx:36-40`의 사유 문구 표에 한 줄을 더한다. 유니온이 늘면 이 표는 타입 오류로 드러난다.
- 1985-01-01 당일 취득은 그대로 계산한다. 판정 메뉴 폼은 취득일 칸에 실제 날짜를 두므로 날짜 비교만으로 충분하다.
- 판정 ④(중과 여부)는 그대로다. 막는 것은 ⑤ 세액 비교뿐이다.

**SR-62 — `lib/tax-engine/multi-house-surcharge-rate-facts.ts`**

- `SurchargeRateFacts`(`:33`)에 ⑤ 지원 여부를 더하고 `buildSurchargeRateFacts`(`:95`)가 채운다. 조건은 `runSurchargeSimulation`의 막힘 목록과 같은 함수로 판정한다.
- `shortTermRateNote`(`:126`)는 ⑤가 막힌 구성이면 「— 금액은 ⑤ 세부담 시뮬레이션에서 확인하세요」를 붙이지 않는다. 카드와 설명문이 이 함수 하나를 쓴다.

**SR-63 — 양도일로 고르는 라벨**

- 새 파일 `lib/tax-engine/legal-codes/transfer-lthd-exclusion.ts`에 `LTHD_EXCLUSION_LABEL`을 옮기고 `lthdExclusionLabel(reason, transferDate?)`을 더한다. 2028.1.1. 이후 양도이면 중과는 법 §95④2호, 미등기는 §95④1호로 적는다. 양도일을 모르면 지금 문구다.
  - (교차 검토) 공제 이름은 사유마다 다르게 쓴다. 2028.1.1. 시행 법 §95④의 본문은 「제2항 및 제3항을 적용하지 아니한다」이고, ②는 주택(주택에서 바뀐 조합원입주권 포함)의 장기거주 소득공제, ③은 그 밖의 토지 · 건물의 장기보유 소득공제다. 중과(`multi_house_surcharge`)는 주택에만 서므로 「장기거주 소득공제 배제」가 맞다. 미등기(`unregistered`)는 토지에도 쓰인다(`MixedUseNblSection.tsx:148`의 토지 줄. `transfer-tax-lthd-nbl-part.ts:99`도 비사업용 토지 파트의 배제 사유를 그대로 찍는다). 미등기 라벨은 「장기거주·장기보유 소득공제 배제 (§95④1호)」로 쓰거나 자산 종류를 인자로 받아 고른다. 전부 「장기거주 소득공제」로 통일하면 토지 줄이 사실과 달라진다.
  - (교차 검토) `presale_right` · `successor_right_to_move_in` · `non_business_land_pre_2016` 라벨은 이 PR에서 바꾸지 않는다. 2028년 뒤의 근거 조문은 따로 확인한다(§7).
- (교차 검토) `legal-codes/transfer-amendment-2027.ts`에는 이미 `LTHD_EXCLUSION: "소득세법 §95 ④"`가 있고 `additions-transfer-amendment-2027.ts:31`에 등록돼 있다(주석은 3호 비사업용 토지). 같은 항을 가리키는 상수를 또 만들지 않는다. 호까지 적은 상수(1호 · 2호)만 더하고 같은 파일에 등록한다.
- 새 조문 상수는 `legal-codes/transfer-amendment-2027.ts`에 두고 `additions-transfer-amendment-2027.ts`에 `basis: "announced"`로 등록한다. 키워드는 원문의 「제104조제7항 각 호에 따른 자산」 · 「제2항 및 제3항을 적용하지 아니한다」다.
- 인용 문자열에 「(법률 제N호 …)」 괄호를 넣지 않는다. 검증기가 조문으로 잘못 읽는다.
- 바꿀 곳:

| 위치 | 양도일 |
|---|---|
| `components/calc/results/surcharge/SurchargeRateImpactCard.tsx:58-63` | 이미 받는다 |
| `components/calc/results/surcharge/SurchargeHoldingStartLine.tsx:98` | prop을 더한다. 호출부는 `TransferTaxResultView.tsx:542` · `ValuationDetailCards.tsx:133` |
| `lib/tax-engine/transfer-tax-lthd-steps.ts:241` | 이미 받는다(`:79`) |
| `components/calc/results/transfer/DetailedStatementLthdFormulas.ts:73` | 이미 받는다(`:32`) |

- 나머지 소비처는 이 PR에서 지금 문구를 유지하고 §7에 남긴다.
  - (교차 검토) 위 목록에서 빠져 있던 소비처: `lib/tax-engine/transfer-tax-lthd-nbl-part.ts:99`, `lib/tax-engine/multi-parcel-lthd.ts:67`. 앞의 것은 비사업용 파트의 사유(`nb.exclusionReason`)를, 뒤의 것은 `non_business_land_pre_2016`을 엔진 결과 문자열에 찍는다. 양도일을 받는지 확인하고, 받으면 이 PR에서 함께 바꾸고 받지 않으면 아래 목록에 더한다. 한 결과 화면 안에서 같은 사유의 문구가 줄마다 갈리지 않게 한다.
  - 양도일을 받지 않는 곳: `RedevelopmentDetailCard.tsx:174`, `DetailedStatementRedevOverrides.ts:487`, `filing-form-codes.ts:160`(자산별 결과에 양도일이 없다).
  - 겸용 카드: `MixedUseCalculationSections.tsx:538` · `:541` · `:738`, `MixedUseNblSection.tsx:148`. 뒤 파일은 양도일을 받지만 한 카드 안에서 줄마다 문구가 갈리지 않게 함께 남긴다. 앞 파일은 780줄이라 열면 분리부터 해야 한다.

### 2.3 14지점

A1에는 새 폼 필드와 새 API 필드가 없다. 이미 있는 `houses[]` 양도 행을 더 많은 구성에서 보낸다.

| 지점 | SR-10 | SR-11 |
|---|---|---|
| ①②③ 폼 | 변경 없음 | 변경 없음 |
| ④ 변환 | `buildHousesPayload` 게이트 · 호출부 3곳 | 변경 없음 |
| ⑤ 화면 | 9호 · 유예 · 11호 · 공동상속 · 완화 질문이 열린다 | ⑤ 입력 카드 대신 사유 안내 |
| ⑥ 사이드바 | 영향 없음 | 영향 없음 |
| ⑦ 결과 | 이미 있는 배제 사유 카드 | 사유 문구 표 한 줄 |
| ⑧ 검증 | ⑤와 같은 술어가 함께 넓어진다 | 변경 없음 |
| ⑨⑩⑫ Zod | 변경 없음(`houseSchema`) | 변경 없음 |
| ⑪⑭ route | 변경 없음 | `reason` 유니온 |
| ⑬ body | 단건 · 다건 · 판정 메뉴 | 변경 없음 |

### 2.4 새 anchor

SR-10의 공통 시료는 강남 주택(2015-01-01 취득, 5억 → 15억, 거주 0)과 서초 임대주택 카드 1호, 2026-07-01 양도다. 요건을 채우지 못한 카드라 2주택이다.

| 이름 | 입력 | 현재 | 기대 |
|---|---|---|---|
| CARD-1 | 그대로 | 640,761,000 | 640,761,000 (명부에 적은 세대와 같음) |
| CARD-2 | 양도 주택이 상속 5년 안 | 640,761,000 | **393,591,000** |
| CARD-3 | 어린이집 5년 이상 | 640,761,000 | **319,671,000** |
| CARD-4 | 사원용 10년 이상 | 640,761,000 | **319,671,000** |
| CARD-5 | 저당권 실행 취득 2024-01-05 | 640,761,000 | **421,311,000** |
| CARD-6 | 12의2호 다목 유예 | 640,761,000 | **319,671,000** |
| CARD-7 | 기준시가 9천만 · 정비구역 「예」 | 319,671,000 | **640,761,000** |
| CARD-8 | 기준시가 9천만 · 정비구역 미답 | ⑧ 0건 | ⑧ `sellingHouseExclusion.redevelopmentZoneAnswer` 차단 |
| CARD-9 | §155⑳ 성립 | 22,093,500 | 22,093,500 |
| CARD-10 | 12억 이하 · §155⑳ 성립 | 0 | 0 |
| CARD-11 | 카드 2호 | 750,486,000 | 750,486,000 |
| CARD-12 | 증여자와 같은 세대에서 증여받은 위기 취득 주택 | 421,311,000 | **640,761,000** |
| CARD-13 | 완화 질문 노출 | 닫힘 | 열림(명부 세대와 같음) |
| CARD-14 (교차 검토) | 시나리오 B 카드 1호 · 거주 24개월(15억 / 10억) | 319,671,000 / 141,966,000 | 같은 값(양도 행을 실어도 불변 — `x3_phrp.obs.txt`) |
| CARD-15 (교차 검토) | ⑳ A 성립 + 어린이집 5년 이상 | 22,093,500 | 22,093,500(사유는 ⑳ 그대로) |
| CARD-16 (교차 검토) | 2027.1.1. 이후 양도 · 카드만 세대 · 장기거주 기본공제 답 있음 | 확인 필요(재지 않음) | 구현 전에 전후 값을 재고 정한다 |

- CARD-2~8 · 12의 기대값은 같은 임대주택을 명부에 적었을 때의 값이다. 모사에서 모두 같아졌다.
- (교차 검토) CARD-14의 시료는 ⑧에 「등록 이후 거주기간」 한 칸이 비어 있는 채로 route에 직접 보낸 값이다. 화면 경로로는 그 칸을 채워 다시 잰다. 시나리오 B에 어린이집을 더하면 양도 행을 실은 뒤 배제 사유가 `only_general_two_house`에서 `daycare_center_5years`로 바뀌고 세액은 319,671,000으로 같았다.
- 자리: `__tests__/calc/multi-house-surcharge-handoff-parity.anchor.test.ts`에 「카드만 × 양도 주택 자신의 사실」 칸을 더한다.

경로별 짝(20억, 취득 5억, 2026-07-01, 어린이집 배제). 금액은 **산출세액**이다.

| 이름 | 자산 | 현재 | 기대 |
|---|---|---|---|
| CARD-P1 | 주택 | 907,435,000 | **445,935,000** |
| CARD-P2 | 겸용주택 | 705,060,744 | **445,935,000** |
| CARD-P3 | 주택 부담부증여 | 334,510,000 | **155,460,000** |
| CARD-P4 | 겸용 부담부증여 | 248,997,620 | **155,460,001** |
| CARD-P5 | 주택 + 토지 | 907,435,000 | **445,935,000** |
| CARD-P6 | 재개발 완공 아파트 | 907,435,000 | **410,835,000** |

SR-09(1세대 아님, 같은 금액, **산출세액**):

- (교차 검토) 기대값의 기준이 되는 일반주택 경로를 다시 쟀다(`x2_nh.obs.txt`). 1세대 아님 · 카드 1 · 명부 0인 주택은 2주택 907,435,000, 명부 1을 더하면 3주택 이상 1,057,185,000이고, 겸용은 NH-1 · NH-3의 「현재」와 같았다(445,935,000 · 705,060,744). 부담부증여도 NH-4 · NH-6의 「현재」와 같았다.
- (교차 검토) 아래 표는 시나리오 A 카드만이다. 겸용주택의 시나리오 B는 ⑧과 ⑫가 지금도 막는다(관측: `rentalHousingException.scenario` 오류). SR-09 수정은 이 차단을 풀지 않는다.

| 이름 | 구성 | 현재 | 기대 |
|---|---|---|---|
| NH-1 | 겸용 · 카드 1 · 명부 0 | 445,935,000 | **705,060,744** |
| NH-2 | 겸용 · 카드 2 · 명부 0 | 445,935,000 | **803,700,221** |
| NH-3 | 겸용 · 카드 1 · 명부 1 | 705,060,744 | **803,700,221** |
| NH-4 | 겸용 부담부증여 · 카드 1 | 155,460,001 | **248,997,620** |
| NH-5 | 겸용 부담부증여 · 카드 2 | 155,460,001 | **288,303,410** |
| NH-6 | 겸용 부담부증여 · 카드 1 · 명부 1 | 248,997,620 | **288,303,410** |

SR-11 · 62 · 63:

| 이름 | 입력 | 현재 | 기대 |
|---|---|---|---|
| PRE-1 | 1980-03-01 매수 · 5천만 → 15억 · 2026-09-01 | 화면 사유 없음 · ⑤ A 962,428,500 (계산기 950,766,381) | 화면 · 서버 모두 의제취득일 전 사유 |
| PRE-2 | 1984-12-31 매수 | 계산함 | 막음 |
| PRE-3 | 1985-01-01 매수 | 계산함 | 계산함 |
| ST-1 | 증여 9개월 · 비거주자 매수 9개월 | ⑤를 가리키는 꼬리 있음(리뷰 관측) | 꼬리 없음 |
| ST-2 | 거주자 매수 9개월 | 꼬리 있음(리뷰 관측) | 꼬리 있음 |
| LB-1 | 2027-12-31 · 2028-01-01 양도 라벨 | 둘 다 §95② | §95② · §95④2호(미등기 §95④1호) |
| LB-2 (교차 검토) | 2028-01-01 양도 · 미등기 토지 줄 | 지금 문구 | 「장기보유 소득공제」가 들어간 문구(주택 전용 이름만 쓰지 않는다) |

### 2.5 뒤집히는 기존 테스트

기존 테스트 214개를 모사 위에서 돌려 1건이 뒤집혔다.

- `__tests__/api/transfer.route.no-roster-selling-std-price.anchor.test.ts` SP-6 [N-1]: 카드만 세대의 `body.houses`가 없다는 단언 → 양도 주택 행 1건(`id: "selling"`)이 실린다. 세액 1,141,772,500은 그대로다. 머리 주석과 describe 제목도 함께 고친다.

SR-11 · 62 · 63은 모사에 넣지 않았다. 문구를 검색한 결과 「⑤ 세부담 시뮬레이션에서 확인」을 단언하는 테스트는 없다. `LTHD_EXCLUSION_LABEL`을 쓰는 테스트는 2028년 전 양도라 값이 그대로다.

### 2.6 바뀌는 문구

| 위치 | 지금 | 바꿀 문구(안) |
|---|---|---|
| 판정 메뉴 ⑤ | 없음 | 1985.1.1. 전에 산 주택은 취득가액을 1985.1.1. 현재 가액으로 따로 정합니다(소득세법 시행령 §176조의2④). 이 화면은 그 계산을 하지 않으니 양도세 계산기에서 확인하세요. |
| 단기 보유 줄 | …큰 세액을 산출세액으로 합니다 — 금액은 ⑤ 세부담 시뮬레이션에서 확인하세요. | ⑤가 막힌 구성이면 「…산출세액으로 합니다.」에서 끝낸다 |
| 배제 라벨(2028.1.1. 이후) | 장기보유특별공제 배제 (§95② 본문 괄호·§104⑦) | 장기거주 소득공제 배제 (§95④2호·§104⑦) |
| 미등기 라벨(2028.1.1. 이후) (교차 검토) | 지금 미등기 문구 | 장기거주·장기보유 소득공제 배제 (§95④1호) |

### 2.7 착지 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `lib/calc/transfer-tax-api.ts` | 787 | 약 695 |
| `lib/calc/transfer-tax-api-household.ts` | 새 파일 | 약 130 |
| `lib/calc/card-rental-house-count.ts` | 새 파일 | 약 30 |
| `lib/calc/transfer-tax-api-houses.ts` | 550 | 약 557 |
| `lib/tax-engine/legal-codes/transfer-house.ts` | 753 | 약 725 |
| `lib/tax-engine/legal-codes/transfer-lthd-exclusion.ts` | 새 파일 | 약 60 |
| `lib/tax-engine/transfer-tax-mixed-use-rental-residence.ts` | 155 | 약 162 |
| `lib/tax-engine/multi-house-surcharge-rate-facts.ts` | 142 | 약 155 |
| `lib/calc/surcharge-simulation-input.ts` | 104 | 약 118 |

`transfer-house.ts`는 상수만 있는 파일이라 700줄 아래까지 억지로 더 나누지 않는다.

## 3. PR A2 — 분양권·입주권의 주택 수, 재고주택, 배제 근거

### 3.1 커밋 순서

1. **SR-103 anchor만.** 고치기 전에 통과하는 것을 확인하고 넣는다.
2. **SR-06** — 공동상속 소수지분 권리(엔진 → ⑫ → ④⑤⑧).
3. **SR-43 · SR-102** — 가액기준 권리의 가액 필수와 0원 처리.
4. **SR-101** — 10호 술어의 0원 처리.
5. **분리만.** `transfer-tax-mixed-use-exemption.ts`(755줄)의 「중과 배제 ① 요소」 블록(`:645-686`)과 반환값의 중과 항목(`:724-747`)을 새 파일로 옮긴다.
6. **SR-45** — 재고주택을 뺀 §155 의제.
7. **SR-40 · SR-97** — 확인 필요 고지.
8. **SR-100 · SR-99 · SR-42** — 근거 조문과 안내 문구.

### 3.2 고칠 곳

**SR-06 — 공동상속 소수지분 권리(Q-5)**

근거: 영 §167의4④와 §167의11③이 §167의3②를 준용하고, §167의3②2호는 공동상속주택을 「상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산」한다. 기획재정부 재산세제과-1407은 1주택 + 공동상속 입주권 소수지분 2개 세대에 중과세율을 적용하지 않는다고 회신했다.

| 층 | 위치 | 바꿀 내용 |
|---|---|---|
| 엔진 | `multi-house-surcharge-count.ts:389-403` | `presaleRightCountReason`에 `co_inherited_minor_share`를 더한다. 자리는 시행일 판정 뒤, 지방 저가 판정 앞이다 |
| 엔진 조건 | 새 술어 | 상속 · 수유자 아님 · 공동상속 · `isLargestCoInheritedShareholder !== true` |
| 타입 | `multi-house-surcharge-marriage-subtraction.ts:51` | 사유 유니온 |
| ⑦ | `components/calc/results/surcharge/surcharge-labels.ts:16-19` | 「공동상속 소수지분」 라벨 |
| ⑤ | `components/calc/transfer/PresaleRightsSection.tsx:466-481` | 「상속지분이 가장 큰 상속인」 토글 → `RadioCardGroup` 2지 |
| ⑧ | `lib/calc/inherited-presale-right-facts.ts` | 새 함수. `transfer-tax-validate-step1.ts:288`과 `one-house-exemption-validate.ts:348` 옆에서 부른다 |
| ⑫ | `transfer-tax-schema-household-refines.ts:148` 뒤 | (교차 검토) 엔진 술어와 같은 조건(상속 · 수유자 아님 · 공동상속)에서만 지위가 없으면 오류. 상속이 아니거나 수유자인 행에 `isCoInherited`가 남아 있어도 막지 않는다. ⑧도 같은 함수로 판정한다 |
| 주석 | `types/multi-house-surcharge.types.ts:569` · `:644` 부근 | 「중과 주택 수는 이 필드를 보지 않는다」를 준용 근거로 고친다 |

- 새 폼 필드 `coInheritedShareAnswer?: "minor" | "owner"`를 권리 행에 둔다. 이름은 양도 주택 칸(`selling-co-inherited.ts`)과 같다. 「모름」은 두지 않는다.
- 옛 저장분의 `isLargestCoInheritedShareholder`는 답으로 보지 않는다. 다시 불러오면 ⑧이 선택을 요구한다.
- API와 엔진은 기존 boolean을 그대로 쓴다. ④가 `owner → true`, `minor → false`, 미답 → 키 없음으로 바꾼다. 이 boolean은 상속 · 수유자 아님 · 공동상속일 때만 싣고, `isCoInherited`는 지금처럼 그대로 싣는다.
- 판정 메뉴 둘 다 ④가 같은 파일이라 함께 적용된다. §89② 쪽 소비처(`transfer-tax-89-2-inherited-right.ts:248`)는 고치지 않는다.
- 양도 주택 칸의 세 답은 이번 결정의 대상이 아니다.
- (교차 검토) `presaleRightCountReason` · `isPresaleRightCounted`를 부르는 곳은 위 표보다 많다. 새 사유가 생기면 모두 같은 주택 수를 읽게 되므로 호출처마다 결과를 확인한다: `lib/calc/spouse-holding-scope.ts:129`, `lib/tax-engine/multi-house-surcharge-marriage-subtraction.ts:279` · `:319`, `lib/tax-engine/surcharge-tax-incentive-house-link.ts:163`, `lib/tax-engine/transfer-tax-surcharge-predicate.ts:118`, `lib/tax-engine/multi-house-surcharge.ts:279` · `:356`, `app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload.ts:102` · `:328`. `spouse-holding-scope.ts`는 화면 범위 술어라 ⑤⑧이 함께 움직인다.
- (교차 검토) 재산세제과-1407의 사실관계는 「공동상속주택이 재개발로 조합원입주권 2개가 된 경우」다(상속인 2명이 1/2씩 상속한 사례이고, 회신 2는 1주택 + 소수지분 권리 2개 세대에 중과세율을 적용하지 않는다고 했다). 피상속인이 권리 상태로 남긴 것을 공동상속한 경우와 분양권은 그 회신이 직접 다루지 않았고, 준용 조문(영 §167의4④ · §167의11③ → §167의3②2호)의 문언으로 같은 결론을 낸다. 고지 문구에 회신을 근거로 적을 때는 이 범위를 넘겨 쓰지 않는다.

**SR-43(Q-23 나) · SR-102 — 권리 가액**

- 필수 조건은 ⑤⑧⑫가 같은 술어를 쓴다. 다음을 모두 만족할 때다.
  - 주택 양도이고 양도일이 2018-04-01 이후다.
  - 권리가 가액기준 지역이다. 법정동 코드가 있으면 코드로, 없으면 지역 구분으로 판정한다.
  - 다른 사유로 이미 주택 수에서 빠지지 않는다(2021.1.1. 전 분양권 · 공동상속 소수지분).
- (교차 검토) 술어는 주택 행의 것을 본뜬다. 주택 행은 `lib/calc/surcharge-price-criteria.ts`의 `houseRowIsValueCriteria` · `surchargeJudgmentDateInScope`를 계산기 ⑧(`transfer-tax-validate-step1.ts:212`, `calc-house-row-price-required.ts`)과 판정 메뉴 ⑧(`multi-house-surcharge-validate.ts:66`)이 함께 쓴다. 권리용 술어도 이 파일에 두고 양도일 현재 보유하지 않는 권리(④가 싣지 않는 행)는 묻지 않는다.
- ⑧은 계산기와 중과 판정 메뉴에 둔다. 1주택 판정 메뉴에는 두지 않는다. 주택 행도 그 메뉴에서는 기준시가를 요구하지 않는다.
- ⑫는 새 파일 `lib/api/transfer-tax-schema-presale-right-refines.ts`에 두고 계산기 단건(`app/api/calc/transfer/route.ts`), 다건 항목(`transfer-tax-schema.ts:544` 부근), 중과 판정 메뉴 route(`:36`)에만 건다.
- 엔진 `multi-house-surcharge-count.ts:402`는 `rightValue > 0 &&`를 더한다. 0원과 미입력을 똑같이 「모름」으로 읽는다.
- `lib/tax-engine/rental-card-surcharge-rows.ts:42`도 `> 0`으로 바꾼다. 화면은 0을 보내지 않으므로 직접 API 호출에서만 갈린다.

**SR-101 — `multi-house-surcharge-group-exclusion.ts:32` · `:85`**

- `price <= 300_000_000`에 `price > 0 &&`를 더한다. 1호 판정(`isLowPriceLocalHouseUndecidable`)과 같은 규칙이 된다.

**SR-45(Q-25 가) — 재고주택을 뺀 §155 의제**

- 일반 경로: `transfer-tax-surcharge-house-set.ts`의 의제 판정을 두 단계로 한다. 지금 입력으로 의제가 서지 않을 때만, 재고주택 행과 그 수만큼의 주택 수를 뺀 입력으로 다시 판정한다. 재고 판정은 비과세가 쓰는 `resolveInventoryHouseExclusion`을 그대로 부른다.
- 겸용 경로: `transfer-tax-mixed-use-exemption.ts:726-728`의 `surchargeDeemedOneHouseBy155` 사슬 끝에, 재고주택이 있을 때만 비과세 쪽이 세운 의제를 이어 쓴다.
- 두 번째 판정으로 섰으면 `deemedRestsOnInventoryExclusion`을 엔진에 넘기고, 그 의제로 배제했을 때 확인 필요를 단다. 배선은 `transfer-tax-judgment-steps.ts:185`와 `transfer-tax-mixed-use-surcharge-judge.ts:130`이다. 상속 제외 고지(`multi-house-surcharge.ts:604-610`)와 같은 모양이다.
- 중과 **주택 수**는 바꾸지 않는다. 재고주택은 영 §167의3②3호에 따라 그대로 센다.
- (교차 검토) **§155⑳(거주주택) 의제가 빠져 있었다.** 위 두 갈래는 `resolveSurchargeDeemedOneHouseDetail`만 다룬다. ⑳ 의제는 다른 함수(`transfer-tax-surcharge-house-set.ts:196` `qualifiesRentalResidenceDeeming`)가 판정하고, 그 함수는 재고 표지를 일부러 벗긴 입력으로 세대 구성을 본다(`:205-206` 「R1 — 중과 ⑳ 의제는 재고주택을 그 밖의 주택으로 센다」). 다시 잰 값(`x1_verify.obs.txt`, 15억 · 2015년 취득 · 거주 60개월 · 2026-06-01): ⑳ 카드만 14,124,000(사유 `long_term_rental_residence`), 재고 1 + ⑳ 카드 125,796,000(3주택 이상 · 배제 사유 0 · 과세 양도차익은 2억으로 안분됨), 같은 세대 10억 양도는 비과세 0원. SR-45와 같은 모양의 갈림이다.
- (교차 검토) Q-25의 답은 「13호·15호 판정은 비과세와 같은 제외 목록(재고 제외)」이고 13호 · 15호의 문언은 「제155조 … 에 따라 … 1세대 1주택으로 보아 제154조제1항이 적용되는 주택」이라 ⑳도 같은 문언 안에 있다. 그래서 A2는 ⑳ 의제에도 같은 두 단계 판정을 넣는다(지금 입력으로 서지 않을 때만 재고 표지를 살린 입력으로 다시 판정 · 같은 고지). 다만 Q-25의 질문문은 「§155①·②로 비과세를 적용한 주택」만 적었으므로 ⑳까지 넓히는 것은 **착수 전에 확인받는다**(미결 질문 1). 확인 전에는 ⑳ 갈래를 고치지 않고 INV-6을 「현재 값 고정」으로만 넣는다.
- (교차 검토) 함께 볼 곳: `:300` `rentalUnitsToRestore`와 `:311` `judgeRentalHousingUnmet`의 재고 표지 벗김은 카드 호를 **주택 수**에 되돌리는 규칙이라 그대로 둔다. 겸용 ⑳(`transfer-tax-mixed-use-rental-residence.ts:57-58`)는 재고를 비과세에도 반영하지 않는다고 적혀 있어 이번 범위 밖이다(§7). 바뀌는 주석 — 「중과 ⑳ 의제는 재고주택을 그 밖의 주택으로 센다」, `transfer-inventory-house-exclusion.ts:27-29`, `transfer-tax-rental-residence-composition.ts:177` — 는 부재를 전제로 쓴 문장이므로 같은 PR에서 고친다.
- (교차 검토) 시나리오 B(직전거주주택보유주택) 성립은 종전 결정(2026-10-14 — 중과 적용 + 확인 필요, 재제안 금지)대로 열지 않는다. 재고주택이 있어도 같다.

**SR-40(Q-20 가) — `multi-house-surcharge.ts:498` 뒤**

- 중과가 남고, 산입한 권리가 1개 이상이고, 유효 수가 3 이상이고, 양도 주택 말고 산입한 주택이 없으면 고지 1건을 단다. 근거는 이미 있는 `MULTI_HOUSE.HOUSE_RIGHT_3PLUS_ONLY_GENERAL`이다.

**SR-97(Q-43 가) — `multi-house-surcharge.ts:451` · `:590` 부근**

- 10호가 섰고(2주택 `only_general_two_house`, 3주택 이상 `only_one_remaining`) 산입한 권리가 없는데, 12호로 뺀 다른 주택이 있으면 고지 1건을 단다.
- 사유 문구에는 「12호에 해당해 주택 수에 넣지 않은 주택 N채가 따로 있음」을 밝힌다.
- 서울행정법원 2021구합74549는 이 쟁점의 선례가 아니므로 근거로 적지 않는다.

**SR-100 — `multi-house-surcharge-exclusion.ts:471-536`**

| 사유 | 줄 | 근거 |
|---|---|---|
| 저당권 · 채권변제 | 471-478 | `selfBasis(8호)` — 새 상수 |
| 사원용 | 480-486 | `selfBasis(EMPLOYEE_HOUSING_4HO)` |
| 조특법 감면주택(자동 · 선언) | 488-502 | `surchargeExclusionBasis(taxSpecialExemptionAutoId, …)` |
| 국가유산 | 504-507 | `selfBasis(6호)` — 새 상수 |
| 감면대상장기임대 | 519-525 | `selfBasis(TAX_INCENTIVE_RENTAL_3_BASIS)` |
| 소형 신축 · 준공 후 미분양 | 530-536 | 다·라목(`:542-550`)과 같은 네 갈래 |

- 새 상수 2개는 `legal-codes/transfer-house.ts`에 두고 `additions-transfer-decree-surcharge.ts`에 등록한다. 키워드는 「저당권의 실행으로 인하여 취득하거나 채권변제를 대신하여 취득한 주택으로서 취득일부터 3년이 경과하지 아니한 주택」과 「제155조제6항제1호에 해당하는 국가유산주택」이다. 두 문장은 시행 2026.12.3. 본문에서 확인했다.
- `formatSmallNewHouseDetail`은 주택 수 산정 문구에도 쓰이므로 고치지 않고, 배제 쪽 문장에서만 근거를 붙인다.

**SR-99 · SR-42 — 안내 문구**

- `components/calc/transfer/SellingHouseExclusionSection.tsx:72`를 명부 행(`HouseEntrySpecialExclusionSection.tsx:79`)과 같은 문구로 맞춘다.
- `lib/calc/right-to-move-in-scope-hint.ts`에 2022.1.1. 이후 취득분 조건을 더한다. 이 상수는 `Step3.tsx:206`과 `PresaleRightsSection.tsx:162`가 함께 쓴다.
- 근거: 법률 제18578호 부칙 제7조① 「제88조제9호 후단 및 제89조제2항 단서의 개정규정은 이 법 시행 이후 취득하는 조합원입주권부터 적용한다」(시행 2022.1.1., 원문 확인).

### 3.3 14지점

| 지점 | `coInheritedShareAnswer` | 권리 가액 필수 | `deemedRestsOnInventoryExclusion` |
|---|---|---|---|
| ① 폼 타입 | `calc-wizard-asset-house-entry.ts:535` 옆 | 기존 `rightValue` | 엔진 전용 |
| ② 초기값 | 없음 = 미답 | 변경 없음 | — |
| ③ normalize | 문자열을 그대로 보존 | 변경 없음 | — |
| ④ 변환 | `presale-rights-payload.ts:133-134` | 변경 없음 | — |
| ⑤ 화면 | `PresaleRightsSection.tsx:466-481` | `:326-331`에 필수 표시와 이유 | — |
| ⑥ 사이드바 | 영향 없음 | 영향 없음 | — |
| ⑦ 결과 | 제외 사유 라벨 | 변경 없음 | 결과 `warnings` |
| ⑧ 검증 | 계산기 · 판정 메뉴 둘 | 계산기 · 중과 판정 메뉴 | — |
| ⑨⑩ enum · refine | `refineHouseholdRequiredInputs` | 새 refine 파일 | — |
| ⑪ 취득일 fallback | 해당 없음 | 해당 없음 | — |
| ⑫ Zod 객체 | 기존 `isLargestCoInheritedShareholder`(`schema-sub.ts:416`) | 기존 `rightValue` | — |
| ⑬ body | 단건 · 다건 · 메뉴 공용 leaf | 같음 | — |
| ⑭ route | 기존 매핑(`transfer-route-multi-house.ts:254`) | 기존 | 엔진 안에서만 전달 |

### 3.4 새 anchor

SR-06 · 43의 공통 시료는 강남 주택(2014-11-01 취득, 3억 → 20억), 2026-09-18 양도다.

| 이름 | 입력 | 현재 | 기대 |
|---|---|---|---|
| CI-0 | 권리 없음 | 204,355,800 | 204,355,800 |
| CI-1 | 입주권 소수지분 1 | 1,141,178,500 (2주택) | **582,598,500** (주택 수 1 · 중과 없음) |
| CI-2 | 입주권 소수지분 2 | 497,046,000 (3) | **204,355,800** (1) |
| CI-3 | 입주권 소유자로 봄 2 | 497,046,000 | 497,046,000 + SR-40 고지 |
| CI-4 | 공동상속 2 · 미선택 | 497,046,000 · ⑧ 0건 | ⑧ · ⑫ 차단 |
| CI-5 | 분양권 소수지분 1 | 1,141,178,500 | **582,598,500** |
| CI-6 | 수유자가 받은 공동 소수지분 1 | 1,141,178,500 | 1,141,178,500 |
| CI-7 | 다른 주택 1 + 소수지분 1 | 1,327,903,500 (3) | **1,141,178,500** (2) |
| RV-1 | 구미 입주권 · 가액 빈칸 | 1,141,178,500 · ⑧ 0건 | ⑧ · ⑫ 차단 |
| RV-2 | 「그 외 지방」 · 주소와 가액 빈칸 | 1,141,178,500 · ⑧ 0건 | ⑧ · ⑫ 차단 |
| RV-3 | 가액 3억 | 582,598,500 | 582,598,500 |
| RV-4 | 가액 3억 1원 | 1,141,178,500 | 1,141,178,500 |
| RV-5 | 가액 0을 직접 전송 | 582,598,500 (주택 수 1) | ⑫ 400 |

- (교차 검토) CI-1 · 2 · 5 · 7의 기대값을 지금 코드로 다시 확인했다(`x1_verify.obs.txt`). 공동상속 소수지분 권리를 「지방 가액기준 · 1억」 권리로 바꾸면 지금 코드에서도 중과 주택 수에서만 빠지고 §89② 쪽 취급은 그대로다. 그 값이 582,598,500(입주권 1) · 204,355,800(입주권 2) · 582,598,500(분양권 1) · 1,141,178,500(다른 주택 1 + 권리 1)으로 표의 기대와 같았다.
- (교차 검토) 이 anchor는 **주택 수와 중과 여부를 총액과 따로 단언한다.** CI-1의 582,598,500과 CI-2의 204,355,800은 §89② 축의 지금 동작(소수지분 권리를 일반 권리로 읽음 — `transfer-tax-89-2-inherited-right.ts:248`, 권리 2개는 자동 판정 없이 고지만)에 기대는 값이다. 그 축은 이 묶음이 고치지 않으며, 영 §156의2⑥ 괄호 · ⑦3호(공동상속조합원입주권은 상속지분이 가장 큰 상속인 등이 소유한 것으로 본다)와 맞는지는 확인 필요로 남긴다. §89② 쪽이 나중에 바뀌면 총액만 바뀌고 주택 수 단언은 남아야 한다.
- CI-1과 CI-2의 세액이 다른 것은 중과 때문이 아니다. CI-1은 권리 1개가 §89② 처분기한(3년)을 넘겨 비과세가 빠진 값이고, 중과는 두 경우 모두 없다. CI-2는 재산세제과-1407과 같은 구성이고 세액이 CI-0과 같다.

SR-40 · 97(6억 → 12억, 2015-01-01 취득, 2026-09-18):

| 이름 | 구성 | 세액(현재 = 기대) | 고지 |
|---|---|---|---|
| R4-1 | 주택 1 + 권리 2 | 433,686,000 | 새로 1건 |
| R4-2 | 여기에 지방 저가주택 1 | 433,686,000 | 새로 1건 |
| R4-3 | 여기에 가목 신축 1 | 433,686,000 | 새로 1건 |
| R4-4 | 일반주택 1 + 권리 1 | 433,686,000 | 없음 |
| R4-5 | 주택 1 + 권리 1 | 367,961,000 | 없음 |
| R4-6 | 주택 1 + 권리 2 + 어린이집 주택 1 | 176,286,000 | 없음 |
| T12-1 | 가목 신축 + 어린이집 | 176,286,000 | 새로 1건(2주택 10호) |
| T12-2 | 가목 신축 + 어린이집 + 저당권 | 176,286,000 | 새로 1건(3주택 10호) |
| T12-3 | 어린이집만 | 176,286,000 | 없음 |

SR-45(15억, 2015년 취득, 거주 60개월, 2026-06-01):

| 이름 | 구성 | 현재 | 기대 |
|---|---|---|---|
| INV-1 | 재고 1 + 일시적 2주택 | 125,796,000 | **14,124,000** + 고지 |
| INV-2 | 재고 1 + 별도세대 상속주택 | 125,796,000 | **14,124,000** + 고지 |
| INV-3 | 일시적 2주택만 | 14,124,000 | 14,124,000 · 고지 없음 |
| INV-4 | 상속주택만 | 14,124,000 | 14,124,000 · 고지 없음 |
| INV-5 | 재고 1만 | 104,071,000 | 104,071,000 |
| INV-6 (교차 검토) | 재고 1 + §155⑳ 카드(시나리오 A 성립) | 125,796,000 | 미결 질문 1의 답에 따라 **14,124,000** + 고지 또는 125,796,000 유지 + 고지 |
| INV-7 (교차 검토) | §155⑳ 카드만 | 14,124,000 | 14,124,000 · 고지 없음 |
| INV-8 (교차 검토) | INV-6을 10억에 양도 | 0(비과세) | 0 |

- INV-1 · 2의 기대값은 재고주택이 없는 같은 세대(INV-3 · 4)의 값이다.

SR-103(6억 → 12억의 2주택, 3호 부득이한 사유):

| 이름 | 취득 당시 기준시가 | 거주 | 현재 = 기대 |
|---|---|---|---|
| UN-1 | 3억 | 2년 | 137,566,000 |
| UN-2 | 3억 1원 | 2년 | 299,816,000 |
| UN-3 | 2억 | 1년 | 137,566,000 |
| UN-4 | 2억 | 1년 미만 | 299,816,000 |

SR-101은 기준시가 0원인 가액기준 주택 행을 2주택 · 3주택 10호 판정에 각각 넣어, 10호가 서지 않고 확인 필요가 나는지 본다. SR-100은 여섯 사유 × 세대 구성 네 갈래(2주택 · 3주택 · 주택 1 권리 1 · 합 3 이상)의 근거 문자열을 본다.

### 3.5 뒤집히는 기존 테스트

세 PR의 초안을 모두 얹고 기존 테스트 379개 파일을 돌렸다. 29건(파일 15개)이 실패했고 A1 몫 1건, A2 몫 22건, A3 몫 6건이다. 까닭은 실패 메시지로 확인했다.

| 테스트 | 건수 | 까닭 | 할 일 |
|---|---|---|---|
| `__tests__/calc/inherited-right-exception-plumbing.anchor.test.ts` | 2 | 폼의 옛 boolean을 답으로 보지 않는다(SR-06) | 폼 입력을 `coInheritedShareAnswer`로 바꾼다. 「`false`도 보존」의 지분 칸은 공동상속을 켠 시료에서 `minor → false`로 따로 확인한다(공동상속이 아니면 지위를 싣지 않는다) |
| `__tests__/tax-engine/transfer/inventory-house-exclusion.anchor.test.ts` M2-3 | 1 | 재고가 있어도 의제가 선다(SR-45) | 결정에 따라 기대를 바꾼다. 주택 수가 그대로인 단언은 남긴다 |
| `__tests__/calc/calc-89-2-exception-display.anchor.test.tsx` C-1~C-6 | 6 | 「그 외 지방」 권리에 가액이 없어 ⑫가 막는다(SR-43) | fixture에 `rightValue`를 넣는다. 결론은 그대로다 |
| `__tests__/calc/multi-89-2-partial-exception-display.anchor.test.tsx` M-1~M-4 | 4 | 같음 | 같음 |
| `__tests__/calc/article-89-2-two-house-two-rights-d41.anchor.test.ts` | 4 | 같음 | 같음 |
| `__tests__/calc/article-89-2-coinherited-minority-d42.anchor.test.ts` | 1 | 같음(계산기로 넘긴 뒤) | 같음 |
| `__tests__/calc/article-89-2-exclusion-reasons-d47.anchor.test.ts` | 1 | 같음(계산기로 넘긴 뒤) | 같음 |
| `__tests__/calc/multi-roster-parity-g2-5.anchor.test.ts` 「재현」 | 1 | 같음(다건) | 같음 |
| `__tests__/calc/one-house-merge-lower-bound-s05-1.anchor.test.ts` 계산기 2건 | 2 | 같음(⑧에서 막힌다) | 같음 |

SR-100은 모사에 넣지 않았다. 코드를 읽어 찾은 것은 `__tests__/tax-engine/multi-house-surcharge/surcharge-narrative-p3c.anchor.test.ts` 두 건이다. 둘 다 배제 문장 전체를 단언하므로 근거를 붙이면 뒤집힌다.

- `:195-197` [ND-6] 소형 신축 양도 주택의 사유 문장
- `:329` 「국가유산(문화재) 주택.」

`small-house-9ho-zone-unknown-ms05.anchor.test.ts:154`는 주택 수 산정 쪽 문장이라 그대로다.

### 3.6 바뀌는 문구

| 위치 | 바꿀 문구(안) |
|---|---|
| 공동상속 권리 라디오 | 상속지분 지위 — 「소수지분」 · 「소유자로 봄(상속지분이 가장 크거나, 지분이 같으면 소득세법 시행령 §155③ 순서로 소유자가 되는 상속인)」 |
| 권리 가액 도움말 | 가액기준 지역(군·읍·면과 그 밖의 지방)이면 꼭 입력하세요. 3억원 이하면 주택 수에서 빠집니다(소득세법 시행령 §167의4②). |
| SR-40 고지 | 양도 주택 말고 주택 수에 넣은 다른 주택이 없고 조합원입주권·분양권만 N개입니다. 소득세법 시행령 §167의4③4호에 해당할 수 있으나 직접 해석이 없어 중과로 계산했습니다 — 확인이 필요합니다. |
| SR-97 고지 | 12호에 해당해 주택 수에 넣지 않은 주택 N채가 따로 있습니다. 이때도 「1개의 주택만 소유」로 보는지 직접 해석이 없습니다 — 확인이 필요합니다. |
| SR-45 고지 | 재고주택을 뺀 주택 수로 소득세법 시행령 §155의 1주택 의제를 적용했습니다. 중과 배제에도 그대로 이어지는지 정면으로 답한 해석이 없습니다 — 확인이 필요합니다. |
| 사원용 칸 | 종업원(특수관계인 제외)에게 10년 이상 무상 제공하는 사용자 소유 주택 (소령 §167의3①4호) |
| 조합원입주권 안내 | 자율주택정비·가로주택정비·소규모재개발사업은 2022.1.1. 이후 취득분만 조합원입주권입니다. 그 전에 취득한 지위는 여기에 넣지 마세요 — 종전 주택이 아직 멸실되지 않았으면 주택으로 셉니다. |

### 3.7 착지 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `lib/tax-engine/transfer-tax-mixed-use-exemption.ts` | 755 | 약 700 |
| 새 leaf(겸용 중과 배제 요소) | 새 파일 | 약 100 |
| `lib/tax-engine/multi-house-surcharge.ts` | 660 (묶음 B 뒤 약 678) | 약 705 |
| `lib/tax-engine/multi-house-surcharge-exclusion.ts` | 721 | 약 738 |
| `lib/tax-engine/multi-house-surcharge-count.ts` | 608 | 약 620 |
| `lib/tax-engine/transfer-tax-surcharge-house-set.ts` | 493 | 약 520 |
| `lib/tax-engine/legal-codes/transfer-house.ts` | 약 725 (A1 뒤) | 약 733 |
| `lib/api/transfer-tax-schema-household-refines.ts` | 409 | 약 420 |
| `lib/api/transfer-tax-schema-presale-right-refines.ts` | 새 파일 | 약 45 |
| `lib/calc/inherited-presale-right-facts.ts` | 26 | 약 75 |
| `components/calc/transfer/PresaleRightsSection.tsx` | 557 | 약 575 |

`multi-house-surcharge.ts`에 더하는 고지 세 개는 판정 조건과 문구를 새 파일 하나에 모으고, 이 파일에는 호출만 둔다.

## 4. PR A3 — 12호

### 4.1 커밋 순서

1. **SR-104 anchor만.** 고치기 전에 통과하는 것을 확인하고 넣는다.
2. **SR-105** — 고시 판정이 라디오보다 먼저다.
3. **SR-46** — 지역 유형을 모르면 불성립과 확인 필요.
4. **SR-98 · SR-137** — 같은 시·군·구 비교 함수를 다시 쓴다.
5. **SR-44** — 권리 취득일 두 필드(엔진 → ⑫⑭ → ④⑬).
6. **SR-41** — §82 안내와 결과 고지.
7. `docs/00-pm/multi-house-surcharge-same-sigungu.plan.md` §4.3 · 표 C4 · C5 · §7-1을 결정에 맞춰 고친다.

### 4.2 고칠 곳

**`lib/tax-engine/multi-house-surcharge-12ho.ts:138-212` `resolvePopulationDeclineSecondHome`**

판정 순서는 다음과 같다.

1. 유형은 `autoKind ?? house.populationAreaType`이다(SR-105). 지금은 라디오가 먼저다.
   - **(후속 정정 · 결정 2·16 반영)** 아래 교차 검토의 미결 질문 2는 「코드가 있고 목록에 없음」도 고시 판정(대상 아님)으로 확정됐다. 법정동 코드가 있으면 취득일 현재 인구감소지역 · 관심지역 목록이 소재와 유형을 정하고, 켠 토글과 유형 라디오는 쓰지 않는다. 끈 답(false)은 지금처럼 따른다. 술어는 `populationDeclineLocationOf`(`lib/tax-engine/data/population-decline-areas.ts`) 하나이고, 12호 다 · 라목과 조특법 §71의2(엔진 `population-decline-71-2.ts` · ⑤ 노출 `pop-decline-71-2-scope.ts` · 판정 메뉴 · §155① 거울)가 함께 쓴다. §71의2에서 목록 밖 주소에 토글을 켠 행은 명세에 「제외 불가」와 사유(`POP_DECLINE_TOGGLE_OUT_OF_LIST`)를 남긴다. 고른 유형의 소재지 단서(수도권 비접경 · 광역시 자치구)로 빠지는 곳은 종전처럼 침묵한다. ①3호(2027.1.1. 이후 취득) 후보 처리는 바꾸지 않았다. 세액: 강남 10억 + 구미 토글 행, 2027-06-01 양도 0 → 137,566,000(OL-1).
   - (교차 검토) 이 순서는 「코드로 지정 목록에서 찾은 곳」에만 고시를 앞세운다. 코드가 있는데 취득일 현재 어느 목록에도 없는 곳(예: 경북 구미시)은 `autoKind`가 null이라 토글(`isPopulationDeclineArea`)과 라디오가 그대로 이긴다. TY-3(구미 · 토글 · 라목 선택 → 특례 유지 436,161,000)이 그 결과다. Q-45의 「주소 자동 판정이 있으면」을 「목록에서 찾았으면」으로 읽은 것이다. 「코드가 있고 목록에 없음」도 고시 판정(대상 아님)으로 읽으면 TY-2 · TY-3은 특례 없이 512,886,000(TY-1과 같은 3주택 값)이 될 것이다 — 이 갈래는 모사로 재지 않았다. 결정문만으로는 정해지지 않으므로 **착수 전에 확인받는다**(미결 질문 2). 확인 전의 기본은 이 계획서의 읽기(TY-2 확인 필요 · TY-3 유지)다.
2. 유형이 없으면(SR-46) 불성립으로 보고 확인 필요를 단다. 다만 코드가 있고 다목 · 라목 모두 대상이 될 수 없는 곳이면 고지 없이 산입한다.
3. 소재지 제외 · 취득일 기준시가 한도는 지금과 같다.
4. 취득 전 보유 비교는 새 함수 하나가 네 결과를 돌려준다. 앞의 것이 이긴다.

| 결과 | 특례 | 고지 | 항목 |
|---|---|---|---|
| 취득 전부터 같은 시·군·구 | 불성립 | 지금 문구 | — |
| 같은 날 취득 · 같은 시·군·구 | 불성립 | 「같은 날 취득 — 취득 전 보유 여부 확인 필요」 | SR-98 |
| 비교할 주소가 없음 | 불성립 | 확인 필요 | SR-137 |
| 권리로 취득한 주택인데 권리 취득일을 모름 | 유지 | 확인 필요 | SR-44 |

- (교차 검토) 이 함수를 부르는 곳은 셋이다: 주택 수 산정(`multi-house-surcharge-count.ts:583`), 양도 주택 자체 배제(`multi-house-surcharge-exclusion.ts:540`), 취득일 기준시가 미입력 표지(`multi-house-surcharge.ts:524`). `:539`의 주석은 「경고는 산정 단계가 이미 냈다」를 전제로 `qualifies`만 읽는다. 새 「불성립 + 확인 필요」 고지가 양도 주택이 후보인 경우에도 한 번만 실리는지 anchor로 확인한다(후보가 양도 주택인 SD · AD 짝을 한 줄씩 더한다).
- 비교 주택의 보유 시작일은 행 취득일 · 종전 주택 취득일(`predecessorHouseAcquisitionDate`) · 권리 취득일(`supplyingRightAcquisitionDate`) 중 가장 이른 날이다.
- 주소가 없어도 「다른 시·군·구」로 확정하는 경우는 둘이다(Q-53의 예외).
  - 두 집의 지역 구분이 겹치지 않는다. 예: 비교 주택이 「수도권·광역시·세종」이고 후보가 강원 삼척시다.
  - 후보의 주소가 없고, 비교 주택의 시·군·구가 후보 취득일 현재 지정 목록에 없다. 후보는 지정 지역에 있다는 전제로 이 특례를 받으므로 두 곳이 같을 수 없다.
  - **(후속 정정 · `regionAssumed`)** 주소가 없는 양도 주택 행은 ④가 지역 구분을 기본값(지역기준)으로 채운다. 이 값은 입력된 사실이 아니므로 ④가 `regionAssumed: true`를 싣고, 첫째 규칙(지역 구분 불일치)에 쓰지 않는다(AD-9). 계산기의 「입력한 주소 그대로 사용」(소재지 글자만 · 법정동 코드 없음)도 같은 판정이다 — AD-9 계산기 갈래는 2주택 · 204,355,800(일시적 2주택으로 중과 배제)으로 세액까지 고정했다.
  - (교차 검토) 둘째 규칙의 「지정 목록」은 인구감소지역과 인구감소관심지역 두 목록 모두이고, 기준일은 **후보의** 취득일이다. 비교 주택에 코드가 없으면 이 규칙을 쓰지 않는다. 논리는 선다(후보가 지정 지역에 없으면 어차피 특례가 없다). 다만 미결 질문 2에서 「토글이 목록을 덮을 수 있다」가 유지되면 후보가 목록 밖일 수 있어 이 전제가 깨진다. 두 규칙은 같은 답으로 맞춘다.

**같은 우선순위를 쓰는 곳(SR-105)**

- `lib/tax-engine/transfer-reductions/population-decline-71-2.ts:213`
- `lib/calc/pop-decline-71-2-scope.ts:38`
- `components/calc/transfer/HouseEntrySpecialExclusionSection.tsx:259-283`: 자동 판정이 있으면 라디오를 읽기 전용으로 보인다. 없으면 「인구감소관심지역」을 미리 고른 것처럼 보이지 않게 `?? "interest"`를 뺀다. 이 값은 화면 표시용이었고 폼에 저장되지 않는다.

**SR-44(Q-24 가) — 권리 취득일**

- ④ `lib/calc/transfer-tax-api-houses.ts:342` `originalMemberRowFacts` 옆에 새 함수를 둔다. 경위 질문이 열린 행에만 싣는다.

| 취득 경위 | 싣는 값 |
|---|---|
| 분양권 · 승계 입주권 | 권리 취득일이 행 취득일 이전이면 `supplyingRightAcquisitionDate`, 아니면 `acquiredViaRightUnconfirmed` |
| 상가 · 토지 출자 원조합원 | 관리처분계획 인가일이 있으면 `supplyingRightAcquisitionDate`, 없으면 `acquiredViaRightUnconfirmed` |
| 주택 출자 원조합원 · 자가 재건축 | 종전 주택 취득일이 이미 실린다. 비어 있을 때만 `acquiredViaRightUnconfirmed` |
| 모름 · 미답 | `acquiredViaRightUnconfirmed` |
| 일반 취득 | 없음 |

- ⑬ 다건: `lib/calc/multi-transfer-property-payload.ts:173`은 `originQuestionOpen`을 넘기지 않는다. 그대로 두면 새 필드가 다건에만 빠진다. 단건과 같은 술어를 넘긴다. 이때 이미 있는 `originalMember*` 필드도 다건에 함께 실린다.
- ⑤ · ⑧은 바꾸지 않는다. 경위와 권리 취득일 칸은 이미 있다.
- **(후속 정정 · 결정 17) 경위 질문이 닫힌 행의 세컨드홈 비교 전용 칸.** 세컨드홈 후보보다 나중에, 양도 주택보다 먼저 취득한 행은 §155① 경위 질문(`rosterOriginQuestionOpen`)이 닫혀 있어 권리로 취득했는지 답할 곳이 없었다(종전: 2026.1.2. 이후 취득이면 「모름」 표지만). 이 행에만 전용 칸 `secondHomeCompareRightOrigin`(일반 취득 · 분양권·입주권으로 취득 · 상가·토지 출자 원조합원 · 모름) · `secondHomeCompareRightDate`(권리 취득일)를 연다. 노출 술어는 `secondHomeCompareQuestionOpen`(`lib/calc/second-home-compare-question.ts`) — ⑤(`HousesListSection` → `HouseEntrySecondHomeCompareBlock`)와 ④(`buildOtherHousesPayload`)가 같은 술어 · 같은 명부(양도일 현재 보유 행)를 쓴다. 조건: 경위 질문이 닫혔고, 이 행보다 먼저(2026.1.1. 이후) 취득한 인구감소지역 · 관심지역 후보(엔진과 같은 `populationDeclineLocationOf`)가 명부에 있다. 1세대1주택 판정 메뉴에는 열지 않는다.
  - 싣는 값은 위 표와 같은 규칙이다: 일반 취득 → 없음, 권리로 취득 + 권리 취득일 ≤ 행 취득일 → `supplyingRightAcquisitionDate`, 그 밖(날짜 없음 · 늦음 · 모름 · 미답) → `acquiredViaRightUnconfirmed`(상가 · 토지 출자 원조합원은 아래 A3F-2). ⑫⑭ · 엔진은 기존 필드를 다시 쓰고, 아래 A3F-1의 표지 `secondHomeCompareAnswerOnly`만 더한다. ⑧은 이 칸으로 막지 않는다(Q-24 (가)). normalize는 없다(optional).
  - §155① 경위 칸(`acquisitionOrigin` · `rightAcquisitionDate`)의 노출 술어와 값은 바꾸지 않았고 값을 나누지 않는다. 전용 칸이 닫히면(경위 질문이 열리거나 후보가 사라짐) 그 값은 싣지 않는다(SC-7 · SC-8). 맞바꾸기 처분표(`swap-selling-house.ts`)에 「세컨드홈 비교용 권리 취득 사실」로 더했다(양도 주택에 칸 없음).
  - 세액: 강남(2026-08-01 취득) + 삼척 후보 c(2026-03-01) + 삼척 p(2026-06-01) · 2028-09-18 양도 — p가 권리 2024-01-01이면 767,728,500 → 1,141,178,500, 일반 취득이면 767,728,500 그대로 · 「권리 취득일을 확인하세요」 고지 0건(SC-1 · SC-2).
  - (검증 지적 A3F-1) 전용 칸이 열린 행은 12호 비교에서 닫힌 경위 칸에 남은 종전 주택 취득일(`predecessorHouseAcquisitionDate` — 숨은 `self_rebuild` · `original_member_house`)을 읽지 않는다. ④가 전용 칸의 어느 답에나 `secondHomeCompareAnswerOnly`를 싣고(⑫ Zod · ⑭ route · 엔진 `HouseInfo`), 엔진 12호(`priorHoldingInSameSigungu`)는 그 행의 종전 주택 취득일을 비교 시작일에서 뺀다. §155① 경로(`replacement-house.ts`)가 읽는 `predecessorHouseAcquisitionDate`는 그대로 싣는다. 숨은 값이 있는 행에서 「일반 취득」 → 767,728,500 그대로(종전 1,141,178,500) · 판정 메뉴 주택 수 1(SC-10). 기존주택을 출자한 원조합원 · 기존주택을 재건축한 주택은 전용 칸의 「분양권·조합원입주권으로 취득(기존주택을 재건축한 주택 포함)」에 기존주택 취득일을 적는다(SC-11).
  - (검증 지적 A3F-2) 상가 · 토지 출자 원조합원은 전용 칸에서 따로 고른다(`member_non_house` · 날짜 칸은 관리처분계획 인가일). 열린 경위 칸(`original_member_non_house`)과 같이 인가일 + 「모름」을 싣는다 — 인가일이 후보보다 늦거나 비면 특례 유지 + 확인 필요 1건, 이르면 불성립(두 칸 결론 · 고지 같음 SC-12). 「분양권·조합원입주권」 안내에서 「원조합원은 관리처분계획 인가일」 문구를 뺐다.
- **(후속 정정 · A3-V4) 양도 주택이 비교 주택일 때.** 양도 행에 이미 실리는 원조합원 사실을 비교 시작일에 반영한다: 주택 출자(`originalMemberHouseAcquisitionDate`)는 기존주택 취득일(행 취득일 이하일 때만), 상가 · 토지 출자(`originalMemberNonHouse`)는 인가일(`originalMemberApprovalDate`)을 시작일로 보되 「모름」 표지도 함께 둔다(인가일을 권리 보유 시작으로 본 해석 미확인). 양도 주택을 분양권 · 승계 입주권으로 취득한 사실을 실을 필드가 없는 조합(주택 양도 자산의 분양권 · 승계 입주권 취득, 자가 재건축 양도 주택의 기존주택 취득일)은 새 칸을 만들지 않고 남은 한계로 둔다.
- (교차 검토) 근거 문언: 영 §167의3①12호 다목 2) · 라목 2)의 괄호 「취득 전에 조합원입주권 또는 분양권을 보유한 경우 그 권리를 통해 공급하는 주택을 포함한다」(원문 확인). 권리 취득일을 아는 행의 불성립(VR-1~3)은 이 문언이고, Q-24가 정한 것은 날짜 · 경위를 모르는 행뿐이다.
- (교차 검토) 표의 「상가 · 토지 출자 원조합원 → 관리처분계획 인가일」은 인가일을 그 권리의 취득일로 보는 읽기다. 원조합원이 종전 토지 · 상가를 취득한 날이 아니라 인가일을 「권리를 보유한」 시작으로 본 직접 해석은 확인하지 못했다(확인 필요). 인가일이 후보 취득일보다 뒤인데 종전 부동산 취득일은 앞인 시료에서 결론이 갈린다 — 그 시료는 특례 유지 + 확인 필요로 둔다.

**SR-41(Q-21 다) — 시행규칙 §82 안내**

- `components/calc/transfer/HouseEntryBasicInfoSection.tsx`: 준공일이나 「준공후미분양」을 적은 행에 고정 안내를 보인다. 양도 주택 칸(`SellingHouseSmallHouseFactsSection.tsx:165-168`)과 같은 상수를 쓴다. 요건을 묻는 칸은 만들지 않는다.
- `lib/tax-engine/multi-house-surcharge-count.ts:572-581`: 가·나목으로 뺀 행이 있으면 확인 필요 1건을 결과에 단다.
- 가목은 규칙 §82①, 나목은 §82②다.

### 4.3 14지점

| 지점 | `supplyingRightAcquisitionDate` · `acquiredViaRightUnconfirmed` |
|---|---|
| ①②③ 폼 | 새 칸 없음. 기존 `acquisitionOrigin` · `rightAcquisitionDate`에서 만든다 |
| ④ 변환 | `transfer-tax-api-houses.ts` 새 함수 |
| ⑤ 화면 | 기존 경위 질문(`HouseEntryEditor`) |
| ⑥ 사이드바 | 영향 없음 |
| ⑦ 결과 | 엔진 `warnings` |
| ⑧ 검증 | 기존 `newHouseOriginIssue`. 「모름」은 유효한 답이다 |
| ⑨⑩ enum · refine | 해당 없음 |
| ⑪ 취득일 fallback | 해당 없음 |
| ⑫ Zod 객체 | `transfer-tax-schema-sub.ts:246` 옆(`houseSchema`) |
| ⑬ body | 단건 · **다건** · 중과 판정 메뉴 |
| ⑭ route | `transfer-route-multi-house.ts`의 주택 행 매핑, `toOptionalDate` |
| 엔진 타입 | `types/multi-house-surcharge.types.ts` `HouseInfo` |

⑫⑬⑭가 빠지면 타입 검사가 잡지 못한다. route를 지나는 anchor로 확인한다.

### 4.4 새 anchor

SR-44 · 98 · 137의 공통 시료는 강남 주택(2014-11-01 취득, 3억 → 20억), 2026-09-18 양도다.

| 이름 | 비교 주택 · 후보 | 현재 | 기대 |
|---|---|---|---|
| VR-1 | 분양권 2024-01-01 취득 · 완공은 후보보다 늦음 | 582,598,500 | **1,141,178,500** |
| VR-2 | 승계 입주권 2024-01-01 | 582,598,500 | **1,141,178,500** |
| VR-3 | 주택 출자 원조합원 2010년 | 582,598,500 | **1,141,178,500** |
| VR-4 | 분양권 2026-04-01(후보보다 늦음) | 582,598,500 | 582,598,500 |
| VR-5 | 일반 취득 2026-06-01 | 582,598,500 | 582,598,500 |
| VR-6 | 경위 「모름」 | 582,598,500 | 582,598,500 + 확인 필요 |
| VR-7 | 일반 취득 2024-01-01 | 1,141,178,500 | 1,141,178,500 |
| VR-8 | VR-1을 다건으로 | 단건과 비교 | 단건과 같은 주택 수 |
| SD-1 | 같은 날 취득 | 1,327,903,500 · 단정 문구 | 1,327,903,500 · 확인 필요 문구 |
| SD-2 | 다음 날 취득 | 1,141,178,500 | 1,141,178,500 |
| AD-1 | 두 집 주소 있음 · 같은 시 | 1,327,903,500 | 1,327,903,500 |
| AD-2 | 후보 주소 없음 · 비교 주택은 삼척 | 1,141,178,500 | **1,327,903,500** + 확인 필요 |
| AD-3 | 후보 주소 없음 · 비교 주택은 부산 해운대 | 1,141,178,500 + 경고 | 1,141,178,500 · 경고 없음 |
| AD-4 | 비교 주택 주소 없음 · 「그 외 지방」 | 1,141,178,500 · 경고 0 | **1,327,903,500** + 확인 필요 |
| AD-5 | 비교 주택 주소 없음 · 「수도권·광역시·세종」 | 1,141,178,500 | 1,141,178,500 |
| AD-6 | AD-4에서 비교 주택이 1.9억 | 582,598,500 | **1,141,178,500** |
| AD-7 | 후보 말고 다른 주택 없음 · 후보 주소 없음 | 204,355,800 + 경고 | 204,355,800 · 경고 없음 |
| AD-8 | 비교 권리 주소 없음 · 「그 외 지방」 | 1,141,178,500 | **1,327,903,500** + 확인 필요 |

SR-46(12억, 2026-09-01) · SR-105(15억):

| 이름 | 입력 | 현재 | 기대 |
|---|---|---|---|
| TY-1 | 부산 영도구 · 토글만 | 436,161,000 | **512,886,000** · 고지 없음(라디오로도 대상이 아닌 곳) |
| TY-2 | 경북 구미시 · 토글만 | 436,161,000 | **512,886,000** + 확인 필요 |
| TY-3 | 구미시 · 토글 · 라목 선택 | 436,161,000 | 436,161,000 |
| TY-4 | 삼척시 6억 · 토글 · 라목 선택 | 750,486,000 | **640,761,000**(고시는 다목 · 9억) |
| TY-5 | 통영시 6억 · 토글 · 다목 선택 | 640,761,000 | **750,486,000**(고시는 라목 · 4억) |

SR-104(6억 → 12억. 12호가 서면 2주택 299,816,000, 서지 않으면 3주택 354,541,000):

| 이름 | 경계 안 | 경계 밖 |
|---|---|---|
| E12-1 | 준공 2024-01-10 | 2024-01-09 |
| E12-2 | 전용 60㎡ | 60.01㎡ |
| E12-3 | 취득가 6억 | 6억 1원 |
| E12-4 | 준공 후 미분양 7억 · 2026-02-27 취득 | 2026-02-26 취득 |
| E12-5 | 세컨드홈 2026-01-01 취득 | 2025-12-31 취득 |
| E12-6 | 준공 2027-12-31(2028-03-02 양도) | 2028-01-01 |
| E12-7 | 세컨드홈 · 2026-02-27 양도 | 2026-02-26 양도 |

- E12-1~6은 지금 코드에서 두 값이 모두 맞는다. E12-7은 한시 유예 기간이라 세액이 137,566,000으로 같다. 주택 수(2 · 3)로 단언한다.

### 4.5 뒤집히는 기존 테스트

| 테스트 | 까닭 | 할 일 |
|---|---|---|
| `multi-house-surcharge/same-sigungu.test.ts` C4 | 후보에 유형도 주소도 없다(SR-46) | 산입 + 확인 필요로 바꾼다. 유형을 채우고 비교 주택을 삼척에 둔 짝(AD-2)을 더한다 |
| 같은 파일 C5 | **모사에서는 뒤집히지 않았다.** 비교 주택이 `region: "capital"`이라 지역 구분만으로 삼척과 다름이 확정된다 | 비교 주택을 `non_capital`로 바꿔 산입 + 확인 필요로 뒤집고, 지금 시료는 예외 확인용으로 남긴다 |
| 같은 파일 C11 | 분양권 소재지가 없다(SR-137) | 산입 + 확인 필요로 바꾼다 |
| (교차 검토) 후보가 양도 주택인 12호 다 · 라목 anchor(`multi-house-surcharge-exclusion.ts:540` 경로) | 모사에서 따로 재지 않았다 | 구현할 때 먼저 돌려 뒤집히는지 본다(확인 필요) |
| `house-count-era-f11.anchor.test.ts` F11-C3 | 유형이 없는 fixture(SR-46) | `populationAreaType`을 채워 시행 시기 단언을 지킨다 |
| `special-exclusions.test.ts` MH-22 | 같음 | 같음(등록 요건이 없다는 단언을 지킨다) |
| `special-exclusion-p2.test.ts` 「등록·신청 없이 주택 수 제외」 | 같음 | 같음 |
| `api/transfer.route.multi-one-house-payload-b1.anchor.test.ts` B1-8 | 다건이 `originQuestionOpen`을 넘기지 않으면 실패한다 | **테스트를 고치지 않는다.** ⑬을 고쳐 통과시킨다 |

앞의 여섯 줄은 `__tests__/tax-engine/multi-house-surcharge/` 아래다. C5를 뺀 여섯 건이 모사에서 실패했다.

### 4.6 바뀌는 문구

| 위치 | 바꿀 문구(안) |
|---|---|
| 지역 유형 미확인 | 인구감소지역인지 인구감소관심지역인지 확인되지 않아 세컨드홈 특례를 적용하지 않았습니다. **주소 검색으로 소재지를 고르거나** 지역 유형을 고르세요 (소득세법 시행령 §167의3①12호 다·라목). — 후속 정정(A3-V8): 고시 판정은 법정동 코드로 하므로 주소 글자만으로는 판정되지 않는다. 양도 주택이면 「주택 selling」이 아니라 「양도 주택」으로 적는다. |
| 같은 날 취득 | 같은 날 취득한 같은 시·군·구 주택이 있습니다. 취득 전부터 보유했는지 확인이 필요합니다 — 특례를 적용하지 않고 주택 수에 넣었습니다. |
| 비교 주소 없음 | 취득 전부터 보유한 주택(조합원입주권·분양권 포함)이 같은 시·군·구에 있는지 주소가 없어 확인하지 못했습니다**(소재지 법정동 코드가 없는 주택: 양도 주택)**. 특례를 적용하지 않고 주택 수에 넣었습니다 — **주소 검색으로 소재지를 고르면** 다시 판정합니다. — 후속 정정(A3-V8): 코드가 없는 쪽(후보 자신 · 비교 주택 · 분양권 · 조합원입주권)을 밝힌다. |
| 목록 밖 주소 + 토글(§71의2 · 결정 16) | 주소(법정동코드)로는 취득 당시 인구감소지역·인구감소관심지역 목록에 없어 보유 주택 목록 ④에서 켠 「인구감소지역 소재 주택」 답을 쓰지 않았습니다 — 소재지는 고시 목록으로 판정합니다. |
| ④ 토글 안내(결정 2 · 16) | 주소 검색으로 소재지를 고르면 취득일 현재 고시 목록으로 정해지고, 목록에 없는 주소이면 켠 답은 두 판정 어디에도 쓰이지 않습니다. 주소가 없으면 이 답과 아래 지역 유형대로 판정합니다. |
| 권리 취득일 미확인 | 다른 보유 주택을 조합원입주권·분양권으로 취득했다면 권리 취득일이 비교 기준입니다. 권리 취득일을 확인하세요. |
| (교차 검토) 위 네 문구 공통 | 「확인 필요」 고지에는 근거 조문(소득세법 시행령 §167의3①12호 다목 2) · 라목 2))을 상수로 붙인다. 「같은 날 취득」 문구는 「취득 전」 문언에 같은 날이 드는지 정한 해석을 찾지 못했다는 사실만 적는다 |
| 명부 행 12호 안내 | 양도 주택 칸과 같은 §82 안내 |
| 결과 12호 고지 | 소형 신축 또는 준공 후 미분양으로 주택 수에서 뺀 주택이 있습니다. 사업주체와 맺은 최초 매매계약인지 등 소득세법 시행규칙 §82 요건을 확인하세요. |

### 4.7 착지 줄 수

| 파일 | 지금 | 예상 |
|---|---|---|
| `lib/tax-engine/multi-house-surcharge-12ho.ts` | 212 | 약 290 |
| `lib/tax-engine/multi-house-surcharge-count.ts` | 약 620 (A2 뒤) | 약 625 |
| `lib/calc/transfer-tax-api-houses.ts` | 약 557 (A1 뒤) | 약 585 |
| `lib/api/transfer-tax-schema-sub.ts` | 583 | 약 588 |
| `components/calc/transfer/HouseEntrySpecialExclusionSection.tsx` | 304 | 약 312 |
| `components/calc/transfer/HouseEntryBasicInfoSection.tsx` | 324 | 약 335 |

## 5. 결정이 정한 것과 결정 없이 하는 것

**결정이 정한 것**

| 결정 | 항목 | 답 |
|---|---|---|
| Q-5 | SR-06 | 권리 행의 답은 「소수지분」 · 「소유자로 봄」 둘. 미선택은 ⑧ · ⑫ 차단. 옛 이력은 다시 고른다 |
| Q-7 | SR-11 | (나) ⑤를 막고 계산기로 안내 |
| Q-20 | SR-40 | (가) 중과 유지 + 확인 필요 |
| Q-21 | SR-41 | (다) 고정 안내 + 결과 확인 필요 |
| Q-22 | SR-42 | (나) 안내문에 시행일과 넣지 말라는 말 |
| Q-23 | SR-43 | (나) 가액기준 지역이면 필수 |
| Q-24 | SR-44 | (가) 경위 미확인은 확인 필요만 |
| Q-25 | SR-45 | (가) 재고주택을 뺀 의제 + 정면 해석 없음 고지 |
| Q-26 | SR-46 | (나) 유형 미확인은 불성립 + 확인 필요 |
| Q-43 | SR-97 | (가) 배제 유지 + 확인 필요. 3주택 이상에도 적용 |
| Q-44 | SR-98 | (가) 불성립 유지, 문구만 변경 |
| Q-45 | SR-105 | (가) 고시 판정 우선, 라디오는 읽기 전용 |
| Q-53 | SR-137 | (가) 불성립 + 확인 필요, 다름이 확정되면 예외 |

**결정 없이 하는 것**: SR-09 · 10 · 62 · 63 · 99 · 100 · 101 · 102 · 103 · 104.

**이 계획서가 결정문을 읽은 방식.** 결과가 갈릴 수 있어 적어 둔다.

- Q-53은 「anchor C4·C5를 뒤집는다」면서 「지역 구분만으로 다름이 확정되면 예외」라고도 한다. C5의 지금 시료는 그 예외에 해당한다. 예외 문장을 따르고, C5는 시료를 바꿔 뒤집는다.
- 후보 주소가 없을 때 「비교 주택의 시·군·구가 지정 목록 밖이면 다름이 확정」으로 본 것도 같은 예외의 적용이다. 이 규칙이 없으면 양도 주택이 강남이어도 후보 주소가 없는 세대는 모두 산입된다.
- (교차 검토) Q-25는 질문문이 §155①·②만 적었고 답은 「13호·15호 판정」 전체를 말한다. ⑳ 의제(재고 1 + 카드)는 지금 125,796,000이고 넓히면 14,124,000이다 — 미결 질문 1.
- (교차 검토) Q-45의 「주소 자동 판정이 있으면」에 「코드는 있으나 목록에 없는 곳」이 드는지에 따라 TY-2 · TY-3이 갈린다(436,161,000 ↔ 512,886,000) — 미결 질문 2.
- Q-23의 필수 범위에서 이미 주택 수에서 빠지는 권리(2021.1.1. 전 분양권 · 공동상속 소수지분)는 뺐다. 값이 결론에 쓰이지 않는 칸을 요구하지 않는 주택 행의 규칙과 같다.

## 6. 다른 묶음과 겹치는 파일

이 문서를 쓸 때 있던 계획서는 B · C · E · F다. D는 아직 없어 대조하지 못했다.

- (교차 검토) 검토 시점에는 D도 있다. D는 `transfer-tax-api-houses.ts:264`와 `legal-codes/transfer-house.ts:241-256`을 「바꾸지 않는다 · 이미 있다」로만 인용한다. 겹치는 수정은 찾지 못했다.
- (교차 검토) 아래 표에서 빠진 겹침: 묶음 B가 `populationDeclineLocationExcluded`(호출처 `multi-house-surcharge-12ho.ts:156`)를 고친다. A3의 판정 순서 2 · 3이 같은 호출을 지나므로 나중 PR은 최신 master에서 TY-1~5를 다시 잰다.

| 파일 | 묶음 A | 다른 묶음 |
|---|---|---|
| `lib/tax-engine/multi-house-surcharge.ts` | A2(고지) | B1 · B3 · C1 · F1 · F2 |
| `lib/tax-engine/multi-house-surcharge-count.ts` | A2 · A3 | C1 |
| `lib/tax-engine/multi-house-surcharge-group-exclusion.ts` | A2(`:32` · `:85`) | B3(`:85`) · C1(`:35` · `:87`) |
| `lib/tax-engine/multi-house-surcharge-exclusion.ts` | A2(`:471-536`) | F3(`:284` · `:414`) |
| `lib/tax-engine/legal-codes/transfer-house.ts` | A1(라벨 분리) · A2(상수) | B1(주석) · B3(구역 주석) |
| `lib/tax-engine/transfer-tax-surcharge-house-set.ts` · `transfer-tax-judgment-steps.ts` · `transfer-tax-mixed-use-surcharge-judge.ts` · `transfer-tax-mixed-use-exemption.ts` | A2(재고 의제 표지) | C3(상속 제외 위의 혼인 의제 표지) |
| `lib/calc/transfer-tax-api-houses.ts` | A1 · A3 | C1 · F2 · F3 |
| `lib/calc/pre-designation-contract-scope.ts` | A1 | F3(부담부증여 제외) |
| `lib/calc/surcharge-simulation-input.ts` · `surcharge-simulation.ts` | A1 | F2(용도변경 문구 · 날짜) |
| `lib/api/transfer-tax-schema-sub.ts` · `transfer-tax-schema-household-refines.ts` | A2 · A3 | C1 · C2 · F2 |
| `lib/tax-engine/multi-house-surcharge-rate-facts.ts` | A1(`:33` · `:95` · `:126`) | E2(`:47` 인용 조문) |
| `lib/calc/transfer-tax-validate-step1.ts` | A2(`:288` 옆) | E1(`:382`) |
| `lib/tax-engine/multi-house-surcharge-12ho.ts` (교차 검토) | A3(`:138-212`) | B(`:156`이 부르는 소재지 제외 함수) |

- 같은 파일을 여는 PR은 앞의 것이 머지된 뒤 최신 master에서 시작한다. 줄 번호와 줄 수는 그때 다시 본다.
- **A2와 C3은 같은 길로 새 표지를 하나씩 보낸다.** 나중 PR은 먼저 들어간 배선 옆에 더한다. 겸용 파일의 분리(A2 커밋 5)는 먼저 여는 쪽이 한다.
- **A3과 F2는 같은 함수를 고친다**(`originalMemberRowFacts` 근처). F2의 새 표지(`originalMemberContributionUnspecified`)도 다건에서는 `originQuestionOpen`을 넘겨야 실린다. A3이 그 인자를 넘기므로 A3을 먼저 넣는 편이 안전하다.
- F3은 `LTHD_EXCLUSION_LABEL`을 새로 쓴다. A1이 먼저 들어가면 양도일로 고르는 함수를 쓴다.
- `CURRENT_LAW_REVISION_LEVEL`(`lib/tax-engine/data/amendment-2027-notice.ts:355`)은 올리지 않는다. 이 값은 2026.12.22. 공포 개정을 어디까지 반영했는지의 표지이고, 이 묶음은 새 개정을 계산에 더하지 않는다.

## 7. 남은 확인

**법령 · 해석**

- 분양권의 공동상속 소수지분(SR-06)은 준용 조문의 문언으로 같은 결론이다. 분양권을 직접 다룬 해석은 찾지 못했다.
- 재고주택을 뺀 §155 의제가 중과 배제로 이어지는지(SR-45), 권리만 2개 이상인 세대의 §167의4③4호(SR-40), 12호 주택이 따로 있는 10호(SR-97)는 정면으로 답한 해석이 없다. 셋 다 고지로 알린다.
- 2022.1.1. 전에 취득한 자율주택정비 · 소규모재개발 지위(SR-42)는 부칙 문언으로 판단했다. 확보한 회신(서면-2021-법규재산-0411, 재산세제과-1424)은 가로주택정비만 다룬다.
- 2028.1.1. 시행 §95는 아직 시행 전이다. 그 사이 다시 바뀔 수 있다.
- (교차 검토) 2028.1.1. 이후 분양권 · 승계 입주권 · 2016년 전 비사업용 토지 배제 라벨의 근거 조문은 확인하지 않았다. SR-63은 중과와 미등기 두 사유만 바꾼다.
- (교차 검토) 공동상속 소수지분 권리의 §89② 취급(영 §156의2⑥ 괄호 · ⑦3호)은 이 묶음 밖이다. CI anchor의 총액은 그 축의 지금 동작에 기댄다.
- (교차 검토) 상가 · 토지 출자 원조합원의 「권리 보유 시작일 = 관리처분계획 인가일」(SR-44)은 직접 해석을 확인하지 못했다.

**코드**

- 모사는 판정 부분만 덮었다. 새 라디오 · 안내 문구 같은 화면은 덮지 않았다. SR-41 · 42 · 62 · 63 · 99 · 100과 SR-11의 막힘은 모사하지 않았다.
- SR-62의 상속 × 중과, 멸실, 용도변경 구성은 재지 않았다.
- SR-63의 재개발 카드 · 재개발 상세명세서 · 신고서 표 · 겸용 카드는 이번에 바꾸지 않는다. 2028년 이후 양도분이면 그 화면에는 지금 문구가 남는다.
- SR-45에서 권리 · 재고주택 · §155 의제가 함께 있는 세대의 §89② 판정은 재지 않았다.
- (교차 검토) SR-45에서 겸용주택 × ⑳ × 재고주택은 재지 않았고 고치지 않는다. 겸용 ⑳은 재고를 비과세에도 반영하지 않는다(`transfer-tax-mixed-use-rental-residence.ts:57`).
- (교차 검토) SR-10으로 `housingPlusRightsOfForm`이 커질 때 장기거주 기본공제 질문(`long-residence-scope.ts:66`)이 닫히는 갈래의 세액은 재지 않았다(CARD-16).
- (교차 검토) SR-10의 시나리오 B 카드만 세대는 route 직접 호출로만 쟀다(⑧ 한 칸 미입력). 화면 경로 값은 구현할 때 잰다.
- (교차 검토) 모사 초안은 저장돼 있지 않아 `*.sim.txt`를 다시 만들 수 없다. 검토에서는 probe 01의 본문 주입 모사(SR-10)와 대리 시료(SR-06)로 기대값을 따로 확인했고, SR-44 · 46 · 98 · 105 · 137과 SR-45의 기대값은 계획서의 모사 출력을 읽어 대조하는 데 그쳤다. 구현 PR은 anchor를 먼저 넣어 기대값을 다시 확인한다.
- SR-44에서 상가 · 토지 출자 원조합원의 관리처분계획 인가일을 권리 취득일로 싣는 갈래는 모사와 다르다. 모사는 그 행을 늘 「확인 필요」로 보냈다. 구현할 때 anchor를 먼저 돌린다.
- SR-44로 다건에 `originalMember*`가 함께 실릴 때 다건 세액이 그대로인지는 구현할 때 확인한다. 읽는 곳은 기산일 판정(`multi-house-surcharge-holding-start.ts`)이다.
- 기존 테스트는 관련 파일만 골라 돌렸다(A1 초안 214개 파일, 세 PR 초안을 모두 얹은 상태로 379개 파일). 전체 테스트 · 타입 검사는 돌리지 않았다.

**화면 · E2E**

- 브라우저 확인은 하지 않았다. 구현 PR마다 폼 → 계산 → 결과와 요청 본문의 새 필드를 확인한다.
- E2E는 돌리지 않았다. 검색으로 본 바로는 권리 행을 「그 외 지방」으로 두고 가액 없이 계산기를 돌리는 spec이 없다. `one-house-judgment-89-2-reading-gate.spec.ts:38`이 그런 권리를 쓰지만 1주택 판정 메뉴라 SR-43의 대상이 아니다.
- 세컨드홈 E2E(`transfer-second-home-no-registration.spec.ts`)는 모든 행에 주소가 있어 SR-46 · 137의 대상이 아니다.
- 카드만 선언한 세대의 E2E(`rental-155-20-unmet-*.spec.ts` 등)는 SR-10으로 새 질문이 열릴 수 있다. A1 PR의 CI에서 확인한다.

## 8. probe

`probes/A/`에 있다. 다시 돌리려면 끝의 `.txt`를 떼고 `__tests__/`에 둔 뒤 `PLAN_A_OUT=<출력 폴더>/ npx vitest run <파일>`로 하나씩 돌린다.

| 파일 | 본 것 | 모사 |
|---|---|---|
| `__probe_planA_01_card.test.ts.txt` | SR-10 양도 주택 자신의 사실 | A1 |
| `__probe_planA_02_paths.test.ts.txt` | SR-10 경로별 · SR-09 겸용 | A1 |
| `__probe_planA_03_rights.test.ts.txt` | SR-06 · 40 · 43 · 97 · 102 | A1 + A2 + A3 |
| `__probe_planA_04_second.test.ts.txt` | SR-44 · 46 · 98 · 105 · 137 | A1 + A2 + A3 |
| `__probe_planA_05_misc.test.ts.txt` | SR-11 · 45 | A1 + A2 + A3 |
| `__probe_planA_06_extra.test.ts.txt` | SR-103 · 104 경계 · SR-11 넘기기 · SR-10 증여 · SR-137 추가 | A1 + A2 + A3 |
| `__probe_planA_x1_verify.test.ts.txt` (교차 검토) | SR-06 기대값 대리 확인 · SR-45의 ⑳ 갈래 | 없음(지금 코드) |
| `__probe_planA_x2_nh.test.ts.txt` (교차 검토) | SR-09 일반주택 대조 · 시나리오 B 차단 | 없음(지금 코드) |
| `__probe_planA_x3_phrp.test.ts.txt` (교차 검토) | SR-10 시나리오 B · ⑳ 성립 + 어린이집에 양도 행 주입 | 본문 주입 |

- (교차 검토) `x1`~`x3`은 앞 probe의 머리(도우미)를 그대로 쓴다. `x1`은 03, `x2`는 02, `x3`은 01의 머리다. 출력은 `x*_*.obs.txt`다.
- `NN_*.obs.txt`는 고치기 전, `NN_*.sim.txt`는 모사의 출력이다. 두 파일의 줄 이름은 같다. 모사 출력에도 「현재」라는 이름이 찍힌다.
