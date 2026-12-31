/**
 * 가업이 둘 이상일 때의 기업별 판정 — 업종·규모(상증법 §18의2①·상증령 §15①②, 2016년은 상증법 §18②1),
 * 피상속인 지분·재직과 상속인 종사·임원·대표이사 취임(상증령 §15③ — 「해당 기업」·「영위기간」),
 * 기회발전특구 면제(§15㉕ 후단 「개별 기업별로 적용 여부를 판단」).
 * 엔진(공제·200% 판정)과 입력 화면 미리보기가 함께 쓴다. 규모·매출 시기 헬퍼도 여기 둔다.
 */
import { OFZ_POSTMGMT_FROM } from "../credits/family-business-postmgmt-input";
import { inheritanceFilingMonths } from "../inheritance-gift-filing-era";
import { statutoryHeirIds } from "../inheritance-legal-share";
import { FAMILY_BUSINESS_SCALE_THRESHOLD } from "../types/inheritance-gift.types";
import type { FamilyBusinessIneligibleReason, FamilyBusinessInheritanceInput, InheritanceDeductionInput } from "../types/inheritance-gift.types";
import type { FamilyBusinessDeductionDetail } from "../types/inheritance-family-business.types";
import { resolveFamilyBusinessHeirId, resolveFamilyBusinessRequirements } from "./family-business-autoderive";
import { isUsedAdditionalBusiness, lacksScaleUpConfirmation } from "./family-business-scale-up";
import { linkedAssetIds } from "./family-business-value";
import { INH } from "../legal-codes";

// ─── 규모·특구 시기 ───

/**
 * 중견기업 매출 임계 — 상속개시일 시기별 (상증령 §15②3 개정연혁, 계획서 §5-6 / PDF 367p).
 *
 * deathDate 미입력·2011 이전 → 현행 5천억 fallback (회귀 0).
 *   2023.1.1.~ 5천억 / 2022 4천억 / 2014~2021 3천억 / 2013 2천억 / 2011~2012 1500억.
 * (중소기업 자산총액 5천억(근거는 `smeAssetBasis`)은 별도 — 본 헬퍼는 중견 매출 전용.)
 */
export function getMediumRevenueThresholdByDate(deathDate?: string): number {
  if (!deathDate) return FAMILY_BUSINESS_SCALE_THRESHOLD;
  if (deathDate >= "2023-01-01") return 500_000_000_000; // 5천억
  if (deathDate >= "2022-01-01") return 400_000_000_000; // 4천억
  if (deathDate >= "2014-01-01") return 300_000_000_000; // 3천억
  if (deathDate >= "2013-01-01") return 200_000_000_000; // 2천억
  if (deathDate >= "2011-01-01") return 150_000_000_000; // 1500억
  return FAMILY_BUSINESS_SCALE_THRESHOLD; // 2011 이전 미모델 → 현행 fallback
}

/** 기회발전특구 대표이사 취임 요건 면제(상증령 §15㉕) — 대통령령 제34267호 부칙 §2. 화면·엔진 공용 */
export function appliesFamilyBusinessOfzException(deathDate: string | undefined): boolean {
  return !deathDate || deathDate >= OFZ_POSTMGMT_FROM;
}

/** 법률 제14388호 부칙 §2 — 중견 매출을 3개년 평균으로 보는 것은 이 날 이후 상속부터. 그 전은 직전 사업연도 */
const FB_3Y_REVENUE_LAW_FROM = "2017-01-01";
/** 상증령 §15②3호(3개년 평균) 시행일 — 그 전 구간은 법과 영의 문언이 다르다 */
export const FB_3Y_REVENUE_DECREE_FROM = "2017-02-07";

/** 중견 매출 판정에 직전 사업연도 칸(priorYearRevenue)을 쓰는 상속인가. 화면·⑧·⑫·엔진 공용 */
export function usesPriorYearRevenue(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate < FB_3Y_REVENUE_LAW_FROM;
}

/** 법은 3개년 평균, 시행 중이던 영은 직전 사업연도를 적은 구간 (2017.1.1.~2.6.) */
export function hasMediumRevenueWordingGap(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate >= FB_3Y_REVENUE_LAW_FROM && deathDate < FB_3Y_REVENUE_DECREE_FROM;
}

