# 상증법 §45의4 사업기회 제공 증여의제 — 설계 (2026-12-10)

집행기준 45의4-34의4-2~4 대조에서 「엔진 없음」 확인 → 사용자 결정: **이번에 구현**(당초 계산 + 배당소득 공제 먼저, 정산 ③⑥은 2단계).
2026 초 Phase 3에서 「산식 박스 미렌더」로 보류했던 사유는 해소됐다 — 아래 근거는 전부 KoreanLaw MCP 원문.

## 1. 근거 (verbatim 확인)

| 근거 | 내용 |
|---|---|
| 법 §45의4① (현행 MST 276123) | 수혜법인 = 지배주주등 주식보유비율 30% 이상. 증여시기 = **개시사업연도 종료일**. 산식 `[{(개시사업연도 수혜법인 이익 × 지배주주등 주식보유비율) − 개시사업연도분 법인세 납부세액 중 상당액} ÷ 개시사업연도 월 수 × 12] × 3` |
| 법 §45의4④ | 주식보유비율은 개시사업연도 종료일 기준 |
| 영 §34의4③ | 수혜법인 이익 = 사업부문 영업이익(매출 − 매출원가 − 판관비) ± 법인세법 §23·§33·§34·§40·§41, 영 §44의2·§74 세무조정. 부문 구분 불가 시 시행규칙 |
| 시행규칙 §10의9② | 부문 구분 불가: (세무조정 후 전체 영업이익) × (해당 부문 매출액 ÷ 전체 매출액) |
| 영 §34의4④ | 법인세 상당액 = (산출세액[토지등 양도소득 법인세 제외] − 공제·감면) × min(1, 수혜법인 이익 ÷ 각사업연도소득) |
| 영 §34의4⑤ | 배당소득 공제 = 배당소득 × 증여의제이익 ÷ (사업연도 말 배당가능이익 × 지배주주등 보유비율), 음수면 0 |
| 영 §34의4⑦⑧ | 제공법인 제외: 조특법상 중소기업 / 수혜법인 보유비율 50% 이상 법인 |
| 별지 제10호의4서식 부표3 ㉑ | `[{(⑪ 또는 ⑮ × 수증자 지분율) − ⑳} ÷ ④ × 12] × 3` — **⑳ 법인세 상당액에 지분율을 곱하지 않는다**(법 산식 문언과 같음) |
| 법률 제13557호 부칙 §4 | 2016.1.1. 이후 개시 사업연도에 제공받은 분부터 |
| 영 §34의4③④ 「개정 2017.2.7」 | 현행 ③④ 문언은 2017-02-07부터 — 그 전 문언 미확인 |
| 법 §47①·§55①2호 | 합산배제증여재산 · 과세표준 = 증여의제이익(3천만원 공제 없음) — 엔진에 `deemed_profit` 스트림이 이미 있다 |

## 2. 범위

- **포함**: 당초 증여의제이익(①) · 이익 산정 2방식(부문 직접 / 매출비율 안분) · 법인세 상당액(④, 비율 상한 1) · 배당소득 공제(⑤) · 요건 판정(30%·제공법인 제외 2종·특수관계·제공 방법) · 시기 게이트.
- **제외(2단계)**: 정산(③⑥ — 3개 사업연도 이익 합계·환급), 간접보유비율 자동 계산(직·간접 합계를 입력받는다).
- **시기 게이트**: 증여일(개시사업연도 종료일) < **2017-02-07** → 계산하지 않음(영 ③④ 현행 문언 시행 전 · 그 전 문언 미확인). 이 날 이후 종료 사업연도는 개시일이 2016-01-01 이후라 부칙 §4도 자동 충족.

## 3. 엔진 (`lib/tax-engine/gift-deemed/business-opportunity.ts`)

입력 `BusinessOpportunityInput` (type `"business_opportunity"`):
- `fiscalYearEndDate`(=giftDate) · `fiscalYearMonths`(1~12 정수)
- `profitMode: "division" | "sales_ratio"`
  - division: `divisionOperatingProfit`(± 세무조정 반영 후 금액)
  - sales_ratio: `totalOperatingProfit`(세무조정 후) · `divisionSales` · `totalSales`
