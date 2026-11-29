# 취득세 남은 값 조사 결함 — 수정 계획

- 작성: 2026-11-29 · 기준 master `46ff2c33f`
- 출처: #3748(브라우저 실측 결함 5건) 뒤 「확인 필요」로 남긴 관찰 2건의 조사.
  - 관찰 1: 취득 원인을 바꾸면 숨은 값이 계산 요청에 남는다.
  - 관찰 2: 부담부증여 응답의 요약 필드 `isSurcharged`·`appliedRate`가 실제 세율과 다르다.
  - 관찰 1을 따라가다가 별장 판정 결함(V-1)을 새로 찾았다.
- 실측 방법: throwaway probe. 화면 폼 값(`FormState`)을 ④ `buildAcquisitionTaxBody`로 바꾸고, ⑫ `acquisitionTaxInputSchema`와 엔진 `calcAcquisitionTax`를 그대로 통과시켰다. ⑧ `validateStep(0~5)`도 함께 돌렸다. probe는 삭제했고, 아래 수치는 그 실행 결과다.
- 세액 영향: **있다.** V-1은 과대·과소 양쪽으로 틀린다. V-2는 특정 조합에서 틀린다. V-1b와 V-3은 표시만 틀린다.

## 1. 결함 목록

| # | 결함 | 위치 | 세액 |
|---|---|---|---|
| V-1 | 별장 중과 폐지(2023.3.14.) 판정이 §20 취득일이 아니라 **잔금일 칸**만 본다. 칸이 비면 중과를 적용한다. | `lib/tax-engine/acquisition-surcharge/luxury.ts:50` · 호출 `acquisition-surcharge/index.ts:313`(중과 판정)·`:369`(사치성 세율 ctx) · 안내 `acquisition-surcharge/exclusion.ts:72-84` | 과대·과소 |
| V-1c | (PR-1 리뷰 중 확인) 과점주주 물건별 구분 입력은 별장 버킷에 날짜 판정이 아예 없다. 2024년 도달이어도 10%(66,000,000)가 나온다. 올바른 값은 2%로 13,200,000이다. | `lib/tax-engine/acquisition-deemed-bucket-tax.ts:62` (`deemedProvisoRate(b.proviso)`만 본다) | 과대 |
| V-1b | 일시적 2주택 처분기한의 기산일과 2년·3년 체제 선택이 취득일이 아니라 잔금일을 먼저 본다. | `acquisition-surcharge/index.ts:441` (`input.balanceDate ?? input.acquisitionDate`) | 없음(표시) |
| V-2 | 취득 원인을 바꾸면 화면에서 숨은 날짜·거래금액이 계산 요청에 남는다. 엔진은 다른 원인의 칸으로 빈 칸을 대신 채운다. | ④ `lib/calc/acquisition-tax-api.ts:264`(거래금액)·`:490-506`(날짜) → 엔진 `acquisition-timing.ts:178`·`:205`·`:274` · `acquisition-tax.ts:150` · `acquisition-tax-base.ts:433` | 특정 조합 |
| V-3 | 부담부증여 결과의 최상위 `appliedRate`·`isSurcharged`가 유상·무상 분리 세율을 반영하지 않는다. 화면의 「적용세율」·「중과」 표시가 실제 세액과 어긋난다. | 엔진 `acquisition-tax.ts:625-627` · 타입 `types/acquisition.types.ts:585-590` · 화면 `components/calc/results/AcquisitionTaxResultView.tsx:450-456` · PDF `lib/pdf/ResultPdfDocument.tsx:89-92` | 없음(표시) |
| V-4 | (V-2 조사 중 확인) 과세표준을 정할 값이 하나도 없어도 ⑧을 통과하고 세액 0원이 나온다. | ⑧ `components/calc/acquisition/shared.ts:586-606` | 0원 |

### 1.1 V-1 근거와 실측

