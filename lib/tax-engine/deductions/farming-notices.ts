/**
 * 영농상속공제(§18의3) 결과 고지 — 결과 「주의 사항」·PDF. 계산을 바꾸지 않는다.
 */
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { farmingExclusionNotes } from "@/lib/calc/farming-asset-eligibility";
import { farmingMissingAcquisitionNote } from "@/lib/calc/farming-asset-eligibility";
import { farmingStockTwoYearNote } from "@/lib/calc/farming-asset-eligibility";
import { farmingWholeTransferCheck } from "@/lib/calc/farming-asset-eligibility";
import { needsFarmingWholeReceiptConfirm } from "@/lib/calc/farming-asset-eligibility";
import { FARMING_WHOLE_TRANSFER_INFO } from "@/lib/calc/farming-asset-eligibility";
import { formatOutOfRange } from "@/lib/calc/farming-residence-check";
import { farmingIncomeArticle, hasFarmingGrossReceiptTest } from "../data/farming-income-article";
import { isHeirIncomeTestExempt } from "./inheritance-farming-deduction";
import { resolveEffectiveQualifiedHeirIds } from "./inheritance-farming-deduction";
import type { FarmingInheritanceInput } from "../types/inheritance-farming.types";
import type { ExemptionItemResult } from "../types/inheritance-exemption.types";
import type { InheritanceDeductionResult, InheritanceTaxInput } from "../types/inheritance-gift.types";
import { farmingDecreeText } from "../data/farming-decree-article";

/** 소득을 보지 않은 상속인이 있는 경우 — 직접 해석례 없음 */
export function farmingHeirIncomeExemptNotice(deathDate: string): string {
  const what = hasFarmingGrossReceiptTest(deathDate) ? "3,700만원 소득·총수입금액은" : "3,700만원 소득은";
  const basis = `§16③·${farmingIncomeArticle(deathDate).paragraph}`;
  return `직접 영농 종사 요건이 없는 상속인(영농후계자 · 피상속인 65세 이전 사망 등)의 ${what} 배제 사유로 보지 않습니다 (상증령 ${basis}). 이 조합을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`;
}

/** 30km를 벗어난 필지 — 필지별로 거주 요건을 따지는지는 확인 필요라 알리기만 한다 */
function outOfRangeNotice(
  residence: NonNullable<InheritanceDeductionResult["farmingDetail"]>["residence"],
  deathDate: string,
): string | null {
  const parties = [
    ["피상속인", residence?.decedentOutOfRange],
    ["상속인", residence?.heirOutOfRange],
  ] as const;
  const list = parties.flatMap(([who, assets]) => (assets ? [`${who}: ${formatOutOfRange(assets)}`] : []));
  if (list.length === 0) return null;
  const basis = farmingDecreeText("상증령 §16②1호나·③1호나", deathDate);
  return `영농 거주 요건 확인 필요 — 거주지에서 직선거리 30km를 넘고 같은·연접 시·군·구로도 확인되지 않는 재산이 있습니다. ${list.join(" · ")}. 거주 요건(${basis})은 입력하신 답으로 계산했으며 세액은 바꾸지 않았습니다.`;
}

/** 임야 — 재산세과-323 */
export const FARMING_FOREST_BURIAL_NOTICE =
  "금양임야 비과세와 산림지 영농상속공제를 함께 적용했습니다. 1필지의 임야에는 두 규정을 함께 적용할 수 없습니다(재산세과-323, 산림경영계획 인가 등으로 명확히 구분되면 각각 적용). 겹치는 부분이 있으면 그 가액을 뺀 영농상속재산가액을 직접 입력하세요.";

/** 영농 분류 없이 금액을 직접 입력한 경우 — 어느 필지인지 알 수 없다 */
export const FARMING_UNCLASSIFIED_BURIAL_NOTICE =
  "금양임야·묘토 비과세를 받은 필지가 직접 입력한 영농상속재산가액에 들어 있지 않은지 확인하세요.";

/** 영농 분류 자산이 하나도 없는데 공제가 있다 — 자동값이 보내질 수 없어 직접 입력한 금액이다 */
export const FARMING_TYPED_NOTICE =
  "영농상속재산가액은 직접 입력한 금액입니다. 재산 카드에 영농 자산으로 분류한 재산이 없습니다. 이 금액의 재산이 상속재산에 들어 있는지 확인하세요.";

/** 묘토인 농지 — 직접 근거 없음 */
export const FARMING_GRAVE_LAND_NOTICE =
  "묘토 비과세와 농지 영농상속공제를 함께 적용했습니다. 같은 농지에 겹치는지 확인하세요 — 묘토에 대해 직접 다룬 해석례는 찾지 못했습니다(확인 필요).";

/** 농업용 건축물 부수토지의 건폐율 면적 한도·등기 요건은 계산하지 않는다 — 입력 화면과 결과가 같이 쓴다 */
export const FARMING_AGRICULTURAL_BUILDING_NOTICE =
  "농업용 건축물에 딸린 토지는 건축물의 실제 건축면적을 건폐율(「건축법」 §55)로 나눈 면적까지만 영농상속재산입니다(상증령 §16⑤1호바목, 2016.2.5. 전 상속은 구 §16①1호바목). 건축물은 「부동산등기법」에 따라 등기한 것이어야 합니다. 이 계산기는 면적 한도와 등기 여부를 확인하지 않습니다. 분류한 재산에 한도를 넘는 토지나 등기하지 않은 건축물이 있으면, 그 가액을 뺀 금액을 「영농상속재산가액」에 직접 입력하세요.";

