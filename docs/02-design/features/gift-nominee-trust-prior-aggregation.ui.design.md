# 2004~2018년 명의신탁 증여의제 §47② 합산 — UI 설계

- 계획: `docs/00-pm/gift-nominee-trust-prior-aggregation.plan.md` (법령·판례·C1~C11·D-1~D-5는 그 문서)
- 전제: `fix/gift-agg-excluded-card-label`(2004.1.1. 전 차단 `nomineeEraBlockMessage`, `classes` 호별 문구) 머지 후
- 줄번호: 설계 브랜치 HEAD(`eceb9349c`) 기준. `origin/master` 기준은 「master:」로 표시
- 대상 판정 「명의신탁 일반 스트림」 = 증여일 2004.1.1.~2018.12.31. · `[...giftItems, ...stockItems]`가 전부 명의신탁(§55①1호) 항목

## 0. 확정 결정

| ID | 결정 |
|---|---|
| U-1 | 신규 폼 필드 0. 맥락은 `giftItems`·`stockItems`·`giftDate`에서 파생(store 저장·useEffect 미러링 없음) |
| U-2 | 명의신탁 일반 스트림에서는 사전증여 ⑤·⑦ **자동 추정 입력을 끈다** |
| U-3 | 사전증여 ⑤·⑦에 「누적 과세표준」 안내를 증여세 모드 공통 hint로 추가 |
| U-4 | 차단 술어·문구는 ⑧·⑫ 단일 함수. ⑧은 step 2(비과세·합산)와 step 3(계산 직전) **둘 다** 호출 |
| U-5 | 명의신탁 일반 스트림에서는 §53 후단 ⑧ 게이트 2종을 건너뛴다 |
| U-6 | 결과에 `NomineeAggregationBasisCard` 신설, `PrintSection id="core-result"` 안에 둔다(새 인쇄 id 없음) |
| U-7 | `AggregationExcludedCard`의 `preAmendmentNominee` 분기 제거(§4.3 근거, §8 Q-U1 차단이 전제) |

### 계획서와 다른 판단

1. **C7은 사전증여가 없어도 차단한다(Q-U1 확정).** 일회용 probe(2015.12.1. · 명의신탁 275,625,000 + 같은 증여자 현금 1억 · 비친족): 현행 두 스트림 55,125,000 / 한 스트림 375,625,000이면 65,125,000. 누진세율이 갈려 10,000,000 낮게 나온다. 또 `preAmendmentNominee`가 true로 나와 일반분이 섞인 신고에 「2019.1.1. 전 명의신탁」 카드가 뜬다.
2. **C12 신설(Q-U2 확정: 차단).** 합산기간이 지난 회차를 행으로 넣지 않고 누적 과세표준만 옮기면 계획 §3 P2처럼 세액이 0이 된다. 안내만으로는 못 막는다.
3. **자동 추정이 C4·누적값과 충돌한다.** `GiftRowEditor.tsx:133-146`은 가액·증여자 입력 시 §53 공제를 뺀 단건 ⑤·⑦(`lib/calc/prior-gift-auto-tax.ts:114`)를 store에 쓴다. 현행 세율·단건 기준이라 이 맥락에서는 틀린 값이다.
4. **§53 후단 게이트 모순.** `gift-tax-form-validate.ts` master:587·601은 1천만원 미달·같은 §53 호 사전증여가 있으면 「10년 내 기사용 공제」를 요구한다. 공제가 0인 이 신고에는 의미가 없다(probe: 미달 500만원에서 차단 확인. 같은 호 게이트는 HEAD에 없어 master 코드 확인만).
5. **C7 판정은 `stockItems`를 포함해야 한다.** 현행 ⑧ 호출은 `form.giftItems`만 넘긴다(`:522`). ⑫는 합친 배열을 받는다(`lib/calc/gift-api.ts:56·118`) → 넓히지 않으면 UI 통과 ↔ API 400.

## 1. 사용자 시나리오

