# 주식 양도세 리뷰 high 묶음 E — UI 설계 (ST-55 + 가산세 직접 입력 + 안내문)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/decisions.md` Q-12·Q-13·Q-14와 「Q-12 사양」(확정, 재론하지 않는다), `report.md` ST-55·56·57
- 짝 문서: 엔진 설계 `stock-review-high-E.engine.design.md`(엔진 담당). 이 문서를 마칠 때까지 그 파일은 없었다. 새 키 이름과 「엔진에 요청」은 합의 전 안이다.
- 선행: `stock-review-high-C.{ui,engine}.design.md`(ST-56·57). E는 C 뒤에 구현하며 C의 `lib/stores/calc-wizard-stock-filing-unit.ts`를 넓힌다.
- file:line은 이 작업 폴더의 현재 파일(HEAD `de9a4b69f`) 기준이다.
- 이 설계는 코드를 읽어 작성했다. probe·테스트·브라우저는 실행하지 않았다. 시나리오의 세액은 report.md의 route 실측값과 그 값에서 낸 손계산이다.

## 0. 요약

| 구분 | 바뀌는 것 |
|---|---|
| ST-55 | 가산세 입력을 신고 전체에 하나로 둔다. store 액션이 확정 종목에 같은 값을 쓴다 |
| 옛 자료 | 종목마다 다른 값을 불러올 때 하나로 맞추고 알린다. 선언·미납이 한 종목에라도 있으면 남긴다 |
| 직접 입력 | 신고불성실·납부지연 각각 토글 + 금액. 새 폼 키 4개 |
| 결과 | 적용 금액 + 「직접 입력」 표시 + 「자동 계산한 금액」. 자동 계산의 기준금액·조문·고지는 자동 금액 쪽에만 붙인다 |
| 안내문 | 3단계 가산세 절의 「신고-단위 적용」 카드를 확정 초안 문장으로 바꾼다 |

## 1. 사용자 시나리오

공통 예: 비상장 대주주 2종목(각 차익 2억), 확정신고, 결정세액 84,375,000.

| # | 상황 | 바뀐 뒤 |
|---|---|---|
| E-1 | A에서 과소신고 선언 후 확정, B 화면에서 당초 신고세액 60,000,000·미납 10,000,000(기한 2027-05-31, 납부 2027-09-30) 입력 | A에도 같은 값. 과소신고 2,437,500, 납부지연 268,400, 합계 87,080,900(report.md 기대값). 종목 순서와 무관 |
| E-2 | B에서 「해당 없음」으로 되돌림 | A도 「해당 없음」. 신고불성실 0, 신고불성실 직접 입력 해제. 납부지연 입력은 유지 |
| E-3 | E-1에서 신고불성실만 직접 입력 2,000,000 | 신고불성실 2,000,000(직접 입력, 자동 2,437,500), 납부지연 268,400(자동), 합계 86,643,400. 지방소득세는 E-1과 같다 |
| E-4 | 정상 신고, 미납세액·기한 없이 납부지연만 직접 입력 300,000 | 납부지연 300,000, 「자동 계산 입력 없음」. 기한 입력을 요구하지 않는다 |
| E-5 | 직접 입력을 켜고 0 | 0 적용, 자동 금액 병기 |
| E-6 | 켜고 비움 | 3단계 차단. 0으로 보지 않는다 |
| E-7 | 직접 입력 뒤 양도가액 수정 | 직접 입력 금액은 그대로, 자동 금액만 다시 계산 |
| E-8 | 직접 입력 뒤 토글 끔 | 자동 계산. 적은 금액은 폼에 남고 전송하지 않는다 |
| E-9 | 이력 합산 진입 | 가산세 칸과 직접 입력 4키를 전부 비운다(ST-56의 키 목록에 추가) |
| E-10 | 옛 세션·다종목 이력에서 A·B 값이 다름 | 4절 규칙으로 맞추고 안내 카드 |
| E-11 | 국외주식 단건·국내+국외 혼합·회원권 | 같은 칸, 같은 동작 |
| E-12 | 국외전출세 | 가산세 절이 없다. 변경 없음 |
| E-13 | 단건 비과세 + 납부지연 직접 입력 | 8절 결정 1 |

