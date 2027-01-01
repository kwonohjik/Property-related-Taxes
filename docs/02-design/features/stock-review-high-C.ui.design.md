# 주식 양도세 리뷰 high 묶음 C — UI 설계 (ST-56 · ST-57)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(Q-13·Q-14, 재론하지 않는다)
- 짝 문서: 엔진 설계 `stock-review-high-C.engine.design.md`(엔진 담당). 이 문서를 쓰는 시점에는 그 파일이 없었다. 「엔진에 요청」은 합의 전 안이다.
- file:line은 이 작업 폴더의 현재 파일 기준이다.
- 실행한 것: 임시 probe 3건(ST-56의 현행 동작, 신고일 비우기만 했을 때의 ⑧ 결과, N-15 현행 동작). probe 파일은 지웠다. 브라우저·E2E·기존 테스트는 실행하지 않았다.
- 범위 밖: ST-55(Q-12). 이 작업 지시는 「답 대기」로 분류했다. 그런데 `decisions.md`에는 Q-12가 확정((가) + 가산세 직접 입력 + 안내문, 「Q-12 사양」 절)으로 적혀 있다. 여기서는 ST-55를 설계하지 않고, ST-56·57이 어느 쪽과도 맞물리는지만 4절에 적는다.

## 0. 요약

| 항목 | 화면에서 바뀌는 것 | 폼 새 값 | store 새 값 | 사이드바 | 신고서 |
|---|---|---|---|---|---|
| ST-56 | 이력 합산 진입 때 가산세 칸·신고일을 비움, 안내 카드 | 없음 | `aggregateEntryNotice` | 코드 변경 없음 | 코드 변경 없음 |
| ST-57 (+N-15) | 무신고일 때 「결정할 것을 미리 알고 신고」 토글, 감면 전·감면액 표시, 기한 내 무신고 차단 | `lateFilingNotified` | 없음 | 코드 변경 없음 | 26행 라벨에 감면 표기 |

## 1. 공통 선행 — 신고일은 신고 전체에 하나

ST-56과 ST-57은 둘 다 「종목마다 신고일이 갈리지 않는다」를 전제로 한다. 지금은 그렇지 않다.

- `updateFormData`(`lib/stores/calc-wizard-stock-store.ts:181`)는 편집 중 종목만 고친다. 신고일은 종목을 확정할 때 한 번 승계될 뿐이다(`carryFilingFields` 88행).
- probe: 전 종목의 신고일을 비우고 편집기에만 신고일을 넣으면 `validateFilingItems`가 「1번째 종목 「A」: 신고일을 입력하세요」로 막는다. 3단계에서 고칠 수 있는 칸은 편집기뿐이라, ST-56을 신고일 비우기만으로 고치면 사용자가 종목마다 「편집」을 눌러야 한다.

따라서 최소 범위의 동기화를 먼저 넣는다.

```ts
// lib/stores/calc-wizard-stock-filing-unit.ts (신규)
/** 신고 전체에 하나인 값 — 확정 종목에도 같은 값을 둔다 */
export const STOCK_FILING_UNIT_SYNC_KEYS = ["filingDate", "lateFilingNotified"] as const;
/** 이력 합산 진입 때 기본값으로 되돌리는 가산세 칸 (ST-56) */
export const STOCK_FILING_PENALTY_KEYS = [
  "filingViolation", "isFraudulent", "isInternationalTransaction", "originalFiledTax",
  "priorPaidTax", "interestSurcharge", "fraudulentPortion", "unpaidTax",
  "paymentDeadline", "actualPaymentDate", "lateFilingNotified",
] as const;
```

적용 지점(모두 store 액션·순수 함수 안. `useEffect` 미러링 아님):

| 지점 | 동작 |
|---|---|
| `updateFormData` | patch에 동기화 키가 있으면 `savedItems`에도 같은 값 |
| `editSavedItem` (211행) | 편집기로 올리는 종목에 직전 편집기의 동기화 키 값을 덮는다 |
| `onRehydrateStorage` (240행) · `buildStockResumeState` | 편집기 신고일이 비어 있지 않으면 확정 종목에 편집기 값을 덮는다. 비어 있으면 그대로 둔다 |
| `carryFilingFields` (88행) | `lateFilingNotified` 추가 |

④와 ⑧은 따로 손대지 않는다. 폼 값이 같아지므로 두 곳이 같은 값을 읽는다.

