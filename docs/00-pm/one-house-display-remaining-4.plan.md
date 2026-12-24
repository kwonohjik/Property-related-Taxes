# 1세대1주택 판정기 리뷰 후속(#4653~#4713) — 남은 화면 결함 4건 · §155⑳ A 장특 코드·분할 · 표지 없는 조기 반환(다필지) · 다건 명세서 배제 사유 · 일반건물 축 B 지분 안분 표 합계 · 수정 계획서

- 상태: **사용자 결정 대기** (P4-Q1 ~ P4-Q10)
- 버전: v1.1 (v1.0 적대적 검토 18건 반영 — 맨 끝 「검토 반영(v1.1)」)
- 날짜: 2026-12-24
- 질문 번호: 이 문서의 질문은 **P4-Q1~P4-Q10**이다. 메모리 `project_one_house_review_2026_12_22.md`의 Q-1~Q-9(3차 리뷰 결정 — 특히 재제안 금지인 12-23 Q-9 「표1로 통일」)와 다른 번호다.
- 사용자 지시: 「남은 기존 결함 4건 - 수정 계획서 작성해」 — 메모리 `project_one_house_review_2026_12_22.md` 「남은 기존 결함(확인 필요, 미착수)」 줄의 앞 4건을 다룬다.
  - D1: §155⑳ A(RH-A2 표2) 결과의 ⑯ 코드 02
  - D2: 표지 없는 결과(옛 이력 2주택 표1 + 화면 거주 ≥ 24) → 「표2」·재안분
  - D3: 다건 명세서에 배제 사유 미표시
  - D4: 일반건물 축 B 지분 안분 표의 기준시가 합계가 지분 수 배(메모리에는 「실측 안 함」 — 이번에 실측)
  - 같은 줄의 다섯째 「부분 0 기준시가 행 부분합」은 이번 4건에 넣지 않았다(§범위 밖).
- 근거 문서
  - `docs/review/one-house-exemption-2026-12-22/report.md` — 1주택 판정기 3차 리뷰
  - 메모리 `project_one_house_review_2026_12_22.md` — #4633~#4713 이력과 사용자 결정(재제안 금지 포함)
  - `docs/00-pm/mokdong-share-followups.plan.md:177` — 안분 표 축 B 범위 좁히기 경위(D4)
  - `docs/review/one-house-exemption-2026-10-10/report.md:2344` — S06-8 「기대」(P4-Q5 관련)
