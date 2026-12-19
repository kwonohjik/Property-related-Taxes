# 취득세 감면 코드 리뷰 — 축 R4 (화면·API·결과·PDF 동기화)

기준: master 5fa2b1c14 · 워크트리 `Property-related-Taxes-acqrv` · 2026-12-19
probe: `__tests__/zz-probe-acqrv/R4/` (실행 `npx vitest run __tests__/zz-probe-acqrv/R4/`) — 공용 헬퍼 `r4-probe-helpers.ts`(폼 → ④ `buildAcquisitionTaxBody` → JSON 왕복 → ⑫ Zod → 엔진)
브라우저(E2E) 실측은 하지 않았다 — 아래 「실측」은 모두 모듈 경로(폼 → ④ → ⑫ → 엔진, ⑧ `validateStep`, jsdom 렌더) 실측이다.

---

### R4-01 [high] 생애최초 토글을 켠 뒤 취득자를 법인·비영리로 바꾸면 숨은 `isFirstHome`이 계산 요청에 실려 법인 주택 중과(12%)가 풀리고 감면까지 적용된다
- 위치:
  - ④ `lib/calc/acquisition-tax-api.ts:501` — `if (isHousing && form.isFirstHome)` (취득자 조건 없음)
  - ⑤ `components/calc/acquisition/Step5.tsx:78` — 카드는 `isHousing && isIndividual`일 때만, 법인·비영리·국가는 「감면 대상이 아닙니다」 배너만 보인다(끌 수 있는 칸이 없다)
  - `components/calc/acquisition/Step0.tsx:118` — 취득자 변경 시 감면 값 초기화 없음
  - (엔진 측 원인 — 축 밖) `lib/tax-engine/acquisition-surcharge/index.ts:657` `calcFirstHomeReduction`은 취득자를 보지 않고, `:554` 생애최초 성립 시 §13의2 중과를 기본세율로 되돌린다
- 시나리오(probe `first-home-corp-stale.test.ts`): 주택 매매 · 2024-06-01 잔금 · 59㎡ · 수도권 · 1주택 · 생애최초 ON 후 취득자 → 법인
  | 취득가액 | 숨은 값 있음(실제) | 숨은 값 없음(기대) |
  |---|---|---|
  | 3억 | 세율 1% · 생애최초 감면 2,000,000 · 최종 **1,300,000** | 세율 12% (법인 중과) · 최종 **37,200,000** |
  | 9억 | 3% · 감면 2,000,000 · 최종 27,700,000 | 12% · 최종 111,600,000 |
  | 11억 | 3% · 감면 2,000,000 · 최종 34,300,000 | 12% · 최종 136,400,000 |
  비영리(`nonprofit`)도 같은 값. 같은 폼의 사이드바 예상 세율은 「12% (법인 중과)」(실측) — 사이드바와 결과가 갈린다.
  기대 산식: 법인 주택 유상취득 = 표준세율 4% + 중과기준세율 2% × 400% = 12% → 3억 × 12% = 36,000,000 + 지방교육세 1,200,000 = 37,200,000, 감면 없음.
- 근거:
  - 「지방세특례제한법」 §36의3①(시행 2026.6.2.) 「주택 취득일 현재 본인(대한민국 국민으로 한정한다) 및 배우자 … 가 주택 … 을 소유한 사실이 없는 경우로서 본인이 거주할 목적으로 … 주택을 유상거래(부담부증여는 제외한다)로 취득하는 경우에는 … 지방세를 감면(이 경우 「지방세법」 제13조의2의 세율을 적용하지 아니한다)한다」 — 개인(본인·배우자) 요건
  - 「지방세법」 §13의2①1호(시행 2026.7.1.) 「법인(… 개인이 아닌 자를 포함한다 …)이 주택을 취득하는 경우: 제11조제1항제7호나목의 세율을 표준세율로 하여 해당 세율에 중과기준세율의 100분의 400을 합한 세율」
  - 3중 패턴 위반: 같은 파일의 출산·양육·전세사기는 `isFixedDeductionReductionVisible`(주택·개인·간주 아님)로 ④·⑧을 막는데 생애최초만 빠져 있다. 계획서·코드 주석에 법인 생애최초를 허용하는 결정 없음.
