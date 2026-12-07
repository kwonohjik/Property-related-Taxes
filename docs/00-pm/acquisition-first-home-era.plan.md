# 취득세 — 생애최초 주택 감면(지특법 §36의3) 취득일 연혁 계획서

> 상태: 계획 · 결정 (가) 「2020.7.10.~2022.6.20. 취득은 종전 산식 구현 + 합산소득 7천만원 이하 토글」 (사용자 2026-11-29) · PR 2개
> 기준 커밋: `f1cd07ca0` (master)

## 1. 결함

엔진은 생애최초 감면을 **취득일과 무관하게 현행 요건**(12억 이하 · 200만원 한도 · 소형주택 300만원)으로 계산한다.

- 판정: `calcFirstHomeReduction` (`lib/tax-engine/acquisition-surcharge/index.ts:581`) — 날짜 인자 없음 · 12억(`FIRST_HOME_PRICE_LIMIT`) · 중과세율 3% 초과면 불가
- 금액: `lib/tax-engine/acquisition-tax.ts:615` — `min(본세, isSmallHouseFirstHome ? 300만 : 200만)`
- 경고 「취득일로부터 3개월 내 전입신고 의무 (§36의3②)」 — ②는 공동취득 한도 조항(인용 오류), 2026.1.1. 이후 ④에는 3개월 전입 사유가 없다
- 화면 `components/calc/acquisition/Step5.tsx` 도움말 「2024년 이전: 수도권 4억·비수도권 3억」 — 그 한도는 2022.6.20.까지(법률 제19232호 부칙 제5조), 소득 요건·50% 경감 구조 누락. 소형주택 토글 설명에 라목(인구감소지역, 2026.1.1.~) 없음

### 1.1 법령 (KoreanLaw MCP 본문·부칙 실독 2026-11-29)

| 근거 | 내용 | 조회 |
|---|---|---|
| 법률 제17474호(2020.8.12.) §36의3① | 1가구 무주택 + **합산소득 7천만원 이하** + 취득 당시의 가액 **3억원(수도권 4억원) 이하** 유상거래(부담부증여 제외) · 2021.12.31.까지 · 1호 「1억 5천만원 이하인 경우에는 취득세를 면제」 · 2호 「1억 5천만원을 초과하는 경우에는 취득세의 100분의 50을 경감」 · 단서 20세 미만 등 제외 | MST 220929 jo=제36조의3 |
| 같은 법 부칙 제4조 | 「제36조의3의 개정규정은 2020년 7월 10일 이후 최초로 취득하는 경우부터 적용한다.」 | MST 220929 jo=부칙 |
| 법률 제18656호(2022.1.1.) §36의3① | 본인·배우자 무주택 · 소득·가액·1호·2호 구조 동일 · 2023.12.31.까지 · 단서 미성년자 제외 | MST 238265 |
| 법률 제19232호(2023.3.14.) §36의3① | 소득 요건 삭제 · 취득당시가액 **12억원 이하** · 1호 산출세액 200만원 이하 면제 · 2호 초과 시 200만원 공제 · ② 공동취득 총 200만원 · 2025.12.31.까지 | MST 248611 |
| 같은 법 부칙 제5조 | 「제36조의3의 개정규정은 2022년 6월 21일 이후 취득하는 경우부터 적용한다.」 | MST 248611 jo=부칙 |
| 법률 제20632호(2025.1.1.) §36의3① | 1호 가~다목(60㎡ 이하·3억(수도권 6억) 이하 아파트 외 공동주택·도시형 생활주택·다가구 호수) **300만원** · 2호 그 밖 200만원 | MST 268023 |
| 같은 법 부칙 제2조 | 제36조의3제1항·제2항 개정규정은 이 법 시행 이후 납세의무가 성립하는 경우부터 | `legal_analysis(applicable_law)` 발췌 |
| 법률 제21309호(2026.1.1.) §36의3① | 1호 **라목 인구감소지역 주택** 추가 · 「본인이 거주할 목적」 · **2028.12.31.까지** · ④ 추징 = 취득일(임대인 지위 승계 시 임대차 만료일)부터 3년 이내 매각·증여·다른 용도 | MST 282551 (efYd 20260101) |
| 같은 법 부칙 제5조① | 「제36조의3제1항의 개정규정은 이 법 시행 이후 납세의무가 성립하는 경우부터 적용한다.」 | 같은 발췌 |
| 구 §36의2 (2013.8.6. 시행본) | 생애최초 주택 취득세 **면제** — 세대 합산소득 7천만원 이하 · 6억원 이하 · 2013.12.31.까지 · 적용례 2013.4.1. 이후 취득(법률 제11762호·제11999호 부칙 제2조) | MST 142645 jo=제36조의2 |
| 구 §36의2 (2019.1.1. 시행본) | 「생애최초 주택 구입 **신혼부부**에 대한 취득세 경감」 — 50% · 3억(수도권 4억)·60㎡ 이하 · 2019.12.31.까지 (별개 제도) | MST 206031 jo=제36조의2 |

