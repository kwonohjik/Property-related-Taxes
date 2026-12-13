# §45의3 일감몰아주기 별지 제10호의3서식 재현 — UI·이관·PDF 상세 (UI 시니어 초안, 2026-12-12)

> 정본(결정 Q·미검증 V·PR 분할·이름)은 [`gift-related-corp-45-3-besshi10-3.plan.md`](gift-related-corp-45-3-besshi10-3.plan.md). 이 문서의 Q·V 번호는 초안 내부 번호이고 대응표는 정본 §4. echo 이름은 정본에 맞춰 `relatedCorpForm` / `RcFormEcho`로 고쳤다.

작성: UI 시니어(읽기·probe만, 코드 수정 없음) · 트리: `/Users/mynote/workspace/Property-related-Taxes-rc-besshi10-3` (origin/master 606712cc2)
선례 형식: `docs/02-design/features/gift-45-4-besshi10-4.plan.md`. 엔진 echo 설계는 엔진 시니어가 별도 작성 — 이 문서는 §3 「엔진에 요청」에 필드 요구만 모았다.
표기: **[실측]** = 이 세션에서 파일·MCP·probe로 직접 확인 · **[확인 필요]** = 미검증(§12 V-n).

---

## 0. 한눈에 보는 결론

| 항목 | 제안 |
|---|---|
| 서식 카드 위치 | 같은 컴포넌트를 두 화면에 둔다. **증여의제 결과**(`DeemedGiftResultView`)는 본표(세액 칸 ㉓~㉝ 빈칸)+부표1~5, **증여세 결과**(`GiftTaxResultView`)는 같은 서식에 세액 칸 ㉓~㉝까지 채운다(§45의4 선례와 같은 분담). |
| 수증자 여럿 | 증여의제 화면은 **기존 수증자 선택(`rc-donee-selector`, `selectedDoneeIndex`)을 그대로 따른다**(서식 카드 안에 별도 선택 상태를 만들지 않는다 — 두 개의 진실 방지). 증여세 결과는 이관된 1명뿐이다. 출자관계별 부표4·5는 카드 안에서 반복 렌더. |
| 이관 | EstateItem 표시 전용 필드 `relatedCorpForm`(echo)·`relatedCorpIdentity`(인적사항) 신설, Zod 미등록(=의도적 strip), `buildGiftTaxInput`에서 **둘 다** 떼어 계산 요청 본문에 안 싣는다. |
| 일반 별지 제10호 0원 표 | 일감몰아주기·사업기회만 있는 계산이면 **숨김 + 안내**(§10). §45의4에도 같이 적용되는 선행 소형 PR(PR-0). |
| 800줄 | 두 결과뷰가 모두 746줄 — 새 섹션을 넣으면 750 초과. 선행 PR-0에서 순수 이동 분리 2건(§6). |
| PR | PR-0(선행 소형) → PR-1(echo 소비·본표·부표5) → PR-2(부표4) → PR-3(부표1·2·3) → PR-4(입력) → PR-5(PDF). |
| 사용자 결정 | Q-1~Q-10 (§12). 가장 큰 것: Q-2(0원 표), Q-3(법인구분 ⑪), Q-4(부표1 ㉠ 입력 범위), Q-5(식별 입력 재사용 방식). |

---

## 1. 근거

### 1.1 서식 원문 [실측 — KoreanLaw MCP `get_annexes(상증칙, knd=2, query="특수관계법인과의 거래를 통한 증여의제이익")`, 2026-12-12]

- 본표 [별지 제10호의3서식] 〈개정 2025. 3. 21.〉 · 부표1 〈개정 2023. 3. 20.〉 · 부표2 〈개정 2017. 3. 10.〉 · 부표3 〈개정 2020. 3. 13.〉 · 부표4 〈개정 2023. 3. 20.〉 · 부표5 〈개정 2023. 3. 20.〉.
- **본표 「수증자별, 수혜법인별로 각각 작성」** (뒤쪽 첫 문단). 본표 ②~⑯(수증자·증여자·수혜법인·세무대리인)은 10-4 본표와 **칸 번호·구성이 같다**(10-4 계획서 §10 와 대조 — 같은 `boMainIdentityGroups`가 그대로 쓰인다).
- 본표 증여재산가액 표: ⑰ 증여일 / 구분(직접·간접) / ⑱ 세후영업이익 / ⑲ 특수관계법인거래비율 −5%(50%, 20%) / ⑳ 주식보유비율 −0%(10%, 5%) / ㉑ 배당소득공제 / ㉒ 증여재산가액 / 계. 아래 표: ㉓ 과세가액 · ㉔ 과세표준 · ㉕ 세율 · ㉖ 산출세액 · ㉗ 신고세액공제 · ㉘ 신고불성실가산세 · ㉙ 납부지연가산세 · ㉚ 차가감 자진납부할 세액(㉖−㉗+㉘+㉙) · 납부방법 ㉛ 연부연납 · ㉜ 분납 · ㉝ 신고납부.
- 본표 작성방법 2: 증여자 ⑥~⑧은 **부표1 ㉔ 대표법인 「대표법인 외 ○」**. 작성방법 9: ⑱~㉒는 「신고하는 수증자 1인」의 **직접보유분과 간접보유분(평균)** 으로 구분해 적는다(부표5 ⑨·⑭·⑮·㉘·㊲·㊳ 참고).
- 부표5 작성방법 12: ⑱ 간접보유비율은 부표3 ㉕, 「간접출자관계가 둘 이상인 경우에는 각각을 구분하여 적는다」. 부표4·5 유의(책자 사례 2 앞 ※): 출자관계별 추가 과세제외매출액이 달라지면 **부표4·부표5를 출자관계별로 별도 작성**.
- 현행 영 §2의2① 3~8호 [실측 — `get_law_text(상증령, 제2조의2)` 시행 2026-10-01]: 3호 기업집단 소속 기업 · 4호 비영리법인(3호 자 등 설립) · 5호 3호 기업 임원이 이사장인 비영리법인 · 6호 30% 이상 출자 법인 · 7호 50% 이상 출자 법인 · 8호 비영리법인. 부표4 ③ 특수관계유형은 이 3~8호 중 하나(작성방법 1).

### 1.2 국세청 2026 책자 제4장(661~1495행) — 값 대조 anchor [실측: 읽기]

| 사례 | 본표 값 (현행 칸 번호로 환산) |
|---|---|
| [1] ㈜서울 중소·2025.12.31. 김일감 | 직접 행 ⑱ 1,296,000,000 · ⑲ 8.33% · ⑳ 27% · ㉒ 29,160,000, 간접 행 빈칸 · ㉓㉔ 29,160,000 · ㉕ 10% · ㉖ 2,916,000 · ㉗ 87,480 · ㉚ 2,828,520 · ㉝ 2,828,520. 부표4 ⑬ 66.67% ⑮ 60% ⑯ 58.33% · 부표5 ⑨ 1,296,000,000 ⑭ 58.33% ⑮ 8.33% ⑰ 30% ⑱ 7% ⑳ 27% |
| [2] ㈜광주 일반·출자관계 3건 김납세 | 직접 ⑱ 16,850,400,000 ⑲ 48.78% ⑳ 35% ㉑ 283,444,137 ㉒ 2,593,513,863 / 간접(**단순평균**) ⑱ 14,921,100,000 ⑲ 42.80% ⑳ 18%(12+6) ㉑ 79,598,887 ㉒ 1,058,971,313 / 계 3,652,485,176 · ㉕ 50% ㉖ 1,366,242,588 ㉗ 40,987,277 ㉚㉝ 1,325,255,310 |

- 책자 표기 규칙(제4장 §2 유의사항): 지분율은 소수 둘째자리(셋째 자리 반올림)·거래비율 등도 둘째자리로 **표기**하되 계산은 본래 값 — 표시 전용 포맷(Q-8).
- **책자 사례 2 ㉚ 1원 차이 [실측 probe]**: `calcGiftTax`에 합산배제(deemed_profit) 3,652,485,176 → `aggregationExcludedDetail` 산출 1,366,242,588 · 공제 40,987,277 · **finalTax 1,325,255,311**. 책자 1,325,255,310은 책자 자신의 ㉖−㉗(=…311)과도 맞지 않는다(공제를 40,987,278로 반올림한 것으로 보임 — 추정). anchor는 1원 tolerance + 사유 주석(V-6).
- 책자 사례 1 `2,828,520`은 probe로 엔진과 일치 [실측: `aggregationExcludedDetail` 2,916,000 / 공제 87,480 / finalTax 2,828,520].

### 1.3 현재 코드 [실측 — 모두 파일을 열어 확인]

