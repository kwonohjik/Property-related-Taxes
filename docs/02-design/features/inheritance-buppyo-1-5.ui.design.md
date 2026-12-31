# 상속세 신고서 별지 제9호서식 부표 1·부표 5 — UI 설계

- 작성: 2026-12-26. 단계: 설계(소스 수정 없음).
- 사용자 결정(2026-12-26): 부표 1(상속세과세가액계산명세서)과 부표 5(영리법인 상속세 면제 및 납부 명세서)를 새로 만든다.
- 서식 원문: KoreanLaw MCP `get_annexes`(시행규칙, 서식). 부표 1 <개정 2025. 3. 21.>, 부표 5 <개정 2020. 3. 13.>. 시행규칙 현행 MST 284609(2026-03-20 시행).
- 줄 번호 기준: 금액 6건 작업의 미커밋 변경이 있는 작업 트리(2026-12-26). 그 작업이 머지된 뒤 다시 확인한다.
- 반증 검토(2026-12-26): 합계 등식을 throwaway probe로 실측(probe 삭제). 부표 5 ↔ 별지9호 영리법인 블록은 일치, 부표 1은 4.1 표의 조건에서만 일치한다.
- 현재 상태: 부표 1은 화면·PDF 어디에도 없다. 부표 5는 화면(`components/calc/results/CorporateExemptionSection.tsx:164-288`)에만 있다. 부표 3의2는 화면·PDF 모두 없다(`components lib app` grep 0건) — 따라 할 구조는 부표 2·3·4다.

## 0. 원칙

- 금액은 다시 계산하지 않는다. 엔진 결과와 기존 서식 빌더 값을 옮기고, 합산만 한다.
- 원천이 없는 칸은 빈칸(인쇄 후 손기재). 자동 안분·추정 코드를 넣지 않는다.
- 서식 표에는 항목명과 값만 둔다. 설명은 「신고서 항목 주석」(`components/calc/results/shared/FilingAnnotationList.tsx`).
- `useEffect` → store 미러링 없음. 빌더는 순수 함수, 화면은 `useMemo`.
- 권장안(6절)대로면 엔진·폼 상태·API 변환은 바뀌지 않는다. Q4 권장안만 ⑧ validate와 ⑫ API 검증을 건드린다.

---

## 1. 서식 칸 표

### 1.1 부표 1 「가. 상속받은 총재산명세」

행은 세 묶음이다. (1) 상속재산(`result.valuationResults` 1건당), (2) 추정상속재산(구분별), (3) 가산 증여재산(합산 기간 안의 사전증여 1건당). 서식의 빈 줄은 5줄이며 넘으면 늘린다.

| 칸 | 상속재산 행 | 추정상속 행 | 사전증여 행 | 새 입력 |
|---|---|---|---|---|
| ① 재산구분코드 | A11(상속인) / A12(상속인 외). 2.3절 | A13 | `inferPropertyKindCode` → A21~A24 | 없음 |
| ② 재산종류코드 | `toEstateItemTypeCode(category)`. 주택·상업용 건물은 빈칸(Q5) | 빈칸 | `toPriorGiftPropertyTypeCode` | 03·04·06·08·14는 원천 없음 |
| ③ 국외자산 여부·국가명 | 빈칸(`[ ]여 [ ]부`) | 빈칸 | 빈칸 | 원천 없음 |
| ③ 소재지·법인명 | 부동산: `estateAddress`(도로명 우선, 없으면 지번) + 동·호(없으면 상세). 그 밖: `companyName` → `name` → 분류 한글명 | 구분명 | `propertyLocation` → `propertyName` → 「사전증여 (날짜)」(부표 2와 같은 함수) | 없음 |
| ④ 사업자번호·계좌·지분 | 비상장 정식평가의 `unlistedStockValuationV2.businessRegistrationNumber`만. 그 밖 빈칸 | 빈칸 | 빈칸 | 상장법인 번호·계좌·부동산 지분은 원천 없음 |
| ⑤ 수량(면적) | 2.4절 | 빈칸 | 빈칸 | 없음 |
| ⑥ 단가 | 상장: `vr.listedStockClosingAvg`(`inheritance-gift-estate.types.ts:1018`, 할증 전). 그 밖 빈칸 | 빈칸 | 빈칸 | 없음 |
| ⑦ 평가가액 | `vr.valuatedAmount` 또는 입력한 협의분할액 | `items[].addedAmount` | `gift.giftAmount` | 없음 |
| ⑧ 평가기준코드 | `toEstateItemValuationMethodCode(item, vr)` | 빈칸 | 빈칸 | 03·04·07은 원천 없음 |
| ⑨ 계 | ⑦ 합계만 적는다. ④⑤⑥⑧ 칸은 비운다 | | | |