### 1.2 연혁 구간 (§20 취득일 기준)

| 구간 | 체계 | 엔진 목표 |
|---|---|---|
| ~2020.7.9. | §36의3 없음 | 감면 없음 + 고지 (구 §36의2는 Q-1) |
| 2020.7.10.~2022.6.20. | 종전: 소득 7천만 · 3억/수도권 4억 · 1.5억 이하 면제 · 초과 50% | **결정 (가)** 종전 산식 + 소득 토글 |
| 2022.6.21.~2024.12.31. | 12억 · 200만원 | 200만원만 (소형 300만원 토글 무시 + 고지) |
| 2025.1.1.~2025.12.31. | + 1호 가~다목 300만원 | 현행 로직 |
| 2026.1.1.~2028.12.31. | + 라목 인구감소지역 | 현행 로직 + 화면 설명 라목 |
| 2029.1.1.~ | 일몰 | 감면 없음 + 고지 |

구간 경계는 모두 「이후」(당일 포함) — 2020-07-10·2022-06-21·2025-01-01·2026-01-01 당일은 새 체계, 2028-12-31 당일은 감면.

## 2. 실측 (master probe 2026-11-29 · 개인 1주택 매매 · 수도권 · 59㎡ · 본세 기준)

| 시료 | 지금 감면 | 법령상 | 차이 |
|---|---|---|---|
| A 2019-06-01 3억 | 2,000,000 | 0 (§36의3 적용 전) | +2,000,000 |
| B 2020-07-09 3억 | 2,000,000 | 0 | +2,000,000 |
| C 2021-03-01 1.5억 | 1,500,000 | 1,500,000 (면제 · 소득 충족 시) | 0 |
| D 2021-03-01 수도권 3.5억 | 2,000,000 | 1,750,000 (50% · 소득 충족 시) | +250,000 |
| E 2021-03-01 수도권 5억 | 2,000,000 | 0 (4억 초과) | +2,000,000 |
| F 2024-06-01 소형 3억 | 3,000,000 | 2,000,000 (300만원 구간 전) | +1,000,000 |
| G 2025-06-01 소형 3억 | 3,000,000 | 3,000,000 | 0 |
| H 2029-03-01 3억 | 2,000,000 | 0 (일몰) | +2,000,000 |

C·D는 소득 토글이 꺼져 있으면 0(「모름」= 혜택 불성립 + 확인 필요 — 메모리 `feedback_unknown_fact_applies_unfavorably`).

## 3. 설계

### PR-1 엔진 (E-1~E-5)

- **E-1** 단일 소스 leaf `lib/tax-engine/acquisition-first-home-era.ts`
  - `type FirstHomeRegime = "before_36_3" | "pre_19232" | "cap_200" | "small_300" | "small_300_depop" | "sunset"`
  - `resolveFirstHomeRegime(acquisitionDate: string): FirstHomeRegime` — 경계는 `ACQUISITION_CONST`(`FIRST_HOME_36_3_FROM "2020-07-10"` · `FIRST_HOME_19232_FROM "2022-06-21"` · `FIRST_HOME_SMALL_FROM "2025-01-01"` · `FIRST_HOME_DEPOP_FROM "2026-01-01"` · `FIRST_HOME_UNTIL "2028-12-31"`) · 문자열 비교(신규 `new Date` 금지)
  - `calcPre19232FirstHomeReduction({ acquisitionTax, acquisitionValue, isMetropolitanRegion, incomeWithinLimit })` — 소득 미충족 또는 가액 초과(3억/수도권 4억, 「이하」) → 0 + 사유 · 1.5억 이하 → 본세 전액 · 초과 → `applyRate(본세, 0.5)`