- `components/calc/results/DeemedGiftResultView.tsx` **746줄**. §45의3: `:145-151` `RelatedCorpResultSection` 마운트(과세요건·수증자별 표·`rc-donee-selector`), §45의4 서식: `:690-694`, 증여세 이관 버튼 `:732-741`. 코드에 「10호의3」 0건. PrintSection·PDF 없음.
- `components/calc/results/RelatedCorpResultSection.tsx` 345줄: `selectedRecipient = taxableRecipients[selectedDoneeIndex] ?? taxableRecipients[0]` (`:74-75`), 드롭다운 `rc-donee-selector` (`:184-196`), 표시 포맷 `ratioCell`(float `toFixed(2)`, title에 정확분수).
- 엔진 결과 타입: `RcRecipientBreakdown`(`lib/tax-engine/gift-deemed/types.ts:194-226`) — `relations?: RcRelationRow[]`. `RcRelationRow`(`related-corp-sec14-types.ts:125-150`): kind·viaCorpNames·ownershipRaw·ownershipOver·sec13Excluded·commonExclusion·sec14Exclusion·totalExclusion·taxableSalesRatio·tradeRatioForGain·tradeRatioOver·pretaxProfit·gain·dividendDeduction·net·sec14Items. **결과에는 입력 echo가 없다**: enterpriseSize·totalSales·preTaxAdjOperatingIncome·taxableIncome·corporateTaxNet·distributableProfit·주주/노드 명부·매출처 전체 행 없음(`related-corp.ts:225-263` echo 객체는 appliedLawDate·rulingShareholder·tradeRatio·relatedSales·taxableExcludedSales·normalTradeRatio 등뿐).
- 행위시법: 사업연도 종료일 < 2018-01-01은 계산 차단(`related-corp-era.ts` `RC_TIERED_FORMULA_FROM`) → **부표4 ⑤ (부칙)제외매출액은 계산 가능 구간에서 항상 0**(서식 ⑤는 2016.12.31. 이전 종료 사업연도 한정 — 부표4 작성방법 3). 엔진에도 해당 입력이 없다.
- 이관: `lib/calc/gift-deemed-prefill.ts:311-336` §45의3 분기 — 선택된 1명(`taxable[form.rcSelectedDoneeIndex] ?? taxable[0]`)만 `giftItems[0]`(id `deemed-rc-{이름}`, `marketValue: selected.subtotal`)로 이관, `deemedGiftItemFlags`가 `isAggregationExcludedGift`+`aggregationExcludedClass: "deemed_profit"` 부여(`:62-67`). §45의4는 `:468-470`에서 `businessOpportunityDetail`+`boIdentityCarry(form)`를 싣는다.
- EstateItem 표시 전용 선례: `lib/tax-engine/types/inheritance-gift-estate.types.ts:835-840`(`businessOpportunityDetail`·`businessOpportunityIdentity`). Zod: `lib/validators/estate-item-base-schema.ts`에 해당 키 없음, `lib/validators/*.ts`에 `.strict(`/`passthrough` 없음 [실측 grep] → 알 수 없는 키는 strip.
- API 몸체: `lib/calc/gift-api.ts:64` `.map(withoutBoIdentity)`(주민번호 제거). 에코(`businessOpportunityDetail`) 자체는 몸체에 실리고 Zod가 strip한다.
- 증여세 결과: `GiftTaxResultView.tsx` **746줄** — `:221` `boItem`, `:234-235` `hasFilingFormTable`, `:327-335` `filing-form-10`, `:338-342` `filing-form-10-4`(`BoBesshiGiftSection`, `singleItem={estateItems.length === 1}`). 가용 id: `gift-available-print-ids.ts:51-53`. 레지스트리: `lib/print/gift-print-sections.ts:39,76`. PDF: `lib/pdf/gift-besshi-pages.tsx:70,109-111`. 테스트 하드코딩: `__tests__/print/gift-print-sections.test.ts:34`(ALL_LEAVES)·`:57`(PDF_LEAVES).
- §45의4 서식 구현 규모(참고): `BusinessOpportunityBesshiForm.tsx` 388 · `Schedule1` 235 · `Schedule4` 83 · `Section` 106 · PDF 289+149+54 · `gift-deemed-bo-besshi.ts` 176.
- 세액 칸 파생 재사용: `boInitialTaxCellsFromGift(r)`(`gift-deemed-bo-besshi.ts:96-115` — `classes === ["deemed_profit"]` 단일 + `penaltyStreams === undefined`일 때만)·`boBesshiRatePct`·`BoBesshiTaxCells`. **§45의3·§45의4 둘 다 class `deemed_profit`** 이므로 두 서식이 같은 마법사에 섞이면 이 함수만으로는 구별이 안 된다 → 호출부가 `estateItems.length === 1`을 같이 본다(10-4와 동일).

### 1.4 일반 별지 제10호 0원 표 [실측 probe 2026-12-12]

`calcGiftTax`에 합산배제(deemed_profit) 단일 항목(29,160,000)을 넣으면 `filingFormRows` **12행·`besshi10Rows` 38행이 생기고 값은 전부 0**, 실제 세액은 `aggregationExcludedDetail`(grossValue 29,160,000·taxBase 29,160,000·computedTax 2,916,000·totalCredit 87,480·finalTax 2,828,520)에만 있다. `GiftTaxResultView`는 `hasFilingFormTable`(행 길이만 본다)로 그 0원 표를 그린다 — **§45의4도 같은 상태**다(10-4 PR에서 별도 처리 없음 — `:327-335`가 무조건 렌더). 설계 근거는 메모리 `project_gift_besshi10_aggexcl_forms_h45_h47`: 「별지10호 = 일반 스트림(§55①4호) 서식, 합산배제는 별도 카드」.

---

## 2. 서식 칸 ↔ 데이터 매핑 (현행 원문 번호 = 정본. 책자는 구 번호 — E2E·anchor 작성 시 혼동 금지)

본표 구↔현행 환산(책자 대 현행 원문 대조): 책자 ⑫ 증여일→⑰ · ⑬→⑱ · ⑭→⑲ · ⑮→⑳ · ⑯→㉑ · ⑰ 증여재산가액→㉒ · ⑱ 과세가액→㉓ · ⑲ 과세표준→㉔ · ⑳ 세율→㉕ · ㉑ 산출세액→㉖ · ㉒ 신고세액공제→㉗ · ㉓ 신고불성실→㉘ · ㉔ 납부지연→㉙ · ㉕ 차가감→㉚ · ㉖ 연부연납→㉛ · ㉗ 분납→㉜ · ㉘ 신고납부→㉝.

범례: ✅ 엔진 결과에 이미 있음 · 🟡 있으나 echo 확장 필요 · ❌ 엔진 echo 신규 요청(§3) · ✍ 입력(표시 전용, 4단계) · 〇 파생(화면·PDF 공용 `lib/calc/gift-deemed-rc-besshi.ts`).

### 2.1 본표 (수증자 1인 × 수혜법인 1개)

| 칸 | 값 | 소스 |
|---|---|---|
| ②~⑯ | 수증자·증여자·수혜법인·세무대리인 | ✍ 4단계(10-4와 같은 칸 번호·헬퍼 재사용). 단 ② 성명은 선택 수증자 이름을 form 명부에서 가져와 입력 불필요, ⑥ 법인명은 부표4 대표법인(§2.4)에서 〇 |
| ⑪ 법인구분 | `1.상호[ ] 2.일반[ ] 3.중견[ ] 4.중소[ ]` | small→중소·medium→중견은 엔진 입력 `enterpriseSize`와 같은 사실이라 자동, large(일반/상호)는 ✍(Q-3) |
| ⑰ 증여일 | 사업연도 종료일 | ✅ `result.appliedLawDate` |
| ⑱ 직접 | 직접 출자관계 세후영업이익 | ✅ `relations[kind=direct].pretaxProfit` |
| ⑱ 간접 | **간접 출자관계 단순평균** | 〇 `kind=indirect` 중 `!sec13Excluded`(+ 초과분 있는 관계) 평균(Q-9 · V-5) |
| ⑲ 직접/간접 | 초과 거래비율(직접 / 간접 단순평균) | ✅ `relations[].tradeRatioOver`(정확분수 → 표시 둘째자리) |
| ⑳ 직접/간접 | 한계보유비율 초과 직접 / 간접(합계) | ✅ `directOwnershipOver`/`indirectOwnershipOver`(관계별 `ownershipOver`) |
| ㉑ 직접/간접 | 배당소득공제 | ✅ `relations[].dividendDeduction`(직접 행 = ⑮1호, 간접 = Σ) |
| ㉒ 직접/간접/계 | 증여재산가액 = 관계별 `net` | ✅ `relations[].net`, 계 = `breakdown.subtotal`(자기일관성 `Σnet === subtotal` 엔진 주석 `related-corp-sec14-types.ts:148`) |
| ㉓~㉝ | 세액 칸 | 〇 `boInitialTaxCellsFromGift`(재사용), 증여세 결과만. 증여의제 결과 화면은 빈칸 + 「증여세 결과 화면에서 채워집니다」 |

### 2.2 부표5 (출자관계마다 1장 — 직접 1 + 간접 경로별 1)

