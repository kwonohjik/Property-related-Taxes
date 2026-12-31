/**
 * 다건 농어촌특별세(소득금액 차감형 감면)의 **감면 전 산출세액** — `transfer-tax-aggregate-once.ts`에서 분리(800줄 정책).
 *
 * 감면 전 소득으로 기본공제를 다시 배분한다(NH-72). 감면 후 소득이 0인 자산은 본 배분에 행이 없고 split 자산은 펼치는 모양이
 * 달라 행 번호가 어긋나므로, 본 배분의 순위(행 번호)를 옮겨 쓰지 않는다 — 쓰면 순위가 엉뚱한 행에 붙고 그 행이 자산 카드
 * 순서에 따라 바뀐다. §103②이 정하지 않는 자리(같은 날 양도)는 재일46014-1685 「납세자에게 유리한 순서」 — 공제를 받는 행의
 * 순서 후보 중 감면 전 산출세액이 가장 작은 것을 쓴다. 본 배분 후보와 무관하므로 배분 행 모양마다 한 번만 구한다.
 */
import { allocateBasicDeduction, allocateBasicDeductionAcrossParts } from "./transfer-tax-aggregate-helpers";
import type { AssetRecord, BasicDeductionEligible } from "./transfer-tax-aggregate-helpers";
import { foldBasicUnitAllocation, unitAssetOf, unitIdOf, type BasicDeductionUnits } from "./transfer-tax-aggregate-basic-units";
import { withLongResidenceExcess } from "./transfer-tax-aggregate-long-residence";
import { computeGroupsAndComparison } from "./transfer-tax-aggregate-pickers";
import type { TaxRatesMap } from "@/lib/db/tax-rates";

/** 순서 후보 상한 — 250만원보다 작은 행이 여럿일 때만 닿는다. */
const ORDER_LIMIT = 64;

/**
 * 공제를 받는 행의 순서 후보 — 같은 자리(양도일, `FIRST`는 자산)의 행을 250만원이 찰 때까지 차례로 고른다.
 * 남는 행은 세율 ↓ → 소득 ↓ → propertyId · 파트 순이다(자산 카드 순서와 무관). 후보는 1건 이상.
 */
function baselineRanks(
  records: AssetRecord[],
  units: BasicDeductionUnits,
  available: number,
  strategy: "FIRST" | "EARLIEST_TRANSFER",
): Map<number, number>[] {
  const slotOf = (e: BasicDeductionEligible) => (strategy === "FIRST" ? unitAssetOf(units, e.idx) : e.transferDate.getTime());
  const roomOf = (e: BasicDeductionEligible) => e.income - Math.min(e.income, Math.max(0, e.reducibleIncome ?? 0));
  const id = (e: BasicDeductionEligible) => unitIdOf(records, units, e.idx);
  const rows = [...units.eligible].sort(
    (a, b) => slotOf(a) - slotOf(b) || (b.rate ?? 0) - (a.rate ?? 0) || b.income - a.income || (id(a) < id(b) ? -1 : 1),
  );
  const out: Map<number, number>[] = [];
  const walk = (head: BasicDeductionEligible[], rest: BasicDeductionEligible[], remaining: number) => {
    if (out.length >= ORDER_LIMIT) return;
    if (remaining <= 0 || rest.length === 0) {
      out.push(new Map([...head, ...rows.filter((e) => !head.includes(e))].map((e, i) => [e.idx, i])));
      return;
    }
    for (const e of rest.filter((x) => slotOf(x) === slotOf(rest[0]))) walk([...head, e], rest.filter((x) => x !== e), remaining - roomOf(e));
  };
  walk([], rows.filter((e) => roomOf(e) > 0), available);
  return out;
}

export function taxBeforeIncomeDeduction(args: {
  records: AssetRecord[];
  /** 감면 전 소득의 배분 행 — 본 배분과 같은 모양(파트 · 자산) */
  units: BasicDeductionUnits;
  /** 감면 전 자산별 소득 */
  incomes: number[];
  axis: "FIRST" | "EARLIEST_TRANSFER" | "PARTS_HIGHEST_RATE";
  available: number;
  annualUsed: number;
  rates: TaxRatesMap;
}): number {
  const { records, units, incomes, axis, available, annualUsed, rates } = args;
  const allocations =
    axis === "PARTS_HIGHEST_RATE"
      ? [allocateBasicDeductionAcrossParts(units.eligible as (BasicDeductionEligible & { rate: number })[], available)]
      : baselineRanks(records, units, available, axis).map((rank) => allocateBasicDeduction(units.eligible, available, axis, rank));
  return Math.min(
    ...allocations.map((allocation) => {
      const b = withLongResidenceExcess(records, incomes, foldBasicUnitAllocation(records, units, allocation), annualUsed);
      return computeGroupsAndComparison(records, incomes, b.allocatedBasic, rates, b.partBasic, "national", b.excess, b.partExcess).calculatedTax;
    }),
  );
}
