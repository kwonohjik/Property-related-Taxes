# 주식 양도세 리뷰 high 묶음 C — 엔진 설계 (ST-56 · ST-57)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(Q-13·Q-14, 재론하지 않는다)
- 짝 문서: `stock-review-high-C.ui.design.md`(UI 담당). 새 파일·키 이름은 그 문서를 따른다
- file:line은 이 작업 폴더의 현재 파일 기준이다(HEAD `de9a4b69f`)
- 범위 밖: ST-55(Q-12). 이 작업 지시는 「답 대기」로 적었지만 `decisions.md`에는 확정으로 적혀 있다. 여기서는 설계하지 않고 맞물림만 5절에 적는다
- 실행한 것: 임시 probe 1개(단건·국외·다종목의 현행 세액, `resolveLateFilingReduction`의 날짜별 감면율). 실행 뒤 지웠다. 기존 테스트·E2E·브라우저는 실행하지 않았다

## 0. 법령 (KoreanLaw 조회, 2027.1.1. 시행본)

| 조문 | 내용 |
|---|---|
| 국세기본법 §47의2① | 법정신고기한까지 신고(예정신고 포함)하지 않으면 20%(부정 40%, 역외 60%) |
| §47의2⑤, §47의3⑥ | 예정신고와 관련해 가산세가 부과되는 부분에는 확정신고의 신고불성실가산세를 적용하지 않는다 |
| §48②2호 | 기한 후 신고 감면. 2027.1.1. 이후 신고분 1주일 75 · 1개월 50 · 3개월 30 · 6개월 20%. 「결정할 것을 미리 알고」 제외 |
| §48②3호라목 | 예정신고기한까지 안 했고 확정신고기한까지 기한 후 신고하면 50%(2호에도 불구하고). 같은 배제 |
| §5① | 기한이 토·일·공휴일·대체공휴일·노동절이면 다음 날 |
| 소득세법 §105①1호 | §94①1·2·4·6호: 양도일이 속하는 달의 말일부터 2개월 |
| §105①2호 | §94①3호 가·나목: 반기 말일부터 2개월. 2017.12.31. 이전 양도분은 분기 말일부터 2개월(법률 제14389호 부칙 §8) |
| §105①3호 | 부담부증여 채무액 해당분: 달의 말일부터 3개월(2017.1.1.부터) |
| §110① | 확정신고 다음 해 5.1.~5.31. |

## 1. ST-56 — 이력 합산 진입이 예정신고의 가산세 선언을 전체에 적용

### 1.1 원인

`lib/calc/stock-aggregate-entry.ts` `buildStockAggregateSession`의 `filingPatch`는 `filingType`·`preliminaryPaidTax`·`preliminaryPaidLocalTax`만 덮는다. 이력의 `filingViolation`·미납 칸·`filingDate`가 남는다. 엔진 `pickFilingAxisInput`(`stock-transfer-aggregate-penalty.ts`)은 위반을 선언한 첫 종목을 골라 **신고 전체 결정세액**에 적용한다.

### 1.2 수정 (엔진 계산은 변경 없음)

1. 신규 `lib/stores/calc-wizard-stock-filing-unit.ts` (UI 설계 1절과 같은 파일)
   - `STOCK_FILING_UNIT_SYNC_KEYS = ["filingDate", "lateFilingNotified"]`
   - `STOCK_FILING_PENALTY_KEYS = ["filingViolation", "isFraudulent", "isInternationalTransaction", "originalFiledTax", "priorPaidTax", "interestSurcharge", "fraudulentPortion", "unpaidTax", "paymentDeadline", "actualPaymentDate", "lateFilingNotified"]`
2. `buildStockAggregateSession`: `forms.length >= 2`일 때 위 가산세 키를 `createInitialStockFormData()` 값으로, `filingDate`를 `""`로 덮는다. 1건이면 지금과 같다.
3. `isElectronicFiling`·`realEstateGroupBasicDeductionUsed`·`foreignTaxMethod`는 가산세 칸이 아니라 두지 않는다.
4. 기납부 자동값의 신고일 묶음(`filingDateOf`, 94행)은 이력 `inputData`를 읽으므로 폼을 비워도 변하지 않는다.

### 1.3 선행 조건 — 신고일 동기화