## 2. 종목 간 동기화 (store 액션, `useEffect` 아님)

### 2.1 현행

- `updateFormData`(`lib/stores/calc-wizard-stock-store.ts:181`)는 편집 중 종목만 고친다.
- `carryFilingFields`(같은 파일 88행)는 위반·부정·역외만 승계하고 금액·날짜 7칸은 승계하지 않는다.
- 엔진 `pickFilingAxisInput`(`stock-transfer-aggregate-penalty.ts:54~66`)은 위반을 선언한 첫 종목 하나를 고른다.

### 2.2 키 목록 (C의 파일을 넓힌다)

```ts
// lib/stores/calc-wizard-stock-filing-unit.ts
export const STOCK_FILING_PENALTY_KEYS = [
  // C 설계의 11키
  "filingViolation", "isFraudulent", "isInternationalTransaction", "originalFiledTax",
  "priorPaidTax", "interestSurcharge", "fraudulentPortion", "unpaidTax",
  "paymentDeadline", "actualPaymentDate", "lateFilingNotified",
  // E 추가
  "filingPenaltyManual", "filingPenaltyManualAmount",
  "latePaymentPenaltyManual", "latePaymentPenaltyManualAmount",
] as const;
export const STOCK_FILING_UNIT_SYNC_KEYS = [
  ...STOCK_FILING_PENALTY_KEYS,
  "filingDate",
  // report.md ST-55 「함께 고칠 곳」
  "filingType", "preliminaryPaidTax", "preliminaryPaidLocalTax",
] as const;
```

| 지점 | 동작 |
|---|---|
| `updateFormData` | patch에 든 동기화 키만 `savedItems` 전부에도 쓴다 |
| `commitCurrentItem` | `carryFilingFields`가 위 목록을 그대로 승계(기존 `isElectronicFiling`·`realEstateGroupBasicDeductionUsed`·`foreignTaxMethod` 승계는 유지) |
| `editSavedItem` | 가산세 키는 덮지 않는다. 아래 불변식으로 이미 같다 |
| 불러오기 | 4절의 맞춤 |

불변식: 모든 종목의 동기화 키 값이 같다. store를 `setState`로 직접 채우는 경로는 둘이고(`lib/calc/history-resume-entry.ts:93`, `lib/calc/stock-aggregate-entry.ts:183`), rehydrate까지 세 곳이 4절 또는 ST-56으로 불변식을 만든다. 불변식이 깨진 상태에서 `editSavedItem`이 편집기 값을 덮으면 선언이 알림 없이 사라지므로 덮어쓰기를 넣지 않는다(C 설계의 `filingDate`·`lateFilingNotified` 덮기는 그대로 두어도 같은 값이다).

④와 ⑧은 폼 값이 같아지므로 동기화를 위해 따로 고치지 않는다.

## 3. 3단계 화면

### 3.1 배치 (`Step3.tsx` ④ 가산세 절, 계산 순서)

1. 안내 카드 (3.2)
2. 신고 위반 여부 라디오
3. (위반 선언 시) 부정행위·역외 토글 → `PenaltyDetailBlock` 기준금액 칸 → C의 「결정할 것을 미리 알고 신고」 토글(무신고만) → **신고불성실가산세 직접 입력**
4. `LatePaymentPenaltyBlock` 미납세액 → 법정납부기한 → 실제 납부일 → **납부지연가산세 직접 입력**

토글은 자동 계산 입력 뒤에 둔다(입력 → 자동 계산 → 대체). 공용 `ToggleCard`(tone rose, OFF 배경 유지, children 펼침) + `CurrencyInput`. 두 곳이 같은 신규 `components/calc/stock-transfer/ManualPenaltyToggle.tsx`를 쓴다.

