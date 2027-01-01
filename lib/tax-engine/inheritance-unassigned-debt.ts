/**
 * 부담할 사람을 정하지 않은 채무·공과금·장례비를 어떻게 나누는가 — 엔진·⑧·⑫·단계 진행·입력 화면 공용 판정.
 *
 *  - `legal_share`       법정상속인이 있다 → 법정상속분(민법 §1009)
 *  - `corporate_bequest` 법정상속인이 없고 영리법인이 유증받았다 → 나누지 않는다. 채무는 영리법인에게 배분할 수 없고 법인이 채무를 맡은
 *                        유증을 넣을 칸이 없어 막지도 않는다(결과 경고 유지)
 *  - `sole_receiver`     법정상속인이 없고 재산을 받은 사람이 한 명뿐이다 → 그 사람이 전부 맡는다. 직접 고른 것과 결정세액이 같다
 *  - `assign_required`   법정상속인이 없고 재산을 받은 사람이 둘 이상인데 세대생략 수유자나 가산하는 사전증여(수증자 카드를 골랐는지는
 *                        보지 않는다)가 있다 → 누가 맡는지에 따라 §27 할증·§24 상속공제 한도·§28② 상속인별 한도가 달라져 부담할
 *                        사람을 고르게 한다(사용자 결정 2027-01-01)
 *  - `received_ratio`    그 밖의 법정상속인 없는 신고 → 받은 재산의 비율(세액공제 리뷰 N-20). 상속을 포기한 상속인만 받은 신고는 사전증여가
 *                        있어도 여기다 — 누가 맡아도 결정세액이 같다. 포기한 배우자(맡은 채무만큼 배우자공제가 달라짐)나
 *                       포기한 세대생략 대상자(§27 할증이 달라짐)가 받았으면 넣지 않는다
 *
 * `assign_required`에서도 넣지 않은 최소 장례비 500만원은 고를 칸이 없으므로 받은 재산의 비율로 나눈다.
 */
import { isForProfitCorporate } from "./inheritance-gift-common";
import { computeLegalShares } from "./inheritance-legal-share";
import { statutoryHeirIds } from "./inheritance-legal-share";
import { allocationDebtItems } from "./inheritance-tax-estate-steps";
import type { runEstateValuationSteps } from "./inheritance-tax-estate-steps";
import type { Heir, InheritanceTaxInput, PriorGift } from "./types/inheritance-gift.types";

export type UnassignedDebtRule = "legal_share" | "corporate_bequest" | "sole_receiver" | "assign_required" | "received_ratio";

/** @param priorGifts 상속세 과세가액에 가산하는(§13 기간 안) 사전증여 */
export function unassignedDebtRule(
  heirs: readonly Heir[],
  estateItems: InheritanceTaxInput["estateItems"],
  priorGifts: readonly Pick<PriorGift, "giftAmount">[],
): UnassignedDebtRule {
  if (computeLegalShares([...heirs]).shares.length > 0) return "legal_share";
  const received = new Set(estateItems.flatMap((it) => (it.heirAllocations ?? []).filter((a) => a.amount > 0).map((a) => a.heirId)));
  if (heirs.some((h) => isForProfitCorporate(h) && received.has(h.id))) return "corporate_bequest";
  if (received.size === 1) return "sole_receiver";
  const statutory = statutoryHeirIds(heirs);
  const sameTaxWhoeverBears = (h: Heir) => statutory.has(h.id) && h.relation !== "spouse" && !h.isGenerationSkipBeneficiary;
  if (heirs.every((h) => !received.has(h.id) || sameTaxWhoeverBears(h))) return "received_ratio";
  const affectsFinalTax = heirs.some((h) => h.isGenerationSkipBeneficiary) || priorGifts.some((g) => g.giftAmount > 0);
  return affectsFinalTax && received.size > 1 ? "assign_required" : "received_ratio";
}

/**
 * 영리법인 유증 구성에서 부담할 사람을 정하지 않은 채무 — 막지 않고 개인 수유자를 고르라고 알린다(사용자 결정 2027-01-01).
 * 재산을 받은 사람이 영리법인뿐이면 고를 사람이 없어 알리지 않는다.
 * 장례비는 공제한 금액(한도 적용, 비거주자 0원)으로 적고, 넣지 않은 최소 장례비는 고를 칸이 없어 알리지 않는다.
 */
export function corporateBequestUnassignedDebtNotice(
  input: InheritanceTaxInput,
  estate: ReturnType<typeof runEstateValuationSteps>,
): string | undefined {
  const { heirs, estateItems } = input;
  if (unassignedDebtRule(heirs, estateItems, []) !== "corporate_bequest") return undefined;
  const received = new Set(estateItems.flatMap((it) => (it.heirAllocations ?? []).filter((a) => a.amount > 0).map((a) => a.heirId)));
  if (!heirs.some((h) => !isForProfitCorporate(h) && received.has(h.id))) return undefined;
  const debtItems = allocationDebtItems(input, estate.collateralDebts);
  const funeralItems = debtItems.filter((d) => d.category === "funeral");
  const typedFuneral = input.debtItems?.length
    ? funeralItems.some((d) => d.amount > 0)
    : input.funeralExpense + (input.funeralBonganExpense ?? 0) > 0;
  // 한 항목이라도 부담자를 고르면 배부표가 장례비 전부를 그 사람 몫으로 본다
  const funeral = typedFuneral && !funeralItems.some((d) => d.heirAllocations?.length) ? estate.funeralDeduction : 0;
  const unassigned =
    debtItems.reduce((s, d) => (d.category === "funeral" || d.heirAllocations?.length ? s : s + d.amount), 0) +
    estate.legacyAggregateDebts +
    funeral;
  if (unassigned <= 0) return undefined;
  return (
    `부담할 사람을 정하지 않은 채무·공과금·장례비 ${unassigned.toLocaleString("ko-KR")}원은 상속인별로 나누지 않았습니다. ` +
    "개인 수유자가 맡았으면 「채무·공과·장례비 협의분할 입력」에서 부담할 사람을 고르세요. 누가 맡는지에 따라 영리법인 면제세액·세대생략 할증·" +
    "상속인별 세액이 달라집니다. 영리법인이 맡은 채무는 입력할 칸이 없어 계산에 반영하지 못합니다(확인 필요)."
  );
}