/**
 * 중소기업 정의를 조특법 §5①에서 끌어 쓰던 시기 (2017.2.6. 이전 상속).
 * 상증령 §15①1~3호(자산총액은 3호)는 대통령령 제27835호(2017.2.7.) 부칙 §2에 따라 그 뒤 상속부터다.
 * 그 전 §15①은 호가 없고, 자산총액 5천억원은 조특령 §2① 단서에 있었다.
 */
export function usesTaxActSmeDefinition(deathDate: string | undefined): boolean {
  return !!deathDate && deathDate < FB_3Y_REVENUE_DECREE_FROM;
}

/** 중소기업 자산총액 요건의 근거 — 화면·⑧·결과 사유 공용 */
export function smeAssetBasis(deathDate: string | undefined): string {
  return usesTaxActSmeDefinition(deathDate) ? "상증령 §15①·조특령 §2① 단서" : "상증령 §15①3호";
}

/** 2016.12.31. 이전 상속의 중견 매출 요건 근거 — 그 시기 상증령에는 §15②3호가 없다 */
export const PRIOR_YEAR_REVENUE_BASIS = `${INH.FAMILY_BUSINESS_DEDUCTION_PRE2023}·구 상증령 §15③`;

/** 규모 요건의 근거 — 2017.2.6. 이전의 §15②는 중견 정의가 아니다. `size`를 모르면 둘 다 가리킨다 */
export function enterpriseSizeBasis(deathDate: string | undefined, size?: "sme" | "medium"): string {
  if (!usesTaxActSmeDefinition(deathDate)) return "상증령 §15①②";
  if (size === "medium") return usesPriorYearRevenue(deathDate) ? PRIOR_YEAR_REVENUE_BASIS : INH.FAMILY_BUSINESS_DEDUCTION_PRE2023;
  return size === "sme" ? smeAssetBasis(deathDate) : `${INH.FAMILY_BUSINESS_DEDUCTION_PRE2023}·상증령 §15①`;
}

// ─── 기업별 판정 ───

type ScaleFields = Pick<FamilyBusinessInheritanceInput, "totalAssets" | "averageRevenue3Y" | "priorYearRevenue"> & {
  enterpriseSize?: "sme" | "medium";
};

/** 중소 = 자산총액 5천억 이상, 중견 = 시기별 매출 임계 이상. 빈칸은 ⑧·⑫가 막는다 */
export function exceedsEnterpriseSize(b: ScaleFields, deathDate: string | undefined): boolean {
  if (b.enterpriseSize === "medium") {
    const revenue = usesPriorYearRevenue(deathDate) ? b.priorYearRevenue : b.averageRevenue3Y;
    return (revenue ?? 0) >= getMediumRevenueThresholdByDate(deathDate);
  }
  return (b.totalAssets ?? 0) >= FAMILY_BUSINESS_SCALE_THRESHOLD;
}

export function isOfzExemptBusiness(
  b: Pick<FamilyBusinessInheritanceInput, "isInOpportunityDevelopmentZone" | "ofzWorkforceRatio50PlusMet">,
  deathDate: string | undefined,
): boolean {
  return appliesFamilyBusinessOfzException(deathDate)
    && b.isInOpportunityDevelopmentZone === true
    && b.ofzWorkforceRatio50PlusMet === true;
}

/** 기업 하나만 빼면 되는 사유 — 다른 사유(상속인의 나이·지위, 비거주자 등)는 공제 전체에 걸린다 */
export type FamilyBusinessExclusionReason = Extract<
  FamilyBusinessIneligibleReason,
  | "industry_not_eligible"
  | "enterprise_size_exceeded"
  | "scale_up_from_sme_unconfirmed"
  | "decedent_majority_share_failed"
  | "decedent_ceo_requirement_failed"
  | "heir_engagement_short"
  | "heir_officer_not_appointed"
  | "heir_ceo_not_scheduled"
  | "medium_other_estate_exceeds_200pct"
>;