- ② 주의: `toEstateItemTypeCode`는 주택을 05(공동주택), 상업용 건물을 07(일반건물)로 고정한다(`inheritance-filing-form-helpers.ts:120-137`). 앱의 「주택」은 단독주택(04)을 포함하고(`estate-category-meta.ts:8`), 상업용 건물은 일괄고시 오피스텔·상가(06 후보)를 포함한다(`EstateBodySupplementaryValuation.tsx:46-58`). 이 구분은 재산 항목에 저장되지 않는다. 사전증여 행은 재산종류를 고르는 칸이 있어 구분된다.
- 추정상속 행은 `presumedInheritanceDetail.items` 중 `addedAmount > 0`인 구분마다 1행.
- 비과세·불산입 코드(B11~B22) 행은 만들지 않는다(Q2). 예외: 구 §12 2호 문화재(2022.12.31. 이전 개시)는 재산 자체에서 파생되고 전액 비과세이므로(`inheritance-legacy-cultural-nontaxable.ts`, ruleId `inh_legacy_cultural_designated:<재산 id>`) 그 재산 행의 ①을 B13으로 적는다.
- ⑨에 어떤 행을 넣는지는 작성방법에 정의가 없다(확인 필요). 적용안: 표의 모든 행 = ⑫ + ㉕.

### 1.2 부표 1 「나. 상속세 과세가액 계산」

| 칸 | 값 | 원천 |
|---|---|---|
| ⑩ 상속재산가액 | `result.grossEstateValue` (§8~§10 포함, 증여 제외 — 작성방법 7) | `inheritance-tax-estate-steps.ts:66` |
| ⑪ 처분재산등 산입액 | `result.presumedInheritanceDetail?.total ?? 0` (= 부표 4 「다.」, 작성방법 8) | 엔진 echo |
| ⑫ 합계 | ⑩+⑪ | |
| ⑬ 비과세 계 | ⑭+⑮+⑯ | |
| ⑭ 금양임야 등 | `inh_forest_burial`·`inh_grave_land`·`inh_ritual_items` 인정액 | `exemptionDetail.itemResults[].exemptAmount` |
| ⑮ 공공단체 유증 | `inh_state_bequest` | 같음 |
| ⑯ 기타 | 그 밖의 `non_taxable` (이재구호·정당 유증·구 문화재) | 같음 |
| ⑰ 불산입 계 | ⑱+⑲+⑳ | |
| ⑱ 공익법인 | `inh_public_interest` | 같음 |
| ⑲ 공익신탁 | `inh_public_trust` | 같음 |
| ⑳ 기타 | 그 밖의 `not_included` (현재 해당 항목 없음) | 같음 |
| ㉑ 공제 계 | ㉒+㉓+㉔ | = `result.deductedBeforeAggregation` |
| ㉒ 공과금 | `buildBuppyo3Data(...).utilityTotal` | 작성방법 9 |
| ㉓ 장례비용 | `...funeralTotal` | 같음 |
| ㉔ 채무 | `...debtTotal` (담보채무 자동공제 포함) | 같음 |
| ㉕ 증여 계 | `result.priorGiftAggregated` | |
| ㉖ §13 | 특례 아닌 증여 합 | `isWithin13Cutoff` 통과분 |
| ㉗ 조특 §30의5 | `specialTreatmentType === "startup"` 합 | 같음 |
| ㉘ 조특 §30의6 | `specialTreatmentType === "family_business"` 합 | 같음 |
| ㉙ 과세가액 | `result.taxableEstateValue` (= 본체 ⑱, `filing-form-9-data.ts:171`) | |

- 입력 칸은 없다. 0은 본체 서식과 같은 「—」 표시, ⑫·㉙는 0도 금액으로 적는다.
- 기본 입력(협의분할 끔)의 「공과금+채무」 한 금액은 부표 3과 같이 ㉔에 싣고 ㉒는 비운 뒤 주석을 단다(`deduction-besshi-data.ts`의 `combinedDebtUtilityRow`).
- ㉗·㉘은 수증자가 다르면 동시에 값이 생긴다. 서식의 「㉖+㉗ 또는 ㉖+㉘」은 1인 기준으로 읽고 ㉕는 세 칸의 합으로 둔다.

### 1.3 부표 5 (영리법인 1곳당 1장 — 작성방법 1)

장이 생기는 조건: `result.corporateExemption.perCorporateBreakdown`에 항목이 있을 때. 유증분 면제세액이 0보다 큰 영리법인만 들어간다(`inheritance-corporate-exemption-step.ts`의 `mergeCorporateBequestExemption`). 사전증여(§28)만 있는 법인은 장이 없다.