`updateFormData`(`lib/stores/calc-wizard-stock-store.ts:181`)는 편집기만 고친다. 신고일만 비우면 `validateFilingItems`가 앞 종목의 빈 신고일을 계속 오류로 내고, 사용자는 종목마다 「편집」을 눌러야 한다. UI 설계 1절의 동기화(`updateFormData`·`editSavedItem`·rehydrate·`carryFilingFields`)를 **ST-56보다 먼저** 넣는다.

### 1.4 케이스 매트릭스

H1 = 비상장 대주주, 양도 2026-02-20, 차익 2억(산출 39,500,000), 예정신고. H2 = 같은 금액, 양도 2026-07-10. 합산 산출세액 = 60,000,000 + 97,500,000 × 25% = **84,375,000**.

| # | 입력 | 현행 합산 가산세 | 수정 후 | 결정세액 |
|---|---|---|---|---|
| 56-a | H1 무신고 + H2 정상 | 16,875,000 (84,375,000 × 20%) | 0 | 84,375,000 |
| 56-b | H1 과소신고 + H2 정상 | 8,437,500 (손계산, 10%) | 0 | 84,375,000 |
| 56-c | 둘 다 정상 | 0 | 0 | 84,375,000 |
| 56-d | H1에 미납 10,000,000·기한 입력 | 납부지연 발생 | 0 | 84,375,000 |
| 56-e | 1건만 진입 | 이력 값 유지 | 같음 | 39,500,000 + 이력 가산세 |
| 56-f | 진입 뒤 신고일 입력 + 무신고를 새로 선택(2027-05-31) | — | 8,437,500 (ST-57 감면 50%) | 92,812,500 |

기납부 자동값: H1·H2의 신고일 묶음이 다르면 H1의 39,500,000이 채워지고 추가납부 국세 = 84,375,000 − 39,500,000 = 44,875,000. 현행과 같다.

## 2. ST-57 — 기한 후 신고 감면 미적용 (+ N-15)

### 2.1 원인

- `stock-transfer-finalize.ts:136` `computeStockFilingPenalty`가 `calculateFilingPenalty`에 `lateFiling`을 넘기지 않는다. 감면 판정기 `resolveLateFilingReduction`(`lib/tax-engine/late-filing-reduction.ts`)과 `calculateFilingPenalty`의 감면 분기(`transfer-tax-penalty.ts:520`)는 이미 있다.
- 「결정할 것을 미리 알고」 입력이 없다.
- 국외주식은 `filingDate`가 ④·⑫·⑭·타입 어디에도 없다(`stock-transfer-tax-api-foreign-exit.ts`, `stock-transfer-foreign-schema.ts:148~161`, `route.ts:178~187·279~288`).
- N-15: `validateStep3`(`stock-transfer-tax-validate.ts:132~`)와 ⑫에 「기한 내 신고일 + 무신고」 검사가 없다. 부동산은 `transfer-tax-validate.ts:613~619`가 막는다.

### 2.2 신규 leaf `lib/tax-engine/stock-transfer/stock-late-filing.ts` (순수 함수)

| 함수 | 내용 |
|---|---|
| `stockDeadlineClause(facts)` | 국외주식 → `110-1` / `burdenedGiftValuationAmount` 있음 → `105-1-3` / §94①4(§94② 포함, 회원권 포함) → `105-1-1` / 그 밖 → `105-1-2` |
| `stockStatutoryDeadline(clause, transferDate)` | 역상 기한. `105-1-2`는 2017.12.31. 이전 양도면 분기 말. 휴일 연장은 하지 않는다(`resolveLateFilingReduction`·`isLateFilingWithinDeadline`이 적용) |
| `stockFinalReturnDeadline(transferDate)` | 다음 해 5.31. 국외주식에는 넘기지 않는다 |
| `pickStockLateFiling(axis, unit)` | `axis.filingViolation === "non_report"`이고 `axis.filingDate`가 있을 때만. `unit`의 과세 종목별로 `LateFilingReductionInput`을 만들고, 기한이 지난 종목 중 **감면율이 가장 낮은** 것을 돌려준다. 감면율이 갈리거나 기한이 남은 종목이 있으면 확인 필요 고지(8절 Q-A) |