근거(KoreanLaw MCP 원문 확인):
- 별장 삭제 개정의 적용례는 법률 제19230호(2023.3.14.) 부칙 제2조다. 「이 법은 이 법 시행 이후 **납세의무가 성립하는 경우부터** 적용한다.」
- 지방세기본법 §34①1호는 「취득세: **과세물건을 취득하는 때**」라고 정한다.
- 따라서 기준일은 §20 취득시기다. 잔금일은 그 후보 중 하나일 뿐이다.
- 같은 해석으로 쓰는 상수가 이미 있다. `ACQUISITION.HOUSE_COUNT_PRE_MARRIAGE_RIGHT_APPLICATION`(대통령령 제33325호 부칙 제2조)의 주석(`legal-codes/acquisition.ts:266-269`)이다.

실측(건물 3억, 개인):

| 경우 | 현행 | 잔금일을 같은 날로 넣은 경우(올바른 결과의 대조값) |
|---|---|---|
| 증여, 증여계약일 2024-01-01 | 11.5% 중과 · 38,400,000 | 확인 필요(Pre-Do anchor에서 확정) |
| 신축, 사용승인일 2024-01-01 | 10.8% 중과 · 35,880,000 | 9,480,000 |
| 매매, 등기일만 2024-01-01 | 12% 중과 · 40,200,000 | 4% · 13,800,000 |
| 매매, 잔금 2023-03-20 · 등기 2023-03-10(취득일 3.10.) | 4% · 13,800,000 (**과소**) | 취득일이 폐지 전이므로 12% · 40,200,000이어야 한다 |
| 매매, 날짜 없음 | 12% · 40,200,000 (취득일은 오늘로 임시 처리) | Q-1 |

- 간주취득(지목변경, 2024-05-01)은 현행도 맞게 나온다(2% · 4,400,000). ④가 간주 완료일을 `balancePaymentDate`에 넣어 주기 때문이다(`acquisition-tax-api.ts` 간주취득 블록).
- 안내 문구 「2023년 3월 14일 이후 **잔금일부터** 폐지」(`exclusion.ts:72-84`)도 같은 오해를 담고 있다.

### 1.2 V-1b 근거와 실측

- 시행령 §28의5①은 「신규 주택을 추가로 취득한 후 3년(조정→조정 2년)」이라고 정한다.
- 2년 체제의 적용례는 대통령령 제36736호 부칙 제2조①이다. 「이 영 시행 이후 납세의무가 성립하는 경우부터」 적용한다.
- 실측: 매매에서 등기일 2026-09-20, 잔금일 2026-10-10, 조정→조정 일시적 2주택인 경우다.
  - 엔진은 처분기한 2년 · 2028-10-10을 낸다.
  - 취득일이 2026.10.1. 전이므로 3년 단일 체제이고, 2029-09-20이어야 한다.
- 배제 여부(`isExcluded`)는 날짜와 무관하다(`multi-house.ts:379-420`). 그래서 세액은 같고, 안내 기한만 틀린다.
- 부담부증여 유상분 경로(`acquisition-tax-burdened.ts:69`)도 잔금일을 넘기지만, `isExcluded`만 쓰므로 영향이 없다. 손대지 않는다.

### 1.3 V-2 실측

화면에 보이는 칸(⑤): 거래금액은 `Step0.tsx:296-303`, 날짜는 `Step0.tsx:364-457`에 있다.

| 원인 묶음 | 보이는 날짜 칸 | 거래금액 칸 |
|---|---|---|
| 유상(매매·교환·공매경매·현물출자) | 잔금일(연부면 숨김)·등기접수일 | 보임(연부 매매면 숨김) |
| 상속 | 상속개시일(= `balancePaymentDate` 칸 재사용) | 숨김 |
| 증여·부담부증여·기부 | 증여계약일(`contractDate`) | 숨김 |
| 원시취득 | 사용승인일·사실상 사용개시일 | 숨김 |
| 간주취득 | Step1 간주 날짜 칸(④가 `balancePaymentDate`로 옮김) | 숨김 |

④는 원인과 관계없이 이 칸들을 모두 보낸다. 엔진의 대체 순서는 다음과 같다.
- 증여류: `contractDate ?? balancePaymentDate` (`acquisition-timing.ts:205`)
- 상속: `balancePaymentDate ?? contractDate` (`:178`)
- 간주취득: `balancePaymentDate` (`acquisition-tax.ts:150`) → `deemedAcquisitionDate ?? contractDate` (`acquisition-timing.ts:274`)
- 부담부증여 전체 가액: 시가 → 시가표준액 → `reportedPrice` (`acquisition-tax-base.ts:429-433`)