| 칸 | 값 | 소스 |
|---|---|---|
| ① 영업손익 · ② 세무조정(+/−) | 표시 전용 선택 입력 | ✍ 4단계(엔진은 ③ 세무조정 후 영업손익만 입력받는다 — `preTaxAdjOperatingIncome`) |
| ③ | 세무조정 후 영업손익 | ❌ 입력 echo `preTaxAdjOperatingIncome` |
| ④ 산출세액 · ⑤ 공제·감면 | 선택 입력 | ✍(엔진 입력은 순세액 ⑥뿐). ⑥ = ④−⑤ 이므로 입력값이 ⑥과 다르면 **차단이 아닌 표시**(§8.1) |
| ⑥ 차감후세액 | `corporateTaxNet` | ❌ 입력 echo |
| ⑦ 각 사업연도소득 | `taxableIncome` | ❌ 입력 echo |
| ⑧ 과세매출비율 | `relations[].taxableSalesRatio` | ✅ |
| ⑨ 세후영업이익 | `relations[].pretaxProfit` | ✅ (산식 표기 `[③-{⑥×(③/⑦)}]×⑧` 원문 라벨) |
| ⑩ 수혜법인 매출액 | 총매출 | ❌ `totalSales`(= `tradeRatioDenom + taxableExcludedSales`로 역산 가능하나 echo가 정본 — 역산 시 dual-truth) |
| ⑪ 특수관계법인 매출액 | `result.relatedSales` | ✅ |
| ⑫ 제외매출액(⑤ 소계) | 항상 0 | 〇 상수(1.3 행위시법). 칸에 `0` 표기 |
| ⑬ 과세제외매출액(⑥+⑦) | `relations[].totalExclusion` | ✅ |
| ⑭ 거래비율 | `tradeRatioForGain` | ✅ |
| ⑮ 초과비율 | `tradeRatioOver` | ✅ |
| ⑯ 주주명(수증자) | 선택 수증자 이름 | ✅ `recipientName` |
| ⑰ 직접보유비율 · ⑱ 간접보유비율 | raw | ✅ `directRatioRaw`(수증자) · `relations[].ownershipRaw` |
| ⑲~㉑ 한계보유비율 초과 | ⑳ 직접 · ㉑ 간접 | ✅ `ownershipOver`(「⑱에서 10%(5%) 우선 차감」— 작성방법 13) |
| ㉒ 직접보유분 · ㉓ 간접보유분 | 이익(공제 전) | ✅ `relations[].gain` |
| ㉔~㉘ 수혜법인 배당 | ㉕ 배당소득 · ㉖ 배당가능이익 · ㉗ 직접보유비율 · ㉘ 공제대상 | 🟡❌ 입력 `dividendFromBeneficiary`·`distributableProfit`이 결과에 없음 → 관계별 배당 상세 echo(§3) |
| ㉙~㉟ 간접출자법인 배당 | ㉚~㉞ · ㉟ | 🟡❌ 동 |
| ㊱ 과세가액 · ㊲ 직접 · ㊳ 간접 · ㊴ 합계 | `net` | ✅ 직접 관계 = ㊲, 간접 관계 = ㊳. ㊴(합계)는 **마지막 장 또는 본표 계**에만(책자 사례 2: ㊴는 [3]번 장 끝에 표기) |

### 2.3 부표4 (출자관계마다 1장)

| 칸 | 값 | 소스 |
|---|---|---|
| ① 법인명 · ② 사업자등록번호 | 매출처 | ❌ 매출처 전수 행 echo(현재 `sec14Items`는 ⑭ 대상 매출처만 — `related-corp-sec14-types.ts:98-118`) + ✍ 사업자번호 |
| ③ 특수관계유형 | 영 §2의2① 3~8호 | ✍ **현재 입력은 `isRelated` boolean뿐**(`RcSalesRow` `deemed-form-rows.ts:247`) — 4단계 신규 입력 |
| ④ 매출액 | `salesAmount` | ❌ |
| ⑤ (부칙)제외매출액 | 0 | 〇 상수 |
| ⑥ 과세제외매출액 | ⑩ 호별 금액(매출처별) | ❌ 매출처별 `commonExcluded`·`clause`(`sec10_n` → 「n호」) |
| ⑦ 추가 과세제외매출액 | 이 출자관계의 ⑭ 금액(매출처별) | 🟡 `Sec14Item.appliedAmount`/`appliedClause`는 있으나 ⑭ 대상 매출처만 — 전수 행으로 확장 |
| ⑧ 사유 | 「n호」(⑥이면 ⑩ 호, ⑦이면 ⑭ 호, 동시 해당 시 큰 쪽) | ❌ (작성방법 4 · 앞 문단: 동시 해당 시 ⑦은 차감한 금액) |
| ⑨ 조정후 매출액 | ④−⑤−⑥−⑦ | 〇 |
| ⑩ 소계 | ④~⑨ 합계 | 〇 |
| ⑪ 대표 증여자 · ⑭ 사업자번호 | ⑨ 최대 법인 | 〇(동률 처리 Q-7) |
| ⑫ 총매출 · ⑬ 거래비율(과세요건) · ⑮ 과세매출비율 · ⑯ 거래비율(증여의제이익) | | ❌총매출 / ✅`result.tradeRatio` / ✅`taxableSalesRatio` / ✅`tradeRatioForGain` |

### 2.4 부표1·2·3 (3단계)

| 서식 | 칸 | 소스 |
|---|---|---|
| 부표1 가(①~⑤) | 수혜법인 법인명·사업자번호·소재지·사업연도·법인구분 | ✍. ④ 사업연도는 **종료일만 echo**(`appliedLawDate`) — 개시일 입력 없음(Q-4) |
| 부표1 나 ㉠ 최대주주등(⑥~⑩, 계) | 주주명·주민번호·관계·지분율·최대주주 ○ | ❌ 주주 명부 echo + ✍ 관계. **「최대주주등」은 최대주주+특수관계인(영 §22②)이라 현재 폼의 relation(`self`/`relative`/`other`)으로는 비특수관계 주주(책자 박기타·㈜동작)와 특수관계 주주(㈜강남)를 `other` 하나로 합친다** — 입력 구분 필요(Q-4) |
| 부표1 ㉡ 간접보유비율(⑪~⑯) · ㉢ 지배주주 | | ❌ 소유 그래프 경로 echo(10-4 `BoRosterEcho.paths` 참고) + ✅ `rulingShareholder` |
| 부표1 다(⑰~㉓) 수증자 요건 해당자 | 직접·간접·합계·여부 | ❌ 지배주주등 전원의 직접/간접(수증자 아닌 친족 포함 — `recipientBreakdown`은 한계 초과 수증자만) |
| 부표1 라(㉔~㉛) | 대표증여법인·유형·㉗~㉚ 합계·㉛ 요건 | 〇 부표4 합계 + ✅ `taxRequirementMet`/`taxRequirementClause` |
| 부표2(ⓐ·ⓑ·ⓒ) | 간접출자법인 사슬 | ❌ 경로 echo(10-4와 같은 모양) |
| 부표3 1·2·3·4 | 법인주주별 주주현황 · 간접출자법인 판단 ⑲~㉒(○/×) · 간접보유비율 합계 | 🟡 `sec18Classification`(법인별 `clauses`·`counted`)이 있으나 2차·3차 레이어별 ○/× 표현 미확인(V-8) |

---

## 3. 엔진에 요청 (필드 요구사항만 — 설계는 엔진 시니어)

원칙: **내부 id 노출 금지(표시명만)**이되, 4단계 입력(주민번호·사업자번호·특수관계유형)이 «표시 전용 id 키»로 붙을 수 있도록 **조회 키(`partnerId`·`shareholderId`·`nodeId`)를 표시 전용으로 함께 싣는다**(10-4 `BoRosterEcho.paths[].chain[].id`가 같은 목적 — 계획서 §10).

1. **수혜법인 단위 입력 echo**: `enterpriseSize` · `totalSales` · `preTaxAdjOperatingIncome` · `taxableIncome` · `corporateTaxNet` · `distributableProfit`(선택) · `fiscalYearEndDate`.
2. **매출처 전수 행(부표4)**: 수증자 출자관계별로 `rows[]` — `partnerId`·`partnerName`·`isRelated`·`salesAmount`·`commonExcluded`(⑥)·`commonClause`(`sec10_n`)·`addlExcluded`(⑦)·`addlClause`(1·2·3·4)·`reasonClause`(⑧ — 동시 해당 시 큰 쪽)·`adjusted`(⑨). 비특수관계 매출처는 부표4에 안 나오므로 `isRelated`인 행만으로 충분(총매출 분모는 1번).
3. **관계 라벨**: `RcRelationRow`에 `viaCorpIds`(표시 전용 키)·`indexLabel`(출자관계 [1][2][3] 안정 순서 — 현재 직접→노드 인덱스 순 `rc-rel-row-i-j`와 일치).
4. **직접/간접 본표 행**: 간접 행의 «단순평균»은 UI 파생(〇)으로 두되(법령 근거 없음 — Q-9), 평균 대상 관계 집합(`kept && ownershipOver>0`)이 엔진 필드로 노출되면 화면·PDF 일치가 단순해진다. **요청: 관계별 `contributesToIndirectRow: boolean`**.
5. **배당 상세(부표5 마)**: 관계별 `dividendDetail?` — ⑮1호: `dividendIncome`·`distributableProfit`·`directRatio`·`deduction`, ⑮2호: `dividendIncome`·`corpDistributable`·`beneficiaryDistributable`·`stakeInBeneficiary`·`directRatioInCorp`·`deduction`(표 ㉕~㉟ 입력 칸 그대로).
6. **주주 명부·소유 경로(부표1·2·3)**: `shareholders[]`(`id`·`name`·`relation`·`directRatio`·`isCorporate`) · 지배주주등 전원의 `direct`/`indirect`/`total`/`isDonee`(부표1 다) · 간접출자법인별 `paths[]`(10-4 `BoRosterEcho` 모양 재사용 — 법인 사슬·각 단계 지분율·소유주) · ⑱ 판정 ⑲/⑳/㉑/㉒의 레이어(수혜법인 직접 주주·2차·3차·4차) × ○/× 표.
7. **수증자 선택 일관성**: 위 모두 `recipientBreakdown[i]` **수증자별**로 둔다(본표가 수증자별이므로 echo도 수증자별). 선택 수증자 1명만 EstateItem으로 싣기 때문에 echo는 **슬림 형태**(수증자 1명분 + 수혜법인 공통부)로 잘라 싣는 변환 헬퍼가 `buildGiftWizardPrefill` 쪽에 필요 — 타입은 엔진이 `RcFormEcho`로 export 요청.
8. **구 결과 호환**: 옛 이력 결과에는 `relations`·신규 echo 모두 없다 → 새 필드는 전부 optional, 없으면 UI는 서식 카드를 안 그린다(Q-10).
9. **anchor**: 책자 사례 1·2 값을 엔진 anchor로 고정(사례 2 직접·간접 ⑱ 14,921,100,000 평균 포함) — UI parity 테스트가 이 anchor를 인용한다.

