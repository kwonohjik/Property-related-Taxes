# 2004~2018 명의신탁 증여의제 §47② 10년 합산 — 엔진 설계

## Context

금번 증여가 2004.1.1.~2018.12.31. 의제분(§45의2)이고 동일인 10년 내 사전증여가 있으면 현재 ⑧·⑫가 계산을 막는다(#3907).
법령·판례·실제 처분·probe(P1~P6, Q1~Q2)는 [계획서](../../00-pm/gift-nominee-trust-prior-aggregation.plan.md)를 따르며 다시 조사하지 않았다.
UI 측은 [UI 설계](gift-nominee-trust-prior-aggregation.ui.design.md)이며, 그 §7 엔진 요청 E-1~E-6의 답은 아래 §6에 있다.

- **선행 조건**: `fix/gift-agg-excluded-card-label`(`PRT-aggexcl-card`, 미커밋)의 `nomineeEraBlockMessage`·`classes` 머지.
- **구현(2026-12-03)**: `3ef44d459`(master `28a025b5b` + 설계) 위. #3913·#3916·#3919 반영분에서 구현했다.
- **기준선**: 아래 file:line은 이 브랜치(`eceb9349c`) 기준. `origin/master`는 `ae0ef51d9`(#3913)로 2커밋 앞서며, #3913이 `gift-prior-aggregation.ts`·`gift-tax-form-validate.ts`·`gift-required-inputs.ts`를 바꿨다. 선행 브랜치는 master보다 9커밋 뒤라 `gift-tax-form-validate.ts` 충돌 가능 — Do는 둘 다 반영한 master에서 시작한다.

## 확정 결정

| ID | 결정 |
|---|---|
| E-1 | 신고의 **모든** 증여재산이 2004~2018 명의신탁이면 `calcGiftTax` 진입부에서 일반 스트림으로 보낸다. 비과세·채무·§53·§53의2는 0 |
| E-2 | 부칙 ④(1999.1.1. 전 증여 = 5년 창)를 `aggregatePriorGiftsForGift` 단일 헬퍼로 넣고 합산·R-6·사망 안분이 함께 쓴다 |
| E-3 | C4 판별 = **직전회차의 순증 과세표준 == 금번 합산 사전증여가액**. 작으면 공제 차단, 크면 누락 회차 차단. 새 입력 필드 없음 |
| E-4 | 차단은 `nomineeAggregationGate` 하나(객체 인자·전 키 필수, `{code,message,path}`). ⑧ step 2·step 3·동시증여 추가 건, ⑫가 같은 함수를 부른다 |
| E-5 | 혼합(C7)은 **사전증여 유무와 무관하게 차단**(Q-3 확정, 2026-12-03). 그 전제에서 `preAmendmentNominee` 분기 제거. 이 차단이 없으면 혼합·사전증여 없음에서 분기에 도달한다(probe: `true`). 계획 D-1의 「도달하지 않게 된다」는 단독 명의신탁에만 맞다 |

## ★ 케이스 인벤토리

테스트 파일: `__tests__/tax-engine/gift/nominee-trust-prior-aggregation.anchor.test.ts`(이하 NA). 비친족 = `donor:"other"`, 무신고 기준.

| # | 시나리오 | 근거 | anchor(원) | ID | 상태 |
|---|---|---|---|---|---|
| 1 | 판결 사례(1998~2003 4회차 + 2004.12.31. 2,035,688,512) | §47②·§58②·부칙 ④ | 과표 10,679,856,512 · 산출 4,879,928,256 · 공제 3,949,764,645 · **결정 930,163,611** | NA-1 | ☑ |
| 2 | C1 사전증여 없음, 2015.12.1. 275,625,000 | §55①1호 | 45,125,000(불변) | NA-2 | ☑ |
| 3 | C1 2,035,688,512 / 조부·신고 / 감정수수료 300만 | 〃 | 654,275,404 / 765,502,223 / 653,075,404(불변) | NA-3 | ☑ |
| 4 | C1 부·성년, 기사용 공제 공란 | §55①1호 | `totalDeduction` 0 | NA-4 | ☑ |
| 5 | C2 사전 명의신탁 2012 1억(과표 1억·산출 1천만) + 2015 275,625,000 | §47②·§58 | 과표 375,625,000 · 산출 65,125,000 · **결정 55,125,000** | NA-5 | ☑ |
| 6 | C3 사전 일반증여 공제 0(비친족 현금), 부 명의신탁 연쇄(공제 0) | 〃 | NA-5와 같은 산식 / 통과 | NA-6 | ☑ |
| 7 | C4 부→성년 1억(과표 5천만) | Q-1 | 차단(deducted) | NA-7 | ☑ |
| 8 | C4 drop-out 안의 공제: 2003.6.1. 8천만(과표 8천만) · 2012.6.1. 1억(과표 1.3억) · 금번 2014 | §58 | 차단(deducted) | NA-8 | ☑ |
| 9 | 누락 회차: 판결에서 1998 미입력 + 2003 과표 11,704,996,000 | §58② | 차단(exceeds) — 현행 산식은 결정 0 | NA-9 | ☑ |
| 10 | 짝: 1998 미입력 + 2003 과표 8,644,168,000(자기정합) | 〃 | 통과 · 1,017,844,256 | NA-10 | ☑ |
| 11 | C6 경계: (금번, 사전) = (2003-12-31, 1998-12-31) 합산 / (2004-01-01, 1998-12-31) 제외 / (2003-12-31, 1998-12-30) 제외 / (2008-12-31, 1999-01-01) 합산 | 부칙 ④ | `matchedPriorGifts` | NA-11 | ☑ |
| 12 | C7 명의신탁 3억 + 현금 3억 + 사전증여 있음 | — | 차단(mixed) | NA-12 | ☑ |
| 13 | C7 같은 구성, 사전증여 없음 | Q-3 | 차단(mixed). 현행 2분 100,000,000 ↔ 한 과세표준 120,000,000 | NA-13 | ☑ |
| 14 | C8 조특법 특례 동시(사전증여 유무 무관) | — | ⑧ step 3·⑫ 차단 | NA-14 | ☑ |
| 15 | 대납 gross-up(연대납세의무 OFF) / ON | 구 상증법 §4·§4의2 | 차단 / 통과 | NA-15 | ☑ |
| 16 | 사망 안분 단일 생존 회차: 부 2010.5.1. 5억(과표 5억·2013 사망) · 모 2012.5.1. 3억(과표 8억) · 금번 2015 모 10억 | 서일46014-11750 | 결정 292,500,000 | NA-16 | ☑ |
| 17 | 사망 안분 + drop-out 동시, 또는 합산 회차 2건 이상 | — | 차단(deceased) | NA-17 | ☑ |
| 18 | 동시증여: 형제 명의신탁 3억 + 기타친족 현금 1억 | §46① | 50,000,000 / 9,000,000(불변) | NA-18 | ☑ |
| 19 | C1 + 외국납부 1천만(국외분 = 전액)·신고 | §59 | **579,847,864**(현행 588,847,864 — 변경) | NA-19 | ☑ |
| 20 | C1 + `assumedDebtForGift` 1억 | §55①1호 | 654,275,404(불변) + 경고 | NA-20 | ☑ |
| 21 | ⑧: 부 명의신탁 + 조부 사전증여 + 기사용 공제 공란 | §55①1호 | #3913 게이트 미발동 | NA-21 | ☑ |
| 22 | C10 2003.12.31. 의제분 / C11 2019.1.1.(혼합 포함) | — | 계속 차단 / 합산배제 스트림 불변 | 기존 NT04·NTE-9 | ☑ |
| 23 | C5 일반증여 + 사전 2012 명의신탁(P6) | §47② | 10,000,000(불변) | NA-22 | ☑ |
| 24 | C9 일반증여 + 2019 이후 명의신탁 | §47① | 화면 안내만(판정 필드 없음) | UI | ☐ |

NA-1의 처분 본세는 930,163,602원이고 계산은 930,163,611원이다(9원 차이, 원인 미확인 — V-1). anchor는 계산값을 고정하고 주석에 남긴다.
NA-1은 2003 회차가 1998분을 합산했다는 가정(V-2)이고, 1998·2003 산출세액은 판결 가액에서 현행 율표로 역산한 값(1,070,414,000 / 5,392,498,000)이다.
수치 출처: 1·3·5·8(합산 헬퍼 값)·9·10·13·16·18·19·20은 일회용 probe(삭제함. D-1은 `isAggregationExcludedGift` 제거로, NA-1은 1998 증여일을 10년 밖으로 옮겨 모사). 2는 기존 NTE-9, 23은 계획서 P6. 4·6·7·11·12·13의 차단·14·15·17·21의 기대값은 설계값(구현 전 미실측).

## 법령 근거와 상수

- `GIFT.NOMINEE_TRUST_AGGREGATION_BEFORE_2019`(`legal-codes/inheritance-gift.ts:247`), `GIFT.TAX_BASE`(:84), `GIFT.AGGREGATION_SAME_PERSON`.
- 신규 `GIFT.AGGREGATION_PERIOD_BEFORE_1999 = "상증법 법률 제5582호 부칙 ④"`. 본문은 Do 착수 전 KoreanLaw MCP로 확인(2026-12-03): 부칙 <제5582호, 1998.12.28> ④(합산기간연장에 따른 경과조치)는 §13①·§14①3호·§47②·**§53①**의 합산기간을 함께 정하고, 시행 1999.1.1. 부칙은 조문 API 대상이 아니라 `coverage.ts` 「상증법 법률」(UNVERIFIABLE) 항목에 근거를 추가했다. 1998.4.1. 시행본 §47②는 5년.

## 엔진 input / result

Input 타입 변경 없음. Result에 `nomineeAggregationDetail?: NomineeAggregationDetail`. 타입 본문은 `gift-nominee-trust-era.ts`에 둔다. `types/inheritance-gift.types.ts`(791줄)가 더 커지므로 `GiftTaxInput`·`GiftTaxResult`를 `types/inheritance-gift-gift-tax.types.ts`로 분리하고 barrel이 re-export한다(498 / 315줄).

```ts
export interface NomineeAggregationDetail {   // 일반 스트림 모드에서만 설정(사전증여 0건 포함)
  aggregatedCount: number; aggregatedAmount: number; appraisalFee: number;
  latestComputedTax: number;                   // priorAggregation.totalComputedTax
  droppedComputedTax?: number;                 // R-6 탈락 회차 산출세액
  fiveYearExpired: { giftDate: string; giftAmount: number }[];
}
```

`PriorAggregationResult`에 echo 2개 추가(산식 불변): `droppedSubPrior?: PriorGift`(R-6이 고른 탈락 회차), `fiveYearExpired: PriorGift[]`(같은 그룹이고 10년 안이지만 부칙 ④로 빠진 회차). 한도·공제액은 기존 `priorGiftCreditDetail` 재사용.

## 1. D-1 분기 (E-1)

`lib/tax-engine/gift-nominee-trust-era.ts`:

```ts
/** 2004.1.1. ≤ giftDate < 2019.1.1. 이고, 재산이 1건 이상이며 전부 합산배제 표시 + nominee_trust */
export function isNomineeGeneralStreamFiling(giftItems: NomineeItem[], giftDate: string | Date): boolean;
```

`gift-tax.ts` 수정 지점:

| 위치 | 일반 스트림 모드에서 |
|---|---|
| :91-94 분리 | `aggExclItems = []`, `ordinaryGiftItems = input.giftItems` |
| :117-123 비과세 | 평가하지 않음(0). 입력이 있으면 경고 |
| :130-135 채무 | 0. 입력이 있으면 경고. §55①1호 과세표준은 명의신탁재산 금액에서 수수료만 뺀다 |
| :180-187 공제 | `calcGiftDeductions`를 부르지 않고 전 항목 0의 `GiftDeductionResult`(breakdown 1행 「증여재산공제 없음 §55①1호」). `donorRelation:"none"` 치환은 관계를 「비친족」이라고 거짓 표시하므로 쓰지 않는다 |
| :192-198 수수료 | 코드 변경 없음(`ordinaryGiftItems`가 명의신탁을 포함) |
| partialResult·breakdown | `nomineeAggregationDetail` echo. breakdown에 「§55①1호 증여재산공제 없음」, 합산 시 「§47② 합산(대법원 2018두47974)」 행(PDF 계산표가 breakdown을 그린다) |

§54 재해손실공제는 증여 엔진이 산출하지 않는다(`:521` 상수 0) — 추가 작업 없음. 조특법 특례 분기(`:80-81`)는 그대로 두고 ⑧·⑫가 막는다.

후속 단계 부작용 점검:

| 단계 | 판정 |
|---|---|
| §57 할증·40% 판정 | `grossGiftValue` 사용 — 사전증여 없으면 불변(765,502,223 일치). 있으면 기존 §57 한도 산식 |
| §45의5② 한도 | 명의신탁 이관 항목에는 `deemedGiftTaxCap`이 없어 `absent` |
| §71 농지·구 §41의2 이관 공제 | 해당 표시 항목 없음 — 무영향 |
| §59 외국납부 | 현행은 합산배제 스트림이 `foreignTaxPaid`를 빼고 일반 스트림 세액이 0이라 **공제가 사라진다**. 이동 후 적용(NA-19) |
| 별지10호·12/18행 표 | 일반 스트림 값이 채워진다(현행 0). `computePriorGiftAddition`은 채무 0 전제에서 ㉓ = 사전증여 합 |
| 결과 필드 | `aggregatedGiftValue`·`netCurrentGiftValue`가 0 → 가액. `aggregationExcludedDetail` 없음 |
| **동시증여** | `gift-simultaneous.ts:117-121` — `netCurrentGiftValue`가 생겨 명의신탁이 §46①2호 풀에 들어가고 상대 건 공제가 줄어든다(모사: 9,000,000 → 9,750,000). **피어가 일반 스트림 명의신탁이면 `taxableValue: 0`**(기존 filter로 제외) |
| **대납 gross-up** | `gift-tax-grossup.ts:79-80` — 현행 848,964,862 → 이동 후 1,115,688,511. 개정 전은 실제소유자(증여자)가 연대납세의무자(2004.1.1. 시행본 §4⑤ · 2015·2017 시행본)이므로 연대 OFF 대납은 **차단** |
| 감정평가수수료·분납·가산세 | 산식 불변(base = 결정세액) |
| 이력 → 사전증여 자동채움 | `prior-gift-lookup.ts:324` `giftAmount = grossGiftValue`, 과표·산출 = 합계 — 정합 |

`preAmendmentNominee`(E-5): C7 전면 차단이면 개정 전 명의신탁은 일반 스트림 또는 차단뿐이다. `gift-aggregation-excluded-stream.ts`의 필드·명칭 분기, `gift-tax.ts:559`·`gift-tax-two-stream.ts:548`, 결과 타입, 카드 분기를 제거한다. UI·API를 거치지 않는 엔진 직접 호출(특례·2004 전)은 「합산배제」 명칭이 된다. #3907 이후 저장된 이력(`preAmendmentNominee: true`)은 결과 카드로 다시 렌더되지 않는다 — 이력 열기는 `inputData`만 복원해 재계산한다(UI 설계 §4.3, 구현 단계 확인. 종전의 「합산배제 문구로 렌더된다」 서술은 틀렸다).

## 2. D-2 부칙 ④ (E-2)

```ts
/** 1999.1.1. 전 증여는 5년, 이후는 10년 (경계일 당일 포함) */
export function isWithinSec47Window(priorGiftDate: string, ref: Date): boolean;
```

`gift-prior-aggregation.ts` 적용 3곳:

1. 합산 대상: 기존 10년 cutoff·증여자 검사는 그대로 두고, `!isWithinSec47Window(g, current)`인 회차는 같은 그룹이면 `fiveYearExpired`에 담고 경고 후 `continue`, 다른 그룹이면 `otherGroupPriorGifts`에 담지 않는다. 사망 판정보다 앞이므로 `deceasedExcludedPriorGifts`·`belowThresholdExcludedAmount`에도 들어가지 않는다. 부칙 ④가 §53①의 합산기간도 정하므로 §53 후단 ⑧ 술어 3종(미달·타그룹 같은 호·사망)이 같은 창을 쓴다.
2. R-6 `droppedSubPrior`(`:242-253`): `!isWithinSec47Window(g, current) && isWithinSec47Window(g, 직전회차일)` && 직전회차보다 이전 && 같은 그룹.
3. 사망 안분 `deceasedDropped`(`:282-286`): `isWithinSec47Window(g, 직전회차일)`.

- 금번이 2004.1.1. 이후면 1999 전 증여는 **항상** 합산에서 빠진다(5년 전 ≥ 1999.1.1.). 5년 창이 실제로 합산에 남는 것은 2003.12.31.까지의 금번분과 직전회차 창이다.
- 판결 경로: 매칭 2000·2001·2003 → 직전회차 2003의 5년 창에 1998-12-31 포함, 2004 창에는 없음 → drop-out → ⑭ = 5,392,498,000 − 1,070,414,000 = 4,322,084,000, 분자 = 8,644,168,000, §58② 한도 3,949,764,645가 공제액.
- 사용자가 1998 회차를 지우면 R-6이 동작하지 않는다 → E-3의 exceeds 차단이 받는다.
- §57: `totalAdditionalSurcharge`는 매칭 회차 합, 한도 분자는 보정된 `priorAddedTaxBase`(`gift-tax.ts:248-273`). §71 ㉠은 `resolveMarginalPriorAggregation`(drop-out·사망 보정 뒤, 2026-12-22부터 — 그 전엔 보정 전 `priorAggregation.totalComputedTax`) — 명의신탁에는 무관.
- 적용 범위(Q-2 확정): **전 증여**, **별도 커밋**(1999~2008년 금번 일반증여 결과가 바뀐다). `__tests__/{tax-engine,calc,lib}`에서 `giftDate: "199x"` 리터럴 grep 0건(날짜 생성식까지는 확인 안 함). 1999 전 회차 중 5년이 지난 것의 공제는 §53 후단 한도에도 넣지 않는다(부칙 ④ — 경고 문구에 명시). 상속 §13은 범위 밖.

- 증여세 메뉴 밖 호출처: `lib/tax-engine/burdened-gift-gift-tax.ts:85`(양도세 화면 부담부증여의 증여분)가 `calcGiftTax`에 사전증여를 넘기므로 같은 5년 창이 적용된다(Q-2 범위).

## 3. V-3 C4 판별 (E-3)

`giftTaxBase`는 회차 누적 과표다. 후보 비교:

| 후보 | 과다 차단 | 과소 차단(틀린 값 통과) | 채택 |
|---|---|---|---|
| α 증여자 관계가 §53 `none`인지 | 친족의 명의신탁 연쇄(C2)를 전부 차단 | 누락 회차(NA-9) 통과 | ✕ |
| β 직전회차 과표 < 합산 가액 합(계획 후보) | — | NA-8: 합산 1억, 직전 과표 1.3억(5천만 공제받음)인데 통과. NA-9: 분자 > 합산 → 결정 0 통과 | ✕ |
| **γ 순증 과표 == 합산 가액 합** | 아래 목록 | 공제액과 누락액이 정확히 상쇄되는 입력 | ◎ |
| δ 회차별 「공제받은 금액」 신규 입력 | 새 칸 입력 부담 | NA-9는 여전히 통과 | ✕(Q-1이 (c)라 불필요) |

산식(`A` = 직전회차, `total` = `priorAggregation.totalAmount`):

| 상태 | gap |
|---|---|
| 매칭 0건 | 검사 없음 |
| drop-out·사망 없음 | `total − A.giftTaxBase` |
| drop-out(`B` = `droppedSubPrior`) | `total − (A.giftTaxBase − B.giftTaxBase)` |
| 사망 안분(합산 회차 1건, drop-out 아님) | `total + 사망제외분(deceasedAggregationDenominator − deceasedSurvivingPriorAmount) − A.giftTaxBase` |
| 사망 안분 + drop-out, 또는 합산 회차 2건 이상 | 차단(deceased) — 현 안분은 분자가 직전회차 가액뿐(`gift-prior-aggregation.ts:292`)이라 다건에 맞지 않고, 분기도 배타(`gift-tax.ts:248-260`) |

`gap > 0` → deducted, `gap < 0` → exceeds, 0 → 계산. 과표 미입력은 `missingPriorRoundInputs`가 이미 막으므로 여기서는 판정하지 않는다.
차이 방식이라 `B`보다 오래된 회차를 입력하지 않아도 상쇄된다. 판결: 11,704,996,000 − 3,060,828,000 = 8,644,168,000 = total(probe).

γ의 과다 차단(안전 방향): 직전회차에 감정평가수수료 공제 · 가액을 채무·비과세 차감 전으로 입력(이력 자동채움 `giftAmount = grossGiftValue`) · 직전회차 당시 1천만원 미만이라 가산되지 않은 더 오래된 회차 · 직전회차가 합산 없이 과세됨 · 50만원 미만 과표 0 · §71 농지 ㉯ 합산 회차 · 대납 가산 회차(⑤ > 가액 → C12).

## 4. 「분자 > 합산 과표 → 결정 0」 방지

원인: `priorAddedTaxBase`(직전 누적 과표) > 합산 과표면 `limit58`(`inheritance-gift-tax-credit.ts:483`)이 산출세액을 넘는다. 이 기능 범위에서는 **E-3의 exceeds 차단**으로 막는다 — 통과한 입력은 분자 = `total` ≤ 합산 과표다(drop-out·사망 경로의 분자는 `gift-tax.ts:240-247`의 비율값이라 원래 ≤). 엔진 클램프는 넣지 않는다(틀린 입력이 다른 틀린 값으로 바뀔 뿐). 직전 산출세액 과대 입력은 §58② 한도가 이미 자른다.
같은 결함이 일반증여에도 있다(범위 밖, probe: 부→성년 2024 1억, 2020 회차 가액 1억·과표 10억 → 결정 0).

## 5. 차단 단일 소스 (E-4)

```ts
export type NomineeGateCode = "C10" | "C7" | "C8" | "GROSSUP" | "DECEASED" | "C12" | "C4";
export function nomineeAggregationGate(args: {
  giftItems: NomineeItem[];                      // 부동산 + 주식 전부
  priorGifts: (Omit<PriorGift, "isHeir"> & { isHeir?: boolean })[];
  giftDate: string;
  donor: GiftDonorRelation;
  specialTreatment: "startup" | "family_business" | undefined;
  grossUp: boolean;                              // donorPaysGiftTax && donorHasJointLiability !== true
}): { code: NomineeGateCode; message: string; path: (string | number)[] } | undefined;
```

전 키 필수(optional 금지 — 호출부 누락을 TS가 잡게). 선행 브랜치의 `nomineeEraBlockMessage`와 `hasPreAmendmentNomineePriorConflict`·`PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE`는 이 함수로 대체하고 삭제.

| 순서 | 조건 | code · ⑫ path |
|---|---|---|
| 1 | 명의신탁 항목 & 2004.1.1. 전 (`PRE_2004_NOMINEE_TAX_MESSAGE` 유지) | C10 · `giftDate` |
| 2 | 개정 전 의제분이 아니거나 명의신탁 항목 없음 | 통과 |
| 3 | `isNomineeGeneralStreamFiling` 아님(혼합 — 다른 합산배제 분류와의 혼합 포함) | C7 · `giftItems` |
| 4 | 특례 선택 | C8 · `creditInput.specialTreatment` |
| 5 | `grossUp` | GROSSUP · `donorPaysGiftTax` |
| 6 | §47② 매칭 0건 | 통과(C1) |
| 7 | E-3 | DECEASED / C12(gap<0) / C4(gap>0) · `priorGiftsWithin10Years` |

문구는 UI 설계 §3 초안을 쓴다. 단 C4·C12의 `{x}`는 drop-out이면 「가장 최근 사전증여 회차의 과세표준 ⑤에서 합산기간이 지난 회차의 ⑤를 뺀 금액」(순증 과세표준)이고 `{y}`는 `total`이다. 사망 안분이면 `{y}`는 「합산 대상·사망 제외 증여재산가액 합계」(`total` + 사망제외분)다. 비교식은 §3의 gap이다 — 「직전 ⑤ 대 그 ⑤가 설명되는 행 합」으로 구현하면 탈락 회차만 공제받은 입력을 잘못 막는다.

호출부:

- ⑧ `gift-tax-form-validate.ts` step 2 **및 step 3** — 특례·대납은 step 3 입력이고 제출 시 현재 단계만 검사한다(`GiftTaxForm.tsx:123-136`). 호출은 `lib/calc/gift-required-inputs.ts` `giftNomineeBlockMessage(form, includeCreditInputs)`. step 2는 C8·GROSSUP을 판정하지 않는다(step 3에서만 고칠 수 있는 입력이라, step 2에서 막으면 「다음」으로 4단계에 갈 수 없다). step 3의 `simultaneousGiftForms` 각 건에도 호출(⑫는 `giftSubFormSchema`로 이미 적용 → 현재 UI 통과↔API 400 가능).
- ⑧ 인자: `[...form.giftItems, ...form.stockItems]`(④ `gift-api.ts:56`와 동일 — 부동산 목록만 넘기면 혼합을 단독으로 오판). `donorHasJointLiability`는 ④(`gift-api.ts:152`)와 같은 fallback.
- ⑧ `isNomineeGeneralStreamFiling`이면 §53 후단 게이트 3종(`belowThresholdPriorNeedsUsedDeduction`·`otherGroupSamePoolPriorNeedsUsedDeduction`(#3913)·`deceasedDonorPriorNeedsUsedDeduction`(#3916))을 건너뜀 — 공제가 없는 신고에 기사용 공제를 요구하지 않는다.
- ⑫ `inheritance-gift-required-refines.ts` `refineGiftRequiredInputs` — `GiftRequiredShape`에 `creditInput.specialTreatment`·`donorPaysGiftTax`·`donorHasJointLiability` 추가.

## 6. UI 설계 §7 요청에 대한 답

| 요청 | 답 |
|---|---|
| E-1 술어 | §1 `isNomineeGeneralStreamFiling`(빈 배열 false) |
| E-2 게이트 | §5. 인자에 `grossUp` 추가, code에 GROSSUP·DECEASED 추가 |
| E-3 echo | 요청 형태 채택(`nomineeAggregationDetail`) |
| E-4 breakdown | 채택. 부칙 ④ 제외는 warnings(전 증여, Q-2) · 창은 합산 헬퍼 안 |
| E-5 C1 불변 | 불변: 세대생략·신고, 감정수수료, 채무(0 강제), `result.taxBase`·`computedTax`, 동시증여(피어 제외 후). **달라짐: 외국납부(NA-19)**. 대납(연대 OFF)은 차단. 미성년 40%는 같은 `grossGiftValue` 경로(별도 probe 안 함) |
| E-6 제거 | 채택(Q-3 차단 전제) |

## 계산 알고리즘 요약

1. 특례면 2-스트림(명의신탁은 차단 대상). 2. `isNomineeGeneralStreamFiling` 판정. 3. 평가(비과세·채무 0). 4. §47② 합산(부칙 ④ 창). 5. 공제 0, 수수료만 차감, 50만원 하한. 6. §56·§57. 7. §58(R-6/사망 보정)·§59·§69. 8. 서식·echo.

## Silent fallback 후보

- 기사용 공제·혼인출산 공제·비과세·채무 입력: 적용하지 않고 경고(공제는 breakdown 행).
- `giftTaxBase` 공란: 자동 도출 금지(기존 ⑧·⑫ 차단 유지). 1999 전 회차 미입력: 추정 금지, exceeds로 차단.
- §6 경과분(2019.1.1.·2020.1.1. 의제): 판정 필드 없음 — 현행 처리 유지(C11).

## 14개 동기화 지점

| 지점 | 영향 |
|---|---|
| ①②③ 폼·initial·normalize / ④⑬ 변환·body / ⑨⑪⑭ | 변경 없음(새 입력 없음, route는 결과 통과) |
| ⑤ UI | UI 설계 §2(안내, 명의신탁 모드의 ⑤·⑦ 자동 추정 끄기) |
| ⑥ 사이드바 | 해당 없음(UI 설계 §5) |
| ⑦ 결과 | `nomineeAggregationDetail` 근거 카드(UI 설계 §4, `core-result` 안 — 새 인쇄 id 없음) |
| ⑧ validate | §5 |
| ⑩⑫ Zod | refine 인자 확장(새 입력 필드 없음) |

## 테스트 약속·커밋 순서

1. 부칙 ④(`isWithinSec47Window`) + NA-11 → `npm run test:gift`·`test:inheritance`.
2. E-1·E-3·E-4 + NA-1~10, 12~22. Pre-Do: NA-1·NA-8·NA-18 먼저.
3. UI·E2E(명의신탁 prefill → 사전증여 → 결과, 차단 문구).

갱신할 기존 테스트: `nominee-trust-era.anchor.test.ts` NTE-5(비친족·공제 0 → 비차단)·NTE-7·8(C4 fixture)·NTE-9의 2015 행(`aggregationExcludedDetail` 없음, 45,125,000 불변)·선행 브랜치 NT04의 호출 시그니처. 선행 브랜치의 E2E·`aggregation-excluded-card` 테스트는 2025 증여일이라 값은 불변(`preAmendmentNominee` prop 제거에 따른 타입만 확인). E1·E3는 뮤테이션(β로 치환 → NA-8 실패)으로 확인.

## 미결

| ID | 내용 |
|---|---|
| Q-1 | C4 과세표준 — **확정: 차단 유지** |
| Q-2 | 부칙 ④ — **확정: 전 증여 적용**(별도 커밋) |
| Q-3 | 혼합 신고 — **확정: 사전증여 유무와 무관하게 차단**. 다른 합산배제 분류와의 혼합까지 막는다. 2분 계산과 합산 계산 어느 쪽도 근거 미확인(NA-13) |
| Q-4 | 지난 회차 누락(C12) — **확정: 차단** |
| V-1·V-2 | 9원 차이 · 2003 회차의 1998분 합산 여부 |
| V-4 | 해소(2026-12-03): 부칙 상수·1999 전 회차 공제(부칙 ④ §53①) · 연대납부 조문(2004.1.1. 시행본 §4⑤, 2015·2017 시행본) |

## UI 통합 위임

⑤⑦⑧ 위젯·문구는 UI 시니어. 엔진 시니어는 헬퍼·차단 함수·result 타입·anchor를 먼저 처리한다.
