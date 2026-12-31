/**
 * 배우자 실제 상속액(§19) 4단계 제안 — 엔진이 칸이 비었을 때 쓰는 값을 미리 보여 준다.
 *
 * 칸을 비우면 폼은 값을 보내지 않고 엔진이 정한다(`runInheritanceDeductionStep`). 여기서는 같은 평가 단계
 * (`runEstateValuationSteps`)와 같은 함수(`computeSpouseActualBySplit`)를 불러 같은 금액을 낸다.
 *
 * 계획서: docs/00-pm/inheritance-spouse-actual-split.plan.md §3-2
 */
import { computeBequestAmounts } from "@/lib/tax-engine/deductions/section24-bequest";
import { SPOUSE_MIN } from "@/lib/tax-engine/deductions/inheritance-deduction-items";
import {
  computeSpouseActualBySplit,
  spouseActualAssumptionNotices,
  spouseSplitArgsFrom,
} from "@/lib/tax-engine/deductions/spouse-actual-split";
import { estateForSuggest } from "@/lib/calc/section24-suggest";
import type { EstateSuggestExtra } from "@/lib/calc/section24-suggest";
import type { DeductionSuggestion } from "@/lib/calc/inheritance-deduction-suggest";
import type {
  DebtItem,
  EstateItem,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";

export interface SpouseActualSuggestExtra extends EstateSuggestExtra {
  /** 상속인 외 유증액을 직접 입력한 경우만 — 비우면 자산 배분에서 도출 */
  legateeAmountNonHeir?: number;
}

const formatKrw = (n: number) => n.toLocaleString("ko-KR");
const notApplicable = (reason: string): DeductionSuggestion => ({
  value: 0,
  reason,
  breakdown: [],
  isApplicable: false,
});

export function suggestSpouseActualAmount(
  /** 재산 카드 + 주식 카드 원본 — 엔진 전달용 변환은 여기서 한다 */
  estateItems: EstateItem[],
  heirs: Heir[],
  debtItems?: DebtItem[],
  extra: SpouseActualSuggestExtra = {},
): DeductionSuggestion {
  const spouse = heirs.find((h) => h.relation === "spouse");
  if (!spouse) return notApplicable("배우자 상속인 없음");
  if (extra.decedentType === "non_resident") return notApplicable("비거주자 — 배우자공제 없음");

  const steps = estateForSuggest(estateItems, heirs, debtItems, extra);
  if (!steps) return notApplicable("입력 중인 재산이 있어 아직 계산할 수 없음");
  const args = spouseSplitArgsFrom(
    steps.input,
    steps.estate,
    extra.legateeAmountNonHeir ?? computeBequestAmounts(steps.input, steps.estate).nonHeirForSpouse,
  );

  const table = computeSpouseActualBySplit(args);
  if (!table) {
    return notApplicable(
      "협의분할 미입력 — 상속재산을 법정상속분대로 나눈 금액으로 계산(추정상속재산·사전증여 제외)",
    );
  }

  const breakdown = args.estateItems.flatMap((it) =>
    (it.heirAllocations ?? [])
      .filter((a) => a.heirId === spouse.id)
      .map((a) => `${it.name} → 배우자: ${formatKrw(a.amount)}원`),
  );
  if (table.spouseDebtDeducted > 0)
    breakdown.push(`배우자가 맡은 공과금·채무: −${formatKrw(table.spouseDebtDeducted)}원`);
  if (table.spouseExemptDeducted > 0)
    breakdown.push(`배우자가 받은 비과세·불산입 재산: −${formatKrw(table.spouseExemptDeducted)}원`);
  const u = table.undivided;
  if (u) {
    const net = u.estateValue - u.legateeDeducted - u.debt - u.exempt;
    breakdown.push(
      `나누지 않은 몫(재산${u.legateeDeducted > 0 ? " − 상속인 외 유증" : ""} − 공과금·채무 − 비과세) ${formatKrw(net)}원 × 법정상속분 ${(u.spouseRatio * 100).toFixed(4)}%: ${formatKrw(u.spouseShare)}원`,
    );
  }
  breakdown.push(`배우자 실제 상속액: ${formatKrw(table.actualAmount)}원`);

  const notes = [
    ...(table.actualAmount < SPOUSE_MIN
      ? ["실제 상속액이 없거나 5억원보다 적으면 배우자공제는 5억원입니다(상증법 §19④)."]
      : []),
    ...spouseActualAssumptionNotices(table, args),
  ];
  return {
    value: table.actualAmount,
    reason: "배우자가 받은 재산 − 맡은 공과금·채무 − 비과세 (집행기준 19-17-1)",
    breakdown,
    isApplicable: true,
    notes: notes.length > 0 ? notes : undefined,
  };
}