- probe: `__tests__/zz-probe-acqrv/R4/first-home-corp-stale.test.ts` · 격자 `__tests__/zz-probe-acqrv/R4/stale-grid.test.ts`(4 취득자 × 5 물건 × 13 원인 — 숨은 카드 값이 body에 실리는 경우는 이 1건뿐)
- 확신도: 높음 — 화면 경로가 열려 있다(개인으로 감면 칸을 켠 뒤 1단계로 돌아가 취득자만 바꾸는 흔한 편집, 이력 「편집」 재개도 같은 경로). 수정 자리는 ④·⑧·⑫ 게이트(`isFixedDeductionReductionVisible`과 같은 술어) — 엔진 취득자 가드는 R1·R2 판단.

### R4-02 [medium] R4-01과 같은 숨은 값이 ⑧·⑫에서 계산을 막는다 — 법인으로 바꾼 뒤 보이지 않는 「소형주택」 토글 때문에 막다른 길
- 위치: ⑧ `lib/calc/acquisition-tax-validate.ts:78-93` (`form.propertyType === "housing" && form.isFirstHome && form.isSmallHouseFirstHome` — 취득자 조건 없음) · ⑫ `lib/validators/acquisition-input.ts:648`
- 시나리오: 개인으로 생애최초 + 소형주택 ON(2025-06-01 잔금) → 취득자 법인 · 전용면적 미입력 → `validateStep(5)` = 「소형주택(가~다목)은 전용 60㎡ 이하가 요건입니다 — 「물건 상세」에 전용면적을 입력하세요 (지방세특례제한법 §36의3①1호)」, ⑫도 같은 메시지로 400. 5단계에는 생애최초 카드가 없어(법인 배너) 토글을 끌 수 없다 — 취득자를 개인으로 되돌려야만 풀린다.
- 근거: R4-01과 같은 술어 누락. 3중 패턴 「화면에 안 보이는데 ⑧이 막음」.
- probe: `__tests__/zz-probe-acqrv/R4/first-home-corp-stale.test.ts` 「법인 + 소형주택 stale」 (steps·zod 출력)
- 확신도: 높음 — R4-01을 고치면 함께 해소된다(같은 술어).

### R4-03 [medium] §180 큰 1건에서 선택되지 않은 감면의 상세 카드·PDF가 「감면 취득세 X원」·「면제 적용」으로 그대로 표시된다
- 위치: `components/calc/results/acquisition/AcquisitionReductionCards.tsx:72-82`(detail이 있으면 무조건 렌더, `isEligible`이면 금액 행) · PDF `lib/pdf/sections/acquisition-reduction-details-section.tsx` `RentalPdf`·`RateReductionPdf` · 엔진 선택 `lib/tax-engine/acquisition-reduction-select.ts:545`(진 후보의 detail은 `isEligible: true`·`amount` 유지) · 동액 고지 `:257-262`(농업용 시설·귀농인·서민주택·대부금 ↔ 생애최초·자경농지 동액만)
- 시나리오(probe `unselected-detail-card.test.ts`, 주택 매매 3억 · 59㎡ · 2025-06-01 · 민간임대 §31의3 분양 경로):
  1. 민간임대 + 생애최초 소형(300만원) → 적용 감면 `first_home` 3,000,000 · 최종 0. 그런데 민간임대 상세 카드는 `isEligible: true` · 「감면 구분: 면제 대상이나 최소납부로 100분의 85 감면」 · 「감면 취득세 2,550,000원」을 그대로 그린다. 결과 경고에 §180 1건 선택 고지 없음(경고 중 「180·큰·중복」 0건).
  2. 민간임대 + 서민주택(39㎡ · 9천만원) → 동액 900,000으로 `private_rental` 선택(`>=` 마지막 후보). 서민주택 카드는 「면제 취득세 900,000원」 + 경고 「서민주택 면제 적용 — 지방세특례제한법 §33②…」를 그린다. 동액 고지(Q-4)는 생애최초·자경농지 상대일 때만이라 이 조합엔 없다.
  화면 상단 감면 행은 1건(생애최초 3,000,000)인데 아래 카드는 다른 감면 2,550,000원을 「감면 취득세」로 보여 합이 산출세액을 넘는다. 사용자가 두 감면을 함께 신청할 수 있다고 읽을 수 있다.