| 칸 | 원천 | 비어 있을 때 | 새 입력 |
|---|---|---|---|
| ① 법인명 | `heir.name` | 빈칸 | 없음(선택 입력) |
| ② 사업자등록번호 | `heir.businessRegistrationNumber` | 빈칸 | 없음 |
| ③ 사업장 소재지 | `heir.businessAddress` | 빈칸 | 없음 |
| ④ 유증 등 재산가액 | `detail.inheritedAmount` | — | 없음 |
| ⑤ 면제세액 | `detail.exemptionAmount` | — | 없음 |
| ⑥ ④×10% | `detail.tenPercentBaseline` | — | 없음 |
| ⑦ 구분 | `SHAREHOLDER_RELATION_LABEL[sh.relation]` | 빈칸 | 없음 |
| ⑧ 성명 | `sh.heirRef`가 있으면 그 상속인의 이름만, 없으면 `sh.name` | 빈칸 | 없음 |
| ⑨ 주민등록번호 | `sh.heirRef`가 있으면 그 상속인의 번호만, 없으면 `sh.residentNumber` | 빈칸 | 없음 |
| ⑩ 지분율 | `payment.shareRatio` — 입력 자릿수 그대로(소수 6자리까지, 끝 0 제거) | — | 없음 |
| ⑪ 면제분 납부세액 | `payment.paymentAmount` | — | 없음 |
| 계 | Σ⑩, Σ⑪ | 주주가 없으면 빈칸·0 | 없음 |

- 주주 줄은 서식대로 5줄, 6명 이상이면 늘린다.
- ⑦은 4종을 유지한다. 현행 법 §3의2②(시행 2026-01-02, <개정 2025.12.23>)와 상증령 §3②(MST 290845)가 「상속인, 상속인의 배우자, 상속인의 직계비속 또는 그 직계비속의 배우자」다. 2020년 개정 서식의 작성방법 4는 2종 문구라 다르다(주석에 적는다). 시기별 납부의무자는 `CORPORATE_SHAREHOLDER_ERAS`(`inheritance-corporate-shareholder-era.ts:47`)를 그대로 쓴다.

현재 화면 표와 서식의 차이(이번에 함께 해소):

| 차이 | 위치(`CorporateExemptionSection.tsx`) |
|---|---|
| 법인 2곳 이상을 한 표에 합치고 서식에 없는 「합계」 행·「법인명」 열을 둠 | `:205-249`, `:266`, `:304-355` |
| 가. 표가 6열 한 줄(서식은 2단) · ④⑤⑥ 문구 축약 · ⑪ 머리글에 `[(⑤-⑥)×⑩]` 없음 | `:183-200`, `:275-277` |
| 나. 표에 「계」 행 없음 | `:263-283` |
| 표 본문에 설명 문장, 빈 값 「—」 | `:212-217`, `:309-321` |
| ⑩을 `toFixed(2)`로 잘라 ⑪ 검산 불가 | `:347` |
| 연결 상속인 이름이 없으면 옛 스냅샷(관계명)이 ⑧에 나올 수 있음(코드 확인, 화면 실측 안 함) | `:329-331` |

---

## 2. 데이터 mediator

### 2.1 `lib/calc/besshi-buppyo-1-data.ts` (신규)

```ts
export function buildBuppyo1Data(p: {
  result: InheritanceTaxResult;
  heirs: Heir[];
  estateItems: EstateItem[];      // estateItems + stockItems, resolveActiveUnlistedValuation 적용 후
  priorGifts: PriorGift[];
  debtItems?: DebtItem[];
  legacyFuneralDebt?: LegacyFuneralDebtInput;
  deathDate?: string;             // 없으면 result.appliedLawDate
}): Buppyo1Data | null;           // heirAllocationResult 없음 또는 heirs 0명 → null (별지 9호와 같은 조건)

export interface Buppyo1Data {
  rows: Buppyo1ItemRow[];         // 가. 행
  rowsTotal: number;              // ⑨
  b: Record<"10" | "11" | /* … */ "29", number>; // 나.
  notes: string[];                // 신고서 항목 주석
}
```

비과세 인정액은 `result.exemptionDetail.itemResults`만 읽는다(구 문화재가 이미 합쳐져 있어 `exemptions` 입력은 필요 없다).

### 2.2 같은 숫자는 같은 함수에서

| 값 | 단일 출처 | 필요한 수정 |
|---|---|---|
| ⑬~⑳ 분류 | 부표 2 `resolveExemptField`(`besshi-buppyo-2-data.ts:76-94`) | `export`만 추가 |
| 분류 한글명 | 부표 2 `CATEGORY_LABEL_KO`·`estateLocationOrName`(`:47`, `:166`) | `export`만 추가 |
| 사전증여 표시명 | 부표 2의 인라인 식(`:371-374`) | 함수로 빼서 `export` (동작 불변) |
| 재산·평가 코드 | `inheritance-filing-form-helpers.ts` 4개 함수 | 없음 |
| ㉒~㉔ | `buildBuppyo3Data` 호출 | 없음 |
| ⑪ · ㉙ · ㉕ · ⑩ | 엔진 결과 필드 | 없음 |

부표 2의 `export` 추가 외에는 부표 2·3·4 동작을 바꾸지 않는다.

### 2.3 상속재산 행의 A11·A12 (자동 안분 없음)

