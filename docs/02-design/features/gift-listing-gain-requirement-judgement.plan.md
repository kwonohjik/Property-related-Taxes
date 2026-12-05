# §41의3·§41의5 상장·합병상장이익 — 요건 판정 도입 계획서

> 작성 2026-12-04 · 워크트리 `PRT-lg-judge` (브랜치 `docs/listing-gain-requirement-plan`, 기준 origin/master `28a025b5b`)
> 선행: [gift-listing-gain-41-3-settlement.plan.md](gift-listing-gain-41-3-settlement.plan.md)(정산·환급) · #3897·#3905(환급 판정) · #3911(집행기준 안내)
> 상태: **S1 머지 #3956 · S2 머지 #3958 · S3 구현(2026-12-05, 브랜치 `feat/listing-gain-judge-s3`)** — §12 사용자 결정 확정(2026-12-04·05). V-2·V-7·V-9·V-11·V-13 닫힘(V-13은 별도 과제로 분리).
>
> **S3 구현 메모** (구현이 정본):
> - 입력 `unfairMethodRecognized`(`"recognized" | "none"`, 폼 `lgUnfairMethod` initial `""`)는 `listingRequiredFacts`의 마지막 키로 **모든 경로**에서 묻는다 — ④·⑤·⑧·⑫가 S2와 같은 목록을 쓴다. 엔진 직접 호출에서 없으면 「해당 없음」.
> - ⑨는 관계 요건과 5년 기간만 푼다. **특수관계인이 아닌 자 간의 증여**에만(V-11 ①). 특수관계인의 5년 초과(`note: related_period_not_waived`)와 유상취득(1호 유상 · 판 사람이 최대주주등인 2·3호 → `purchase_not_covered`, Q-11)은 풀지 않고 불성립 + 「확인 필요」 문구. ② 경로·코넥스·합병 상대·연혁은 ⑨와 무관하게 그대로.
> - 「모름」 조합은 관계 예/아니오 두 갈래 결과를 합쳐 같으면 그 값, 다르면 모름(D-2): 관계 모름 + 5년 이내 + ⑨ → 어느 쪽이든 충족 / 관계 모름 + 5년 초과 + ⑨ → 기간 모름(과세 유지·환급 보류) / 2호 판 사람 모름 + 비특수관계 + ⑨ → 유상취득인지 모름.
> - 판정 echo: `period.waived`(⑨로 기간 규정 없음), `unfairMethod: { relief, note? }`(인정됨일 때만). 결과 판정표에 ⑨ 행·확인 필요 고지.
> - ④ 정산·환급은 ⑨로 ①②가 적용되면 그대로(V-11 ②) — 경로별 환급 규칙은 S2와 같다.
>
>
> **S2 구현 메모** (구현이 정본):
> - 경로별로 묻는 사실은 엔진 `listingRequiredFacts`(listing-gain-judge.ts) 한 곳에서 정하고 ④(`lib/calc/gift-deemed-listing-facts.ts`)·⑤(`ListingRelationFields`)·⑧·⑫가 같은 목록을 쓴다. ⑧↔⑫ 격자 JS-G.
> - 2·3호에서 판 사람 「모름」: 2·3호 사실이 모두 충족이면 어느 쪽이든 충족(established), 아니면 모름(판 사람이 최대주주등이면 1호로 충족되므로).
> - 3년 소급은 자금 증여일부터 앞으로 3년(민법 `periodEndFrom`)이 되는 날까지 취득했는지로 센다(J-34: 취득 2022-03-10 ↔ 자금 증여 2019-03-10 충족·03-09 불충족). 윤일 경계는 해석례 미확인 — 확인 필요.
> - 「모름」 고지는 엔진이 `listingGainJudgment.confirmation`(taxation_kept / refund_held)으로 정한다. 경로 환급 규칙(no_original_tax·needs_fund_gift_value)이 먼저 걸리면 고지하지 않는다(결론이 이미 「환급 없음·보류」).
> - 합병 상대 hint의 2017.2.7. 전 문언 분기는 취득일(`giftDate`) 기준.
>
> **S1 구현 중 계획과 달라진 점** (구현이 정본):
> - 결과 표의 「요건 판정」 breakdown 행은 넣지 않았다 — 판정은 결과 화면 `ListingGainJudgmentSection`(판정표·정산기준일·정산 신고기한)으로 보인다.
> - `filingDeadlineBasis` enum은 확장하지 않았다 — 값 `sec68_1_proviso`가 이미 「§68① 단서」를 가리키고 §41의3·§41의5 정산도 같은 단서다. 이관은 판정 echo가 있을 때만 기한과 표지를 **함께** 싣는다(echo 없으면 둘 다 없음 → 본문 기한). 그래서 마법사 ⑧의 「파생 실패」 문구(§45의3·§45의5 전용)에 listing 건이 닿지 않는다.
> - 구 상증령 §31의6은 현행 본문에 없어(KoreanLaw NOT_FOUND) `gift-deemed-decree-coverage.test.ts`의 `HISTORICAL_ONLY`에 넣었다.
> 검토 이력: 1차 초안 → 적대적 검토 3관점(법령·코드·설계) → 결함 19건 반영(§13).

---

## 0. 한 줄 요약

