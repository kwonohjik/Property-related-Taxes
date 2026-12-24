/**
 * 배우자 실제 상속액(상증법 §19①)을 비웠을 때의 기본값 — 상속재산을 법정상속분대로 나눈 금액.
 *
 *   max(0, 상속재산 − 상속인 외 유증 − 공과금·채무(장례비 제외) − 비과세·불산입) × 배우자 법정상속분
 *
 * - 실제 상속받은 금액에는 추정상속재산(§15)·사전증여(§13)를 넣지 않는다(재정경제부 재산세제과-566, 2007.5.15. ·
 *   집행기준 19-17-1). 둘 다 들어가는 한도액 (A − B + C) × D − E를 그대로 쓰면 공제가 커진다.
 * - 비율은 상속포기자를 뺀 실제 상속인 기준이다. 포기 전 비율(D)은 한도에만 쓴다.
 */
import type { Heir } from "../types/inheritance-gift.types";
import type { SpouseDefaultActualAmountTable } from "../types/inheritance-deduction-detail.types";
import { computeLegalShares } from "../inheritance-legal-share";
import { safeMultiplyThenDivide } from "../tax-utils";

export interface DefaultSpouseActualAmountArgs {
  heirs: Heir[];
  /** 상속재산가액 (본래 + 간주 — 추정상속재산·사전증여 제외) */
  estateValue: number;
  /** 상속인 외 유증 */
  legateeNonHeir: number;
  /** 공과금·채무 (장례비 제외) */
  debts: number;
  /** 비과세·공익법인 출연 */
  exempt: number;
}

/** 배우자가 없으면 undefined */
export function computeDefaultSpouseActualAmount(
  args: DefaultSpouseActualAmountArgs,
): SpouseDefaultActualAmountTable | undefined {
  const spouse = args.heirs.find((h) => h.relation === "spouse");
  if (!spouse) return undefined;
  const legal = computeLegalShares(args.heirs);
  const numerator = legal.shares.find((s) => s.heirId === spouse.id)?.numerator ?? 0;
  const base = Math.max(0, args.estateValue - args.legateeNonHeir - args.debts - args.exempt);
  return {
    estateValue: args.estateValue,
    legateeNonHeirDeducted: args.legateeNonHeir,
    debtDeducted: args.debts,
    exemptDeducted: args.exempt,
    base,
    spouseRatio: numerator / legal.denominator,
    actualAmount: safeMultiplyThenDivide(base, numerator, legal.denominator),
  };
}