`statutoryHeirIds(heirs)`(상속포기자 포함)에 있으면 상속인.

1. 협의분할 미입력: 1행, ①=A11, ⑦=`vr.valuatedAmount`. (엔진은 법정상속분으로 상속인에게 배부한다. 행을 나누지는 않는다.)
2. 받은 사람이 한쪽뿐: 1행, 그 코드, ⑦=`vr.valuatedAmount`.
3. 양쪽: 2행(A11·A12), ⑦=입력한 배분액의 묶음 합. ⑧(`validateEstateItemAllocations`, `inheritance-validate-items.ts:232-250`)이 배분 합 = 평가액을 강제하므로 두 행 합은 평가액이다.
4. 양쪽인데 배분 합 ≠ 평가액(화면 검증을 거치지 않은 입력): 1행, ① 빈칸, ⑦=평가액, 주석.

이 규칙으로 Σ(상속재산 행 ⑦) = ⑩이 항상 성립한다.

### 2.4 ⑤ 수량(면적)

- 1행 재산: `areaSqm` → 배분 면적 합(모든 배분에 `areaM2`가 입력된 경우만) → 상장 `listedStockShares` → 비상장 `extractShares(item)` → `quantityCount` → `cryptoQuantity` → 빈칸. 0은 빈칸.
- 2행으로 나뉜 재산: 그 묶음의 배분 모두에 `areaM2`가 있으면 그 합, 아니면 빈칸. 전체 수량을 비율로 나누지 않는다.

### 2.5 부표 1 「신고서 항목 주석」

| 조건 | 내용 |
|---|---|
| ㉙ ≠ ⑫−(⑬+⑰+㉑)+㉕ (차이 N원) | 원인별로 적는다. (a) `debtExcessDisregarded > 0`(2000.1.1. 이후 개시): 장례비·채무 등이 상속재산을 넘는 금액은 없는 것으로 본다. 근거 문구는 `inheritance-tax-estate-steps.ts`의 2013년 전후 분기를 따른다. (b) 1999.12.31. 이전 개시: 엔진이 0 미만을 0으로 하며 `debtExcessDisregarded`는 0이다(`inheritance-debt-excess.ts`). (a)의 조건만 보면 주석이 빠진다. (c) 비과세 인정액 합이 상속재산보다 큼(Q4) |
| 부표 3 `combinedDebtUtilityRow` | 공과금과 채무를 합쳐 입력해 ㉔에 적었다. 구분은 손으로 |
| `deductionLimitDetail.legateeAmountNonHeir` > A12 행 합 | 금액만 입력한 상속인 외 유증은 가. 표의 A12로 구분되지 않았다 |
| 비과세·불산입이 있음 | 해당 재산은 가. 표에 일반 코드로 적혀 있고 금액은 ⑬~⑳에만 반영했다 |
| 항상 | 국외자산 여부·국가명, 지분·계좌번호 등은 입력받지 않는다. 인쇄 후 작성 |

### 2.6 `lib/calc/besshi-buppyo-5-data.ts` (신규)

```ts
export function buildBuppyo5Data(
  result: InheritanceTaxResult,
  heirs: Heir[],
): { sheets: Buppyo5Sheet[]; notes: string[] } | null;   // perCorporateBreakdown 0건 → null
// Buppyo5Sheet: { corporateId, name, bizNo, address, value, exempted, tenPercent,
//                 rows: { relation, name, residentNumber, ratioText, payment }[], ratioTotalText, paymentTotal }
```

- 금액은 `perCorporateBreakdown` 그대로. 주주 정보는 `heirs[].shareholders`를 `shareholderId`로 찾는다.
- Σ⑩은 부동소수 합을 6자리로 정리해 표시한다.
- 주석: 주주 0명(2013.12.31. 이전 개시는 납부의무 없음 / 그 밖은 미입력), 부담부 유증(`perHeir[id].debtShare > 0`)의 ④는 총액 기준이며 확인 필요, `shareholderFormulaGapWarning`(`:167`), ⑦ 4종과 서식 작성방법의 문구 차이.

---

## 3. 배선

### 3.1 화면