---

## 4. A. 화면 배치

| 화면 | 그리는 것 | 세액 칸 ㉓~㉝ |
|---|---|---|
| **증여의제 결과**(`DeemedGiftResultView`, 유형 `related_corp` && `applied`) | 서식 카드 1개: 본표 + 부표5/4(출자관계별) + 부표1·2·3. **선택 수증자**(`selectedDoneeIndex`) 기준 | 빈칸 + 「㉓~㉝ 세액 칸은 「이 금액으로 증여세 계산하기」로 넘긴 증여세 결과 화면의 같은 서식에서 채워집니다」(10-4 `BoBesshiDeemedSection`의 `notes`와 같은 문구 구조) |
| **증여세 결과**(`GiftTaxResultView`) | `PrintSection id="filing-form-10-3"` — 이관 항목(`estateItems.filter(it => it.relatedCorpForm)`) 각각 서식 카드 1개 | `boInitialTaxCellsFromGift(result)` — **estateItems가 정확히 1건일 때만**(§45의4와 같은 단일 항목 조건). 다른 증여·다른 §45 항목이 섞이면 빈칸 + 안내(10-4 `boGiftSectionProps` 안내와 같은 문구 구조) |

수증자 여럿:
- 증여의제 화면: `RelatedCorpResultSection`의 `rc-donee-selector`가 이미 `selectedDoneeIndex`(과세 수증자 중 n번째)를 정한다. 서식 카드는 이 값을 prop으로 받아 **그 수증자 서식을 그린다**. 카드 머리에 「서식 대상 수증자: ○○」를 보이고, 수증자가 2명 이상이면 「위 `증여세로 이관할 수증자`를 바꾸면 서식도 바뀝니다」 안내. (대안 A2 = 수증자 전원 서식을 쌓아서 그림 — 길어지고 인쇄가 불필요하게 늘어 기각 후보. Q-1.)
- 증여세 결과: 이관된 1명뿐(마법사 세션 1개 = 신고 1건 — `gift-deemed-prefill.ts:301-310` 주석). 같은 마법사에 §45의3 항목이 둘 이상(다른 수혜법인)이면 카드를 항목마다 그린다(세액 칸은 빈칸 + 안내 — 합산배제 스트림이 합쳐 계산되므로 항목별 세액을 쪼갤 근거 없음).
- 출자관계별 반복: 카드 안에 `부표4 [n]`·`부표5 [n]`을 관계 순서대로 반복. 출자관계가 1건이면 `[n]` 표기·부제 없음(책자 사례 1 모양). **한계보유비율 차감으로 초과분이 0인 관계**(책자 사례 1의 ㈜강남 경유 7%)는 서식을 안 그린다(책자가 안 그림 — Q-10/V-4에서 사례 1 관계 수 확인).
- 순서(서식 작성순서·책자 출력순서): 본표 → 부표1 → 부표2(법인주주별) → 부표3(법인주주별) → 부표4 [1..n] → 부표5 [1..n].

---

## 5. B. 컴포넌트·testid·스타일

### 5.1 파일(신규 — 800줄 정책 감안해 처음부터 분할)

| 파일 | 역할 | 예상 줄 |
|---|---|---|
| `lib/calc/gift-deemed-rc-besshi.ts` | **화면·PDF 공용 파생**(단일 출처, PDF가 다시 계산하지 않는다): 본표 행(직접/간접/계), 간접 단순평균, 증여자 「○ 외 ○」, 대표 증여자, 부표4 소계·⑪⑬⑮⑯, 부표5 행 모델, 부표1~3 행 모델, 법인구분 판정, 표기 포맷(`formatRatioPct`) | ~350 |
| `components/calc/results/RelatedCorpBesshiSection.tsx` | Shell(펼치기·인쇄 자동 펼침) + `RcBesshiDeemedSection`·`RcBesshiGiftSection` 두 진입 | ~120 |
| `RelatedCorpBesshiMainForm.tsx` | 본표(②~⑯·⑰~㉒·㉓~㉝) | ~250 |
| `RelatedCorpBesshiSchedule5.tsx` | 부표5(가·나·다·라·마·㊱~㊴) | ~320 → 필요 시 `Schedule5Dividend.tsx` 분리 |
| `RelatedCorpBesshiSchedule4.tsx` | 부표4 | ~160 |
| `RelatedCorpBesshiSchedule1.tsx` / `Schedule23.tsx` | 부표1 / 부표2·3 | ~250 / ~300 |
| `RcBesshiPdfButton.tsx` (5단계) | `PDFDownloadLink` 버튼 | ~40 |

(10-4 구현 규모 대비 서식이 큰 편이라 추정치 — **[확인 필요]**: 구현하며 700 초과 시 즉시 분리.)

### 5.2 testid 체계 (현행 원문 칸 번호로 **동결**. 접두 `rc103-`)

> **구현 정정(PR-1, 2026-12-13): 실제 접두는 `rc-form-`이다** — 본표 `rc-form-main-{칸}[-direct|-indirect|-total]`, 부표5 `rc-form-s5-{시트}-{칸}`, 컨테이너 `rc-form-section`·`rc-form-gift-section`. 아래 `rc103-*` 표기는 PR-2~5에서 같은 규칙(`rc-form-s4-…`·`rc-form-s1-…`·PDF parity 셀렉터 `[data-testid^="rc-form-"]`)으로 읽는다.

- 컨테이너: `rc103-section`(증여의제 결과) · `rc103-gift-section`(증여세 결과; 항목이 여럿이면 `rc103-gift-section-{i}`).
- 본표: `rc103-main` · 인적 `rc103-id-{role}`/`rc103-id-{key}`(10-4 `bo104-id-*` 규칙) · `rc103-17` · `rc103-18-direct`·`-indirect` · `rc103-19-…` · `rc103-20-…` · `rc103-21-…` · `rc103-22-direct`·`-indirect`·`rc103-22-total` · `rc103-23`~`rc103-33`.
- 부표5: `rc103-s5-{r}-{칸}` (`r` = 출자관계 순번 0=직접첫째…, 칸 = 서식 번호 `9`·`14`·`15`·`22`·`23`·`28`·`35`·`37`·`38`·`39`).
- 부표4: `rc103-s4-{r}-row{i}-{칸}`(①~⑨) · `rc103-s4-{r}-10-{칸}`(소계) · `rc103-s4-{r}-11`~`-16`.
- 부표1·2·3: `rc103-s1-{칸}`·`rc103-s1-row{i}-{칸}` · `rc103-s2-{n}-…` · `rc103-s3-{n}-…`.
- PDF 버튼: `rc103-pdf-button` · `rc103-pdf-loading`(로딩 중) — 정산 버튼(`bo104-pdf-button`)과 같은 규칙.
- 책자 구 번호를 testid에 쓰지 않는다(예: 구 ⑫ 증여일이 아니라 `rc103-17`). 칸 번호는 §2 환산표가 정본.

### 5.3 스타일·표시 규칙

