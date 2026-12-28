/**
 * 양도소득세 다건 집계 — **합산에서 실제로 적용한 세율**의 자산별 기록 (표시 전용 · 신고 세액 불변).
 *
 * 같은 호(§104⑤2호)의 자산·파트는 과세표준을 합산해 세율을 다시 비교한다. 단독으로는 단기세율이 이기던 주택이 합산에서는 중과가 이길 수 있다
 * (3주택 1~2년 1.975억 + 2억 — 각자 60%, 합산 3.975억은 기본세율+30%p). 그런 버킷의 자산 열은 실제 과세한 세율·호를 적고,
 * 참고 산출세액은 버킷 산출세액을 과세표준 비율로 나눈 몫이다(사용자 결정 2026-12-27).
 * §104⑤1호(전체 누진)가 채택된 신고에는 쓰지 않는다 — 호출부가 가른다.
 *
 * 순수 함수.
 */
import { TRANSFER } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";
import { filingRateEcho, type RateClause } from "./transfer-tax-rate-clause";
import type { SplitPartRateClause } from "./transfer-tax-split-part-rate-clause";
import type { SplitRatePart } from "./transfer-tax-split-rate";

/** 합산 버킷 계산(`calcTax`)에서 읽는 값 */
type RateEchoSource = Parameters<typeof filingRateEcho>[0];
export interface BucketCalc extends RateEchoSource {
  calculatedTax: number;
  appliedRate: number;
  progressiveDeduction: number;
  surchargeRate?: number;
  shortTermNote?: string;
}

/** 버킷 산출세액 중 자산·파트 하나의 몫 */
export interface BucketShare {
  calc: BucketCalc;
  bucketBase: number;
  share: number;
  /** 끝자리를 받는 몫(버킷의 마지막 자산) */
  takesRemainder: boolean;
}

/** 자산(파트가 있으면 파트) 하나에 합산이 적용한 세율 */
export interface AppliedUnit {
  /** 파트 자산만 — `splitPartRateClauses`와 같은 순서 */
  partIndex?: number;
  /** 파트 자산만 — 차손 통산 파트 행(`lossParts.kind`)과 같은 이름 */
  partName?: SplitRatePart["kind"] | NonNullable<SplitRatePart["label"]>;
  taxBase: number;
  /** 합산 전 그 자산·파트의 산출세액 */
  calculatedTax: number;
  appliedRate: number;
  surchargeRate?: number;
  /** 적용 호·세율 — 버킷에 둘 이상이 들면 합산 계산의 승자다 */
  applied: { rateClause?: RateClause; appliedRate: number; surchargeReliefRate?: number };
  share?: BucketShare;
}

/**
 * 합산 승자 호가 단독 승자와 다른 자산·파트가 있는 버킷의 몫 — 없으면 `undefined`(종전 자산 단독 참고값).
 * 몫은 원 미만 절사하고 남는 끝자리는 과세표준이 있는 마지막 자산에 붙인다 — Σ 몫 = 버킷 산출세액.
 */
export function bucketSharesWhenWinnerDiffers(
  members: readonly { taxBase: number; rateClause?: RateClause }[],
  calc: BucketCalc,
): (BucketShare | undefined)[] | undefined {
  if (!members.some((m) => m.taxBase > 0 && m.rateClause !== calc.rateClause)) return undefined;
  const bucketBase = members.reduce((s, m) => s + m.taxBase, 0);
  const last = members.reduce((found, m, i) => (m.taxBase > 0 ? i : found), -1);
  const floors = members.map((m, i) => (i === last || m.taxBase <= 0 ? 0 : safeMultiplyThenDivide(calc.calculatedTax, m.taxBase, bucketBase)));
  const rest = calc.calculatedTax - floors.reduce((s, v) => s + v, 0);
  return members.map((m, i) =>
    m.taxBase > 0 ? { calc, bucketBase, share: i === last ? rest : floors[i], takesRemainder: i === last } : undefined,
  );
}

const won = (n: number) => n.toLocaleString("ko-KR");

