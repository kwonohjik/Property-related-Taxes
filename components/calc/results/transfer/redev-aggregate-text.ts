/**
 * 함께 양도의 재개발·재건축 자산 — 상세명세서 산정방식과 취득가액·필요경비 줄 문구.
 *
 * 재개발 결과에는 `estimatedBase`가 없어 일반 규칙으로는 추계 자산이 실거래가로, 개산공제가 자본적지출·양도비로 읽힌다.
 * 자산별 결과의 `redevelopmentDetail`만 읽고 금액을 다시 계산하지 않는다 — 성분의 합이 줄 금액과 같을 때만 풀어 적는다.
 * 계획서: docs/00-pm/redev-statement-basis-label.plan.md §5.1
 */
import { NECESSARY_EXPENSE } from "@/lib/tax-engine/legal-codes/transfer-necessary-expense";
import { redevBranchExpenseParts } from "@/lib/tax-engine/redev-acquisition-inverse";
import { splitAcqModeLabel, SPLIT_CAUSE_VALUE_LABEL, type SplitAcqMode } from "@/lib/tax-engine/transfer-tax-split-display";
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { redevValuedBasisText } from "./inherited-acq-text";

const fmt = (n: number) => n.toLocaleString("ko-KR");

/** 부담부증여 §159 명세 — 함께 양도는 자산 echo가 아니라 결과 최상위 카드에 있어 호출부가 `cardBg`로 골라 준다. */
type Bg = PerPropertyBreakdown["transferBurdenedGiftBreakdown"];
export const BG_STD_ACQ_LABEL = "취득시 기준시가 × 채무비율";

/** §97②2호 단서 — 환산취득가액을 빼지 않고 자본적지출·양도비 등을 뺐다 */
function provisoDirect(d: RedevelopmentResult): boolean {
  return [d.conversionProvisoComparison, d.receiveOnlyProvisoComparison, d.successorMemberDetail?.necessaryExpenseSwap, d.successorMemberDetail?.burdenedGiftExpense?.swap].some((c) => c?.chosen === "direct");
}

/** 산정방식 — 단서를 고른 자산은 일반 자산과 같이 실가 축이다. 부담부증여 기준시가 평가는 `redevHeadingMode`가 따로 가른다(여기서는 실가). */
export function redevAcqMode(d: RedevelopmentResult): SplitAcqMode {
  if (provisoDirect(d)) return "actual";
  if (d.successorMemberApplied === true) {
    if (d.successorMemberDetail?.burdenedGiftExpense?.method === "converted") return "estimated";
    const m = d.successorMemberDetail?.acquisitionMethod;
    return m === "converted" ? "estimated" : (m ?? "actual");
  }
  return (d.estimatedLumpDeduction ?? 0) > 0 && d.valuationMeta?.burdenedGiftStdLumpRate === undefined ? "estimated" : "actual";
}

/** 소제목·줄 문구용 산정방식 — 부담부증여 기준시가 평가(§159①1호 괄호)는 환산도 실거래가도 아니다. */
export function redevHeadingMode(d: RedevelopmentResult): SplitAcqMode | "bgStandard" {
  if (provisoDirect(d)) return "actual";
  if (d.valuationMeta?.burdenedGiftStdLumpRate !== undefined || d.successorMemberDetail?.burdenedGiftExpense?.method === "standard_price") return "bgStandard";
  return redevAcqMode(d);
}

const modeLabel = (m: SplitAcqMode | "bgStandard") => (m === "bgStandard" ? BG_STD_ACQ_LABEL : splitAcqModeLabel(m));