- **E-2** 입력 `firstHomeIncomeWithin70M?: boolean` (종전 §36의3① 합산소득 7천만원 이하) — 타입 · Zod ⑫(`_zodEngineSyncGuards`) · Route ⑭
- **E-3** `calcFirstHomeReduction`에 `acquisitionDate` 전달 → 구간별 분기
  - `before_36_3`·`sunset`: `isEligible:false` + 고지(연혁 근거 상수)
  - `pre_19232`: 12억 검사 대신 E-1 판정 · 금액은 E-1 결과(200만 상한 없음)
  - `cap_200`: `isSmallHouseFirstHome`이어도 200만 + 고지 「소형주택 300만원은 2025.1.1. 이후 취득분부터(법률 제20632호 부칙 제2조)」
  - 그 외: 현행
  - 금액 계산(`acquisition-tax.ts:615`)은 판정 결과의 금액·한도를 그대로 쓴다(한도 재계산 금지 — 단일 소스)
- **E-4** 경고 문구 정정 — 인용 §36의3② → ④ · 2026.1.1. 전 취득은 종전 ④(3개월 내 상시 거주 미개시·3개월 내 추가 취득·3년 미만 거주 중 매각 등), 이후는 현행 ④(3년 이내 매각·증여·다른 용도, 임대인 지위 승계 시 임대차 만료일 기산)
- **E-5** 법령 상수 `ACQUISITION.*` — 17474 부칙 제4조 · 19232 부칙 제5조 · 20632 부칙 제2조 · 21309 부칙 제5조 · §36의3④. 부칙 인용은 PR #3760과 같은 방식(`lib/legal-verification/coverage.ts` 「지방세특례제한법 법률」 면제 메모에 추가) · 「(법률 제N호로 …)」 괄호 금지(메모리 `feedback_legal_code_parenthetical_law_number_parse`) · `npm run verify:legal`
- anchor `__tests__/tax-engine/acquisition-tax/first-home-era.anchor.test.ts` — §2 시료 A~H 목표값 + 경계 당일(2020-07-09/10 · 2022-06-20/21 · 2024-12-31/2025-01-01 · 2028-12-31/2029-01-01) + 1.5억 · 4억 「이하」 경계 + 소득 토글 off/on · 수정 전 실패 확인
- 커밋 전 `acquisition-cost-review` 에이전트

### PR-2 화면 (U-1~U-3)

- **U-1** `firstHomeIncomeWithin70M` 클라이언트 ①②③④⑧ — `ToggleCard`(violet) 「부부 합산소득 7천만원 이하」, `isFirstHome` ON + 취득일이 `pre_19232`일 때만(판정은 E-1 `resolveFirstHomeRegime` 직접 import — 화면 재정의 금지) · ④는 그 구간에서만 전송
- **U-2** `isSmallHouseFirstHome` 토글 — `cap_200` 이전 구간이면 `disabled` + `disabledReason` 「2025.1.1. 이후 취득분부터」 · 2026.1.1. 이후는 description에 「인구감소지역 주택」 병기
- **U-3** `Step5.tsx` 도움말 정정 — 구간표(1.2) 요약 · 종전 4억/3억 문구를 「2022.6.20.까지 취득: 소득 7천만원 · 3억(수도권 4억) · 1.5억 이하 면제·초과 50%」로 · 추징 문구 E-4와 일치
- 브라우저(Playwright) — 2021 수도권 3.5억 소득 ON 1,750,000 · OFF 0 · 2024 소형 토글 비활성 · request body 신규 필드 확인
- `ui-engine-sync-checker`

### 14지점 (신규 입력 `firstHomeIncomeWithin70M`)

①②③ `components/calc/acquisition/shared.ts`·`normalize.ts` · ④ `lib/calc/acquisition-tax-api.ts` · ⑤ `Step5.tsx` · ⑥ 사이드바 생애최초 표시 없음(grep 0건 — 해당 없음) · ⑦ 결과 감면 행은 기존 `reductionAmount` · ⑧ `lib/calc/acquisition-tax-validate.ts`(차단 없음 — 미입력=false) · ⑨⑩ 해당 없음 · ⑪ 해당 없음 · ⑫ `lib/validators/acquisition-input.ts` · ⑬ 취득세는 `callAcquisitionTaxAPI` body · ⑭ `app/api/calc/acquisition/route.ts`

