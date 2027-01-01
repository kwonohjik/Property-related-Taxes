/**
 * §24 1호·2호 4단계 표시값 — 칸을 비웠을 때 엔진이 쓰는 금액을 같은 평가 단계·같은 함수로 구한다.
 * 폼은 자동값을 보내지 않는다(엔진 `resolveSection24Amounts`가 정한다).
 */
import { runEstateValuationSteps } from "@/lib/tax-engine/inheritance-tax-estate-steps";
import { computeBequestAmounts } from "@/lib/tax-engine/deductions/section24-bequest";
import { resolveSection24Amounts } from "@/lib/tax-engine/deductions/section24-bequest";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import type { DeductionSuggestion } from "@/lib/calc/inheritance-deduction-suggest";
import type { DebtItem, EstateItem, ExemptionCheckedItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface EstateSuggestExtra {
  deathDate?: string;
  decedentType?: "resident" | "non_resident";
  /** §67④ 9개월 — §16② 주식 한도 비율의 시기가 갈린다 */
  foreignAddressHeir?: boolean;
  /** 공과금·채무 합계 칸 (채무 명세가 있으면 엔진이 쓰지 않는다) */
  aggregateDebt?: number;
  exemptions?: ExemptionCheckedItem[];
  presumedItems?: PresumedInheritanceItem[];
  /** 장례비 합계 칸 (채무 명세가 있으면 엔진이 쓰지 않는다) */
  funeralExpense?: number;
  funeralBonganExpense?: number;
  /** §24 전용 — 법정상속인 없는 신고에서 넣지 않은 최소 장례비를 나누는지가 가산하는 사전증여 유무로 갈린다 */
  priorGifts?: PriorGift[];
}

/** 4단계 제안용 엔진 STEP 1~5 — 입력 중인 카드(금액 없는 전세보증금 등)가 있으면 null */
export function estateForSuggest(
  /** 재산 카드 + 주식 카드 원본 — 엔진 전달용 변환은 여기서 한다 */
  estateItems: EstateItem[],
  heirs: Heir[],
  debtItems: DebtItem[] | undefined,
  extra: EstateSuggestExtra,
) {
  try {
    const input = {
      decedentType: extra.decedentType ?? ("resident" as const),
      foreignAddressHeir: extra.foreignAddressHeir,
      deathDate: extra.deathDate ?? "",
      estateItems: buildInheritanceEngineItems(estateItems, extra.deathDate),
      funeralExpense: extra.funeralExpense ?? 0,
      funeralBonganExpense: extra.funeralBonganExpense ?? 0,
      funeralIncludesBongan: false,
      debts: extra.aggregateDebt ?? 0,
      debtItems,
      exemptions: extra.exemptions,
      presumedItems: extra.presumedItems,
      preGiftsWithin10Years: [],
      heirs,
      deductionInput: { heirs },
      creditInput: { isFiledOnTime: true },
    };
    return { input, estate: runEstateValuationSteps(input, [], new Set(), [], []) };
  } catch {
    return null; // 평가 함수가 예외를 던진다 — 입력이 끝나면 다시 계산된다
  }
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export interface Section24Suggestion {
  /** 1호 상속인 외 유증액 */
  legatee: DeductionSuggestion;
  /** 2호 상속포기로 다음 순위가 받은 재산 */
  heirWaiver: number;
  /** 상속인 외에게 배분한 재산(§24 2호와 겹치는 금액을 빼기 전) — 엔진의 영리법인 유증 안내와 같은 비교 기준 */
  legateeAllocated: number;
}

export function suggestSection24Amounts(
  estateItems: EstateItem[],
  heirs: Heir[],
  debtItems?: DebtItem[],
  extra: EstateSuggestExtra = {},
  /** 직접 입력한 2호 — 같은 재산을 1호에서 다시 빼지 않는다 */
  typedHeirWaiver?: number,
): Section24Suggestion {
  const none = (reason: string): Section24Suggestion => ({
    legatee: { value: 0, reason, breakdown: [], isApplicable: false },
    heirWaiver: 0,
    legateeAllocated: 0,
  });
  const steps = estateForSuggest(estateItems, heirs, debtItems, extra);
  if (!steps) return none("입력 중인 재산이 있어 아직 계산할 수 없음");
  const cutoffFilteredGifts = (extra.priorGifts ?? []).filter((g) => isWithin13Cutoff(g, extra.deathDate ?? ""));
  const auto = computeBequestAmounts(steps.input, { ...steps.estate, cutoffFilteredGifts });
  const resolved = resolveSection24Amounts(auto, { heirWaiver: typedHeirWaiver });

  const statutory = statutoryHeirIds(heirs);
  const nameOf = new Map(heirs.filter((h) => !statutory.has(h.id)).map((h) => [h.id, h.name?.trim() || "상속외자"]));
  const breakdown = steps.input.estateItems.flatMap((it) =>
    (it.heirAllocations ?? [])
      .filter((a) => nameOf.has(a.heirId) && a.amount > 0)
      .map((a) => `${it.name} → ${nameOf.get(a.heirId)}: ${won(a.amount)}`),
  );
  if (breakdown.length === 0) {
    return { ...none(nameOf.size === 0 ? "상속외자 미지정" : "상속외자가 받은 재산 없음"), heirWaiver: resolved.heirWaiver, legateeAllocated: auto.nonHeirForSpouse };
  }
  const deducted = auto.nonHeirGross - resolved.legateeForLimit;
  if (deducted > 0) breakdown.push(`그 사람이 맡은 채무·공과금·장례비와 비과세·불산입 재산: −${won(deducted)}`);
  breakdown.push(`상속외자 유증 합계(과세가액 상당액): ${won(resolved.legateeForLimit)}`);
  return {
    legatee: {
      value: resolved.legateeForLimit,
      reason: "협의분할 중 수유자·법인·뒤 순위 친족 분배 합 − 맡은 채무",
      breakdown,
      isApplicable: true,
    },
    heirWaiver: resolved.heirWaiver,
    legateeAllocated: auto.nonHeirForSpouse,
  };
}