## 2. ST-56 — 이력 합산 진입의 가산세 선언·신고일

### 2.1 법령 (KoreanLaw 조회, 국세기본법 2027.1.1. 시행본 MST 292967)

- §47의2⑤: 「예정신고 및 중간신고와 관련하여 이 조 또는 제47조의3에 따라 가산세가 부과되는 부분에 대해서는 확정신고와 관련하여 제1항 또는 제2항에 따른 가산세를 적용하지 아니한다.」
- §47의3⑥: 「이 조에 따른 가산세의 부과에 대해서는 제47조의2제5항 및 제6항을 준용한다.」
- 두 규정은 §47의4(납부지연)를 말하지 않는다.

### 2.2 현행 (probe 확인)

`buildStockAggregateSession`(`lib/calc/stock-aggregate-entry.ts:163~171`)의 `filingPatch`는 신고 유형과 기납부 두 칸만 덮는다. 예정 무신고 이력 + 정상 이력을 실으면 결과 세션이 `["final","non_report","1000000","2024-08-31"]`, `["final","none","0","2025-02-28"]`이다.

### 2.3 사용자 시나리오

| # | 상황 | 바뀐 뒤 |
|---|---|---|
| 56-1 | 예정 무신고 1건 + 정상 1건을 합산 진입 | 두 종목 모두 「해당 없음」, 신고일 빈칸, 안내 카드에 가산세 입력을 비운 종목명 |
| 56-2 | 예정신고에 납부지연 입력이 있던 이력 | 미납세액·기한·납부일을 비움. 안내가 「남은 미납이 있으면 다시 적으라」고 알림 |
| 56-3 | 확정신고 자체를 기한 뒤에 함 | 3단계에서 신고일을 적고 「무신고」를 새로 선택(ST-57 감면 적용) |
| 56-4 | 신고일을 안 적고 사이드바 「결과」 클릭 | 3단계로 이동, 「신고일을 입력하세요」 |
| 56-5 | 1건만으로 합산 진입 | 모달이 2건 미만이면 진행 버튼을 막는다. 순수 함수는 1건일 때 아무것도 덮지 않는 현행 유지 |

### 2.4 ⑤ 화면

1. `buildStockAggregateSession`: `isAggregate`일 때 `filingPatch`에 `filingDate: ""`와 `STOCK_FILING_PENALTY_KEYS`의 `createInitialStockFormData()` 기본값을 더한다. 반환에 `clearedFrom: string[]`(비우기 전 `filingViolation !== "none"` 또는 미납세액 > 0인 종목명)을 추가한다.
   - 기납부 자동값의 신고일 묶음(`filingDateOf`, 94행)은 폼이 아니라 이력 `inputData`를 읽으므로 영향이 없다.
2. store에 `aggregateEntryNotice: { clearedFrom: string[] } | null`.
   - `enterStockAggregate`가 채운다.
   - `reset()`과 `lib/calc/history-resume-entry.ts:93`의 주식 복원이 `null`로 만든다(`setState`는 병합이라 명시하지 않으면 남는다).
   - `partialize`에 포함해 새로고침 뒤에도 보인다. rehydrate에서 `?? null`.
3. 신규 `components/calc/stock-transfer/StockAggregateEntryNotice.tsx` — `ToneCard`(sky). `StockTransferTaxCalculator.tsx`에서 `currentStep < 3`일 때 폼 위에 그린다(진입은 1단계, 신고일 칸은 3단계라 두 곳에서 다 보여야 한다). `data-testid="stock-aggregate-entry-notice"`.

안내문:

> 이력에서 합산신고로 들어와 신고일과 가산세 칸을 비웠습니다.
> 예정신고와 관련하여 가산세가 부과되는 부분에는 확정신고의 신고불성실가산세를 다시 적용하지 않습니다(국세기본법 §47조의2⑤·§47조의3⑥).
> 3단계에서 확정신고의 신고일을 적으세요. 확정신고 자체에 신고 위반이 있거나 아직 내지 않은 세액이 있으면 3단계에서 새로 입력하세요.

`clearedFrom`이 있으면 한 줄 더: 「가산세 입력을 비운 종목: A, B」.

3단계의 기존 「기납부세액」 hint(`PenaltyDetailBlock`)가 확정신고 기준금액에 넣을 값을 이미 설명하므로 문구를 추가하지 않는다.

### 2.5 ①~⑭

