# 주식 양도세 리뷰 high 묶음 E — 엔진 설계 (ST-55 + 가산세 직접 입력 + 안내문)

- 작성일: 2027-01-01 · 작업 폴더 HEAD `de9a4b69f`. file:line은 이 폴더의 현재 파일 기준이다.
- 근거: `docs/review/stock-transfer-2027-01/decisions.md` Q-12·Q-13·Q-14·「Q-12 사양」(확정, 재론하지 않는다), `report.md` ST-55·56·57.
- 짝 문서: `stock-review-high-E.ui.design.md`. **폼 키·API 키·echo 모양은 UI 문서의 이름을 그대로 쓴다.**
- 선행: `stock-review-high-C.{engine,ui}.design.md`(ST-56·57). E는 C 뒤에 구현하고 C의 `lib/stores/calc-wizard-stock-filing-unit.ts`를 넓힌다.
- 확인 범위: 코드 읽기 + 임시 probe 1회(합산 엔진·단건 엔진 직접 호출, 실행 뒤 삭제). 기존 테스트·route·브라우저는 실행하지 않았다.

## 0. 법령 (KoreanLaw 조회)

| 조문 | 이 설계에서 쓰는 내용 |
|---|---|
| 국세기본법 §47의2·§47의3 (MST 292967) | 무신고·과소신고 가산세는 「과세표준 신고」에 대해 붙는다. §47의2⑤·§47의3⑥은 예정신고 관련분을 확정신고에 다시 적용하지 않는다 |
| 국세기본법 §47의4① | 납부지연은 §47의2·§47의3 선언을 요건으로 하지 않는다 |
| 국고금 관리법 §47① (lawId 009409, 2026.1.2. 시행) | 국고금 수입·지출의 10원 미만 끝수는 계산하지 않는다 |

직접 입력 금액에도 10원 미만 절사를 적용하는 것은 §47①을 사용자가 적은 금액에 적용한 해석이다.

## 1. 원인 (ST-55)

| # | 위치 | 내용 |
|---|---|---|
| 1 | `lib/stores/calc-wizard-stock-store.ts:181` `updateFormData` | 편집 중 종목만 고친다 |
| 2 | 같은 파일 `:88` `carryFilingFields` | 위반·부정·역외만 승계한다. 당초 신고·기납부·이자상당·부정행위분·미납·기한·납부일은 승계하지 않는다 |
| 3 | `lib/tax-engine/stock-transfer/stock-transfer-aggregate-penalty.ts:54` `pickFilingAxisInput` | 위반을 선언한 첫 종목 **하나**에서 신고불성실과 납부지연을 함께 읽는다 |
| 4 | `lib/calc/stock-transfer-tax-api-filing.ts:9`, `stock-transfer-tax-api-foreign-exit.ts:95~118` | 종목마다 자기 값을 보낸다. ⑫에는 종목 간 대조가 없다 |
| 5 | `calc-wizard-stock-store.ts:211` `editSavedItem` | 확정 종목의 옛 값이 편집기(④의 신고 축)로 올라온다 |

### 1.1 probe 실측 (코스피 대주주 2종목, 각 차익 2억, 합산 산출 84,375,000)

| 입력 | 현재 결정세액 | 수정 후 |
|---|---|---|
| [A 과소신고만, B 과소신고 + 당초 60,000,000 + 미납 10,000,000] | 92,812,500 | 화면은 87,080,900(맞춤 뒤 전송), 직접 API는 400 |
| 위의 순서를 뒤집음 | 87,080,900 | 같음 |
| [A 정상 + 납부지연, B 과소신고] | 92,812,500 (납부지연 268,400 소실) | **93,080,900** |
| [당초 50,000,000, 당초 60,000,000] (둘 다 과소신고) | 87,812,500 (순서 의존) | 직접 API 400, 화면은 UI 문서 4절로 하나를 정하고 알림 |
| 비과세 1종목 + 납부지연, 단건 | 0 | 같음 |
| 비과세 1종목 + 납부지연, 합산 | 268,400 | 같음(단건과 합산이 다른 현행 동작, 9절) |

probe 조건: 국내 양도 2026-02-20, 확정신고 2027-05-31, 미납 10,000,000 · 기한 2027-05-31 · 납부 2027-09-30(122일).

## 2. 설계

### 2.1 입력 키