- 인용 기준: 워크트리 `ancient-foraging-steele`, 브랜치 `docs/one-house-display-remaining-4-plan` = origin/master **`a52e630f0`**(#4713·#4714·#4716 머지 뒤). 소스는 고치지 않았다. 이 문서의 file:line은 모두 이 커밋에서 열어 확인했다.
- 실측 방법: 결함마다 임시 probe 1개(모두 지움 — 부록 A). 세율은 mock(`makeMockRates` 등).
  - D1: 폼 → ④ → route(⑫⑭) → 엔진 → `buildRows`·`buildAggregateRows`·`buildStatementItems`
  - D2: 엔진 결과 + 화면 함수(`buildStatementItems`·`buildRows`·`resolveLthdFilingCode`), 옛 결과는 결과에서 표지를 지워 모사
  - D3: `calculateTransferTaxAggregate` → `aggregateToFilingResult` → `buildStatementItems`(aggregate 메타)
  - D4: ⑧ `validateStepDetailed`(0~4단계 통과) → ④ `callTransferTaxAPI` 본문 → `POST /api/calc/transfer` → `BundledAllocationCard` jsdom 렌더
- 세액 영향: **4건 모두 없다.** 틀리는 것은 표시 칸(코드·분할·비고·근거·합계)뿐이다. 근거는 각 절 「세액 영향」.

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| P4-Q1 | D1·D2: ⑳ A와 다필지 결과의 표시 신호를 어디서 고칠지 | **(a)** 엔진 반환에서 고친다 — ⑳ A = 보유·거주 sub-step(⑳ A에는 결과 표지 `lthdTable2OneHouseAxis`를 싣지 않는다 · 부모 step은 P4-Q10), 다필지 = P4-Q3 |
| P4-Q2 | 옛 결과용 대체 판정(`table2Fallback` 「거주 ≥ 24 = 표2」 · `splitLtDeduction` 부동소수) | **(a)** 그대로 둔다 — 화면이 저장 결과를 다시 그리는 경로를 찾지 못했다(§2.1) |
| P4-Q3 | D2: 다필지 토지 수정 방식(숨은 거주 ≥ 24 입력이 재현되지 않아도(V-4) 넣을지 포함) | **(a)** 넣는다 — 결과 표지 한 줄(일반 경로 표1 토지 결과와 같은 모양 · 「계산 과정」·PDF 단계 줄 늘지 않음). (b) 보유 sub-step(`mpLtd > 0`일 때만) · (c) 빼고 ⑳ A만 |
| P4-Q4 | D1: RH-A1(12억 이하 전액 비과세)의 장특 392,000,000 표시 | **(a)** 이번에는 sub-step·⑯ 01만 맞춘다 — 단 ③ 세율구분 빈칸(#4670) + ⑯ 01 조합이 된다(§8). 일반 경로처럼 0·빈칸으로 바꾸는 (b)는 별건 |
| P4-Q5 | D1: ⑳ A2 장특을 영 §160①2호 안분(134,400,000)으로 보일지 | **별건**으로 둔다 — 이번 sub-step은 현행 보고값(전체 기준 672,000,000)에 맞춘다 |
| P4-Q6 | D3: 다건 명세서 배제 사유를 어디에 보일지 | **(a)** 자산별 산식 + 비고 뒤에 「· 장특 배제 — 자산명: 사유」(전부 배제면 배제 묶음만) |
| P4-Q7 | D3: 다건 자산별 펼침 카드 장특 행도 배제 0원에 「0 — 사유」로 보일지 | **이번에는 안 한다** — 중과 자산 문장 중복(V-12)을 먼저 잰 뒤 별건 |
| P4-Q8 | D4: 지분 안분 표 수정 방식 | **(a)** 화면만 — 지분별 묶음(머리·소계) |
| P4-Q9 | D4: 맨 아래 합계 행의 기준시가·비율 칸 · 지분 머리 행 라벨·양도가액 출처 | 합계 기준시가·비율 = **빈칸 「—」** · 머리 행 = **「자산 k (지분 r%)」**(기존 `GbResultBlocks.tsx:57-58` `shareName`과 같은 글자) · 머리 행 양도가액·지분율 = **route echo**(`shareFormulaEcho`·`shareBlockEcho`) |
| P4-Q10 | D1: ⑳ A sub-step 위에 부모 「장기보유특별공제」 step을 함께 낼지 | **(a)** 낸다 — 일반 경로 `pushLongTermHoldingSteps`(`transfer-tax-lthd-steps.ts:239`)와 같은 모양. 안 내면 sub-step이 「비과세 양도소득금액」 줄 아래에 매달린다 |

공통 관례(다시 묻지 않음 — §6): useEffect → store 미러링 금지 · 엔진 변경은 14지점 점검(이번엔 ⑦만) · 재제안 금지 결정(메모리 12-23 Q-9(표1 통일) · #4713 비고 문구 · ⑳ B 짝 카드 A · #4698 묶음 규칙)은 건드리지 않는다 · 신고서 양식에는 사유 문구를 넣지 않는다.

## 0. 한 줄 요약

네 결함 모두 **엔진 세액은 맞고 화면 표시만 틀린다.**
- D1·D2는 같은 뿌리다. 엔진의 일부 조기 반환(⑳ A, 다필지 토지)이 일반 경로의 표시 신호(보유·거주 sub-step 또는 표지)를 싣지 않는다. 그래서 화면이 「옛 결과」로 보고 추정한다. ⑳ A는 ⑯가 02로 찍히고 분할이 1원 어긋난다. 다필지 토지는 화면 거주 ≥ 24면 「표2」로 재안분된다. 엔진이 표시 신호(⑳ A = 보유·거주 sub-step, 다필지 = 결과 표지 — P4-Q3)를 내면 단건·다건·명세서·⑯이 한꺼번에 맞춰진다(PR-1).
- D3은 다건 명세서가 자산별 사유 echo(`p.lthdExclusionReason`, 2026-12-07부터 있음)를 읽지 않아 미등기·중과 자산을 「보유 3년 미만 또는 비적용 자산」으로 적는다(PR-2).
- D4는 일반건물 축 B 지분 안분 표가 지분마다 물건 전체 기준시가를 행에 찍고 합계를 전 행 합으로 내서, 합계가 지분 수 배(60/40이면 800,000,000)인데 비율 칸은 「100%」다(PR-3).

---

## 1. D1 — §155⑳ 시나리오 A(표2) 결과의 ⑯ 코드·보유분/거주분

### 1.1 현상 (실측 · probe `__probe_oh_d1` · 시료 = `__tests__/calc/rh-b-lthd-residence-split-display.anchor.test.ts`의 `formA`: 강남 · 2015-01-01 취득 · 2026-09-18 양도 · 취득가 3억)

단건 — 엔진 세액 아래 열은 모두 화면에 보이는 값이다.

| 시료 | 엔진 결과 | ⑯ | 신고서·명세서 보유 / 거주 | 명세서 비고·근거 | 맞는 값 |
|---|---|---|---|---|---|
| P1 RH-A2 · 15억 · 거주 48개월 | 장특 672,000,000(56%) · 세액 22,709,500 · sub-step 없음 · 표지 없음 | **02** | 480,000,001 / 191,999,999 | 「1세대1주택 표2 적용」 · §95② 표2 | ⑯ **01** · **480,000,000 / 192,000,000** |
| P6 RH-A2 · 거주 30개월 | 576,000,000(48%) | **02** | 480,000,001 / 95,999,999 | 표2 | 01 · 480,000,000 / 96,000,000 |
| P3 RH-A2 · 상생임대 · 본인 거주 0(12개월도 같음) | 480,000,000(40%) · 세액 37,493,500 | **02** | 480,000,000 / 0 | **「표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)」 · §95② 표1** | 01 · 480,000,000 / 0 · 「1세대1주택 표2 적용」 · §95② 표2 |
| P4 RH-A1 · 10억 · 전액 비과세 | `isExempt` true · 장특 **392,000,000** 보고 | **02** | 280,000,001 / 111,999,999 | 표2 | 표를 둔다면 01 · 280,000,000 / 112,000,000 (표시 방침 = P4-Q4) |
| 대조 P5 · 같은 사실 일반 1주택 15억(⑳ 없음) | 장특 134,400,000(과세분 2.4억 × 56%) · 세액 22,709,500 · sub-step 96,000,000 / 38,400,000 | 01 | 96,000,000 / 38,400,000 | 표2 | — |
| 대조 P7 · 일반 1주택 10억 전액 비과세 | 장특 0 | 빈칸 | — | — | — |

- 맞는 값의 산식(`applyRateFraction` 실측): 1,200,000,000 × 40% = 480,000,000 · × 16% = 192,000,000 · × 8% = 96,000,000 · 합 × 56% = 672,000,000. A1은 700,000,000 × 40% = 280,000,000 · × 16% = 112,000,000.
- 1원 차이는 부동소수 때문이다. JS `Math.floor(672,000,000 × 0.16 / 0.56)` = 191,999,999, 정수 `× 16 / 56` = 192,000,000. 그래서 명세서 산식 문장 「672,000,000 × 거주율 16% ÷ (보유율 40% + 거주율 16%) = 191,999,999」는 **산수 자체가 틀린 문장**이다.
- 단일 자산 ⑳ A 결과에는 엔진의 보유/거주 분할이 없다. `formulaTrace`에는 `gain95Table1`·`gain95Table2`만 있고, 파트별 echo `partsLthd`는 토지·건물 분리 취득일 때만 있다. 화면 값은 `splitLtDeduction`이 폼 거주 개월로 다시 나눈 값이다.

다건 — P2: A2 15억 주택 + 토지 3억

- 집계 echo `filingDisplay`가 `{}` → 신고서 주택 열이 거주 ≥ 24 휴리스틱으로 480,000,001 / 191,999,999, 주택 열 ⑯ **02**.
- 명세서 **자기모순**: 장특 줄 비고는 「표1 적용 — 거주분 0」·근거 §95② 표1인데, 같은 표 거주 기간분 줄에는 자산별 191,999,999, 합계 191,999,999가 찍힌다. 두 자산이 모두 `general_table1` 묶음으로 잡혀 `useTable2`가 false인데, 자산별 분할은 `isTable2Applied(p.steps, rms >= 24)`로 표2를 쓰기 때문이다.
- 맞는 값: 주택 열 ⑯ 01 · 480,000,000 / 192,000,000 · 비고 「자산별 적용 표 — 표2: 주 자산(주택) · 표1: 자산 2」.

영향 화면: 단건 신고서 표(⑯·보유·거주분 행) · 합산 신고서 표(자산 열) · 상세명세서(단건·다건 값·비고·근거) · PDF ⑯ 칸(`lib/pdf/ResultPdfTransferSections.tsx:103·:498` → `buildFilingCodePdfRows` → `buildRows`) · 인쇄(같은 컴포넌트) · **결과 화면 「계산 과정」 단계 목록과 PDF 「계산 단계」**(수정 뒤 새 step 줄이 늘어나는 곳 — 아래).
- PDF 「계산 단계」: `lib/pdf/ResultPdfDocument.tsx:532-535`가 `r.steps`를 그대로 받고 :601-616이 한 줄씩 그린다(출력 항목 「핵심 결과·계산 내역」 `SCREEN_PDF` — `lib/print/transfer-print-sections.ts:80`). `step.sub` 처리가 없어 sub-step도 들여쓰기 없이 한 줄이고, 화면과 달리 `legalBasis`를 sub-step에도 찍는다(:610). `lib/pdf`에 `거주 기간분|보유 기간분|splitLtDeduction|table2Fallback|isTable2Applied` grep 0건 — PDF 본문에 보유·거주분 **값** 행은 없다(V-6 닫음).
- 화면 「계산 과정」: `DetailedCalculationStatementCard.tsx:225-255` — `sub`는 들여쓰기(`pl-8`)·근거 숨김(`step.legalBasis && !step.sub`). 부모 step 없이 sub-step만 내면 바로 앞 줄 아래에 매달린다(§1.4 P4-Q10).

세액 영향: **없다.**
1. 세액은 `rheTaxResult`(과세표준)에서 나오고 장특 sub-step은 표시용이다.
2. P1(⑳ A2) 22,709,500 = P5(일반 1주택) 22,709,500.
3. 수정 뒤 anchor로 세액 불변을 고정한다(§1.5 T1·T2).

### 1.2 원인 (file:line — `a52e630f0`)

1. 엔진 ⑳ 조기 반환 `lib/tax-engine/transfer-tax-rental-housing-step.ts`(744줄)
   - :512-514 장특 = `housingGain − gain95Applied`(A는 `gain95Table2`) — 주택 양도차익 **전체**에 표2.
   - :515-529 보유 sub-step은 `rhe.appliedTable !== "table-2" && rheLongTermDeduction > 0`(시나리오 B)일 때만 낸다. 주석 :520 「A(`table-2`)는 대상이 아니다 — 보유 sub-step만 내면 표2 결과가 표1로 읽힌다.」
   - 반환 객체에 `lthdTable2OneHouseAxis` 없음 — 파일 안 grep 1건은 주석 :517뿐(설정 0건).
   - 이 경로의 단계(P1 실측 — 검토 probe `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-rev.txt`): 「양도차익 계산」 → 「장기임대주택 보유자 거주주택 비과세 특례」 → 「비과세 양도소득금액」. 부모 「장기보유특별공제」 step이 없다 — `pushRentalTaxStageSteps`(`transfer-tax-rental-housing-step-notices.ts:180-262`)가 싣는 장특 관련 줄은 중과 배제 고지(:198)뿐. 그래서 명세서 단건 장특 줄 산식은 대체 문구 「과세대상 양도차익 × 56% (보유 + 거주)」(`DetailedStatementLthdItems.ts:102·:113-119`)다. 장특 연수는 :248 `holdYears`, :252 `liveYears = floor(residencePeriodMonths/12)`.
2. 표2 판정 술어 `components/calc/results/transfer/lthd-split-display.ts`
   - :47-61 `isTable2Applied`는 sub-step이 없으면 fallback 인자를 그대로 돌려준다.
   - :73-75 `table2Fallback` — `result.lthdTable2OneHouseAxis === undefined ? residenceMonths >= 24 : false`.
3. ⑯ `components/calc/results/transfer/filing-form-codes.ts:70` — `isTable2Applied(result.steps, false)`: sub-step이 없으면 언제나 `general_table1` → 02. 단건 `FilingFormTableHelpers.ts:689`, 다건 `FilingFormTableAggregateHelpers.ts:424`, 명세서 묶음 판정 `DetailedStatementLthdItems.ts:143-146`이 모두 이 함수를 쓴다.
4. 단건 분할 — `FilingFormTableHelpers.ts:544-549`(`isRHTable1Only`는 table-1만 거름 → A는 `table2Fallback(result, residenceMs)`) → :585-593 `resolveLthdSplit` → `FilingFormTableDateHelpers.ts:172-196` `splitLtDeduction`(:194 부동소수). 명세서 `DetailedStatementLthdItems.ts:153-155`가 같은 술어라 화면 거주 < 24(상생·통산)면 「표1」로 적힌다.
5. 다건 — `lib/tax-engine/transfer-tax-aggregate-display-echo.ts:270-296` `resolveLthdPartsEcho`가 sub-step·재개발·배율초과·표지가 모두 없으면 `{}` → `FilingFormTableAggregateHelpers.ts:298-303`이 `residenceMs >= 24` 휴리스틱. 명세서는 `DetailedStatementLthdItems.ts:149-155`(묶음 = 표1)와 :197(자산별 = 거주 ≥ 24 → 표2)이 다른 술어 → 위 자기모순.
6. 기존 echo(#4653·#4670)와의 관계 — `transfer-tax-one-house-unit.ts:139-151` `toHouseVerdict`는 결과 표지 대신 `rentalA`(RH-A1·A2)로 `oneHouseForTable2`를 직접 만든다(결과 객체엔 표2 표지가 없음). #4670은 `rateClause` 등 세율 echo만(:657-666) — 장특 표 신호와 무관.

### 1.3 법령 (KoreanLaw MCP 원문)

- 「소득세법 시행령」 MST 292131(시행 2026.12.3.) §155⑳ 전단: 「…그 밖의 1주택을 국내에 소유하고 있는 1세대가 … 해당 1주택(이하 이 조에서 "거주주택"이라 한다)을 양도하는 경우에는 국내에 1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용한다.」 → 시나리오 A는 1세대1주택이다.
- 「소득세법 시행규칙」 [별지 제84호서식 부표 1] <개정 2024. 3. 22.> 작성방법 12(get_annexes bylSeq 008400):
  - 「1세대1주택 | 01 | … (「소득세법」 제95조제2항 표2) … ’20.12.31.까지 양도분은 3년 이상 보유 24%부터 매년 8%씩 …」
  - 「1세대1주택 외 | 02 | … (「소득세법」 제95조제2항 표1)」
  - → 엔진이 표2로 공제한 ⑳ A 결과의 ⑯ 정답은 01.
- 같은 시행령 §160① 2호: 「고가주택에 해당하는 자산에 적용할 장기보유특별공제액 = 법 제95조제2항에 따른 장기보유특별공제액 × (양도가액 − 12억원)/양도가액」 — D1 범위 밖 별건(P4-Q5).

### 1.4 수정안

- **안 A (P4-Q1 추천) — 엔진이 ⑳ A 반환에 보유·거주 sub-step을 낸다.**
  - 위치: `transfer-tax-rental-housing-step.ts` :515-529 옆에 `appliedTable === "table-2" && rheLongTermDeduction > 0` 분기. 이 파일은 744줄(750 위험구간 직전)이라 분할 산식은 `transfer-tax-rental-housing-lthd-parts.ts`(159줄)에 새 함수로 두고 step 파일에는 호출 몇 줄만 남긴다(File Size Policy 「기회주의적 분리」).
  - 분할 규약 — 일반 경로 `transfer-tax-lthd-steps.ts:356-397` 「직접 산식」과 같은 leaf를 쓴다. 일반 경로 `pushLongTermHoldingSteps`(`transfer-tax-lthd-steps.ts:127`)를 그대로 재사용할 수 있는지는 Do 전 anchor로 정한다(V-2 — 인자 `isOneHousehold`·`householdHousingCount: 1`·`meetsTable2Residence`·양도 시기).
    - 거주분 = `applyRateFraction(주택분 양도차익, 거주%, 100)`
    - 보유분 = 장특 총액 − 거주분. 배율초과 `nbl.longTermDeduction`·나중 취득 토지분 `laterLand.longTermDeduction`(표1)은 보유분에 들어간다(V-3).
    - 파트 분리 취득(`partsLthd`)이면 `splitDetail` 파트 echo(`holdingDeductionAmount`·`residenceDeductionAmount`) 합.
    - 2009~2020 양도분(표2 보유 8% 단일축)은 보유 sub-step에 `lthdTable2HoldingOnly: true`, 거주분 0.
    - 중과로 장특이 배제되면(0원) 내지 않는다.
    - 두 sub-step 모두 `legalBasis: TRANSFER.LONG_TERM_DEDUCTION` · `sub: true` → 거주 0원이어도 `isTable2Applied`가 표2로 읽는다(`lthd-split-display.ts:58`).
  - **부모 step과 삽입 위치(P4-Q10)** — 지금 ⑳ A 단계 목록에는 부모 「장기보유특별공제」 step이 없다(§1.2-1). :515 자리에 sub-step만 넣으면 바로 앞 줄 「비과세 양도소득금액」 아래에 들여쓰기로 매달린다(`DetailedCalculationStatementCard.tsx:229-231` — 실제 렌더 모양은 확인 필요, V-20).
    - (a) 추천: 부모 step `{ label: "장기보유특별공제", amount: rheLongTermDeduction, legalBasis: TRANSFER.LONG_TERM_DEDUCTION }`(일반 경로 `transfer-tax-lthd-steps.ts:239`와 같은 라벨)을 sub-step 바로 앞에 함께 낸다. `pushLongTermHoldingSteps` 재사용(V-2)이 되면 부모가 함께 따라온다.
    - 부모 step을 내면 소비처 2곳이 그 `formula`를 읽는다 — 명세서 단건 장특 줄 산식 `findStepByLabel(result.steps, "장기보유")`(`DetailedStatementLthdItems.ts:102·:113`)와 다건 자산 카드 장특 행 `getStep("장기보유특별공제")`(`MultiTransferPropertyBreakdown.tsx:322·:441`). 둘 다 `label.includes` 매칭이라 같은 경로의 「장기보유특별공제 배제 — 다주택 중과」(`transfer-tax-rental-housing-step-notices.ts:198`)와 먼저 맞을 수 있으나 그 경우 장특 0원이라 부모 step을 내지 않는다.
    - (b) ⑳ B 선례(`transfer-tax-rental-housing-step.ts:522-530` — sub-step만)를 그대로 따른다. ⑳ B도 지금 같은 모양(「비과세 양도소득금액」 뒤 sub-step)이며 이번 범위에서 고치지 않는다(§7).
  - 결과: ⑯ 01(단건·다건·명세서·PDF가 같은 술어) · 다건 `resolveLthdPartsEcho` 첫 분기가 sub-step을 echo해 휴리스틱이 꺼짐 · 명세서 묶음 「표2: 주택 · 표1: 토지」 · 엔진 산식 「1,200,000,000 × 16% = 192,000,000」로 1원 오차와 틀린 산식 문장이 사라짐 · 상생·통산(거주 < 24)도 표2.
  - **함정 — 표지만 싣지 말 것**: sub-step 없이 `lthdTable2OneHouseAxis`만 실으면 `table2Fallback`이 false가 되고 `resolveLthdPartsEcho`가 보유분 전액을 돌려줘 **표1로 떨어진다.** P4-Q1 추천은 표지를 싣지 않는 것이다(sub-step만으로 모든 술어가 표2를 읽음). `toHouseVerdict` :151 `houseTable1ByRentalUnits`는 `=== false`만 보므로 영향 없음.
- 안 B — 화면만: `table2Fallback`(:73-75)과 `filing-form-codes.ts:70` fallback, 다건 `FilingFormTableAggregateHelpers.ts:303`·`DetailedStatementLthdItems.ts:197`에 `rentalHousingExceptionDetail?.applied && appliedTable === "table-2" → true`. 장점: 엔진 무변경. 단점: 분할은 여전히 화면 재계산(1원 오차·산식 문장) · 경로별 술어가 화면에 퍼짐.
- 안 C — A + B를 옛 이력 fallback으로: §2.1 실측(옛 결과가 화면 빌더에 닿는 경로 없음)으로 fallback의 대상이 없어 추천하지 않는다(P4-Q2).
- 14지점: 입력 필드 신설 없음 → ①~⑥·⑧·⑨~⑭ 해당 없음. 결과에 들어가는 것은 기존 라벨의 `steps` 항목뿐, 화면 코드는 바뀌지 않고 ⑦ 표시값만 바뀐다. 「계산 과정」(화면)과 PDF 「계산 단계」 목록에 줄이 늘어난다(P4-Q10 (a)면 부모 1 + sub-step 2 · PDF는 들여쓰기 없이 근거까지 한 줄씩 — §1.1).

### 1.5 테스트 계획 (D1)

anchor — 수정 전 red → 수정 후 green. 기대값은 손계산(§1.1) — 엔진 출력 복사 금지.

| # | 시료 | 기대값 |
|---|---|---|
| T1 | P1 단건 | ⑯ "01" · 신고서·명세서 480,000,000 / 192,000,000 · 엔진 sub-step 2개(거주 `legalBasis` 있음) · 세액 22,709,500 불변 · P4-Q10 (a)면 부모 「장기보유특별공제」 step 672,000,000 1개가 sub-step 바로 앞에 있고 명세서 단건 「장기보유특별공제」 줄 산식이 그 step의 `formula`(대체 문구 「과세대상 양도차익 × 56% (보유 + 거주)」가 아님) |
| T2 | P3 상생 거주 0 | ⑯ "01" · 480,000,000 / 0 · 비고 「1세대1주택 표2 적용」 · 근거 「소득세법 §95② 표2」 · 세액 37,493,500 불변 |
| T3 | P2 다건 | 주택 열 ⑯ 01 · 토지 열 02 · 주택 480,000,000 / 192,000,000 · 명세서 비고 「자산별 적용 표 — 표2: … · 표1: …」 · 「거주분 0」 없음 |
| T4 | P6 거주 30개월 | 480,000,000 / 96,000,000 |
| T5 | 분리 취득 ⑳ A | `__tests__/components/appurtenant-land-lthd-95-0-1.ui.anchor.test.tsx` 시료(:80-95)에서 sub-step 합 = 파트 echo 합. 기대값은 그 테스트의 식에서 손계산: 보유 = 토지 `1,400,000,000 × 26%` 364,000,000(:86) + 건물 `300,000,000 × 16%` 48,000,000(:87) = 412,000,000 · 거주 = 건물 `300,000,000 × 8%` 24,000,000(:88). 412,000,000은 파일에 리터럴로 없다(합산값). 기존 split-2col 단언 불변 · 이 시료의 현재 ⑯(`ambiguous` 빈칸 여부)는 V-5 |
| T6 | 2009~2020 양도 ⑳ A | 엔진 단위 `__tests__/tax-engine/rental-housing-exception/rh-155-20-era-d1.anchor.test.ts` 시료에서 보유 sub-step `lthdTable2HoldingOnly` · 거주 0. ⑯ 01 단언은 엔진 테스트에 화면 함수가 없으므로 같은 사실로 폼 → ④ → route harness 시료를 따로 만들어 단언한다 |
| T7 | P4 RH-A1 10억 전액 비과세 | P4-Q4 (a)면: sub-step 280,000,000 / 112,000,000(손계산 §1.1) · ⑯ 01 · 세액 0 · 장특 392,000,000 불변 · ③ 세율구분 빈칸 그대로(#4670 — 검토 probe 실측 「세율구분 코드 = undefined」). P4-Q4 (b)면 이 행은 별건 계획으로 옮긴다 |
| T8 | 회귀 | 시나리오 B 단언(`rh-b-lthd-residence-split-display.anchor.test.ts` B1·B2·다건) 불변 · 메모리 12-23 Q-9(표1 통일) §89² 표1 단언(`rental-155-20-article-89-2-gate-n01.anchor.test.tsx:155`) 불변 |

- 의도적으로 뒤집히는 기존 단언 1건: `rh-b-lthd-residence-split-display.anchor.test.ts:182-191` 「[대조] 시나리오 A는 보유 sub-step만 내지 않는다」의 `steps.some(HOLDING)` false → 「보유·거주 sub-step 둘 다 있음, 거주 > 0」으로 바꾼다(memory 「공유 단언 반전 함정」 — 이 한 건만 바꾸는지 diff로 확인).
- (v1.0의 T7 후보 「sub-step을 지운 사본에서도 ⑯ 01」은 안 C 전용이라 P4-Q2 (a)면 쓰지 않는다. v1.1의 T7은 P4 RH-A1 anchor다.)

뮤테이션(각각 해당 anchor red 확인 후 원복):
- ① 새 분기 조건을 `!== "table-2"`로 되돌림 → T1·T2
- ② 거주 sub-step `legalBasis` 제거 → T2(거주 0)
- ③ nbl·laterLand 장특을 보유분에서 뺌 → §2.6 T4′ 합 불변식(보유 + 거주 = `longTermHoldingDeduction`)
- ④ `lthdTable2HoldingOnly` 제거 → T6
- ⑤ 표지만 싣고 sub-step 생략 → T1(표1 하락 함정 고정)

E2E·Playwright: ⑳ A 15억·거주 48 입력 → 신고서 표 ⑯ 「01」, 보유 480,000,000 · 거주 192,000,000, 명세서 비고·근거 → 「계산 과정」에서 새 줄이 어느 줄 아래에 붙는지(P4-Q10 · V-20) → 인쇄 미리보기 ⑯ → PDF 「계산 단계」에 새 줄(근거 포함)이 한 줄씩 나오는지. 다건(주택 + 토지) 1회. 브라우저 확인은 아직 하지 않았다.

---

## 2. D2 — 표지 없는 결과의 장특 「표2 추정」(`table2Fallback`)

### 2.1 「옛 이력」 경로는 지금 화면에서 닿지 않는다 (코드 판독)

- 저장소 복원에서 `result`가 빠진다: `lib/stores/calc-wizard-store.ts:365-368`, `lib/stores/multi-transfer-tax-store.ts:296-299`.
- 결과 주입 지점은 새 API 호출 두 곳뿐: `app/calc/transfer-tax/TransferTaxCalculator.tsx:307-309`(`callTransferTaxAPI`), `app/calc/transfer-tax/multi/MultiTransferTaxCalculator.tsx:348-349`.
- 이력 「편집」은 폼만 되돌린다: `lib/calc/transfer-resume-entry.ts`(`reset()` → `updateFormData` → `setStep(0)`).
- 이력 드로어는 요약 숫자만: `components/history/HistoryDetailDrawer.tsx:65-200`. 수정신고·합산·다건 불러오기는 `resultData`에서 결정세액 같은 숫자만 읽는다(`lib/calc/transfer-amendment-entry.ts`, `transfer-multi-load-entry.ts:34`, `HistoryAggregateSelectModal.tsx:56`). PDF는 현재 화면 결과를 넘긴다(`TransferTaxResultViewHelpers.tsx:39`).
- §104⑤ 교차 계산 `app/calc/cross-104-5/Cross1045Client.tsx`도 저장된 `resultData`를 직접 읽지만 숫자만이다 — :224-232 `basicDeduction`, :272-276 `reductionAmount`, :300-305 `calculatedTax`/`calculatedTaxByGroups`. :662에서 `CrossResult`(:680)로 넘기는 `realEstateResult`는 :752 `crossLawChangeNotices`에만 쓰인다. 명세서·신고서 빌더로 가지 않는다.
- ⇒ 옛 `resultData`가 명세서·신고서 빌더에 들어가는 경로를 **찾지 못했다.** 실제로 남은 결함은 **현행 엔진의 표지 없는 조기 반환 2곳**이다: 다필지 토지(표가 틀림), ⑳ A(표는 맞고 분할 1원·⑯ 02 — §1과 같은 원인).

### 2.2 현상 (실측 · probe `__probe_oh_d2_marker` · mock 세율: 표1 연 2%, 표2 4%+4%)

| 케이스 | 장특 총액·율 | 표지 / 보유·거주 sub-step | 화면(명세서 = 신고서) | 올바른 값 |
|---|---|---|---|---|
| E1 일반 2주택 10년, 거주 36(현행) | 280,000,000 · 20% | false / 없음 | 280,000,000 / 0 · 「표1 적용」 · ⑯ 02 | 같음 ✅ |
| E1′ E1에서 표지 제거(옛 결과 모사) | 같음 | 없음 / 없음 | **215,384,616 / 64,615,384** · 「1세대1주택 표2 적용」 · 근거 §95② 표2 · ⑯ **02** | 280,000,000 / 0 · 표1 |
| E1″ 표지 제거, 거주 23 | 같음 | 없음 / 없음 | 280,000,000 / 0 · 표1 | 같음 ✅ |
| E2 재개발 2주택, 거주 36 | 86,533,774 | 없음 / 없음 | 86,533,774 / 0(재개발 전용 분기) | 같음 ✅ |
| E2b 재개발 1주택 15억, 거주 36 | 115,853,904 | 없음 / 없음 | 94,010,003 / 21,843,901(분기 echo 합) | 같음 ✅ |
| **E3 다필지 토지**, 화면 거주 36 | 13,000,000 · 26%(13년 × 2%) | 없음 / 없음 | **10,000,000 / 3,000,000** · 「1세대1주택 표2 적용」 · ⑯ 02 | 13,000,000 / 0 · 표1 |
| E4 가업상속 주택 2주택, 거주 48 | 294,000,000 | false / 없음 | 294,000,000 / 0 · 표1 | 같음 ✅ |
| **E5 ⑳ A2** 15억, 보유 9년, 거주 60 | 672,000,000 · 56% | 없음 / 없음 | 432,000,001 / 239,999,999 · 「표2 적용」 · ⑯ **02** | 손계산 1,200,000,000 × 36% = 432,000,000 / × 20% = 240,000,000 · ⑯ 01(§1과 공유) |
| E6 ⑳ B 15억 | 216,000,000 · 18% | 없음 / 보유분만 216,000,000 | 216,000,000 / 0 · 표1 | 같음 ✅(⑳ B 보유 sub-step `55a67c684` 효과) |

- 다건 자산별 echo(`resolveLthdPartsEcho`): E3 = `{}` · E5 = `{}` · E1 = `{holding: 280,000,000}` · E1′ = `{}` → 다건에서도 E3·E5 자산은 휴리스틱으로 떨어진다.
- 영향 화면: 명세서 「보유·거주 기간분 장특」 줄(값·비고·근거) · 신고서 표(단건 `buildRows`·다건 합산·건별) · 인쇄(같은 컴포넌트) · PDF는 ⑯ 칸만(`buildRows` 경유) — PDF 본문에 보유·거주분 값 행은 없다(§1.1 · V-6 닫음).
- 세액 영향: **없다.** E1과 E1′은 같은 결과 객체라 `tax=480,628,500` 동일. `table2Fallback`·`splitLtDeduction`은 `components/` 표시 계층에만 있고 엔진 입력으로 돌아가지 않는다. 틀리는 것은 분할 두 칸·비고·근거 — 같은 화면에서 비고 「표2」와 ⑯ 02가 모순된다.

### 2.3 원인 (file:line)

1. 표지 `lthdTable2OneHouseAxis`는 일반 반환에서만 실린다: `lib/tax-engine/transfer-tax.ts:738` → `transfer-tax-normal-return.ts:127,288`(grep 결과 이 둘뿐).
2. 일반 반환을 타지 않는 조기 반환(`transfer-tax.ts`):
   - `:133` 가업상속 — 재귀 결과라 표지가 실림(E4 = false).
   - `:195` 재개발 `runRedevelopmentBranch` — 표지 없음, 화면 재개발 전용 분기로 정상(E2·E2b).
   - `:256` 비과세 · `:382` 차손 — 장특 0, #4713 `noLthd`가 처리.
   - **`:290` 다필지 `handleMultiParcelBranch`** — 표지·sub-step 없음. 반환 객체 `transfer-tax-multi-parcel-branch.ts:317-336`. 다필지는 `assetKind === "land"` 전용(`lib/calc/transfer-tax-api-primary-context.ts:97-98`), 공제율은 언제나 표1(`lib/tax-engine/multi-parcel-transfer.ts:266-268` `table1RateAt`).
   - `:459` ⑳ B 짝 카드 · `:473` ⑳ 결과 — B는 보유 sub-step을 내지만 A는 일부러 빠짐(§1.2-1). ⑳ A는 늘 table-2(`rental-housing-exception/index.ts:232,259`).
   - 겸용 `calcMixedUseTransferTax`(별도 엔진)는 화면 `mu` 분기(`FilingFormTableHelpers.ts:547`, `DetailedStatementLthdItems.ts:276~`)로 처리 — 범위 밖.
3. 화면 대체 판정 `lthd-split-display.ts:73-75`. 호출부는 실제 2곳(`FilingFormTableHelpers.ts:549` → `:584` `resolveLthdSplit` · `DetailedStatementLthdItems.ts:155` → `:166` `splitLtDeduction`, `:376-405` 비고). 함수 주석의 「3곳」은 사실과 다르다(범위 밖 관찰).
4. 다건 자산별: echo `{}`(`transfer-tax-aggregate-display-echo.ts:273-296`) → `FilingFormTableAggregateHelpers.ts:303` `splitLtDeduction(..., residenceMs >= 24, ...)` · `DetailedStatementLthdItems.ts:197` `isTable2Applied(p.steps, rms >= 24)`.
5. ⑯는 `filing-form-codes.ts:70` 때문에 sub-step이 없으면 02 → 비고(표2)와 어긋난다.

표지·sub-step이 생긴 시점(`git log -S`): 보유·거주 sub-step `b996e1bbe`(2026-05-12) · 표지 `11dc31595`(2026-10-11) · `table2Fallback` `8a92ca24a`(2026-12-21) · ⑳ B 보유 sub-step `55a67c684`(2026-12-22).

### 2.4 법령

새 법령 판단은 필요 없다(엔진이 적용한 표를 따르면 된다). 「소득세법」 §95②(KoreanLaw · 공포 2025-12-23 · 시행 2026-07-01) 본문: 「…그 자산의 양도차익…에 다음 표 1에 따른 보유기간별 공제율을 곱하여 계산한 금액을 말한다. 다만, 대통령령으로 정하는 1세대 1주택(이에 딸린 토지를 포함한다)에 해당하는 자산의 경우에는 그 자산의 양도차익에 다음 표 2에 따른 보유기간별 공제율을 곱하여 계산한 금액과 같은 표에 따른 거주기간별 공제율을 곱하여 계산한 금액을 합산한 것을 말한다.」 → 다필지 토지는 1세대1주택이 아니므로 표1이고 거주기간분이 없다. ⑳ A2는 엔진이 표2(보유 + 거주)로 계산했다.

### 2.5 수정안 (P4-Q1 (a) 안에 포함)

- **A-1 다필지** — 두 방식(P4-Q3). 위치는 둘 다 `lib/tax-engine/transfer-tax-multi-parcel-branch.ts`(386줄) 반환 객체(:317~).
  - **A-1a 결과 표지 한 줄 [추천]**: 반환 객체에 `lthdTable2OneHouseAxis`를 싣는다.
    - 표지 소비처는 3곳뿐이다(`lib`·`components`·`app` grep, 테스트 제외): `table2Fallback`(`lthd-split-display.ts:74` — `=== undefined`만 봄) · `resolveLthdPartsEcho` 마지막 분기(`transfer-tax-aggregate-display-echo.ts:292` — `!== undefined && !mixedUseDetail && 장특 > 0`이면 `{holding: 전액}`) · `toHouseVerdict`(`transfer-tax-one-house-unit.ts:148·151`).
    - `toHouseVerdict`는 **주택 카드 결과만** 받는다 — 호출 2곳 모두 `perAsset[unit.houseIdx].result`(`transfer-tax-aggregate-asset-records.ts:286·308`)이고, :151은 `house.rentalHousingException?.applyException === true`까지 요구한다. 다필지는 `assetKind === "land"` 전용(`lib/calc/transfer-tax-api-primary-context.ts:97-98`)이라 그 자리에 오지 않는다. **v1.0의 「짝 부수토지 카드 판정 축이라 쓰지 않는다」는 근거가 틀렸다(v1.1 정정).**
    - 효과(코드 판독): `table2Fallback` → false → 단건 신고서·명세서 13,000,000 / 0 · 표1 · 다건 echo `{holding: 13,000,000}` → `FilingFormTableAggregateHelpers.ts:298-303` 휴리스틱에 닿지 않음 · ⑯ 02(지금과 같음). sub-step을 넣지 않으므로 「계산 과정」·PDF 「계산 단계」 줄이 늘지 않는다. 일반 경로 표1 결과(E1 — 표지 있음 · sub-step 없음)와 **같은 모양**이다.
    - 0원(3년 미만) 다필지: `resolveLthdPartsEcho`는 장특 > 0일 때만 echo하고, 명세서 `noLthd`(`DetailedStatementLthdItems.ts:248`)는 sub-step 유무만 보므로 #4713 문구 「장기보유특별공제 없음 (공제액 0원)」이 그대로다(코드 판독 — anchor로 고정, §2.6).
    - 값: 타입 주석(`types/transfer-result.types.ts:243-248`)의 뜻은 「세대 주택 수 1 ∨ §155 의제」 축이다. 일반 경로는 `resolveLthdTable2OneHouseAxis(lthdHouseInput, deemedOneHouseBy155)`(`transfer-tax.ts:738` · 정의 `lthd-table2-subject.ts:47-52`)인데 `deemedOneHouseBy155`는 :586에서 정해져 다필지 분기(:286-290)보다 늦다. 그래서 다필지에서는 `false` 고정 또는 `resolveLthdTable2OneHouseAxis(effectiveInput, undefined)` 중 하나를 써야 한다. 위 소비처 3곳 어디도 토지 결과의 표지 **값**(true/false)을 읽지 않으므로 화면·세액은 같다. 어느 값으로 둘지는 Do에서 주석 정의에 맞춰 정한다(추천: 같은 리졸버 — 일반 경로 토지 결과와 값까지 같게 · `effectiveInput`과 일반 경로 `lthdHouseInput`의 주택 수가 갈리는 입력이 있는지는 확인 필요, V-21).
  - **A-1b 보유 sub-step**: 반환 직전 `steps`에 `LTHD_HOLDING_STEP_LABEL` sub-step(금액 = `mpLtd`, `legalBasis: TRANSFER.LONG_TERM_DEDUCTION`, `sub: true`) — **`mpLtd > 0`일 때만**(⑳ B 선례 `transfer-tax-rental-housing-step.ts:522`의 `rheLongTermDeduction > 0`과 같음). 0원 sub-step을 실으면 `noLthd`(`DetailedStatementLthdItems.ts:248` `!lthHoldingStep`)가 꺼져 #4713 문구가 「표1 적용 — …」으로 바뀐다. 단점: 같은 분기가 이미 「장기보유특별공제 합계」 sub-step(`transfer-tax-multi-parcel-branch.ts:148`, 같은 금액)을 싣고 있어 「계산 과정」·PDF에 같은 금액 줄이 하나 더 붙는다.
- **A-2 ⑳ A**: §1.4 안 A와 같은 수정(한 PR로 합침). ⑳ A에는 표지를 싣지 않는다 — §1.4 「함정 — 표지만 싣지 말 것」은 코드로 맞다(sub-step 없이 표지만이면 :292가 전액 보유분으로 돌려 표1로 떨어짐).
- 효과: 단건은 `isTable2Applied`·`resolveLthdSplit`이 ⑳ A sub-step을 정본으로 읽고, 다필지는 표지(A-1a)로 대체 판정이 꺼진다. 다건은 `resolveLthdPartsEcho` 첫 분기(`:274-276` — ⑳ A) 또는 마지막 분기(`:292` — 다필지 A-1a)가 echo해 `:303`·`:197` 휴리스틱에 닿지 않는다.
- 안 B(화면 술어: ⑳ A table-2 → true, 다필지 → false — 다필지 판별 필드는 확인 필요)는 경로별 술어가 화면에 퍼지고 다음 표지 없는 조기 반환에서 같은 일이 생겨 추천하지 않는다.
- 안 C(대체 판정을 「표1」로 고정 = 추정 삭제)는 P4-Q2 (c). 기존 anchor `lthd-table2-pre2021-split.anchor.test.ts:152-170,231-240` · `owner-split-phd-lthd-table1.anchor.test.ts:132,168`을 뒤집어야 하고, 장래에 sub-step 없이 표2로 계산하는 경로가 생기면 반대 방향(표2 → 표1)으로 틀린다.
- 14지점: 결과 필드 추가 없음(`steps` 항목만) → ⑦ 표시만.

### 2.6 테스트 계획 (D2)

- **T1′ 다필지 토지(E3 입력)**: A-1a면 표지 있음 · sub-step 없음(「계산 과정」 단계 수 불변) / A-1b면 보유 sub-step 13,000,000 · 거주 sub-step 없음. 어느 쪽이든 화면 거주 36을 넣어도 명세서·신고서 13,000,000 / 0 · 비고 「표1 적용…」 · 근거 §95② 표1 · ⑯ 02 · `totalTax` 4,306,500 불변.
- **T1″ 3년 미만 다필지(장특 0)**: sub-step 없음 · 명세서 비고 #4713 문구 「장기보유특별공제 없음 (공제액 0원)」 그대로 · 근거 §95②(A-1b에서 `mpLtd > 0` 조건을 빼면 red).
- **T2′ ⑳ A2(E5 입력)**: 보유 432,000,000 · 거주 240,000,000(손계산) · 합 672,000,000 · ⑯ 01 · `totalTax` 22,709,500 불변. 2020.12.31. 이전 양도 경계 1건(거주분 없음 — §1.5 T6과 공유).
- **T3′ 다건**: 다필지 자산 + ⑳ A 자산이 섞인 묶음에서 `filingDisplay.lthdHoldingPart`·`lthdResidencePart` = 단건 sub-step · 합산 표·건별 표·명세서 자산별 행 일치.
- **T4′ 계약(격자) 가드** (v1.0의 「T4」 — §1.5 T4(P6)와 번호가 겹쳐 바꿈): `calculateTransferTax` 반환 경로 격자(일반·가업상속·재개발·다필지·⑳ A·⑳ B·짝 카드·비과세·차손)에서 두 단언.
  1. 신호: 「장특 > 0이면 (표지 ≠ undefined) ∨ 보유 sub-step 있음 ∨ `redevelopmentDetail` 있음」. 겸용은 별도 엔진이라 제외. P4-Q2 (a)(대체 판정을 두되 현행 결과가 닿지 않게 함)의 안전망이다.
  2. **합 불변식**: 「보유 sub-step이나 거주 sub-step이 있으면 보유 + (거주 ?? 0) = `longTermHoldingDeduction`」. 이유: `resolveLthdPartsEcho` 첫 분기(`transfer-tax-aggregate-display-echo.ts:274-276`)는 sub-step 금액을 합 검증 없이 돌려주고(재개발 분기만 :283 `h + r === longTermHoldingDeduction` 확인), 그 값이 다건 신고서(`FilingFormTableAggregateHelpers.ts:298-303`)와 명세서로 바로 간다. ⑳ A 시료에는 배율초과 부수토지 `nbl`·나중 취득 토지 `laterLand`(V-3)와 묶음 `highValueExcessShare` 적용 주택(#4664)을 넣는다. 일반 경로 모든 격자에서 지금도 성립하는지는 측정하지 않았다(V-19) — Do 전 red/green을 먼저 보고, 지금 깨지는 기존 경로가 나오면 그 경로는 가드에서 빼고 별건으로 기록한다(이번 수정 대상이 아님).
- 회귀 불변: `owner-split-phd-lthd-table1` · `lthd-table2-pre2021-split` · `rh-b-lthd-residence-split-display`(§1.5에서 바꾸는 1건 제외) · `statement-lthd-aggregate-table-axis`.
- 뮤테이션: A-1a 표지 줄 제거(또는 A-1b sub-step 금액 `mpLtd - 1`) → T1′·T4′-1 · A-1b `mpLtd > 0` 조건 제거 → T1″ · ⑳ A 조건 되돌림 → T2′·T4′-1 · 거주 `legalBasis` 제거 → ⑯ 단언 · ⑳ A 보유분에서 nbl·laterLand 장특 제외 → T4′-2 · `resolveLthdPartsEcho` 첫 분기 제거 → T3′.
- Playwright: 다필지 토지는 숨은 거주 입력이 실제로 남는지 먼저 재현한다(V-4 — 자산 칸 `residencePeriodMonthsAsset`과 폼 전역 `residencePeriodMonths` 두 출처, 주 경로는 direct 모드 숨은 값). 재현되면 명세서·신고서 두 칸을 확인하고, 안 되면 T1′은 「방어」 등급(P4-Q3).

---

## 3. D3 — 다건·묶음 상세명세서 장특 줄에 자산별 배제 사유(미등기·중과)가 안 나옴

### 3.1 현상 (실측 · probe `__probe_oh_d3`)

측정 조건: 주택 2015-06-15 취득 · 20억/6억 · 2주택 · 거주 36개월 / 토지 3억/1.5억 / 대표 자산 화면 거주 36. mock `makeMockRates`, C만 `makeMockRatesWithHouseEngine`(유예 꺼짐).

엔진 값은 자산마다 맞다(자산별 `p`):

| 사안 | 자산 | 장특 | `p.lthdExclusionReason` | ⑯ | 엔진 단계 산식 |
|---|---|---|---|---|---|
| A | H미등기 / L단기(2024-01 취득) | 0 / 0 | `unregistered` / undefined | 03 / 03 | 「0 — 미등기 양도자산 — 장기보유특별공제 배제 (§95② 본문 괄호)」 / 「150,000,000 × 0% \| 보유 1년×2% = 0% (30% 한도) …」 |
| B | H미등기 / L표1(2005 취득) | 0 / 45,000,000 | unregistered / — | 03 / 02 | 배제 문구 / 「× 30%」 |
| C | H중과(조정·3주택, 2026-06-01 양도) / L표1 | 0 / 45,000,000 | `multi_house_surcharge` / — | 03 / 02 | 「0 — 조정대상지역 다주택 중과 대상 — … (§95② 본문 괄호·§104⑦)」 |
| D | H표2(거주 120) / L미등기 / L표1 | 448,000,000 / 0 / 45,000,000 | — / unregistered / — | 01 / 03 / 02 | |
| E | 미등기 주택 H1·H2 | 0 / 0 | unregistered × 2 | 03 / 03 | 배제 문구 |
| F(대조) | L단기 / L표1 | 0 / 45,000,000 | — / — | 03 / 02 | |

합산 어댑터 `aggregateToFilingResult(a).lthdExclusionReason`은 모든 사안에서 undefined.

상세명세서에 실제로 나오는 값:

| 사안 | 자산별 장특 산식 | 「보유 기간분 장특」 비고 / 근거 | 보유·거주 줄 자산별 행 | 단건이면 |
|---|---|---|---|---|
| A | H미등기·L단기 둘 다 「보유 3년 미만 또는 비적용 자산」 | 「장기보유특별공제 없음 (공제액 0원)」 / §95② | 금액만 | 비고·산식 모두 「…미등기 양도자산 — 장기보유특별공제 배제 (§95② 본문 괄호)」 |
| B | H미등기 「보유 3년 미만 또는 비적용 자산」 | 「표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)」 / §95② 표1 | 금액만 | 같음 |
| C | H중과 「보유 3년 미만 또는 비적용 자산」 | 「표1 적용 — …」 / §95② 표1 | 금액만 | 「조정대상지역 다주택 중과 대상 — …」 |
| D | L미등기 「보유 3년 미만 또는 비적용 자산」 | 「자산별 적용 표 — 표2: H표2 · 표1: L표1」(L미등기 빠짐) / §95② 표1·표2 | 금액만 | 미등기 문구 |
| E | 둘 다 「보유 3년 미만 또는 비적용 자산」 | 「장기보유특별공제 없음 (공제액 0원)」 / §95② | 금액만 | 미등기 문구 |

- 맞는 표시: 단건과 같은 출처 `LTHD_EXCLUSION_LABEL[p.lthdExclusionReason]`이 그 자산에 붙어야 한다. 「보유 3년 미만 또는 비적용 자산」은 미등기·중과 자산을 보유기간 미달처럼 읽히게 한다. 사유 없는 자산(L단기)은 지금 문구가 맞다.
- 영향 화면
  - 상세명세서(화면): 단건·다건 결과뷰·묶음 `BundledAllocationCard`·겸용 카드가 모두 `DetailedCalculationStatementCard` → `buildStatementItems`.
  - 인쇄: 같은 컴포넌트, 자산별 펼침이 `hidden print:block`(`DetailedCalculationStatementCard.tsx:427~431`)이라 인쇄에도 같은 문구.
  - react-pdf(`lib/pdf`): 「보유 기간분」·`LTHD_EXCLUSION` grep 0건 — 상세명세서를 싣지 않아 영향 없음.
  - 신고서 표: ⑯ 03이 자산별로 나온다(측정). 03 정의가 「보유·거주기간 미충족 또는 미등기·중과대상 다주택 등」(`filing-form-codes.ts:45`)이고, 「신고서 양식=항목명·금액만」 정책이라 **고칠 대상 아님.**
  - 다건 건별 신고서(`MultiTransferPropertyBreakdown.tsx:643` `perPropertyFilingProps` → :61 `breakdownToFilingResult`): 어댑터 결과에 `lthdExclusionReason`을 싣지 않는다(:61-231 grep 0건). ⑯은 `resolveLthdFilingKind`가 사유 없이 「장특 0 ∧ 과세 양도차익 > 0」만으로 `excluded`를 내므로(`filing-form-codes.ts:55-60`) 03이 나올 것으로 보이나 건별 표 렌더는 측정하지 않았다. 상세명세서 「신고서 항목 주석」(`MultiTransferTaxResultView.tsx:609` `filingFormAnnotations`)의 소스 `filing-annotations.ts`에는 `lthdExclusion`·`LTHD_EXCLUSION` grep 0건 — 주석에도 사유가 없다. 건별 명세서는 따로 없다(다건 명세서는 `MultiTransferTaxResultView.tsx:598` 한 곳). 렌더 확인은 V-18.
  - 다건 자산별 펼침 카드 `components/calc/results/MultiTransferPropertyBreakdown.tsx`(696줄): 장특 행이 `breakdown.longTermHoldingDeduction > 0`일 때만(:438) 그려져 엔진 단계 배제 문구도 안 보인다(렌더는 측정 안 함 — P4-Q7).
  - 중과 자산만 예외 가능: `ValuationDetailCards.tsx:126~133`이 `MultiHouseSurchargeDetailCard lthdExcludedBySurcharge`·`SurchargeHoldingStartLine`을 그린다. 다건 화면 실제 렌더 여부는 확인 필요(V-12).
- 세액 영향: **없다.** `setLongTermDeductionItems`(`DetailedStatementLthdItems.ts:92~408`)는 `items` Map에 표시용 항목만 넣고 값은 엔진 `p.longTermHoldingDeduction`의 합 또는 echo(:106~108, :378, :402)다. 이번 수정은 `formula`·`note` 문자열만 바꾸고 `value`는 그대로다. 사안 A 총세액 1,142,900,000 · B 1,100,478,500은 엔진 값이다.

### 3.2 원인 (file:line)

1. `DetailedStatementLthdFormulas.ts:71~74` — `exclusionLabel = !isAggregate && result.lthdExclusionReason ? … : undefined` → 다건은 언제나 undefined. 이 가드는 `2d394523e`(2026-07-23) — 당시 다건 `result`(합산 어댑터)가 자산별 사유를 못 실었다. 자산별 `PerPropertyBreakdown.lthdExclusionReason`은 `1ad7f8d33`(2026-12-07, MS-20)부터 `pickValuationDetails`(`transfer-tax-aggregate-pickers.ts:48` → `transfer-tax-aggregate-once.ts:698` 전개)로 실리지만 명세서가 읽지 않는다.
2. `DetailedStatementLthdItems.ts:248, :381~391` — `noLthd`가 `!lthdExclusionLabel`을 조건으로 써서 다건은 늘 「사유 없음」 → A·E 비고가 `NO_LTHD_NOTE`. B·C는 표1 묶음 하나라 `aggUniform` → 「표1 적용 — …」.
3. `DetailedStatementLthdItems.ts:142` — 적용 표 묶음은 `lthdAssets = properties.filter(p => p.longTermHoldingDeduction > 0)`만(#4698 설계: 공제 0원 자산 제외) → 배제 자산은 묶음 비고 어디에도 없다(D).
4. `DetailedStatementLthdItems.ts:217~222` — 보유·거주 줄 `perAsset`은 `{label, value}`만, `formula` 없음.
5. `DetailedStatementFormulaBuilders.ts:118~124` `buildLthFormula` — 공제 0원 분기가 `isExempt` → 차손 → 「보유 3년 미만 또는 비적용 자산」 세 갈래뿐이고 `p.lthdExclusionReason`을 보지 않는다. 호출처는 `DetailedStatementLthdItems.ts:127` 하나(grep).

### 3.3 법령

문구는 기존 단일 출처 `LTHD_EXCLUSION_LABEL`(`lib/tax-engine/legal-codes/transfer-house.ts:744~752`)을 그대로 쓴다. 「소득세법」 §95②(법령ID 001565 · MST 280405 · 시행 2026-07-01, KoreanLaw 원문): 「"장기보유 특별공제액"이란 제94조제1항제1호에 따른 자산(제104조제3항에 따른 미등기양도자산과 같은 조 제7항 각 호에 따른 자산은 제외한다)으로서 보유기간이 3년 이상인 것 …」 → 미등기(§104③)·§104⑦ 중과 자산은 본문 괄호로 **대상 제외**, 3년 미만은 「보유기간이 3년 이상인 것」 요건 미충족 — 서로 다른 사유다. `presale_right`·`successor_right_to_move_in`·`non_business_land_pre_2016` 라벨의 조문 정합성은 범위 밖(다시 검증 안 함).

### 3.4 수정안

공통 판정 — 자산 `p`에 사유를 붙이는 조건:

```ts
resolveLthdFilingKind(breakdownFilingCodeSource(p)) === "excluded" && p.lthdExclusionReason !== undefined
```

- ⑯ 03과 같은 함수(`filing-form-codes.ts:55~62`). §98의2 특칙으로 공제가 살아난 경우는 `unsold_98_2`가 먼저 걸러진다 — 엔진 `transfer-tax-lthd-steps.ts:224` `lthdExcluded = reason !== undefined && !lthd982Applied`와 같은 술어. **위 식(`resolveLthdFilingKind(...) === "excluded"`)으로 확정한다(v1.1)** — ⑯ 03과 명세서 사유가 같은 함수에서 나와야 두 칸이 어긋나지 않는다(단일 소스). `resolveLthdFilingKind`는 `table2_holding`을 먼저 `unsold_98_2`로 돌려주고(:56-57) 공제 0원 ∧ 과세 양도차익 > 0만 `excluded`로 본다(:58-60). v1.0이 대안으로 적은 인라인 식은 쓰지 않는다.
- 사유 echo가 없는 자산(3년 미만·차손·비과세)은 조건이 거짓이라 지금 표시가 그대로다.

**안 A (P4-Q6 추천)** — 명세서 세 줄 자산별 행 + 비고에 사유 묶음

| 바꿀 곳 | 내용 |
|---|---|
| `DetailedStatementFormulaBuilders.ts:118~124` `buildLthFormula` | 공제 0원 분기 맨 앞에 「공통 판정 참 → `0 — ${LTHD_EXCLUSION_LABEL[reason]}`」 — 엔진 단계 문구·단건 `lthStep.formula`와 같은 문자열 |
| `DetailedStatementLthdItems.ts:217~222` | 보유·거주 `perAsset`에 배제 자산이면 `formula: \`0 — ${label}\``(단건 `holdingFormula`/`residenceFormula`와 같은 문자열) |
| `DetailedStatementLthdItems.ts:142~158` 부근 | `exclusionGroups`: 사유별 자산명 모음 → `exclusionNote = "장특 배제 — " + 「자산명들: 라벨」을 「 · 」로 이음`. 표 묶음(`groups`)에는 **넣지 않는다** — 넣으면 `aggTableMixed`가 켜져 근거가 「§95② 표1·표2」로 바뀐다(B에서 틀림) |
| `DetailedStatementLthdItems.ts:248·:381~397` | ① 공제 있는 자산이 없고 양도차익 있는 자산이 전부 배제+사유면(E) 비고 = `exclusionNote`만(단건 W7 「사유가 먼저」와 같은 축). ② 그 밖에는 기존 비고 뒤에 `· ${exclusionNote}`(A: 「장기보유특별공제 없음 (공제액 0원) · 장특 배제 — H미등기: …」 / B·C: 「표1 적용 — … · 장특 배제 — H중과: …」 / D: 「자산별 적용 표 — 표2: H표2 · 표1: L표1 · 장특 배제 — L미등기: …」) |
| 근거 `lthdPartBasis` | 바꾸지 않는다(E는 `noLthd`라 이미 §95②, B·C·D는 공제 자산의 표 근거가 맞음). ①에서 `noLthd` 조건을 건드리면 근거 §95② 유지를 anchor로 고정 |
| `DetailedStatementLthdFormulas.ts` | 바꾸지 않는다(단건 경로 그대로, 다건은 `isAggregate` 가드 유지 · Items 쪽 자산별 처리) |

- 장점: 엔진·API 무변경(이미 실린 echo만 읽음 — 새 엔진 echo 없음, #4713의 「사유 echo(안 C) 안 함」과 겹치지 않음) · 문구가 단건과 같은 출처 · #4698 묶음 규칙(공제 0원 자산 제외) 유지 · 비고가 펼치지 않아도 보임.
- 단점: 비고가 길어진다(D) · `DetailedStatementLthdItems.ts` 408줄 → 약 +25줄.
- E(전부 배제) 비고가 #4713의 「장기보유특별공제 없음 (공제액 0원)」에서 배제 사유로 바뀐다. #4713 결정은 「공제 0원 + sub-step 없음 + 사유 없음」 케이스의 문구이고 단건 배제는 이미 사유가 먼저(W7)이므로, 다건을 단건에 맞추는 것이다 — P4-Q6에 함께 묻는다.

안 B — 자산별 산식만(`buildLthFormula` + 보유·거주 `perAsset.formula`, 약 10줄). 자산별 펼침은 화면에서 기본 접힘(인쇄만 자동 펼침)이라 비고(A·E 「공제 없음」, B·C 「표1 적용」)만으로는 배제 사실을 알 수 없고, E는 단건 W7과 계속 어긋난다.

안 C(P4-Q7) — `MultiTransferPropertyBreakdown.tsx:437~445` 조건을 `> 0 || (공통 판정)`으로 넓힘(산식은 이미 엔진 `lthdStep.formula` = 「0 — …」). 명세서와 다른 화면이라 A·B에 덧붙이는 항목. 파일 696줄 → 700 착지 목표를 넘을 수 있다. 중과 자산은 `ValuationDetailCards`와 문장 중복 가능(V-12).

14지점: ⑦만. `PerPropertyBreakdown.lthdExclusionReason`은 이미 있다.

옛 결과 호환: `1ad7f8d33` 이전 다건 결과는 `p.lthdExclusionReason`이 없어 공통 판정 거짓 → 지금 표시 그대로(깨지지 않음). 엔진 단계 문구 「0 — 라벨」을 거꾸로 찾아 사유를 복원하는 방법은 넣지 않는다(라벨이 바뀌면 조용히 실패 · 단순성). §2.1에 따라 저장 결과가 명세서로 다시 그려지는 경로도 찾지 못했으므로 복원은 결정 사항이 아니다(§6 공통 관례).

### 3.5 테스트 계획 (D3)

새 anchor `__tests__/components/statement-lthd-aggregate-exclusion-reason.anchor.test.ts`(node `.test.ts`, §3.1 입력 재사용). 수정 전 red → 수정 후 green.

| # | 사안 | 주장 | 수정 전 측정값 |
|---|---|---|---|
| X1 | A | `ltDeduction.perAsset[H미등기].formula` = `0 — ${LTHD_EXCLUSION_LABEL.unregistered}` · L단기는 「보유 3년 미만 또는 비적용 자산」 그대로 · 보유 줄 비고에 「장특 배제 — H미등기: …미등기…」 · 근거 §95② | 「보유 3년 미만 또는 비적용 자산」 / 사유 없음 |
| X2 | B | 비고가 「표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)」로 시작 + 배제 묶음 포함 · 근거 「소득세법 §95② 표1」 그대로 · 보유 줄 `perAsset[H미등기].formula`에 배제 라벨 | 「표1 적용 …」만 |
| X3 | C(`makeMockRatesWithHouseEngine`) | 같은 규칙, `multi_house_surcharge` 라벨 | 같음 |
| X4 | D | 비고 = 「자산별 적용 표 — 표2: H표2 · 표1: L표1 · 장특 배제 — L미등기: …」 · 묶음에 L미등기 없음 · 근거 §95② 표1·표2 그대로 | 배제 묶음 없음 |
| X5 | E | 비고 = 배제 묶음만(「장기보유특별공제 없음」 없음) · 보유·거주 근거 §95② | 「장기보유특별공제 없음 (공제액 0원)」 |
| X6(대조) | F | 전후 같음 | 같음 |
| X7(대조) | X1 결과에서 `p.lthdExclusionReason` 삭제 | 수정 전 문자열과 완전히 같음 | |
| X8(대조·§98의2) | 사유 echo + `table2_holding` | 배제로 표시하지 않음 — 엔진이 이 조합을 실제로 만드는 입력이 있는지 Do 전 측정, 없으면 `breakdownFilingCodeSource` 단위 픽스처(V-9) | 확인 필요 |

- 기존 유지: `__tests__/components/statement-lth-formula-exempt-label.anchor.test.ts:30~31` · `statement-lthd-table2-wording.anchor.test.ts` W6·W7 · `statement-lthd-aggregate-table-axis.anchor.test.ts` T1~T6 · `aggregate-lthd-blended-rate-label.anchor.test.ts`. 실행: `npx vitest run __tests__/components/statement-lth* __tests__/components/statement-lthd* __tests__/calc/`.
- 뮤테이션: M1 `buildLthFormula` 사유 분기 제거 · M2 보유·거주 `perAsset.formula` 제거 · M3 배제 자산을 `groups`에 넣기(→ X2 근거) · M4 E 분기에서 「장기보유특별공제 없음」 남기기(→ X5) · M5 공통 판정에서 ⑯ 03 조건 빼기(→ X8) · M6 사유 echo 없을 때 처리 변경(→ X7).
- Playwright(새 spec 없이 수동): 다건(연간 합산) 미등기 주택 1 + 2005 취득 토지 1 → 명세서 `[data-statement-row=" 보유 기간분 장특"]` 비고에 「장특 배제 — …미등기」 → ▼ 펼쳐 자산 행 산식 → 인쇄 미리보기 자동 펼침. 묶음(`BundledAllocationCard`) 1회. 다건 화면에 미등기 입력 칸이 있는지는 Do에서 확인(V-10).

---

## 4. D4 — 일반건물 축 B 지분 「양도가액 안분」 표의 기준시가 합계·비율 합

### 4.1 현상 (실측 · probe `__probe_oh_d4` · 폼 → ⑧ → ④ → route → jsdom 렌더)

공통 물건: 일반건물 · 양도일 2024-03-01 · 총양도가 1,000,000,000 · 환산(`useEstimatedAcquisition: true`) · 토지 100㎡ × 2,000,000 = 200,000,000 · 건물 200,000,000 · 물건 기준시가 400,000,000. A 단건 100% / B `assetSplitMode: "fractional"` 60/40 / C = B + 바닥면적 20㎡(비사업용 초과분) / D 50/30/20.

B(60/40) 표:

| 행 (assetId) | 기준시가 | 비율(`displayRatio`) | 안분 양도가액 |
|---|---|---|---|
| 자산 1 토지(1001) `land#0` | 200,000,000 | 50.00% | 300,000,000 |
| 자산 1 건물(3001) `building#0` | 200,000,000 | 50.00% | 300,000,000 |
| 자산 2 토지(1001) `land#1` | 200,000,000 | 50.00% | 200,000,000 |
| 자산 2 건물(3001) `building#1` | 200,000,000 | 50.00% | 200,000,000 |
| **합계** | **800,000,000** | **100%** | 1,000,000,000 |

API: `totalStandardAtTransfer = 800,000,000` · `detail.landStdTotal = 200,000,000` · `buildingStdTotal = 200,000,000`. 제목 「양도가액 안분」 · §166⑥ 배지.

| 케이스 | 합계 기준시가(화면) | 물건 기준시가 | 행 비율 합 | 합계 행 비율 |
|---|---|---|---|---|
| A 단건 | 400,000,000 | 400,000,000 | 100% | 100%(정상) |
| B 60/40 | **800,000,000** | 400,000,000 | **200%** | 100% |
| C 60/40 초과분(지분당 160M / 40M / 200M) | **800,000,000** | 400,000,000 | **200%** | 100% |
| D 3지분 | **1,200,000,000** | 400,000,000 | **300%** | 100% |

- 틀린 것: 합계 기준시가가 지분 수 배 · 합계 행 「100%」가 행 비율 합과 불일치 · 지분 행이 물건 기준시가(200,000,000)에 50%를 적고 300,000,000을 보이는데 지분 양도가액(600,000,000)이 표에 없어 맞춰 볼 수 없다.
- 맞는 것: 행 `displayRatio`는 「지분 안의 §166⑥ 안분비」로 값 자체는 맞다 · `allocatedSalePrice`는 엔진 카드 값.
- 영향 화면: 결과 화면 「양도가액 안분」 표 1곳(`BundledAllocationCard.tsx:391-443`) · 브라우저 인쇄(출력 항목 `allocation`, `lib/print/transfer-print-sections.ts:82`). **PDF 영향 없음**(`allocation` channel이 `SCREEN`뿐 — 같은 줄). 신고서 표·명세서 영향 없음(`apportionment.apportioned`의 `standardPriceAtTransfer`를 읽는 곳은 `BundledAllocationCard.tsx:413·432`뿐 — `.apportioned` 소비처 grep). 사이드바는 `allocatedSalePrice`만(`lib/stores/transfer-per-asset-summary.ts:266-271`). 연간 합산 경로는 `assembleShareDetail(...).detail`만 쓴다(`app/api/calc/transfer/multi-gb-expansion.ts:118`) — `<BundledAllocationCard` 렌더 지점은 `app/calc/transfer-tax/TransferTaxCalculator.tsx:533` 한 곳뿐이라(`app`·`components` grep, 테스트 제외) 연간 합산 결과뷰는 이 표를 그리지 않는다(V-15 닫음).
- 세액 영향: **없다.** ① `calculateTransferTaxAggregateWithUnits` 호출(`general-building-fractional.ts:504-524`)이 표 조립 `assembleShareDetail`(:530)보다 먼저 끝난다. ② 엔진 입력 `items`는 `buildProperties(tagged, …)`(:193)에서 만들어지고 안분 행 `ap`(:207)와 따로다. ③ 행 `allocatedSalePrice` = `card.transferPrice`(`general-building-route-cards.ts:402`), 문제의 기준시가·비율(:405-407)은 표시 전용. ④ `totalStandardAtTransfer`는 화면이 읽지 않는다(소비처 grep = 이 카드 주석 :430뿐, 합계는 행 합 :432).

### 4.2 원인 (file:line)

1. `app/api/calc/transfer/general-building-fractional.ts:207-220` — 지분마다 `buildApportionment(...)`, 이때 `built.totalStd`·`landStdAtTransfer`·`buildingStdAtTransfer`는 물건 전체 값(지분율로 안 줄임).
2. `app/api/calc/transfer/general-building-route-cards.ts:383-387, 406-407` — 행 기준시가 = 물건 전체 토지·건물 기준시가, `displayRatio` = 그 값 ÷ 물건 기준시가 → 지분 하나 안에서 합이 1.
3. `general-building-fractional.ts:380-381` — 전 지분 행을 이어 붙이고(`allApportioned.push`) `totalStandardAtTransfer`를 지분 수만큼 더함(B 800M, D 1.2B).
4. `components/calc/results/BundledAllocationCard.tsx`(624줄) — :246 `shareOnlyAllocation`은 행 수 > 자산 수이면 거짓이라 종전 4열 표로 떨어짐(경위 `docs/00-pm/mokdong-share-followups.plan.md:177`) · :432 합계 기준시가 = 전 행 합(#4698에서 「행 합」으로 바꿈 — 전부 구분 기재면 엔진 값이 0이 되던 결함 대응, 주석 :430-431) · :435 합계 비율 `100%` 고정.
5. 기존 테스트가 이 의미를 고정: `__tests__/api/transfer.route.gb-fractional-cases.anchor.test.ts:445-448`(지분마다 160M) · 같은 파일 :451-460(지분마다 비율 합 1) · `transfer.route.gb-fractional.predo.anchor.test.ts:393` · `__tests__/calc/axis-b-share-allocation-table.anchor.test.tsx:128-133` AB-4 픽스처(지분마다 600M/400M, 단언은 제목만 :137-139).

### 4.3 법령

표시 방식은 법령이 정하지 않는다. 비율의 뜻만 확인했다.
- 「소득세법 시행령」 §166⑥(법령ID 003956 · MST 292131 · 시행 2026.12.3.): 「법 제100조제2항의 규정을 적용함에 있어서 토지와 건물 등의 가액의 구분이 불분명한 때에는 「부가가치세법 시행령」 제64조제1항에 따라 안분계산 하며, …」
- 「부가가치세법 시행령」 §64①1호(시행 2026.4.1., MST 확인 필요 — V-17): 「토지와 건물 또는 구축물 등…에 대한 「소득세법」 제99조에 따른 기준시가…가 모두 있는 경우: 공급계약일 현재의 기준시가에 따라 계산한 가액에 비례하여 안분(按分) 계산한 금액.」
- → 안분 기준은 기준시가 비율이다. 지분을 먼저 정하고 그 안에서 안분하는 순서(설계 D5-1, `general-building-fractional.ts:308-309`)라면 「지분 안 비율」이 계산과 맞다. 금액 열을 지분율로 줄여 보일지는 표시 선택이다.

### 4.4 수정안

- **안 A (P4-Q8 추천) — 화면만: 지분별 묶음**
  - 위치: `BundledAllocationCard.tsx:391-443`. 표를 `BundledAllocationTable.tsx`로 떼어 낸다(624줄 + 약 40~60줄 → 착지 ≤700 유지).
  - 적용 조건: `isFullFractionalBundle(...)` ∧ 행 id 모두 `#k` 접미사(`baseCardId`/`SHARE_ID_SEPARATOR`) ∧ 행 수 > 자산 수(지금 AB-4 범위). 이 밖(단건·AB-1 목동·AB-2·AB-5·이월과세 채무 조각)은 #4698 「합계 = 행 합」 그대로.
  - **범위 = 일반건물 축 B로 명시(v1.1)**: `SHARE_ID_SEPARATOR` 사용처(테스트 제외 grep)는 정의 `lib/tax-engine/general-building-share-id.ts`와 일반건물 계열 route(`general-building-route-cards.ts`·`general-building-part-cards.ts`·`bundled-gb-carryover-units.ts`), `lib/tax-engine/lthd-same-piece.ts`, `lib/stores/transfer-per-asset-summary.ts`, 표시 헬퍼 2곳(`pre-deemed-purchase-filing-note.ts`·`FilingFormTableDateHelpers.ts`)뿐이다. 겸용·재개발 축 B(`mixed-use-fractional-axis-b`·`redev-fractional-axis-b`)가 `#k` 행을 만드는지는 route 응답으로 확인 필요(V-16) — 확인 전에는 PR-3의 대상이 아니다.
  - 표 모양: 지분마다 머리 행 「자산 k (지분 r%) — 지분 양도가액」 → 기존 행(기준시가 = 물건 값, 비율 = 지분 안 비율) → 지분 소계(기준시가 = 지분 행 합 = 물건 기준시가, 비율 100%, 지분 양도가액) → 맨 아래 합계(양도가액 1,000,000,000만, 기준시가·비율 칸은 P4-Q9).
  - 머리 행 라벨·값의 출처(P4-Q9): 라벨은 결과 화면에 이미 있는 지분 표기 `GbResultBlocks.tsx:57-58` `shareName` — `${s.label} (지분 ${ownershipRatio × 100}%)`과 같은 글자로 쓴다(지금은 파일 안 `const`라 export해 재사용하거나 같은 leaf로 옮긴다). 지분 양도가액·지분율은 행 합 재계산 대신 route echo를 읽는다 — `shareFormulaEcho[k].shareTransferPrice`(`general-building-fractional.ts:366`)·`shareBlockEcho[k].label`·`ownershipRatio`(:369-371) — 화면은 이미 같은 echo를 읽는다(`DetailedStatementGbAsset.ts:37·50` `shareFormulaEcho` · `gb-result-block-views.ts:93` `shareBlockEcho`). 행 합(Σ `allocatedSalePrice`)은 소계 칸 값이고, echo와 같아야 한다는 단언을 D4-1에 넣는다(다르면 red — 출처가 갈린 것을 잡는다).
  - 장점: 엔진·API 무변경(⑦만) · GBF-26·predo :393의 「지분마다 물건 기준시가」 의미를 그대로 둠(공유 단언 반전 없음) · 지분 양도가액이 표에 나와 맞춰 볼 수 있음 · 이력 「이 조건으로 재계산」(`components/history/HistoryDetailDrawer.tsx:226-233, 376-380`)도 재계산 경로라 그대로 맞음.
  - 단점: 화면 코드 약 +40~60줄, 행 묶기 로직.
- 안 B — route에서 지분 행 기준시가 × `share.ownershipRatio`(`general-building-fractional.ts:358-381` `assembleShareDetail`), `totalStandardAtTransfer` = 물건 값 1회. 단점: API 결과 필드 뜻 변경(⑭) · 고정 테스트 뒤집힘(GBF-26 :445-448·:451-460·:465-466, predo :393) · 1/3 지분은 `applyRatio` floor로 1원 잔액 흡수 필요 · 취득시 기준시가도 정해야 함 · 법령에 없는 「지분 상당 기준시가」 파생값.
- 안 C — 합계 행만 빈칸(`BundledAllocationCard.tsx:428-435`). 지분 행(200M, 50%, 300M)은 여전히 맞춰 볼 수 없는 반쪽 수정.

### 4.5 테스트 계획 (D4)

새 `__tests__/calc/axis-b-gb-share-allocation-table.anchor.test.tsx`(jsdom · probe와 같은 harness: 폼 → ④ → route → 렌더).

| # | 케이스 | 기대값(수정 후) | 지금 값 |
|---|---|---|---|
| D4-1 | 60/40 | 머리 행 「자산 1 (지분 60%)」·「자산 2 (지분 40%)」(`shareName`과 같은 글자) · 머리 행 양도가액 = `shareFormulaEcho` 600,000,000 / 400,000,000 = 지분 행 `allocatedSalePrice` 합 · 지분 소계 기준시가 400,000,000 × 2 · 비율 100% · 합계 양도가액 1,000,000,000 · 합계 기준시가·비율 = P4-Q9(빈칸 「—」) | 합계 800,000,000 |
| D4-2 | C 초과분 | 지분 소계 = 160M + 40M + 200M = 400M | 합계 800M |
| D4-3 | D 3지분 | 합계 기준시가 ≠ 1,200,000,000 | 1,200,000,000 |

- 범위 가드(지금도 green, 계속 green): G-1 단건 일반건물(A) 「구분·기준시가·비율·안분 양도가액」 합계 400,000,000 · G-2 AB-1 목동 「양도가액 지분 배분」 · G-3 AB-2·AB-5 다른 물건 함께 양도 · G-4 이월과세 채무 조각 `hideStdColumn` · G-5 AB-4 픽스처를 실측 모양(지분마다 물건 기준시가)으로 두고 소계 단언 추가.
- 뮤테이션: M1 묶기 술어 `false` → D4-1·D4-3 · M2 지분 소계를 전 행 합으로 → D4-1 · M3 머리 양도가액을 첫 행 값으로 → D4-1 · M4 합계 기준시가를 Σ 전 행으로 되돌림 → D4-3.
- Playwright: 일반건물 60/40 환산 입력 → 「양도가액 안분」 표 머리·소계·합계 → 인쇄 미리보기(`allocation` 선택). 부담부증여 아닌 일반건물 축 B 기존 spec이 있는지 확인 필요(grep에 걸린 것은 `bg-gb-*`뿐).
- 회귀: `npx vitest run __tests__/calc/axis-b-share-allocation-table.anchor.test.tsx __tests__/api/transfer.route.gb-fractional*.ts` + `npm run test:transfer`.

---

## 5. PR 나눔과 순서

| PR | 담는 것 | 바뀌는 파일(예정) | 테스트 범위 |
|---|---|---|---|
| **PR-1** (엔진 · D1 + D2) | ⑳ A 부모 step(P4-Q10)·보유·거주 sub-step · 다필지 표지 한 줄(P4-Q3 (a), 또는 `mpLtd > 0` 보유 sub-step) · T4′ 격자 가드(신호 + 합 불변식) · T7 RH-A1 anchor · `rh-b-…:182-191` 단언 1건 전환 | `lib/tax-engine/transfer-tax-rental-housing-step.ts`(744줄 — 호출만 남기고 산식은 `transfer-tax-rental-housing-lthd-parts.ts`로) · `transfer-tax-multi-parcel-branch.ts` · 새 anchor 2~3개 | 작업 중 반복: `npx vitest run __tests__/tax-engine/rental-housing-exception/ __tests__/calc/ __tests__/components/statement-lthd*` · 세목 회귀 `npm run test:transfer` · `lib/tax-engine/**`라 pre-push는 전체 테스트 |
| **PR-2** (화면 · D3) | 명세서 자산별 배제 사유(안 A) | `DetailedStatementFormulaBuilders.ts` · `DetailedStatementLthdItems.ts` · 새 anchor 1개 | `npx vitest run __tests__/components/statement-lth* __tests__/components/statement-lthd* __tests__/calc/` |
| **PR-3** (화면 · D4) | 일반건물 축 B 지분 안분 표 묶음(안 A — 겸용·재개발 축 B는 V-16 확인 전 제외) | `BundledAllocationCard.tsx` · 새 `BundledAllocationTable.tsx` · 새 anchor 1개 · AB-4 픽스처 단언 추가 | 위 §4.5 회귀 명령 |
| (선택) PR-4 | P4-Q7을 하기로 하면 다건 자산 카드 장특 행 | `MultiTransferPropertyBreakdown.tsx`(696줄) | V-12 측정 후 |

- 순서: **PR-1 먼저**(D1·D2 두 결함을 함께 닫고 원인 지점이 엔진). PR-2·PR-3은 PR-1과 파일이 겹치지 않아 병렬 가능하다.
- PR-1과 PR-2는 같은 명세서 비고 줄을 다른 조건으로 단언한다(PR-1 T3: 「자산별 적용 표 — 표2: … · 표1: …」 · PR-2 X4: 같은 문장 + 「· 장특 배제 — …」). 늦게 머지하는 PR이 먼저 머지된 쪽의 anchor를 origin/master에서 다시 돌린다(memory 「머지 직전 master가 움직였으면 git grep」).
- 각 PR은 Do 전에 핵심 anchor 1~2건을 먼저 red로 확인한다(PR-1: T1·T1′ · PR-2: X1·X5 · PR-3: D4-1).

## 6. 공통 관례 (다시 묻지 않음)

- **useEffect → store 미러링 금지.** 이번 수정은 모두 엔진 반환 또는 렌더 시점 계산(순수 함수)이다.
- **엔진 변경 시 14지점 점검** — PR-1은 결과에 기존 라벨의 `steps` 항목과 (P4-Q3 (a)면) 이미 있는 결과 필드 `lthdTable2OneHouseAxis` 값을 다필지 반환에도 싣는 것뿐이다. 입력 필드·결과 필드 신설 없음 → ①~⑥·⑧·⑨~⑭ 해당 없음, ⑦ 표시값만 바뀐다(자가 점검 grep은 PR 본문에 남긴다). PR-2·PR-3은 ⑦만.
- **엔진 echo가 정본** — 화면이 폼 값으로 다시 나누는 추정은 새로 만들지 않는다(D1 안 B·D2 안 B를 추천하지 않는 이유).
- **재제안 금지 결정은 건드리지 않는다** (메모리 `project_one_house_review_2026_12_22.md`)
  - 메모리 12-23 Q-9(표1 통일 — 「표1로 통일」) — ⑳ 충족 + §89²로 막힌 거주주택은 표1(PR-1 T8 회귀로 고정).
  - #4713 비고 문구 「1세대1주택 표2 적용」 · 공제 0원 + sub-step 없음 → 「장기보유특별공제 없음 (공제액 0원)」 · 배제 0원 근거 §95② · 사유 echo(안 C) 안 함 — PR-2는 새 엔진 echo를 만들지 않는다.
  - ⑳ B 짝 부수토지 카드 결정 A(§161 안분 따름) · #4686 표시.
  - #4698 묶음 규칙(공제 0원 자산은 적용 표 묶음에서 제외) — PR-2는 배제 자산을 묶음에 넣지 않고 별도 꼬리로 붙인다. #4698 「안분 표 합계 = 행 합」 — PR-3은 지분 묶음 범위에서만 다르게 그리고 나머지(G-1~G-4)는 그대로.
- **신고서 양식에는 항목명·금액만** — D3 사유 문구는 신고서 표에 넣지 않는다(⑯ 03 그대로).
- **옛 결과 복원 로직 넣지 않음** — §2.1(저장 결과가 빌더에 닿는 경로를 찾지 못함)에 따라 엔진 단계 문구를 거꾸로 읽는 복원은 하지 않는다. 옛 모양 결과는 지금 표시 그대로 둔다(D3 X7 대조로 고정).
- **File Size Policy** — `transfer-tax-rental-housing-step.ts`(744)는 PR-1에서 산식을 떼어 낸다 · `BundledAllocationCard.tsx`(624)는 표를 떼어 낸다 · `MultiTransferPropertyBreakdown.tsx`(696)는 PR-4를 할 때만.
- **기대값은 손계산** — anchor 기대값은 §1.1·§2.2·§4.1 손계산 값이고 엔진 출력 복사 금지.

## 7. 범위 밖

- 메모리 「남은 기존 결함」 다섯째 「부분 0 기준시가 행 부분합」 — 이번에 조사·실측하지 않았다(확인 필요).
- P4-Q5 ⑳ A2 장특의 영 §160①2호 안분 표시(672,000,000 ↔ 134,400,000 · 세액 같음 22,709,500) — 2026-10-10 리뷰 S06-8 「기대」(`docs/review/one-house-exemption-2026-10-10/report.md:2344`)가 이 안분을 요구했지만 지금은 표(표1→표2)만 고쳐진 상태로 보인다. 별건.
- P4-Q4 (b) RH-A1 장특을 일반 경로처럼 0·빈칸으로 — 엔진 echo 변경이라 `longTermHoldingDeduction` 소비처(915 카드·합산 등) grep이 먼저다. 별건.
- 겸용 `calcMixedUseTransferTax` 결과(화면 `mu` 분기).
- `lthd-split-display.ts` `table2Fallback` 주석의 「3곳」(실제 호출 2곳) — 주석 오기. P4-Q2 (a)면 손대지 않는다(Surgical).
- 3년 미만 토지 엔진 단계 산식 「보유 1년×2% = 0% (30% 한도)」 — 글자만 보면 1년×2%는 2%라 문장이 맞지 않는다(D3 관찰, 수정 제안 아님).
- `presale_right`·`successor_right_to_move_in`·`non_business_land_pre_2016` 배제 라벨의 조문 정합성.
- 메모리 「남은 별건 후보」 목록(⑳ 전액 비과세 단건 「세율」 칸 6% 등 — P4 RH-A1에서 검토 probe가 「세율 = "6%"」를 다시 쟀다).
- ⑳ B 보유 sub-step(`transfer-tax-rental-housing-step.ts:522-530`)도 부모 「장기보유특별공제」 step 없이 「비과세 양도소득금액」 뒤에 붙는다(§1.2-1과 같은 단계 목록). P4-Q10 (a)로 ⑳ A만 부모를 내면 두 시나리오의 「계산 과정」 모양이 달라진다 — ⑳ B 정리는 별건(렌더 모양은 V-20에서 함께 본다).

## 8. 사용자 결정

- **P4-Q1 (D1·D2 방식)** — (a) 엔진 반환에서 고친다: ⑳ A는 보유·거주 sub-step 둘(표지는 싣지 않음 — 표지만이면 표1로 떨어짐, §1.4), 다필지는 P4-Q3 **[추천]** / (b) 화면 술어만(⑳ A `appliedTable === "table-2"` → 표2, 다필지 → 표1) / (c) (a) + 옛 결과용 (b) fallback. (a)가 D1의 ⑯ 01과 D2의 다필지·⑳ A 분할을 한 PR에서 닫는다.
- **P4-Q2 (옛 결과 대체 판정)** — (a) `table2Fallback`·`splitLtDeduction` 그대로 둔다 **[추천]** — 닿는 경로를 찾지 못했고(§2.1) T4′ 격자 가드가 현행 결과가 닿지 않게 고정한다. 기존 anchor 4곳 유지 / (b) ⑳ A 술어 추가 + `splitLtDeduction` 정수 산식(`Math.floor(total × rPct / (hPct + rPct))` — 실측 192,000,000; 이 함수를 쓰는 화면이 최대 1원 바뀜) / (c) 추정 삭제(대체 판정 = 표1 고정 — `lthd-table2-pre2021-split`·`owner-split-phd-lthd-table1` anchor 4곳 반전).
- **P4-Q3 (다필지 수정 방식)** — V-4(토지에 숨은 거주 ≥ 24가 남는 입력)가 재현되지 않아도 PR-1에 넣는다(T4′ 격자 가드가 다필지 경로에서 성립하려면 필요). 방식:
  - (a) 결과 표지 `lthdTable2OneHouseAxis` 한 줄(§2.5 A-1a) **[추천 — 일반 경로 표1 토지 결과와 같은 모양 · 「계산 과정」·PDF 단계 줄 불변 · 0원 다필지의 #4713 문구가 구조상 그대로 · 표지를 토지 결과에서 값으로 읽는 소비처 없음]**. 값(`false` 고정 / 같은 리졸버)은 Do에서 타입 주석 정의에 맞춰 정한다(V-21).
  - (b) 보유 sub-step(§2.5 A-1b — `mpLtd > 0`일 때만). 같은 금액의 「장기보유특별공제 합계」 줄(`transfer-tax-multi-parcel-branch.ts:148`)과 겹친다.
  - (c) 다필지는 빼고 ⑳ A만.
- **P4-Q4 (RH-A1 전액 비과세)** — (a) 장특 392,000,000 표시는 유지하고 sub-step·⑯ 01만 맞춘다 **[추천 — 세액 불변 · 엔진 echo 값 불변]** / (b) 일반 1주택 비과세(P7)처럼 장특 0·⑯ 빈칸으로 맞춘다(엔진 echo 변경 · 별건).
  - (a)를 고르면 **한 열에 ③ 세율구분 빈칸 + ⑯ 01**이 함께 찍힌다. ③ 빈칸은 #4670 선례다(메모리: 「전액 비과세 RH-A1은 제외 — ③ 빈칸」 · 검토 probe 실측 「세율구분 코드 = undefined」). 일반 1주택 전액 비과세(P7)는 ③·⑯ 둘 다 빈칸이라, (a)는 RH-A1만 ⑯이 채워진 모양이 된다. 같은 열의 「세율」 칸은 「6%」(검토 probe 실측 · 메모리 별건 후보 「⑳ 전액 비과세 단건 세율 칸 6%」)로 이번 범위 밖이다.
  - 채택안에 맞는 anchor: (a)면 §1.5 T7(⑯ 01 · 280,000,000 / 112,000,000 · 세액 0 · ③ 빈칸 그대로). (b)면 T7을 별건 계획으로 옮긴다.
- **P4-Q5 (⑳ A2 §160①2호 안분 표시)** — 별건 계획으로 둔다 **[추천]** / 이번 PR-1에 포함.
- **P4-Q6 (D3 비고 형식)** — (a) 자산별 산식 + 기존 비고 뒤 「· 장특 배제 — 자산명: 사유」, 전부 배제(E)면 배제 묶음만 — E는 #4713의 「장기보유특별공제 없음」 대신 단건 W7처럼 사유가 나온다 **[추천]** / (b) 자산별 산식만(비고 그대로).
- **P4-Q7 (D3 다건 자산 카드)** — 이번에는 안 한다, V-12(중과 문장 중복) 측정 뒤 별건 **[추천]** / PR-2에 포함 / 별도 PR-4로 지금.
- **P4-Q8 (D4 방식)** — (a) 화면만 지분별 묶음 **[추천]** / (b) route에서 × 지분율 / (c) 합계 행만 빈칸.
- **P4-Q9 (D4 표 세부, P4-Q8 (a)일 때)** — 맨 아래 합계 행 기준시가·비율 칸: (a) 물건 기준시가 1회(400,000,000)·「100%」 / (b) 빈칸 「—」 **[추천 — 지분 소계마다 이미 100%]**. 지분 머리 행 라벨: 「자산 k (지분 r%)」로 지분율을 붙인다 — 기존 `GbResultBlocks.tsx:57-58` `shareName`과 같은 글자 **[추천]** / 지금처럼 지분율 없이. 머리 행 지분 양도가액·지분율 출처: route echo(`shareFormulaEcho`·`shareBlockEcho`) **[추천 — 화면이 이미 읽는 값 · 행 합과 같다는 단언으로 출처 갈림을 잡음]** / 지분 행 합 재계산.
- **P4-Q10 (⑳ A 부모 step)** — (a) sub-step과 함께 부모 「장기보유특별공제」 step(금액 = 장특 총액 · 근거 §95②)을 낸다 **[추천 — 일반 경로와 같은 모양(`transfer-tax-lthd-steps.ts:239`) · sub-step이 「비과세 양도소득금액」 아래에 매달리지 않음 · 명세서 단건 장특 줄과 다건 자산 카드 장특 행이 엔진 산식을 읽음]** / (b) ⑳ B 선례처럼 sub-step만. (a)면 ⑳ B와 「계산 과정」 모양이 달라진다(§7 — ⑳ B 정리는 별건).

## 9. 확인 필요 (V-n 레지스터)

| V | 내용 | 영향 | 언제 |
|---|---|---|---|
| V-1 | 상속·증여 동일세대 통산 사안에서 엔진 `liveYears`(`transfer-tax-rental-housing-step.ts:252`)와 화면 `residenceMonthsTotal`(`FilingFormTableHelpers.ts:220-233`)이 갈리는지 | P4-Q1 (b)·(c)에서만 | 해당 안 선택 시 |
| V-2 | ⑳ A에서 `pushLongTermHoldingSteps`(`transfer-tax-lthd-steps.ts:127`) 재사용 시 시기별(2009~2020 단일축) 분해가 엔진 공제율과 일치하는지 | PR-1 구현 방식 | PR-1 Do 전 anchor |
| V-3 | ⑳ A + 배율초과 부수토지(915 회신) 또는 G-3 나중 취득 토지분이 있을 때 보유분 합산 규약 | PR-1 분할값 | PR-1 Do 전 |
| V-4 | 다필지 토지의 화면 거주 ≥ 24가 실제 입력으로 생기는지 — 출처가 둘이다: 단건 신고서는 자산 칸 `primary.residencePeriodMonthsAsset || formData.residencePeriodMonths`(폼 전역)를 읽고(`FilingFormTableHelpers.ts:231`), 다건은 자산 칸만 읽는다(`FilingFormTableAggregateHelpers.ts:246`). 둘 중 하나라도 남는지 본다. interval 모드는 구간으로 세므로(:222-230) direct 모드 숨은 값이 주 경로. 기본 자산 종류는 `"housing"`(`lib/stores/calc-wizard-asset-factory.ts:100`)이라 주택 → 토지 전환이 기본 흐름 · `Step4.tsx` 자산 종류 변경 리셋(`:227~`)에 `residencePeriods` 초기화 지점 0건(grep) · Playwright 재현 | P4-Q3 · T1′ 등급 | PR-1 Do 전 |
| V-5 | ⑳ A + 분리 취득에서 현재 ⑯가 `ambiguous`로 빈칸인지, 명세서 비고는 어떤지 | T5 기대값 | PR-1 T5에서 측정 |
| ~~V-6~~ | **닫음(v1.1)** — PDF 본문에 보유·거주분 값 행 없음(`lib/pdf` grep 0건) · ⑯은 `buildFilingCodePdfRows` → `buildRows` 경유(`ResultPdfTransferSections.tsx:103·:498`) · 「계산 단계」는 `r.steps`를 그대로 그려(`ResultPdfDocument.tsx:532-535·601-616`) 새 step이 들여쓰기 없이 근거와 함께 한 줄씩 추가됨. Playwright에 PDF 「계산 단계」 포함(§1.5) | — | — |
| V-7 | 2009~2020 양도 ⑳ A의 현재 표시(⑯ 02 여부) · 2021.2.17. 전 양도 A(중과로 장특 배제)는 장특 0이라 ⑯ 03인지 | T6 · 회귀 | PR-1 |
| V-8 | 다건 건별 신고서(`breakdownToFilingResult` → `buildRows`)에 표지 없는 자산이 들어갈 때 `withLthdPartSteps`가 sub-step을 얹는 순서(코드만 읽음, runMulti 실측 안 함) | T3′ | PR-1 |
| V-9 | 「`lthdExclusionReason` 있음 + §98의2 `table2_holding`」 — 술어상 조합 가능(`resolveLthdFilingKind`가 `table2_holding`을 먼저 `unsold_98_2`로 돌림 · 엔진 `transfer-tax-lthd-steps.ts:224` `lthdExcluded = reason !== undefined && !lthd982Applied`). 엔진이 이 조합을 만드는 **실제 입력이 있는지만** 미측정 — 없으면 `breakdownFilingCodeSource` 단위 픽스처 | X8 | PR-2 Do 전 |
| V-10 | 묶음(함께 양도) 경로에서 미등기·중과 자산을 입력할 수 있는지, 그 breakdown에도 사유 echo가 실리는지 · 다건 화면 미등기 입력 칸 | PR-2 Playwright | PR-2 |
| V-11 | 토지·건물 분리(`splitDetail`)·재개발 자산이 배제될 때 사유 echo와 ⑯ 판정(`ambiguous`)이 맞게 동작하는지 | PR-2 공통 판정 | PR-2 |
| V-12 | 다건 화면에서 `ValuationDetailCards`(`:126~133`)의 중과 장특 배제 문장이 실제로 렌더되는지 | P4-Q7 | PR-4 검토 시 |
| V-13 | 증축(`building2#k`) 3행 지분에서도 소계가 물건 기준시가가 되는지(`general-building-route-cards.ts:382-387`) | PR-3 | PR-3 픽스처 |
| V-14 | 실가 구분 기재(`saleMode: "actual"`) 지분·부담부증여 축 B 지분(`#k` 카드)의 행 모양 | PR-3 적용 조건 | PR-3 |
| ~~V-15~~ | **닫음(v1.1)** — `<BundledAllocationCard` 렌더는 `TransferTaxCalculator.tsx:533` 한 곳(grep) · 연간 합산 결과뷰는 이 표를 그리지 않음 | — | — |
| V-16 | 겸용·재개발 축 B(`mixed-use-fractional-axis-b`·`redev-fractional-axis-b`)가 `#k` 행을 만드는지 — `SHARE_ID_SEPARATOR` 사용처는 일반건물 계열·`lthd-same-piece.ts`·`transfer-per-asset-summary.ts`·표시 헬퍼 2곳뿐(grep). route 응답으로 확인 전까지 PR-3 범위는 일반건물 | PR-3 범위 | PR-3 |
| V-17 | 「부가가치세법 시행령」 §64의 MST | 인용 보강 | 문서 |
| V-18 | 다건 건별 신고서(`perPropertyFilingProps` → `breakdownToFilingResult`)에서 배제 자산 ⑯이 실제로 03으로 렌더되는지 · 사유는 어댑터 결과·「신고서 항목 주석」 어디에도 없음(grep 0건 — §3.1). 신고서 정책상 사유는 넣지 않으므로 확인만 | PR-2 영향 범위 | PR-2 |
| V-19 | T4′-2 합 불변식(보유 + 거주 sub-step = `longTermHoldingDeduction`)이 지금 일반 경로 모든 격자(배율초과 nbl 파트·용도변경·가업상속 후단·§98의2 등)에서 성립하는지 | T4′ 범위 | PR-1 Do 전 |
| V-20 | ⑳ A·⑳ B에서 부모 step 없는 sub-step이 「계산 과정」 화면에서 어느 줄 아래에 붙어 보이는지(코드상 「비과세 양도소득금액」 다음 · 렌더 미확인) | P4-Q10 | PR-1 Playwright |
| V-21 | 다필지 표지 값 — `resolveLthdTable2OneHouseAxis(effectiveInput, undefined)`와 일반 경로 `lthdHouseInput`(`transfer-tax.ts:447-484` — 주택 수 제외·Q-9 반영)의 주택 수가 갈리는 입력이 있는지. 소비처가 토지 결과의 값을 읽지 않아 화면·세액 영향은 없다(§2.5) | P4-Q3 (a) 값 선택 | PR-1 Do |

## 부록 A. 실측 probe 목록 (모두 지움 · `git status` 깨끗함 확인)

| probe | 결함 | 원자료 |
|---|---|---|
| `__tests__/calc/__probe_oh_d1.test.ts` | D1 단건 P1~P7 · 다건 P2 · `applyRateFraction`·부동소수 대조 | `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-d1.txt` · `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-d1b.txt` |
| `__tests__/calc/__probe_oh_d2_marker.test.ts` | D2 E1~E6 · 표지 제거 모사 · 다건 `resolveLthdPartsEcho` | `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-d2.txt` |
| `__tests__/components/__probe_oh_d3.test.ts` | D3 사안 A~F · 엔진 `p` · 명세서 산식·비고·근거 | `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-d3.txt` |
| `__tests__/components/__probe_oh_d4.test.tsx` | D4 케이스 A~D · route 응답 · `BundledAllocationCard` 렌더 | `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-d4.txt` |
| `__tests__/calc/__probe_oh_rev.test.ts`(v1.0 검토) | D1 P1·P4·P2 재측정 · ⑳ A 단계 목록 · P4 ③ 세율구분·세율 칸 | `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-rev.txt` |

- 그 밖에 코드 판독·grep: 표지 설정 지점(`transfer-tax.ts:738`·`transfer-tax-normal-return.ts:127,288`) · `table2Fallback` 호출부 · `.apportioned` 소비처 · `lib/pdf` 내 「보유 기간분」·`LTHD_EXCLUSION` 0건 · `git log -S`(표지·sub-step·`table2Fallback` 생성 시점).
- 법령 원문(KoreanLaw MCP): 「소득세법」 §95②(시행 2026-07-01) · 「소득세법 시행령」 §155⑳ 전단·§160①2호·§166⑥(MST 292131, 시행 2026.12.3.) · 「소득세법 시행규칙」 별지 제84호서식 부표 1 작성방법 12(bylSeq 008400) · 「부가가치세법 시행령」 §64①1호(시행 2026.4.1.).
- v1.1 코드 판독·grep(새 probe 없음): `toHouseVerdict` 호출처(`transfer-tax-aggregate-asset-records.ts:286·308`) · 표지 소비처 3곳 · `resolveLthdTable2OneHouseAxis`(`lthd-table2-subject.ts:47-52`)와 `deemedOneHouseBy155`(`transfer-tax.ts:586`) 순서 · 다필지 단계 라벨(`transfer-tax-multi-parcel-branch.ts:131-162`) · ⑳ 단계 push 지점(`transfer-tax-rental-housing-step-notices.ts:180-262`) · PDF 단계 렌더(`ResultPdfDocument.tsx:532-535·601-616`) · `findStepByLabel`·`getStep` 소비처 · `Cross1045Client.tsx` `resultData` 사용처 · `breakdownToFilingResult` · `SHARE_ID_SEPARATOR` 사용처 · `<BundledAllocationCard` 렌더 지점 · `shareName`·echo 소비처.

## 검토 반영(v1.1)

v1.0 적대적 검토(high 0 · medium 9 · low 9) 18건을 이 커밋(`a52e630f0`)에서 file:line을 다시 열어 확인했다. 검토 probe 원자료는 `/private/tmp/claude-501/s/313812697161/scratchpad/plan4-rev.txt`(다시 돌리지 않고 원자료를 읽음).

| # | 검토 지적 | 판정 | 반영 위치 · 이유 |
|---|---|---|---|
| 1 | §2.5 A-1 「표지는 짝 부수토지 카드 판정 축이라 안 쓴다」는 근거 오류 | **반영** | `toHouseVerdict`는 주택 카드 결과만 받고(asset-records :286·308) :151은 `applyException`까지 요구 — 다필지(토지 전용)는 오지 않는다. §2.5를 A-1a(표지 한 줄, 추천)·A-1b(sub-step)로 나누고 P4-Q3을 방식 선택으로 바꿈. 추가로 확인한 것: 표지 값은 타입 주석상 세대 축인데 §155 의제(:586)가 다필지 분기(:290)보다 늦어 값 선택이 남음(V-21, 소비처 영향 없음) |
| 2 | PDF 단계 목록 누락 · V-6 닫기 | **반영** | §1.1 영향 화면에 PDF 「계산 단계」(`ResultPdfDocument.tsx:532-535·601-616`) 추가 — `sub` 처리 없고 근거까지 찍음. V-6 닫음, §1.5 Playwright에 PDF 포함 |
| 3 | ⑳ A에 부모 「장기보유특별공제」 step 없음 | **반영** | §1.2-1에 단계 목록(검토 probe) 기록, §1.4에 부모 step 설계·소비처 2곳(`DetailedStatementLthdItems.ts:102`·`MultiTransferPropertyBreakdown.tsx:322`) 추가, 새 결정 P4-Q10 · T1에 부모 step·명세서 산식 단언. 렌더 모양은 V-20 |
| 4 | RH-A1(P4) anchor 없음 · P4-Q4에 #4670 선례 누락 | **반영** | §1.5 T7(P4) 추가 · P4-Q4에 「③ 빈칸 + ⑯ 01」 조합과 #4670 선례·「세율 6%」 실측 기록 |
| 5 | 다필지 sub-step에 `mpLtd > 0` 조건 없음 | **반영** | A-1b에 조건 명시(⑳ B :522 선례), §2.6 T1″(3년 미만 다필지 · #4713 문구 그대로) 추가. A-1a(추천)는 구조상 이 문제가 없음을 기록 |
| 6 | 합 불변식 테스트 없음 | **반영** | §2.6 T4′-2 추가(첫 분기 :274-276 무검증 · 재개발 분기만 :283 검증). nbl·laterLand·#4664 시료 포함. 일반 경로 전 격자에서 지금 성립하는지는 미측정이라 V-19로 두고 「깨지는 기존 경로는 가드에서 빼고 별건」 규칙을 적음 |
| 7 | V-4 거주 개월 출처 둘 | **반영** | V-4·§2.6 Playwright 수정(`FilingFormTableHelpers.ts:231` 자산∨폼 전역 · `FilingFormTableAggregateHelpers.ts:246` 자산만 · 기본 `"housing"`) |
| 8 | 「Q-9」 라벨 충돌 | **반영** | 이 문서의 질문을 P4-Q1~P4-Q10으로 바꾸고, 메모리 쪽은 「메모리 12-23 Q-9(표1 통일)」로 부름. 머리에 번호 안내 추가 |
| 9 | §4.4 지분 표기·echo와의 관계 누락 · V-15 닫기 | **반영** | 라벨 = `GbResultBlocks.tsx:57-58` `shareName`과 같은 글자 · 머리 행 값 = route echo(:366·:369-371, 화면이 이미 읽음 — `DetailedStatementGbAsset.ts:37·50`), D4-1에 echo = 행 합 단언. V-15 닫음 |
| 10 | T6 경로 오기 | **반영** | `__tests__/tax-engine/rental-housing-exception/`로 정정 · ⑯ 단언은 route harness 시료가 따로 필요함을 적음 |
| 11 | T5 「412,000,000」 출처 | **반영(일부)** | 리터럴은 파일에 없다는 지적은 맞다. 다만 같은 테스트 :86-88의 식에서 손계산된다(364,000,000 + 48,000,000) — 「확인 필요」 대신 출처 줄을 적음 |
| 12 | 테스트 번호 겹침(T4) | **반영** | D2 격자 가드를 T4′로 바꿈. D1 T7 빈자리는 #4의 P4 anchor로 채움 |
| 13 | §2.1 `Cross1045Client.tsx` 누락 | **반영** | §2.1에 한 줄 추가(:224-305 숫자만 · :752 고지만) — 결론 불변 |
| 14 | §3.4 공통 판정 미확정 · V-9 좁히기 | **반영** | `resolveLthdFilingKind(...) === "excluded"`로 확정, 인라인 대안 삭제. V-9를 「실제 입력 실재 여부만 미측정」으로 좁힘 |
| 15 | 다건 건별 신고서·명세서 기술 없음 | **반영(정정 포함)** | §3.1에 건별 신고서(`breakdownToFilingResult` — 사유 미적재, grep 0건)·「신고서 항목 주석」(사유 grep 0건) 추가, V-18. 「건별 명세서」는 따로 없다(다건 명세서는 `MultiTransferTaxResultView.tsx:598` 한 곳) |
| 16 | V-16 범위 · PR-3 범위 명시 | **반영** | §4.4·§5 PR-3을 일반건물 축 B로 명시, V-16에 grep 결과 기록 |
| 17 | §1.2-6·§1.4 줄번호(:646-655) | **반영** | 「반환 객체에 표지 없음 — 파일 안 grep 1건은 주석 :517」로 바꿈 |
| 18 | PR-1 반복 테스트 명령 누락 | **반영** | §5 PR-1 칸에 `npx vitest run __tests__/tax-engine/rental-housing-exception/ __tests__/calc/ __tests__/components/statement-lthd*` 추가 |

- 기각: 없음. #11·#15는 지적의 일부를 정정해 반영했다(위 표).
- 재제안 금지 결정과의 충돌: 새로 추가한 P4-Q10·P4-Q3 (a)는 메모리 12-23 Q-9(표1 통일)·#4713 비고 문구·⑳ B 짝 카드 A·#4698 묶음 규칙을 바꾸지 않는다. P4-Q3 (a)는 ⑳ A에 표지를 싣지 않으므로 `houseTable1ByRentalUnits`(:151) 판정도 그대로다.