| 지점 | 변경 |
|---|---|
| ①②③ | 폼 타입 변경 없음. store 상태 1개(위) |
| ④ ⑨~⑭ | 없음 — 비운 값은 기존 「0·빈값은 싣지 않음」 규칙을 탄다 |
| ⑥ | 없음 — 결과 값을 읽는다 |
| ⑦ | 없음 |
| ⑧ | 코드 변경 없음. 빈 신고일은 기존 「신고일을 입력하세요」가 막는다(1절 동기화가 전제) |

### 2.6 저장된 세션·이력

- 수정 전에 이미 합산 진입해 `sessionStorage`에 남은 세션은 자동으로 비우지 않는다(직접 입력한 선언과 구분할 수 없다).
- 잘못된 가산세가 든 채 저장된 합산 이력(`__multiStock`)은 「편집」으로 열면 그대로 복원된다. 3단계에서 「해당 없음」으로 고치거나 원본 단건 이력에서 다시 합산한다.
- `isElectronicFiling`·`realEstateGroupBasicDeductionUsed`는 가산세 칸이 아니라 건드리지 않는다.

## 3. ST-57 — 기한 후 신고 감면 (+N-15)

### 3.1 법령 (같은 시행본)

- §48②2호(2027.1.1. 이후 신고): 1주일 이내 75% · 1개월 이내 50% · 3개월 이내 30% · 6개월 이내 20%. 「결정할 것을 미리 알고」 제출한 경우 제외.
- §48②3호라목: 「제2호에도 불구하고」 예정신고기한까지 신고하지 않았으나 확정신고기한까지 기한 후 신고를 하면 50%. 같은 배제 괄호.
- §48② 본문은 「감면한다」, ③은 「신청할 수 있다」. 신청 입력을 두지 않는다.
- 2026년 이전 신고분의 표는 `lib/tax-engine/late-filing-reduction.ts`의 시기 분기를 그대로 쓴다.

### 3.2 사용자 시나리오

| # | 상황 (비상장 대주주, 결정세액 39,500,000) | 기대 표시 |
|---|---|---|
| 57-1 | 양도 2026-02-20, 무신고, 신고일 2026-09-10 | 7,900,000 − 50% 3,950,000 = 3,950,000, 최종 43,450,000(report.md) |
| 57-2 | 같은 건, 토글 ON | 7,900,000, 감면 행 없음 |
| 57-3 | 같은 건, 신고일 2026-08-01(기한 2026-08-31 이내) | 3단계 차단 안내 |
| 57-4 | 국외주식만, 양도 2026년, 신고일 2027-06-03 | 2호 가목 75%. 수치는 구현 때 anchor 실측 |
| 57-5 | 과소신고 | 토글 없음, 감면 없음(§48②1호·3호다목은 이 묶음 밖) |
| 57-6 | 국내주식 확정신고기한 뒤 신고 | 2호 표. 예정기한에서 6개월이 지났으면 감면 0 |

### 3.3 ⑤ 화면

1. `PenaltyDetailBlock.tsx`: `filingViolation === "non_report"`일 때 기준금액 입력(고급 설정 접기 포함) 다음에 `ToggleCard`. 표시 순서가 계산 순서(기준금액 → 세율 → 감면)와 같다. `Step3.tsx`는 708줄이라 여기에 넣지 않는다.
   - 제목: 「결정할 것을 미리 알고 신고」
   - 설명: 「과세표준과 세액을 결정할 것을 미리 알고 기한 후 신고를 했으면 켜세요. 국세기본법 §48②2호·3호라목의 감면을 적용하지 않습니다.」
   - tone `rose`, OFF 배경 유지.
   - 같은 자리에 한 줄: 「감면율은 신고일, 예정신고기한, 확정신고기한으로 정합니다.」 감면율을 입력받지 않는다.
2. 무신고 라디오 설명(`Step3.tsx` 625행 부근)에 「기한 후 신고는 시기에 따라 감면됩니다」를 덧붙인다.
3. 「과소신고」·「해당 없음」으로 바꿔도 값은 지우지 않는다. ④가 무신고일 때만 싣는다.

### 3.4 ①~⑭