실측 결과(숨은 값이 있는 폼과 없는 폼 비교):

| 조합 | 결과 |
|---|---|
| 매매(잔금 2020-07-01) → 증여, 증여계약일 비움 | 취득일 2020-07-01 · 신고기한 2020-10-31. 숨은 값이 없으면 오늘 · 2027-02-28. 세액은 같음 |
| 매매 → 부담부증여, 계약일 비움 | 취득일만 바뀜, 세액은 같음 |
| 증여(계약일 2019-01-01) → 상속, 상속개시일 비움 | 취득일 2019-01-01 · 신고기한 2019-07-31 |
| 매매 → 과점주주, 도달일 비움 | 취득일 2020-07-01 |
| 증여 → 지목변경, 날짜 비움 | 취득일 2019-01-01 |
| **매매(잔금 2024-06-01) → 부담부증여, 계약일 비움. 비수도권 시가표준액 1.5억, 3주택** | **12,200,000.** 숨은 값이 없으면 4,900,000. 저가주택 한도 연혁(대통령령 제35477호 부칙 제2조, 2025.1.2.)이 숨은 잔금일 기준으로 골라져, 유상분이 8% 중과로 계산된다 |
| **매매 → 부담부증여, 시가·시가표준액 비움** | **숨은 거래금액 5억이 전체 가액이 되어 28,200,000.** 숨은 값이 없으면 0원(V-4) |
| 증여계약일을 입력한 경우(매매→증여, 매매→부담부증여) | 같음. 숨은 값이 쓰이지 않는다 |
| 매매(특수관계 시가 7억) → 상속 | 같음. 상속은 시가표준액이 강제이고, `isRelatedParty`는 ④·엔진 모두 유상에서만 쓴다 |

### 1.4 V-3 실측

조정대상지역, 2주택, 시가 5억, 채무 2억, 증여계약일 2026-11-01인 경우다.
- 분리 계산: 유상분 2억 × 8% = 16,000,000, 무상분 3억 × 12% = 36,000,000.
- 그런데 최상위 필드는 `appliedRate = 0.01`, `isSurcharged = false`다.
- 화면 「과세 정보」는 「적용세율 1%」에 중과 배지 없이 나온다(`AcquisitionTaxResultView.tsx:453`). 「중과세 적용」 카드(`:593`)는 나오지 않는다.

원인: 부분별 세율은 `calcBurdenedGiftTax`(`acquisition-tax-rate.ts:568-583`)가 `onerousRate`·`gratuitousRate`로 이미 계산한다. 그런데 `computeBurdenedGiftResult`의 반환 `breakdown`(`acquisition-tax-burdened.ts:128-135`)에는 세액만 담긴다. 최상위 필드는 부담부증여를 분리하기 전의 단일 판정에서 나온다.

최상위 필드를 읽는 곳:
- `AcquisitionTaxResultView.tsx:453`(적용세율)·`:593`(중과 사유)
- `SurchargeFlowDiagram.tsx:122-131`·`:174-191`
- `ReductionPossibilityPanel.tsx:50`·`:81`·`:109`
- `RateScenarioTable.tsx:94-97`(현재 행 강조)
- `LinearInterpolationGraph`(`rateType === "linear_interpolation"`일 때)
- PDF `ResultPdfDocument.tsx:89-92`

부담부증여에서 각 카드가 지금 무엇을 그리는지는 **확인 필요**다. Do 첫 단계에서 렌더 probe로 실측한다.

### 1.5 V-4 실측

시가·시가표준액(원시취득은 공사비)을 모두 비운 경우, ⑧은 모두 통과하고 세액은 0원이다.

| 원인 | 결과 |
|---|---|
| 증여 | 0원 · 경고 「시가표준액이 0원입니다」 |
| 부담부증여 | 0원 · 경고 없음 |
| 상속 | 0원 · 경고 「시가표준액이 0원입니다」 |
| 신축 | 0원 · 경고 없음 |