직접 입력을 켜도 자동 계산 입력 칸은 숨기거나 잠그지 않는다. 비교 금액에 쓰이기 때문이다.

### 3.2 안내 카드 문안 (확정 초안 그대로)

`Step3.tsx:609~618`의 카드를 `ToneCard`(sky)로 바꾼다. 현행 문장 「신고축은 위반을 선언한 종목이 대표가 되므로…」는 지운다.

- 제목: 신고 전체에 적용
- 본문:
  > 가산세는 종목별이 아니라 신고서 한 장에 한 번 계산합니다. 어느 종목에서 고쳐도 신고 전체에 같은 값이 적용됩니다.
  > 직접 계산한 금액이 있으면 「직접 입력」을 켜고 적으세요. 그 금액이 자동 계산한 가산세 대신 쓰입니다.
  > 직접 입력한 금액은 양도가액·세액·납부일을 바꿔도 다시 계산되지 않습니다. 내용을 바꿨으면 금액을 다시 확인하세요.

### 3.3 토글·금액 칸 문안

| 자리 | 문안 |
|---|---|
| 토글 1 제목 / 설명 | 신고불성실가산세 직접 입력 / 직접 계산한 금액이 있으면 켜세요. 자동 계산한 금액 대신 쓰입니다 |
| 금액 1 라벨 | 신고불성실가산세 (직접 입력) |
| 금액 1 hint | 0원이면 0을 적으세요. 10원 미만은 버립니다. 양도소득세 가산세만 적습니다(지방소득세 가산세는 이 계산에 포함하지 않습니다). |
| 금액 1 hint 추가(무신고) | 기한 후 신고 감면 대상이면 감면한 뒤의 금액을 적으세요. |
| 토글 2 제목 / 설명 | 납부지연가산세 직접 입력 / 위와 같음 |
| 금액 2 라벨 | 납부지연가산세 (직접 입력) |
| 금액 2 hint | 0원이면 0을 적으세요. 10원 미만은 버립니다. 양도소득세 가산세만 적습니다(지방소득세 가산세는 이 계산에 포함하지 않습니다). 위 미납세액·납부기한·납부일은 비워 두어도 됩니다. |

「10원 미만은 버립니다」는 8절 요청 3이 받아들여질 때의 문장이다. placeholder에 숫자 예시를 두지 않는다.

### 3.4 값을 비우는 때

- 라디오에서 「해당 없음」: `Step3.tsx:627~637`의 patch에 `filingPenaltyManual: false, filingPenaltyManualAmount: ""`를 더한다. patch가 동기화 키라 전 종목에 적용된다.
- 과소신고 ↔ 무신고 전환: 직접 입력은 유지한다(사양에 없는 초기화를 넣지 않는다).
- 이력 합산 진입: `STOCK_FILING_PENALTY_KEYS`에 든 4키를 ST-56이 기본값으로 덮는다. ST-56의 `clearedFrom` 판정에 직접 입력 ON을 더한다.

## 4. 옛 세션·이력 맞춤

### 4.1 규칙

순수 함수 `reconcileStockFilingUnit(savedItems, formData)`(위 파일). 우선순위 순서는 `[편집기, ...확정 종목]`이다.

| 묶음 | 기준 종목 | 값 |
|---|---|---|
| 신고불성실(위반·부정·역외·미리 알고·직접 입력 2키) | 위반을 선언한 첫 종목. 없으면 편집기 | 기준 종목의 값 |
| 그 금액 4칸(당초 신고·기납부·이자상당·부정행위분) | 같은 위반을 선언한 종목 중 | 칸마다 처음으로 적힌 값(0·빈값은 안 적은 것. 부정행위분은 "0"도 적은 것) |
| 납부지연(미납·기한·납부일·직접 입력 2키) | 직접 입력 ON이거나 미납·기한이 둘 다 있는 첫 종목. 없으면 하나라도 적힌 첫 종목 | 한 종목의 값을 통째로(섞지 않는다) |
| `filingDate` | 편집기. 비었으면 처음 적힌 값(C 규칙과 같다) | |
| `filingType`·`preliminaryPaid*` | 편집기(④ `buildStockAggregateFilingPayload`가 지금 편집기를 쓴다 — `lib/calc/stock-preliminary-paid.ts:41`) | |