- 근거: §180 본문(감면 중복 시 큰 1건) — 엔진은 맞게 1건만 차감한다(세액 정상). 같은 엔진이 §73·§92·§74 1차 감면 경쟁에서는 진 쪽을 `lost()`로 「미적용 + 사유」 처리한다(`acquisition-calamity-primary.ts:17-18`) — §180 본문 후보만 표시 규약이 없다. 계획서 `acquisition-agri-seomin-6-33.plan.md` Q-4는 동액·특정 쌍만 정했고, 비동액·민간임대·§74 현행 경로 등은 결정 없음.
- probe: `__tests__/zz-probe-acqrv/R4/unselected-detail-card.test.ts`
- 확신도: 중간 — 세액은 정상이고 「판정 결과 카드」로 의도했을 수 있다. 다만 카드 문구가 「감면 취득세」·「면제 적용」이라 적용된 감면으로 읽힌다.

### R4-04 [low] 「추가 감면·배제 가능성」 패널이 성립할 수 없는 제안을 낸다
- 위치: `components/calc/results/acquisition/ReductionPossibilityPanel.tsx:37-61`(생애최초) · `:113-124`(상속 세율특례)
- 시나리오(jsdom 렌더 probe `possibility-panel.test.tsx`):
  - 토지 상속·건물 상속 → 「상속 1가구 1주택 세율특례 (§15①2호) — 0.8% 특례 · 상속인이 1가구 1주택자이면 세율 0.8%로 감면」이 뜬다(물건 조건 없음).
  - 주택 매매 13억 → 생애최초 「최대 200만원」 제안이 뜬다. 생애최초를 켜서 엔진이 「취득가액(1,300,000,000원)이 한도(1,200,000,000원) 초과」로 불성립 처리한 결과에서도 그대로 뜬다.
  - 반대로 공매·경매 주택은 엔진이 생애최초 2,000,000을 감면하는데(실측) 제안 대상(`acquisitionCause === "purchase"`)에서 빠진다.
- 근거: 「지방세법」 §15①2호 「상속으로 인한 취득 중 … 가. 대통령령으로 정하는 1가구 1주택의 취득 나. 「지방세특례제한법」 제6조제1항에 따라 취득세의 감면대상이 되는 농지의 취득」 — 일반 토지·건물 상속은 해당 없음. 「지방세특례제한법」 §36의3① 「취득 당시의 가액 … 이 12억원 이하인 주택을 유상거래(부담부증여는 제외한다)로 취득」.
- probe: `__tests__/zz-probe-acqrv/R4/possibility-panel.test.tsx`
- 확신도: 높음(표시) — 세액 영향 없음. 「가능성」 안내라 low.

### R4-05 [low] 자경농지(§6①) 카드가 원시취득 원인(신축·증축·개축·매립)에서도 보이는데 엔진은 항상 불성립 — 사유 문구에 영문 코드
- 위치: 카드 술어 `components/calc/acquisition/shared.ts:137`(`isSelfCultivationVisible` — 원인 조건 없음, `lib/calc/acquisition-agri-fields.ts:69`) · 같은 파일 귀농인 카드(`:72`)는 `NON_FARMLAND_ACQUISITION_CAUSES`를 뺀다 · 엔진 사유 `lib/tax-engine/acquisition-self-cultivation-reduction.ts:283`
- 시나리오: 농지 · 개인 · 원인 「공유수면 매립·간척」(또는 신축) · 자경농지 요건 칸 전부 입력 → ⑧ 통과 → 결과 「요건 미충족 — 자경농지 감면은 농지를 취득하는 경우에 적용 (현재 원인: reclamation)」. 화면이 입력을 다 받은 뒤 항상 불성립이고, 사유에 `reclamation`·`new_construction`이 그대로 나온다.
- 근거: 3중 패턴 「카드가 보이는데 엔진이 항상 불성립」. 원시취득 농지를 §6① 대상에서 빼는 엔진 판정 자체의 법령 정합은 축 밖(R1·R2).
- probe: `__tests__/zz-probe-acqrv/R4/selfcult-card-nonfarm-cause.test.ts`
- 확신도: 높음(표시).