- 부표 1: `InheritanceTaxResultView.tsx`의 `filing-form-9` PrintSection(`:323`) 바로 뒤, 부표 2 앞.
- 부표 5: `besshi-buppyo-4` PrintSection(`:371`) 바로 뒤.
- 두 섹션은 부표 4 구조를 따른다: 제목 줄 + PDF 버튼 + 펼침 토글, 접혀 있어도 인쇄(`hidden print:block`), 버튼은 `print:hidden`. testid는 `bp1-`, `bp5-`(`buppyo1-`은 증여세가 사용 중).
- 부표 1: 가. 표는 열 10개(①②③④⑤⑥⑦⑧ 중 ③이 국외자산 여부·국가명·소재지 3칸, 부표 2 「나」와 같은 열 수)라 `PRINT_LANDSCAPE_SHEET`. 원본 용지 표기는 210mm×297mm(세로)지만 같은 열 구성의 부표 2가 가로다(`InheritanceBuppyo2PdfDocument.tsx:305`). 나. 표는 서식 원문대로 묶음·번호·항목·금액 4열(묶음 칸 rowSpan, ㉙ 줄은 앞 3칸 병합)로 직접 그린다 — `BesshiColumn`은 묶음 칸을 표현하지 못해 쓰지 않는다(구현 시 정정).
- 부표 1 긴 목록: 표 하나 + thead 반복, `tr print:break-inside-avoid`. 부표 2의 「2쪽 분리」 방식은 쓰지 않는다(7절).
- 부표 5: A4 세로, 법인마다 `print:break-before-page`. 가. 2단 블록, 나. 5열 + 「계」 행.
- `CorporateExemptionSection.tsx`: `:164-358`의 부표 5 표를 제거하고 §28·§3의2② 산출 요약만 남긴다(헤더 부제의 서식 언급은 유지).
- `InheritanceFilingFormTable.tsx:97`의 「영리법인은 부표 5 별도 양식」 삭제(리뷰 N-66 — 사전증여 영리법인은 부표 5 대상이 아니다).

### 3.2 선택 출력

| 지점 | 변경 |
|---|---|
| `lib/print/inheritance-print-sections.ts` union(`:36-41`)·`group:forms`(`:66-77`) | `besshi-buppyo-1`을 `filing-form-9` 뒤에, `besshi-buppyo-5`를 `besshi-buppyo-4` 뒤에. 둘 다 `SCREEN_PDF`. 라벨 「별지 제9호서식 부표1 (상속세과세가액)」, 「별지 제9호서식 부표5 (영리법인 면제·납부)」 |
| `useInheritanceResultDerived.ts`(`:108-118`) | 부표 1: `hasAlloc`. 부표 5: `buildBuppyo5Data(...) !== null` |

기존 `corporate-exemption`에 PDF 채널을 붙이지 않고 새 항목을 두는 이유: 그 항목은 사전증여만 있어도 켜져서, 골라도 PDF에 아무것도 안 나오는 경우가 생긴다.

### 3.3 PDF·통합 PDF

- `lib/pdf/inheritance-besshi-pages.tsx`: `want("besshi-buppyo-1")`·`want("besshi-buppyo-5")` 추가. 렌더 순서(`:147-155`)는 9호, 부표1, 2, 3, 4, 5, 상장, 비상장.
- 입력은 이미 모두 있다(`heirs`, 합성 `estateItems`, `priorGifts`, `debtItems`, `legacyFuneralDebt`, `deathDate`). `inheritance-gift-pdf-input.ts`·`ResultPdfDocument.tsx` 수정 없음.
- 부표 1 PDF: A4 가로, 머리글 `fixed wrap={false}`, 행 `wrap={false}`, 나. 표는 통째로 `wrap={false}`.
- 부표 5 PDF: A4 세로, 법인당 `Page` 1개.
- 화면과 PDF는 같은 빌더와 같은 열·문구 상수 파일을 쓴다.
- 이력에서 다시 열면 입력만 복원하고 재계산하므로(`lib/calc/history-resume-entry.ts:73-77`) 저장 데이터 이관은 없다.

### 3.4 파일 목록 (800줄 정책)

| 신규 | 예상 줄 |
|---|---|
| `lib/calc/besshi-buppyo-1-data.ts` | 250 |
| `lib/calc/besshi-buppyo-5-data.ts` | 120 |
| `components/calc/inheritance/besshi-buppyo-1/{BesshiBuppyo1Section,Buppyo1GaTable,Buppyo1PdfDownloadButton}.tsx`, `besshi-buppyo-1-table.ts`, `index.ts` | 각 150 이하 |
| `components/calc/inheritance/besshi-buppyo-5/{BesshiBuppyo5Section,Buppyo5Sheet,Buppyo5PdfDownloadButton}.tsx`, `besshi-buppyo-5-table.ts`, `index.ts` | 각 150 이하 |
| `lib/pdf/InheritanceBuppyo1PdfDocument.tsx` | 200 |
| `lib/pdf/InheritanceBuppyo5PdfDocument.tsx` | 150 |