- `corpTaxComputed`(산출세액, 토지등 양도소득 법인세 제외) · `corpTaxCredits`(공제·감면) · `corpIncome`(각사업연도소득)
- `doneeRatio`(수증자 직·간접 보유비율 분수) · `groupRatio`(지배주주등 합계 — 30% 판정)
- 요건: `providerIsRelated` · `providerIsSme` · `providerOwnedByBeneficiary50` · `provisionByContract`
- 배당: `dividendIncome?` · `distributableProfit?`

정수 산식(절사 순서 — 법 산식 괄호 순):
1. 이익 P = division ? 입력 : floor(총영업이익 × 부문매출 ÷ 전체매출)
2. 지분분 A = floor(P × 수증자비율)
3. 법인세 상당액 T = floor(max(0, 산출 − 공제) × min(1, P ÷ 소득))  (소득 ≤ 0이면 비율 1)
4. 증여의제이익 G = max(0, floor((A − T) × 12 × 3 ÷ 월수))
5. 배당 공제 D = (배당 > 0 && 배당가능이익 × 비율 > 0) ? floor(배당 × G ÷ (배당가능이익 × 수증자비율)) : 0
6. 최종 = max(0, G − D)

## 4. 14지점

①②③ `deemed-form-state.ts` `bo*` 필드 · ④ `gift-deemed-api-phase3.ts` · ⑤ `business-opportunity-form.tsx` · ⑥ 해당 없음(증여의제 계산기에 사이드바 합계 없음 — `components/calc/deemed-gift`·`app/calc/gift-deemed`·`lib/stores` grep 0건) · ⑦ `DeemedGiftResultView` 상세 카드 · ⑧ `gift-deemed-validate-phase3.ts` · ⑨⑫ `gift-deemed-input-phase3.ts`(validators) · ⑩ required-refines · ⑪ 해당 없음 · ⑬ body · ⑭ route(공용 `calcDeemedGift`).
유형표: `DeemedGiftType` · `gift-deemed-type-meta` · `taxpayer-gate`(2표) · `dup-exclusion` · `shared.tsx` 선택지 · `DeemedDetailModal` · §55①2호 스트림 매핑.

## 5. anchor (손계산)

P 10억 · 수증자 40% · 산출 2억 · 공제 0 · 소득 20억 · 월수 12 → A 4억 · T = 2억 × 0.5 = 1억 · G = (4억 − 1억) × 3 = **9억**.
월수 6 → G = 3억 × 12 ÷ 6 × 3 = **18억**. 배당 5천만 · 배당가능이익 10억 → D = 5천만 × 9억 ÷ (10억 × 0.4) = **112,500,000** → 최종 787,500,000.

## 6. 구현 결과 (2026-12-10)

- 엔진 anchor 20건(`__tests__/tax-engine/gift-deemed/business-opportunity.anchor.test.ts`) · 파이프라인·⑧↔⑫ anchor 11건(`__tests__/calc/gift-deemed-business-opportunity-pipeline.anchor.test.ts`) · E2E 2건(`e2e/gift-deemed-business-opportunity.spec.ts` — 9억, 2016.12.31. 차단).
- 뮤테이션 3종(30% 경계 `>=`→`>` · 3배 `36`→`24` · 비율 1 한도 제거) 모두 anchor가 잡음.
- 매니페스트: `상증법 §45의4`(additions-inheritance.ts) · `상증령 §34의4`·`상증칙 §10의9`(additions-inheritance-decree-gift-deemed.ts — 800줄 정책으로 「증여의제 이익 계산」 절을 분리) · `npm run verify:legal` 3건 PASS.
- §45의4① 「개정 2025.12.23」 대조: 「직접 또는 간접으로 보유하는」 문구가 빠지고 정의가 §45의3①(「이 조, 제45조의4 및 제45조의5에서 "주식보유비율"」 — 직접 또는 간접 보유)으로 옮겨졌을 뿐, 30% 요건·산식은 같다 → 입력 라벨 「직접+간접」 유지, 시기 구분 불필요.
- §4의2⑥ 단서·§43① 모두 「제45조의3부터 제45조의5까지」 → 연대납부 면제 표지 true · 중복배제 대상 true(원문 확인).
- 남은 것: 정산(법 ③⑤·영 ⑥) 2단계 · 지배주주등 여럿일 때 법인세 상당액 전액 차감 여부=「확인 필요」 안내.