§94①4 판정은 복제하지 않는다. `stock-classification.ts` `classifySection94`의 「다목 게이트 통과 또는 라목」과 회원권 분기를 작은 export 함수(`resolveSection94_4(facts)`)로 뽑고 `classifySection94`도 그 함수를 부른다. 다목은 토글만으로 성립하지 않으므로(`judgeBlockShareholderGate`) `isOtherAssetGroup`(토글만 보는 화면 술어)을 쓰지 않는다.

### 2.3 고칠 함수

| 파일 | 변경 |
|---|---|
| `stock-transfer-finalize.ts` | `FilingAxisFields`에 `filingDate?`, `lateFilingNotified?`. `computeStockFilingPenalty(determinedTax, axis, unit)` — `unit`은 **필수 인자**(빠뜨리면 타입 오류). `lateFiling`을 `calculateFilingPenalty`에 전달. `unpaid`는 `unpaidTax > 0 && paymentDeadline`일 때만. 결과에 echo. `finalizeStockTax`는 `unit = [input]` |
| `stock-transfer-tax.ts:690` 부근 | echo 1줄 spread |
| `foreign-stock.ts:437` | 명시 객체에 `filingDate`·`lateFilingNotified` 추가, `unit`에 국외 facts, 결과에 echo |
| `stock-transfer-aggregate-penalty.ts` | `computeFilingUnitPenalty(determinedTotal, axis, unit)`, `penaltyEcho`에 감면 echo. `stripItemPenalties`가 종목 행의 echo 5개를 지운다 |
| `stock-transfer-aggregate.ts:669`, `-each-item.ts:92` | `unit` 전달(`inputs[i]` ↔ `processedByIndex[i]`, `calculatedTax > 0 && !isExempt`만 과세) |
| `apply-exempt-zeroing.ts:30` 부근 | 감면 echo 제거 |
| `foreign-stock-aggregate-adapter.ts:161` | `filingUnitIsThisItem`일 때만 echo 복사 |
| 타입 | `StockLateFilingEcho { grossFilingPenalty?, lateFilingReductionRate?, lateFilingReductionAmount?, lateFilingRuleRef?, lateFilingNotice? }`를 leaf에 두고 `StockTransferResult`·`ForeignStockResult`·합산 결과가 extends. `StockTransferInput.lateFilingNotified?`, `ForeignStockInput.filingDate?·lateFilingNotified?` |

echo 규칙: `underReportPenalty`는 감면 후 금액(10원 절사). `grossFilingPenalty`는 10원 절사한 감면 전 금액, `lateFilingReductionAmount = gross − underReportPenalty`(표의 뺄셈이 맞게). 감면율 0이고 고지도 없으면 키를 싣지 않는다.

### 2.4 API 변환·Zod·route (④⑨~⑭)

| 지점 | 변경 |
|---|---|
| ④⑬ 국내 | `stock-transfer-tax-api-filing.ts` `appendStockFilingBody`: `non_report`이고 켜졌을 때만 `lateFilingNotified: true` |
| ④⑬ 국외 | `stock-transfer-tax-api-foreign-exit.ts:95` 부근: `filingDate`(값이 있을 때만, 오늘 날짜로 채우지 않는다)·`lateFilingNotified` |
| ⑨⑩ | enum 변경 없음 |
| ⑪ | 변경 없음 |
| ⑫ | `stock-transfer-tax-schema.ts:448` 부근 `lateFilingNotified: z.boolean().optional()`. `stock-transfer-foreign-schema.ts:154` 부근 `filingDate`·`lateFilingNotified` optional + `non_report`이면 `filingDate` 필수 |
| ⑫ 기한 내 차단 | 신규 `lib/api/stock-late-filing-refine.ts`. **`addStockRefines`에 넣지 않는다** — 합산 `items`가 같은 refine을 타서(`aggregateStockItemSchema`) 앞 종목 기한이 지난 신고까지 막는다. route 단건 국내(96행)·국외(198행)에서 `[data]`로, `stockTransferAggregateInputSchema`의 `superRefine`에서 `items`로 부른다 |
| ⑭ | `stock-transfer-engine-input.ts:182` 부근 `lateFilingNotified`. `route.ts:281` 부근 `filingDate`·`lateFilingNotified`, `FOREIGN_STOCK_DATE_FIELDS`(178행)에 `filingDate`. 국내 `filingDate`는 이미 `STOCK_DATE_FIELDS`에 있다 |
| ⑧ | `validate.ts`·`validate-foreign.ts:399`: 국외 `non_report`이면 신고일 필수. 기한 내 차단은 신고 단위 함수 하나(`isLateFilingWithinDeadline` + `lateFilingWithinDeadlineMessage`, `field: "filingViolation"`)로 두고, **모든 종목 기한 이내일 때만** 막는다. 종목별 루프(`validateFilingItems`)에는 전체 목록을 넘긴다. ⑫와 같은 leaf |
| ①②③ | `lateFilingNotified: boolean` 기본 false(UI 설계 3.4). `carryFilingFields`에 추가 |
| 국외전출세 | 가산세 칸이 없어 변경 없음. 부담부증여 ④(`gift-burdened-stock-transfer-api.ts`)는 `filingViolation: "none"` 고정이라 변경 없음 |