### R4-06 [low] 감면 입력 카드·결과 상세 카드에 인라인 톤 하드코딩 (UI 규칙 「안내·섹션 카드는 `<ToneCard>`」)
- 위치: 입력 — `Step5RentalBusiness.tsx:143` · `Step5Replacement.tsx:81` · `Step5UrbanRedevelopment.tsx:93·98·103·109`(amber 안내 `div`). 결과 — `SelfCultivationDetailCard.tsx:10` · `RentalReductionDetailCard.tsx:28` · `ReplacementReductionDetailCard.tsx:16` · `UrbanRedevReductionDetailCard.tsx:31` · `AgriSeominDetailCards.tsx:24` · `VeteranCalamityDetailCards.tsx:36`(violet 카드 `div`). `SelfCultivationDetailCard.tsx:10`은 `dark:border-` 짝도 없다(다른 카드는 있음).
- 근거: 루트 CLAUDE.md 「안내·섹션 카드는 `<ToneCard>`(인라인 톤 하드코딩 금지·`tones.ts` 단일 소스)」. 같은 카드 안 「추징 주의사항」은 `ToneCard`를 쓴다(`Step5RentalBusiness.tsx` 하단) — 혼용.
- probe: 미실측(정적 grep)
- 확신도: 높음(규칙 위반) · 세액·동작 영향 없음.

### R4-07 [low] PDF 순차 적용 문구의 조문 문자열 리터럴
- 위치: `lib/pdf/sections/acquisition-urban-redev-section.tsx:67` 「(§180 단서)」 — 같은 자리의 화면 카드(`UrbanRedevReductionDetailCard.tsx`)·PDF §73·§92 섹션은 `ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180` 상수를 쓴다(PDF에선 법령명 없이 「§180」만 찍힌다).
- 근거: 루트 CLAUDE.md 「법령 조문 상수: 문자열 리터럴 금지」 · 메모리 「인용=법령명+법/령/규칙+조항호」.
- probe: 미실측(정적)
- 확신도: 높음 · 표기만.

---

## 점검했으나 결함 아님

- **⑫ Zod ↔ 엔진 입력 키**: `lib/validators/acquisition-input.ts` 하단 컴파일 가드(`Exclude<keyof AcquisitionTaxInput, keyof Schema> extends never`)가 키 누락·타입 드리프트를 막는다. 감면 필드 전부(§31의3·§73·§74·§6②④·§33②·§29①·§92·생애최초·출산·전세사기·자경) 스키마에 있음.
- **④ body 키 ⊆ ⑫**: 4 물건 × 10 원인 × 7 시점 × 3 변형 격자에서 ④가 실은 키 91종 모두 Zod 스키마에 있고 Zod 거부 0건(`body-keys-vs-zod.test.ts`). 문자열 "yes"/"no" → boolean 변환(`replacementInDesignatedArea`·`replacementPriceProven`·`urbanRedevIsSuccessor`·`urbanRedevOldScopeType`·`rentalInHousingTradeReportArea`) 정상.
- **⑭ route**: `parsed.data`를 캐스팅 없이 엔진에 넘긴다(Date 변환 대상 없음 — 날짜는 문자열 그대로 엔진이 쓴다).
- **숨은 카드 값 격자**(`stale-grid.test.ts`, 4 취득자 × 5 물건 × 13 원인, 감면 칸 전부 채움): 민간임대·대체취득·재개발·농업 3종·서민주택·대부금·천재지변·출산·전세사기는 카드가 숨으면 body에서 빠진다(감면 칸을 초기화한 폼과 body 동일). 예외는 R4-01 생애최초뿐. ⑧이 숨은 카드 때문에 막는 경우도 R4-02뿐(그 밖 차이는 카드가 보이는 민간임대 「대상 구분」 재선택 요구 — 정상).
- **`isRuralRegion`**: 비주택에서 숨은 값이 body에 실리지만 엔진 세액 영향 0(토지·농지·건물 × 매매·증여·상속·신축 실측).
- **normalize 옛 이력 복원**: `INITIAL_FORM` 모든 스칼라 칸을 기본값과 다르게 바꿔 JSON 왕복 → `normalizeAcquisitionForm` 후 손실 0건(`normalize-roundtrip.test.ts`).
- **출산·양육·전세사기 3중 패턴**: ⑤(`Step5.tsx` 주택·개인)·④·⑧이 `isFixedDeductionReductionVisible` 한 술어를 쓴다. ⑫ 출산일 refine은 ④가 법인이면 `isBirthChildcare`를 안 실어 모순 없음.
- **카드 노출 ↔ 엔진 원인·물건 상수**: 민간임대(`resolveRentalPath`·`RENTAL_UNIT_KINDS_BY_PROPERTY`)·대체취득(`REPLACEMENT_CAUSES`)·재개발(`URBAN_REDEV_CAUSES`)·대부금(`VETERAN_LOAN_CAUSES`)은 엔진 상수를 그대로 import. 대체취득 4물건 한정은 계획서 D-6·Q-4 결정.
- **시점 판정 일치**: 하위 body 변환(`agri`·`seomin`·`replacement`·`urbanRedev`·`veteranCalamity`)은 조립 중 body로 `acquisitionDateFromBody`, ⑤·⑧은 `formAcquisitionDateAnyProperty`(= 같은 body 재조립) — 같은 §20 취득일. 날짜 없으면 둘 다 오늘.
- **`farmingYears` 정수 절사**(`parseInt`): 요건 2년 경계에서 판정이 바뀌지 않는다([2,3)→2 통과, <2→불성립).
- **`minTaxSameOwnerPriorTax` 공용 칸**: 민간임대·재개발이 같은 사실(1년 내 동일 소유자 산출세액)을 같은 칸으로 읽는다. 민간임대 body가 칸이 숨은 경로(60㎡ 초과·2022 전)에도 싣지만 엔진은 면제 경로 + 2022.1.1. 이후에서만 읽는다(`acquisition-private-rental-reduction.ts:188`).
- **결과 감면 행·PDF 계산 내역**: 순차 적용(`stackedReduction`) 2행 분리·교육세·6호 농특세·감면분 농특세 행이 화면(`ReductionAmountRows`)과 PDF(`ResultPdfDocument.tsx:233-249`)에서 같은 필드를 같은 조건으로 그린다. 1차 감면 카드에만 stacked 블록(화면·PDF 같은 분기).
- **§73·§92·§74 1차 감면 경쟁의 진 쪽**: `lost()`로 「요건 미충족 + 사유」 처리되어 카드가 적용으로 보이지 않음(R4-03과 대비).
- **사이드바 합계**: 감면은 결과 전 계산 불가 항목이라 사이드바에 없음 — 규칙상 정상.
- **⑤ UI 규칙**: Step5 계열 native `<input>`·`<select>`·checkbox·radio 신규 없음, `useEffect` 미러링 없음, `text-[Npx]` 없음, placeholder 숫자 예시 없음(「취득 지분율 (단독이면 1)」은 형식 설명).
- **결과 산식 표시**: `acquisition-tax-steps.ts` 감면 단계 산식은 한국어 풀어쓰기, `floor()`·변수 약어 없음(감면율 표시 `Math.floor(rate*100)`은 현재 감면율 집합 1·0.85·0.75·0.5·0.25에서 오차 없음).