| 지점 | 위치 | 변경 |
|---|---|---|
| ① | `calc-wizard-stock-form-types.ts:366` 부근 | `lateFilingNotified: boolean` |
| ② | `calc-wizard-stock-form.ts:197` 부근 | `false` |
| ③ | `calc-wizard-stock-normalize.ts:371` 부근 | `boolField("lateFilingNotified", false)` |
| ④⑬ 국내·회원권 | `stock-transfer-tax-api-filing.ts` | `non_report`이고 켜졌을 때만 `body.lateFilingNotified = true` |
| ④⑬ 국외 | `stock-transfer-tax-api-foreign-exit.ts:95` 부근 | 같음 |
| ⑤ | 3.3 | |
| ⑥ | `StockSidebar.tsx` | 없음 — 「가산세」 행이 `result.underReportPenalty`(감면 후)를 읽는다(308행, 다종목은 `totalUnderReportPenalty`) |
| ⑦ | 3.5 | |
| ⑧ | 3.6 | |
| ⑨⑩ | | 없음(enum 추가 없음) |
| ⑪ | | 없음 |
| ⑫ | `stock-transfer-tax-schema.ts:448` 부근, `stock-transfer-foreign-schema.ts:154` 부근 | `lateFilingNotified: z.boolean().optional()` + 기한 내 무신고 refine |
| ⑭ | `stock-transfer-engine-input.ts:182` 부근, `route.ts:281` 부근 | 매핑 |
| 국외전출세 | | 없음 — Step3가 가산세 절을 그리지 않는다 |

⑫⑬⑭는 타입 검사가 잡지 않으므로 route 통과 anchor를 국내·국외·다종목 각 1건 둔다.

### 3.5 ⑦ 결과와 신고서

**엔진에 요청**: 날짜(예정·확정신고기한)는 엔진이 자산 분류에서 파생하고, 화면은 플래그만 보낸다. 결과에는 `calculateFilingPenalty`가 이미 돌려주는 이름으로 echo한다 — `grossFilingPenalty`, `lateFilingReductionRate`, `lateFilingReductionAmount`, `lateFilingRuleRef`, `lateFilingNotice`. `StockTransferResult`·`ForeignStockResult`·다종목 합산 결과 세 곳이 필요하다. `underReportPenalty`는 감면 후 금액으로 둔다. `stripItemPenalties`·`applyExemptZeroing`은 종목 행의 echo도 걷어야 한다.

| 화면 | 표시 (감면율 > 0일 때) |
|---|---|
| `StockTransferPenaltySection.tsx`(83행~) | 「기준금액 39,500,000 × 20% = 7,900,000」 아래 「기한 후 신고 감면 50% (국세기본법 §48②3호라목) −3,950,000」, 오른쪽 금액은 감면 후 |
| `ForeignStockResultCard.tsx`(337행~) | 같은 두 줄을 `sub`에 |
| `StockAggregateSummaryCard.tsx`(292행~) | 같은 두 줄을 신고불성실 항목 아래에 |
| 신고서 26행(`StockFilingFormTableHelpers.ts:599`) | 금액은 감면 후. `labelNote`에 「기한 후 신고 감면 50% 반영 (감면 전 7,900,000)」 |

- `lateFilingNotice`(2027년 이후 예정기한 후·확정기한 전 신고에 50%를 쓴 경우의 확인 필요 고지)는 가산세 행 아래에 보인다. `data-testid="stock-late-filing-notice"`.
- `StockFilingFormTableHelpers.ts`는 778줄이다. 라벨 조립은 `StockFilingFormLabels.ts`로 빼서 이 파일을 늘리지 않는다.
- 인쇄: 기존 `detail-cards`·`aggregate-summary`·`filing-form` leaf 안이라 leaf 추가가 없다.
- 「원」 접미사를 붙이지 않는다.

### 3.6 ⑧ 기한 내 무신고 차단 (N-15)