화면의 예정신고 기한 상자·납부기한 hint도 leaf의 기한 함수를 쓰게 하는 것이 UI 설계 요청이다. export해 둔다. `calcPreliminaryDeadline`(`lib/calc/stock-filing-type.ts`)은 이력 묶음(`filingDateOf`)이 쓰므로 이 묶음에서 바꾸지 않는다.

### 2.5 케이스 매트릭스

기본 건 D: 비상장 대주주, 양도 2026-02-20, 산출 39,500,000, 지방 3,950,000, 무신고. 예정기한 2026-08-31, 확정기한 2027-05-31. 지방소득세는 가산세와 무관해 모든 행에서 같다. 현행은 모두 가산세 7,900,000(부정 15,800,000).

| # | 조건 | 감면율 | 가산세 | 결정세액 |
|---|---|---|---|---|
| 57-a | 신고일 2026-09-01 | 50 (라목) | 3,950,000 | 43,450,000 |
| 57-b | 2027-02-01 / 2027-05-31 | 50 | 3,950,000 | 43,450,000 |
| 57-c | 2027-06-01 | 0 (6개월 초과) | 7,900,000 | 47,400,000 |
| 57-d | 2026-09-10, 미리 알고 신고 | 0 | 7,900,000 | 47,400,000 |
| 57-e | 부정행위, 2026-09-10 | 50 | 15,800,000 → 7,900,000 | 47,400,000 |
| 57-f | 역외 부정, 2026-09-10 | 50 | 23,700,000 → 11,850,000 | 51,350,000 |
| 57-g | 과소신고, 2026-09-10 | 없음 | 3,950,000 (echo 없음) | 43,450,000 |
| 57-h | 2026-08-01 / 2026-08-31 | — | ⑧·⑫ 차단 | — |
| 57-i | 라목 켬(§94②), 산출 55,110,000, 2026-05-04(기한 04-30) | 50 | 11,022,000 → 5,511,000 | 60,621,000 |
| 57-j | 57-i의 날짜, 라목 끔 | — | 차단(기한 08-31) | — |
| 57-k | 다목 켬 + 요건 미달 + 라목 끔, 2026-09-10 (§105①2호, 기한 08-31) | 50 | 3,950,000 | 43,450,000 |
| 57-l | 양도 2026-07-10, 신고일 2027-03-02 | — | 차단(2.28. 일요일, 3.1. 공휴일) | — |
| 57-m | 양도 2026-07-10, 신고일 2027-03-05 | 50 + 고지(1주일 75% 확인 필요) | 3,950,000 | 43,450,000 |
| 57-n | 양도 2026-07-10, 신고일 2027-06-05 | 20 (2호) | 6,320,000 | 45,820,000 |
| 57-o | 국외 단건, 산출 9,500,000, 2027-06-05(기한 2027-05-31) | 75 | 1,900,000 → 475,000 | 9,975,000 |
| 57-p | 국외, 2027-07-15 | 30 | 1,330,000 | 10,830,000 |
| 57-q | 국외, 2027-05-31 | — | 차단 | — |
| 57-r | 양도 2015-06-30 / 2015-07-01, 신고일 2015-12-31 | 20 / 50 | 감면 전 금액은 같고 감면이 다르다 | |
| 57-s | 다종목 H1+H2(84,375,000), 2027-05-31 | 둘 다 50 | 16,875,000 → 8,437,500 | 92,812,500 |
| 57-t | 다종목, 2027-06-05 | H1 0 · H2 20 → 0 + 고지 | 16,875,000 | 101,250,000 |
| 57-u | 다종목, 2027-01-01(H2 기한 전) | H1 50 + 고지 | 8,437,500 | 92,812,500 |
| 57-v | 합산 1건(`items` 1개, 57-a) | 50 | 3,950,000 | 43,450,000 |