const PER_BUSINESS_REASONS: ReadonlySet<FamilyBusinessIneligibleReason> = new Set<FamilyBusinessExclusionReason>([
  "industry_not_eligible",
  "decedent_majority_share_failed",
  "decedent_ceo_requirement_failed",
  "heir_engagement_short",
  "heir_officer_not_appointed",
  "enterprise_size_exceeded",
  "scale_up_from_sme_unconfirmed",
  "heir_ceo_not_scheduled",
  "medium_other_estate_exceeds_200pct",
]);
export const isPerBusinessReason = (r: FamilyBusinessIneligibleReason) => PER_BUSINESS_REASONS.has(r);

type BusinessRequirementFields = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number] | FamilyBusinessInheritanceInput;

/**
 * 기업마다 판정하는 요건. 상속인의 나이·지위는 사람에게 한 번 보고, 배우자 충족 간주·65세 이전 사망(2년 종사 면제)은
 * 모든 기업에 같이 적용한다.
 *
 * @param person 주 가업 입력 — 위 사람 사정을 읽는다
 */
export function businessRequirementReasons(
  b: BusinessRequirementFields,
  person: Pick<FamilyBusinessInheritanceInput, "spouseFulfillsRequirements" | "decedentEarlyDeath">,
  deathDate: string | undefined,
): { decedentSide: FamilyBusinessExclusionReason[]; heirSide: FamilyBusinessExclusionReason[] } {
  const decedentSide: FamilyBusinessExclusionReason[] = [];
  if (!b.isEligibleIndustry) decedentSide.push("industry_not_eligible");
  if (exceedsEnterpriseSize(b, deathDate)) decedentSide.push("enterprise_size_exceeded");
  if (lacksScaleUpConfirmation(b, deathDate)) decedentSide.push("scale_up_from_sme_unconfirmed");
  if (b.businessType === "corporate" && !b.decedentMajorShareholdingMet) decedentSide.push("decedent_majority_share_failed");
  if (!b.decedentCEORequirementMet) decedentSide.push("decedent_ceo_requirement_failed");

  const heirSide: FamilyBusinessExclusionReason[] = [];
  if (!person.spouseFulfillsRequirements) {
    if (!(b.heirTwoYearEngagement || person.decedentEarlyDeath === true)) heirSide.push("heir_engagement_short");
    if (!b.heirOfficerByFilingDeadline) heirSide.push("heir_officer_not_appointed");
    // 라목 — 기회발전특구 특례를 갖춘 가업은 면제(§15㉕)
    if (!isOfzExemptBusiness(b, deathDate) && !b.heirCEOWithinTwoYears) heirSide.push("heir_ceo_not_scheduled");
  }
  return { decedentSide, heirSide };
}

export interface JudgedBusiness {
  /** 0 = 주 가업, k = 추가 가업 k번째 */
  key: number;
  operatingYears: number;
  medium: boolean;
  ofzExempt: boolean;
  /** 비어 있으면 통과. 200% 배제는 호출부가 덧붙인다 */
  reasons: FamilyBusinessExclusionReason[];
  /** 이 기업의 가업재산 — 주 가업은 어느 추가 가업에도 연결하지 않은 것 */
  assetIds: string[];
}

/**
 * @param fb 요건을 자동판정한 입력(`resolveFamilyBusinessInput`) — 주 가업의 요건과 상속인 사정
 * @param assetIds 「가업상속 재산」으로 분류한 자산 카드 전체
 * @returns 주 가업 + 재산이나 금액이 있는 추가 가업 (빈 행은 판정하지 않는다)
 */
export function judgeFamilyBusinesses(
  fb: FamilyBusinessInheritanceInput,
  deathDate: string | undefined,
  assetIds: readonly string[],
): JudgedBusiness[] {
  const list = fb.additionalFamilyBusinesses ?? [];
  const assets = assetIds.map((estateItemId) => ({ estateItemId }));
  const links = list.map((b) => linkedAssetIds(b, assets));
  const linked = new Set(links.flat());
  const judge = (
    b: FamilyBusinessInheritanceInput | (typeof list)[number],
    key: number,
    ids: string[],
  ): JudgedBusiness => {
    const { decedentSide, heirSide } = businessRequirementReasons(b, fb, deathDate);
    return {
      key,
      operatingYears: b.operatingYears,
      medium: b.enterpriseSize === "medium",
      ofzExempt: isOfzExemptBusiness(b, deathDate),
      reasons: [...decedentSide, ...heirSide],
      assetIds: ids,
    };
  };
  return [
    judge(fb, 0, assetIds.filter((id) => !linked.has(id))),
    ...list.flatMap((b, i) => (isUsedAdditionalBusiness(b, assetIds) ? [judge(b, i + 1, links[i])] : [])),
  ];
}