지금 계산기는 **5년·상장 시장(코넥스 제외)·최대주주등의 특수관계인·취득 경로**를 입력받지 않는다. 그래서 요건이 안 되는 사안에도 증여재산가액(또는 환급)을 낸다. 화면에는 「이 계산기는 판정하지 않습니다」 안내만 있다(`components/calc/deemed-gift/ListingGainGuide.tsx`, #3911). 이 계획은 그 **사실을 입력받아 엔진이 판정**하고, 요건 불충족이면 과세·환급을 모두 막는다. 3단계 PR로 나눈다.

| 단계 | 판정 | 핵심 입력 | 예상 |
|---|---|---|---|
| **S1** | 5년 이내 상장·합병, 상장 시장(코넥스 제외·이전상장 안내), 연혁 차단, 정산기준일 도출, 증여세 마법사로 정산 신고기한 이관 | 취득일(=공통 `giftDate`), 상장일·합병등기일, 시장, 정산 사유 | 엔진·UI·테스트 약 1일 |
| **S2** | 최대주주등의 특수관계인, 취득 경로(§41의3②1·2호, §41의5①1~3호), 자금 증여 3년 소급, 합병 상대 특수관계 상장법인, 경로별 환급 규칙 | 경로, 자금 증여일, 관계·상대방 3상태 | 약 1일 |
| **S3** | §41의3⑨ 거짓·부정 방법 특례 | 부정 방법 인정 사실 | 2~3시간 (V-11 닫힘 2026-12-05) |

---

## 1. 법령 근거 (KoreanLaw MCP 원문 — 2026-12-04 조회)

### 1.1 현행 본문
| 조문 | 요건 (원문 발췌) |
|---|---|
| 법 §41의3① | 「최대주주등」(1호 §22② 최대주주·최대출자자 / 2호 「100분의 25 이상을 소유한 자로서 대통령령으로 정하는 자」)의 **특수관계인**이 제2항에 따라 주식등을 증여받거나 취득한 경우 「그 주식등을 증여받거나 취득한 날부터 **5년 이내**에」 「자본시장과 금융투자업에 관한 법률」 제8조의2제4항제1호에 따른 증권시장으로서 대통령령으로 정하는 증권시장에 상장 |
| 법 §41의3② | 1호 「최대주주등으로부터 해당 법인의 주식등을 증여받거나 유상으로 취득한 경우」 / 2호 「증여받은 재산(주식등을 유상으로 취득한 날부터 소급하여 **3년 이내**에 최대주주등으로부터 증여받은 재산…)으로 최대주주등이 아닌 자로부터 해당 법인의 주식등을 취득한 경우」 |
| 법 §41의3③ | 정산기준일 = 「상장일부터 3개월이 되는 날(그 주식등을 보유한 자가 상장일부터 3개월 이내에 사망하거나 그 주식등을 증여 또는 양도한 경우에는 그 사망일, 증여일 또는 양도일)」 |
| 법 §41의3④ | 「제1항에 따른 이익을 얻은 자에 대해서는 그 이익을 당초의 증여세 과세가액(증여받은 재산으로 주식등을 취득한 경우에는 그 증여받은 재산에 대한 증여세 과세가액…)에 가산하여 … 정산한다. 다만, … 그 차액에 상당하는 증여세액(증여받은 때에 납부한 당초의 증여세액을 말한다)을 환급받을 수 있다.」 |
| 법 §41의3⑤ | 상장일 = 「증권시장에서 최초로 주식등의 매매거래를 시작한 날」 |
| 법 §41의3⑦ | 제2항 적용 시 증여·취득 후 유상증자 신주 인수·배정 포함 |
| 법 §41의3⑨ | 「거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되는 경우에는 특수관계인이 아닌 자 간의 증여에 대해서도 제1항 및 제2항을 적용한다. 이 경우 제1항 중 기간에 관한 규정은 없는 것으로 본다.」 |
| 령 §31의3② (신설 2017.2.7.) | 「"대통령령으로 정하는 증권시장"이란 **유가증권시장 및 코스닥시장**을 말한다.」 |
| 령 §31의3④ | 25% 이상 소유자 = 「특수관계인의 소유주식등을 합하여 100분의 25이상을 소유한 경우의 해당주주등」 |
| 법 §41의5① | 최대주주등의 특수관계인이 1호(최대주주등으로부터 증여·유상취득) / 2호(증여받은 재산으로 최대주주등이 아닌 자로부터 취득) / 3호(「증여받은 재산으로 최대주주등이 주식등을 보유하고 있는 다른 법인의 주식등을 최대주주등이 아닌 자로부터 취득함으로써 **최대주주등과 그의 특수관계인이 보유한 주식등을 합하여** 그 다른 법인의 최대주주등에 해당하게 되는 경우」) + 5년 이내에 「대통령령으로 정하는 특수관계에 있는 주권상장법인과 합병」 |
| 법 §41의5② | 「제41조의3제3항부터 제9항까지의 규정을 준용한다. 이 경우 "상장일"은 "합병등기일"로 본다.」 |
| 령 §31의5③ | 「합병등기일이 속하는 사업연도의 직전 사업연도 개시일…부터 합병등기일까지의 기간 중」 1호(취득자와 그 특수관계인이 「유가증권시장에 주권이 상장된 법인 또는 코스닥시장상장법인」의 최대주주등인 경우의 해당 법인 — 2017.2.7. 전 문언은 「주권상장법인 또는 코스닥시장상장법인」) 또는 2호(령 §28①2·3호 법인 — 기업집단 소속 기업, 경영에 영향력을 행사하는 관계의 법인) |
| 법 §68① 단서 | 「제41조의3과 제41조의5에 따른 … 증여세 과세표준 정산 신고기한은 **정산기준일이 속하는 달의 말일부터 3개월이 되는 날**로 하며」 |
| 국기법 §4 · 민법 §157·§160 | 기간 계산은 민법에 따른다 — 초일 불산입, 「최후의 … 월 또는 연에서 그 기산일에 해당한 날의 전일로 기간이 만료」, 해당일이 없으면 그 월의 말일 |

### 1.2 연혁 경계 (부칙 원문)
| 경계 | 근거 | 처리 |
|---|---|---|
| **취득일 2016.1.1.** | 법 제13557호(2015.12.15.) 시행, 부칙 제2조 「이 법 시행 이후 … 증여받는 경우부터」. §41의3②·§41의5 현 구조 신설 — 그 전 본(2015.3.19. 시행)은 경로가 ① 한 문장이고 「대통령령으로 정하는 기준 이상의 이익」 구조. §41의5는 이후 본문 개정 없음 | 연혁 차단 (Q-5) |
| **취득일 2016.2.5.** | 령 제26960호 시행, 부칙 제2조·제8조(「종전의 규정에 따른다」). 이때 령 §31의3이 **신설**(종전 §31의6에서 이관)되고 기준금액은 당시 **②**(2017.2.7.부터 ③). 종전 §31의6③은 「100분의 30이상이거나 … 3억원이상」 OR 판정(B4, 미구현) | 2016.1.1.~2.4. 취득분은 현행 엔진 기준금액이 틀린다 → 차단 경계 후보 (Q-5) |
| 상장일 2017.1.1. | 법 제14388호 시행. §41의3① 「거래소에 상장(증권시장에 상장된 것)」→「…증권시장으로서 대통령령으로 정하는 증권시장」. 부칙 제16조 「이 법 시행 전에 주식등을 상장한 경우 … 종전의 규정에 따른다」 | **판정에 영향 없음** — 코넥스는 종전 규정에서도 제외(§1.3) |
| 2017.2.7. | 령 제27835호 시행 — 령 §31의3② 신설, 령 §31의5③1호 문언 변경 | 합병 상대 질문의 hint 문언만 분기 |

연혁 경계의 기준일은 **취득일(증여일)**이다 — 조심2019중0344: 「정산기준일은 상장차익을 계산하는 시점의 기준일을 정한 것에 불과할 뿐 … 상장이익에 대한 증여세 과세규정의 적용기준일을 정산기준일로 보기는 어렵다」. 유상취득분도 「취득 당시의」 법을 적용(조심2017중4048, 기각).

### 1.3 해석·재결 (코넥스·신주)
- **코넥스는 모든 연혁 구간에서 제외.** 조심2019중0344(2019.11.15., 기각) 재결요지: 「구 상증세법 제41조의3 제1항에서는 증권시장의 정의를 자본시장법에서 인용하고 있고 자본시장법 제9조 제13항에서는 유가증권시장과 코스닥시장만을 증권시장으로 열거하고 있는 점, 2013.5.28. 상증세법 개정은 … 코넥스시장을 증권시장에 포함하려는 의도로 보이지 않는 점」(따른결정 조심2021서5762). 조심2018서4759: 2016년 개정은 「코넥스시장을 제외한 것을 명확히 한 것」, 기획재정부 재산세제과-44(2017.1.17.) 「…유가증권시장 또는 코스닥시장에 상장하는 경우에 적용」.
  - 1차 초안 설계 검토는 법문(자본시장법 시행령 §11② 코넥스=증권시장)만 보고 「종전 규정에서는 포함」이라 했으나, 위 재결·해석과 반대여서 채택하지 않았다.
- **코넥스 → 코스닥·유가증권 이전상장**: 이전상장일이 §41의3⑤ 「증권시장에서 최초로 매매거래를 시작한 날」이고 과세 사유가 된다(조심2018서4759·2017중4048, 기각 — 코스닥 이전상장 과세 처분 유지).
- **환급과 요건 (V-2)**: 서울행법 2024구합50650(2024.10.24., 항소) — 증여 후 5년이 지나 상장되면 §41의3①을 적용할 수 없고, 같은 조 신주 규정(당시 ⑥)도 「같은 조 제1항이 적용됨을 전제로」 한다. 서울고법 2015누60848(2016.4.27.) — 「취득 당시보다 정산기준일의 시가가 낮아진 경우 증여세가 환급이 되지 않는 것은 금전을 지급하여 주식을 취득한 경우에도 마찬가지」(해당 부분 거부처분 적법) → S2 유상취득 환급 없음의 근거.
- **정산 방식 (V-13)**: 기획재정부 조세정책과-1826(2024.9.25., 사전-2023-법규재산-0682·0683 회신 인용) — 「상장차익을 당초 증여세 과세가액에 가산하여 정산」이 타당. 조심2025중2185(2026.1.14.) 재결요지 ② 「당초의 증여세 과세가액에 가산하여 증여세 과세표준과 세액을 정산하도록 규정하고 있고, 기획재정부도 이와 같이 해석」.
- **신주(§41의3⑦)**: 기획재정부 재산세제과-1005(2022.8.19.) — 「그 신주를 취득한 날부터 5년 이내에 그 신주가 상장되어…」. 신주는 신주 취득일부터 5년을 센다 → v1은 안내만(범위 밖, §10).

---

## 2. 현행 코드 (origin/master `28a025b5b` 실측)

| 레이어 | 위치 | 현재 |
|---|---|---|
| 엔진 | `lib/tax-engine/gift-deemed/listing-gain.ts:29` `calcListingGainGift` | 산식·기준금액·환급(A<B)·환급세액 추정. 날짜·시장·관계·경로 입력 없음. 환급 분기 `:64`는 경로 조건 없음 |
| 입력 타입 | `lib/tax-engine/gift-deemed/gift-deemed-input-phase3.ts:180-204` `ListingGainInput` | — |
| 폼 | `components/calc/deemed-gift/deemed-form-phase3.ts:63-78`, initial `:224-237` | `lgSettlementDate`(키움 조회 보조 — 엔진·Zod 미전달) 이미 있음 |
| 공통 증여일 | `deemed-form-state.ts:22` `giftDate`, 필수 `lib/calc/gift-deemed-validate.ts:48` | listing_gain에서는 검증만 되고 엔진에 안 감 |
| ④ | `lib/calc/gift-deemed-api-phase3.ts:148-172` | 날짜 없음 |
| ⑧ | `lib/calc/gift-deemed-validate-phase3.ts:109-118` | — |
| ⑫ | `lib/validators/gift-deemed-input-phase3.ts:107-127` (`.strict()` 아님 → 누락 키 조용히 strip) + `gift-deemed-input-required-refines.ts` listing_gain 분기 | — |
| ⑭ | `app/api/calc/gift-deemed/route.ts:56-67` — `parsed.data`를 그대로 엔진에 전달 | 날짜 변환 계층 없음 |
| 증여세 마법사 이관 | `lib/calc/gift-deemed-prefill.ts:428-447` 일반 분기 — `giftDate: form.giftDate`, §68① 단서 표지 `sec68ProvisoFields`(`:85-91`)는 related_corp·specific_corp만(`:434`). `lib/calc/gift-api.ts:177`은 `statutoryDeadline`이 없으면 `getGiftFilingDueDates(giftDate)` | **listing_gain 정산 신고기한이 §68① 단서(정산기준일 기준)가 아니라 본문(증여일 기준)으로 계산됨** — 기한후신고 감면 구간 판정까지 틀어진다 |
| 화면 | `other-forms.tsx:302-420` `ListingGainFields` (569줄), `ListingGainGuide.tsx`(95줄), `DeemedDetailModal.tsx:39` `GIFT_DATE_LABEL`(listing_gain 없음) | — |
| 결과 | `components/calc/results/DeemedGiftResultView.tsx` **707줄** — 미적용 사유 `:627-632`, 「증여세 계산하기」 `:695`(applied 의존) | — |

**재사용할 기존 헬퍼**
- 민법 기간: `lib/tax-engine/civil-period.ts` — `periodEndFromMonths`(:93), `isWithinPeriod`(:108), `isWithinPeriodMonths`(:113). `utc-date`의 `addMonths`/`addYears`는 사건일이 말일일 때 민법과 다르다(probe: 상장 2025-02-28 → `addMonths` 05-28 / 민법 05-31 · 취득 2019-02-28 → `addYears` 2024-02-28 / 민법 2024-02-29). **판정·정산기준일은 civil-period만 쓴다.**
- 달력 유효성: `lib/validators/gift-resale-101-2-input.ts:17` `isRealIsoDate` — 새로 만들지 않고 재사용(필요하면 공용 위치로 이동).
- 연혁 차단 선례: `convertible-stock.ts` `eraBlocked: true` + 「계산하지 않음, 직접 검토 필요」.
- 3상태 선례: `specific-corp.ts:142-143` `"yes"|"no"|"unknown"`.
- §42의3(`value-increase.ts:58-66`)은 5년을 echo만 하고 applied를 바꾸지 않는다 — 이번 계획은 따르지 않는다(D-1).

---

## 3. 설계 결정

### D-1. 판정은 **게이트**다
요건이 안 되면 §41의3①의 이익이 없고, ④ 정산·환급도 「제1항에 따른 이익을 얻은 자」가 대상이다. 판정표에 「불충족」을 적고 세액을 그대로 내면 화면이 모순된다 → 불성립이면 `applied=false`, `direction="none"`, `value=0`, `refundBase=0`. §42의3이 echo-only인 사유는 찾지 못했다(V-1, 이번 범위 밖).

### D-2. 미입력·「모름」 — 3층 구조
1. **⑧·⑫**: 핵심 사실의 공란(`""`)은 차단한다.
2. **명시적 「모름」**(3상태 `unknown`)은 허용하고 방향별로 처리한다(`feedback_unknown_fact_applies_unfavorably` — **사실** 미확정에만 쓴다. 법령 해석 미정에는 쓰지 않는다).
   - 과세 방향: 모름이면 **과세 유지** + 「확인 필요 — 불충족이면 과세되지 않음」.
   - 환급 방향: 모름이면 **환급 보류**(`direction="none"`) + 「확인 필요 — 충족이면 환급 대상」.
   - **고지는 그 사실이 결론(direction)을 바꿀 수 있을 때만.** 이미 다른 요건이 불충족이거나 기준 미달·A≥B로 결론이 정해졌으면 고지하지 않는다.
3. **엔진 leaf**: 판정 입력이 하나도 없으면 판정을 건너뛰고 종전대로 계산한다(직접 호출 anchor 보존).

### D-3. 강행규정 토글 금지
「요건 충족」 토글은 만들지 않는다. 날짜·시장·경로·관계 같은 **사실**만 받는다. §41의5①3호도 경로 선택 하나로 충족시키지 않고 두 사실(최대주주등이 그 다른 법인 주식을 보유했는가, 합산하여 그 다른 법인의 최대주주등이 되는가)을 따로 받는다(S2).

### D-4. 정산기준일은 **엔진이 도출**한다 (dual truth 차단)
- 기본: `periodEndFromMonths(상장일, 3)`(민법 기간 — 「상장일부터 3개월이 되는 날」).
- 사망·증여·양도 사유를 고르면 그 날짜(`isWithinPeriodMonths(상장일, 3, 사유일)`이고 상장일 이후만 허용, 그 밖은 ⑧·⑫ 차단).
- 도출 함수 하나를 화면 표시·키움 조회 기준일·④·⑧·증여세 마법사 이관이 모두 import한다. `useEffect → store` 미러링 금지.
- 기존 `lgSettlementDate`는 **사유 날짜 칸**으로 재사용한다.
- 기업가치 곱수 월수(`lgMonthsAcqToSettlement`)는 자동 채우지 않는다. v1은 「입력한 날짜로는 약 N개월」 힌트만(Q-8).

### D-5. 취득일 = 공통 `giftDate` 재사용
listing_gain일 때 `GIFT_DATE_LABEL`을 「증여·취득일 — 주식등을 증여받거나 취득한 날(§41의3①)」로 바꾸고 ④에서 `acquisitionDate`로 매핑한다. 새 취득일 칸은 만들지 않는다.

### D-6. 합병(§41의5)은 시장 칸이 없다
령 §31의5③은 시장(1호)과 관계(2호: 령 §28①2·3호 — 기업집단·경영 영향력)로 정의되어 시장만으로는 판정할 수 없다 → 「합병 상대가 령 §31의5③ 특수관계 주권상장법인인가」 3상태 하나로 받는다(S2). 취득일 2017.2.7. 전이면 hint에 종전 문언(「주권상장법인 또는 코스닥시장상장법인」)을 표시한다.

### D-7. 연혁 차단은 「불충족」과 다른 표지다
`era_blocked`는 요건 판정이 아니라 **적용 법령 미구현**이다(`convertible-stock.ts` 선례). `eraBlocked: true` + 「구법 구간 — 계산하지 않음, 직접 검토 필요」로 과세·환급 공통 표시하고 `not_established` 문구와 섞지 않는다.

### D-8. S1 단독 배포 시 관계·경로는 「미판정」
S1은 관계·경로 입력이 없다. 이를 D-2의 unknown으로 보면 S1 배포 순간 모든 환급이 보류된다(지금보다 나빠짐). 반대로 「성립」이라 표시하면 거짓이다 → S1 verdict는 **「기간·시장 요건 충족 — 특수관계·취득 경로는 판정 전(S2)」**로 표시하고, 관계·경로는 결론에 반영하지 않는다(현행 동작 유지). Q-7.

---

## 4. 입력 필드

### 4.1 엔진 `ListingGainInput` 추가 (모두 optional — leaf 하위호환)
| 필드 | 타입 | 의미 | 단계 |
|---|---|---|---|
| `acquisitionDate` | `string` (YYYY-MM-DD) | 주식등을 증여받거나 취득한 날 (5년 기산) | S1 |
| `eventDate` | `string` | 상장일(§41의3⑤ — 코넥스 이전상장이면 이전상장일) 또는 합병등기일 | S1 |
| `listedMarket` | `"kospi" \| "kosdaq" \| "konex"` | listing 전용 | S1 |
| `settlementEvent` | `{ kind: "death" \| "gift" \| "transfer"; date: string }` | 상장일부터 3개월 이내 보유자 사유 | S1 |
| `acquisitionRoute` | `"gift_from_major" \| "purchase_from_major" \| "fund_gift" \| "fund_gift_other_corp"` | §41의3②1호(증여/유상) · 2호 / §41의5①3호(merger만) | S2 |
| `fundGiftDate` | `string` | 자금 증여일 (fund_* 경로) | S2 |
| `relatedToMajor` | `"yes" \| "no" \| "unknown"` | 취득자가 최대주주등의 특수관계인인가 | S2 |
| `sourceIsMajor` | `"yes" \| "no" \| "unknown"` | 1호: 증여자·양도자가 최대주주등인가 / 2호: 자금 증여자가 최대주주등인가 | S2 |
| `sellerIsMajor` | `"yes" \| "no" \| "unknown"` | 2호·3호: 주식 양도자가 최대주주등인가 — **yes면 불성립이 아니라 1호(유상취득)로 재분류** | S2 |
| `otherCorpHeldByMajor`, `becomesMajorOfOtherCorp` | 3상태 | §41의5①3호의 두 사실 | S2 |
| `mergerCounterpartRelated` | 3상태 | merger, 령 §31의5③ 특수관계 주권상장법인인가 | S2 |
| `unfairMethodRecognized` | `"recognized" \| "none"` (Q-4) | §41의3⑨ 인정 사실 | S3 |

- 기존 `isMajorShareholder`(§63③ 할증)와 `sourceIsMajor`(§41의3① 요건)는 다른 개념이다. 자동 연동 없이 라벨에 조문을 병기한다.

### 4.2 폼 필드 (`deemed-form-phase3.ts`, initial은 전부 `""`, ⑧에서 공란 차단)
S1 `lgEventDate`, `lgListedMarket`, `lgSettlementKind: "" | "three_months" | "death" | "gift" | "transfer"` · S2 `lgAcqRoute`, `lgFundGiftDate`, `lgRelatedToMajor`, `lgSourceIsMajor`, `lgSellerIsMajor`, `lgOtherCorpHeld`, `lgBecomesMajor`, `lgMergerCounterpart` · S3 `lgUnfairMethod`(initial `""`, 필수 여부는 Q-4). 재사용: `giftDate`(취득일), `lgSettlementDate`(사유 날짜).

---

## 5. 판정 함수와 결과 적용

신규 `lib/tax-engine/gift-deemed/listing-gain-judge.ts` (순수 함수).

```ts
export type JudgeFact = "met" | "unmet" | "unknown" | "not_judged";   // not_judged = S1의 관계·경로(D-8)
export interface ListingGainJudgment {
  eventType: "listing" | "merger";
  verdict: "established" | "partially_established" | "not_established" | "undetermined";
  eraBlocked?: true;                                         // D-7 — verdict와 별도 표지
  period: { fact: JudgeFact; deadline: string };             // civil-period 만료일
  market?: { fact: JudgeFact; note?: string };               // listing만
  relation: { fact: JudgeFact };
  route: { fact: JudgeFact; resolvedRoute?: string; fundWithin3y?: JudgeFact };
  mergerCounterpart?: { fact: JudgeFact };
  refundRule?: "allowed" | "no_original_tax" | "needs_fund_gift_value";   // S2
  settlement: { date: string; basis: "event_plus_3m" | "holder_event"; kind?: "death" | "gift" | "transfer" };
  unmet: string[];
  unknown: string[];   // D-2 — direction을 바꿀 수 있는 항목만
}
export function deriveSettlementDate(eventDate: string, ev?: ListingGainInput["settlementEvent"]): string;
export function judgeListingGainRequirements(input: ListingGainInput): ListingGainJudgment | undefined;
```

**판정 순서**: ① 날짜(`isRealIsoDate`·선후·사유일 범위) — 위반은 `TaxCalculationError`(⑧·⑫가 먼저 막음, 방어용) ② 연혁 → `eraBlocked` ③ 시장 ④ 5년 `isWithinPeriod(acquisitionDate, 5, eventDate)`(요건 기간이라 민법 §161 연장 없음) ⑤ 경로 재분류(2호인데 양도자=최대주주등 → 1호 유상취득) → 관계·경로·3년 소급(`fundGiftDate`가 취득일 전 3년 이내) ⑥ 정산기준일 도출.
**verdict**: unmet 하나라도 → `not_established` / 그 외 unknown → `undetermined` / S1에서 관계·경로가 `not_judged` → `partially_established` / 나머지 → `established`.

**시장 판정 (listing)**: kospi·kosdaq = met. konex = **unmet (모든 연혁 구간)**, 사유 「코넥스시장 제외 — 령 §31의3②, 2017.2.7. 전 상장분은 조심2019중0344」. 시장 입력 hint와 konex 사유에 「코넥스 상장 후 유가증권·코스닥시장으로 이전상장했다면 이전상장한 시장과 그 시장의 첫 매매거래일을 입력」을 붙인다.

**결과 적용**
| 판정 | 과세 방향 | 환급 방향 | 기준 미달(none) |
|---|---|---|---|
| established · partially_established | 변경 없음 | `refundRule`에 따름 (S1은 변경 없음) | 변경 없음 |
| not_established | `applied=false`, `value=0`, `direction="none"`, `exclusionReason`=불충족 사유 | `direction="none"`, `refundBase=0`, `refundTaxEstimate` 미생성 | 사유는 요건 불충족부터 |
| eraBlocked | 과세·환급 모두 계산하지 않음, `eraBlocked: true`, 「구법 구간 — 직접 검토 필요」 | 같음 | 같음 |
| undetermined | 과세 유지 + 확인 필요 | 환급 보류 + 확인 필요 | 변경 없음, 고지 없음 |

**경로별 환급 규칙 (S2)** — §41의3④ 단서는 「증여받은 때에 납부한 당초의 증여세액」을 돌려준다.
- `gift_from_major`: 현행대로(`allowed`).
- `purchase_from_major`: 당초 증여세가 없다 → 환급 없음(`no_original_tax`, `direction="none"`).
- `fund_gift`·`fund_gift_other_corp`: 비교 기준이 「그 증여받은 재산에 대한 증여세 과세가액」(자금)이라 현 입력(1주당 취득가액)으로 차액을 산정할 수 없다 → 환급 보류 + 확인 필요(`needs_fund_gift_value`). 자금 증여 과세가액 입력 추가는 후속(Q-10).

- 산식 `breakdown`은 판정과 무관하게 계산해 두고 끝에 「요건 판정」 행을 붙인다.
- echo: `DeemedGiftResult.listingGainJudgment?` — 타입은 judge 파일에 두고 `types.ts:419`의 `import(...)` 방식으로 참조(`types.ts` 610줄).
- 하류: `router.ts` 게이트와 「증여세 계산하기」 버튼은 `applied`에 묶여 있어 불성립이면 자연히 빠진다.

**증여세 마법사 이관 (S1)**: `gift-deemed-prefill.ts`에 listing_gain 분기를 추가해 `statutoryDeadline` = 정산기준일이 속하는 달의 말일부터 3개월이 되는 날(§68① 단서), `filingDeadlineBasis` = 단서 표지를 싣는다. 현재 `filingDeadlineBasis` enum과 마법사 ⑧ 문구(`components/calc/gift-tax-form-validate.ts:544-553`)는 §45의3·§45의5 전용이라 함께 확장한다. 1호 증여분의 마법사 `giftDate`는 당초 증여일(조심2019중0344 — 납세의무 성립은 주식 증여일) 그대로다. 유상취득·2호의 `giftDate` 의미는 V-7.

---

## 6. 케이스 매트릭스

시료 (모두 listing — merger 환급은 S2 J-35): **T** = LG-1(정산 50,000·과세가 10,000·기업가치 5,000·20,000주 → 과세 700,000,000, `phase3-other-anchor.test.ts:102`) · **R** = LG-R1(정산 5,000·과세가 10,000·100,000주 → refundBase 500,000,000, `:213`) · **F** = LG-FAIL(기준 미달).
S1 공통 사실 = kospi, 사유 없음, 관계·경로 not_judged. S2 공통 사실 = S1 + 관계 yes, 경로 gift_from_major, 상대방 yes.

| # | 취득일 | 상장·합병일 | 시장 | 기타 | 시료 | 기대 |
|---|---|---|---|---|---|---|
| J-01 | — | — | — | 판정 입력 없음 (leaf) | T | 700,000,000, judgment 없음 |
| J-02 | 2020-03-15 | 2023-06-01 | kospi | | T | 700,000,000, partially_established, 정산기준일 2023-09-01 |
| J-03 | 2020-03-15 | 2023-06-01 | kospi | | R | refund 500,000,000 (S1은 환급 변경 없음, D-8) |
| J-04 | 2020-03-15 | 2023-06-01 | kospi | | F | none(기준 미달) |
| J-05 | 2020-03-15 | 2025-03-15 | kospi | 5년 만료일 당일 | T | met → 700M |
| J-06 | 2020-03-15 | 2025-03-16 | kospi | 5년 초과 | T | not_established → 0, 「5년 이내 아님」 |
| J-07 | 2020-03-15 | 2025-03-16 | kospi | 5년 초과 | R | none, refundBase 0 |
| J-08 | 2020-02-29 | 2025-02-28 / 2025-03-01 | kospi | 윤일 취득 | T | met / unmet |
| J-09 | 2019-02-28 | 2024-02-29 | kospi | 말일 취득 — 민법 만료 2024-02-29 (`addYears`면 02-28로 unmet) | T | met → 700M |
| J-10 | 2020-03-15 | 2023-06-01 | konex | | T | unmet → 0, 이전상장 안내 |
| J-11 | 2020-03-15 | 2023-06-01 | konex | | R | none |
| J-12 | 2016-03-01 | 2016-12-30 | konex | 상장일 2017.1.1. 전 | T / R | unmet → 0 / none (§1.3) |
| J-13 | 2017-01-05 | 2017-02-06 | konex | 령 정의 공백 구간 | T | unmet → 0 |
| J-14 | 2020-03-15 | 코넥스 2021-05-03 → 코스닥 2023-06-01 | kosdaq (이전상장일 입력) | 이전상장 | T | met → 700M |
| J-15 | 2016-02-04 | 2018-01-02 | kospi | 연혁 경계 전날 | T / R | eraBlocked (Q-5) |
| J-16 | 2016-02-05 | 2018-01-02 | kospi | 경계 당일 | T | 통과 → 700M |
| J-17 | 2023-01-10 | 2025-03-10 | kospi | 사유 gift 2025-05-20 | T | 정산기준일 2025-05-20 (holder_event) |
| J-18 | 2023-01-10 | 2025-03-10 | kospi | 사유 transfer 2025-06-11 | — | ⑧·⑫ 차단 (만료 2025-06-10 초과) |
| J-19 | 2023-01-10 | 2025-11-30 | kospi | 말일 상장 | T | 정산기준일 2026-02-28 |
| J-20 | 2021-01-10 | 2025-02-28 | kospi | 말일 상장 — 민법 2025-05-31 (`addMonths`면 05-28) | T | 정산기준일 2025-05-31 |
| J-21 | 2025-02-30 | 2026-01-02 | kospi | 달력상 없는 날짜 | — | ⑧·⑫ 차단 |
| J-22 | 2024-06-01 | 2023-06-01 | kospi | 상장일이 취득일보다 앞 | — | ⑧·⑫ 차단 |
| J-23 | 2020-03-15 | 2025-03-16 | kospi | 5년 초과 + 기준 미달 | F | none, 사유는 5년 불충족부터 |
| J-24 | 2020-03-15 | 2023-06-01 | kospi | A ≥ B | LG-RF-2 | 기존 「환급 요건 불충족」 문구 유지 |
| J-25 | 2020-03-15 | 2023-06-01 | — | merger | T | 5년·연혁만 판정, partially_established → 700M (§41의5) |
| **S2** | | | | | | |
| J-30 | 2022-01-10 | 2024-06-03 | kospi | 관계 no | T | unmet → 0 |
| J-31 | 2022-01-10 | 2024-06-03 | kospi | 관계 unknown | T / R | 700M + 확인 필요 / 환급 보류 + 확인 필요 |
| J-32 | 2022-01-10 | 2024-06-03 | kospi | 관계 unknown | F | none, **고지 없음** (결론 불변) |
| J-33 | 2020-03-15 | 2025-03-16 | kospi | 5년 초과 + 관계 unknown | T | 0, 「5년 불충족」만 표시 |
| J-34 | 2022-03-10 | 2024-06-03 | kospi | fund_gift, 자금 증여 2019-03-10 / 2019-03-09 | T | met → 700M / unmet → 0 |
| J-35 | 2022-03-10 | 2024-06-03 | kospi | fund_gift, 자금 증여일 > 취득일 | — | ⑧·⑫ 차단 |
| J-36 | 2022-03-10 | 2024-06-03 | kospi | fund_gift + 양도자 최대주주등 yes | T | 1호 유상취득으로 재분류 → 700M |
| J-37 | 2022-03-10 | 2024-06-03 | kospi | purchase_from_major, A<B | R | none, 「유상취득 — 당초 증여세 없음」 |
| J-38 | 2022-03-10 | 2024-06-03 | kospi | fund_gift, A<B | R | 환급 보류 + 「자금 증여 과세가액 기준 — 확인 필요」 |
| J-39 | 2020-03-15 | 2023-06-01 | — | merger, 상대방 yes / no / unknown | T·R | 700M / 0 / 700M + 확인 필요, R은 환급 / none / 보류 |
| J-40 | 2020-03-15 | 2023-06-01 | — | merger, fund_gift_other_corp, 3호 두 사실 yes / 하나 no / 하나 unknown | T | 700M / 0 / 700M + 확인 필요 |
| **S3** | | | | | | |
| J-50 | 2017-01-10 | 2025-06-02 | kospi | 관계 no + ⑨ 인정 (8년 경과) | T / R | 관계·기간 완화(`period.waived`) → 700M / 환급 500M (V-11 ②) |
| J-50e | 2017-01-10 | 2025-06-02 | kospi | 관계 no + ⑨ + 증여자 최대주주등 no | T | ② 경로는 그대로 요구 → 0 |
| J-51 | 2017-01-10 | 2025-06-02 | kospi | 관계 yes + ⑨ 인정 (8년) | T | 기간 면제 없음(V-11 ①) → 0 + 확인 필요 |
| J-52 | 2022-01-10 | 2024-06-03 | kospi | 관계 no + ⑨ + 1호 유상취득 / 2호 판 사람 yes | T | 문언 「증여」 밖(Q-11) → 0 + 확인 필요 |
| J-53 | 2022-01-10 | 2024-06-03 | kospi | 관계 unknown + ⑨ | T | 어느 쪽이든 충족 → 700M, 고지 없음 |
| J-54 | 2017-01-10 | 2025-06-02 | kospi | 관계 unknown + ⑨ (8년) | T / R | 기간 모름 → 700M + 확인 필요 / 환급 보류 |
| J-55 | 2017-03-10 | 2025-06-02 | kospi | 관계 no + ⑨ + 2호 판 사람 unknown | T | 유상취득인지 모름 → 700M + 확인 필요 |
| J-56 | 2017-03-10 | 2025-06-02 | kospi | 관계 no + ⑨ + 2호 판 사람 no | T / R | 700M / 환급 보류(S2 규칙) |
| J-57 | 2017-01-10 | 2025-06-02 | — | merger, 관계 no + ⑨, 상대 yes / no | T | 700M / 0 (§41의5② 준용) |
| J-58·59 | — | — | konex / 취득 2016-02-04 | ⑨ 인정 | T | 코넥스 불충족 · eraBlocked 그대로 |

---

## 7. 테스트 계획

**Pre-Do anchor (구현 전 먼저 작성해 실패 확인)**: J-02(정산기준일), J-06(5년 게이트), J-10(코넥스 게이트), J-20(민법 말일).

| 파일 | 내용 |
|---|---|
| `__tests__/tax-engine/gift-deemed/listing-gain-judge.anchor.test.ts` (신규) | 매트릭스 1:1 |
| `__tests__/calc/gift-deemed-listing-gain-judge-pipeline.test.ts` (신규) | ④ `giftDate`→`acquisitionDate` · ⑫ 새 키 strip 없음 · **⑧↔⑫ 격자**: 날짜 경계(취득·상장·사유·자금 증여일 ±1일, 2016.2.5. 경계, 말일, 달력상 없는 날) × 사유 종류 × 경로에서 「⑧ 차단 ⇔ ⑫ 차단」, 차단 건수 > 0 비공허 단언, 차단 순서 별도 |
| prefill 테스트 (신규) | listing_gain → `statutoryDeadline` = 정산기준일 말일 + 3개월, `filingDeadlineBasis` 단서 |
| `ListingGainJudgmentSection` `.test.tsx` (신규) | 판정표 행·확인 필요 고지(결론 불변 시 없음)·eraBlocked 문구·구 이력(echo 없음) 무표시 |
| `e2e/gift-deemed-listing-gain-judge.spec.ts` (신규) | 정상 / 5년 초과 / 코넥스(이전상장 안내) / 사유 정산기준일 / 모름 / 공란 차단 / 합병 |

**회귀 — 수정이 필요한 기존 테스트 (정적 확인, 실행 확정은 Do에서)**
| 파일 | 이유 |
|---|---|
| `phase3-other-anchor.test.ts` §41의3 describe 24건(LG 20·CG 2·MS 2) + `listing-gain-corp-growth-rounding.anchor.test.ts` 3건 | leaf 직호출 → 영향 없음 (J-01) |
| `__tests__/calc/gift-deemed-listing-gain-refund-pipeline.test.ts` `form()` | ⑧·⑫ 필수화로 BA-4·OT-4 실패 → 헬퍼에 사실 추가, 값은 그대로 |
| `__tests__/api/gift-deemed.route.required-inputs.anchor.test.ts` | ⑫ 필수화 → base에 필드 추가 |
| `for-profit-donee-applied.fixture.ts` → `for-profit-donee-zod-layer.anchor.test.ts`, `income-taxed-donee.fixture.ts` → `income-taxed-donee-wiring.anchor.test.tsx` ITW-4 | Zod 경유 → fixture 보강 |
| `__tests__/calc/gift-deemed-listing-gain-guide.test.tsx` GL-6·GM-7 | 「판정하지 않습니다」 단언 → 문구 변경에 맞춰 갱신 |
| `e2e/gift-deemed-other.spec.ts`, `gift-deemed-listing-gain-textbook.spec.ts`, `gift-deemed-detail-modal.spec.ts` | 새 필수 입력 채움 · 안내 문구 단언 |

---

## 8. 14 동기화 지점 (+ 이관)

| 지점 | 변경 | 파일 |
|---|---|---|
| ① 폼 상태 | §4.2 | `deemed-form-phase3.ts` (292줄) |
| ② initial | 전부 `""` | 같은 파일 `:224-237` |
| ③ normalize | 함수 없음 — 이력 복원은 `DeemedGiftCalculator.tsx:45` `{...INITIAL_DEEMED, ...parsed}` 병합뿐. 구 이력은 새 칸 `""` → ⑧ 차단 → 입력 유도 | 변경 없음 |
| ④ API 변환 | `acquisitionDate: form.giftDate` 등, 조건부 필드는 `...(cond ? {…} : {})`, 날짜는 문자열 | `gift-deemed-api-phase3.ts:148-172` (422줄) |
| ⑤ UI 위젯 | 신규 `ListingEligibilityFields.tsx` — 상장/합병 라디오 바로 아래(요건 → 정산기준일 → 평가가액 = 엔진 순서). `GIFT_DATE_LABEL` 추가, `ListingGainGuide.tsx` CalcFact 문구 변경 | `other-forms.tsx` +1줄 (569 → ~575) |
| ⑥ 사이드바 | 합계 사이드바 없음. 요약 카드 「증여일」 → listing이면 「증여·취득일」(선택) | `DeemedGiftCalculator.tsx:140-163` |
| ⑦ 결과 카드 | 신규 `components/calc/results/ListingGainJudgmentSection.tsx`, 본 파일은 import·마운트만 (707 → ~712) | — |
| ⑧ validate | 공란·달력·선후·사유일 범위·자금 증여일 범위·연혁. 엔진 헬퍼 import | `gift-deemed-validate-phase3.ts` (421줄) — 넘치면 `gift-deemed-validate-listing.ts` |
| ⑨ Zod enum | `listedMarket`·`acquisitionRoute`·3상태 | `gift-deemed-input-phase3.ts:107-127` |
| ⑩ | 해당 없음(양도세 구조). 서버 필수는 required-refines listing_gain 분기 | `gift-deemed-input-required-refines.ts` |
| ⑪ | 해당 없음 | — |
| ⑫ Zod 입력 객체 | 날짜 `z.string().refine(isRealIsoDate)`, `settlementEvent` 객체 | 같은 파일 |
| ⑬ body spread | `buildDeemedGiftInput` 결과를 그대로 `JSON.stringify` (`DeemedGiftCalculator.tsx:75-81`) — 침묵 위험은 ⑫ strip뿐 → 파이프라인 테스트로 고정 | — |
| ⑭ Route | 변경 없음 (`route.ts:56-67`, 엔진이 문자열 날짜 해석 — §42의3 선례) | — |
| 이관 | listing_gain prefill 분기 + `filingDeadlineBasis` enum·마법사 ⑧ 문구 확장 | `lib/calc/gift-deemed-prefill.ts`, `components/calc/gift-tax-form-validate.ts:544-553` |

**법령 상수·manifest**: 령 §31의3②·④, 령 §31의5③, 법 §41의3②·③·⑤·⑨, 법 §41의5①, 법 §68① 단서 인용 상수를 `lib/tax-engine/legal-codes/inheritance-gift.ts`에 추가하고 `lib/legal-verification/manifest/additions-inheritance.ts`에 verbatim 키워드(예: 「유가증권시장 및 코스닥시장을 말한다」)로 등록한다. 상수에 「(법률 제N호로…)」 괄호 금지. 연혁 문구의 조문 표기는 시점별로 맞춘다(2016.2.5.~2017.2.6. 기준금액 = 령 §31의3②). `verify:legal:refresh`는 집 회선이 막혀 있다 → **핫스팟에서 1회**.

---

## 9. 파일 크기 (800줄 정책)
- `DeemedGiftResultView.tsx` 707 → ~712 (판정표는 별도 섹션 파일). 트리거(800)와 멀어 이번에 쪼개지 않는다.
- `other-forms.tsx` 569 → ~575 (입력은 별도 컴포넌트).
- 신규 judge ~220줄, 입력 컴포넌트 ~280줄(S2 포함), 결과 섹션 ~150줄.

---

## 10. 범위 밖 (안내 유지)
- §41의3⑦ 신주 — 5년은 신주 취득일부터(기획재정부 재산세제과-1005). 신주 취득일 입력은 만들지 않고 안내에 해석을 인용.
- §41의3⑧ 전환사채등 — 현행 안내 유지.
- 2016.2.5. 전 구법(B4) — 연혁 차단으로 계산하지 않음.

---

## 11. 미검증 (V)

| # | 내용 | 상태 |
|---|---|---|
| V-1 | §42의3이 echo-only로 남은 사유 | 기록만 (범위 밖) |
| V-2 | §41의3④ 단서(환급)가 ①의 요건 성립을 전제하는지 | ✅ 닫힘(2026-12-04, 직접 해석례 없음 — 법문 구조·판례로 판단) — ④ 본문은 「제1항에 따른 이익을 얻은 자에 대해서는 … 정산한다」이고 환급은 그 정산의 「다만」 단서다. 요건 불충족이면 §41의3 자체가 적용되지 않는다(서울행법 2024구합50650 — 증여 후 5년 경과 상장: 「제41조의3 제1항을 적용하여 그 상장이익에 대하여 증여세를 부과할 수 없는」, 원고 승소·항소 중). 당초 증여세는 일반 증여분으로 그대로 남는다 → D-1 환급 게이트 유지 |
| V-3 | 연혁 경계의 기준일 | ✅ 닫힘 — 취득일(조심2019중0344·2017중4048) |
| V-4 | 코넥스의 연혁별 포함 여부 | ✅ 닫힘 — 전 구간 제외(조심2019중0344, 기재부 재산세제과-44) |
| V-5 | 령 §31의5③2호 범위 | ✅ 닫힘 — 령 §28①2호(령 §2의2①3호나목 기업집단)·3호(경영 영향력), 시장 무관 → D-6 전제 맞음 |
| V-6 | §41의5 연혁 | ✅ 닫힘 — 법 제13557호(2016.1.1.) 이후 본문 개정 없음, 령 §31의5③1호만 2017.2.7. 문언 변경 |
| V-7 | ✅ 닫힘(2026-12-05) — 대법원 2015두3096 판결요지 [2]: 구 §41의5(§41의3과 같은 구조)의 「납세의무의 성립시기는 주식 등의 증여 또는 취득 시」. 증여·유상취득·2호 모두 마법사 `giftDate` = 주식을 증여받거나 취득한 날 | — |
| V-8 | `gift-deemed-scope-121.anchor.test.tsx` — `GIFT_DATE_LABEL`을 단언하지 않음(정적 확인) | S1 Do 중 실행 확인 |
| V-9 | 최대주주등 판정 시점(증여·취득 시점)의 화면 문구 | ✅ 닫힘(2026-12-05) — 법문 「최대주주등의 특수관계인이 … 증여받거나 취득한 경우」(§41의3①·§41의5①)가 관계를 증여·취득 행위에 묶는다 → 「주식을 증여받거나 취득한 때의 관계로 답하세요」. 직접 해석례는 KoreanLaw 조세심판·국세청 검색에서 찾지 못함 |
| V-10 | 기간 계산 | ✅ 닫힘 — 국기법 §4·민법 §157·§160 → `civil-period.ts` (조심2008서2197, 기준-2013-법령해석재산-14264 실무 예). 소급 3년 역산의 해석례는 못 찾음 — 응당일 방식으로 두고 S2에서 재확인 |
| V-11 | ⑨의 「기간 규정 없음」이 특수관계인 간 부정 방법에도 미치는지, ④ 정산·환급까지 미치는지 | ✅ 닫힘(2026-12-05) — ① **사용자 결정**: 기간 면제는 특수관계인이 아닌 자 간의 증여에만. 특수관계인 + 5년 초과 + ⑨는 과세하지 않고 확인 필요(근거 없는 불리 적용 금지 — 특수관계인이 덜 과세되는 역전은 감수). 직접 판례·재결·해석은 KoreanLaw에서 찾지 못함(조심2012서1330·2015서0689는 §42 사안). 연원: 2010 §42⑥ 「특수관계에 있는 자가 아닌 자 간의 증여에 대하여 같은 항을 적용한다. 이 경우 … 기간에 관한 규정은 없는 것으로 본다」 → 현행 ⑨ 「대해서도」. ② 법문: ⑨가 「제1항 및 제2항을 적용」 → ④ 「제1항에 따른 이익을 얻은 자」 정산·환급도 적용. ⑨는 관계 요건만 풀고 ② 경로는 유지. §41의5②가 ⑨ 준용 |
| V-13 | **정산 방식** | ✅ 확인(2026-12-04) — **현행 엔진과 판례·최신 해석이 충돌.** ① 서울고법 2013누29911(2015.6.24.) 「당초 증여재산과 그에 관한 합병시세차익은 서로 합산되어 세액이 산출되어야」, 다른 기존 증여재산과는 합산하지 않음, 합산배제 이익이 여럿이면 개별 산출 → 대법원 2015두3096(2017.9.26.) 상고 기각 ② 기획재정부 조세정책과-1826(2024.9.25.) 「당초 증여세 과세가액에 가산하여 정산」 ③ 조심2025중2185(2026.1.14.) 「당초 증여재산가액을 합산하여 과세표준을 산정한 후 기납부세액을 차감」, 합산 배제 주장 기각. 반대 근거(조심2010중3722·2021전2583, 기재부 재산세제과-102·16)는 청구인 인용으로만 확인. 현행 엔진은 상장이익만 따로 −3천만(§55①3호) 과세(anchor AE-1, 당초 증여 미입력) → 과소 산출. probe(성년 자녀 §53 5천만, 신고세액공제 제외): 당초 1억+이익 5억 차이 1,600만 · 3억+6.5억 4,400만 · 10억+20억 1.67억 · 30억+3억 1.01억. **미확정**: 합산 정산 때 공제(§53 vs §55①3호 3천만)·신고세액공제 처리 → 별도 계획서 필요. 이 계획(S1) 범위 밖 — S1 착수 조건에서 해제 | 별도 과제 |

---

## 12. 사용자 결정 (Q) — 2026-12-04 확정

| # | 질문 | 결정 | 출처 |
|---|---|---|---|
| Q-1 | 「모름」 처리 | D-2 방향별(과세 유지·환급 보류 + 결론이 바뀔 때만 고지) | 기존 원칙(2026-10-04 사용자 결정) 적용 |
| Q-2 | 판정 게이트 | **과세·환급 모두 차단** (D-1) | 사용자 선택 |
| Q-3 | ⑫ API 필수화 | ⑧과 같은 칸 필수(전환주식 발행일 선례) | 권장안 적용 |
| Q-4 | ⑨ | S3로 분리, V-11 닫힌 뒤. 입력은 「해당 없음 / 인정됨」 2값, initial `""` + ⑧ 필수 | 권장안 적용 |
| Q-5 | 연혁 차단 경계 | **취득일 2016.2.5. 전** ⑧ 차단 + 엔진 `eraBlocked` | 사용자 선택 |
| Q-7 | 단계 분할 | **S1 → S2 → S3 각각 PR**, S1은 관계·경로 「판정 전」 표시(D-8) | 사용자 선택 |
| Q-8 | 곱수 월수와 날짜 | v1은 힌트만 | 권장안 적용 |
| Q-10 | 자금 증여(2호) 환급 | **환급 보류 + 확인 필요** (입력 추가 없음) | 사용자 선택 |
| Q-11 | ⑨ × 유상취득(비특수관계인이 최대주주등에게서 매수) | **과세 안 함 + 확인 필요** — ⑨ 문언이 「증여」라 유상취득까지 넓힐 근거 없음(직접 해석례 없음) | 사용자 선택(2026-12-05) |

(1차 초안의 Q-6 「코넥스 + 취득일 2017.2.7. 전」은 V-4가 닫혀 삭제. Q-9 「2호 사실 분해」는 설계 검토 결과 `sellerIsMajor` 분리 + 1호 재분류로 확정 — §4.1.)

---

## 13. 검토 반영 기록 (2026-12-04)

| 출처 | 결함 | 반영 |
|---|---|---|
| 법령 | 코넥스를 연혁별 unknown으로 둠 — 재결·기재부 해석상 전 구간 제외 | §1.3, §5 시장 판정, J-10~J-13 |
| 법령 | 코넥스→코스닥 이전상장 안내·케이스 없음 → 과세 사안이 조용히 0원 | §5 hint, J-14 |
| 법령 | `addMonths`/`addYears`는 말일 사건에서 민법과 다름 | D-4, §2 헬퍼, J-09·J-20 |
| 법령 | 경로별 환급(유상취득=당초 증여세 없음, 자금 증여=비교 기준 다름) 누락 | §5 환급 규칙, J-37·J-38, Q-10 |
| 법령 | §41의5①3호 주어(최대주주등과 특수관계인 합산)·두 사실 누락 → 경로 선택이 사실상 토글 | §1.1, D-3, §4.1, J-40 |
| 법령 | 령 §31의5③1호 2017.2.7. 전 문언 | D-6 hint |
| 법령 | 2016.2.5. 기준금액 항 번호(당시 ②, 종전 §31의6) | §1.2, §8 |
| 코드 | 증여세 마법사 이관이 §68① 단서 정산 신고기한을 안 실음 | §2, §5 이관, §8, §7 |
| 코드 | 달력 유효성 헬퍼 「없음」 → `isRealIsoDate` 있음 | §2, §8 ⑫ |
| 코드 | 환급 시료 R이 merger라 시장 판정 대상이 아님 | R = LG-R1 |
| 코드 | 「LG-* 27건」 → 24 + 3 | §7 |
| 코드 | ITW-4 회귀 누락 | §7 |
| 설계 | S1에 관계·경로 입력이 없어 D-2와 매트릭스가 모순 | D-8, `not_judged`, `partially_established` |
| 설계 | era_blocked를 불충족과 한 행으로 묶음 | D-7 |
| 설계 | 2호 양도자=최대주주등을 불성립으로 처리 → 1호 과세 사안 누락 | `sellerIsMajor` 재분류, J-36 |
| 설계 | 결론 불변인데 확인 필요 고지 | D-2 고지 규칙, J-32·J-33 |
| 설계 | ⑨ 기본값 모순(「해당 없음」 vs `""`) | Q-4 |
| 설계 | ⑧↔⑫ 격자가 공란만 봄 | §7 격자 축 |
| 설계 | S1이 merger에 §41의5 연혁 미확인으로 게이트 | V-6 닫힘, J-25 |
| 설계 (미채택) | 「구법에서는 법문상 코넥스도 증권시장 → met」 | 조심2019중0344(기각)·기재부 해석과 반대 — §1.3 |

---

## 14. 진행 순서

```
1. V-7 확인 → verify: 이 문서 §11 갱신
2. S1 Pre-Do anchor J-02·J-06·J-10·J-20 → verify: 4건 실패(현행은 판정 없음)
3. S1 엔진(judge·deriveSettlementDate·게이트) → verify: npx vitest run __tests__/tax-engine/gift-deemed/
4. S1 ⑨⑫ → ④⑧ → ⑤⑦ → 이관 → verify: tsc 0건, __tests__/calc/ __tests__/api/ 통과
5. 법령 상수·manifest → verify: 핫스팟에서 verify:legal:refresh 1회
6. 브라우저 확인(Playwright: 폼→계산→결과, request body에 acquisitionDate·eventDate·listedMarket) → PR → CI 전건 SUCCESS + headRefOid 일치 후 머지
7. S2, S3 같은 순서
```
