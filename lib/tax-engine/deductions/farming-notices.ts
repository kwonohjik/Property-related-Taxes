/**
 * 영농상속공제(§18의3) 결과 고지 — 결과 「주의 사항」·PDF. 계산을 바꾸지 않는다.
 */
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { farmingExclusionNotes } from "@/lib/calc/farming-asset-eligibility";
import { farmingMissingAcquisitionNote } from "@/lib/calc/farming-asset-eligibility";
import { farmingStockTwoYearNote } from "@/lib/calc/farming-asset-eligibility";
import { isHeirIncomeTestExempt } from "./inheritance-farming-deduction";
import { resolveEffectiveQualifiedHeirIds } from "./inheritance-farming-deduction";
import type { FarmingInheritanceInput } from "../types/inheritance-farming.types";
import type { ExemptionItemResult } from "../types/inheritance-exemption.types";
import type { InheritanceDeductionResult, InheritanceTaxInput } from "../types/inheritance-gift.types";

/** §16⑭(총수입금액 기준 포함) 신설·시행일 — 그 전의 3,700만원 규정은 §16④ 단서 */
const SEC16_14_FROM = "2026-02-27";

/** 소득을 보지 않은 상속인이 있는 경우 — 직접 해석례 없음 */
export function farmingHeirIncomeExemptNotice(deathDate: string): string {
  const [what, basis] = deathDate >= SEC16_14_FROM ? ["3,700만원 소득·총수입금액은", "§16③·⑭"] : ["3,700만원 소득은", "§16③·④"];
  return `직접 영농 종사 요건이 없는 상속인(영농후계자 · 피상속인 65세 이전 사망 등)의 ${what} 배제 사유로 보지 않습니다 (상증령 ${basis}). 이 조합을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`;
}

/** 임야 — 재산세과-323 */
export const FARMING_FOREST_BURIAL_NOTICE =
  "금양임야 비과세와 산림지 영농상속공제를 함께 적용했습니다. 1필지의 임야에는 두 규정을 함께 적용할 수 없습니다(재산세과-323, 산림경영계획 인가 등으로 명확히 구분되면 각각 적용). 겹치는 부분이 있으면 그 가액을 뺀 영농상속재산가액을 직접 입력하세요.";

/** 영농 분류 없이 금액을 직접 입력한 경우 — 어느 필지인지 알 수 없다 */
export const FARMING_UNCLASSIFIED_BURIAL_NOTICE =
  "영농 분류 자산 없이 영농상속재산가액을 직접 입력했습니다. 금양임야·묘토 비과세를 받은 필지가 그 금액에 들어 있지 않은지 확인하세요.";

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
      (a.hasDisqualifyingIncome === true ||
        (a.hasDisqualifyingGrossReceipt === true && deathDate >= SEC16_14_FROM)) &&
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
    const body = excluded.join(" / ");
    // 유형이 달라 뺀 자산은 「직접 입력하세요」라고 안내한다 — 들어 있는지 묻는 문장은 다른 사유에만 붙인다
    const otherReason = classified.some((i) => {
      const reason = farmingAssetExclusion(i, farming?.type, input.deathDate);
      return reason !== null && reason !== "type_mismatch";
    });
    const tail =
      result.farmingDeduction > 0 && otherReason
        ? `${body.endsWith(".") ? "" : "."} 직접 입력한 금액이면 취득일·사용 기간·면허 사유로 빠진 자산이 들어 있지 않은지 확인하세요.`
        : "";
    out.push(`영농 분류 자산 가운데 자동 합산에서 빠지는 것이 있습니다 — ${body}${tail}`);
  }
  if (result.farmingDeduction <= 0) return out;
  const missing = farmingMissingAcquisitionNote(classified, farming?.type, input.deathDate);
  if (missing) out.push(missing);
  const stockNote = farmingStockTwoYearNote(classified, farming?.type, input.deathDate);
  if (stockNote) out.push(stockNote);
  if (farming && heirIncomeSkipped(farming, input.deathDate)) out.push(farmingHeirIncomeExemptNotice(input.deathDate));

  const has = (category: string) =>
    classified.some(
      (i) => i.farmingCategory === category && farmingAssetExclusion(i, farming?.type, input.deathDate) === null,
    );
  const exempted = (ruleId: string) => exemptionItems.some((e) => e.ruleId === ruleId && e.exemptAmount > 0);
  if (has("forest_land") && exempted("inh_forest_burial")) out.push(FARMING_FOREST_BURIAL_NOTICE);
  if (has("farmland") && exempted("inh_grave_land")) out.push(FARMING_GRAVE_LAND_NOTICE);
  if (classified.length === 0 && (exempted("inh_forest_burial") || exempted("inh_grave_land")))
    out.push(FARMING_UNCLASSIFIED_BURIAL_NOTICE);
  return out;
}