- 어느 종목에든 선언이나 완전한 납부지연 입력이 있으면 결과에 남는다. 가산세가 알림 없이 0이 되는 경로가 없다.
- 현행(선언한 첫 종목 하나)과 금액이 달라질 수 있다. 예: 앞 종목이 정상신고 + 납부지연, 뒤 종목이 과소신고면 지금은 납부지연이 빠지고, 맞춘 뒤에는 둘 다 반영된다.
- 편집기에서 「해당 없음」이고 확정 종목에 선언이 남은 옛 자료는 선언을 남긴다. 3단계에서 「해당 없음」을 고르면 전 종목에 적용된다.

### 4.2 적용 지점

| 경로 | 처리 |
|---|---|
| rehydrate(`store.ts:240`) | normalize 뒤 맞춤. 안내가 새로 없으면 저장된 안내 유지 |
| 이력 「편집」 | `buildStockResumeState`가 맞춤 결과와 `filingUnitNotice`를 돌려주고 `history-resume-entry.ts:93` setState에 싣는다(안내가 없으면 `null`) |
| 이력 합산 진입 | 맞춤을 부르지 않는다(ST-56이 비움). `filingUnitNotice: null` |
| `reset()` | `null` |

### 4.3 안내 카드

- store `filingUnitNotice: { adopted: {label, value}[]; dropped: {itemName, label, value}[] } | null`, `dismissFilingUnitNotice()`, `partialize`에 포함.
- 가산세 두 묶음의 값이 종목 사이에 하나라도 달랐을 때만 만든다(신고일·신고 유형 차이만으로는 만들지 않는다).
- 신규 `components/calc/stock-transfer/StockFilingUnitNotice.tsx`(ToneCard amber, `print:hidden`, 전 단계, `data-testid="stock-filing-unit-notice"`).
- 문안:
  > 종목마다 다르게 저장돼 있던 가산세 입력을 하나로 맞췄습니다. 가산세는 신고 전체에 하나입니다.
  > 3단계에서 아래 값을 확인하세요. 저장해 둔 계산 결과와 가산세가 다를 수 있습니다.
- 아래에 적용한 값 목록, 쓰지 않는 값이 있으면 「{종목명}에 있던 {항목} {값}은 쓰지 않습니다」. 버튼 「확인」.

## 5. ①~⑧

| 지점 | 위치 | 변경 |
|---|---|---|
| ① | `calc-wizard-stock-form-types.ts` 가산세 상세(366~394행) | `filingPenaltyManual: boolean`, `filingPenaltyManualAmount: string`, `latePaymentPenaltyManual: boolean`, `latePaymentPenaltyManualAmount: string` |
| ② | `calc-wizard-stock-form.ts` (197~208행 부근) | `false`, `""`, `false`, `""` |
| ③ | `calc-wizard-stock-normalize.ts` (385행 뒤) | `boolField(…, false)`·`strField(…)`. 금액에 `|| "0"`을 쓰지 않는다(빈값 ≠ 0) |
| ④⑬ | `stock-transfer-tax-api-filing.ts`에 `appendManualPenaltyBody`를 두고 국내·회원권(`appendStockFilingBody`)과 국외(`stock-transfer-tax-api-foreign-exit.ts:95~117`)가 함께 부른다 | 아래 |
| ⑤ | 3절 | |
| ⑥ | `StockSidebar.tsx:141·309` | 6.4 |
| ⑦ | 6절 | |
| ⑧ | `stock-transfer-tax-validate.ts:132` `validateStep3`, `-validate-foreign.ts:399` `validateStep3Foreign` | 아래 |

