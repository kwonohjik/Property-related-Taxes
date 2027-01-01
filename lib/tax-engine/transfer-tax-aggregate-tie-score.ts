/**
 * §103② 같은 날 양도 — 기본공제 **순서 후보의 우열**(재일46014-1685 「납세자에게 유리」).
 *
 * 계획서: docs/02-design/features/transfer-bundled-multi-reduction-parity.plan.md
 */
import { buildLimitGroups } from "./aggregate-reduction-limits";

export interface TieScore {
  totalTax: number;
  determinedTax: number;
  calculatedTax?: number;
  /** 전액 감면인 호의 원 미만 절사 잔액 — 비교에서만 뺀다(§104⑤ 감면 후 비교와 같다). */
  floorResidueWon?: number;
  /** 조특법 §133 **5년 누적** 한도 대상 감면세액 — 다음 과세기간의 한도를 쓰는 금액. */
  fiveYearReduction?: number;
}

export function tieScoreOf(
  r: Omit<TieScore, "fiveYearReduction"> & { reductionBreakdown: { type: string; cappedAggregateReduction: number }[] },
  taxYear: number,
): TieScore {
  const types = new Set(buildLimitGroups(taxYear).flatMap((g) => (g.fiveYearLimit ? (g.fiveYearTypes ?? g.types) : [])));
  const sum = r.reductionBreakdown.reduce((s, b) => s + (types.has(b.type) ? b.cappedAggregateReduction : 0), 0);
  const { totalTax, determinedTax, calculatedTax, floorResidueWon } = r;
  // 잔액만큼 덜 적힌 감면세액을 되돌려 견준다 — 두지 않으면 1원 덜 적힌 후보가 이긴다.
  return { totalTax, determinedTax, calculatedTax, floorResidueWon, fiveYearReduction: sum > 0 ? sum + (floorResidueWon ?? 0) : 0 };
}

/**
 * 총 부담 → 결정세액(둘 다 절사 잔액을 뺀 값) → §133 5년 누적 대상 감면세액 → 산출세액 → 실제 총 부담 → 결정세액.
 * 전부 같으면 false — 호출측의 표시 규약 순서가 남는다.
 */
export function beatsTieScore(a: TieScore, b: TieScore): boolean {
  const keys = (s: TieScore) => [
    s.totalTax - (s.floorResidueWon ?? 0),
    s.determinedTax - (s.floorResidueWon ?? 0),
    s.fiveYearReduction ?? 0,
    s.calculatedTax ?? 0,
    s.totalTax,
    s.determinedTax,
  ];
  const other = keys(b);
  const diff = keys(a).map((v, i) => v - other[i]).find((d) => d !== 0);
  return diff !== undefined && diff < 0;
}
