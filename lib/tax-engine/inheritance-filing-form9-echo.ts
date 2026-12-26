/**
 * 별지 제9호서식 표시용 echo — 세액 계산에는 쓰지 않는다.
 *
 * - `filingReportKind`: 머리의 신고 구분. 정기신고(과소신고 아님)·기한후신고만 싣는다(사용자 결정 2026-12-26).
 *   과소신고(수정신고 여부를 받지 않는다)·무신고는 비운다.
 * - `unallocatedReceiverIds`: 상속인별 배부표가 없는 구성(수유자·비영리법인만 등)에서 신고인 ①②⑤를 정할 때 쓰는
 *   「재산을 받은 사람」. 배부표가 있으면 그 표의 상속인별 금액을 쓰므로 싣지 않는다.
 */
import { computeLegalShares } from "./inheritance-legal-share";
import type { InheritanceTaxInput, InheritanceTaxResult } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-gift.types";
import type { HeirAllocation } from "./types/inheritance-gift.types";

export function inheritanceFilingForm9Echo(
  input: InheritanceTaxInput,
  allocation: InheritanceTaxResult["heirAllocationResult"],
  presumed: InheritanceTaxResult["presumedInheritanceDetail"],
  gifts: PriorGift[],
): Pick<InheritanceTaxResult, "filingReportKind" | "unallocatedReceiverIds"> {
  const penalty = input.filingPenalty;
  const status = penalty?.filingStatus ?? (input.creditInput.isFiledOnTime ? "on_time" : undefined);
  const filingReportKind =
    status === "late" ? "late" : status === "on_time" && !penalty?.isUnderReported ? "on_time" : undefined;
  return {
    ...(filingReportKind ? { filingReportKind } : {}),
    ...(allocation ? {} : { unallocatedReceiverIds: receiverIds(input, presumed, gifts) }),
  };
}

function receiverIds(
  input: InheritanceTaxInput,
  presumed: InheritanceTaxResult["presumedInheritanceDetail"],
  gifts: PriorGift[],
): string[] {
  const ids = new Set<string>();
  const legal = computeLegalShares(input.heirs ?? []).shares.map((s) => s.heirId);
  // 협의분할을 넣지 않은 재산은 법정상속인에게 간다(배부 엔진 resolveAllocationsByHeir와 같은 규칙)
  const add = (allocations: HeirAllocation[] | undefined) => {
    if (!allocations?.length) legal.forEach((id) => ids.add(id));
    else allocations.filter((a) => a.amount > 0).forEach((a) => ids.add(a.heirId));
  };
  (input.estateItems ?? []).forEach((it) => add(it.heirAllocations));
  const addedById = new Map((presumed?.items ?? []).map((r) => [r.id, r.addedAmount]));
  (input.presumedItems ?? []).filter((p) => (addedById.get(p.id) ?? 0) > 0).forEach((p) => add(p.heirAllocations));
  gifts.filter((g) => g.doneeId && g.giftAmount > 0).forEach((g) => ids.add(g.doneeId!));
  return [...ids];
}