| 층 | 신고불성실 | 납부지연 |
|---|---|---|
| 폼(①②③) | `filingPenaltyManual: boolean`, `filingPenaltyManualAmount: string` | `latePaymentPenaltyManual: boolean`, `latePaymentPenaltyManualAmount: string` |
| API·엔진 | `manualFilingPenalty?: number` | `manualLatePaymentPenalty?: number` |

- API에는 토글을 보내지 않는다. **값이 있으면 직접 입력**이고 `0`도 값이다.
- 「켜고 비움」은 ⑧이 막는다. 계산 API를 부르는 화면 경로 두 갈래는 모두 ⑧을 거친다(`StockTransferTaxCalculator.tsx:286~324`). `cross-104-5-recalc.ts:199`는 ⑧ 없이 부르지만 크로스 합산은 가산세를 읽지 않는다.

### 2.2 신규 leaf `lib/tax-engine/stock-transfer/stock-filing-unit.ts` (순수 함수)

```ts
export const STOCK_FILING_GROUP_FIELDS = ["filingViolation","isFraudulent","isInternationalTransaction",
  "originalFiledTax","priorPaidTax","interestSurcharge","fraudulentPortion","manualFilingPenalty"] as const;
export const STOCK_LATE_GROUP_FIELDS = ["unpaidTax","paymentDeadline","actualPaymentDate",
  "manualLatePaymentPenalty"] as const;

mergeStockFilingAxis(inputs): FilingAxisFields | undefined   // 2.4
stockFilingUnitConflicts(items): { index: number; field: string }[]   // 2.5
applyStockManualPenalty(axis, auto): { filing, late, penaltyBase?, ruleRef, fraudSplit?, manualPenalty? }   // 2.3
```

`filingDate`·`lateFilingNotified`(C)는 무신고일 때 신고불성실 묶음에 넣는다(감면율에 닿는다).

### 2.3 적용 금액과 자동 금액

자동 계산을 **끝까지 한 뒤**(C의 기한 후 신고 감면 포함) 덮는다. `computeStockFilingPenalty`·`computeStockLatePaymentPenalty`는 바꾸지 않는다.

| 규칙 | 내용 |
|---|---|
| 신고불성실 적용 | `manualFilingPenalty !== undefined`이고 위반이 `none`이 아니면 `floorTen(입력)` |
| 납부지연 적용 | `manualLatePaymentPenalty !== undefined`면 `floorTen(입력)`. 미납세액·기한이 없어도 적용 |
| 담는 곳 | 적용 금액은 지금의 `underReportPenalty`·`latePaymentPenalty`·`totalUnderReportPenalty`·`totalLatePaymentPenalty`·`finalTax`·`totalFinalTax` |
| 섞지 않기 | 직접 입력한 항목은 최상위 `penaltyBase`·`penaltyRuleRef`·`fraudSplit`·`penaltyEraNotice`·`latePaymentPeriodNotice`·C의 감면 echo를 **싣지 않고**, 해당 고지를 `warnings`에도 넣지 않는다. 전부 `manualPenalty` 안으로 옮긴다 |
| 0 입력 | `manualPenalty`는 적용 금액이 0이어도 싣는다(`penaltyEcho`의 `filing <= 0` 조기 반환과 분리) |
| 지방소득세 | 변화 없음. 가산세는 지방소득세 기준에 들어가지 않는다(`stock-transfer-finalize.ts:237~239`) |

```ts
export interface StockManualPenaltyEcho {
  manualPenalty?: {
    filing?: { autoAmount: number; penaltyBase?: number; ruleRef?: string; fraudSplit?: FraudPortionSplit;
               eraNotice?: string; lateFiling?: StockLateFilingEcho };
    late?: { autoAmount?: number;   // 미납세액·기한이 없으면 생략(0으로 적지 않는다)
             periodNotice?: string };
  };
}
```

`StockTransferResult`·`ForeignStockResult`·합산 결과가 extends 한다.

### 2.4 신고 단위 축 병합 (엔진)

`pickFilingAxisInput`은 하나를 고르는 대신 **두 묶음을 따로** 고른다.

- 신고불성실 묶음: 위반이 `none`이 아닌 첫 종목.
- 납부지연 묶음: `manualLatePaymentPenalty`가 있거나 `unpaidTax > 0 && paymentDeadline`인 첫 종목.
- 둘 다 없으면 지금처럼 첫 국내 종목(`:66`). 국외만 있고 납부지연 직접 입력만 있어도 납부지연 묶음이 잡혀 `undefined`가 되지 않는다.