| 수정 | 현재 줄 수 → 예상 |
|---|---|
| `components/calc/results/InheritanceTaxResultView.tsx` | 600 → 625 |
| `components/calc/results/useInheritanceResultDerived.ts` | 187 → 191 |
| `lib/print/inheritance-print-sections.ts` | 174 → 178 |
| `lib/pdf/inheritance-besshi-pages.tsx` | 159 → 180 |
| `lib/calc/besshi-buppyo-2-data.ts` | 411 → 420 |
| `components/calc/results/CorporateExemptionSection.tsx` | 358 → 170 |
| `components/calc/results/InheritanceFilingFormTable.tsx` | 279 (문구 1줄) |
| `__tests__/print/inheritance-print-sections.test.ts` | leaf·PDF leaf 목록 |
| `__tests__/components/calc/results/corporate-exemption-section.test.tsx` | 표 이동 반영 |
| `e2e/inheritance-corporate-exemption-filing-credit.spec.ts` | `:131`의 「부표 5 제목 0건」은 문구가 사라지면 항상 통과한다. `bp5-root` 0건으로 바꾼다 |
| (Q4 권장안) `lib/calc/inheritance-validate.ts`, `lib/validators/` 상속세 refine | 비과세 인정액 합 > 재산 평가액 합 차단, 두 곳이 같은 헬퍼 |

---

## 4. 검증

### 4.1 합계 등식 anchor (`__tests__/calc/besshi-buppyo-1-5.anchor.test.ts`)

| # | 등식 |
|---|---|
| A1 | 부표1 ㉙ = `taxableEstateValue` = 별지9호 ⑱ |
| A2 | ⑩ = Σ(A11·A12·B13 행 ⑦), ⑪ = Σ(A13 행 ⑦) = 부표4 `total`, ⑫ = ⑩+⑪ |
| A3 | ⑨ = Σ행 = ⑫+㉕ |
| A4 | ㉕ = ㉖+㉗+㉘ = Σ(A21~A24 행) |
| A5 | ㉒·㉓·㉔ = 부표3 ⑫·⑰·⑦, ㉑ = `deductedBeforeAggregation` |
| A6 | ⑬+⑰ = `exemptAmount` |
| A7 | 2000.1.1. 이후: ㉙ − (⑫−(⑬+⑰+㉑)+㉕) = (비과세 항목 인정액 합 − `exemptAmount`) + `debtExcessDisregarded`. 통상은 0. 1999.12.31. 이전: ㉙ = max(0, 칸 산식) |
| A8 | 영리법인·수유자 몫이 없고, 모두 협의분할했고, **모든 사전증여의 수증자(`doneeId`)가 상속인**인 경우: Σ부표2 ⑲~㉔ = ⑭~⑳, Σ부표2 ㉕~㉗ = ㉖~㉘ |
| A9 | Σ부표5 ④·⑤·⑪ = 별지9호 「유증 등 재산가액」·「면제세액」(㉟)·㊱ |
| A10 | 장마다 ⑥ = floor(④×10%), ⑪ = floor(max(0, ⑤−⑥)×⑩) |

고정값(2026-12-26 probe, 개시일 2026-03-10, 배우자·자녀 1명 기준, probe는 삭제):

| 사례 | 값 |
|---|---|
| 채무 초과: 재산 3억, 채무 5억, 상속인 사전증여 8억 | ㉑ 505,000,000 · ㉙ 800,000,000 · 초과 205,000,000 |
| 증여: 비상속인 7천만(2025) + 상속인 9천만(2010) + 창업자금 10억(2010) | ㉕ 1,070,000,000 (9천만은 기간 경과 제외) |
| 비거주자: 공과금 300만·장례 900만·사채 2천만 | ㉒ 3,000,000 · ㉓ 0 · ㉔ 0 |
| 영리법인: 재산 30억 중 20억 유증, **나머지 10억은 자녀에게 협의분할**, 주주 없음 | ④ 2,000,000,000 · ⑤ 426,951,301 · ⑥ 200,000,000 (나머지를 배우자에게 주면 ⑤ 427,093,760, 배분하지 않으면 427,378,965) |
| 영리법인 2곳(10억·5억) + 사전증여만 있는 법인 1곳, 재산 30억 | 장 2개 · Σ④ 1,500,000,000 · Σ⑤ 354,236,157(= ㉟) · Σ⑪ 60,513,810(= ㊱) |
| 비과세 초과: 재산 1억, 국가 유증 5억 | ⑬ 500,000,000 · `exemptAmount` 100,000,000 · 칸 산식 −405,000,000 · ㉙ 0 |
| 구 문화재 + 국가 유증(2022-05-01): 재산 1억(지정문화재), 국가 유증 1억 | `exemptAmount` 200,000,000 > ⑩ 100,000,000 (구 문화재는 상한 적용 뒤에 더한다) · ㉙ 0 |
| 2000년 전(1999-05-01): 재산 1억, 사채 10억, 상속인 사전증여 1억 | ㉑ 1,005,000,000 · 칸 산식 −805,000,000 · ㉙ 0 · `debtExcessDisregarded` 0 |
| A8 반례: 위 「증여」 사례 | 부표1 ㉕ 1,070,000,000 ≠ Σ부표2 ㉕~㉗ 1,000,000,000 (수증자 없는 비상속인 7천만) |

「증여」 사례를 화면 입력으로 재현할 때는 수증자를 고르지 않은 행에 「수증인과의 관계」(비친족)를 골라야 검증을 통과한다.