| 단계 | 사용자 행동 | 화면 |
|---|---|---|
| 의제 계산 | `/calc/gift-deemed` → 명의신탁 → 의제일·가액 → 계산 | 변경 없음(개정 전 문구는 `nominee-trust.ts` `liabilityText`) |
| 이관 | `deemed-to-wizard` | 증여일 = 의제일, 증여자 = 미선택, 항목 1건(`isAggregationExcludedGift`·`nominee_trust`) — `lib/calc/gift-deemed-prefill.ts` 일반 분기 |
| 1 증여 정보 | 증여자 선택(실제소유자와의 관계) | 신규 안내 §2.1 |
| 2 증여재산 | 확인(다른 재산 추가 시 C7) | 변경 없음 |
| 3 비과세·합산 | 같은 실제소유자의 사전증여 입력 | §2.2~2.4 |
| 4 공제·세액공제 | 신고 상태 선택 → 계산 | 신규 안내 §2.5 |
| 결과 | 별지10호 ㉓·㉚·㊳, 근거 카드 | §4 |

## 2. 입력 UI (⑤)

### 2.1 증여 정보 — `gift-tax-form-shared.tsx` 증여자 카드(`:349` select 아래)

명의신탁 일반 스트림일 때만 `<ToneCard tone="violet">` · `data-testid="gift-nominee-donor-notice"`.

> 명의신탁 증여의제에서 증여자는 실제소유자, 수증자는 명의자입니다. 명의자를 기준으로 실제소유자와의 관계를 고르세요. 증여재산공제는 적용되지 않지만, 관계는 사전증여 합산(§47②)과 세대생략 할증(§57) 판정에 쓰입니다.

### 2.2 `PriorGiftInput` — 합산 대상 안내

Prop 추가 `nomineeAggregation?: boolean`. `Step2`(`:538`)가 엔진 술어(§7 E-1)로 파생해 전달한다. `SimultaneousGiftCard`·상속세 호출부는 전달하지 않는다.

**(a) 증여세 모드 공통** — `CollapsibleHintCard tone="slate"` · `data-testid="gift-prior-nominee-scope-hint"`
- summary: `명의신탁 증여의제를 사전증여로 넣는 경우 — 2019.1.1. 이후 의제분은 입력하지 않습니다`
- 본문(C5): `2004.1.1.~2018.12.31. 의제분 명의신탁은 합산배제증여재산이 아니므로, 같은 실제소유자로부터 10년 내 받은 것이면 사전증여로 입력합니다(§47② · 대법원 2019.6.13. 2018두47974).`
- 본문(C9): `2019.1.1. 이후 의제분은 합산배제증여재산이라 입력하지 않습니다(§47① · §47② 단서). 다만 2019.1.1. 전에 소유권을 취득하고 명의개서를 하지 않아 이후에 의제된 분은 종전 규정을 따릅니다(2018.12.31. 개정 부칙 §6).`
- 이력 조회 모달이 합산배제 이력을 거르지 않으므로(§8 범위 밖 1) 본문에 `이력에서 조회로 불러온 행도 같은 기준으로 확인하세요.`를 덧붙인다.

**(b) `nomineeAggregation`일 때** — 접지 않는 `<ToneCard tone="sky" title="명의신탁 증여의제 합산 — 입력 방법">` · `data-testid="gift-nominee-prior-guide"`
1. 같은 실제소유자로부터 10년 내 받은 증여만 입력합니다(§47② 동일인 — 직계존속이면 그 배우자 포함). 관계 선택이 같아도 동일인이 아니면 넣지 않습니다. (엔진의 동일인 판정은 관계 그룹이라 「타인」은 한 묶음이 된다 — `gift-prior-aggregation.ts` `getDonorGroup`. 구현에서 정정: 종전 초안 「다른 사람이면」은 §47② 괄호의 배우자 포함과 어긋난다)
2. 가장 최근 회차의 과세표준 ⑤·산출세액 ⑦은 그 회차 신고서·결정 내역의 **합산 후 누적 금액**입니다.
3. 그 회차가 합산한 더 이전 증여는, 지금 합산기간(10년, 1999.1.1. 전 증여분은 5년)이 지났더라도 각각 행으로 남깁니다.
4. 증여재산공제 등을 적용받은 회차가 있으면 이 합산 계산은 지원하지 않습니다.
5. ⑤·⑦은 자동으로 채우지 않습니다.

### 2.3 사전증여 행(`prior-gift/GiftRowEditor.tsx`)