/** 주 가업을 뺄 때 공제를 잇는 첫 추가 가업 */
export function substituteCandidate(judged: readonly JudgedBusiness[]): JudgedBusiness | undefined {
  return judged.find((b) => b.key > 0 && b.reasons.length === 0 && b.operatingYears >= 10);
}

/**
 * 구 상증령의 「1명 전부」 판정에서 뺄 재산 — 빠진 추가 가업, 그리고 추가 가업이 대신하는(또는 2016년 확인이 없는) 주 가업의 것.
 * 그 밖에 빠진 주 가업은 남겨 「전부 상속」 사유도 함께 보인다.
 */
export function assetsOutsideSoleSuccessorCheck(judged: readonly JudgedBusiness[], hasSubstitute: boolean): Set<string> {
  return new Set(
    judged
      .filter((b) => b.reasons.length > 0 && (b.key > 0 || hasSubstitute || b.reasons.includes("scale_up_from_sme_unconfirmed")))
      .flatMap((b) => b.assetIds),
  );
}

/**
 * 가업상속인·생년월일을 정해 요건을 자동판정한다 — 공제 계산과 200% 판정이 같은 입력을 쓴다.
 * 가업상속인이 하나뿐이면 자동 선택(화면 `FamilyBusinessHeirSelector`·④와 같은 규칙).
 */
export function resolveFamilyBusinessInput(
  fb: FamilyBusinessInheritanceInput,
  ctx: Pick<InheritanceDeductionInput, "heirs" | "decedentType" | "foreignAddressHeir">,
  deathDate: string,
) {
  const heirId = resolveFamilyBusinessHeirId(ctx.heirs, fb.heirId);
  const birthDate = ctx.heirs.find((h) => h.id === heirId)?.birthDate ?? fb.heirBirthDate;
  return resolveFamilyBusinessRequirements(
    // C-13: 비거주자 요건(§18의2①)을 eligibility에 전달
    {
      ...fb,
      decedentType: ctx.decedentType,
      heirIsStatutory: heirId === undefined ? undefined : statutoryHeirIds(ctx.heirs).has(heirId),
    },
    birthDate,
    deathDate,
    inheritanceFilingMonths({ decedentType: ctx.decedentType, foreignAddressHeir: ctx.foreignAddressHeir }),
  );
}

/**
 * 결과에 싣는 판정 출처·값·면제. 개인사업에는 지분 요건이 없어 그 줄을 싣지 않고,
 * 보지 않은 요건(배우자 간주 충족 · 특구의 라목)은 까닭을 따로 싣는다.
 */
export function familyBusinessRequirementMeta(
  resolved: Pick<ReturnType<typeof resolveFamilyBusinessRequirements>, "source" | "resolvedInput">,
) {
  const input = resolved.resolvedInput;
  const source = { ...resolved.source } as Partial<typeof resolved.source>;
  if (input.businessType === "individual") delete source.decedentMajorShareholdingMet;
  const met = Object.fromEntries(
    Object.keys(source).map((key) => [key, input[key as keyof typeof source] === true]),
  );
  const waived: NonNullable<FamilyBusinessDeductionDetail["resolvedRequirements"]>["waived"] = input.spouseFulfillsRequirements
    ? { heirIsAdult: "spouse", heirTwoYearEngagement: "spouse", heirOfficerByFilingDeadline: "spouse", heirCEOWithinTwoYears: "spouse" }
    : isOfzExemptBusiness(input, input.deathDate) && !input.heirCEOWithinTwoYears
      ? { heirCEOWithinTwoYears: "ofz" }
      : undefined;
  return { source, met, ...(waived ? { waived } : {}) };
}