/** 2016.2.5. 전 법인 영농 — 구 §16⑥ 소득 단서를 적용하지 않았다(확인 필요) */
export const FARMING_PRE2016_CORPORATE_INCOME_NOTICE =
  "2016.2.5. 전 상속의 법인 영농: 당시 상증령 §16⑥ 단서는 피상속인 또는 상속인의 사업소득금액(농업·축산업·어업·임업 소득, 부동산임대업 소득, 농가부업소득 제외)과 총급여액의 합계액이 3,700만원 이상인 과세기간이 있으면 영농에 종사하지 아니한 것으로 본다고 정합니다. 이 단서가 법인 영농에도 적용되는지 직접 다룬 해석례를 확인하지 못했습니다(확인 필요). 이 계산은 법인 영농에 소득 단서를 적용하지 않았으니, 해당하는 과세기간이 있었는지 확인하세요.";

/** 상속인의 §16⑭ 소득을 보지 않은 것이 결과에 영향을 줄 수 있는가 */
function heirIncomeSkipped(farming: FarmingInheritanceInput, deathDate: string): boolean {
  if (farming.type !== "personal") return false;
  if (farming.heirAssessments === undefined) return isHeirIncomeTestExempt(farming, farming, deathDate);
  const qualified = resolveEffectiveQualifiedHeirIds(farming, deathDate) ?? [];
  return farming.heirAssessments.some(
    (a) =>
      qualified.includes(a.heirId) &&
      (a.hasDisqualifyingIncome === true ||
        (a.hasDisqualifyingGrossReceipt === true && hasFarmingGrossReceiptTest(deathDate))) &&
      isHeirIncomeTestExempt(farming, a, deathDate),
  );
}

export function farmingNotices(
  result: Pick<InheritanceDeductionResult, "farmingDeduction" | "farmingDetail">,
  input: Pick<InheritanceTaxInput, "estateItems" | "decedentType" | "deathDate" | "deductionInput" | "heirs">,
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
    const kind = classified.some(
      (i) => farmingAssetExclusion(i, farming?.type, input.deathDate) === "category_not_yet",
    )
      ? "·자산 종류"
      : "";
    const tail =
      result.farmingDeduction > 0 && otherReason
        ? `${body.endsWith(".") ? "" : "."} 직접 입력한 금액이면 취득일·사용 기간·면허${kind} 사유로 빠진 자산이 들어 있지 않은지 확인하세요.`
        : "";
    out.push(`영농 분류 자산 가운데 자동 합산에서 빠지는 것이 있습니다 — ${body}${tail}`);
  }
  if (result.farmingDeduction <= 0) return out;
  if (classified.length === 0) out.push(FARMING_TYPED_NOTICE);
  // 여기까지 온 직접 입력액은 「전부」 확인을 거친 것이다(미확인이면 요건 미충족으로 위에서 끝난다)
  const typed = input.deductionInput.farmingAssetValue ?? 0;
  if (needsFarmingWholeReceiptConfirm(input.estateItems, farming?.type, input.deathDate, typed)) {
    out.push(`${FARMING_WHOLE_TRANSFER_INFO} 영농 분류 재산의 평가액 합계를 넘는 금액은 「전부를 영농에 종사하는 상속인이 받았다」는 확인에 따라 계산했습니다.`);
  }
  const qualifiedIds = farming ? resolveEffectiveQualifiedHeirIds(farming, input.deathDate) : undefined;
  const whole = farmingWholeTransferCheck(classified, farming, input.deathDate, input.heirs, qualifiedIds);
  if (whole.notice) out.push(whole.notice);
  const outOfRange = outOfRangeNotice(result.farmingDetail?.residence, input.deathDate);
  if (outOfRange) out.push(outOfRange);
  const missing = farmingMissingAcquisitionNote(classified, farming?.type, input.deathDate);
  if (missing) out.push(missing);
  const stockNote = farmingStockTwoYearNote(classified, farming?.type, input.deathDate);
  if (stockNote) out.push(stockNote);
  if (farming && heirIncomeSkipped(farming, input.deathDate)) out.push(farmingHeirIncomeExemptNotice(input.deathDate));

  if (farming?.type === "corporate" && input.deathDate < "2016-02-05") out.push(FARMING_PRE2016_CORPORATE_INCOME_NOTICE);

  const has = (category: string) =>
    classified.some(
      (i) => i.farmingCategory === category && farmingAssetExclusion(i, farming?.type, input.deathDate) === null,
    );
  const exempted = (ruleId: string) => exemptionItems.some((e) => e.ruleId === ruleId && e.exemptAmount > 0);
  if (has("forest_land") && exempted("inh_forest_burial")) out.push(FARMING_FOREST_BURIAL_NOTICE);
  if (has("farmland") && exempted("inh_grave_land")) out.push(FARMING_GRAVE_LAND_NOTICE);
  if (has("agricultural_building")) out.push(FARMING_AGRICULTURAL_BUILDING_NOTICE);
  if (classified.length === 0 && (exempted("inh_forest_burial") || exempted("inh_grave_land")))
    out.push(FARMING_UNCLASSIFIED_BURIAL_NOTICE);
  return out;
}