- replica 표: `components/calc/CLAUDE.md:111` — gray/neutral/zinc 유지, 바깥 `border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black`(10-4 `BOX` `BusinessOpportunityBesshiForm.tsx:25`와 같은 클래스 세트 — 다크에서도 흰 종이 유지). 안내 카드는 `<ToneCard>`·`text-muted-foreground`, 임의 px 금지(`text-caption`·`text-micro`).
- 금액·비율 칸: `font-mono tabular-nums text-right whitespace-nowrap`(amount-column-align — 10-4 `NUM`과 동일). 숫자는 `toLocaleString("ko-KR")`, 비율은 `formatRatioPct`(Q-8: 둘째자리 반올림 **BigInt 정수 연산 half-up** — `ratioCell`/`pct`의 float 경로를 쓰면 `x.xx5` 경계에서 책자와 갈릴 수 있다 [확인 필요 V-7]).
- 표기 정밀도: 칸에는 책자식 둘째자리, `title`에 정확분수(`RelatedCorpResultSection.ratioCell`의 기존 관행 — 화면에서 사라지는 값 없음).
- 인쇄 자동 펼침(print-only-css-toggle): Shell `className={open ? "block" : "hidden print:block"}`, 토글 `ExpandToggleButton`(자체 `print:hidden` — `ExpandToggleButton.tsx:34`). 기본 접힘(10-4 Shell과 동일).
- 빈 행 정책: 화면 = 데이터 행 + 서식 최소 행 수까지 빈 행(부표1 ㉠ 7행·다 6행(첫 행 지배주주 고정)·라 1행, 부표4 ① 표는 **원문 빈 행 수를 구현 시 재계수**(대략 30행 — 원문 HTML 목측, V-9), 초과 시 늘림). PDF는 칸 번호 행 표라 빈 행 불필요(10-4 PDF 방식). 인쇄 화면은 서식 규격 유지.
- 서식 원문 ÷·/ 라벨(**등록 필요 여부**):
  - `__tests__/components/literal-division-render.test.ts`: 10-3 원문에는 **리터럴 `÷`가 없다**(원문 확인: ⑭ `((⑪-⑫-⑬)/(⑩-⑬))`, ⑨ `[③-{⑥×(③/⑦)}]×⑧`, ㉘ `㉕×[(㉒/(㉖×㉗)]`, ㉟ `㉚×[㉓/{(㉛+(㉜×㉝))×㉞}]` — 전부 `/`) → 이 파일 등록은 대체로 불필요. 단 구현이 원문 라벨 옆에 `÷`를 쓰면 등록해야 하므로 **쓰지 않는다**.
  - `__tests__/components/formula-fraction-render-path.anchor.test.tsx` 축 C `NON_DIVISION_ALLOWLIST`: 10-4는 같은 종류의 라벨 4건을 등록했다(`:176-179`). 10-3 원문 라벨 `/`가 변환 정규식(피연산자 = 숫자 또는 괄호쌍)에 걸리는지는 **구현 후 테스트 실행으로 확인**하고, 걸리는 항목은 snippet+사유로 등록(V-2).
- `__tests__/print/gift-print-sections.test.ts`: leaf `filing-form-10-3` 추가 시 ALL_LEAVES(`:34` 부근)·(5단계 승격 시) PDF_LEAVES(`:57` 부근)·개수 명시 `it` 설명 동기화(메모리 `feedback_print_leaf_add_unit_test_sync`). 정적 단위 테스트이므로 PR-1에서 SCREEN 채널로 추가, PR-5에서 SCREEN_PDF 승격.
- 신규 PDF 버튼 파일은 `__tests__/components/pdf-download-link-ready.anchor.test.ts` G-1의 **정확한 파일 목록**(6개)에 추가해야 통과(`:25-34`) — `({loading,error,url})` children + `loading || !url` 「생성 중」 규칙(G-2).

---

## 6. C. 800줄 정책

| 파일 | 현재 | 새 섹션 추가분 | 분리 |
|---|---|---|---|
| `DeemedGiftResultView.tsx` | 746 | `import` 1 + 마운트 ~6 = ~+8 → **~754(≥750 위험구간)** | **PR-0**: §39의3 현물출자 블록(`:387-515`, 약 129줄, `contribTaxableDonees :69` 포함)을 `ContributionGrossSection.tsx`로 순수 이동 → 746−129+~12(호출) ≈ **~630**. 이동만(동작 불변), 기존 `gift-deemed-contribution-high-donee-select.test.tsx` 등 anchor가 보호. |
| `GiftTaxResultView.tsx` | 746 | PrintSection ~12 + 가용 판정·0원 표 숨김 ~4 = ~+16 → **~762** | **PR-0**: 부담부증여 3섹션(`:379-422` burdened-transfer-tax·burdened-stock-transfer-tax·burdened-gift-comparison, 약 44줄)을 `GiftBurdenedResultSections.tsx`로 이동(이미 `GiftSimultaneousResultSections.tsx` 선례) → ~706 + 16 ≈ **~722**. 700 착지가 필요하면 세대생략 2블록(`:424-460` 약 37줄)도 같이 → ~685. |
| `RelatedCorpResultSection.tsx` | 345 | 변경 없음 | — |
| `related-corp-form.tsx` | 569 | 4단계 관계유형 select ~+25 | 여유 있음(≤700). 초과 시 매출처 행을 별도 파일로 |
| `gift-deemed-prefill.ts` | 477 | carry ~+15 | 여유 |

기회주의적 분리 기준(≥750): 두 결과뷰 모두 해당 → PR-0 선행. 분리는 **순수 이동**(import 경로·props만)으로 하고 `npx vitest run __tests__/components/gift-deemed-result-display.test.tsx` 등 해당 anchor로 회귀를 본다.

---

## 7. D. 이관 경로 (EstateItem 표시 전용 필드)

### 7.1 필드

```
EstateItem (lib/tax-engine/types/inheritance-gift-estate.types.ts, 835행 부근에 추가)
  relatedCorpForm?: RcFormEcho   // 엔진 echo의 «선택 수증자 1명 + 수혜법인 공통부» 슬림 사본 (§3-7)
  relatedCorpIdentity?:   RelatedCorpIdentity   // 4단계 입력(표시 전용)
```

- 이름 근거: 10-4(`businessOpportunityDetail`·`businessOpportunityIdentity`)와 짝을 이루되 «Detail»은 엔진 결과 전체를 뜻하는 이름이라 슬림 echo에 맞게 `…BesshiEcho`로(Q-6 아님 — 이름은 구현 시 조정 가능).
- 실리는 곳: `gift-deemed-prefill.ts:311-336` §45의3 분기의 `giftItems[0]`에 `...(echo ? { relatedCorpForm: slim(result, selected) } : {}), ...rcIdentityCarry(form)` (10-4 `:468-470`과 같은 위치 규칙). `deemedGiftItemFlags` 통과는 그대로.
- **staleness 가드**: echo는 이관 시점 스냅샷이라, 마법사에서 항목 금액(`marketValue`)을 바꾸면 서식의 ㉒와 어긋난다(10-4에는 이 가드 없음 — 메모리 `deemedGiftTaxCap.basis` 선례는 §45의5②). 서식 카드는 `item.marketValue === echo.subtotal`일 때만 세액 칸을 채우고 아니면 빈칸 + 「마법사에서 금액을 바꿔 서식 값과 달라졌습니다」 안내(가드 도입 여부는 V-10 — 사용자 확인).

### 7.2 Zod strip·API 몸체

- **strip 확인 방법**: ① `grep -rn "strict(\|passthrough" lib/validators/` 0건(이번 세션 실측: 해당 키 없음·strict 없음) ② anchor 신설: `estate-item-base-schema`로 `safeParse`한 결과 객체에 `relatedCorpForm`·`relatedCorpIdentity` 키가 없음(10-4 `gift-deemed-bo-identity.anchor.test.ts` ID-10 방식) ③ **변이**: 필드를 `withoutRcBesshi` 없이 두면 요청 본문에 실림을 실측.
- **몸체에서 둘 다 뗀다**(`gift-api.ts:64` 옆에 `.map(withoutRcBesshi)`): 10-4는 identity만 떼고 echo는 몸체에 실었다(서버 strip 의존). 10-3 echo는 출자관계×매출처 행 배열이라 커서 불필요한 전송·rate limit 본문 크기 면에서 뗀다 — 둘 다 같은 헬퍼 하나(`withoutRcBesshi`)로 처리, `gift-deemed-bo-identity.ts`의 `withoutBoIdentity`와 한 줄 `.map` 체인으로 정렬(Q-6 → 권고만, 결정 불요).
- E2E: 요청 본문에 주민번호·`relatedCorpIdentity`·`relatedCorpForm`가 없음을 확인(10-4 E2E와 동일 방식).

### 7.3 화면·PDF 공용 파생·parity

- `lib/calc/gift-deemed-rc-besshi.ts`가 **유일한 파생 소스**. 화면 컴포넌트와 PDF가 같은 함수 반환(행 모델)만 소비 — PDF가 다시 계산하지 않는다(10-4 `boGiftSectionProps` 원칙).
- parity 테스트(신규 `__tests__/print/gift-rc-besshi-pdf.anchor.test.tsx`, 10-4 `gift-bo-besshi-pdf.anchor.test.tsx` 구조): 화면 DOM의 `[data-testid^="rc103-"]` 텍스트 값 전부가 PDF 렌더 텍스트에 **같은 문자열**로 존재 + 실제 `renderToBuffer` 성공 + 게이트(이관 항목 없음·다른 증여 혼합 시 세액 칸 빈칸).
- 증여의제 화면(prop `form` 기반)과 증여세 화면(EstateItem 기반)은 **같은 입력 모양**(`{echo, identity}`)으로 정규화해 같은 컴포넌트에 넘긴다 — 증여의제 쪽은 `result`에서 슬림 변환을 같은 함수(`slimRcFormEcho(result, selectedIndex)`)로 만들어 두 경로가 갈라지지 않게 한다(prefill도 이 함수 사용).

