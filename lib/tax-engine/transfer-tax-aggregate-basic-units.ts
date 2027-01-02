/**
 * 다건 §103② 기본공제 **배분 단위** — 토지·건물 분리취득(split) 자산은 파트로 펼친다(F-B).
 *
 * 같은 날 양도한 자산 사이의 순서는 재일46014-1685 「납세자에게 유리하다고 판단되는 양도자산의 양도소득금액에서부터」로
 * 정하고, 무엇이 유리한지는 신고 전체 세액으로 후보를 평가한다(`pickFavorableTieRank`). split 자산을 **한 덩어리**로
 * 두면 그 후보가 「자산 순열」뿐이라, 분리 신고(토지 자산 + 건물 자산)가 고르는 「토지 파트 → 다른 자산 → 건물 파트」를
 * 고를 수 없다. 파트는 §104⑤ 후단이 「별개의 자산」으로 보는 합산 단위이고 양도일이 같으므로, 배분 후보에도 파트로 넣는다.
 *
 * 실측(계획서 `docs/02-design/features/transfer-split-basic-deduction-units-and-order-rounding.plan.md` §1·§3·§4):
 *   · 3건 신고 4/3,584셀 · §77 감면 + 이익 + 차손 62/2,688셀이 분리 신고와 같아진다(전부 하락).
 *   · 분리 신고·단건·§133 격자는 0셀 변동.
 *
 * 펼치는 자산: split 세액이 파트를 만드는 자산(`splitPartBasicUnits`)이고, 감면이 없거나 §77 감면 파트가 확정된 자산(5B
 * `partWise` — 감면소득은 그 파트 몫). 두 파트 모두 감면대상이면 감면소득을 파트에 나눌 근거가 없어 펼치지 않는다(Q-①b).
 * §155⑳ 특례 자산은 split 파트 모델을 쓰지 않으므로 펼치지 않는다.
 */
import { parseRatesFromMap } from "./transfer-tax";
import { aggregateSplitContextOf } from "./transfer-tax-aggregate-group-tax";
import { appliedPartWiseOf } from "./transfer-tax-aggregate-reduction-per-clause";
import { keepsDefaultPartOrder, reducedPartKindsOf } from "./reduction-part-wise";
import { splitPartBasicUnits } from "./transfer-tax-split-part-seeds";
import { pickFavorableTieRank, sortIdOf, tieSearchTruncated } from "./transfer-tax-aggregate-helpers";
import type { TieScore } from "./transfer-tax-aggregate-tie-score";
import { searchSameDayOrders } from "./transfer-tax-aggregate-tie-search";
import { compareKeys } from "./transfer-tax-aggregate-content-key";
import { contentKeyOf } from "./transfer-tax-aggregate-content-key";
import type { AssetRecord, BasicDeductionEligible, TieCandidate } from "./transfer-tax-aggregate-helpers";

export interface BasicDeductionUnits {
  /** 배분 행 — 자산 행은 자산 인덱스, 파트 행은 `records.length` 이상의 인덱스다. */
  eligible: BasicDeductionEligible[];
  /** 파트 행 인덱스 → 자산 · 파트 번호(`splitPartBasicUnits` 순서) · 파트 수. 자산 행은 없다. */
  partOf: Map<number, { asset: number; part: number; parts: number }>;
}

export function expandSplitBasicUnits(records: AssetRecord[], eligible: BasicDeductionEligible[]): BasicDeductionUnits {
  const partOf = new Map<number, { asset: number; part: number; parts: number }>();
  let next = records.length;
  const rows = eligible.flatMap((e): BasicDeductionEligible[] => {
    const r = records[e.idx];
    if ((!r.result.splitDetail && !r.result.parcelRateParts) || r.result.rentalHousingExceptionDetail?.applied === true) return [e];
    const partWise = appliedPartWiseOf(r.result);
    const units = splitPartBasicUnits(aggregateSplitContextOf(r, e.income, 0, parseRatesFromMap(r.rates)));
    if (!units) return [e];
    const reducedKinds = partWise ? reducedPartKindsOf(partWise) : [];
    // 감면소득(B)은 자산 하나의 값이다 — 나눌 근거가 없으면 펼치지 않는다. 파트마다 감면율이 정해진 자산(§77의3)은 파트 소득이 곧 B다.
    const tiers = partWise?.parcels?.tiers;
    const hasReduction = !!r.result.reductionTypeApplied || (e.reducibleIncome ?? 0) > 0;
    if (keepsDefaultPartOrder(hasReduction, partWise, units.map((u) => u.key))) return [e];
    return units.flatMap((u, part) => {
      const idx = next++;
      partOf.set(idx, { asset: e.idx, part, parts: units.length });
      if (u.income <= 0) return [];
      const reduced = reducedKinds.includes(u.key);
      return [
        {
          ...e,
          idx,
          assetIdx: e.idx,
          income: u.income,
          rate: u.rate,
          reducibleIncome: !reduced ? 0 : tiers ? u.income : e.reducibleIncome,
          reducibleBuckets: !reduced ? [] : tiers ? [{ income: u.income, rate: tiers.find((t) => t.keys.includes(u.key))!.rate }] : e.reducibleBuckets,
        },
      ];
    });
  });
  return { eligible: rows, partOf };
}