종목 사이에 값을 섞어 채우지 않는다. 직접 API의 상충은 2.5가 막고, 옛 자료의 빈칸 채우기는 화면의 맞춤(UI 문서 4절)이 알림과 함께 한다.

### 2.5 직접 API 호출에서 종목마다 다른 값 (⑫)

신규 `lib/api/stock-filing-unit-refine.ts`를 `stockTransferAggregateInputSchema`(`stock-transfer-tax-schema.ts:556`)의 `superRefine`에서 부른다. `addStockRefines`에는 넣지 않는다.

| 조건 | 결과 |
|---|---|
| 위반이 `none`이 아닌 종목끼리 신고불성실 묶음이 다름 | 400, `path: ["items", i, field]` |
| 미납세액이 있거나 직접 입력이 있는 종목끼리 납부지연 묶음이 다름 | 400 |
| `none`·생략 종목이 섞임 | 허용(기존 PA-PICK 계약) |

비교 규칙: `originalFiledTax`·`priorPaidTax`·`interestSurcharge`·`unpaidTax`는 생략과 0이 같다. `fraudulentPortion`·직접 입력 2키는 생략과 0이 다르다. 불리언은 생략 = false. 날짜는 같은 날이면 같다. 문구: 「종목마다 가산세 입력이 다릅니다. 신고서 1건에는 같은 값을 보내세요」.

⚠️ 이 거부는 화면 동기화·맞춤(커밋 E1)보다 먼저 배포하면 안 된다. 현재 화면은 같은 위반에 금액 칸만 다른 items를 보낼 수 있다.

### 2.6 옛 세션·이력

규칙은 UI 문서 4절(`reconcileStockFilingUnit`)을 따른다. 엔진 쪽 전제만 적는다.

- 맞춘 뒤에는 모든 종목의 값이 같아 2.5에 걸리지 않고, 2.4의 결과가 종목 순서와 무관해진다.
- 새 키가 없는 자료는 `false`/`""` = 자동 계산.
- 선언이나 완전한 납부지연 입력이 한 종목에라도 있으면 남는다(알림 없이 0이 되지 않는다).
- 저장된 `resultData`는 다시 계산하지 않는다. 이력 목록 금액은 다시 계산할 때까지 그대로다.

### 2.7 C(ST-56·57)와의 관계

- 감면은 자동 금액에만 적용한다. 직접 입력 금액에는 다시 감면하지 않는다. 「결정할 것을 미리 알고 신고」 토글도 자동 금액에만 닿는다.
- 직접 입력 항목의 감면 echo·`lateFilingNotice`는 `manualPenalty.filing.lateFiling`에 둔다.
- 기한 내 무신고 차단(N-15)은 직접 입력이 있어도 유지한다(선언의 정합 문제다).
- ST-56의 비우기 목록(`STOCK_FILING_PENALTY_KEYS`)에 폼 키 4개를 더한다.
- C의 「편집기 값을 확정 종목에 덮기」(rehydrate·`editSavedItem`·resume)는 `filingDate`·`lateFilingNotified`에만 쓴다. **가산세 키를 이 규칙에 넣으면** 편집기가 「해당 없음」인 옛 자료에서 선언이 알림 없이 사라진다.

### 2.8 비과세·대상 아님

단건 비과세(`apply-exempt-zeroing.ts:18`, `stock-transfer-exempt-result.ts:62`)와 국외 납세의무 미충족(`foreign-stock.ts:153`)은 지금처럼 가산세 0이다. 직접 입력 값이 왔으면 `warnings`에 「비과세로 계산돼 직접 입력한 가산세를 반영하지 않았습니다」(대상 아님은 문구만 바꿈)를 넣는다(결정 1). 합산에서는 신고 단위로 적용하므로 `stripItemPenalties`가 **비과세 종목 조기 반환 분기에서도** 이 고지와 `manualPenalty`를 지워야 한다(`:78`의 `if (r.isExempt) return r`).

### 2.9 직접 입력 금액이 닿는 지점