- 시가표준액 칸 힌트는 「없으면 신고가액으로 과세」(`Step1.tsx:103`·`:111`)다. 그러나 비유상 원인에는 신고가액 칸이 없다.
- 루트 규칙 「미입력은 검증 오류로 차단」에 어긋난다.
- V-2를 고치면 부담부증여의 숨은 거래금액 경로가 막혀, 이 0원 경로가 그대로 드러난다. 그래서 같이 다룬다.

## 2. 수정 설계

### PR-1 — V-1 · V-1b (엔진, 약 1시간)

1. `acquisition-surcharge/index.ts:313`·`:369`: 별장 판정 기준일을 `input.acquisitionDate ?? input.balanceDate`로 바꾼다.
   - 오케스트레이터는 늘 `timingResult.acquisitionDate`를 넘긴다(`acquisition-tax.ts:344`).
   - `?? balanceDate`는 하위 엔진을 직접 부르는 기존 anchor(`surcharge.anchor.test.ts:437`·`:453`은 `balanceDate`만 준다)를 위해 남긴다.
   - `isVillaLuxurySurchargeApplicable`의 매개변수 이름과 주석을 「취득일」로 고친다.
2. `index.ts:203` → `exclusion.ts:72-84`: 안내 판정도 같은 기준일로 바꾼다. 문구 「잔금일부터」를 「취득분부터」로 고친다.
3. 법령 상수: `ACQUISITION.VILLA_ABOLITION_ADDENDA = "지방세법 법률 제19230호 부칙 제2조"`를 새로 둔다.
   - 형식은 기존 `SURCHARGE_17473_TRANSITION`(`legal-codes/acquisition.ts:306`)과 같게 한다.
   - 부칙은 조회 대상이 아니다. 그래서 `lib/legal-verification/coverage.ts:62`의 부칙 예외 목록에 같은 방식으로 등록하고 `npm run verify:legal`로 확인한다.
   - 폐지 안내 3곳(`luxury.ts:112`·`index.ts:314`·`exclusion.ts`)의 「(지방세법 §13⑤ 개정)」을 `LUXURY_SURCHARGE` 상수와 새 상수로 바꾼다.
4. V-1b `index.ts:441`: `input.acquisitionDate ?? input.balanceDate`로 순서를 뒤집는다.
   - `surcharge.anchor.test.ts:300-343`은 `balanceDate`만 주므로 결과가 같다.
5. 날짜 미입력 처리는 사용자 결정 **Q-1**에 따른다.
6. V-1c: `computeDeemedBucketResult`에 `acquisitionDate`(§20 취득일)를 넘긴다. 폐지 후 별장 버킷은 `proviso: "none"`(2%)으로 계산하고 폐지 안내를 경고에 싣는다. ⑧ Q-1 차단도 버킷의 별장 행에 적용한다.
7. 리뷰 반영: 부담부증여 유상분의 일시적 2주택 판정에 넘기던 잔금일(`acquisition-tax-burdened.ts:69`)을 취득일로 바꾼다. `isExcluded`만 읽으므로 세액은 같고, 일관성을 맞추는 변경이다.

anchor(뮤테이션: 1·4를 되돌리면 실패해야 한다):
- 별장 매매, 잔금 2023-03-20·등기 2023-03-10 → 12% · 40,200,000
- 별장 매매, 등기일만 2024-01-01 → 4% · 13,800,000
- 별장 신축, 사용승인 2024-01-01 → 9,480,000
- 별장 증여, 계약일 2024-01-01 → 중과 없음(세액은 Pre-Do에서 확정해 고정)
- 일시적 2주택, 등기 2026-09-20·잔금 2026-10-10 → 3년 · 2029-09-20

### PR-2 — V-2 · V-4 (④·⑤·⑧, 약 반나절)

1. 원인 묶음 술어를 leaf 하나로 모은다(`lib/calc/acquisition-cause-group.ts` 신설).
   - 지금은 같은 목록이 `AcquisitionTaxForm.tsx:181-185`(⑤ 플래그), `shared.ts:592`(⑧), `acquisition-tax-api.ts:253`(④ `isOriginal`)에 따로 있다.
   - ④·⑤·⑧이 이 leaf를 함께 쓴다(손술어 사본 금지).