- 57-r의 2007~2014 구간 납부 요건(`unpaid`)과 부담부증여 3호(2026-02-20 → 5.31. 일요일 → 6.1.)는 leaf 단위 테스트로만 둔다(화면 경로에서 부담부증여는 무신고가 없다).
- 감면율 값(57-a~c, i, l~q, r)은 `resolveLateFilingReduction` 실행으로 확인했다. 57-i의 산출 55,110,000, 57-o의 9,500,000, 다종목 84,375,000은 현행 route 실행값이다.

## 3. 깨질 기존 테스트 (정적 확인 — 실행하지 않음)

| 파일 | 영향과 이유 |
|---|---|
| `__tests__/tax-engine/stock-transfer/filing-penalty-base-era.anchor.test.ts` PE-2-2 | **깨짐** — 2015-06-30 건(20%)과 07-01 건(50%)의 감면율이 갈려 가산세 동일 단언이 실패. 두 건에 `lateFilingNotified: true`를 주면 원래 의도(기준 산식 동일)가 유지된다 |
| `…/case-25-26-penalty.test.ts:32` | **타입 오류** — `computeStockFilingPenalty` 필수 인자 추가. `[]` 전달. 금액 단언은 신고일 2024-08-31(기한 내)이라 불변 |
| `e2e/stock-history-aggregate-entry.spec.ts` SA-4·SA-6 | **깨짐** — 진입 직후 「결과」를 누르는데 신고일이 비어 3단계에서 막힌다(UI 설계 6.1) |
| `__tests__/calc/stock-penalty-detail-wiring.anchor.test.ts` PW-2-1·PW-4-4 | 불변 예상 — 기한 내 신고일 + 무신고지만 `stockTransferInputSchema`를 직접 쓰고(route refine 아님) ⑧을 부르지 않는다. 시나리오가 화면에서는 불가능해지므로 신고일을 2024-09-03 이후로 옮기면 기대액이 바뀐다 — 옮기지 않는다 |
| `…/penalty-b4-axis`, `result-headline-tax`, `stock-result-ro2612-d1`, `stock-filing-penalty-era-card` | 불변 예상 — 기한 내이거나 국외에 신고일이 없거나, 단언이 결과값을 그대로 읽는다 |
| `stock-aggregate-entry.predo` E-3b | 불변 — 선언이 없는 이력 |

## 4. 새 anchor (Do 진입 전 57-a와 56-a를 먼저 실패시킨다)

| 파일 | 케이스 |
|---|---|
| `__tests__/tax-engine/stock-transfer/late-filing-reduction-48-2.anchor.test.ts` | 57-a~g·i·k·m·n·o·p·r, echo 뺄셈 항등식, 기한 leaf(1·2·3호·국외·분기), §94② 판정이 `classifyStockTransfer`의 `basicDeductionGroup`과 같은지 격자 대조 |
| `…/late-filing-aggregate-unit.anchor.test.ts` | 57-s~v, each_item 경로, 종목 행 echo 없음, 비과세 종목은 기한 계산에서 제외 |
| `__tests__/calc/stock-late-filing-wiring.anchor.test.ts` | 폼 → ④ → route 실제 POST: 국내·국외·다종목 각 57-a/57-d 짝(⑫⑬⑭ 누락 검출), 57-h·j·l·q의 ⑧과 ⑫ 동일 판정 |
| `__tests__/calc/stock-aggregate-entry-penalty-reset.anchor.test.ts` | 56-a~f, 11개 키·신고일, 기납부 자동값 불변 |

실행: `npx vitest run <파일> --maxWorkers=2`, 한 번에 하나. PR 전 `__tests__/tax-engine/stock-transfer/`와 `__tests__/calc/`의 주식 파일. 법령 상수는 기존 `LATE_FILING_*`(`legal-codes/common.ts`)를 쓴다. 새 조문 상수를 더하면 manifest에 등록한다.