④ 게이트:

```ts
if ((form.filingViolation || "none") !== "none" && form.filingPenaltyManual && form.filingPenaltyManualAmount.trim() !== "")
  body.manualFilingPenalty = parseIntOrZero(form.filingPenaltyManualAmount);   // 0도 보낸다
if (form.latePaymentPenaltyManual && form.latePaymentPenaltyManualAmount.trim() !== "")
  body.manualLatePaymentPenalty = parseIntOrZero(form.latePaymentPenaltyManualAmount);
```

⑧(공용 함수 하나를 두 validator가 부른다. 회원권 포함):

| 조건 | field | 문구 |
|---|---|---|
| 위반 선언 + 토글 1 ON + 빈값 | `filingPenaltyManualAmount` | 「신고불성실가산세 직접 입력」을 켰습니다. 금액을 적으세요 (0원이면 0). |
| 토글 2 ON + 빈값 | `latePaymentPenaltyManualAmount` | 「납부지연가산세 직접 입력」을 켰습니다. 금액을 적으세요 (0원이면 0). |
| 토글 2 ON | — | 「법정납부기한 필수」(`validate.ts:170`, `validate-foreign.ts:408`)를 적용하지 않는다 |

기한 내 무신고 차단(C, N-15)은 직접 입력과 무관하게 유지한다. 직접 입력은 금액만 바꾸고 선언의 정합은 바꾸지 않는다. 두 금액 칸에 `CurrencyInput`의 `data-field`를 준다.

같은 완화를 `stock-facility-right-issues.ts:175`(회원권 ⑧⑫ 공용), `stock-transfer-tax-refines-single-mode.ts:186`, `stock-transfer-foreign-schema.ts:261`에도 한다.

## 6. 결과·신고서·사이드바

### 6.1 원칙

- `underReportPenalty`·`latePaymentPenalty`·`total*`·`finalTax`는 **적용 금액**이다. 기존 소비처는 그대로 적용 금액을 읽는다.
- 직접 입력한 항목은 최상위의 `penaltyBase`·`penaltyRuleRef`·`fraudSplit`·`penaltyEraNotice`·`latePaymentPeriodNotice`·C의 감면 echo와 warnings의 해당 고지를 **싣지 않는다**. 자동 값은 `manualPenalty` 안에만 둔다. 화면이 최상위 값을 읽어도 직접 입력 금액 옆에 산식이 붙을 수 없다.

```ts
// 엔진에 요청하는 echo (StockTransferResult · ForeignStockResult · 합산 결과 공통)
manualPenalty?: {
  filing?: { autoAmount: number; penaltyBase?: number; ruleRef?: string; fraudSplit?: FraudPortionSplit;
             eraNotice?: string; lateFiling?: StockLateFilingEcho };
  late?: { autoAmount?: number /* 미납세액·기한이 없으면 생략 */; periodNotice?: string };
}
```

### 6.2 결과 카드

표시 형식(신규 `components/calc/results/StockManualPenaltyLines.tsx`를 세 카드가 공용):

```
신고불성실 가산세  [직접 입력]                              2,000,000
  자동 계산한 금액 2,437,500 (적용하지 않음)
    기준금액 24,375,000 × 10% · 국세기본법 §47조의3①2호
납부지연 가산세  [직접 입력]                                  300,000
  자동 계산 입력이 없어 계산하지 않았습니다
```

자동 산식·감면 줄·시기 고지는 「자동 계산한 금액」 아래 들여 쓴 자리에만 둔다. `data-testid`: `stock-penalty-manual-filing`, `stock-penalty-auto-filing`, `stock-penalty-manual-late`, `stock-penalty-auto-late`.