/** 취득가액 줄 — 「취득가액 X = 인가 전 분 환산취득가 a + 납부한 청산금 b」. 실거래가뿐이고 나눌 성분이 없으면 `undefined`(종전 문구). */
export function redevAggregateAcqText(p: PerPropertyBreakdown, bg?: Bg): string | undefined {
  const d = p.redevelopmentDetail;
  if (!d) return undefined;
  const shown = p.acquisitionPrice;
  const mode = redevHeadingMode(d);
  const direct = provisoDirect(d);
  const provisoNote = direct ? ` ※ 환산취득가액은 차감하지 않습니다(${NECESSARY_EXPENSE.SWAP_PROVISO})` : "";
  const fallback = mode !== "actual" ? `자산별 취득가액(${modeLabel(mode)}) = ${fmt(shown)}` : direct ? `자산별 취득가액 = ${fmt(shown)}${provisoNote}` : undefined;
  if (d.successorMemberApplied === true || d.receiveOnlyMode === true) return fallback;
  const pre = d.preApproval.apportionedAcquisition;
  // 토지 출자의 인가후 분은 권리가액 의제, 수령 구조는 절사가 있어 합이 맞지 않는다 — 방식 이름만 적는다.
  const settlement = d.settlement.apportionedAcquisition;
  if (settlement <= 0 || pre + settlement !== shown) return fallback;
  const settlementLabel = (d.settlementSeparateConsideration ?? 0) > 0 ? "청산금 수령분의 취득가액" : "납부한 청산금";
  if (direct) return `취득가액 ${fmt(shown)} = ${settlementLabel} ${fmt(settlement)}${provisoNote}`;
  const cause = p.carryoverTaxationDetail || p.inheritedAcquisitionDetail?.isGift ? "gift" : "inheritance";
  // 부담부증여의 인가 전 분은 채무비율 안분값이라 평가액 이름만 붙이지 않는다 — 이월과세 B(실지)는 「증여일 평가액 × 채무비율」.
  const valuedLabel = bg
    ? (p.carryoverTaxationDetail?.adoptedScenario === "B" ? "증여일 평가액 × 채무비율" : undefined)
    : (redevValuedBasisText(p) ? SPLIT_CAUSE_VALUE_LABEL[cause] : undefined);
  const preLabel = mode === "actual" && valuedLabel ? valuedLabel : modeLabel(mode);
  return `취득가액 ${fmt(shown)} = 인가 전 분 ${preLabel} ${fmt(pre)} + ${settlementLabel} ${fmt(settlement)}`;
}

/** 필요경비 줄 — 0이 아닌 성분만 적는다. 성분이 없거나 합이 다르거나 승계조합원 실거래가면 `undefined`(종전 문구). */
export function redevAggregateExpenseText(p: PerPropertyBreakdown): string | undefined {
  const d = p.redevelopmentDetail;
  if (!d) return undefined;
  const mode = redevAcqMode(d);
  const direct = provisoDirect(d);
  const parts = redevBranchExpenseParts(d);
  const items: [label: string, amount: number, basis: string][] = [];
  // 개산공제를 쓴 자산 — 원조합원은 `estimatedLumpDeduction`, 부담부증여 승계조합원은 승계 분기 echo가 있으면 개산공제다.
  const lumped = !direct && (d.successorMemberApplied === true ? mode !== "actual" || d.successorMemberDetail?.burdenedGiftExpense !== undefined : (d.estimatedLumpDeduction ?? 0) > 0);
  if (d.successorMemberApplied === true) {
    if (!lumped && !direct) return undefined;
    items.push(direct ? ["자본적지출·양도비 등", parts.postApproval, NECESSARY_EXPENSE.SWAP_PROVISO] : ["개산공제", parts.postApproval, NECESSARY_EXPENSE.LUMP_DEDUCTION]);
  } else {
    const gift = parts.preApprovalGiftTax ?? 0;
    const [preLabel, preBasis] = direct
      ? ["자본적지출·양도비 등", NECESSARY_EXPENSE.SWAP_PROVISO]
      : lumped
        ? ["개산공제", NECESSARY_EXPENSE.LUMP_DEDUCTION]
        : ["인가 전 필요경비", "소득세법 §97 ①"];
    items.push([preLabel, parts.preApproval - gift, preBasis], ["이월과세 증여세 상당액", gift, "소득세법 §97의2①3호"]);
    if (d.landContribDetail) items.push(["납부한 청산금(인가 후 필요경비가 있으면 포함)", parts.settlement, "소득세법 시행령 §166 ① 1호"]);
    else if (d.receiveOnlyMode === true || (d.settlementSeparateConsideration ?? 0) > 0)
      items.push(
        ["인가 후 자본적지출·양도비", parts.postApproval, "소득세법 §97 ①"],
        lumped ? ["청산금 분 개산공제", parts.settlement, NECESSARY_EXPENSE.LUMP_DEDUCTION] : ["청산금 분 필요경비", parts.settlement, "소득세법 §97 ①"],
      );
    else items.push(["인가 후 자본적지출·양도비", parts.postApproval + parts.settlement, "소득세법 §97 ①"]);
  }
  const shown = items.filter(([, amount]) => amount !== 0);
  if (shown.length === 0 || shown.reduce((s, [, amount]) => s + amount, 0) !== p.necessaryExpense) return undefined;
  const laws = [...new Set(shown.map(([, , basis]) => basis))].join(" · ");
  if (shown.length === 1) return `${shown[0][0]} ${fmt(shown[0][1])} — ${laws}`;
  return `필요경비 ${fmt(p.necessaryExpense)} = ${shown.map(([label, amount]) => `${label} ${fmt(amount)}`).join(" + ")} — ${laws}`;
}
