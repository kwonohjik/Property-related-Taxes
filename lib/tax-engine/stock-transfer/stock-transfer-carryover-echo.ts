/**
 * 주식 양도세 — §97의2① 이월과세 결과 echo·안내 문구
 *
 * `stock-transfer-tax.ts`에서 옮겼다(800줄 정책 — 순수 이동).
 */

import { isFacilityRight } from "./stock-facility-right";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

/** 적용 안내 — 증여자 취득가액이 없어 평가액으로 계산했으면 「승계」라고 쓰지 않는다(ST-35) */
function appliedNotice(input: StockTransferInput): string {
  const facility = isFacilityRight(input);
  // 취득시점 장부분실이면 취득가액이 평가액이 아니라 환산취득가액이다
  const basis = input.acquisitionMode === "estimated" ? "환산취득가액" : "증여받은 날의 평가액";
  if (input.carryoverPriceInherited === false) {
    return (
      `이월과세를 적용했습니다. 증여자 취득가액이 입력되지 않아 취득가액은 ${basis}으로 계산했` +
      (facility ? "습니다." : "고, 세율 보유기간은 증여자 취득일부터 계산합니다(§104②2호).")
    );
  }
  if (facility) return "§97의2① 이월과세 적용 — 취득가액을 증여자 취득 당시 금액으로 계산했습니다.";
  const units = input.carryoverUnits ?? [];
  const applied = units.filter((u) => u.outcome === "applied");
  const scope = applied.length < units.length ? `증여 건 ${units.length}건 중 ${applied.length}건에 적용했습니다. 적용한 건은 ` : "";
  return (
    `§97의2① 이월과세 적용 — ${scope}취득가액을 증여자 취득 당시 금액으로 승계하고, ` +
    "세율 보유기간도 증여자 취득일부터 계산합니다(§104②2호)." +
    (applied.some((u) => !u.priceInherited)
      ? " 증여자 취득가액이 입력되지 않은 건의 취득가액은 증여받은 날의 평가액으로 계산했습니다."
      : "")
  );
}

export function buildCarryoverEcho(
  input: StockTransferInput,
  applied: { lotDonorCapex: number; donorCapexDeducted: boolean; singleGiftTax: number; lotGiftTax: number },
): { carryoverDetail: StockTransferResult["carryoverDetail"]; warnings: string[] } {
  const { lotDonorCapex, donorCapexDeducted, singleGiftTax, lotGiftTax } = applied;
  const estimated = input.acquisitionMode === "estimated";

  /**
   * §97의2① 채택 결과 안내 — **왜 이 세액인가**를 결과 계층이 설명할 수 있게 한다.
   * 시나리오 B는 `acquisitionCause`를 `"purchase"`로 되돌리므로, 이 문구가 없으면
   * 「이월과세를 골랐는데 적용되지 않았다」는 사실 자체가 결과에서 사라진다.
   */
  /**
   * ⑦ 결과 계층 — ②3호가 견준 **두 세액**과 ①1·2·3호의 실제 반영값을 나란히 남긴다.
   * 시나리오 B는 `acquisitionCause`를 `"purchase"`로 되돌리므로 이 detail이 없으면
   * 「비교가 있었다」는 사실 자체가 결과에서 사라진다.
   */
  const warnings: string[] = [];
  if (input.itemCarryoverIgnoredForLots) {
    warnings.push(
      "매수 건이 있으면 이월과세 입력은 매수 건에서 정합니다. 1단계의 이월과세 입력은 계산에 쓰지 않았습니다.",
    );
  }
  const carryoverDetail: StockTransferResult["carryoverDetail"] = input.carryoverOutcome
    ? {
        outcome: input.carryoverOutcome,
        ...(input.carryoverExclusionReason ? { exclusionReason: input.carryoverExclusionReason } : {}),
        appliedTotalTax: input.carryoverComparison?.appliedTotalTax ?? 0,
        excludedTotalTax: input.carryoverComparison?.excludedTotalTax ?? 0,
        donorAcquisitionPricePerShare: input.carryoverDonorPricePerShare,
        donorAcquisitionMethod: input.donorAcquisitionMethod,
        giftDateValuationPerShare: input.carryoverGiftDateValuationPerShare,
        donorCapexIncluded: donorCapexDeducted ? (input.carryoverDonorCapexApplied ?? 0) + lotDonorCapex : 0,
        giftTaxIncluded: singleGiftTax + lotGiftTax,
        ...(input.carryoverComparisonFigures ? { figures: input.carryoverComparisonFigures } : {}),
        ...(input.carryoverUnits ? { units: input.carryoverUnits } : {}),
        ...(input.carryoverFilingUnitCount !== undefined ? { filingUnitCount: input.carryoverFilingUnitCount } : {}),
        ...(input.carryoverOutcome === "applied" && input.carryoverPriceInherited !== undefined
          ? { priceInherited: input.carryoverPriceInherited }
          : {}),
        ...(estimated ? { acquisitionEstimated: true as const } : {}),
      }
    : undefined;

  if (input.carryoverOutcome === "applied") {
    warnings.push(appliedNotice(input));
  } else if (input.carryoverExclusionReason === "not_eligible_asset") {
    warnings.push(
      "§94② — 제4호(기타자산) 자산은 §97의2① 이월과세 대상이 아닙니다(영 §163의2①). " +
        `취득가액은 ${estimated ? "환산취득가액" : "증여받은 날의 평가액"}이고 보유기간은 증여받은 날부터 셉니다.`,
    );
  } else if (input.carryoverOutcome === "excluded") {
    warnings.push(
      "§97의2② — 이월과세를 적용하지 않습니다(적용 시 결정세액이 더 적거나 요건 미충족). " +
        (isFacilityRight(input)
          ? "취득가액은 증여 당시 평가액입니다."
          : `취득가액은 ${estimated ? "환산취득가액" : "증여 당시 평가액"}이고 세율 보유기간도 증여받은 날부터 계산합니다.`),
    );
  }
  for (const lot of input.carryoverUnmetLots ?? []) {
    warnings.push(
      `매수 건 #${lot + 1}: §97의2① 요건을 충족하지 않아(증여받은 날부터 1년이 지나 양도한 경우 등) 이월과세를 비교하지 않았습니다. ` +
        "취득가액은 증여받은 날의 평가액이고 보유기간은 증여받은 날부터 셉니다.",
    );
  }

  return { carryoverDetail, warnings };
}