| 항목 | 내용 | 조건 |
|---|---|---|
| ⑤ hint | `그 회차 신고서·결정 내역의 과세표준입니다. 그 회차가 더 이전 증여를 합산했으면 합산 후 누적 금액이며, 그 회차분만의 금액이 아닙니다.` | 증여세 모드 |
| ⑦ hint | `위 과세표준에 대한 산출세액입니다(세대생략 할증·세액공제 반영 전). 납부한 세액이 아닙니다.` | 증여세 모드 |
| 증여재산가액 hint | `그 회차에 증여(의제)받은 가액만 입력합니다. 누적 금액이 아닙니다.` | `nomineeAggregation` |
| 자동 추정 | `computeBaseTaxPatch` 게이트에 `nomineeAggregation` 추가 → `{}` | `nomineeAggregation` |
| 1999 전 안내 | `<ToneCard tone="amber">` · `gift-prior-pre1999-notice` | 증여세 모드 · 행 증여일(10자리) < `1999-01-01` |

1999 전 안내 문구(C6):
> 1999.1.1. 전 증여분은 §47② 합산과 §53① 증여재산공제 한도의 합산기간이 모두 종전 5년입니다(법률 제5582호 부칙 ④). 5년이 지났어도 가장 최근 회차가 이 증여를 합산했다면 행을 지우지 마세요. 그 회차 산출세액에서 이 행의 산출세액을 빼는 데 씁니다.

- 이 행도 ⑤·⑦ 필수다(`lib/calc/gift-required-inputs.ts` `missingPriorRoundInputs`는 날짜를 보지 않는다).
- 기존 행의 추정값은 자동 삭제하지 않는다(사용자 입력 보존). 공제가 빠진 값은 C4가 잡는다.
- 파일 크기: 743줄 → 682줄. `prior-gift/GiftRowGiftAmounts.tsx`(130줄)에 1999 전 안내·`⑤·⑦ + §71` 블록·세대생략 §57+⑫ 블록을 옮겼다(⑤·⑦ + §71만으로는 ≤700에 못 미쳤다). ⑤·⑦ 추정 상태(`userTouchedBaseTax`·patch)는 Editor에 남긴다. 1999 전 안내의 경계값은 엔진 `TEN_YEAR_PERIOD_FROM`(export)을 쓴다.
- §2.1·2.2·2.5 안내 4종은 `gift/NomineeAggregationNotices.tsx`에 모았다.
- ⑤·⑦ `CurrencyInput`에 `data-testid` `gift-prior-tax-base`·`gift-prior-computed-tax` 부여.

### 2.4 부표·합산 요약

이력에서 사전증여 조회(`lib/calc/prior-gift-lookup.ts` `filterPriorGiftCandidates`)는 합산기간 판정을 엔진 `isWithinSec47Window`로 한다. 10년 이내지만 부칙 ④ 5년을 지난 1999.1.1. 전 이력은 사유 `exceed_5y_pre1999`(「1999.1.1. 전 증여분 — 합산기간 5년 초과」)로 빠지고, 모달 필터 요약에 「1999.1.1. 전 증여분은 5년 이내」를 덧붙인다(10년 창이 1999.1.1. 앞에 걸칠 때만). 상속세 §13 조회(`filterInheritancePriorGiftCandidates`)는 바꾸지 않는다.

`PriorGiftTableView`·`AggregationSummary`는 바꾸지 않는다. 증여세 모드 요약의 「증여가액 총합」은 입력 전 행의 합이며 합산액이 아니다(현행). 합산 제외는 결과의 근거 카드와 주의 사항에서 보인다.

### 2.5 공제·세액공제 — `Step3`(`gift-tax-form-shared.tsx:572`)

명의신탁 일반 스트림일 때 체크리스트 위 `<ToneCard tone="amber">` · `gift-nominee-deduction-notice`.
> 명의신탁 증여의제의 과세표준에는 증여재산공제(§53), 혼인·출산 증여재산공제(§53의2), 재해손실공제(§54)가 적용되지 않습니다(§55①1호). 해당 칸에 입력해도 계산에 반영되지 않습니다.