| 카드 | 변경 |
|---|---|
| `StockTransferPenaltySection.tsx` | 표시 조건(38~40행)에 `manualPenalty` 추가(0을 적용해도 카드가 떠야 한다). 「현재 적용된 분기」는 직접 입력 시 「신고불성실가산세는 직접 입력한 금액을 적용했습니다. 자동 계산의 분기: …」, 매트릭스 행 강조 없음 |
| `ForeignStockResultCard.tsx:337~369` | 같은 조건. 조문 라벨·산식 sub를 직접 입력 형식으로 교체. 「최종 소득세」 sub는 적용 가산세 > 0일 때 「+ 가산세」 |
| `StockAggregateSummaryCard.tsx:292~349` | 같은 형식. 표시 조건에 `manualPenalty` |
| `DeterminedTaxRows`(`StockTransferTaxResultViewHelpers.tsx:565~587`, 호출 616행·`StockTransferTaxResultView.tsx:417`) | `manualPenalty` 여부 prop. 라벨 「＋ 가산세 (직접 입력 포함)」, 직접 입력이면 0이어도 행을 둔다(「핵심 결과」만 인쇄해도 표시가 남는다) |

### 6.3 신고서·PDF·이력

- 26·27행(`StockFilingFormTableHelpers.ts:599~623`): 칸에는 적용 금액만. 직접 입력이면 0도 "0"으로 적고(현행 `|| null`은 빈칸이 된다) `labelNote`를 「직접 입력한 금액 (자동 계산한 금액 N)」으로 바꾼다. 조문 표기는 넣지 않는다. `labelNote`는 결과의 「신고서 항목 주석」에 실린다(`stock-filing-annotations.ts:13`).
- 이 파일은 778줄이다. 26·27행을 신규 `StockFilingFormPenaltyRows.ts`로 옮긴다(`StockFilingFormExitRows.ts`와 같은 방식).
- 국외 단건 신고서는 `toStockTransferResult`를 거친다(`ForeignStockFilingFormSection.tsx`). 어댑터(`foreign-stock-aggregate-adapter.ts:161` 부근)가 `manualPenalty`를 옮기지 않으면 표시가 빠진다.
- PDF: 주식 양도세는 `@react-pdf` 경로가 없다(`generateResultPdf` 호출처에 주식 결과뷰가 없다). 브라우저 인쇄이므로 위 카드가 그대로 출력된다.
- 이력: 저장 `inputData`에 새 4키, `resultData`에 적용 금액과 `manualPenalty`. 목록·상세의 금액은 `finalTax`(합산은 `totalFinalTax`) + 지방소득세라 적용 금액이 반영된다(`result-headline-tax.ts:208~221`). 코드 변경 없음.

### 6.4 사이드바와 그 밖

- 「가산세」 행(`StockSidebar.tsx:141·309`): 적용 금액. 직접 입력이 있으면 라벨 「가산세 (직접 입력 포함)」. 0은 행을 만들지 않는다.
- 국외 단건 사이드바는 가산세 행이 원래 없고 「총 납부세액」(`totalTax`)에 적용 금액이 들어간다. 행 추가는 하지 않는다.
- §111③ 정산의 「이번에 납부할 세액」은 `totalFinalTax`에서 빼므로(`stock-transfer-aggregate.ts:674~731`) 적용 금액이 반영된다.
- 지방소득세: 닿지 않는다(가산세는 지방소득세 기준이 아니다, `stock-transfer-finalize.ts:237~239`).
- §104⑤ 크로스 합산: 닿지 않는다. 어댑터는 과세표준·호별 세액·`calculatedTax`만 읽는다(`cross-104-5-adapter.ts:106~141`). §102② 크로스 통산은 `transferIncome`만 읽는다.
- 이력 합산의 기납부 자동값은 `calculatedTax`라 닿지 않는다(`stock-aggregate-entry.ts` `paidTaxOf`).

### 6.5 C(ST-57)와의 관계

- 기한 후 신고 감면은 **자동 계산 금액에만** 적용한다. 직접 입력 금액에는 다시 감면하지 않는다.
- 직접 입력 시 C의 감면 echo와 `lateFilingNotice`는 `manualPenalty.filing`으로 옮겨 자동 금액 아래에 보인다.
- 「결정할 것을 미리 알고」 토글은 자동 금액에만 영향을 준다.