| 지점 | 위치 | 조치 |
|---|---|---|
| 세액 합계(단건 국내·회원권) | `stock-transfer-finalize.ts:203~245` | 2.3 적용 |
| 세액 합계(국외 단건) | `foreign-stock.ts:437~477` | 2.3 적용. `finalTax`(475행)에 절사가 없어 입력 단계에서 절사 |
| 세액 합계(합산·each_item) | `computeFilingUnitPenalty`(`aggregate-penalty.ts:115`) ← `aggregate.ts:669`, `-each-item.ts:92` | 2.3 적용, echo 조립은 penalty 파일 안에서 |
| 지방소득세 | — | 닿지 않음 |
| §111③ 정산 「이번에 납부할 세액」 | `aggregate.ts:706~712` | `totalFinalTax`를 읽어 자동 반영 |
| 신고서 26·27행 | `StockFilingFormTableHelpers.ts` | 금액은 자동 반영. 라벨의 조문 표기와 0 표시는 UI |
| 국외 신고서 | `foreign-stock-aggregate-adapter.ts:161~162` | `filingUnitIsThisItem`일 때 `manualPenalty`를 명시 복사(누락해도 타입 오류가 안 난다) |
| 결과 카드 3종·`DeterminedTaxRows` | components | UI. 적용 0이어도 카드가 떠야 한다 |
| PDF | 주식은 브라우저 인쇄(`lib/print/stock-transfer-print-sections.ts`) | 결과 카드를 따른다 |
| 이력 | `inputData`(폼 키) · `resultData` · `result-headline-tax.ts:208~222` | 코드 변경 없음(적용 금액) |
| 사이드바 | `StockSidebar.tsx` | 적용 금액 자동. 라벨은 UI |
| §104⑤·§102② 크로스 | `lib/calc/cross-104-5-*`, `cross-102-2-*` | 닿지 않음(`finalTax`·가산세를 읽지 않는다) |
| 이월과세 비교·같은 날 순서 | `stock-transfer-tax.ts:116`, `aggregate.ts:268`, `stock-transfer-same-day-order.ts:159` | 상수가 양쪽에 같이 더해져 채택 결과 불변. 국외 단건 비교(`foreignDecidedTax`)는 가산세 제외 |
| 가업상속 비교 | `stock-family-business.ts` | 결정세액(가산세 전)만 비교, 닿지 않음 |
| 국외전출세·부담부증여 | `exit-tax-*`, `gift-burdened-stock-transfer-api.ts` | 범위 밖(가산세 0 또는 `filingViolation: "none"` 고정) |

## 3. 타입·엔진 변경

| 파일 | 변경 |
|---|---|
| `types/stock-transfer.types.ts` (649~679 입력, 1529 부근 결과) | 입력 2키, 결과 `extends StockManualPenaltyEcho` |
| `types/foreign-stock.types.ts` (250~266, 345~352) | 같음 |
| `stock-transfer-finalize.ts:108` `FilingAxisFields` | 입력 2키 |
| 같은 파일 `:203` `finalizeStockTax` | `applyStockManualPenalty` 적용, `FinalizeStockResult`(42행)에 `manualPenalty` |
| `stock-transfer-tax.ts:560~570`, `699~702` | 직접 입력 항목의 시기·기간 고지를 `manualPenalty`로, echo 1줄 |
| `foreign-stock.ts:437~505` | 덮어쓰기는 `input` 전체를 받는다(`:437`의 명시 객체만 넘기면 새 키가 빠진다) |
| `stock-transfer-aggregate-penalty.ts` | 축 병합 호출, `computeFilingUnitPenalty` 덮어쓰기, `penaltyEcho`·`penaltyEraEcho`가 `manualPenalty` 처리, `stripItemPenalties` 제거 |
| `stock-transfer-aggregate.ts` 결과 타입 | `extends` 1줄(산식 줄은 그대로) |
| `apply-exempt-zeroing.ts`, `stock-transfer-exempt-result.ts`, `foreign-stock.ts:153` | 2.8 |
| `foreign-stock-aggregate-adapter.ts:161` | echo 복사 |

## 4. API 변환·Zod·route