칩은 숨기지 않는다(`lib/calc/gift-credit-checklist.ts`의 「값이 있으면 항상 노출」 원칙). 「조특법 과세특례」 선택 시 C8이 계산을 막는다.

## 3. ⑧ validation · ⑫ 정합

단일 함수 `nomineeAggregationGate`(엔진 설계 §5)가 `{ code, message, path } | undefined`를 반환한다. ⑧은 `message`, ⑫(`inheritance-gift-required-refines.ts`)는 `path`+`message`. 판정 순서 C10 → C7 → C8 → GROSSUP → DECEASED/C12/C4.

| code | 조건 | 문구 초안 | ⑫ path |
|---|---|---|---|
| C10 | 명의신탁 항목 · 증여일 < 2004.1.1. | 선행 변경의 `PRE_2004_NOMINEE_TAX_MESSAGE` 유지 | `giftDate` |
| C7 | 2004~2018 · 명의신탁 항목 + 그 밖의 항목 | `2004.1.1.~2018.12.31. 의제분 명의신탁 증여의제를 다른 증여재산과 한 신고로 계산하는 것은 지원하지 않습니다. 「증여재산」 단계에 명의신탁 항목만 남기세요.` | `giftItems` |
| C8 | 명의신탁 일반 스트림 · 과세특례 선택 | `2004.1.1.~2018.12.31. 의제분 명의신탁 증여의제와 조특법 과세특례(§30의5·§30의6)를 함께 계산하는 것은 지원하지 않습니다. 「공제·세액공제」 단계에서 과세특례를 해제하세요.` | `creditInput.specialTreatment` |
| C12 | 순증 과세표준 > 합산 대상 가액 합(gap<0, 엔진 설계 §3) | `가장 최근 사전증여 회차의 과세표준 ⑤ {x}원이 합산 대상 증여재산가액 합계 {y}원보다 큽니다. 그 과세표준에 포함된 더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 추가하세요. (§58)` | `priorGiftsWithin10Years` |
| C4 | 순증 과세표준 < 합산 대상 가액 합(gap>0) | `가장 최근 사전증여 회차의 과세표준 ⑤ {x}원이 합산 대상 증여재산가액 합계 {y}원보다 작습니다. 증여재산공제 등을 적용받은 회차가 있는 명의신탁 합산 계산은 지원하지 않습니다(§55①1호 · §58). ⑤를 잘못 옮겼다면 합산 후 누적 과세표준으로 고치세요.` | `priorGiftsWithin10Years` |
| GROSSUP | 명의신탁 일반 스트림 · 증여세 대납(연대납세의무 OFF) | `2019.1.1. 전 의제분 명의신탁은 실제소유자가 연대납세의무자입니다. 대납 가산 계산은 지원하지 않습니다.` (연대납세의무 조문은 2004.1.1.·2015·2017 시행본 확인) | `donorPaysGiftTax` |
| DECEASED | 증여자 사망 안분 + 합산기간 경과 회차가 함께 있거나 합산 회차 2건 이상 | `사망한 증여자의 증여가 섞인 이 합산 계산은 지원하지 않습니다.` | `priorGiftsWithin10Years` |

- 금액은 `toLocaleString("ko-KR")`. 문구는 관찰한 사실(⑤와 합계의 대소)을 말하고 원인을 단정하지 않는다.
- C4·C12 비교식은 엔진 설계 §3의 gap(순증 과세표준 − 합산 대상 가액 합)이다. 합산기간이 지난 회차(drop-out)가 있으면 `{x}` = 직전 회차 ⑤ − 지난 회차 ⑤. 「직전 ⑤ 대 설명 행 합」으로 구현하면 지난 회차만 공제받은 입력을 잘못 판정한다. 과다 차단(안전 방향) 목록도 엔진 설계 §3.
- 1999 전 행을 올바로 넣은 계획 §2 사례는 통과해야 한다(2003 회차 ⑤ 11,704,996,000 = 2000~2003 가액 8,644,168,000 + 1998 가액 3,060,828,000).
- 호출 위치: `step === 2`의 현행 `:522` 블록과 `step === 3` 선두(`stockValuationGateError` 재검사 `:529` 옆). 단계 표시줄로 되돌아가 고치면 step 2가 다시 돌지 않고, C8은 step 3에서 고른다.
- C1·C2·C3은 통과. C11(2019.1.1. 이후)·C5는 불변.
- §53 후단 게이트 3종(미달·타그룹·사망)은 `!isNomineeGeneralStreamFiling(...)`일 때만. ⑧ 전용이라 ⑫ 변경 없음.
- 구현됨(엔진 커밋): `giftNomineeBlockMessage` — step 2는 C8·GROSSUP 미판정, step 3·동시증여 추가 건은 전부 판정.
- C9는 차단하지 않는다(행만으로 명의신탁 여부를 알 수 없다). 안내 위치는 §2.2(a).
- `PRE_AMENDMENT_NOMINEE_PRIOR_MESSAGE`·`hasPreAmendmentNomineePriorConflict`는 제거(엔진). `gift-tax-form-validate.ts`는 master 726줄 + 선행분이므로 조건은 `lib/` 함수에 두고 호출만 추가한다. 750을 넘으면 step 2 사전증여 블록을 `gift-tax-form-validate-items.ts`로 옮긴다.