## 7. ⑨~⑭ (엔진 설계 담당, 화면이 필요로 하는 것)

| 지점 | 내용 |
|---|---|
| ⑨⑩ | enum 추가 없음 |
| ⑫ | 국내·국외 스키마에 `manualFilingPenalty`·`manualLatePaymentPenalty`(정수, 0 이상, optional) |
| ⑭ | `stock-transfer-engine-input.ts:180~190`, `route.ts:279~288` 매핑 |

## 8. 엔진에 요청 · 결정할 것

요청:

1. `pickFilingAxisInput`이 직접 입력 키도 축으로 본다. 지금 규칙으로는 국외 종목만 있고 납부지연 직접 입력만 있으면 ③에서 `undefined`가 되어(66행) 적용 금액이 0이 된다.
2. `penaltyEcho`(`u.filing <= 0`이면 빈 객체, 155행)와 별개로 `manualPenalty`를 싣는다. 0을 직접 입력해도 표시가 남아야 한다. `stripItemPenalties`는 종목 행의 `manualPenalty`도 지운다.
3. 직접 입력 금액도 자동과 같이 10원 미만을 버린다(신고서 주석 「본세·가산세 10원 미만 절사」와 같게). 국외 `finalTax`(`foreign-stock.ts:475`)에는 절사가 없으므로 입력 금액 단계에서 버린다.
4. 단건·국외·다종목·each_item·어댑터가 같은 규칙을 쓴다.
5. 직접 API에서 종목마다 다른 값이 오면 400으로 거부한다. 규칙: 위반이 `none`이 아닌 종목끼리는 신고불성실 칸이 같아야 하고, 미납세액이나 직접 입력이 있는 종목끼리는 납부지연 칸이 같아야 한다. `none`·생략 종목이 섞이는 것은 허용한다(현행 anchor PA-PICK). 문구: 「종목마다 가산세 입력이 다릅니다. 신고서 1건에는 같은 값을 보내세요」. 화면은 동기화로 이런 값을 보내지 않는다.
6. 위반 `none` + `manualFilingPenalty`는 400(조용히 버리지 않는다).

결정할 것(괄호는 이 설계의 안):

1. 단건 비과세에서 직접 입력을 적용할지. 비과세 단건 화면은 최종 납부세액 0을 고정 표시한다(`StockTransferExemptResult.tsx:141~174`, 사이드바 286행). (적용하지 않고 warnings에 「비과세로 계산돼 직접 입력한 가산세를 반영하지 않았습니다」. 이 화면은 warnings를 이미 그린다(210행).)

## 9. 테스트

### 9.1 vitest

| 파일 | 추가·변경 |
|---|---|
| `__tests__/calc/stock-multi-item-store.anchor.test.ts` | 확정 뒤 편집기 수정이 전 종목에 반영, `editSavedItem` 뒤에도 같음, 확정 시 금액·직접 입력 승계 |
| 신규 `__tests__/calc/stock-filing-unit-reconcile.anchor.test.ts` | 4.1 표의 각 행, report.md ST-55 재현 두 건([A,B]=[B,A]), 선언·납부지연이 사라지지 않음 |
| `stock-resume-saved-items.predo.anchor.test.ts` | 다른 값 → 맞춤 + notice, 같은 값 → notice 없음 |
| `stock-aggregate-entry.predo.anchor.test.ts` | 새 4키 초기화 |
| `stock-penalty-detail-wiring.anchor.test.ts` | ④ 국내·국외·회원권: "0" 전송, 빈값 미전송, 토글 OFF 미전송, `none`이면 신고불성실 미전송 |
| `stock-filing-items-validate.anchor.test.ts` | 빈 직접 입력 차단, 토글 2 ON이면 기한 없이 통과 |
| `__tests__/components/stock-penalty-detail-step3.test.tsx` | 토글 1은 위반 선언 때만, 토글 2는 세 축 모두. **PS-2-1의 「합산 결정세액에 한 번」 단언은 새 문안 「신고서 한 장에 한 번」으로 바꿔야 한다** |
| `stock-penalty-result-basis` · `foreign-stock-penalty-card` · `stock-aggregate-summary-card` · `stock-sidebar-multi-item` · `stock-filing-form-multi-item` | 직접 입력 표시, 자동 금액 병기, 직접 금액 옆에 기준금액·조문 없음, 직접 0 |