const rateText = (c: BucketCalc) =>
  c.surchargeRate
    ? `기본세율+${Math.round(c.surchargeRate * 100)}%p`
    : c.progressiveDeduction > 0
      ? "누진세율"
      : `세율 ${Math.round(c.appliedRate * 100)}%`;

/** 산식 줄 — 배분을 그대로 적는다(「과세표준 × 세율」은 이 몫을 재현하지 않는다). */
function shareFormula(unit: AppliedUnit, { calc, bucketBase, share, takesRemainder }: BucketShare): string {
  const head =
    `${TRANSFER.COMPARATIVE_TAXATION} 2호 — 같은 호의 자산 과세표준을 합산한 ${won(bucketBase)}원에 ${rateText(calc)}를 적용한 ` +
    `산출세액 ${won(calc.calculatedTax)}원을 과세표준 비율로 나눈 몫: ${won(calc.calculatedTax)}`;
  const ratio = `${won(unit.taxBase)} ÷ ${won(bucketBase)}`;
  return takesRemainder
    ? `${head} − 다른 몫의 합 ${won(calc.calculatedTax - share)} = ${won(share)} (과세표준 비율 ${ratio} · 원 미만 끝자리 포함)`
    : `${head} × (${ratio}) = ${won(share)} (원 미만 절사)`;
}

const PART_NAME: Record<SplitRatePart["kind"], string> = {
  land: "토지분",
  building: "건물분",
  non_business_land: "비사업용 토지분",
  housing: "주택분",
};
const partText = (name: NonNullable<AppliedUnit["partName"]>) => PART_NAME[name as SplitRatePart["kind"]] ?? name;

const unitTax = (u: AppliedUnit) => u.share?.share ?? u.calculatedTax;

/** 자산의 참고 산출세액 — 몫을 나눈 파트는 몫, 나머지는 파트 산출세액 */
export const appliedTaxOf = (units: readonly AppliedUnit[]) => units.reduce((s, u) => s + unitTax(u), 0);

/**
 * 몫을 나눈 버킷에 든 자산의 표시값 — 없으면 `undefined`.
 * 파트 자산은 몫을 나눈 파트의 ③ 호를 합산 승자로 바꾸고, 세율 칸은 파트의 최고세율이다(재계산 표시 규약과 같다).
 */
export function sharedAssetView(units: readonly AppliedUnit[], partRateClauses: SplitPartRateClause[] | undefined) {
  const shared = units.find((u) => u.share)?.share;
  if (!shared) return undefined;
  const refCalculatedTax = appliedTaxOf(units);
  if (units.every((u) => u.partIndex === undefined)) {
    const { calc } = shared;
    return {
      refCalculatedTax,
      appliedRate: calc.appliedRate,
      progressiveDeduction: calc.progressiveDeduction,
      surchargeRate: calc.surchargeRate,
      rateEcho: filingRateEcho(calc),
      formula: shareFormula(units[0], shared),
      note: calc.shortTermNote,
      partRateClauses: undefined,
    };
  }
  const formula =
    units.map((u) => `${partText(u.partName!)}: ${u.share ? shareFormula(u, u.share) : won(u.calculatedTax)}`).join(" / ") +
    ` / 합계 ${won(refCalculatedTax)}`;
  const surcharge = Math.max(0, ...units.map((u) => (u.share ? u.share.calc.surchargeRate : u.surchargeRate) ?? 0));
  return {
    refCalculatedTax,
    appliedRate: Math.max(...units.map((u) => u.share?.calc.appliedRate ?? u.appliedRate)),
    progressiveDeduction: 0,
    surchargeRate: surcharge > 0 ? surcharge : undefined,
    rateEcho: undefined,
    formula,
    note: formula,
    partRateClauses: partRateClauses?.map((clause, index) => {
      const calc = units.find((u) => u.partIndex === index)?.share?.calc;
      if (!calc) return clause;
      const { specialRateBasis: _unused, ...echo } = filingRateEcho(calc);
      return { kind: clause.kind, ...echo, taxed: clause.taxed };
    }),
  };
}