## 4. 결과 화면 (⑦)

### 4.1 2004~2018 명의신탁의 화면 변화

| 위치 | 현행 | 변경 후 |
|---|---|---|
| 핵심 결과 | 합산 결과값 | C1은 수치 불변(계획 §3 Q1·Q2), C2·C3은 계산 |
| 별지10호 | 일반 스트림만 → 명의신탁분 미반영 | ⑰·㉓·㉔·㉚·㉜·㊳ 반영, ㉕~㉘ = 0 |
| 합산배제 카드(`GiftTaxResultView.tsx:345-349`) | 표시 | 없음(`aggregationExcludedDetail` 미설정) |
| 인쇄 선택 `aggregation-excluded` | 노출 | 자동 비노출(`gift-available-print-ids.ts:47`) |
| 평가 산출근거·부표1 | `valuationResults`에 명의신탁 항목 없음 | 항목 포함. 부표1 선택 항목 노출 |
| 부표1 A24 사전증여 행(화면·PDF) | — | `GiftTaxValuationFormTable.tsx:159-162`가 `aggregatePriorGiftsForGift`를 쓰므로 5년 제외 행이 자동으로 빠진다(코드 수정 없음, E2E·anchor로 확인) |
| 세액공제 카드 | — | `priorGiftCreditDetail` 있으면 §58 안분 산식 표시 |

### 4.2 `results/NomineeAggregationBasisCard.tsx` (신규)

- 노출: `result.nomineeAggregationDetail`(§7 E-3) 존재. `<ToneCard tone="sky">` · `data-testid="nominee-aggregation-basis"`
- 위치: `core-result` PrintSection 안, 헤드라인 카드 바로 아래 → 인쇄에 함께 나간다.
- 제목: `명의신탁 증여의제 (2019.1.1. 전 의제분) — 일반 증여재산으로 계산`
- 금액은 `font-mono tabular-nums whitespace-nowrap`.

| 행 | testid | 문구·산식 |
|---|---|---|
| 과세표준 | `nominee-basis-taxbase` | `과세표준 = 명의신탁재산의 금액 + 가산한 증여재산가액 − 감정평가수수료` + 값. 0인 항은 생략 |
| 공제 0 | `nominee-basis-no-deduction` | `증여재산공제·혼인·출산 증여재산공제·재해손실공제: 0원 — 명의신탁재산의 금액이 과세표준입니다(§55①1호).` |
| 합산 | `nominee-basis-aggregated` | 있음: `같은 증여자의 10년 내 증여 {n}건 {금액}을 가산했습니다(§47②).` 없음: `합산 대상 사전증여가 없습니다.` |
| 5년 제외 | `nominee-basis-five-year` | 행마다 `{증여일} {가액}: 1999.1.1. 전 증여분으로 합산기간 5년이 지나 가산하지 않았습니다(법률 제5582호 부칙 ④).` |
| 공제 산식 | `nominee-basis-credit` | `공제 대상 산출세액 = 가장 최근 회차 산출세액 − 합산기간이 지난 회차 산출세액` (차감 있을 때) / `가산한 증여재산의 산출세액 공제 = 공제 대상 산출세액과 한도 중 작은 금액 · 한도 = 산출세액 × 가산한 증여재산의 과세표준 ÷ 합산 과세표준`(§58). 증여자 사망 안분이면 `공제 대상 산출세액 = 가장 최근 회차 산출세액 × 생존 증여자분 가액 / 부·모 합산 증여재산가액`을 함께 보인다. 나눗셈은 `Frac` 분수 표기(리터럴 `÷` 게이트) |
| 50만원 미만 | (`nominee-basis-taxbase` 안) | 식의 값이 양수인데 과세표준이 0이면 `50만원 미만이라 과세표준은 0원입니다(§55).` |
| 근거 | `nominee-basis-authority` | `합산배제증여재산 편입은 2019.1.1. 이후 의제분부터입니다. 그 전 의제분의 10년 내 재차 증여에는 §47②를 적용합니다(대법원 2019.6.13. 2018두47974).` |