## 4. 미검증 (Pre-Do에서 실측)

- ~~V-1~~ ✅ 수도권 판정 칸 (2026-11-29 확인) — 종전 3억/4억은 **Step3 「수도권 소재」 `isMetropolitanRegion`**(`components/calc/acquisition/Step3.tsx:155` 「수도권(서울·경기·인천) 소재」 · ④ `lib/calc/acquisition-tax-api.ts:320` → 엔진 `acquisition-tax.ts:394`)을 쓴다. 생애최초용 `form.isMetropolitan`(`acquisition-tax-api.ts:494`)은 화면 칸이 없다(`Step5.tsx` [L3] 주석 — 토글 제거됨) → 항상 false. 이번 PR에서 판정에 쓰지 않으며 삭제는 하지 않는다(관찰만)
- **V-2** 종전 ① 「1가구」(2020.8.12. 시행본: 세대주·세대원 전원) vs 2022.1.1. 시행본(본인·배우자) — 무주택 판정은 `isFirstHome` 토글 하나라 계산 차이 없음 · 화면 도움말만 구간별로
- **V-3** 감면 시 지방교육세·농특세 — 현행 엔진은 본세에서만 감면을 뺀다(`acquisition-tax.ts:647`). 이번 범위에서 바꾸지 않음 · 확인 필요로 §5에 남김
- **V-4** 구 §36의2 신혼부부 경감의 시작·종료일 — 2019.1.1. 시행본만 확인(2019.12.31.까지). Q-1이 (나)일 때만 필요

### 4.1 PR-1 결과 (2026-11-29)

- 단일 소스 `lib/tax-engine/acquisition-first-home-era.ts` — `resolveFirstHomeRegime`·`judgeFirstHomeEligibility`·`calcFirstHomeReductionAmount` · 호출부 `calcFirstHomeReduction`(`acquisition-surcharge/index.ts`)·`acquisition-tax.ts` 후보 1 · 산식 `acquisition-tax-steps.ts`는 `bestReduction.formula`
- 종전에는 생애최초 판정 경고(12억 초과·추징)가 결과 `warnings`에 실리지 않았다 → 이번에 싣는다
- anchor `first-home-era.anchor.test.ts` 21건 — master에서 14건 실패 확인(당시 17건 기준) · 수정 후 전부 통과
- `acquisition-cost-review`: 세액 FAIL 0 · 고지 경미 FAIL 1건(2021.12.31. 이전 취득 ④ = 2020.8.12. 시행본, 법률 제18656호 부칙 제12조) → 반영. 2022.1.1.~2025.12.31. 취득은 2026.1.1. 이후 발생 사유에 현행 ④(법률 제21309호 부칙 제5조②) 고지
- `ACQUISITION.FIRST_HOME_CLAWBACK`(§36의3④) verify 규칙 추가 · `npm run verify:legal` 571 통과

### 4.2 PR-2 결과 (2026-11-29)

- ④는 `firstHomeIncomeWithin70M`이 true면 보낸다(구간 판정은 엔진 — 구간 밖 값은 엔진이 읽지 않음, 계획 U-1 「그 구간에서만 전송」에서 변경: ④가 화면 취득일을 판정하려면 `buildAcquisitionTaxBody`를 재귀 호출해야 한다)
- 화면 취득일 `formAcquisitionDate`를 사이드바에서 `lib/calc/acquisition-form-date.ts`로 옮겨 Step5와 공유(본문 동일)
- 소형주택 토글: 300만원 구간 밖이면 비활성 — 다른 취득일에서 켜 둔 값은 끌 수 있게 열고 안내(sync-checker Low-1)
- 결과 「감면 가능성」 패널: 2020.7.10. 전·2029년 이후 취득은 생애최초 제안 없음 · 종전 구간은 「면제·50%」
- 화면 anchor 7건(Step5 수정 전 5건 실패) · Playwright `[36의3]` — 2021 수도권 3.5억 + 소득 ON → body `firstHomeIncomeWithin70M: true` · 감면 1,750,000
- `ui-engine-sync-checker`: 14지점 High·Medium 0 · Low-2(날짜 미입력 시 화면은 로컬 오늘, 엔진은 UTC 오늘 — 구간 경계와 멀어 관찰만)