route 통과 anchor(⑫⑭)는 국내·국외·다종목 각 1건. `--maxWorkers=2`, 관련 파일만.

### 9.2 E2E

| spec | 변경 |
|---|---|
| `e2e/stock-penalty-filing-unit.spec.ts` | PE-2의 「합산 결정세액에 한 번」 문구 갱신. PE-4·5는 C가 쓴다. PE-6: 2종목 — 두 번째 종목에서 당초 신고세액·미납 입력 → body `items[*]` 가산세 값이 모두 같다. PE-7: 신고불성실 직접 입력 → body·결과 카드·신고서 26행·사이드바 같은 금액, 자동 금액 병기, 빈칸이면 3단계 차단 |
| `e2e/stock-history-aggregate-entry.spec.ts` | C의 SA-7에 직접 입력이 비워지는 확인 |

## 10. 브라우저 확인 (구현 뒤)

1. 비상장 2종목: A 과소신고 선언 후 확정, B에서 E-1 값 입력 → Network `items[0]`·`items[1]` 동일, 최종 87,080,900.
2. A 「편집」 → 같은 값 표시, 세액 불변.
3. 직접 입력 2,000,000 → 결과 카드·합산 카드·신고서 26행·사이드바·이력 금액 일치, 자동 2,437,500 병기.
4. 켜고 비움 → 3단계 차단. 0 입력 → 0 적용.
5. 「해당 없음」 → 토글 1 사라짐, body에 `manualFilingPenalty` 없음.
6. 국외주식 단건 + 납부지연 직접 입력만, 국외 2종목에서도 같은 금액.
7. sessionStorage에 값이 다른 2종목을 넣고 새로고침 → 안내 카드 → 「확인」 → 새로고침 뒤 사라짐.
8. 「선택 항목 인쇄」 미리보기, 다크 모드의 토글 OFF 배경.

## 11. 작업 순서와 800줄

| 순서 | 내용 |
|---|---|
| 0 | C 전체(1절 공통 → ST-56 → ST-57) |
| 1 | 키 목록 확장·동기화·맞춤·안내 카드 (ST-55, 엔진 변경 없음) |
| 2 | 직접 입력 엔진·⑫⑭ + ①~④·⑧ |
| 3 | 3단계 토글·안내문 |
| 4 | 결과·신고서·사이드바 |

2~4는 한 PR로 낸다. 줄 수: `StockFilingFormTableHelpers.ts` 778(분리), `calc-wizard-stock-normalize.ts` 731(+4), `calc-wizard-stock-form-types.ts` 713(+4), `Step3.tsx` 708(안내 카드를 컴포넌트로 옮겨 순증을 없앤다), `PenaltyDetailBlock.tsx` 219.

## 12. 범위 밖 관찰 · 확인 필요

- 전자신고 토글도 같은 구조다. 합산은 어느 한 종목이라도 켜져 있으면 공제를 요청하므로(`electronicFilingCreditScope`의 `items.some`) 확정 뒤 편집기에서 꺼도 앞 종목 값이 남는다. Q-12는 가산세 범위라 동기화 목록에 넣지 않았다.
- `foreignTaxMethod`·`realEstateGroupBasicDeductionUsed`도 확정 뒤 편집기 수정이 앞 종목에 반영되지 않는다. 이 묶음에서 바꾸지 않는다.
- 맞춤은 저장된 결과값을 다시 계산하지 않는다.