---

## 8. E. 4단계 입력 (인적사항·특수관계유형)

### 8.1 위젯

- **인적사항 카드**: 10-4 `business-opportunity-identity-fields.tsx`(137줄, `ToneCard tone="slate"` 「신고서 인적사항 (선택)」)와 **②~⑯ 4군이 같다**. 재사용 방식 2안(Q-5): (A) 4군 fieldset·`text()` 헬퍼를 공통 컴포넌트로 추출해 `bo-id-*`/`rc-id-*` testid 접두만 prop화(10-4 anchor 9건·E2E가 보호) — 중복 제거, 단 기존 컴포넌트 수정; (B) `related-corp-identity-fields.tsx`로 복사 후 변형 — 수정 범위 작지만 ~100줄 중복. **권고 B-lite = (A)**(공통 추출, 리스크는 기존 anchor가 흡수).
- **식별 번호 추가 입력**: 주주 행(`rcShareholders[].id`)·간접출자법인(`rcIntermediaryCorps[].corpShareholderId` 및 상위 전용 법인)·**매출처 행(`rcSalesPartners[].id`) 사업자등록번호**. 10-4 `rosterIdNos`(행 id → 번호) 패턴을 그대로: `RelatedCorpIdentity = BusinessOpportunityIdentity & { partnerBizNos: Record<id,string>; … }` 로 확장하거나 별도 필드(`BusinessOpportunityIdentity`는 이름이 10-4 전용이라 새 타입으로 재선언 후 공통 부분 재사용 — 구현 시 판단).
- **특수관계유형 선택**(부표4 ③): 매출처 행의 «특수관계(`isRelated`)=예»일 때 열리는 선택 — `RadioCardGroup`(규칙: `components/calc/CLAUDE.md` — ToggleCard/RadioCardGroup 필수·native 금지·OFF도 tone 유지) 또는 select: 선택지 `비움 / 3호 / 4호 / 5호 / 6호 / 7호 / 8호`(영 §2의2① **3~8호**, §1.1 실측 문구를 `description`으로 — 6호 「30% 이상 출자 법인」·7호 「50% 이상 출자 법인」 등). **자동 판정·자동 채움 금지**(엔진은 `isRelated` boolean을 사용자 선언으로 받으며 §2의2 자체 판정을 하지 않는다 — `RcSalesPartner.isRelated` 주석) → 미선택 = 빈칸, ⑧ 차단 없음.
- **부표5 ①·②·④·⑤ 표시 전용 선택 입력**: 영업손익(①)·세무조정(+)(−)(②)·산출세액(④)·공제감면(⑤). 엔진 입력은 ③·⑥·⑦뿐이다. 입력하면 서식 칸을 채우되 **엔진 입력과 어긋나면**(① ± ② ≠ ③, ④ − ⑤ ≠ ⑥) 칸은 입력값 그대로 두고 카드에 「입력한 값이 계산에 쓴 값과 다릅니다」 안내(차단 아님 — 서식 보조 입력이 세액 계산을 막지 않게). 비움 = 빈칸(③·⑥은 항상 echo로 채움).
- 배치: 증여의제 입력 다이얼로그의 마지막 섹션(10-4 `BoIdentityFields`는 마지막 섹션 — 계획서 §10)에 카드 1개. 매출처별 유형은 §45의3 폼 섹션 4의 매출처 행 안(`related-corp-form.tsx`, 현재 569줄)에 select 1개(+~25줄). 번호 순서 = 엔진 계산 순서 규칙(`components/calc/CLAUDE.md`: UI 순서 = 계산 순서)을 따르되 표시 전용 입력이라 맨 뒤.

### 8.2 14동기화 지점 (표시 전용 입력 — 대부분 «해당 없음(의도)», 근거와 grep 자가 점검 명시)

| # | 지점 | 위치 / 처리 |
|---|---|---|
| ① 폼 상태 | `components/calc/deemed-gift/deemed-form-phase3.ts`(`rcSelectedDoneeIndex` 선언 부근 `:190`대 / `boIdentity :247` 선례) — `rcIdentity: RelatedCorpIdentity`; 매출처 유형은 `components/calc/deemed-gift/deemed-form-rows.ts:243` `RcSalesRow.relationType?` |
| ② initial | 같은 파일 INITIAL(`:458` `boIdentity: { ...EMPTY_BO_IDENTITY }` 선례) |
| ③ normalize | 옛 저장 폼에는 없다 → 읽을 때 `rcIdentityOf(raw)`가 빈 값으로 채움(10-4 `boIdentityOf` 방식 — 저장 정규화 불필요) |
| ④ API 변환 | **해당 없음(의도)**: `gift-deemed-api-phase3.ts:401-` `salesPartners`는 행 필드를 **명시적으로 매핑**하므로 `relationType`·사업자번호가 본문에 새지 않는다 [실측: 코드 열람]. 이관 시 `gift-deemed-prefill.ts`가 `rcIdentityCarry(form)`로 표시 전용 항목에 싣고 `withoutRcBesshi`가 계산 요청 본문에서 뗀다 |
| ⑤ UI 위젯 | `related-corp-identity-fields.tsx`(또는 공통 추출) + `related-corp-form.tsx` 매출처 행 select |
| ⑥ 사이드바·요약 | 해당 없음 — 세액·합계에 영향 없는 표시 값(`computeXxxSummary` 불변) |
| ⑦ 결과 카드 | 서식 컴포넌트가 소비(§5) |
| ⑧ validation | 선택 입력이라 차단 없음. 새 ⑧ 규칙 없음 → **⑧↔⑫ 정합 문제 없음**. 단, 만약 «사용자가 입력하면 의미 충돌» 검증(예: 입력 ③≠①±②)을 차단으로 만들면 ⑫와 갈라질 위험이 있어 **안내(비차단)로만** 둔다 |
| ⑨⑩ Zod enum | 해당 없음 — 계산 요청에 없음 |
| ⑪ acquisitionDate fallback | 양도세 전용 — 해당 없음 |
| ⑫ Zod 입력 객체 | `lib/validators/gift-deemed-input-phase3.ts:329`(`salesPartners`) **수정 안 함** — 새 필드가 몸체에 없어야 한다. anchor가 「본문 문자열이 값을 넣어도 같다」(10-4 ID-7)로 보증 |
| ⑬ body spread | 양도세 `callTransferTaxAPI` 전용 — 해당 없음. 증여의제는 `buildDeemedGiftInput` 반환이 몸체 |
| ⑭ Route 매핑 | `app/api/calc/gift-deemed/route.ts` 수정 안 함 |

3중 패턴(mirror-pattern): 입력 fallback이 없다(빈 값 = 빈칸). 파생 기본값은 `enterpriseSize`→법인구분 하나뿐이며 **화면·PDF가 같은 헬퍼**(`rcBeneficiaryKind`)를 호출한다(useEffect→store 미러링 금지 준수: 값은 렌더 시 파생).
자가 점검 grep(구현 후): `rcIdentity|relationType|partnerBizNos`가 `lib/calc/gift-deemed-api*.ts`·`lib/validators/gift-deemed-input*.ts`에 **0건**, E2E 요청 본문 0건.

---

## 9. F. 5단계 PDF

1. **증여세 결과 PDF**: `lib/print/gift-print-sections.ts`에 leaf `filing-form-10-3` 추가(`GiftPrintSectionId` union `:39` 근처 · `group:forms` children `:76` 근처 · label 「별지 제10호의3서식·부표1~5 (§45의3 일감몰아주기)」) → PR-1에서 `SCREEN`, PR-5에서 `SCREEN_PDF`. 가용 id: `gift-available-print-ids.ts:53` 아래에 `items.some(it => it.relatedCorpForm)` 줄. PDF 글루: `gift-besshi-pages.tsx:70` 옆 `rcItems`(`want("filing-form-10-3")` ∩ 항목) → 새 `RcBesshiGiftPdfPages`(10-4 `BoBesshiGiftPdfPages` 호출 `:109-111` 옆). PDF 입력은 `buildGiftPdfInputData`가 `giftItems: estateItems` 전체를 그대로 넘기므로(`inheritance-gift-pdf-input.ts:73`) echo가 이미 도달한다.
2. **증여의제 결과 PDF 버튼**: 정산 PDF 버튼 패턴 재사용 — `RcBesshiPdfButton.tsx`(`dynamic(import("@react-pdf/renderer").PDFDownloadLink, {ssr:false})`, `useMemo` 문서, children `({loading,error,url}) => error ? "⚠ PDF 오류" : loading || !url ? "PDF 생성 중..." : "📄 신고서 PDF"` — **url 준비 전 「생성 중」 필수**, `__tests__/components/pdf-download-link-ready.anchor.test.ts` 가드, 같은 파일의 G-1 목록에 추가). 위치: 서식 카드 머리 `action` 슬롯(10-4 `Shell action`). 파일명: `별지제10호의3_{사업연도 종료일}.pdf`(성명은 파일명에 넣지 않는다 — 개인정보 노출 최소화. 수증자가 여럿이면 `_{n번째}` 접미 제안). **증여의제 화면 PDF는 선택 수증자 1명분**, 증여세 결과 PDF는 이관 1명분.
3. **페이지 구성**(칸 번호 | 구분 | 값 표 — 10-4 PDF 방식, 서식 rowSpan 미재현. 파일 3분할: `GiftRelatedCorpBesshiPdf.tsx`(본표·진입) · `GiftRcSchedulesPdf.tsx`(부표1~3) · `GiftRcSchedule45Pdf.tsx`(부표4·5); 표 조각은 `GiftBoPdfPrimitives.tsx`(`PdfRow`·`PdfGrid`·`pct`·`won`) 재사용):
   - 쪽 1 본표(②~⑯ 인적 + ⑰~㉒ + ㉓~㉝) · 쪽 2 부표1 · (필요 시) 부표2 법인주주별 1쪽 · 부표3 법인주주별 1쪽 · 부표4 [n] 출자관계별 1쪽씩 · 부표5 [n] 출자관계별 1쪽씩(`wrap={false}` 행 + 쪽 넘김 허용).
   - 하단 안내: 입력하지 않은 칸(인적·사업자번호·특수관계유형·부표5 ①②④⑤) 「비워 두었습니다 — 인쇄 후 수기」(10-4 `boPdfBlankNote` 방식).