`LawArticleModal`은 §47·§55·§58을 각각 단다(판례 병기 상수를 배지에 통째로 넣지 않는다). 모달은 현행 본문이므로 카드 각주 `조문 링크는 현행 본문입니다.`를 둔다.

### 4.3 합산배제 카드 정리 · 저장 이력

- 증여세 이력 열기는 `inputData`만 sessionStorage로 마법사에 복원하고 재계산한다(`lib/calc/history-resume-entry.ts:66-71`). `app/` 아래에 저장 `resultData`로 증여세 결과뷰를 그리는 경로는 grep에서 나오지 않았다 → `preAmendmentNominee` 분기·prop·결과 타입 필드를 제거해도 저장 이력 표시에 영향 없음.
- 구현 단계 확인(엔진 설계 §1의 「저장 이력을 다시 열면 합산배제 문구로 렌더」 주장 검증): `GiftTaxResultView` 렌더처는 `components/calc/GiftTaxForm.tsx:336` 한 곳이고, 그 `result`(`:61`)는 API 응답(`:183`) 아니면 null이다. 이력 열기는 `inputData`만 넘기고(`lib/calc/history-resume-entry.ts:68`) 마법사가 입력만 복원한다(`GiftTaxForm.tsx:77`). `components/history/HistoryDetailDrawer.tsx:142-149`는 합계 숫자만 보인다. **저장 `resultData`로 카드를 그리는 경로는 없다 — 코드 수정 없음.**
- 이력 목록 세액은 저장값 그대로다. 다시 계산하면 C1은 같은 세액에 화면 구성만 §4.1처럼 바뀐다. 예외: 외국납부세액이 있는 건은 공제가 적용되어 세액이 달라지고(엔진 설계 NA-19), 대납(연대 OFF)은 차단된다.
- 차단돼 있던 임시저장(2004~2018 + 사전증여)은 C2·C3이면 계산된다. 예전에 추정 ⑤·⑦이 저장된 행은 C4가 잡는다.
- 이력 → 사전증여 가져오기는 `result.taxBase`·`computedTax`·`grossGiftValue`를 쓴다(`lib/calc/prior-gift-lookup.ts:324-329`). 명의신탁 단독 건은 개편 전후 값이 같을 것으로 보이나 E-5 anchor로 확인한다.
- PDF 계산표는 `result.breakdown`을 그린다(`lib/pdf/ResultPdfDocument.tsx:477-478`) → 근거 문구는 엔진 breakdown에도 필요(E-4).

## 5. ⑥ 사이드바 · 동기화 지점

증여세 마법사에는 `WizardSidebar` 사용처가 없다(`GiftTaxForm.tsx`·`gift-tax-form-shared.tsx`·`app/calc/gift-tax` grep 0건) → ⑥ 해당 없음.

| # | 지점 | 담당 | 변경 |
|---|---|---|---|
| ①②③ | FormState·initial·normalize | — | 없음(U-1) |
| ④ | `gift-api.ts` | — | 없음(항목 플래그·`priorGifts` 기전송) |
| ⑤ | §2.1~2.5 | UI | `gift-tax-form-shared.tsx`, `PriorGiftInput.tsx`, `prior-gift/GiftRowEditor.tsx`+`GiftRowGiftAmounts.tsx` |
| ⑥ | 사이드바 | — | 해당 없음 |
| ⑦ | §4 | UI | 신규 카드, `GiftTaxResultView.tsx`(699줄, 삽입만), `GiftTaxResultViewHelpers.tsx` 분기 제거 |
| ⑧ | §3 | UI(술어는 엔진) | `gift-tax-form-validate.ts` |
| ⑨⑩⑪⑬ | enum·fallback·body | — | 없음 |
| ⑫ | `inheritance-gift-required-refines.ts` | 엔진 | E-2 호출, path 분리 |
| ⑭ | route | 확인 | 결과 echo 통과(입력 매핑 없음) |