| 지점 | 위치 | 변경 |
|---|---|---|
| ①②③ | form-types · form · normalize | UI 문서 5절. 금액 normalize에 `\|\| "0"`을 쓰지 않는다 |
| ④⑬ | `stock-transfer-tax-api-filing.ts`에 `appendManualPenaltyBody`. 국내·회원권(`appendStockFilingBody`)과 국외(`-api-foreign-exit.ts`)가 함께 부른다 | 신고불성실은 위반이 `none`이 아니고 토글 ON·빈값 아님일 때만. 납부지연은 토글 ON·빈값 아님. **빈 문자열 판정을 `parseIntOrZero`보다 먼저** 한다 |
| ⑧ | `stock-transfer-tax-validate.ts:132`, `-validate-foreign.ts:399`, `stock-facility-right-issues.ts:175` | 토글 ON + 빈값 차단. 납부지연 직접 입력이면 「법정납부기한 필수」(`validate.ts:170`, `foreign:408`)를 적용하지 않는다 |
| ⑨ | — | enum 추가 없음 |
| ⑩ | `stock-transfer-tax-refines.ts:72`, 국외 `superRefine`, `facilityRightIssues` | 위반 `none` + `manualFilingPenalty`는 400. `refines-single-mode.ts:186`·`foreign-schema.ts:261`의 기한 필수를 직접 입력 때 해제 |
| ⑪ | — | 변경 없음 |
| ⑫ | `stock-transfer-tax-schema.ts:457` 뒤, `stock-transfer-foreign-schema.ts:161` 뒤 | `z.number().int().min(0).optional()` 2개씩. 합산 `items`는 `z.union`이라 한쪽만 넣으면 조용히 strip 된다. 2.5의 `superRefine` |
| ⑭ | `stock-transfer-engine-input.ts:190` 뒤, `app/api/calc/stock-transfer/route.ts:288` 뒤 | 2키 매핑. 날짜 목록 변경 없음 |

## 5. 케이스 매트릭스 (손계산)

H = 국내 대주주 차익 2억(산출 39,500,000, 지방 3,950,000). F = 국외 차익 1억(산출 19,500,000, 지방 1,950,000). 납부지연 자동 = 10,000,000 × 122일 × 10만분의 22 = 268,400. 「직접」 열의 `-`는 직접 입력 없음. 무신고 행은 신고일이 기한 내이거나 감면이 없는 경우의 값이고, C 반영 뒤 감면 사례는 괄호다.

### 5.1 단건 국내 (회원권 동일)

| # | 위반 | 직접 신고 | 미납 | 직접 납부 | 적용 신고 / 납부 | 결정세액 | 자동 echo |
|---|---|---|---|---|---|---|---|
| D1 | 없음 | - | - | - | 0 / 0 | 39,500,000 | 없음 |
| D2 | 과소 | - | - | - | 3,950,000 / 0 | 43,450,000 | 없음 |
| D3 | 과소 | 1,234,567 | - | - | 1,234,560 / 0 | 40,734,560 | 신고 3,950,000 |
| D4 | 과소 | 0 | - | - | 0 / 0 | 39,500,000 | 신고 3,950,000 |
| D5 | 과소 | - | 10,000,000 | - | 3,950,000 / 268,400 | 43,718,400 | 없음 |
| D6 | 과소 | 1,234,567 | 10,000,000 | - | 1,234,560 / 268,400 | 41,002,960 | 신고 3,950,000 |
| D7 | 과소 | - | 10,000,000 | 500,000 | 3,950,000 / 500,000 | 43,950,000 | 납부 268,400 |
| D8 | 없음 | - | - | 500,000 | 0 / 500,000 | 40,000,000 | 납부: 금액 없음 |
| D9 | 없음 | - | 10,000,000 | 0 | 0 / 0 | 39,500,000 | 납부 268,400 |
| D10 | 무신고 | - | - | - | 7,900,000 / 0 (C 57-a: 3,950,000) | 47,400,000 (43,450,000) | 없음 |
| D11 | 무신고 | 2,000,000 | - | - | 2,000,000 / 0 | 41,500,000 | 신고 7,900,000 (C: 3,950,000 + 감면 echo) |
| D12 | 과소·부정 | 1,000,000 | - | - | 1,000,000 / 0 | 40,500,000 | 신고 15,800,000 |
| D13 | 과소·부정·역외 | - | - | - | 23,700,000 / 0 | 63,200,000 | 없음 |
| D14 | 없음 | API 값 있음 | - | - | 400 | | |
| D15 | 과소 | 토글 ON, 빈값 | - | - | ⑧ 차단 | | |
| D16 | 비과세 | - | - | 500,000 | 0 / 0 | 0 | warnings 고지 |

D1~D15의 지방소득세는 계산되는 행 모두 3,950,000.

### 5.2 단건 국외