추가 단위 anchor: A11/A12 분리와 ⑤ 빈칸, 구 문화재 B13, 지분율 33.333% 표시, 법인 2곳 = 2장.

### 4.2 화면·PDF·E2E

- 컴포넌트: `__tests__/print/besshi-buppyo-1-view-pdf.anchor.test.tsx`, `...-5-...`(부표 4 테스트를 본으로 — 화면 칸 값, 선택 출력 조건 = 렌더 조건, PDF 텍스트·쪽수, 90행에서 모든 쪽에 열 머리글).
- E2E `e2e/inheritance-besshi-buppyo-1.spec.ts`: 입력 → 계산 → 부표1 표시, ㉙ = 별지9호 ⑱, 선택 출력 인쇄, PDF 다운로드.
- E2E `e2e/inheritance-besshi-buppyo-5.spec.ts`: 영리법인 2곳 → 2장, 「계」 행, 선택 출력.
- 기존 수정: `inheritance-corporate-exemption-filing-credit.spec.ts`(CE-2), `selective-print.spec.ts` 영향 확인.
- PDF 다운로드 E2E는 `test.use({ extraHTTPHeaders: {} })`(우회 헤더가 글꼴 CDN 요청을 막는 기존 함정).
- 브라우저 인쇄의 thead 반복·가로 쪽은 E2E 또는 수동으로 확인하고, 못 하면 미수행으로 적는다.

---

## 5. 구현 순서

선행: 진행 중인 금액 6건 작업이 머지된 뒤 시작한다(`filing-form-9-data.ts` 등이 겹친다). 부표 5는 6절 답과 무관하게 먼저 낼 수 있어 PR을 나눈다.

**PR 1 — 부표 5**
1. anchor A9·A10 작성 → `besshi-buppyo-5-data.ts`
2. 화면 컴포넌트, `CorporateExemptionSection` 축소, leaf·derived, N-66 문구
3. PDF 문서, 통합 PDF 배선
4. 테스트·E2E

**PR 2 — 부표 1** (Q1~Q5 확정 후)
1. anchor A1~A8 → 부표 2 `export` 추가 → `besshi-buppyo-1-data.ts`
2. (Q4 권장안) validate·API 검증 + 테스트
3. 화면, leaf·derived
4. PDF, 통합 PDF
5. 테스트·E2E

각 PR: `npx tsc --noEmit`, `npm run test:inheritance`, `ui-engine-sync-checker`.

---

## 6. 사용자 결정 (2026-12-26 — Q1~Q5 모두 권장안)

| 질문 | 결정 |
|---|---|
| Q1 | 앱이 받지 않는 칸은 빈칸. 새 입력 없음 |
| Q2 | 비과세는 재산 목록에 표시하지 않고 계산표(⑬~⑳)에만 |
| Q3 | 빚·장례비는 실제 금액, ㉙는 올바른 과세가액. 차이는 서식 밖 「신고서 항목 주석」 |
| Q4 | 비과세·불산입 인정액 합(구 문화재 포함) > ⑩이면 계산 전에 오류. ⑧·⑫·단계 진행이 `exemptionOverEstateIssue`(`lib/calc/inheritance-validate-exemption.ts`)를 같이 쓴다. 엔진 계산은 바꾸지 않는다 — §4.1의 「비과세 초과」·「구 문화재 + 국가 유증」 고정값은 화면·API에서는 차단되는 입력이다 |
| Q5 | 주택·상업용 건물 행의 재산종류 번호는 빈칸(주석 1줄). 부표 2는 바꾸지 않는다 |

아래는 결정 전 질문 원문이다.

**Q1. 지금 앱이 받지 않는 칸(해외 재산 여부·나라 이름, 부동산에서 돌아가신 분의 지분, 계좌번호, 상장회사 사업자번호, 일부 재산종류·평가근거)**
- (권장) 비워 두고 출력 후 손으로 적는다. 화면 작업만.
- 입력 칸을 새로 만든다. 재산 입력 화면·저장·검증 작업이 붙는다.
- 세액 영향 없음.

**Q2. 비과세 재산은 지금 어느 재산인지 없이 금액만 입력한다. 재산 목록에 비과세 표시를 할지**
- (권장) 목록에는 일반 재산으로 적고, 비과세 금액은 아래 계산표에만 적는다.
- 비과세 입력에 「어느 재산인지」 고르는 칸을 추가해 목록에도 비과세 코드를 적는다.
- 세액 영향 없음.

**Q3. 빚·장례비가 남긴 재산보다 많으면 서식의 계산식과 마지막 칸이 맞지 않는다(위 사례: 식 595,000,000원, 실제 과세가액 800,000,000원)**
- (권장) 빚·장례비는 실제 금액을 적고 마지막 칸은 올바른 과세가액을 적는다. 차이는 서식 밖 주석으로 설명한다.
- 식이 맞도록 빚 칸을 줄여 적는다. 공과금·장례비·빚 중 어느 것을 줄일지 정한 근거가 없다.
- 세액 영향 없음.