/** 행 단위 배분 → 자산별 배분(표시·감면 C) + split 자산의 파트별 배분(세액 — `partBasicDeduction`). */
export function foldBasicUnitAllocation(
  records: AssetRecord[],
  units: BasicDeductionUnits,
  allocation: { idx: number; amount: number }[],
): { allocatedBasic: number[]; partBasic: (number[] | undefined)[] } {
  const allocatedBasic = records.map(() => 0);
  const partBasic: (number[] | undefined)[] = records.map(() => undefined);
  for (const p of units.partOf.values()) partBasic[p.asset] ??= new Array<number>(p.parts).fill(0);
  for (const a of allocation) {
    const p = units.partOf.get(a.idx);
    if (!p) {
      allocatedBasic[a.idx] = a.amount;
      continue;
    }
    allocatedBasic[p.asset] += a.amount;
    partBasic[p.asset]![p.part] = a.amount;
  }
  return { allocatedBasic, partBasic };
}

/**
 * 배분 행 모양 하나의 순서 선택. 세액이 같은 후보 사이의 순서(표시 규약)는 다건이 propertyId 사전순, 일괄양도(`rateFirst`)가
 * 한계세율 ↓ → 자산 번호 ↑다. 후보가 상한 이하면 순열을 다 보고, 넘으면 `searchSameDayOrders`가 고른다 — 어느 쪽이든
 * 평가하는 후보 집합은 자산 목록의 순서와 무관하다.
 */
export function pickBasicUnitOrder(args: {
  records: AssetRecord[];
  units: BasicDeductionUnits;
  tieGroups: number[][];
  reducibleGroups: number[][];
  rateFirst: boolean;
  /** 이번 신고에서 남은 기본공제 */
  available: number;
  strategy: "FIRST" | "EARLIEST_TRANSFER";
  evaluate: (candidate: TieCandidate) => TieScore;
}): TieCandidate {
  const { records, units, tieGroups, reducibleGroups, rateFirst, available, strategy, evaluate } = args;
  if (tieGroups.length === 0 && reducibleGroups.length === 0) return {};
  const truncated = tieSearchTruncated(tieGroups, reducibleGroups);
  const rows = new Map(units.eligible.map((e) => [e.idx, e]));
  const rateOf = (idx: number) => (units.partOf.size > 0 && truncated ? rows.get(idx)?.rate : undefined) ?? records[unitAssetOf(units, idx)].result.appliedRate;
  const incomeOf = (idx: number) => (units.partOf.size > 0 && truncated ? (rows.get(idx)?.income ?? 0) : 0);
  const idOf = (idx: number) => unitIdOf(records, units, idx);
  // 같은 일반건물의 카드끼리는 단건 계산기(`PARTS_HIGHEST_RATE`)처럼 소득이 큰 카드부터다.
  // 묶음은 첫 카드의 자리로 줄 세운다 — 채무분 카드가 목록 끝에 붙어 묶음이 끊겨도 비교가 한 줄(추이적)이다.
  const groupStart = new Map<string, number>();
  records.forEach(({ item }, i) => {
    if (item.orderByPartIncome && !groupStart.has(item.orderGroup!)) groupStart.set(item.orderGroup!, i);
  });
  const posOf = (idx: number) => {
    const asset = unitAssetOf(units, idx);
    const { orderByPartIncome, orderGroup } = records[asset].item;
    return orderByPartIncome ? groupStart.get(orderGroup!)! : asset;
  };
  const unitIncome = new Map(units.eligible.map((e) => [e.idx, e.income]));
  const partIncome = (a: number, b: number) => {
    const x = records[unitAssetOf(units, a)].item;
    const y = records[unitAssetOf(units, b)].item;
    return x.orderByPartIncome && y.orderByPartIncome && x.orderGroup === y.orderGroup ? unitIncome.get(b)! - unitIncome.get(a)! : 0;
  };
  const byRate = (a: number, b: number) =>
    rateOf(b) - rateOf(a) || incomeOf(b) - incomeOf(a) || posOf(a) - posOf(b) || partIncome(a, b) || unitAssetOf(units, a) - unitAssetOf(units, b) || a - b;
  const byId = (a: number, b: number) => (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : a - b);
  const display = rateFirst ? byRate : byId;
  if (!truncated) return pickFavorableTieRank(tieGroups, display, evaluate, reducibleGroups);
  // 후보를 다 볼 수 없다 — 후보 집합은 자산 내용 순으로 만든다(목록 순서 · 자산 id와 무관).
  const keys = new Map(
    units.eligible.map((e) => [e.idx, contentKeyOf([records[unitAssetOf(units, e.idx)].item, units.partOf.get(e.idx)?.part ?? 0])]),
  );
  const byContent = (a: number, b: number) =>
    (rows.get(b)!.rate ?? 0) - (rows.get(a)!.rate ?? 0) ||
    rows.get(b)!.income - rows.get(a)!.income ||
    compareKeys(keys.get(a)!, keys.get(b)!) ||
    a - b;
  return searchSameDayOrders({
    rows: units.eligible,
    available,
    strategy,
    withBlocks: reducibleGroups.length > 0,
    contentOrder: byContent,
    displayOrder: display,
    evaluate,
  });
}

/** 세액이 같은 후보 사이의 id 순에 쓰는 행 순서 키 — 파트 행은 `자산 순서 키#파트번호`. */
export function unitIdOf(records: AssetRecord[], units: BasicDeductionUnits, idx: number): string {
  const p = units.partOf.get(idx);
  return p ? `${sortIdOf(records[p.asset])}#${p.part}` : sortIdOf(records[idx]);
}

/** 행이 속한 자산 인덱스. */
export const unitAssetOf = (units: BasicDeductionUnits, idx: number): number => units.partOf.get(idx)?.asset ?? idx;
