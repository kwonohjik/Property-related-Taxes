/**
 * 영농상속공제(§18의3) 결과 고지 — 결과 「주의 사항」·PDF. 계산을 바꾸지 않는다.
 */
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { farmingExclusionNotes } from "@/lib/calc/farming-asset-eligibility";
import { farmingMissingAcquisitionNote } from "@/lib/calc/farming-asset-eligibility";
import { isHeirIncomeTestExempt } from "./inheritance-farming-deduction";
import { resolveEffectiveQualifiedHeirIds } from "./inheritance-farming-deduction";
import type { FarmingInheritanceInput } from "../types/inheritance-farming.types";
import type { ExemptionItemResult } from "../types/inheritance-exemption.types";
import type { InheritanceDeductionResult, InheritanceTaxInput } from "../types/inheritance-gift.types";

/** 소득을 보지 않은 상속인이 있는 경우 — 직접 해석례 없음 */
export const FARMING_HEIR_INCOME_EXEMPT_NOTICE =
  "직접 영농 종사 요건이 없는 상속인(영농후계자 · 피상속인 65세 이전 사망 등)의 3,700만원 소득·총수입금액은 배제 사유로 보지 않았습니다 (상증령 §16③·⑭). 이 조합을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).";

/** 임야 — 재산세과-323 */
export const FARMING_FOREST_BURIAL_NOTICE =
  "금양임야 비과세와 산림지 영농상속공제를 함께 적용했습니다. 1필지의 임야에는 두 규정을 함께 적용할 수 없습니다(재산세과-323, 산림경영계획 인가 등으로 명확히 구분되면 각각 적용). 겹치는 부분이 있으면 그 가액을 뺀 영농상속재산가액을 직접 입력하세요.";

/** 묘토인 농지 — 직접 근거 없음 */
export const FARMING_GRAVE_LAND_NOTICE =
  "묘토 비과세와 농지 영농상속공제를 함께 적용했습니다. 같은 농지에 겹치는지 확인하세요 — 묘토에 대해 직접 다룬 해석례는 찾지 못했습니다(확인 필요).";

/** 상속인의 §16⑭ 소득을 보지 않은 것이 결과에 영향을 줄 수 있는가 */
function heirIncomeSkipped(farming: FarmingInheritanceInput, deathDate: string): boolean {
  if (farming.type !== "personal") return false;
  if (farming.heirAssessments === undefined) return isHeirIncomeTestExempt(farming, farming, deathDate);
  const qualified = resolveEffectiveQualifiedHeirIds(farming, deathDate) ?? [];
  return farming.heirAssessments.some(
    (a) =>
      qualified.includes(a.heirId) &&
      (a.hasDisqualifyingIncome === true || a.hasDisqualifyingGrossReceipt === true) &&
      isHeirIncomeTestExempt(farming, a, deathDate),
  );
}

export function farmingNotices(
  result: Pick<InheritanceDeductionResult, "farmingDeduction" | "farmingDetail">,
  input: Pick<InheritanceTaxInput, "estateItems" | "decedentType" | "deathDate" | "deductionInput">,
  exemptionItems: ExemptionItemResult[] = [],
): string[] {
  if (input.decedentType === "non_resident") return [];
  // 요건 미충족은 결과 카드가 사유를 적는다
  if (result.farmingDetail?.eligible === false) return [];
  const farming = input.deductionInput.farming;
  const classified = input.estateItems.filter((i) => i.farmingCategory !== undefined);
  const out: string[] = [];
  const excluded = farmingExclusionNotes(classified, farming?.type, input.deathDate);
  if (excluded.length > 0) {
    out.push(
      `영농 분류 자산 가운데 자동 합산에서 빠지는 것이 있습니다 — ${excluded.join(" / ")}${result.farmingDeduction > 0 ? " 직접 입력한 금액이면 이 자산이 들어 있지 않은지 확인하세요." : ""}`,
    );
  }
  if (result.farmingDeduction <= 0) return out;
  const missing = farmingMissingAcquisitionNote(classified, farming?.type, input.deathDate);
  if (missing) out.push(missing);
  if (farming && heirIncomeSkipped(farming, input.deathDate)) out.push(FARMING_HEIR_INCOME_EXEMPT_NOTICE);

  const has = (category: string) =>
    classified.some(
      (i) => i.farmingCategory === category && farmingAssetExclusion(i, farming?.type, input.deathDate) === null,
    );
  const exempted = (ruleId: string) => exemptionItems.some((e) => e.ruleId === ruleId && e.exemptAmount > 0);
  if (has("forest_land") && exempted("inh_forest_burial")) out.push(FARMING_FOREST_BURIAL_NOTICE);
  if (has("farmland") && exempted("inh_grave_land")) out.push(FARMING_GRAVE_LAND_NOTICE);
  return out;
}