**Q4. 비과세로 입력한 금액이 남긴 재산 전체보다 큰 경우**(예: 재산 1억, 비과세 5억 — 현재는 그대로 계산되어 과세가액 0, `exemption-evaluator.ts:328`)
- (권장) 계산 전에 오류로 알려 고치게 한다.
- 지금처럼 계산하고, 서식에는 입력한 비과세 금액을 적은 뒤 차이를 주석으로 설명한다.
- 세액 계산식은 바뀌지 않는다. 첫째 안은 지금 계산되던 입력이 막힌다.
- 첫째 안의 판정은 「비과세 항목 인정액 합(구 문화재 포함) > ⑩」으로 한다. 같은 재산을 구 문화재와 국가 유증에 겹쳐 넣었으나 다른 재산이 있어 합이 ⑩ 이하인 경우는 이 판정으로 잡히지 않는다.

**Q5. 주택·건물의 재산종류 번호.** 앱은 「주택」이 아파트인지 단독주택인지, 「상업용 건물」이 오피스텔·일괄고시 상가인지 일반건물인지 저장하지 않는다.
- (권장) 주택·상업용 건물 행의 번호는 비워 두고 손으로 적는다. 틀린 번호를 인쇄하지 않는다.
- 지금 부표 2처럼 주택 05·건물 07로 적고 주석으로 확인을 요청한다. 단독주택·오피스텔은 틀린 번호가 인쇄된다.
- 재산 입력에 종류를 고르는 칸을 추가한다(부표 2에도 함께 적용).
- 세액 영향 없음.

---

## 7. 범위 밖 (발견만 기록 — 이번에 고치지 않음)

| 항목 | 내용 |
|---|---|
| 부표 2 ⑥ (비거주자) | 엔진 `inheritance-tax-deduction-step.ts:157-176`이 분자에 장례비를 무조건 다시 더한다. 비거주자는 장례비를 빼지 않았으므로 그만큼 커진다(probe: 재산 30억·장례 900만 → 부표 2 ⑥ 합 3,009,000,000) |
| 부표 2 ⑥ (산식) | 작성방법 3은 (부표1 ⑫+㉕−상속인 아닌 수유자 유증−⑬−㉒−㉔)×지분이다. 엔진은 불산입(⑰)도 빼고 비상속인 사전증여는 더하지 않는다(probe: 앱 4,300,000,000 / 문언 4,770,000,000). 어느 쪽이 맞는지는 확인 필요(리뷰 8.3-2) |
| 부표 2 ② | 주택 05·상업용 건물 07 고정 — Q5와 같은 문제 |
| 평가기준코드 07 | §66 담보채권액 하한으로 올라간 재산도 `toEstateItemValuationMethodCode`가 01 등을 낸다. 결과에 하한 적용 표시가 없다(`property-valuation.ts:196`). 부표 1·2에 같이 영향 — 고칠 때 함께 |
| 부표 2 면적·코드 | `areaSqm ?? alloc.areaM2`가 상속인마다 전체 면적을 적고(`:339`), 추정상속·사전증여 행의 코드에 "12"·"08"을 고정(`:356-379`). 부표 1은 빈칸이라 두 서식의 코드 칸이 다를 수 있다 |
| 부표 2 긴 목록 | `splitBuppyo2NaRows`가 나머지를 2쪽 한 덩어리에 넣어 3쪽부터 열 머리글이 없다(조사 probe, 90행) |
| 추정상속 배분 | 수유자에게 배분하면 부표 2 합과 부표 4·부표 1 ⑪이 어긋난다(리뷰 N-20, Q-19) |
| 영리법인이 받은 문화유산 | ④·㉟ 처리(리뷰 C-2, Q-10) |
| 부표 3의2 | 앱에 없다. 만들 때 ⑤~⑧은 부표 1 ⑫⑬㉑⑰을 옮긴다 |

## 8. 확인 필요

- ⑨ 「계」의 합산 범위(작성방법에 정의 없음).
- 부담부 유증의 부표 5 ④를 총액으로 볼지 순액으로 볼지. 현재 엔진은 총액이며 경고를 낸다. ⑤는 순액 기준 배부라 기준이 다르다.
- 상장주식 ⑧ 평가기준코드를 01과 08 중 무엇으로 볼지.
- (확인됨) 사전증여 재산종류를 고르지 않는 입력 경로가 있다(`GiftRowBesshiSection.tsx`의 「선택 (미입력 시 "12 기타재산"으로 표시)」). 화면 안내대로 12를 유지한다.
- 재산종류 06/07, 02(토지Ⅰ)/03(토지Ⅱ)의 구분 기준. 상속재산 토지는 02로 고정되며 03을 가르는 값이 없다.
- 2027-01-01 시행 상증법 개정(법률 제22150호)에 따른 서식 개정 여부. 구현 직전에 서식을 다시 조회한다.
