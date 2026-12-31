/**
 * 매수자 부담 양도소득세 합산 — **범위 술어 단일 소스** (⑤ 안내 · ⑧ validate · ⑫ Zod · route가 같은 함수를 쓴다)
 *
 * 계획서: `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.8 · Q-1. 입력은 **API 본문 모양**이다(⑧은 ④가 만든 본문을 넣는다).
 * 켜진 값이 조용히 무시되면 매매대금만으로 계산되어 세액이 크게 적게 나온다 — 받지 못하는 구조는 전부 이유와 함께 막는다.
 */
import type { BuyerPaidTaxScope } from "@/lib/tax-engine/transfer-buyer-paid-tax";

type Body = Record<string, unknown>;

export type BuyerPaidTaxBodyKey = "buyerPaysTransferTax" | "buyerPaidTaxScope";

export interface BuyerPaidTaxIssue {
  path: BuyerPaidTaxBodyKey;
  message: string;
}

/** Q-1 — 처음에 여는 자산. 겸용·일반건물·상업용건물·재개발 신축주택은 열지 않는다. */
const SUPPORTED_TYPES: ReadonlySet<unknown> = new Set(["presale_right", "right_to_move_in", "housing", "land", "building"]);

const TAIL = "매수자 부담세액을 자동으로 더하지 않습니다 — 토글을 끄고, 부담세액을 더한 금액을 양도가액에 직접 입력하세요";

export const BUYER_PAID_TAX_MESSAGES = {
  asset_type: `겸용주택·일반건물·상업용건물·재개발 신축주택은 ${TAIL}`,
  companion: `여러 자산을 함께 양도하면 ${TAIL}`,
  parcels: `다필지 양도는 ${TAIL}`,
  share: `지분 양도는 ${TAIL}`,
  land_building_split: `토지·건물 양도가액을 따로 입력했거나 한쪽만 소유한 경우에는 ${TAIL}`,
  burdened_gift: "부담부증여는 인수한 채무가 양도가액이라 매수자 부담세액을 더하지 않습니다 — 토글을 끄세요",
  expropriation_auction: "수용·공매는 보상액·경락가액이 양도가액이라 매수자 부담세액을 더하지 않습니다 — 토글을 끄세요",
  carryover_debt: `이월과세 중 당초 증여 때 인수한 채무가 있으면 ${TAIL}`,
  related_sale: "특수관계인 양도가액 조정(소득세법 §96③)과 매수자 부담세액 합산은 함께 계산하지 않습니다 — 둘 중 하나를 해제하세요",
  scope_required: "매수자가 부담하는 세금을 선택하세요",
  /** §114조의2 가산세는 계산해야 알 수 있어 route만 막는다(Q-4) */
  building_penalty:
    `신축·증축 후 5년 안에 양도해 환산·감정취득가액 가산세(소득세법 §114조의2)가 생기는 경우에는 ${TAIL}`,
} as const;

/** 다건 합산 ⑧·⑫ 공용 */
export const MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE =
  "다건 합산은 매수자 부담 양도소득세 합산을 지원하지 않습니다 — 토글을 끄면 매매대금만으로 계산되니, 부담세액을 더한 금액을 양도가액에 직접 입력하세요";

const present = (v: unknown): boolean => v !== undefined && v !== null;
const nonEmpty = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : present(v));
const hasDebt = (v: unknown): boolean => ((v as { giftAssumedDebt?: number } | undefined)?.giftAssumedDebt ?? 0) > 0;

export function isBuyerPaidTaxRequested(b: Body): boolean {
  return b.buyerPaysTransferTax === true;
}

export function buyerPaidTaxScopeOf(b: Body): BuyerPaidTaxScope | undefined {
  return b.buyerPaidTaxScope === "with_surtaxes" || b.buyerPaidTaxScope === "income_only" ? b.buyerPaidTaxScope : undefined;
}

/** 토글과 무관하게 이 구조가 범위 밖이면 그 이유 — ⑤가 꺼진 상태에서도 읽는다. */
export function buyerPaidTaxStructureMessage(b: Body): string | null {
  const m = BUYER_PAID_TAX_MESSAGES;
  if (nonEmpty(b.companionAssets)) return m.companion;
  if (b.transferType === "burdened_gift") return m.burdened_gift;
  if (!SUPPORTED_TYPES.has(b.propertyType) || present(b.commercialBuildingValuation)) return m.asset_type;
  if (nonEmpty(b.parcels)) return m.parcels;
  if ((present(b.ownershipRatio) && b.ownershipRatio !== 1) || present(b.totalPropertyTransferPrice)) return m.share;
  if (
    b.transferCause === "public_expropriation" ||
    b.isAuctionTransfer === true ||
    present(b.housingCompensationTotal) ||
    present(b.splitLandCompensationTotal)
  )
    return m.expropriation_auction;
  if (
    (present(b.selfOwns) && b.selfOwns !== "both") ||
    present(b.landTransferPrice) ||
    present(b.buildingTransferPrice) ||
    b.saleSplitMode === "actual"
  )
    return m.land_building_split;
  if (hasDebt(b.carryoverTaxation) || hasDebt(b.landCarryoverPart) || hasDebt(b.buildingCarryoverPart)) return m.carryover_debt;
  if (present(b.rpSaleCounterparty) && b.rpSaleCounterparty !== "none") return m.related_sale;
  return null;
}

/** 켜져 있을 때의 차단 사유 — 구조가 먼저, 다음이 미응답. 꺼져 있으면 null. */
export function buyerPaidTaxIssue(b: Body): BuyerPaidTaxIssue | null {
  if (!isBuyerPaidTaxRequested(b)) return null;
  const structure = buyerPaidTaxStructureMessage(b);
  if (structure) return { path: "buyerPaysTransferTax", message: structure };
  if (!buyerPaidTaxScopeOf(b)) return { path: "buyerPaidTaxScope", message: BUYER_PAID_TAX_MESSAGES.scope_required };
  return null;
}
