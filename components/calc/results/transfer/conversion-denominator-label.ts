/**
 * 환산 산식의 분모 라벨 — 영 §164⑨ 특례로 **값이 줄었을 때만** 적용 조문을 붙인다 (V-17 · 사용자 결정 2026-12-25 Q-2 a).
 * 입력한 기준시가와 산식의 분모가 다른 이유를 밝힌다. 줄지 않았으면 종전 라벨 그대로다. 형식은 3-시점 카드(`PreHousingDisclosureDetailSection`)와 같다.
 * 계획서: docs/00-pm/estimated-acq-formula-164-9-denominator.plan.md §5.2·§5.4
 */
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { MixedUseExpropriationDetail } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

type Details = Pick<TransferTaxResult, "expropriationValuationDetail" | "housingExpropriationValuationDetail" | "auctionValuationDetail">;

const applied = (clause: string) => `(${clause} 적용)`;

/** 단건 결과 — 1호(㎡당·주택 총액)·2호가 분모를 줄였으면 「(소득세법 시행령 §164⑨ N호 적용)」, 아니면 빈 문자열 */
export function sec164_9DenominatorSuffix(r: Details): string {
  const e = r.expropriationValuationDetail;
  const h = r.housingExpropriationValuationDetail;
  const a = r.auctionValuationDetail;
  const loweredBy1 = e
    ? e.sec164_8StandardTotal !== undefined
      ? e.denominator < e.sec164_8StandardTotal
      : e.chosenPerSqm < e.perSqmCandidates.standard
    : h !== undefined && h.denominator < h.standardTotal;
  if (loweredBy1) return applied(TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1);
  return a && a.denominator < a.standardTotal ? applied(TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_2) : "";
}

/**
 * 겸용주택 — 환산에 쓴 분모와 라벨. 주택분은 낮춘 총액, 상가분은 합계에서 **토지분 차액만** 뺀 값이다(건물분은 줄이지 않는다 — 시행규칙 §80⑧).
 * 양도가액 안분은 원래 기준시가로 하므로 안분 행에는 쓰지 않는다.
 */
export function mixedUseConversionDenominator(
  side: "housing" | "commercial",
  standardTotal: number,
  detail: MixedUseExpropriationDetail | undefined,
): { denominator: number; suffix: string } {
  const part = side === "housing" ? detail?.housing : detail?.commercialLand;
  const reduction = part ? part.standardTotal - part.denominator : 0;
  return reduction > 0
    ? { denominator: standardTotal - reduction, suffix: applied(TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1) }
    : { denominator: standardTotal, suffix: "" };
}