| # | 위반 | 직접 신고 / 납부 | 미납 | 적용 | 결정세액 | 총액 |
|---|---|---|---|---|---|---|
| F1 | 없음 | - / - | - | 0 / 0 | 19,500,000 | 21,450,000 |
| F2 | 과소 | - / - | - | 1,950,000 / 0 | 21,450,000 | 23,400,000 |
| F3 | 과소 | 1,000,000 / - | - | 1,000,000 / 0 | 20,500,000 | 22,450,000 |
| F4 | 없음 | - / - | 10,000,000 | 0 / 268,400 | 19,768,400 | 21,718,400 |
| F5 | 없음 | - / 500,000 | - | 0 / 500,000 | 20,000,000 | 21,950,000 |
| F6 | 무신고 | - / - | - | 3,900,000 / 0 | 23,400,000 | 25,350,000 |
| F7 | 과소 | 0 / 0 | - | 0 / 0 | 19,500,000 | 21,450,000 |

### 5.3 다종목 (`aggregate`·`each_item` 같은 규칙)

국내 2종목 H+H(산출 84,375,000, 지방 8,437,500).

| # | 입력(동기화 뒤) | 적용 신고 / 납부 | 결정세액 |
|---|---|---|---|
| M1 | 정상 | 0 / 0 | 84,375,000 |
| M2 | 과소 | 8,437,500 / 0 | 92,812,500 |
| M3 | 과소 + 당초 60,000,000 + 미납 | 2,437,500 / 268,400 | 87,080,900 |
| M4 | M3 + 신고 직접 2,000,000 | 2,000,000 / 268,400 (자동 신고 2,437,500) | 86,643,400 |
| M5 | 과소 + 신고 직접 1,000,000 | 1,000,000 / 0 | 85,375,000 |
| M6 | 정상 + 납부 직접 300,000 | 0 / 300,000 | 84,675,000 |
| M7 | 무신고 | 16,875,000 / 0 (C 56-f: 8,437,500) | 101,250,000 (92,812,500) |
| M8 | 직접 API: [none + 납부지연, 과소] | 8,437,500 / 268,400 | 93,080,900 |
| M9 | 직접 API: 당초 50,000,000 대 60,000,000 | 400 | |
| M10 | 직접 API: 미납 10,000,000 대 20,000,000 | 400 | |
| M11 | 직접 API: 직접 1,000,000 대 2,000,000 | 400 | |

M1~M8에서 종목별 `finalTax`·가산세는 지금과 같이 가산세 제외·0이다.

국외만 2종목(1억 + 3천만, 산출 25,500,000)과 국내+국외(H + F, 산출 59,500,000).

| # | 구성 | 입력 | 결정세액 |
|---|---|---|---|
| G1 | 국외 2 | 정상 | 25,500,000 |
| G2 | 국외 2 | 과소 | 28,050,000 |
| G3 | 국외 2 | 미납 | 25,768,400 |
| G4 | 국외 2 | 납부 직접 500,000만 | 26,000,000 (축 병합이 없으면 25,500,000) |
| G5 | 국외 2 | 과소 + 신고 직접 1,000,000 | 26,500,000 |
| G6 | 혼합 | 과소 | 65,450,000 |
| G7 | 혼합 | 과소 + 신고 직접 1,000,000 + 미납 | 60,768,400 |

국외전출세: 대상 아님.

## 6. 테스트

### 6.1 깨질 기존 테스트 (정적 확인, 실행하지 않음)

| 파일 | 판단 |
|---|---|
| `penalty-axis-pick-and-late-gate.anchor.test.ts` | 불변 예상. 선언 종목이 하나이거나 납부지연 입력 종목이 하나다 |
| `penalty-filing-unit` · `penalty-b4-axis` · `foreign-penalty-axis` · `filing-penalty-base-era` | 불변 예상. 직접 입력이 없고 상충 값이 없다 |
| `__tests__/calc/stock-multi-item-store.anchor.test.ts` | MI-1-2·1-3 단언은 유지. 승계 범위 단언을 추가 |
| `__tests__/calc/stock-filing-items-validate.anchor.test.ts` | FI-2-2의 합산 스키마 통과는 두 종목 값이 같아 불변 |
| `__tests__/components/stock-penalty-detail-step3.test.tsx` PS-2-1 | 안내 문안 교체로 **깨짐**(UI 문서 9.1) |
| `e2e/stock-penalty-filing-unit.spec.ts` PE-2 | 같은 문구 갱신 필요 |

### 6.2 새 anchor