- 조건: `non_report` + 신고일이 법정신고기한(국세기본법 §5① 연장 반영) 이내. 술어는 `isLateFilingWithinDeadline`, 문구는 `lateFilingWithinDeadlineMessage(deadline, "「해당 없음 (정상 신고)」 또는 「과소신고」")`. `field: "filingViolation"`.
- 기한 함수는 엔진과 ⑫가 쓰는 것 하나를 import한다. 지금의 `calcPreliminaryDeadline`(`lib/calc/stock-filing-type.ts`)은 `marketType`만 보아 §94② 주식·회원권에 §105①2호를 준다(ST-59). **엔진에 요청**: 분류 기준 기한 함수를 만들 때 3단계의 예정신고 기한 상자(`Step3.tsx:120~123`)와 납부기한 hint(`PenaltyDetailBlock.tsx`)도 그 함수를 쓰게 한다. 그러지 않으면 화면의 기한과 감면 판정의 기한이 갈린다.
- 국외주식은 예정신고가 없으므로 확정신고기한과 비교한다. `validate-foreign.ts:399`의 `validateStep3Foreign`에도 같은 검사를 둔다.
- 다종목: 안은 「모든 종목의 기한 중 가장 이른 날 이내일 때만 차단」이다. 신고 단위 기한을 무엇으로 볼지는 엔진 설계가 정하며 ⑧·⑫는 그 규칙을 따른다. 편집기 종목만 보면 앞 종목의 기한이 지난 신고를 잘못 막으므로 `validateStep3(form, savedItems = [])`로 넓히고, `validateStepByIndex` 호출처(`StockTransferTaxCalculator.tsx:68`(`firstInvalidStep`)·217, `StockSidebar.tsx:413`)와 `validateFilingItems`에 같은 목록을 넘긴다.

### 3.7 저장된 세션·이력

- 새 키가 없으면 `false`(감면 적용)로 읽는다.
- 저장된 결과값은 그대로다. 이력을 열어 다시 계산하면 무신고 건의 가산세가 감면 후 금액으로 바뀐다. 결과에 감면 전 금액이 함께 보이므로 차이를 확인할 수 있다. 옛 결과에는 echo가 없어 감면 줄이 나오지 않는다.
- 기한 내 신고일 + 무신고로 저장된 건은 다시 계산할 때 3단계에서 막힌다.
- 기납부 자동 채움은 `calculatedTax`를 읽으므로(`stock-aggregate-entry.ts`의 `paidTaxOf`) 감면의 영향을 받지 않는다.

## 4. Q-12 (a)·(b)와의 관계

| | (a) 3단계 신고 단위 칸을 전 종목에 같은 값 | (b) ④가 편집기 종목의 신고축만 전송 |
|---|---|---|
| 1절 신고일 동기화 | ST-55가 동기화 키 목록을 가산세 칸까지 늘린다. 뒤집히지 않음 | 신고일·플래그가 전 종목에서 같아 편집기 값을 보내도 결과가 같고, 종목별 ⑧의 신고일 요구도 채워진다. 뒤집히지 않음 |
| ST-56 비우기 | 전 종목을 같은 기본값으로 비우므로 그대로 | 전 종목을 비우므로 편집기 값만 보내도 같다. 그대로 |
| ST-57 토글 | 동기화 대상에 이미 있음 | (b)의 「신고 옵션」에 `lateFilingNotified`를 포함해야 한다. 빠뜨리면 토글이 엔진에 닿지 않는다 |
| ST-57 ⑧ 다종목 | 그대로 | 그대로(기한은 종목별 양도일·분류에서 나온다) |

`decisions.md`의 Q-12 사양을 구현할 때 이어지는 것 두 가지.
- 사양 6번(이력 합산 진입 때 직접 입력을 비움): 직접 입력 새 키를 `STOCK_FILING_PENALTY_KEYS`에 더하면 ST-56이 처리한다.
- 사양 4번(자동 계산값 병기): ST-57의 감면 전·감면액 echo는 「자동 계산한 금액」 쪽에 붙고, 직접 입력 금액에는 붙이지 않아야 한다.

## 5. 작업 순서

| 순서 | 내용 | 이유 |
|---|---|---|
| 1 | 1절 공통(키 목록·동기화) | ST-56의 선행 |
| 2 | ST-56 | 엔진 변경 없음 |
| 3 | ST-57 엔진(기한 함수·감면 배선·⑫) | 화면이 echo와 기한 함수를 쓴다 |
| 4 | ST-57 화면 | |

## 6. 테스트

### 6.1 바뀌는 E2E

| spec | 변경 |
|---|---|
| `e2e/stock-history-aggregate-entry.spec.ts` | **SA-4(110행)·SA-6(157행)은 지금 흐름으로는 깨진다** — 진입 직후 「결과」를 누르는데 신고일이 비어 3단계에서 막힌다. 3단계에서 신고일을 입력하는 단계를 넣는다. SA-5에 신고일 빈칸·「해당 없음」 확인. 신규 SA-7: 무신고·미납 입력이 든 이력 → 안내 카드와 종목명, request body의 `filingViolation: "none"`·`unpaidTax` 없음, 가산세 행 없음 |
| `e2e/stock-penalty-filing-unit.spec.ts` | PE-1~3은 과소신고·정상신고라 단언이 유지된다. 신규 PE-4: 무신고 + 기한 뒤 신고일 → body에 `lateFilingNotified` 없음, 감면 줄 표시 → 토글 ON 후 다시 계산 → body `true`, 감면 줄 없음. PE-5: 기한 내 신고일 + 무신고 → 3단계 차단 |