## 6. 테스트

### 6.1 E2E — `e2e/gift-nominee-trust-aggregation.spec.ts`

| ID | 시나리오 | 단언 |
|---|---|---|
| E-C2 | 의제 2004.12.31. 2,035,688,512 → 이관 → 증여자 `other` → 사전증여 4행(계획 §2) → 계산 | `besshi10-0-㉓` 8,644,168,000 · `㉚` 10,679,856,512 · `㉜` 4,879,928,256 · `㊳` 3,949,764,645 · `nominee-basis-five-year`에 1998-12-31 · `aggregation-excluded-card` 0개 |
| E-C1 | 의제 2015 5억 · 사전증여 없음 | `nominee-basis-no-deduction`, `nominee-basis-aggregated` 「없습니다」 |
| E-U2 | 증여자 `father` · 사전증여 가액 입력 | `gift-prior-tax-base`·`gift-prior-computed-tax` 빈칸 |
| E-C4 | ⑤ < 가액 | 「보다 작습니다」, 결과 없음 |
| E-C12 | E-C2에서 1998 행 생략(2003 ⑤ 11,704,996,000) | 「보다 큽니다」 |
| E-C7 | 이관 후 현금 추가 | C7 문구 |
| E-C8 | 과세특례 선택 후 계산 | C8 문구 |

- E-C2 입력값: (1998.12.31. 3,060,828,000 / ⑤ 3,060,828,000 / ⑦ 1,070,414,000), (2000.12.31. 210,340,000), (2001.12.31. 5,654,220,000), (2003.12.31. 2,779,608,000 / ⑤ 11,704,996,000 / ⑦ 5,392,498,000). 1998·2003 ⑤·⑦은 계획 §3과 같은 역산 가정이다. 2000·2001의 ⑤·⑦은 존재만 요구된다 — 값은 anchor와 공유. 결정세액(930,163,611, 무신고)은 엔진 anchor가 고정한다.
- 셀렉터: `deemed-type-nominee_trust`·`deemed-detail-dialog`·`deemed-detail-confirm`·`deemed-calc-btn`·`deemed-to-wizard`·`gift-donor-select`·`prior-gift-edit-dialog`·`gift-prior-donor-select`. 의제 모달 날짜는 spec에서 직접 채운다(`openDetail` 헬퍼는 2025.3.15. 고정).
- 선행 변경의 E2E 2건(2025 호별 문구, 2004.1.1. 전 차단)은 유지.

### 6.2 컴포넌트·배선 anchor

| ID | 내용 |
|---|---|
| UA-1 | `GiftRowEditor`: `nomineeAggregation`이면 가액·증여자 변경에 ⑤·⑦ patch 없음 / 긍정 짝: 없으면 현행 추정 |
| UA-2 | ⑤·⑦ hint 존재(증여세)·부재(상속세). 1999 안내: 1998-12-31 있음, 1999-01-01 없음 |
| UA-3 | `PriorGiftInput`: 범위 hint(증여세만), 입력 방법 카드(`nomineeAggregation`만) |
| UA-4 | 증여 정보·공제 안내: 2004-01-01·2018-12-31 있음, 2003-12-31·2019-01-01·혼합 없음 |
| UA-5 | ⑧ 격자 C1~C8·C10·C12 × step 2·3. C7은 `stockItems` 혼합 포함 |
| UA-6 | ⑧↔⑫ 같은 격자에서 문구 일치 |
| UA-7 | §53 후단 게이트: 명의신탁 일반 스트림 통과 / 긍정 짝: 일반 증여 차단 유지 |
| UA-8 | 근거 카드: echo 없음 → 미렌더, 무합산·합산·5년 제외 3형 |
| UA-9 | 이관 payload → 폼 → ④ → ⑫ → 엔진 → 결과뷰: 합산배제 카드 없음, 인쇄 가용 id에서 `aggregation-excluded` 없음 |