## 축 밖 관찰

- (R1·R2) `calcFirstHomeReduction`(`acquisition-surcharge/index.ts:657`)에 취득자 가드가 없어 엔진을 직접 부르면 법인도 생애최초 성립 → `:554`에서 법인 12% 중과까지 해제된다. R4-01의 근본 원인. 화면 게이트만 고치면 API 직접 호출 경로는 남는다.
- (R1·R2) 「지방세특례제한법」 §36의3① 「본인(대한민국 국민으로 한정한다)」·「본인이 거주할 목적」·「미성년자 제외」는 입력 칸이 없고 엔진이 충족으로 본다(화면 카드 설명·도움말에만 문구).
- (R1) 자경농지 §6① 원시취득(매립·간척으로 농지 조성) 불성립 판정의 법령 근거 — R4-05는 표시만 다뤘다.

## probe 목록

- `__tests__/zz-probe-acqrv/R4/r4-probe-helpers.ts` — 폼 → ④ → JSON 왕복 → ⑫ → 엔진 / `validateStep` 0~5
- `__tests__/zz-probe-acqrv/R4/first-home-corp-stale.test.ts` — R4-01·R4-02 (취득자 3종 × 가액 3종, 사이드바)
- `__tests__/zz-probe-acqrv/R4/stale-grid.test.ts` — 숨은 카드 값 body·⑧ 격자, `isRuralRegion` 세액 영향
- `__tests__/zz-probe-acqrv/R4/unselected-detail-card.test.ts` — R4-03
- `__tests__/zz-probe-acqrv/R4/possibility-panel.test.tsx` — R4-04 (jsdom)
- `__tests__/zz-probe-acqrv/R4/selfcult-card-nonfarm-cause.test.ts` — R4-05
- `__tests__/zz-probe-acqrv/R4/normalize-roundtrip.test.ts` — normalize 손실 0
- `__tests__/zz-probe-acqrv/R4/body-keys-vs-zod.test.ts` — ④ 키 ⊆ ⑫, Zod 거부 0