## 5. Q-12 (a)·(b)와의 관계

- ST-56: 전 종목을 같은 기본값으로 비우므로 (a) 전 종목 같은 값, (b) 편집기 값만 전송 어느 쪽에서도 결과가 같다. Q-12의 직접 입력 새 키는 `STOCK_FILING_PENALTY_KEYS`에 더한다.
- ST-57: 새 입력은 `FilingAxisFields`(엔진)와 동기화 키(폼)에 있어 두 방식 모두 실린다. (b)를 택하면 「편집기에서 가져오는 신고 옵션」에 `filingDate`·`lateFilingNotified`를 포함해야 한다. 기한은 종목별 양도일·분류에서 엔진이 만들어 전송 방식과 무관하다.
- 직접 입력 금액은 자동 계산(감면 후) **뒤에** 덮고, 감면 echo는 「자동 계산한 금액」에 붙는다.

## 6. 커밋 순서

| # | 커밋 | 확인 |
|---|---|---|
| 1 | 키 목록·신고일 동기화(store) | 56-f 전 단계, 기존 store anchor |
| 2 | ST-56 + SA-4·SA-6 갱신 | 56-a~e |
| 3 | ST-57 엔진: leaf·`resolveSection94_4`·finalize·단건·국외·합산·타입·PE-2-2 수정 | 57-a~v 엔진 anchor |
| 4 | ST-57 API: ④⑬⑫⑭ + ⑧/⑫ 기한 내 차단 + ①②③ | wiring anchor |
| 5 | UI(토글·결과·신고서) — UI 담당 | UI 설계 |

3과 4는 한 PR에 둔다. 3만 배포하면 국내는 감면이 적용되는데 「미리 알고」를 끌 수 없다.

B 묶음 커밋 0(`stock-transfer-aggregate.ts`의 `processItem` 이동, `stock-transfer-tax.ts` echo 분리)이 먼저 들어가면 rebase만 하면 된다. C의 두 파일 변경은 각 1~2줄이다.

## 7. 800줄

| 파일 | 현재 | 증가 | 조치 |
|---|---|---|---|
| `stock-transfer-aggregate.ts` | 775 | +2 | B의 분리에 맡긴다. 타입은 leaf에서 extends |
| `StockFilingFormTableHelpers.ts` | 778 | UI | 라벨 조립을 다른 파일로(UI 설계 3.5) |
| `stock-transfer-tax.ts` | 748 | +1 | 추가 조치 없음 |
| `calc-wizard-stock-normalize.ts` / `-form-types.ts` | 731 / 713 | +1 / +3 | 추가 조치 없음 |
| `Step3.tsx` | 708 | UI | 토글은 `PenaltyDetailBlock` |
| `stock-classification.ts` | 691 | 순증 ≈ 0 | 추출만 |
| 타입 파일 | 1897 | +5 | 타입 전용 예외 |

## 8. 결정이 필요한 것 · 확인 필요

결정이 필요한 것(괄호는 이 설계의 기본값)

- Q-A 다종목에서 예정신고기한이 달라 확정기한 뒤 감면율이 갈릴 때. (가장 낮은 감면율 + 확인 필요 고지 — 57-t 16,875,000. 가장 늦은 기한 기준이면 13,500,000)
- Q-B 국내 「확정신고」 유형 + 무신고를 확정기한 뒤에 신고할 때 2호 기산점. (부동산과 같게 예정신고기한 — D를 2027-06-05에 신고하면 7,900,000. 확정신고기한 기산이면 75%로 1,975,000)
- Q-C 무신고로 저장된 예정신고 이력의 산출세액을 지금처럼 기납부세액으로 자동 채우는 것(`paidTaxOf`·`computeStockAutoPriorPaid`는 위반 선언을 보지 않는다). 이 묶음에서는 바꾸지 않는다.

확인 필요

- §48②3호라목 구간에서 2027년 1주일 75% 적용 여부(기존 leaf가 고지한다).
- 2010년 이전 양도분의 주식 예정신고 기한 규정.
- 부동산의 이력 합산 진입(`transfer-aggregate-entry`)에 같은 문제가 있는지.
- 3절의 「불변 예상」 테스트는 실행하지 않았다.
