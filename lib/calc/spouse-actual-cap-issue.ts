/**
 * 배우자 실제 상속액(§19①) 직접 입력의 상한 — 배우자 몫 + 나누지 않은 재산을 넘는 금액은 계산 전에 차단.
 *
 * 추정상속재산(§15)·사전증여(§13)는 실제 상속받은 금액이 아니다(재정경제부 재산세제과-566 · 조심 2019서1884).
 * 공과금·채무·비과세를 뺀 금액을 넘는 구간은 누가 맡는지에 따라 달라지므로 막지 않고 엔진이 결과에 알린다.
 * ⑧·⑫·4단계 진행이 같은 헬퍼를 쓴다(사용자 결정 2026-12-28).
 */
import { computeBequestAmounts } from "@/lib/tax-engine/deductions/section24-bequest";
import { SPOUSE_MIN } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import { spouseReceivableMax, spouseSplitArgsFrom } from "@/lib/tax-engine/deductions/spouse-actual-split";
import { runEstateValuationSteps } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { injectSavingsAccrualForItems } from "@/lib/api/savings-accrual-route-inject";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

export function spouseActualOverCapIssue(
  input: Pick<
    InheritanceTaxInput,
    | "estateItems" | "heirs" | "deathDate" | "decedentType" | "foreignAddressHeir"
    | "debts" | "debtItems" | "exemptions" | "presumedItems" | "deductionInput"
  >,
): string | null {
  const typed = input.deductionInput?.spouseActualAmount;
  // 5억 이하는 §19④ 최소액과 결과가 같다
  if (typed === undefined || typed <= SPOUSE_MIN) return null;
  if (input.decedentType === "non_resident" || !input.heirs.some((h) => h.relation === "spouse")) return null;

  let max: number;
  try {
    const prepared = {
      ...input,
      debts: input.debts ?? 0,
      // §63④ auto 예금 미수이자 — ⑭ route와 같은 leaf·평가기준일
      estateItems: injectSavingsAccrualForItems(input.estateItems, input.deathDate, "deathDate"),
      funeralExpense: 0,
      funeralIncludesBongan: false,
      preGiftsWithin10Years: [],
      deductionInput: { heirs: input.heirs },
      creditInput: { isFiledOnTime: true },
    };
    const estate = runEstateValuationSteps(prepared, [], new Set(), [], []);
    const legatee =
      input.deductionInput.legateeAmountNonHeir ?? computeBequestAmounts(prepared, estate).nonHeirForSpouse;
    max = spouseReceivableMax(spouseSplitArgsFrom(prepared, estate, legatee), estate.grossEstateValue);
  } catch {
    return null; // 평가할 수 없는 재산이 있으면 그 입력의 검증이 따로 알린다
  }
  if (typed <= max) return null;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  return (
    `배우자 실제 상속액 ${won(typed)}이 배우자가 받을 수 있는 재산 ${won(max)}(배우자 몫과 나누지 않은 재산)보다 큽니다. ` +
    "추정상속재산과 사전증여재산은 실제 상속받은 금액에 넣지 않습니다(상증법 §19①, 재산세제과-566). " +
    "보험금·퇴직금·신탁재산은 「상속재산」 단계에 넣고 받은 사람을 고르세요. 칸을 비우면 자동으로 계산합니다."
  );
}
