/**
 * 가업상속공제 입력 검사 — ⑧(validateInheritanceTaxInput)과 ⑫(route Zod)가 같은 술어·문구를 쓴다.
 */
import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { appliesMediumOtherEstateLimit, usesPriorYearRevenue } from "@/lib/tax-engine/deductions/family-business";
import { appliesScaleUpRequirement, isUsedAdditionalBusiness } from "@/lib/tax-engine/deductions/family-business-scale-up";
import { familyBusinessDirectYears } from "@/lib/tax-engine/deductions/family-business";
import { enterpriseSizeBasis } from "@/lib/tax-engine/deductions/family-business";
import { validateFamilyBusinessEnterpriseSize } from "@/lib/calc/inheritance-validate-items";
import { familyBusinessAssetShares, familyBusinessValuesFor, linkedAssetIds, resolveFamilyBusinessHeirIds } from "@/lib/tax-engine/deductions/family-business-value";
import { familyBusinessAssetValuation, needsFamilyBusinessLeasedValue } from "@/lib/tax-engine/deductions/family-business-value";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import type { EstateItem, Heir, InheritanceDeductionInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";

export interface FamilyBusinessInputIssue {
  /** deductionInput.familyBusiness 아래 경로 */
  path: (string | number)[];
  message: string;
}

const businessName = (b: { label?: string }, i: number) => b.label?.trim() || `추가 가업 ${i + 1}`;

const yearsRequiredMessage = (deathDate: string | undefined) =>
  `가업 경영 연수를 입력하세요 — 직접 입력한 금액에도 경영기간별 공제한도를 적용합니다 (${inheritanceDeductionArticles(deathDate).familyDefinition}).`;

/**
 * 금액(공제액 또는 요건 객체 없이 가업상속재산가액)을 직접 입력했는데 경영 연수가 없다 — ⑧·⑫·4단계 진행이 함께 쓴다.
 * `familyBusinessInputIssues`는 요건 객체가 없으면 끝나므로 따로 둔다. path는 InheritanceTaxInput 기준.
 */
export function familyBusinessYearsIssue(
  di:
    | Pick<InheritanceDeductionInput, "familyBusiness" | "familyBusinessValue" | "familyBusinessYears" | "familyBusinessDirectAmount">
    | undefined,
  decedentType: string | undefined,
  deathDate?: string,
): FamilyBusinessInputIssue | null {
  if (!di || decedentType === "non_resident") return null;
  const typed = (di.familyBusinessDirectAmount ?? 0) > 0 || (!di.familyBusiness && (di.familyBusinessValue ?? 0) > 0);
  if (!typed || familyBusinessDirectYears(di) !== undefined) return null;
  return {
    path: di.familyBusiness ? ["deductionInput", "familyBusiness", "operatingYears"] : ["deductionInput", "familyBusinessYears"],
    message: yearsRequiredMessage(deathDate),
  };
}

/**
 * 추가 가업의 개인·법인 구분과 규모·매출 — 기업마다 판정하므로 기본값 없이 묻는다(상증법 §18의2①, 2016년은 §18②1).
 * ⑧·⑫·4단계 진행이 함께 쓴다. 공제액 직접 입력과 빈 행(재산·금액 없음)은 묻지 않는다. path는 familyBusiness 기준.
 */
export function additionalBusinessSizeIssues(
  di: Pick<InheritanceDeductionInput, "familyBusiness" | "familyBusinessDirectAmount"> | undefined,
  estateItems: EstateItem[],
  deathDate: string | undefined,
): FamilyBusinessInputIssue[] {
  if (!di?.familyBusiness || (di.familyBusinessDirectAmount ?? 0) > 0) return [];
  const assetIds = estateItems.filter((e) => e.familyBusinessCategory !== undefined).map((e) => e.id);
  return (di.familyBusiness.additionalFamilyBusinesses ?? []).flatMap((b, i) => {
    if (!isUsedAdditionalBusiness(b, assetIds)) return [];
    const issue = (field: string, message: string) => [
      { path: ["additionalFamilyBusinesses", i, field], message: `${businessName(b, i)} — ${message}` },
    ];
    if (b.businessType === undefined)
      return issue("businessType", `개인사업인지 법인인지 고르세요. 지분 요건은 법인 가업에만 적용합니다 (${familyBusinessRequirementCitation("share", deathDate).replace(/ 가$/, "")}).`);
    if (b.enterpriseSize === undefined) {
      const basis = appliesScaleUpRequirement(deathDate) ? inheritanceDeductionArticles(deathDate).familyBusiness : enterpriseSizeBasis(deathDate);
      return issue("enterpriseSize", `기업 규모(중소기업·중견기업)를 고르세요. 규모 요건은 기업마다 판정합니다 (${basis}).`);
    }
    const message = validateFamilyBusinessEnterpriseSize(b, deathDate);
    if (!message) return [];
    const revenueField = usesPriorYearRevenue(deathDate) ? "priorYearRevenue" : "averageRevenue3Y";
    return issue(b.enterpriseSize === "sme" ? "totalAssets" : revenueField, message);
  });
}

/**
 * 개인가업의 임대 중인 자산 — 임대 부분 가액을 비워 두면 임대분까지 공제되므로 묻는다(없으면 0).
 * ⑧·⑫·4단계 진행이 함께 쓴다. 공제액 직접 입력은 자산을 읽지 않아 묻지 않는다. path는 InheritanceTaxInput 기준.
 */
export function familyBusinessLeasedValueIssues(
  di: Pick<InheritanceDeductionInput, "familyBusiness" | "familyBusinessDirectAmount"> | undefined,
  estateItems: EstateItem[],
  deathDate: string | undefined,
): FamilyBusinessInputIssue[] {
  if (!di?.familyBusiness || (di.familyBusinessDirectAmount ?? 0) > 0) return [];
  return estateItems.flatMap((item, i) => {
    if (!needsFamilyBusinessLeasedValue(item)) return [];
    const issue = (message: string) => [
      { path: ["estateItems", i, "familyBusinessLeasedValue"], message: `${item.name?.trim() || `자산 ${i + 1}`} — ${message}` },
    ];
    const leased = item.familyBusinessLeasedValue;
    if (leased === undefined)
      return issue("가업 자산에 임대료·임대보증금이 있습니다. 재산 카드의 「가업」에서 임대 부분 가액을 입력하세요 (임대한 부분이 없으면 0 · 상증령 §15⑤1호).");
    const value = familyBusinessAssetValuation(item, deathDate);
    if (leased > value) return issue(`임대 부분 가액이 평가액 ${value.toLocaleString("ko-KR")}원보다 큽니다.`);
    return [];
  });
}

/**
 * 공제액을 직접 입력하면 요건을 판정하지 않으므로 묻지 않는다 — 추가 가업의 연수는 한도에만 쓰인다.
 * 연수 형식은 스키마가 항상 보므로 예외가 없다
 */
export function familyBusinessInputIssues(
  di: Pick<InheritanceDeductionInput, "familyBusiness" | "familyBusinessDirectAmount" | "familyBusinessValue"> | undefined,
  heirs: Heir[],
  estateItems: EstateItem[],
  deathDate: string | undefined,
): FamilyBusinessInputIssue[] {
  const fb = di?.familyBusiness;
  if (!fb) return [];
  const out: FamilyBusinessInputIssue[] = [];
  const additional = fb.additionalFamilyBusinesses ?? [];

  if (!Number.isInteger(fb.operatingYears))
    out.push({ path: ["operatingYears"], message: "가업 영위 연수는 만 연수(정수)로 입력하세요." });
  additional.forEach((b, i) => {
    if (!Number.isInteger(b.operatingYears))
      out.push({ path: ["additionalFamilyBusinesses", i, "operatingYears"], message: `${businessName(b, i)} — 영위 연수는 만 연수(정수)로 입력하세요.` });
  });
  if ((di?.familyBusinessDirectAmount ?? 0) > 0) return out;

  if (statutoryHeirIds(heirs).size > 1 && resolveFamilyBusinessHeirId(heirs, fb.heirId) === undefined)
    out.push({ path: ["heirId"], message: `가업상속인을 고르세요 — 공제는 가업상속인이 받은 가업재산에만 적용합니다 (${familyBusinessRequirementCitation("heir", deathDate)}·⑤).` });

  // 중견기업은 사람마다 몫이 있어야 200%를 판정한다 — 공동 가업상속인 몫(자산 카드) + 나머지(가업상속인) = 직접 입력한 가액
  const manualMain = di?.familyBusinessValue;
  const heirIds = resolveFamilyBusinessHeirIds(heirs, fb, deathDate);
  const anyMedium = fb.enterpriseSize === "medium" || additional.some((b) => b.enterpriseSize === "medium");
  if (anyMedium && appliesMediumOtherEstateLimit(deathDate) && manualMain !== undefined && heirIds.length > 1) {
    const coShare = familyBusinessValuesFor({ fb, shares: familyBusinessAssetShares(estateItems, heirs, deathDate), heirIds, ids: heirIds.slice(1) }).mainAuto;
    if (manualMain < coShare)
      out.push({
        path: ["coHeirIds"],
        message: `직접 입력한 가업상속재산가액 ${manualMain.toLocaleString("ko-KR")}원이 공동 가업상속인이 받은 몫 ${coShare.toLocaleString("ko-KR")}원보다 작습니다. 가액 칸을 비우거나, 공동 가업상속인 선택 또는 협의분할을 고치세요.`,
      });
  }

  // 법인 화면에만 있는 칸이다 — 개인사업이면 엔진도 읽지 않는다
  if (fb.businessType === "corporate" && fb.decedentCEORequirementMetOverride === undefined) {
    const i = (fb.decedentCEOPeriods ?? []).findIndex((p) => !p.startDate !== !p.endDate);
    if (i >= 0)
      out.push({ path: ["decedentCEOPeriods", i], message: `피상속인 대표이사 재직기간 ${i + 1}번째 줄에 취임일과 퇴임일을 모두 입력하세요 (재직 중이면 상속개시일).` });
  }

  const assets = estateItems.filter((e) => e.familyBusinessCategory !== undefined).map((e) => ({ estateItemId: e.id }));
  const used = new Set<string>();
  additional.forEach((b, i) => {
    const links = linkedAssetIds(b, assets);
    if (links.some((id) => used.has(id)))
      out.push({ path: ["additionalFamilyBusinesses", i, "estateItemIds"], message: `${businessName(b, i)} — 같은 자산을 두 가업에 넣었습니다. 한 가업에서만 고르세요.` });
    links.forEach((id) => used.add(id));
    if ((links.length > 0 || b.businessValue > 0) && b.operatingYears < 10)
      out.push({ path: ["additionalFamilyBusinesses", i, "operatingYears"], message: `${businessName(b, i)} — 영위 10년 미만은 가업이 아닙니다 (${inheritanceDeductionArticles(deathDate).familyDefinition} 가업 정의). 영위연수를 확인하세요.` });
    if (links.length === 0 && b.businessValue <= 0 && b.operatingYears >= 10)
      out.push({ path: ["additionalFamilyBusinesses", i, "estateItemIds"], message: `${businessName(b, i)} — 이 가업의 재산을 고르세요. (쓰지 않으면 추가 가업 항목을 삭제)` });
    // 주 가업은 분류한 자산을 모두 더한다 — 어느 카드가 이 가업의 것인지 모르면 같은 재산을 두 번 셀 수 있다
    if (links.length === 0 && b.businessValue > 0 && di?.familyBusinessValue === undefined)
      out.push({
        path: ["additionalFamilyBusinesses", i, "estateItemIds"],
        message: `${businessName(b, i)} — 이 가업의 재산을 자산 카드에서 「가업상속 재산」으로 분류한 뒤 여기서 고르세요. 금액만 넣으면 주 가업과 겹치는지 알 수 없습니다.`,
      });
  });
  out.push(...additionalBusinessSizeIssues(di, estateItems, deathDate));
  return out;
}