4. **글리프**: 10-3 부표5 ㊱~㊴·㉠~㉢·ⓐⓑⓒ 등 원문자 — 10-4 계획서 §9는 NanumGothic+IBM Plex Sans KR fallback에 ⓐⓑⓒ·㉠~㉫·㉑~㉞가 있음을 fontkit 실측했다. **㊱~㊴는 이 범위 밖이라 미실측** → V-1: 구현 전 fontkit으로 확인, 없으면 「(36)」 대체 표기.
5. **anchor**: P-1 사례 1 본표 값(㉒ 29,160,000 · ㉚ 2,828,520) · P-2 사례 2 직접/간접 행·계 · P-3 부표4 [1][2][3] 값 · P-4 부표5 마 배당(283,444,137 · 79,598,887) · P-5 parity · P-6 게이트(항목 없음·다른 증여 혼합) · P-7 `renderToBuffer`.

---

## 10. G. 일반 별지 제10호 0원 표 처리

| 안 | 내용 | 평가 |
|---|---|---|
| **(1) 숨김 + 안내** | 이관 항목이 **전부** 일감몰아주기·사업기회(`isAggregationExcludedGift && aggregationExcludedClass === "deemed_profit"`)이면 `filing-form-10` 표·가용 id를 내리고, 자리에 안내 한 줄(「이 계산은 합산배제증여재산(§47①)이라 일반 신고서(별지 제10호)가 아니라 별지 제10호의3·4서식으로 신고합니다 — 별지 제10호는 일반 증여재산분 서식이라 0원입니다」) | **권고**. 근거: ① 실측 0원 12행(§1.4) — 인쇄·PDF에 나가면 «0원 신고서» 오제출 위험 ② 메모리 SSOT(별지10호 = 일반 스트림 서식, 합산배제는 별도 카드) ③ 이미 `aggregationExcludedDetail` 카드(`aggregation-excluded`)가 같은 세액을 보임 |
| (2) 안내만 | 표는 두고 위에 안내 | 0원 서식이 출력 후보로 남음(PDF 선택 목록에 계속 보임) |
| (3) 그대로 | 현행 | 사용자가 0원을 오류로 오해 |

- 구현 위치: `GiftTaxResultView.tsx:234-235`의 `hasFilingFormTable`에 술어 추가 + `gift-available-print-ids.ts:51-52` 같은 술어(둘이 어긋나면 «화면엔 없는데 선택 목록엔 있는» 모순 — 10-4 `gift-available-print-ids` 동기화 원칙). **술어는 `estateItems` 기준**(`result.grossGiftValue`는 합산배제분이 섞인 combined라 일반 스트림 공백 판정에 못 쓴다 — 메모리 H-45~47 근인).
- 범위 주의: 다른 합산배제(§41의3·§41의5 등 class `general`)는 같은 «0원 표» 문제가 있을 수 있으나 그 유형의 신고 서식은 이 계획 범위 밖 → **술어를 `deemed_profit` 한정**으로 둔다(근거 없는 확대 금지).
- 사전증여(`priorGifts`)가 있는 경우 별지10호 ㉓ 가산 행이 0이 아닐 수 있는지 **미확인**(V-3) — 있으면 숨김 대상에서 제외(술어에 `priorGifts.length === 0`).
- PR-0 단독 소형 PR로 §45의4에도 적용(별도 회귀: `__tests__/print/gift-bo-besshi-pdf.anchor.test.tsx` 게이트·E2E `gift-deemed-business-opportunity.spec.ts` 확인).

---

## 11. H. E2E·PR 분할·줄 수

### 11.1 E2E (책자 화면 값 대조)

- 기존 `e2e/gift-deemed-related-corp-booklet-case2.spec.ts`(227줄)는 **건드리지 않고**(입력 흐름·관계별 카드 검증이 이미 촘촘) 새 파일 `e2e/gift-deemed-related-corp-besshi10-3.spec.ts`를 만든다. 입력 헬퍼(`openForm`·`fillShareholders`·`calc`)가 그 파일 내부 함수라 **공용 `_helpers`로 추출 후 두 파일이 공유**하거나 새 파일에 복제(복제 권고 — 변경 반경 최소, 단 줄 수 증가).
- **사례 2**: 증여의제 화면에서 서식 카드 펼침 → `rc103-18-direct` 16,850,400,000 · `rc103-18-indirect` 14,921,100,000 · `rc103-19-direct` 48.78% · `rc103-19-indirect` 42.80% · `rc103-20-direct` 35% · `-indirect` 18% · `rc103-21-direct` 283,444,137 · `-indirect` 79,598,887 · `rc103-22-direct` 2,593,513,863 · `-indirect` 1,058,971,313 · `rc103-22-total` 3,652,485,176, 부표4 [1][2][3] ⑮·⑯ 비율(`rc103-s4-0-15` 79.33% …), 부표5 [1] ㉘ 283,444,137. → 이관 → 증여세 결과: ㉓ 3,652,485,176 · ㉕ 50% · ㉖ 1,366,242,588 · ㉗ 40,987,277 · ㉚ **1,325,255,311**(책자 …310은 1원 차 — 주석으로 사유 명시; V-6).
- **사례 1**: 새 입력 시나리오(㈜서울 중소 · 주주 5 + ㈜강남 20/40 + ㈜동작 10 · 매출처 강남 `sec10_1`·강동 ⑭3호·강서 `sec10_5`·강북 비특수 · 세무조정 후 영업이익 2,500·소득금액 1,800·순세액 340 백만) → 본표 직접 ⑱ 1,296,000,000 · ⑲ 8.33% · ⑳ 27% · ㉒ 29,160,000, 간접 행 **빈칸**, 증여세 결과 ㉚ 2,828,520. (현재 사례 1은 E2E 없음 — grep `2,828,520` e2e/`__tests__` 0건 [실측].)
- 4단계: 입력 → 본표 ②~⑯·부표4 ③ 반영 · **요청 본문에 식별 값 없음** · 5단계: 실제 다운로드 + 파일명(정산 PDF E2E `gift-deemed-business-opportunity.spec.ts:367-371` 방식: href `blob:` 확인 후 클릭).
- 인쇄 E2E는 「전체 선택」 먼저(메모리 `feedback_print_media_needs_section_selection`).

### 11.2 PR 분할·예상 줄 수 (추정 — 10-4 구현 비율 기반, **[확인 필요]**)

| PR | 내용 | 예상 변경 |
|---|---|---|
| PR-0 | §10 0원 표 숨김+안내(§45의4 포함) + §6 순수 이동 분리 2건 | 이동 ±220 · 신규 로직 ~40 · 테스트 ~80 |
| PR-1 | **엔진 echo 소비**(`gift-deemed-rc-besshi.ts`) + 본표 + 부표5 + 두 화면 연결 + EstateItem 필드·이관·몸체 제거 + leaf(SCREEN)·ALL_LEAVES + parity(화면) + E2E 사례 1·2 본표 | 신규 ~1,000 + 테스트 ~500 |
| PR-2 | 부표4(출자관계별 반복·대표증여자·⑪~⑯) | ~250 + 테스트 ~150 |
| PR-3 | 부표1·2·3 | ~600 + 테스트 ~300 |
| PR-4 | 인적사항 카드·특수관계유형·부표5 ①②④⑤ 입력(14지점 표시 전용) | ~500 + 테스트 ~300 |
| PR-5 | PDF(증여세 결과 leaf 승격·증여의제 버튼·페이지 4~5종) | ~900 + 테스트 ~450 |

