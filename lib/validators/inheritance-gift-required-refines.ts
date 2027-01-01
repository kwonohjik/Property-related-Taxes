/**
 * 상속세·증여세 ⑫ — 엔진이 읽는데 비우면 200 + 조용히 다른 세액이 되던 입력 (2026-09-30 Zod↔엔진 필수 점검 2차).
 *
 * 조건은 ⑧과 **같은 술어**를 부른다(`lib/calc/inheritance-required-inputs.ts`·`gift-required-inputs.ts`·
 * `estate-item-vacancy-validate.ts`). 여기서는 경로만 붙인다.
 * 800줄 정책으로 `property-valuation-input.ts`·`estate-item-schema.ts`에서 분리.
 */
import { familyBusinessInputIssues } from "@/lib/calc/family-business-input-issues";
import { familyBusinessLeasedValueIssues } from "@/lib/calc/family-business-input-issues";
import { familyBusinessYearsIssue } from "@/lib/calc/family-business-input-issues";
import { validateFamilyBusinessEnterpriseSize } from "@/lib/calc/inheritance-validate-items";
import { validateDebtItemAllocations } from "@/lib/calc/inheritance-validate-items";
import { usesPriorYearRevenue } from "@/lib/tax-engine/deductions/family-business";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { kinshipDegreeMissingIssue } from "@/lib/tax-engine/inheritance-legal-share";
import { duplicateCohabitantIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { duplicateHeirIssues } from "@/lib/calc/cohabitant-duplicate-heir-rule";
import { substituteRankIssue } from "@/lib/calc/inheritance-validate-substitute";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import { isNomineeGeneralStreamFiling } from "@/lib/tax-engine/gift-nominee-trust-era";
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { isMarriageBirthEligibleRelation } from "@/lib/tax-engine/deductions/gift-deductions";
import { roundMarriageBirthCumulativeIssue } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthRowIssue } from "@/lib/calc/gift-round-marriage-birth";
import { ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE } from "@/lib/calc/gift-round-marriage-birth";
import type { z } from "zod";
import {
  ancillaryLandMissingKeys,
  fetusAndBirthDateIssues,
  heirLacksBirthDateSource,
  shortTermReinheritIssue,
} from "@/lib/calc/inheritance-required-inputs";
import { foreignTaxResidencyIssue } from "@/lib/calc/inheritance-required-inputs";
import { cohabitantBirthDateIssues } from "@/lib/calc/inheritance-required-inputs";
import { foreignTaxBaseMissingIssue } from "@/lib/calc/inheritance-required-inputs";
import { foreignTaxPaidMissingIssue } from "@/lib/calc/inheritance-required-inputs";
import { PRIOR_GIFT_LISTS_MISMATCH_MESSAGE } from "@/lib/calc/prior-gift-lists-match";
import { priorGiftListsMismatch } from "@/lib/calc/prior-gift-lists-match";
import { unassignedDebtIssue } from "@/lib/calc/inheritance-unassigned-debt-issue";
import {
  foreignGiftTaxBaseMissing,
  missingPriorRoundInputs,
  type PriorRoundRequiredField,
} from "@/lib/calc/gift-required-inputs";
import { giftDateBelowTaxFloor } from "@/lib/calc/gift-required-inputs";
import { deathDateBelowTaxFloor } from "@/lib/calc/inheritance-required-inputs";
import { extraSpouseIndex } from "@/lib/calc/inheritance-required-inputs";
import { MULTIPLE_SPOUSE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { PRE_2016_INHERITANCE_TAX_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { unrealDeathDateMessage } from "@/lib/calc/inheritance-required-inputs";
import { familyBusinessAmendedClaim } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { PRE_2000_GIFT_TAX_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { inheritancePre2000GiftsOver30B } from "@/lib/calc/pre-2000-gift-rate-transition";
import { giftPre2000GiftsOver30B } from "@/lib/calc/pre-2000-gift-rate-transition";
import { PRE_2000_GIFTS_OVER_30B_MESSAGE } from "@/lib/calc/pre-2000-gift-rate-transition";
import { familyBusinessMultiDoneeAutoTaxBase } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_MULTI_DONEE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { cohabitShareIssue } from "@/lib/calc/inheritance-required-inputs";
import { cohabitMedicalUnanswered } from "@/lib/calc/inheritance-required-inputs";
import { ANCILLARY_LAND_PARTIAL_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import { presumedNonHeirAllocationIssues } from "@/lib/calc/inheritance-validate-items";
import { relatedStockBusinessYearIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptionOverEstateIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptRecipientUnassignedIssue } from "@/lib/calc/inheritance-validate-exemption";
import { exemptOverReceivedIssue } from "@/lib/calc/inheritance-validate-exemption";
import { directDeductionOverEstateIssue } from "@/lib/calc/inheritance-estate-ceiling";
import { farmingQualificationRequiredIssue } from "@/lib/calc/inheritance-farming-issue";
import { spouseActualOverCapIssue } from "@/lib/calc/spouse-actual-cap-issue";
import { reportedTaxBaseIssue } from "@/lib/calc/inheritance-reported-filing";
import { spouseDeductedBefore2003Required } from "@/lib/calc/gift-required-inputs";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import { priorGiftsNotUsed } from "@/lib/calc/gift-prior-not-used";
import { spouseDeductedBefore2003Issue } from "@/lib/calc/gift-required-inputs";
import { marriageBirthBeforeEra } from "@/lib/calc/gift-required-inputs";
import { MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE } from "@/lib/calc/gift-required-inputs";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { checkSpecialTreatmentLimitRule } from "@/lib/calc/special-treatment-era-rule";
import { giftPriorSpecialLimitIssue } from "@/lib/calc/special-treatment-era-rule";
import { checkSpecialTreatmentDoneeRule } from "@/lib/calc/special-treatment-era-rule";
import { inheritancePriorSpecialExclusionIssue } from "@/lib/calc/special-treatment-exclusion-rule";
import { giftPriorSpecialExclusionIssue } from "@/lib/calc/special-treatment-exclusion-rule";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { inheritancePriorSpecialDoneeIssue } from "@/lib/calc/special-treatment-relation-rule";
import { inheritancePriorGiftLegateeKinshipIssue } from "@/lib/calc/prior-gift-legatee-kinship-rule";
import { inheritanceManualPriorGiftIssuesAt } from "@/lib/calc/prior-gift-manual-row-rule";
import { corporateShareholderEraIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderHeirLinkIssue } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { giftPriorSpecialDonorIssue } from "@/lib/calc/special-treatment-relation-rule";
import { specialPriorGiftDirectTaxIssue } from "@/lib/calc/prior-gift-auto-tax";
import { priorGiftDateIssue } from "@/lib/calc/prior-gift-date-rule";
import { inheritancePriorGiftTaxBaseIssue } from "@/lib/calc/prior-gift-tax-base-rule";
import { specialTreatmentAgeInputIssue } from "@/lib/calc/special-treatment-era-rule";
import { vacancyPortionIssue } from "@/lib/calc/estate-item-vacancy-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { disabledLifeTableMessage } from "@/lib/calc/disabled-life-table-validate";
import { resolveUnlistedDisplayMode } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { premiumEraInputIssues } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { stockAppraisalNotMarketValue } from "@/lib/tax-engine/property-valuation/stock-market-value-premium";
import { STOCK_APPRAISAL_NOT_MARKET_MESSAGE } from "@/lib/tax-engine/property-valuation/stock-market-value-premium";
import type {
  DebtItem,
  EstateItem,
  GiftDonorRelation,
  Heir,
  CohabitantDependent,
  InheritanceDeductionInput,
  GiftDeductionInput,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { casualtyLossIssues } from "@/lib/calc/casualty-loss-input-issues";
import { section22ConflictIssues } from "@/lib/tax-engine/section22-major-shareholder-conflict";
import { injectSavingsAccrualForItems } from "@/lib/api/savings-accrual-route-inject";
import { hasReducedFarmlandItem } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorRowsForCurrentRound } from "@/lib/tax-engine/gift-prior-round-rules";

type Ctx = z.RefinementCtx;
type Path = (string | number)[];
const add = (ctx: Ctx, path: Path, message: string) => ctx.addIssue({ code: "custom", path, message });

/** §61⑤ 미임대(공실) 부분 — 상속·증여 공용 자산 스키마(`estateItemSchema`)에서 호출 */
export function refineVacancyPortion(item: unknown, ctx: Ctx): void {
  const iss = vacancyPortionIssue(item as EstateItem);
  if (iss) add(ctx, [iss.field], iss.message);
}

/**
 * §63③ 최대주주 할증 연혁 입력 — 상장·간편(V1) 비상장은 item 키라 평가기준일(상속개시일·증여일)이 필요해 루트에서 본다.
 * 정식평가(V2)는 자기 평가기준일이 있어 `unlisted-stock-valuation-v2.schema`가 본다. ⑧ `listedStockPremiumError`·
 * `unlistedSimplePremiumError`와 같은 술어(`premiumEraInputIssues`).
 */
export function refineStockPremiumEra(
  // Zod 추론 타입(날짜 필드 string|Date)이라 EstateItem을 직접 받지 않는다 — 읽는 키는 엔진 타입과 같다
  items: readonly unknown[],
  date: string,
  key: "estateItems" | "giftItems",
  ctx: Ctx,
): void {
  (items as EstateItem[]).forEach((item, i) => {
    const subject =
      item.category === "listed_stock" ||
      (item.category === "unlisted_stock" && resolveUnlistedDisplayMode(item) === "simple");
    if (!subject) return;
    for (const issue of premiumEraInputIssues(item, date, { requireSize: true })) {
      add(ctx, [key, i, issue.field === "valuationDate" ? "isMaxShareholder" : issue.field], issue.message);
    }
  });
}

/** SV-A5 — 주식 감정가액은 시가 아님(상증령 §49①2호 괄호, 1999.1.1. 이후분). 평가기준일이 필요해 루트에서 본다 · 화면엔 칸 없음(API 전용) */
function refineStockAppraisal(items: readonly unknown[], date: string, key: "estateItems" | "giftItems", ctx: Ctx): void {
  (items as EstateItem[]).forEach((item, i) => {
    if (stockAppraisalNotMarketValue(item, date || undefined)) add(ctx, [key, i, "appraisedValue"], STOCK_APPRAISAL_NOT_MARKET_MESSAGE);
  });
}

/** §61 신탁수익권 평가기준일 시기(2017.3.10. 전 차단·첫 지급일 ≥ 평가기준일) — 평가기준일이 필요해 루트에서 본다. ⑧과 같은 술어(`trustDateIssue`) */
function refineTrustFirstIncome(items: readonly unknown[], date: string, key: "estateItems" | "giftItems", ctx: Ctx): void {
  (items as EstateItem[]).forEach((item, i) => {
    const iss = trustDateIssue(item, date || undefined);
    if (iss) add(ctx, [key, i, iss.field], iss.message);
  });
}

interface InheritanceRequiredShape {
  estateItems: readonly unknown[];
  debtItems?: readonly unknown[];
  presumedItems?: readonly unknown[];
  exemptions?: readonly unknown[];
  deathDate: string;
  decedentType?: string;
  preGiftsWithin10Years?: readonly unknown[];
  heirs: Pick<
    Heir,
    | "id"
    | "name"
    | "relation"
    | "birthDate"
    | "residentNumber"
    | "substituteRole"
    | "substituteForRelation"
    | "isGenerationSkipBeneficiary"
    | "legateeKinship"
    | "isForProfit"
    | "shareholders"
    | "isHeir"
    | "substituteGroupId"
    | "substituteAncestorName"
    | "isFetus"
  >[];
  deductionInput: Pick<
    InheritanceDeductionInput,
    | "casualtyLoss"
    | "ancillaryLandArea"
    | "buildingFootprintArea"
    | "ancillaryLandRegion"
    | "ancillaryLandStdPrice"
    | "ancillaryBuildingStdPrice"
    | "cohabitHouseStdPrice"
    | "cohabitDirectAmount"
    | "cohabitHouseRightType"
    | "heirWaiverAmount"
    | "familyBusiness"
    | "familyBusinessValue"
    | "familyBusinessDirectAmount"
  > & {
    heirs: Heir[];
    cohabitantDependents?: Pick<
      CohabitantDependent,
      "name" | "isDisabled" | "lifeExpectancyOverride" | "relation" | "birthDate" | "isFetus"
    >[];
  };
  creditInput: Parameters<typeof shortTermReinheritIssue>[0] &
    Parameters<typeof foreignTaxResidencyIssue>[0] & { priorGifts?: readonly unknown[] };
}

/** 상속세 본체(`inheritanceTaxInputSchema`) superRefine 에서 호출 */
export function refineInheritanceRequiredInputs(d: InheritanceRequiredShape, ctx: Ctx): void {
  // 「배우자」 카드 2장 — ⑧·1단계 진행과 같은 술어. 공제 단계 사본(deductionInput.heirs)에만 있어도 막는다
  const extraSpouse = extraSpouseIndex(d.heirs);
  const extraDeductionSpouse = extraSpouseIndex(d.deductionInput.heirs);
  if (extraSpouse >= 0) add(ctx, ["heirs", extraSpouse, "relation"], MULTIPLE_SPOUSE_MESSAGE);
  else if (extraDeductionSpouse >= 0)
    add(ctx, ["deductionInput", "heirs", extraDeductionSpouse, "relation"], MULTIPLE_SPOUSE_MESSAGE);
  // 대습 원래순위 빈칸·혼합 — ⑧·1단계 진행과 같은 술어. 뒤의 배분 검사보다 먼저 보고한다
  const rankIssue = substituteRankIssue(d.heirs);
  if (rankIssue) add(ctx, ["heirs"], rankIssue);
  // 직계존속·4촌 이내 방계의 촌수 빈칸(민법 §1000②) — ⑧·1단계 진행과 같은 술어
  const degreeIssue = kinshipDegreeMissingIssue(d.heirs);
  if (degreeIssue) add(ctx, ["heirs"], degreeIssue);
  const unrealDeathDate = unrealDeathDateMessage(d.deathDate);
  if (unrealDeathDate) add(ctx, ["deathDate"], unrealDeathDate);
  if (deathDateBelowTaxFloor(d.deathDate)) add(ctx, ["deathDate"], PRE_2016_INHERITANCE_TAX_MESSAGE);
  // 2027.7.1. 이후 상속의 가업상속공제 — ⑧ validateInheritanceTaxInput과 같은 술어
  if (familyBusinessAmendedClaim(d.deathDate, d.decedentType, d.deductionInput))
    add(ctx, ["deductionInput", "familyBusiness"], FAMILY_BUSINESS_AMENDED_MESSAGE);
  else {
    // 금액을 직접 입력한 가업상속공제의 경영 연수 — ⑧·4단계 진행과 같은 술어. 개정 차단 건은 화면에 칸이 없어 묻지 않는다
    const fbYears = familyBusinessYearsIssue(d.deductionInput as InheritanceDeductionInput, d.decedentType, d.deathDate);
    if (fbYears) add(ctx, fbYears.path, fbYears.message);
  }
  if (inheritancePre2000GiftsOver30B(d.deathDate, d.preGiftsWithin10Years as PriorGift[] | undefined))
    add(ctx, ["preGiftsWithin10Years"], PRE_2000_GIFTS_OVER_30B_MESSAGE);
  // 가산용·세액공제용 사전증여 목록이 다른 요청 — 화면(④)은 한 배열을 두 곳에 싣는다
  if (priorGiftListsMismatch(d.preGiftsWithin10Years, d.creditInput?.priorGifts))
    add(ctx, ["creditInput", "priorGifts"], PRIOR_GIFT_LISTS_MISMATCH_MESSAGE);
  // 사전증여 행 증여일 공란·상속개시일보다 뒤(상증법 §13① 「상속개시일 전」 — 같은 날은 허용) — ⑧ validateInheritanceTaxInput과 같은 술어
  refinePriorGiftDates(d.preGiftsWithin10Years as PriorGift[] | undefined, d.deathDate, ["preGiftsWithin10Years"], ctx);
  refinePriorGiftDates(d.creditInput?.priorGifts as PriorGift[] | undefined, d.deathDate, ["creditInput", "priorGifts"], ctx);
  // 조특법 §30의5①·§30의6① 「상속인에게 증여」 켜진 특례 행 수증자 필수 — ⑧ validateInheritanceTaxInput과 같은 술어
  refineSpecialTreatmentDonee(d.preGiftsWithin10Years as PriorGift[] | undefined, ["preGiftsWithin10Years"], ctx);
  refineSpecialTreatmentDonee(d.creditInput?.priorGifts as PriorGift[] | undefined, ["creditInput", "priorGifts"], ctx);
  // 조특법 §30의5⑭·§30의6⑦ 같은 수증자(doneeId)의 두 유형 특례 행 공존 — ⑧ validateInheritanceTaxInput과 같은 술어
  refineSpecialExclusion(d.preGiftsWithin10Years as PriorGift[] | undefined, ["preGiftsWithin10Years"], ctx);
  refineSpecialExclusion(d.creditInput?.priorGifts as PriorGift[] | undefined, ["creditInput", "priorGifts"], ctx);
  // 조특법 §30의6② — ⑧ validateInheritanceTaxInput과 같은 술어
  if (familyBusinessMultiDoneeAutoTaxBase(d.preGiftsWithin10Years as PriorGift[] | undefined))
    add(ctx, ["preGiftsWithin10Years"], FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
  if (familyBusinessMultiDoneeAutoTaxBase(d.creditInput?.priorGifts as PriorGift[] | undefined))
    add(ctx, ["creditInput", "priorGifts"], FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
  // 조특법 §30의5①·§30의6① 특례 증여자 요건 — 상속인 관계로 판정(공용 priorGiftSchema 금지 · ⑧ validateInheritanceTaxInput과 같은 술어)
  refineSpecialDonee(d.preGiftsWithin10Years as PriorGift[] | undefined, d.heirs, ["preGiftsWithin10Years"], ctx);
  refineSpecialDonee(d.creditInput?.priorGifts as PriorGift[] | undefined, d.heirs, ["creditInput", "priorGifts"], ctx);
  // 수증자가 피상속인과의 관계를 고르지 않은 수유자(§53) — ⑧ validateInheritanceTaxInput과 같은 술어
  refineLegateeKinship(d.preGiftsWithin10Years as PriorGift[] | undefined, d.heirs, ["preGiftsWithin10Years"], ctx);
  refineLegateeKinship(d.creditInput?.priorGifts as PriorGift[] | undefined, d.heirs, ["creditInput", "priorGifts"], ctx);
  // 조특법 §30의5①·§30의6① 한도 초과 특례 행 — ⑧ validateInheritanceTaxInput과 같은 술어 (결정 2-1 ①)
  refineSpecialTreatmentLimit(d.preGiftsWithin10Years as PriorGift[] | undefined, ["preGiftsWithin10Years"], ctx);
  refineSpecialTreatmentLimit(d.creditInput?.priorGifts as PriorGift[] | undefined, ["creditInput", "priorGifts"], ctx);
  // 자동값을 계산하지 않는 특례 행(§30의6② 다수 수증자·수증자 미선택)의 빈·예전 기납부 증여세 — ⑧과 같은 술어
  refineSpecialDirectTax(d.preGiftsWithin10Years as PriorGift[] | undefined, ["preGiftsWithin10Years"], ctx);
  refineSpecialDirectTax(d.creditInput?.priorGifts as PriorGift[] | undefined, ["creditInput", "priorGifts"], ctx);
  // 사전증여 행 과세표준 > 증여재산가액(앞 회차 합산 ⑤ 오입력) — ⑧ validateInheritanceTaxInput과 같은 술어·문구(RO2612 별건 3 결정 3-2)
  refinePriorGiftTaxBase(d.preGiftsWithin10Years as PriorGift[] | undefined, ["preGiftsWithin10Years"], ctx);
  refinePriorGiftTaxBase(d.creditInput?.priorGifts as PriorGift[] | undefined, ["creditInput", "priorGifts"], ctx);
  // 수증자를 고르지 않은 행의 관계·증여 당시 미성년 여부(§53) — ⑧ validateInheritanceTaxInput과 같은 술어
  refineManualPriorGift(d.preGiftsWithin10Years as PriorGift[] | undefined, d.deathDate, d.heirs, ["preGiftsWithin10Years"], ctx);
  refineManualPriorGift(d.creditInput?.priorGifts as PriorGift[] | undefined, d.deathDate, d.heirs, ["creditInput", "priorGifts"], ctx);
  refineStockPremiumEra(d.estateItems, d.deathDate, "estateItems", ctx);
  refineStockAppraisal(d.estateItems, d.deathDate, "estateItems", ctx);
  refineTrustFirstIncome(d.estateItems, d.deathDate, "estateItems", ctx);
  // 영리법인 주주의 납부의무자 범위(상속개시일별) — ⑧ validateInheritanceTaxInput과 같은 술어
  //   (deductionInput.heirs에도 같은 상속인이 실리지만 엔진은 상위 heirs의 주주만 읽는다)
  const sh = corporateShareholderEraIssue(d.heirs, d.deathDate);
  if (sh) add(ctx, ["heirs", sh.heirIndex, "shareholders", sh.shareholderIndex, "relation"], sh.message);
  // 「입력된 상속인」 연결은 상속인이어야 한다 — ⑧과 같은 술어
  const link = corporateShareholderHeirLinkIssue(d.heirs as Heir[]);
  if (link) add(ctx, ["heirs", link.heirIndex, "shareholders", link.shareholderIndex, "heirRef"], link.message);
  // #6 생년월일 — 엔진은 상위 `heirs`(세대생략 미성년·사전증여 미성년)와 `deductionInput.heirs`
  // (인적공제 §20①)를 각각 읽는다. ④는 두 곳에 같은 상속인을 싣는다.
  const birth = "자연인 상속인은 생년월일(또는 생년월일을 도출할 주민등록번호)이 필요합니다 (상속세 및 증여세법 §20①2호~4호 만 나이)";
  d.heirs.forEach((h, i) => heirLacksBirthDateSource(h) && add(ctx, ["heirs", i, "birthDate"], birth));
  d.deductionInput.heirs.forEach(
    (h, i) => heirLacksBirthDateSource(h) && add(ctx, ["deductionInput", "heirs", i, "birthDate"], birth),
  );
  // 동거가족 생년월일 — ⑧·1단계 진행과 같은 술어
  for (const iss of cohabitantBirthDateIssues(d.deductionInput.cohabitantDependents))
    add(ctx, ["deductionInput", "cohabitantDependents", iss.index, "birthDate"], iss.message);
  // 태아 표시 ↔ 생년월일 모순 · 태아 수증자 — ⑧·1단계 진행과 같은 술어. 상속인은 두 곳에 실린다
  const fetusAt = (prefix: (string | number)[], heirs: unknown, cohabitantDependents?: unknown) => {
    for (const iss of fetusAndBirthDateIssues({
      heirs: heirs as Heir[],
      cohabitantDependents: cohabitantDependents as CohabitantDependent[] | undefined,
      deathDate: d.deathDate,
    }))
      add(ctx, [...prefix, iss.scope, iss.index, "birthDate"], iss.message);
  };
  fetusAt([], d.heirs);
  fetusAt(["deductionInput"], d.deductionInput.heirs, d.deductionInput.cohabitantDependents);
  // 같은 사람을 두 번 넣은 입력(상속인끼리·동거가족) — ⑧·1단계 진행과 같은 술어. 인적공제는 deductionInput의 두 목록을 읽는다
  for (const iss of duplicateHeirIssues(d.deductionInput.heirs as Heir[]))
    add(ctx, ["deductionInput", "heirs", iss.index, "birthDate"], iss.message);
  for (const iss of duplicateCohabitantIssues(
    d.deductionInput.heirs,
    d.deductionInput.cohabitantDependents as CohabitantDependent[] | undefined,
  ))
    add(ctx, ["deductionInput", "cohabitantDependents", iss.index, "birthDate"], iss.message);
  for (const [path, priorGifts] of [
    [["preGiftsWithin10Years"], d.preGiftsWithin10Years],
    [["creditInput", "priorGifts"], d.creditInput?.priorGifts],
  ] as const)
    for (const iss of fetusAndBirthDateIssues({ heirs: d.heirs as Heir[], priorGifts: priorGifts as PriorGift[] | undefined, deathDate: d.deathDate }))
      if (iss.scope === "priorGifts") add(ctx, [...path, iss.index, "doneeId"], iss.message);
  // §20①4호 장애인공제 — 상속개시일에 쓸 생명표가 없으면 기대여명 직접 입력 (⑧과 같은 leaf)
  const statutoryIds = statutoryHeirIds(d.deductionInput.heirs);
  d.deductionInput.heirs.forEach((h, i) => {
    if (!statutoryIds.has(h.id)) return; // 수유자·뒤 순위 친족은 공제 대상이 아니다 (⑧과 같은 술어)
    const m = disabledLifeTableMessage(h, d.deathDate || undefined, "장애인 상속인");
    if (m) add(ctx, ["deductionInput", "heirs", i, "lifeExpectancyOverride"], m);
  });
  (d.deductionInput.cohabitantDependents ?? []).forEach((dep, i) => {
    const m = disabledLifeTableMessage(dep, d.deathDate || undefined, "동거가족");
    if (m) add(ctx, ["deductionInput", "cohabitantDependents", i, "lifeExpectancyOverride"], m);
  });
  // §23 재해손실 — 재산·금액·재난 발생일(⑧과 같은 술어). 예금 미수이자는 ⑭가 넣은 뒤의 평가액으로 본다
  if (d.deductionInput.casualtyLoss) {
    const estateItems = injectSavingsAccrualForItems(d.estateItems as EstateItem[], d.deathDate, "deathDate");
    const ctxOf = d as Pick<InheritanceTaxInput, "deathDate" | "decedentType" | "foreignAddressHeir">;
    for (const iss of casualtyLossIssues(d.deductionInput.casualtyLoss, { ...ctxOf, estateItems }))
      if (!iss.outOfPeriod) add(ctx, ["deductionInput", "casualtyLoss", ...iss.path], iss.message);
  }
  // §22② 최대주주 — 다른 칸의 최대주주 답과 어긋나면 고를 때까지 막는다(⑧·단계 진행과 같은 술어)
  for (const iss of section22ConflictIssues({ ...d, estateItems: d.estateItems as EstateItem[], deductionInput: d.deductionInput as InheritanceDeductionInput }))
    add(ctx, iss.path, iss.message);
  // #11 §23의2① 주택부수토지 면적한도 — 전부 또는 전무
  for (const k of ancillaryLandMissingKeys(d.deductionInput))
    add(ctx, ["deductionInput", k], ANCILLARY_LAND_PARTIAL_MESSAGE);
  // 동거하지 못한 사유 「요양」의 질병 요건 — ⑧·단계 진행과 같은 술어
  const med = cohabitMedicalUnanswered(d.deductionInput.heirs as Heir[], d.deathDate);
  if (med)
    add(ctx, ["deductionInput", "heirs", med.heirIndex, "cohabitReasons", med.reasonIndex, "needsOverOneYearTreatment"], med.message);
  // §18의2 중견 매출 — 칸이 상속개시일에 따라 달라 ⑧과 같은 함수를 여기서 부른다(중소 자산총액은 가업 스키마가 본다)
  const fbSize = (d.deductionInput as InheritanceDeductionInput).familyBusiness;
  if (fbSize?.enterpriseSize === "medium") {
    const message = validateFamilyBusinessEnterpriseSize(fbSize, d.deathDate || undefined);
    if (message)
      add(ctx, ["deductionInput", "familyBusiness", usesPriorYearRevenue(d.deathDate) ? "priorYearRevenue" : "averageRevenue3Y"], message);
  }
  // §18의2 가업상속인·재직구간·추가 가업 재산 — ⑧과 같은 술어
  for (const iss of familyBusinessInputIssues(d.deductionInput as InheritanceDeductionInput, d.deductionInput.heirs as Heir[], d.estateItems as EstateItem[], d.deathDate))
    add(ctx, ["deductionInput", "familyBusiness", ...iss.path], iss.message);
  for (const iss of familyBusinessLeasedValueIssues(d.deductionInput as InheritanceDeductionInput, d.estateItems as EstateItem[], d.deathDate))
    add(ctx, iss.path, iss.message);
  // §23의2 동거주택 상속인별 지분(협의분할) 미입력 — 엔진 share_missing·⑧과 같은 술어
  const csi = cohabitShareIssue(d.estateItems as EstateItem[], d.deductionInput, d.decedentType);
  if (csi) add(ctx, csi.path, csi.message);
  // 상속인·수유자가 아닌 사람에게 배분(자산·채무·추정·비과세) — ⑧ validateInheritanceTaxInput·단계 진행과 같은 술어
  const allocated = d as unknown as Parameters<typeof nonPayerAllocationIssues>[0];
  for (const iss of nonPayerAllocationIssues(allocated)) add(ctx, iss.path, iss.message);
  // 채무·공과금의 배분 합계 ≠ 금액 — ⑧·단계 진행과 같은 규칙
  (d.debtItems as DebtItem[] | undefined)?.forEach((item, i) => {
    const message = validateDebtItemAllocations(item);
    if (message) add(ctx, ["debtItems", i, "heirAllocations"], message);
  });
  // 법정상속인 없는 신고의 부담자 미지정 채무·공과금·장례비 — ⑧·단계 진행과 같은 술어
  const unassignedDebt = unassignedDebtIssue(d as unknown as Parameters<typeof unassignedDebtIssue>[0]);
  if (unassignedDebt) add(ctx, unassignedDebt.path, unassignedDebt.message);
  // 추정상속재산의 상속인 아닌 배분 — ⑧과 같은 술어 (N-20 · Q-19)
  for (const iss of presumedNonHeirAllocationIssues(allocated)) add(ctx, iss.path, iss.message);
  // §16② 확정 불가 구간의 출연받은 사업연도 — ⑧·단계 진행과 같은 술어
  const opened = d as unknown as Pick<InheritanceTaxInput, "deathDate" | "decedentType" | "foreignAddressHeir" | "exemptions">;
  opened.exemptions?.forEach((ex, i) => {
    const message = relatedStockBusinessYearIssue(ex, opened);
    if (message) add(ctx, ["exemptions", i, "relatedStockBusinessYear"], message);
  });
  // 비과세·불산입 인정액 합 > 상속재산가액 — ⑧·단계 진행과 같은 헬퍼 (부표 1 Q4)
  const over = exemptionOverEstateIssue({ ...opened, estateItems: d.estateItems as EstateItem[] });
  if (over) add(ctx, ["exemptions"], over);
  // 상속인이 아닌 곳이 받은 사건의 비과세·불산입 받은 사람 — ⑧·단계 진행과 같은 술어 (N-07)
  const recipient = exemptRecipientUnassignedIssue(opened.exemptions, d.estateItems as EstateItem[], d.heirs as Heir[]);
  if (recipient) add(ctx, ["exemptions"], recipient);
  // 비과세·불산입의 상속인별 몫 > 받은 재산 · 순 금융재산·영농 직접 입력 > 상속재산가액 — ⑧·단계 진행과 같은 헬퍼
  const whole = d as unknown as InheritanceTaxInput;
  const overReceived = exemptOverReceivedIssue(whole);
  if (overReceived) add(ctx, ["exemptions"], overReceived);
  const directOver = directDeductionOverEstateIssue(whole);
  if (directOver) add(ctx, ["deductionInput", directOver.field], directOver.message);
  // 2016.2.5. 전 상속의 영농 상속인 미상 — ⑧·5단계 진행과 같은 술어
  const farmingUnknown = farmingQualificationRequiredIssue(whole);
  if (farmingUnknown) add(ctx, ["deductionInput", "farming"], farmingUnknown);
  // 배우자 실제 상속액 상한 — ⑧·4단계 진행과 같은 헬퍼 (N-33)
  const spouseCap = spouseActualOverCapIssue(d as unknown as Parameters<typeof spouseActualOverCapIssue>[0]);
  if (spouseCap) add(ctx, ["deductionInput", "spouseActualAmount"], spouseCap);
  // #10 §30 단기재상속 — 분모·전의 산출세액
  const st = shortTermReinheritIssue(d.creditInput, d.deathDate);
  if (st) add(ctx, ["creditInput", ...st.path], st.message);
  // §69 과소신고 — 신고한 과세표준 (⑧과 같은 술어)
  const reported = reportedTaxBaseIssue(d as unknown as Parameters<typeof reportedTaxBaseIssue>[0]);
  if (reported) add(ctx, ["creditInput", "reportedTaxBase"], reported);
  // §29 외국납부세액공제 — 거주자의 사망 요건 · 국외 상속재산 과세표준·외국세액은 함께(⑧과 같은 술어)
  const fr =
    foreignTaxResidencyIssue(d.creditInput, d.decedentType) ??
    foreignTaxBaseMissingIssue(d.creditInput, d.decedentType) ??
    foreignTaxPaidMissingIssue(d.creditInput);
  if (fr) add(ctx, ["creditInput", ...fr.path], fr.message);
}

const PRIOR_MESSAGES: Record<PriorRoundRequiredField, string> = {
  donor: "사전증여 증여자(donor)가 필요합니다 (§47 합산 그룹 판정)",
  farmlandReductionAmount: "§71 농지 감면 회차는 감면받은 증여세액이 필요합니다 (조세특례제한법 §133④ 5년간 증여세감면한도액 1억원)",
  sameDonorAsCurrent: "이번 증여자와 같은 사람인지(sameDonorAsCurrent)를 지정해야 합니다 (상속세 및 증여세법 §47② 동일인 합산)",
  giftTaxBase: "동일인 합산 회차는 그 회차 합산과세표준이 필요합니다 (상속세 및 증여세법 §58②)",
  computedTax: "동일인 합산 회차는 그 회차 산출세액이 필요합니다 (상속세 및 증여세법 §58①)",
  additionalGenerationSkipSurcharge: "세대생략 회차는 그 회차 추가 할증세액이 필요합니다 (상속세 및 증여세법 §57)",
  roundMarriageBirthDeduction: ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE,
};

interface GiftRequiredShape {
  donor: GiftDonorRelation;
  isSubstituteGift?: boolean;
  giftDate: string;
  giftItems: Parameters<typeof nomineeAggregationGate>[0]["giftItems"];
  priorGiftsWithin10Years: (Parameters<typeof missingPriorRoundInputs>[0] &
    Parameters<typeof nomineeAggregationGate>[0]["priorGifts"][number])[];
  creditInput: {
    foreignTaxPaid?: number;
    foreignGiftTaxBase?: number;
    specialTreatment?: "startup" | "family_business";
    specialTreatmentDoneeAge?: number;
    specialTreatmentDonorAge?: number;
    specialTreatmentDoneeMarried?: boolean;
  };
  deductionInput: Pick<
    GiftDeductionInput,
    | "donorRelation" | "priorUsedDeduction" | "spouseDeductedBefore2003" | "marriageExemption" | "birthExemption"
    | "priorUsedMarriageBirthDeduction"
  >;
  donorPaysGiftTax?: boolean;
  donorHasJointLiability?: boolean;
  exemptions?: Parameters<typeof priorGiftsNotUsed>[3];
}

/**
 * 증여세 본체(`giftTaxInputSchema`) superRefine 에서 호출 — ⑧ `gift-tax-form-validate.ts` 사전증여·외국납부 블록의 거울
 * @param exclusionPriors §30의5⑭·§30의6⑦ 기록 행 공존 판정 대상 — 단건은 그 건 목록, 동시증여는 모든 건 특례 행 합집합
 */
export function refineGiftRequiredInputs(
  data: GiftRequiredShape,
  ctx: Ctx,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior> = data.priorGiftsWithin10Years,
): void {
  // 이번 증여가 §71 감면 농지면 앞 감면 농지는 전액 합산 — 엔진·⑧과 같은 행으로 판정(행 순서는 그대로라 오류 경로도 같다)
  const currentFarmland = hasReducedFarmlandItem(data.giftItems);
  data = { ...data, priorGiftsWithin10Years: priorRowsForCurrentRound(data.priorGiftsWithin10Years, data.giftItems, data.giftDate) };
  refineGiftDateEraInputs(data, ctx);
  refineStockPremiumEra(data.giftItems, data.giftDate, "giftItems", ctx);
  refineStockAppraisal(data.giftItems, data.giftDate, "giftItems", ctx);
  refineTrustFirstIncome(data.giftItems, data.giftDate, "giftItems", ctx);
  data.priorGiftsWithin10Years.forEach((p, i) => {
    // 증여일 공란·이번 증여일보다 뒤(상증법 §47② — 같은 날은 허용) — ⑧ priorGiftRowsError와 같은 술어·문구
    const dateIssue = priorGiftDateIssue(p.giftDate, data.giftDate, "gift");
    if (dateIssue) add(ctx, ["priorGiftsWithin10Years", i, "giftDate"], dateIssue);
    for (const f of missingPriorRoundInputs(p, data.donor, data.giftDate, isNomineeGeneralStreamFiling(data.giftItems, data.giftDate)))
      add(ctx, ["priorGiftsWithin10Years", i, f], PRIOR_MESSAGES[f]);
    // 그 회차 혼인·출산 공제액 > 0 인데 쓸 수 없는 행(2024.1.1. 전·비직계존속·특례·§71 감면농지) — ⑧ priorGiftRowsError와 같은 술어
    const roundMbIssue = roundMarriageBirthRowIssue(p, currentFarmland);
    if (roundMbIssue) add(ctx, ["priorGiftsWithin10Years", i, "roundMarriageBirthDeduction"], roundMbIssue);
    // 조특법 §30의5①·§30의6① 특례 증여자 요건 — 행의 donor로 판정(공용 priorGiftSchema 금지 · ⑧ priorGiftRowsError와 같은 술어)
    const specialDonor = giftPriorSpecialDonorIssue(p);
    if (specialDonor) add(ctx, ["priorGiftsWithin10Years", i, "specialTreatmentType"], specialDonor);
    // 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 행 공존(증여세 목록은 모두 같은 수증자) — ⑧ priorGiftRowsError와 같은 술어
    const specialExclusion = giftPriorSpecialExclusionIssue(p, exclusionPriors);
    if (specialExclusion) add(ctx, ["priorGiftsWithin10Years", i, "specialTreatmentType"], specialExclusion);
    // 조특법 §30의5①·§30의6① 증여일 시행본 과세가액 한도 — ⑧ priorGiftRowsError와 같은 술어
    const specialLimit = giftPriorSpecialLimitIssue(data.priorGiftsWithin10Years, i);
    if (specialLimit) add(ctx, ["priorGiftsWithin10Years", i, "specialTreatmentType"], specialLimit);
  });
  const nomineeBlock = nomineeAggregationGate({
    giftItems: data.giftItems,
    priorGifts: data.priorGiftsWithin10Years,
    giftDate: data.giftDate,
    donor: data.donor,
    specialTreatment: data.creditInput.specialTreatment,
    grossUp: data.donorPaysGiftTax === true && data.donorHasJointLiability !== true,
  });
  if (nomineeBlock) add(ctx, nomineeBlock.path, nomineeBlock.message);
  // §58② drop-out 직전 회차 공제를 입력만으로 구할 수 없음 · §58① ⑭ 뺄셈 전제 깨짐 — ⑧ `gift-tax-form-validate.ts`(2·3단계)와 같은 술어
  //   엔진이 앞 증여를 쓰지 않는 신고(`priorGiftsNotUsed`)는 막지 않는다
  //   route처럼 §63④ 예금 미수이자를 채운 재산으로 본다(API 직접 호출)
  const engineItems = injectSavingsAccrualForItems(data.giftItems, data.giftDate, "giftDate");
  const usedPriors = priorGiftsNotUsed(engineItems, data.giftDate, data.donorPaysGiftTax, data.exemptions) ? [] : (data.priorGiftsWithin10Years as PriorGift[]);
  const substitute = data.donor === "grandparent" && data.isSubstituteGift;
  const dropoutIssue = giftDropoutPriorDeductionIssue(
    data.giftDate, data.donor, usedPriors, substitute, data.deductionInput.priorUsedDeduction,
  );
  if (dropoutIssue) add(ctx, ["priorGiftsWithin10Years"], dropoutIssue);
  // §58① 단서(부과제척기간 만료 회차) 계산 불가 조합 — ⑧ `gift-tax-form-validate.ts`(2·3단계·동시증여 추가 건)와 같은 술어
  const timeBarredIssue = giftPriorTimeBarredIssue(data.giftDate, data.donor, usedPriors);
  if (timeBarredIssue) add(ctx, ["priorGiftsWithin10Years"], timeBarredIssue);
  if (foreignGiftTaxBaseMissing(data.creditInput.foreignTaxPaid, data.creditInput.foreignGiftTaxBase))
    add(ctx, ["creditInput", "foreignGiftTaxBase"], "외국납부세액이 있으면 국외 증여재산 과세표준이 필요합니다 (상속세 및 증여세법 §59 · 같은 법 시행령 §48에서 준용하는 §21① 한도)");
}

/** 상속세 사전증여 행 증여일 공란·개시일 뒤 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refinePriorGiftDates(rows: PriorGift[] | undefined, deathDate: string, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((g, i) => {
    const m = priorGiftDateIssue(g.giftDate, deathDate, "inheritance");
    if (m) add(ctx, [...base, i, "giftDate"], m);
  });
}

/** 상속세 사전증여 특례 행 수증자 관계 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineSpecialDonee(
  rows: PriorGift[] | undefined,
  heirs: InheritanceRequiredShape["heirs"],
  base: Path,
  ctx: Ctx,
): void {
  (rows ?? []).forEach((g, i) => {
    const m = inheritancePriorSpecialDoneeIssue(g, heirs);
    if (m) add(ctx, [...base, i, "specialTreatmentType"], m);
  });
}

/** 상속세 사전증여 수증자 미선택 행의 수증자 이름·관계·미성년 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」 첫 위반) */
function refineManualPriorGift(
  rows: PriorGift[] | undefined,
  deathDate: string,
  heirs: readonly Heir[] | undefined,
  base: Path,
  ctx: Ctx,
): void {
  const list = rows ?? [];
  list.forEach((_, i) => {
    for (const iss of inheritanceManualPriorGiftIssuesAt(list, i, deathDate || undefined, heirs)) add(ctx, [...base, i, iss.field], iss.message);
  });
}

/** 상속세 사전증여 수증자가 관계 미입력 수유자 — 회차 경로(doneeId)마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineLegateeKinship(
  rows: PriorGift[] | undefined,
  heirs: InheritanceRequiredShape["heirs"],
  base: Path,
  ctx: Ctx,
): void {
  (rows ?? []).forEach((g, i) => {
    const m = inheritancePriorGiftLegateeKinshipIssue(g, heirs);
    if (m) add(ctx, [...base, i, "doneeId"], m);
  });
}

/** 상속세 사전증여 특례 행 수증자 필수 — 회차 경로(doneeId)마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineSpecialTreatmentDonee(rows: PriorGift[] | undefined, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((g, i) => {
    const m = checkSpecialTreatmentDoneeRule(g);
    if (m) add(ctx, [...base, i, "doneeId"], m);
  });
}

/** 상속세 사전증여 특례 행 — 같은 수증자의 두 유형 공존(§30의5⑭·§30의6⑦). 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineSpecialExclusion(rows: PriorGift[] | undefined, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((_, i, all) => {
    const m = inheritancePriorSpecialExclusionIssue(all, i);
    if (m) add(ctx, [...base, i, "specialTreatmentType"], m);
  });
}

/** 상속세 사전증여 특례 행 한도 초과 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineSpecialTreatmentLimit(rows: PriorGift[] | undefined, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((_, i, all) => {
    const m = checkSpecialTreatmentLimitRule(all, i);
    if (m) add(ctx, [...base, i, "specialTreatmentType"], m);
  });
}

/** 상속세 사전증여 특례 행 기납부 증여세 직접 입력 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refineSpecialDirectTax(rows: PriorGift[] | undefined, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((_, i, all) => {
    const m = specialPriorGiftDirectTaxIssue(all, i);
    if (m) add(ctx, [...base, i, "giftTaxPaid"], m);
  });
}

/** 상속세 사전증여 행 과세표준 > 증여재산가액 — 회차 경로마다 같은 문구(⑧은 「사전증여 N: …」) */
function refinePriorGiftTaxBase(rows: PriorGift[] | undefined, base: Path, ctx: Ctx): void {
  (rows ?? []).forEach((g, i) => {
    const m = inheritancePriorGiftTaxBaseIssue(g);
    if (m) add(ctx, [...base, i, "giftTaxBase"], m);
  });
}

/** 증여일 연혁 게이트 — ⑧ `gift-tax-form-validate.ts`와 같은 술어(금번 증여일 하한 · 조특법 특례 신설일 · 부칙 §10 · §53의2) */
function refineGiftDateEraInputs(data: GiftRequiredShape, ctx: Ctx): void {
  if (giftDateBelowTaxFloor(data.giftDate)) add(ctx, ["giftDate"], PRE_2000_GIFT_TAX_MESSAGE);
  // 조특법 §30의5·§30의6 신설 전 증여 + 특례 — ⑧ `giftDeductionEraError`와 같은 술어(사전증여 행은 `priorGiftSchema`)
  const specialEra = specialTreatmentEraMessage(data.creditInput.specialTreatment, data.giftDate);
  if (specialEra) add(ctx, ["creditInput", "specialTreatment"], specialEra);
  // §30의5①·§30의6① 연령 요건 — 특례 선택 시 만 나이 미입력 차단(⑧ `specialTreatmentAgeMissingMessage`와 같은 술어).
  // 증여자 요건 불충족이면 묻지 않는다 — §57① 단서는 조부모일 때만 읽는다(엔진 specialTreatmentDonorIssue도 같다)
  const ageIssue = specialTreatmentAgeInputIssue(data.creditInput.specialTreatment, data.giftDate, data.creditInput, {
    donor: data.donor,
    isSubstituteGift: data.isSubstituteGift,
  });
  if (ageIssue) add(ctx, ["creditInput", ageIssue.field], ageIssue.message);
  // 법률 제6048호 부칙 §5 1호 — ⑧ `giftDeductionEraError`와 같은 술어
  if (giftPre2000GiftsOver30B(data.giftDate, data.donor, data.priorGiftsWithin10Years as PriorGift[]))
    add(ctx, ["priorGiftsWithin10Years"], PRE_2000_GIFTS_OVER_30B_MESSAGE);
  const d = data.deductionInput;
  if (spouseDeductedBefore2003Required(data.giftItems, d.donorRelation, data.giftDate)) {
    const issue = spouseDeductedBefore2003Issue(d.spouseDeductedBefore2003);
    if (issue) add(ctx, ["deductionInput", "spouseDeductedBefore2003"], issue);
  }
  if (marriageBirthBeforeEra(data.giftDate, d.donorRelation, d.marriageExemption, d.birthExemption)) {
    const field = (d.marriageExemption ?? 0) > 0 ? "marriageExemption" : "birthExemption";
    add(ctx, ["deductionInput", field], MARRIAGE_BIRTH_BEFORE_ERA_MESSAGE);
  }
  // 사전증여 행의 그 회차 혼인·출산 공제액 합 ↔ 이미 공제받은 혼인·출산 공제액(누계) — ⑧ `giftDeductionEraError`와 같은 술어
  const cumulativeIssue = roundMarriageBirthCumulativeIssue(
    data.priorGiftsWithin10Years,
    (d.marriageExemption ?? 0) + (d.birthExemption ?? 0),
    d.priorUsedMarriageBirthDeduction ?? 0,
    !isNomineeGeneralStreamFiling(data.giftItems, data.giftDate) &&
      isMarriageBirthEraDate(data.giftDate) &&
      isMarriageBirthEligibleRelation(d.donorRelation),
  );
  if (cumulativeIssue) add(ctx, ["deductionInput", "priorUsedMarriageBirthDeduction"], cumulativeIssue);
}