구현 위치: UA-1~4·8·9와 부표1 A24(1998-12-31 행 없음)는 `__tests__/components/calc/gift-nominee-aggregation-ui.anchor.test.tsx`, UA-5·6과 이력 조회 5년 창은 `__tests__/calc/gift-nominee-aggregation-gate-parity.anchor.test.ts`, UA-7은 엔진 anchor NA-21. PDF 부표1도 같은 헬퍼를 쓴다(`lib/pdf/gift-besshi-pages.tsx:122-124` → `GiftValuationFormPdfDocument.tsx:236`).

기존 `nominee-trust-era.anchor.test.ts`의 NTE-5~9(차단 문구·`preAmendmentNominee`)와 선행 변경의 `aggregation-excluded-card.anchor.test.tsx` 중 해당 분기는 갱신 대상.

## 7. 엔진 요청 사항

| ID | 요청 |
|---|---|
| E-1 | `isNomineeGeneralStreamFiling(items, giftDate)` — items는 합친 배열, 빈 배열 false. UI·⑧·엔진 스트림 분기 공용(`gift-nominee-trust-era.ts`) |
| E-2 | `nomineeAggregationGate({ giftItems, priorGifts, giftDate, donor, specialTreatment, grossUp })` — 확정 시그니처·code는 엔진 설계 §5 |
| E-3 | 결과 echo `nomineeAggregationDetail?: { aggregatedCount, aggregatedAmount, appraisalFee, latestComputedTax, droppedComputedTax?, fiveYearExpired: {giftDate, giftAmount}[] }`. 명의신탁 일반 스트림에서만 설정. 한도·공제액은 `priorGiftCreditDetail` 재사용 |
| E-4 | breakdown에 `§55①1호 — 증여재산공제 없음`·§47② 합산(판례) 행, 부칙 ④ 제외는 warnings에도(일반증여 포함, Q-2에 따름). §47② 5년 창은 `aggregatePriorGiftsForGift` 안에 두어 부표1이 따라오게 한다 |
| E-5 | C1 불변 범위 실측 확대: 대납(§36), 외국납부(§59), 감정평가수수료, 미성년·세대생략, 동시증여(`simultaneousGiftForms`)의 §53 안분 풀에서 명의신탁 건 제외, `result.taxBase`·`computedTax`. 달라지는 조합은 알려 줄 것(지원 못 하면 C코드 추가) |
| E-6 | `preAmendmentNominee`·스트림 명칭 분기·구 차단 술어 제거 |

## 8. 미결

| ID | 내용 | 권장 |
|---|---|---|
| Q-U1 | C7을 사전증여 유무와 무관하게 차단 | **확정: 차단**(계획 Q-3) |
| Q-U2 | C12를 차단할지 경고만 할지 | **확정: 차단**(계획 Q-4) |
| Q-1·Q-2 | 계획 §6 | **확정: 공제 회차 차단 · 부칙 ④ 전 증여** |
| V-2 | 5년 경계일(2003년분 처분의 1998년분 합산 여부) — E2E 1998.12.31. ↔ 2003.12.31. 행에 영향. V-3(C4 판별식)은 엔진 설계 §3에서 확정 | 확인 필요 |

### 범위 밖 발견(이번에 고치지 않음)

1. 이력에서 사전증여 조회는 합산배제 이력을 거르지 않는다(`lib/calc/prior-gift-lookup.ts`에 `isAggregationExcludedGift` 참조 없음).
2. 세액공제 카드가 증여세 공제도 `lawRef="§28"`로 표시한다(`components/calc/TaxCreditBreakdownCard.tsx:491`). 증여세는 §58.
3. 일반증여의 ⑤·⑦ 자동 추정은 누적값이 아니며, 일반증여에도 C12와 같은 누락 경로가 있을 수 있다(확인 필요).
4. 부칙 §6 전환분(의제일 2019.1.1.·2020.1.1.)이 **금번**인 경우는 날짜만으로 현행 처리된다(안내 문구만 존재).