엔진 echo PR는 엔진 시니어 소관(위 PR-1의 선행) — Do는 시퀀셜(엔진이 타입·헬퍼·anchor 선처리 → UI).

### 11.3 케이스 매트릭스 (UI 분기 전수)

| ID | 경우 | 기대 |
|---|---|---|
| UI-1 | 책자 사례 1(출자관계 1건 표시, 간접 초과 0) | 간접 행 빈칸, 부표 [n] 표기 없음 |
| UI-2 | 책자 사례 2(직접 + 간접 2) | 간접 행 단순평균, 부표4·5 각 3장 |
| UI-3 | 수증자 2명(`rc-donee-selector` 변경) | 서식 카드가 선택 수증자로 바뀜, 이관은 선택 1명 |
| UI-4 | 증여의제 화면 | 세액 칸 ㉓~㉝ 빈칸 + 안내 |
| UI-5 | 증여세 결과, 항목 1건 | ㉓~㉝ 채움 = `aggregationExcludedDetail` 파생 |
| UI-6 | 증여세 결과, §45의4 또는 일반 증여 혼합 | 세액 칸 빈칸 + 안내 |
| UI-7 | 같은 마법사에 §45의3 2건 | 카드 2개, 세액 빈칸 |
| UI-8 | `applied=false`·과세요건 미충족·`beneficiaryExcluded`·`eraBlocked` | 서식 카드 없음(10-4 `result.applied` 조건과 동일) |
| UI-9 | 옛 이력(`relations`·echo 없음) | 카드 없음(Q-10) |
| UI-10 | 마법사에서 금액 수정(staleness) | 세액 칸 빈칸 + 안내(V-10 결정 시) |
| UI-11 | `sec13Excluded` 관계·초과 0 관계 | 부표 생략 + 각주 |
| UI-12 | 4단계 입력 비움/부분 입력 | 빈칸 + 쪽 하단 안내 |
| UI-13 | 인쇄(펼침 접힘 상태) | `hidden print:block`로 자동 펼침 |
| UI-14 | 0원 표 숨김 술어(§10): 합산배제 전부 deemed_profit / 일반 증여 혼합 / 사전증여 있음 | 숨김 / 표시 / 표시 |

---

## 12. 사용자 결정 필요 (Q-n) · 미검증 (V-n)

### Q-n

- **Q-1** 증여의제 화면의 서식 카드 수증자 범위: (a) 기존 수증자 선택을 따름(권고) (b) 카드 안 수증자 탭 (c) 전원 쌓기.
- **Q-2** 일반 별지 제10호 0원 표: (1) 숨김+안내(권고) / (2) 안내만 / (3) 그대로. §45의4에도 적용되는 선행 PR-0.
- **Q-3** ⑪ 법인구분: small→중소·medium→중견 자동, **large는 「일반/상호」 입력(미선택=빈칸)**(권고) vs large=일반 자동(상호출자제한기업집단 지정 여부를 입력받지 않으므로 «자동 안분»과 같은 침묵 가정 위험).
- **Q-4** 부표1 ㉠(최대주주등·관계 「본인/친족/특수관계」·최대주주 ○)와 ④ 사업연도 개시일: 입력 칸을 추가할지(표시 전용 «주주 구분» 선택 + 개시일) vs 지배주주·친족·간접출자법인만 자동 채움하고 나머지는 빈칸.
- **Q-5** 인적사항 입력 재사용: (A) 10-4 컴포넌트에서 공통 추출(권고) / (B) 복사.
- **Q-6(권고만)** 계산 요청 본문에서 echo까지 떼기(권고 예 — 10-4는 identity만 뗌).
- **Q-7** 본표 ⑥ 「○○ 외 ○」: 대표 법인(부표4 ⑨ 최대)과 «외 ○»(⑨>0 법인 수 − 1)를 **어느 출자관계 기준**으로 셀지(책자 사례 2 서식은 `㈜순천` 단일 표기, 현행 작성방법 2는 「외 ○」) — 출자관계마다 ⑨>0 법인 수가 다를 수 있다(사례 2: [1] 4곳, [2]·[3] 3곳). 합집합(전 관계) 권고.
- **Q-8** 표기 자릿수: 책자식 소수 둘째자리 half-up(표시 전용, 정확분수는 title) 권고. 서식에 이미 쓰인 관행(`ratioCell`)과 맞춤.
- **Q-9** 본표 간접 행 «평균»: 책자 사례 2는 관계별 ⑨·초과비율의 **단순평균**(14,921,100,000 · 42.80% — 사례 2 값으로 검증 완료). 법령에 평균 방식 명시 없음 → «책자 방식» 각주 + 원 미만 처리(절사) 확정 필요(V-5).
- **Q-10** 한계보유비율 차감으로 초과분 0인 출자관계의 부표 생략(책자 사례 1 방식) · 옛 이력(echo 없음)의 카드 숨김 vs 「다시 계산」 안내.

### V-n (미검증 — 구현 전 probe 필요)

- **V-1** 부표5 ㊱~㊴ 글리프가 PDF 번들 폰트(NanumGothic·IBM Plex Sans KR)에 있는지(10-4는 ⓐⓑⓒ·㉠~㉫·㉑~㉞만 실측) — fontkit.
- **V-2** `formula-fraction-render-path` 축 C가 10-3 원문 라벨 `/`를 변환 대상으로 판정하는 항목 — 구현 후 테스트 실행으로 확인·등록. `literal-division-render`는 원문 `÷` 없음.
- **V-3** 합산배제(deemed_profit)만 있는데 사전증여(`priorGifts`)가 있는 경우 별지10호 행이 여전히 전부 0인지(§10 술어에 `priorGifts` 조건을 넣을지).
- **V-4** 책자 사례 1 입력으로 엔진이 만드는 출자관계 수(㈜강남 경유 7%가 초과 0이라 책자가 부표를 안 그린 것과 일치하는지) — 엔진 echo anchor 후 확인.
- **V-5** 간접 평균 대상 집합(`sec13Excluded` 제외·초과 0 제외 여부)과 «원 미만 처리»·비율 평균 방식을 책자 사례 2 값으로 역검증(14,921,100,000 = (14,726,400,000 + 15,115,800,000)/2는 **산술 확인**, 비율은 (42.12+43.48)/2 = 42.80 — 정확분수 평균과 표기 반올림 평균이 갈리는 입력 존재 여부 미확인).
- **V-6** 책자 사례 2 ㉚ 1원 차 사유(공제 반올림 추정) — 엔진 공제는 `applyRate` 절사(40,987,277)이고 책자 ㉗은 40,987,277로 같다. ㉚만 …310. anchor 1원 tolerance 정책 적용 여부 사용자 확인.
- **V-7** `formatRatioPct`(BigInt half-up)와 책자 표기가 모든 책자 사례 값에서 일치하는지(예: 6.3567→6.36, 40.3083→40.31, 58.3333→58.33, 8.3333→8.33). 기존 `ratioCell`(float `toFixed`)의 경계 오차 가능성.
- **V-8** 부표3 3번(간접출자법인 판단 ⑲~㉒)을 레이어(수혜법인 주주·2차·3차·4차) × ○/×로 그릴 때 `sec18Classification`(`clauses`·`counted`)만으로 충분한지 — 엔진 echo 설계 의존.
- **V-9** 부표4 ① 표 서식 고정 행 수(원문 HTML 목측 약 30행)·본표 「계」 행의 값 위치(원문 HTML은 colspan 5 + 3) — 구현 시 원문 재계수.
- **V-10** staleness 가드 도입(마법사 금액 수정 시 서식 세액 칸) — 10-4에는 없음. 사용자 확인.
- **V-11** 서식 원문의 영 §34의3 항 번호(부표4 작성방법 4 「제8항·제12항」, 부표3 「제16항」)와 엔진·책자 사례 2 서술(「제14항」·「제18항」)이 어긋남 — 엔진 상수는 ⑩·⑭·⑱(`legal-codes/inheritance-gift.ts:491-503`). UI는 항 번호를 새로 인용하지 않고 «호»만 적는다. 현행 항 번호 확인은 `npm run verify:legal`·KoreanLaw MCP — **확인 필요**.
- **V-12** `sec10_5_2`·`sec10_5_3`(국외용역·영세율)이 부표4 ⑧ 사유에서 「5의2호」「5의3호」로 적히는지(현행 영 §34의3 호 번호 확인 필요).
- **V-13** 증여의제 화면의 `giftDate` 미입력 시 ⑰ 증여일(`appliedLawDate` 선택 필드)이 비는 경우 서식 카드 처리(⑧에서 이미 필수로 막히는지 확인 필요).

---

## 13. 이 문서의 검증 한계

- 코드는 읽기·probe만 했다. probe 2건(`calcGiftTax` 합산배제 단독 — 0원 표·세액 값)은 이 문서에 값만 남기고 파일은 삭제했다(`__tests__/zz/`의 다른 probe는 엔진 시니어 것이라 건드리지 않음).
- 줄 수·파일 분할·PR 크기는 10-4 구현 비율 기반 **추정**이다.
- 엔진 echo 필드는 요구만 적었고 타입 설계·가용성은 엔진 시니어 문서가 정본.