## 5. 범위 밖 (관찰만)

- 감면분 농특세(농특세법 §5①1호)·지방교육세 처리 — 확인 필요(V-3)
- `calcFirstHomeReduction`은 중과세율(>3%)이면 감면을 포기한다. ① 「제13조의2의 세율을 적용하지 아니한다」 문언상 감면 + §13의2 미적용이 맞을 수 있다 — 변경 전부터의 동작 · 1주택 취득이면 중과가 없어 실무상 드묾(리뷰 C-2)
- 2026.1.1. 이후 ① 「대한민국 국민」·「본인이 거주할 목적」, 종전 20세 미만·미성년자 제외, 2020~2021 「1가구」 무주택 — 입력 칸 없음 → PR-2 도움말
- `form.isMetropolitan`(생애최초 수도권) 화면 칸 없는 잔존 필드 — 관찰만
- 2029.1.1. 이후 일몰은 현행 법문 기준 — 연장 개정 시 `FIRST_HOME_UNTIL`만 바꾼다
- 종전 ① 단서(20세 미만·배우자 주택 소유 등)·③ 무주택 의제 각 호는 입력 칸 없음 → `isFirstHome` 토글 도움말로 안내

## 6. 사용자 결정

| # | 질문 | 선택지 | 상태 |
|---|---|---|---|
| (가) | 2020.7.10.~2022.6.20. 취득 | (가) 종전 산식 + 소득 토글 / (나) 미적용 + 고지 | ✅ (가) 2026-11-29 |
| Q-1 | 2020.7.10. 전 구 §36의2 (2013.4.1.~12.31. 생애최초 면제 · 신혼부부 50% 경감) | (가) 고지만 — 「이 계산기는 구 §36의2를 계산하지 않습니다」 / (나) 두 제도 구현 | ✅ (가) 2026-11-29 |

## 7. 순서

1. Pre-Do: anchor 시료 A~H 작성 → 수정 전 실패 확인
2. PR-1 엔진 → `acquisition-cost-review` → push(load 게이트) → CI 전건 SUCCESS + head 일치 → 머지
3. PR-2 화면 → `ui-engine-sync-checker` → Playwright E2E → 머지

## 후속 — 형제 리뷰 2026-12-07 (AQ-3 · AQ-4)

- **AQ-3** 지분 취득 주택 + 선형보간: 엔진은 전체 주택 가액(지방세법 §11①8호 후단)으로 세율을 정하는데 결과 화면 `LinearInterpolationGraph`·`RateScenarioTable`이 지분 가액으로 그렸다(지분 3.5억/50% → 엔진 1.67%, 그래프 「3.5억」). 결과에 `housingShareRateBasis`(지분 취득일 때만)를 싣고 두 컴포넌트가 그 값과 「전체 주택 가액」 라벨을 쓴다. 세액 불변.
- **AQ-4 (a)** ⑧·⑫가 엔진이 소형주택 요건을 보지 않는 경우에도 막았다 — 2024 매매+소형 토글+70㎡(엔진 200만원 한도+고지)·2025 증여+소형 토글+면적 미입력. 공용 술어 `isSmallHouseCheckApplicable`(유상거래 원인 `FIRST_HOME_ONEROUS_CAUSES` · 300만원 구간)로 ⑧(`formAcquisitionDate`)·⑫(`determineAcquisitionTiming`, 엔진과 같은 §20 취득일)를 게이트.
- **AQ-4 (b)** 생애최초 토글을 고지 없이 버리던 경로에 고지: 유상거래가 아닌 원인(증여·부담부증여·상속 등 — §36의3① 「유상거래(부담부증여는 제외한다)」) · 사치성 중과 분기(고급주택 — 지방세특례제한법 §177 3호, `ACQUISITION.REDUCTION_EXCLUDED_PROPERTY` 매니페스트 등록). 세액 불변.
- anchor: `__tests__/components/acquisition-aq3-aq4.anchor.test.tsx`(10건 · 뮤테이션 5/5). 기존 `acquisition-tax-surcharge.test.ts` 「상속은 생애최초 감면 대상 아님」은 undefined → 미적용 고지로 단언 갱신.