2. ④ `acquisition-tax-api.ts:490-506`: 날짜를 원인 묶음별로 보이는 칸만 보낸다(1.3 표).
   - 유상: `balancePaymentDate`·`registrationDate` (연부는 기존대로 마지막 회차가 덮어씀)
   - 상속: `balancePaymentDate`
   - 증여류: `contractDate`
   - 원시: `usageApprovalDate`·`actualUsageDate`
   - 간주: 기존 간주 블록만 보낸다. 간주 날짜 칸이 비면 `balancePaymentDate`를 보내지 않는다.
3. ④ `:264`: `reportedPrice`는 유상일 때만 입력값을 보내고, 그 밖은 0으로 보낸다. Zod 필수 필드이고, 연부는 기존 덮어쓰기를 유지한다.
4. 엔진의 대체 순서(1.3)는 바꾸지 않는다. 직접 API 호출자가 두 칸을 함께 보내는 것은 호출자의 선택이다. 막는 자리는 ④다(같은 원칙: `acquisition-tax-api.ts:405-427`의 법인 중과 stale 주석).
5. V-4: 사용자 결정 **Q-2**에 따른다.
6. 시가인정액(`marketValue`)의 숨은 값은 손대지 않는다. 실측에서 엔진이 쓰지 않았다(매매(특수관계)→상속 같음, `isRelatedParty` 유상 한정).

anchor:
- 1.3의 숨은 값 조합 각각에서 숨은 값이 있는 폼과 없는 폼의 응답이 같아야 한다(세액·취득일·신고기한).
- 「비수도권 1.5억 3주택」 조합은 4,900,000으로 고정한다.

구현 메모(2026-11-29):
- V-4로 막히게 된 기존 테스트 픽스처 3곳을 화면 경로에 맞게 고쳤다.
  - `acquisition-step4-special-rate-reachable.test.tsx`: 상속에 시가표준액을 넣었다.
  - `acquisition-villa-date-required.test.ts`: 시가표준액을 넣었다.
  - `acquisition.route.owned-houses-f1.anchor.test.ts` F1-27g·h: 부담부증여 날짜를 잔금일 칸이 아니라 증여계약일 칸으로 넣었다.
- F1-27h는 숨은 잔금일이 오늘로 대체돼도 결과가 같아 우연히 통과하던 경우다.

E2E: 매매 입력 → 부담부증여로 전환 → 계산. 요청 body에 `balancePaymentDate`·`registrationDate`가 없고 `reportedPrice`가 0인지 확인한다.

### PR-3 — V-3 (엔진 echo + 결과 화면 + PDF, 약 2~3시간)

1. 엔진(echo-field-pattern): `BurdenedGiftBreakdown`에 다음 optional 필드를 더한다.
   - `onerousRate`·`gratuitousRate`·`onerousSurcharged`·`gratuitousSurcharged`
   - 값은 `computeBurdenedGiftResult`가 이미 가진 `bg.onerousRate`·`bg.gratuitousRate`·`onerousSurchargeRate !== undefined`·`gratuitousSurchargeRate !== undefined`다. 세액 산식은 바꾸지 않는다.
2. 최상위 필드와 화면은 사용자 결정 **Q-3**에 따른다.
3. Do 첫 단계(Pre-Do): 1.4 시료로 결과 화면을 렌더해 카드별 표시를 기록하고 설계를 확정한다.
   - 대상 카드: 과세 정보·중과 흐름도·감면 가능성·주택 수 시나리오표·선형보간 그래프·PDF

Pre-Do 실측(2026-11-29, 1.4 시료 렌더): 현행 화면이 틀리게 표시하는 카드는 4곳이다.
- 과세 정보 「적용세율 1%」
- 중과 흐름도 「기본세율 적용 … 중과 조건이 충족되지 않아」
- 중과 배제 항목 「무상취득 — 다주택 중과 §13의2① 미적용」
- 주택 수 시나리오표 「1주택 ← 현재 1%」

그래서 중과 흐름도도 단일 세율 전제 카드로 보아 숨긴다. 중과 배제 문구는 「부분별로 따로 판정」으로 바꾼다.

