/**
 * 상속·증여 자산(단건) — 상세명세서 취득가액 줄 문구.
 *
 * 「소득세법 시행령」 §163⑨은 상속개시일·증여일 현재 평가액을 취득 당시 실지거래가액으로 **본다**. 실제로 거래한 가액이 아니므로
 * 「(실제 거래가액)」이라고 적지 않는다. 계획서: docs/00-pm/parcel-estimated-acq-label.plan.md §5.3
 */
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";

/** ① 평가액과 ② §164④~⑦ 취득 당시 기준시가를 비교한 자산(§163⑨ 단서 1호·2호)의 근거 — 엔진이 이 상수를 `legalBasis`에 싣는다. */
const COMPARED_WITH_SEC164: readonly string[] = [
  TRANSFER.INHERITED_AFTER_DEEMED_HOUSE_MAX,
  TRANSFER.INHERITED_AFTER_DEEMED_APART_NTS_MAX,
  TRANSFER.INHERITED_AFTER_DEEMED_LAND_MAX,
  TRANSFER.INHERITED_AFTER_DEEMED_COMMERCIAL_MAX,
  TRANSFER.INHERITED_AFTER_DEEMED_BUILDING_MAX,
];

const CARRYOVER_NOT_APPLIED_BASIS = `증여일 현재 평가액 — 이월과세를 적용하지 않은 계산, ${TRANSFER.INHERITED_AFTER_DEEMED}`;

/**
 * 취득가액이 평가액인 자산의 괄호 문구. `gross` = 줄 금액(감가상각비 공제 전, 자본적지출 제외).
 * 채택 금액이 줄 금액과 다르면(재개발처럼 평가액이 취득가액의 일부인 결과) `undefined` — 다른 금액에 평가액 이름을 붙이지 않는다.
 */
export function inheritedAcqBasisText(result: Pick<TransferTaxResult, "carryoverTaxationDetail" | "inheritedAcquisitionDetail">, gross: number): string | undefined {
  // 이월과세 B 채택 — 증여자 취득가액을 승계하지 않아 증여 당시 평가액이 취득가액이다.
  const co = result.carryoverTaxationDetail;
  if (co?.adoptedScenario === "B") {
    return co.scenarioB.acquisitionPrice === gross ? CARRYOVER_NOT_APPLIED_BASIS : undefined;
  }
  const d = result.inheritedAcquisitionDetail;
  if (!d || d.acquisitionPrice !== gross) return undefined;
  const valued = `${d.isGift ? "증여일" : "상속개시일"} 현재 평가액`;
  const incidental = d.incidentalCost?.added ? `, 취득세 등 부대비용 ${d.incidentalCost.amount.toLocaleString("ko-KR")} 포함` : "";
  const selected = d.preDeemedBreakdown?.selectedMethod;
  if (selected === "converted") return undefined;
  if (selected) {
    const adopted = selected === "sec164" ? "취득 당시 기준시가(시행령 §164)" : valued;
    return `${adopted}${incidental} — 의제취득일 전 취득이라 비교한 금액 중 큰 금액, ${TRANSFER.INHERITED_AFTER_DEEMED}`;
  }
  if (COMPARED_WITH_SEC164.includes(d.legalBasis)) return `${valued}과 취득 당시 기준시가 중 큰 금액${incidental} — ${d.legalBasis}`;
  return `${valued}${incidental} — 취득 당시 실지거래가액으로 봄, ${TRANSFER.INHERITED_AFTER_DEEMED}`;
}

/**
 * 재개발·재건축 원조합원 — 인가 전 분 취득가액이 상속·증여 평가액일 때의 근거 문구(단건 결과와 함께 양도 자산이 같이 읽는다).
 * 이월과세 B의 시나리오 취득가액은 신고 단위 역산(청산금 포함)이라 인가 전 분과 비교할 수 없다 — 채택 사실로 판정한다.
 * 부담부증여는 채무비율 안분값이라 이월과세 B만 따로 적는다.
 */
export function redevValuedBasisText(
  result: Pick<TransferTaxResult, "redevelopmentDetail" | "transferBurdenedGiftBreakdown" | "carryoverTaxationDetail" | "inheritedAcquisitionDetail">,
): string | undefined {
  const d = result.redevelopmentDetail;
  if (!d) return undefined;
  const bg = result.transferBurdenedGiftBreakdown;
  if (bg) {
    // 부담부증여는 채무비율 안분값이다 — 이월과세 B(실지)만 「증여일 평가액 × 채무비율」로 밝힌다.
    return result.carryoverTaxationDetail?.adoptedScenario === "B" && bg.acquisitionMethodUsed === "actual"
      ? `증여일 현재 평가액 × 채무비율 — 이월과세를 적용하지 않은 계산, ${TRANSFER.INHERITED_AFTER_DEEMED}`
      : undefined;
  }
  const scenario = result.carryoverTaxationDetail?.adoptedScenario;
  if (scenario) return scenario === "B" ? CARRYOVER_NOT_APPLIED_BASIS : undefined;
  return inheritedAcqBasisText(result, d.preApproval.apportionedAcquisition);
}