| 파일 | 내용 |
|---|---|
| 신규 `__tests__/tax-engine/stock-transfer/manual-penalty.anchor.test.ts` | D3·D4·D7·D8·D9·D11·D16, F3·F5·F7, M4·M6·G4. 직접 항목의 최상위 `penaltyBase`·`penaltyRuleRef`·고지 부재, `manualPenalty` 존재, 지방소득세 불변 |
| 신규 `…/filing-unit-axis.anchor.test.ts` | M3·M8, 순서 뒤집기 동일, `each_item` 동일, 어댑터 echo 복사 |
| 신규 `__tests__/api/stock-filing-unit.route.anchor.test.ts` | ⑫⑭ 국내·국외·합산 각 1건, D14·M9·M10·M11 400, D8 기한 없이 200 |
| `__tests__/calc/` (UI 문서 9.1) | ④ "0" 전송·빈값 미전송, ⑧, 맞춤 |

Do 진입 전에 M8(현재 92,812,500), D3(현재 43,450,000), G4(현재 25,500,000)를 먼저 실패시킨다. 실행은 `npx vitest run <파일> --maxWorkers=2`, 한 번에 하나.

## 7. 커밋 순서

| # | 커밋 | 비고 |
|---|---|---|
| 0 | (선행) B 커밋 0 → C 전체 | C가 키 파일을 만든다 |
| E1 | 동기화 키 확장·승계·맞춤·안내 카드(store·화면) | 화면 경로의 ST-55가 닫힌다. 폼 키 4개는 E3에서 목록에 더한다 |
| E2 | 엔진 축 병합 + ⑫ 상충 400 | E1보다 먼저 내지 않는다 |
| E3 | 직접 입력: leaf·타입·엔진 → ④⑬⑫⑭⑩ → ①②③⑧ + 키 목록·ST-56 비우기 | |
| E4 | 3단계 토글·안내문 | UI |
| E5 | 결과·신고서·사이드바 | UI |

E3~E5는 한 PR로 낸다(E3만 배포하면 입력 화면이 없다).

## 8. 800줄

| 파일 | 현재 | E의 증가 | 조치 |
|---|---|---|---|
| `stock-transfer-aggregate.ts` | 775 | +2 | B의 분리를 먼저. echo 조립은 penalty 파일에 둔다 |
| `StockFilingFormTableHelpers.ts` | 778 | UI | 26·27행 분리(UI 문서 6.3) |
| `stock-transfer-tax.ts` | 748 | +5 안팎(C +1) | 750을 넘는다. 800 미만이라 분리하지 않되, B의 echo 분리가 먼저면 해소 |
| `calc-wizard-stock-normalize.ts` · `-form-types.ts` · `Step3.tsx` | 731 · 713 · 708 | +4 · +4 · UI | Step3 안내 카드는 컴포넌트로 |
| `lib/calc/stock-transfer-tax-api.ts` | 730 | 0 | filing 파일에서 처리 |
| `lib/api/stock-transfer-tax-refines.ts` | 605 | +5 | 조치 없음 |
| `types/stock-transfer.types.ts` | 1897 | +5 | 타입 전용 예외 |

## 9. 결정할 것 · 확인 필요

결정할 것(괄호는 이 설계의 안).

1. 단건 비과세(또는 국외 납세의무 미충족) 결과에 직접 입력 금액을 적용할지. (적용하지 않고 warnings로 알린다. 합산은 신고 단위라 적용한다.) UI 문서 8절 결정 1과 같은 질문이다.

확인 필요.

- 지방소득세 가산세는 주식 엔진이 계산하지 않는다. 직접 입력 칸도 국세만이다(UI 문구에 적는다). 지방세 쪽 가산세 규정은 이번에 조회하지 않았다.
- 합산에서는 전 종목이 비과세여도 미납세액 납부지연이 계산된다(probe 268,400, 단건은 0). 현행 동작이고 이 묶음에서 바꾸지 않는다.
- D10·D11·M7의 감면 후 값은 C 문서의 수치를 옮긴 것이다. §48② 감면율은 이번에 다시 대조하지 않았다.
- 5절 표에서 probe로 실측한 것은 1.1 표와 D2, D10(감면 전), F2, M2, M3, G3, G6의 값이다. 나머지는 손계산이다.
- `stock-review-high-C.ui.design.md`는 ST-55를 「답 대기」로 적었다. `decisions.md`에는 확정돼 있다.
- 전자신고 토글도 확정 뒤 수정이 앞 종목에 반영되지 않는 같은 구조다. Q-12 범위 밖.