anchor:
- 1.4 시료 → `onerousRate 0.08`·`gratuitousRate 0.12`·두 부분 모두 중과
- 화면 「과세 정보」에 「1%」가 나오지 않는다

## 3. 사용자 결정

| Q | 질문 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 | 별장인데 취득일을 정할 날짜가 하나도 없으면? | (가) ⑧로 막는다. 별장을 고르면 원인별 취득일 칸 하나는 필수다. (나) 오늘을 임시 취득일로 쓴다(기존 「임시 취득일」 경고 그대로). 폐지 후가 되어 중과가 없다. (다) 지금처럼 중과를 적용한다. | (가). 화면 라벨이 「2023.3.14 이전 취득분에만 적용」(`Step1.tsx:215`)이라 별장 선택 자체가 날짜에 달려 있다. (나)·(다)는 날짜 없이 결과가 정해진다. |
| Q-2 | 과세표준을 정할 값이 하나도 없으면(V-4)? | (가) 네 원인 모두 ⑧로 막는다. 증여·부담부증여·기부는 시가인정액 또는 시가표준액, 상속은 시가표준액, 원시취득은 공사비 또는 시가표준액 중 하나가 필수다. (나) 부담부증여만 막는다. (다) 범위 밖으로 둔다. | (가). 0원 결과는 루트 규칙 「미입력은 검증 오류로 차단」 위반이다. 부담부증여만 막으면 형제 경로 3개가 남는다. |
| Q-3 | 부담부증여의 요약 세율 표시(V-3)? | (가) 최상위 `isSurcharged`는 두 부분 중 하나라도 중과면 true로 하고 `surchargeReason`을 합성한다. 「과세 정보」와 PDF의 적용세율은 「유상분 x% · 무상분 y%」로 표시한다. 단일 세율을 전제로 한 카드(선형보간 그래프·주택 수 시나리오표)는 부담부증여에서 숨긴다. (나) echo 필드와 화면 표시만 바꾸고 최상위 필드는 그대로 둔다. | (가). (나)는 `isSurcharged`를 읽는 감면 가능성 패널·중과 흐름도·PDF가 계속 「중과 아님」으로 판단한다. |

## 4. 범위 밖

- 2020.8.12. 전 증여에도 12% 중과가 적용된다. 「그 전 취득분은 계산하지 않음」 경고는 매매에서만 나온다(`transitional-17473.ts:57`). 실측: 증여, 취득일 2020-07-01 → 12%.
- 엔진의 원인 간 날짜 대체 순서(직접 API 경로)는 유지한다.
- `calcBurdenedGiftTax`의 `Math.floor(onerousTaxBase * onerousRate)`(`acquisition-tax-rate.ts:591`)는 `applyRate()` 규칙 대상이다. 1원 차이가 실제로 나는지는 확인 필요다.
- `majorShareholderDate`(휴면법인 5년 기산, `acquisition-tax-api.ts:503`)의 원인 간 잔존은 조사하지 않았다.

## 5. 순서와 검증

1. PR-1 → verify: anchor 5건, 뮤테이션 실패 확인, `npx vitest run __tests__/tax-engine/acquisition-tax/`, `npm run verify:legal`
2. PR-2 → verify: 숨은 값 비교 anchor, ⑧ 차단 테스트, 취득세 E2E 전체, 원인 전환 E2E(요청 body 확인)
3. PR-3 → verify: echo anchor, 결과 화면 렌더 테스트, PDF 표시, Playwright 결과 화면 확인

각 PR은 CI 전건 SUCCESS와 `headRefOid` 일치를 확인한 뒤 머지한다.

## 6. 결정 기록 (2026-11-29 · 재제안 금지)

| Q | 결정 |
|---|---|
| Q-1 | (가) 별장을 고르고 원인별 취득일 칸이 모두 비면 ⑧로 막는다. |
| Q-2 | (가) 증여·부담부증여·기부·상속·원시취득에서 과세표준을 정할 값이 모두 비면 ⑧로 막는다. |
| Q-3 | (가) 최상위 `isSurcharged`·`surchargeReason`까지 정정한다. 「과세 정보」·PDF는 부분별 세율로 표시하고, 단일 세율 전제 카드는 부담부증여에서 숨긴다. |