### 6.2 vitest (컴포넌트·변환·검증)

| 파일 | 추가 |
|---|---|
| `__tests__/calc/stock-aggregate-entry.predo.anchor.test.ts` | 2건 진입 시 11개 칸·신고일 초기화, `clearedFrom`, 1건은 유지 |
| `__tests__/calc/stock-multi-item-store.anchor.test.ts` | MI-1-2에 `lateFilingNotified` 승계. 신고일 동기화·`editSavedItem` |
| `__tests__/calc/stock-resume-saved-items.predo.anchor.test.ts` | 종목별 신고일이 다른 저장분의 정렬, 편집기가 빈 경우 유지 |
| `__tests__/calc/stock-penalty-detail-wiring.anchor.test.ts` | ④ 국내·국외 body 게이트 |
| `__tests__/calc/stock-filing-items-validate.anchor.test.ts` | 기한 내 무신고 차단(월말·공휴일 연장 경계, 국외, 다종목) |
| `__tests__/components/stock-penalty-detail-step3.test.tsx` | 토글은 무신고에만 |
| `__tests__/components/stock-penalty-result-basis.test.tsx` · `foreign-stock-penalty-card.test.tsx` · `stock-aggregate-summary-card.test.tsx` | 감면 전·감면액 줄, 감면 0이면 없음 |

기존에 `non_report`를 쓰는 시험 파일(`stock-penalty-base-header`·`stock-result-ro2612-d1`·`stock-filing-penalty-era-card`·`stock-penalty-prior-paid-hint`, 엔진 `case-25-26-penalty`·`filing-penalty-base-era`·`penalty-b4-axis`)은 신고일에 따라 기대값이 바뀔 수 있다. 실행하지 않아 어느 것이 바뀌는지는 확인 필요.

실행은 관련 파일만 `--maxWorkers=2`.

## 7. 브라우저 확인 (구현 뒤)

1. 이력에 주식 단건 2건(하나는 무신고 + 미납 입력)을 만든다 → 「합산신고로 재계산」.
2. 1단계: 안내 카드와 비운 종목명. 목록의 「입력 미완」 표시는 신고일을 넣기 전까지 남는다.
3. 사이드바 「결과」 → 3단계로 이동, 「신고일을 입력하세요」.
4. 3단계에서 신고일 입력 → 「입력 미완」 해제, 「해당 없음」 확인 → 결과. Network 탭에서 `items[*].filingViolation`·`filingDate` 확인.
5. 새로고침 뒤 안내 카드 유지, 초기화 뒤 사라짐.
6. 단건 비상장: 양도 2026-02-20, 무신고, 신고일 2026-09-10 → 결과 카드·신고서 26행·사이드바 금액 일치, body 확인 → 토글 ON → 다시 계산.
7. 신고일 2026-08-01 → 3단계 차단.
8. 국외주식 단건, 2종목 합산에서 6을 반복.
9. 「선택 항목 인쇄」 미리보기에서 감면 줄과 고지, 다크 모드의 토글 OFF 배경.

## 8. 확인 필요

- 다종목에서 종목별 예정신고기한이 섞일 때의 신고 단위 기한(엔진 설계).
- 국내주식을 확정신고기한 뒤 처음 신고할 때 2호 기산점을 예정신고기한으로 두는 것(부동산 모델과 같게 두는 안).
- 예정신고에서 이미 부과된 가산세 부분을 확정신고 기준금액에서 빼는 계산(§47의2⑤)은 이 묶음에서 만들지 않는다. 화면은 비우고 안내만 한다.
- 예정신고분 납부지연가산세를 합산 진입 때 비우는 것은 Q-13의 「가산세 칸을 비운다」를 납부지연까지로 읽은 해석이다(Q-12 사양 6번과 같은 방향).
- 이력에 확정·수정신고 건이 섞여 합산될 때도 같은 칸을 비운다(새 확정신고서로 본다). Q-13 문구는 「예정신고」다.
