/**
 * 법정상속인 없는 신고에서 부담할 사람을 정하지 않은 채무·공과금·장례비 — ⑧·⑫·단계 진행 같은 술어 (사용자 결정 2027-01-01).
 *
 * 누가 채무를 맡는지는 유언 내용에 따라 정해지는 사실이고(대법원 2022다220014 — 포괄적 유증인지 특정유증인지), 그에 따라 세대생략
 * 할증·상속공제 한도·상속인별 세액이 달라진다. 부담자를 정하지 않은 채무를 수유자끼리 나누는 방법의 직접 근거는 찾지 못해 고르게 한다.
 * 어떤 구성이 여기에 해당하는지는 엔진과 같은 `unassignedDebtRule`이 정한다.
 */
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { isNonResidentExcludedDebt } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { unassignedDebtRule } from "@/lib/tax-engine/inheritance-unassigned-debt";
import type { UnassignedDebtRule } from "@/lib/tax-engine/inheritance-unassigned-debt";
import type { DebtItem, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

type RuleInput = Pick<InheritanceTaxInput, "heirs" | "estateItems" | "deathDate"> & {
  preGiftsWithin10Years?: InheritanceTaxInput["preGiftsWithin10Years"];
};

export type UnassignedDebtInput = RuleInput &
  Partial<Pick<InheritanceTaxInput, "decedentType" | "debtItems" | "debts" | "funeralExpense" | "funeralBonganExpense">>;

const ruleOf = (input: RuleInput): UnassignedDebtRule =>
  unassignedDebtRule(
    input.heirs,
    input.estateItems,
    (input.preGiftsWithin10Years ?? []).filter((g) => isWithin13Cutoff(g, input.deathDate)),
  );

const REASON =
  "법정상속인이 없고 세대생략 수유자나 상속재산에 더하는 사전증여가 있으면, 누가 맡는지에 따라 세대생략 할증·상속공제·상속인별 세액이 달라져 자동으로 나누지 않습니다.";

/** 부담할 사람을 고르지 않은 항목인가 — 비거주자에게서 빼지 않는 채무·장례비는 계산에 쓰이지 않아 보지 않는다 */
const isUnassigned = (d: DebtItem, nonResident: boolean) =>
  d.amount > 0 &&
  !d.heirAllocations?.some((a) => a.amount > 0) &&
  !(nonResident && (d.category === "funeral" || isNonResidentExcludedDebt(d)));

export function unassignedDebtIssue(input: UnassignedDebtInput): { path: (string | number)[]; message: string } | null {
  if (ruleOf(input) !== "assign_required") return null;
  const nonResident = input.decedentType === "non_resident";
  if (input.debtItems?.length) {
    const index = input.debtItems.findIndex((d) => isUnassigned(d, nonResident));
    if (index < 0) return null;
    const name = input.debtItems[index].name.trim() || `${index + 1}번째 항목`;
    return {
      path: ["debtItems", index, "heirAllocations"],
      message: `채무·공과·장례비 「${name}」 — 부담할 사람을 고르세요. ${REASON}`,
    };
  }
  if (nonResident) return null; // 합계 입력은 비거주자에게서 빼지 않는다
  const field = (["debts", "funeralExpense", "funeralBonganExpense"] as const).find((k) => (input[k] ?? 0) > 0);
  if (!field) return null;
  return {
    path: [field],
    message: `공과금·채무·장례비를 합계로 입력했습니다. 「채무·공과·장례비 협의분할 입력」을 켜 항목마다 부담할 사람을 고르세요. ${REASON}`,
  };
}

/** 채무 편집 창 — 부담할 사람을 고르지 않았을 때의 안내. 법정상속인이 있으면 undefined(법정상속분 기본 문구) */
export function unassignedDebtHint(input: RuleInput): string | undefined {
  switch (ruleOf(input)) {
    case "legal_share":
      return undefined;
    case "assign_required":
      return "법정상속인이 없어 자동으로 나누지 않습니다. 부담할 사람을 고르세요.";
    case "sole_receiver":
      return "법정상속인이 없고 재산을 받은 사람이 한 명뿐이라, 부담할 사람을 고르지 않으면 그 사람이 전부 맡은 것으로 계산합니다.";
    case "corporate_bequest":
      return "법정상속인이 없고 영리법인이 유증받아 자동으로 나누지 않습니다. 개인 수유자가 맡았으면 그 사람을 고르세요.";
    case "received_ratio":
      return "법정상속인이 없어, 부담할 사람을 고르지 않으면 받은 재산 비율로 나눕니다.";
  }
}
