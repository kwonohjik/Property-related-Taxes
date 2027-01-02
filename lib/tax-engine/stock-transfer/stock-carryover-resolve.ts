/**
 * §97의2②3호 비교 — 증여 건별 판정 · 신고 전체 결정세액 (`stock-carryover.ts`에서 분리)
 *
 * ## ②3호를 조건으로 옮기면
 *
 * > 3. 제1항을 적용하여 계산한 양도소득 **결정세액**이 제1항을 적용하지 아니하고 계산한
 * >    양도소득 **결정세액**보다 **적은 경우**
 *
 * 단위 *i*(단건·국외는 종목, 매수 건이 있으면 매수 건 — `stock-carryover-units.ts`)는
 * `T(i=적용) < T(i=미적용)` 이면 배제된다. 나머지 단위의 상태는 그대로 둔다.
 * ⇒ 최종 조합은 **자기 자신을 재생산하는 조합**이어야 한다:
 *
 *   모든 i:  (i가 적용 상태인가)  ===  (T(i=적용) ≥ T(i=미적용))
 *
 * 동률은 「적은 경우」가 아니므로 **적용을 유지**한다 — 그래서 `≥`다. 입력 순서는 결과를 바꾸지 않는다.
 *
 * ## 왜 전체 결정세액인가 (Q-2)
 *
 * 「결정세액」은 §92의 계산 순서를 거친 **과세기간 단위** 개념이고, 조문에 「자산별 결정세액」은
 * 없다. 주식은 §103① 기본공제가 **그룹 단위 연 1회**라 종목 단위로 비교하면 실제로 판정이
 * 뒤집힌다(실측 격자 56건 중 4건 · 계획서 §4 Q-2).
 *
 * ## 복수해 (Q-2b)
 *
 * 조건을 만족하는 조합이 여럿이면 **적용(A)이 가장 많은 것**을 택한다. 실측 24건에서
 * 복수해는 **전부 세액 동률**이었다. 증여 건이 여럿일 때 비교하는 순서를 정한 법령·해석례는
 * 확인하지 못해 결과 화면이 「확인 필요」로 알린다(결정 Q-9 — `filingUnitCount`).
 *
 * Layer 2 (Pure Engine): 세액 계산 함수는 매개변수로 주입받는다(순환 방지).
 */

import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { isForeignStockItem, type AggregateStockItemInput } from "./foreign-stock-aggregate-adapter";
import { buildForeignScenarioA, buildForeignScenarioB } from "./foreign-stock-carryover";
import { solveCarryoverCombination } from "./stock-carryover-solver";
import {
  buildStockScenarioA,
  buildStockScenarioB,
  declaresCarryover,
  dropItemCarryoverForLots,
  hasCarryoverLot,
  isCarryoverAssetExcluded,
  revertLotToPurchase,
} from "./stock-carryover";
import {
  carryoverUnitLimitMessage,
  listCarryoverUnits,
  MAX_CARRYOVER_UNITS,
  unmetCarryoverLots,
  type CarryoverItemFigures,
} from "./stock-carryover-units";
import { isSplitMode } from "./stock-transfer-helpers";
import type { ForeignStockInput } from "./types/foreign-stock.types";
import type { CarryoverComparisonFigures, CarryoverUnitDetail, StockTransferInput } from "./types/stock-transfer.types";

/** 배열 전체의 결정세액 — 다종목은 그 세액에 매도일별 공통 필요경비 몫이 쓰인 기준을 함께 준다 (결정 Q-26) */
type TotalTax = number | { tax: number; commonExpenseBasis: CarryoverComparisonFigures["commonExpenseBasis"] };

/**
 * carryover 종목의 A/B를 확정해 **그대로 계산에 넘길 수 있는 입력 배열**을 돌려준다.
 *
 * @param rawInputs       종목 배열 (그대로의 사용자 입력)
 * @param computeTotalTax 배열 전체의 **결정세액** 합계
 * @param evaluateItem    종목 단독 계산값 — 단건 증여세 한도(양도소득금액)와 비교표(필요경비·세율)가 읽는다
 */
export function resolveStockCarryover<T extends AggregateStockItemInput>(
  rawInputs: T[],
  computeTotalTax: (list: T[]) => TotalTax,
  evaluateItem: (i: T) => CarryoverItemFigures,
): T[] {
  const isForeign = (v: T): v is T & ForeignStockInput => isForeignStockItem(v);
  const units = listCarryoverUnits(rawInputs);
  /** 종목 번호 → 그 종목의 단위들(비트 번호 · 매수 건 번호) */
  const unitsOf = new Map<number, { bit: number; lot?: number }[]>();
  units.forEach((u, bit) => unitsOf.set(u.item, [...(unitsOf.get(u.item) ?? []), { bit, lot: u.lot }]));

  // 매수 건이 있으면 이월과세는 매수 건이 정본이다 — 이후 A/B·base는 종목 축을 떼어 낸 배열을 읽는다
  const inputs = rawInputs.map((v, i) => {
    if (isForeign(v)) return v;
    const d = dropItemCarryoverForLots(v as StockTransferInput);
    const lots = new Set(unitsOf.get(i)?.map((u) => u.lot));
    if (!d.acquisitionLots?.some((_, k) => lots.has(k))) return d as T;
    const unmet = unmetCarryoverLots(d, lots);
    return {
      ...d,
      ...(unmet.length > 0 ? { carryoverUnmetLots: unmet } : {}),
      // 비교 단위에 들지 못한 이월과세 건은 대상 자산이 아니다 — 보유기간도 증여받은 날부터다(§104②2호)
      acquisitionLots: d.acquisitionLots.map((l, k) =>
        lots.has(k) ? { ...l, carryoverLotIndex: k } : l.acquisitionCause === "carryover_gift" ? revertLotToPurchase(l) : l,
      ),
    } as T;
  });

  /**
   * 게이트를 못 넘은 `carryover_gift`는 **여기서 B로 되돌린다**.
   *
   * 🔑 이것이 계획서 **P-6**의 수정이다 — 종전에는 `calcHoldingPeriod`가 게이트 중
   * ⓒ·ⓓ만 보고 **관계 요건(ⓔ)을 판정하지 않아**, 배우자 사별·직계존비속 사망·관계
   * 부적격인데도 증여자 취득일로 소급했다(과소과세).
   */
  const base = inputs.map((v, i) => {
    if (unitsOf.has(i)) return v;
    if (isForeign(v)) return v.acquisitionCause === "carryover_gift" ? (buildForeignScenarioB(v) as T) : v;
    const d = v as StockTransferInput;
    // 제4호 자산은 매수 건의 선언도 되돌려야 한다 — `hasCarryoverLot`이 거짓이라 남겨 두면 lot 엔진이 승계한다
    if (isCarryoverAssetExcluded(d) && declaresCarryover(d)) {
      return { ...buildStockScenarioB(d), carryoverExclusionReason: "not_eligible_asset" } as T;
    }
    if (d.acquisitionCause === "carryover_gift") return buildStockScenarioB(d) as T;
    if (!hasCarryoverLot(d)) return v;
    const reverted = buildStockScenarioB(d);
    // 이번에 판 주식에 이월과세 증여 건이 없다 — 비교할 것이 없으므로 결과에도 싣지 않는다
    return (isSplitMode(d) && unmetCarryoverLots(d, new Set()).length === 0 ? { ...reverted, carryoverOutcome: undefined } : reverted) as T;
  });

  if (units.length === 0) return base;
  if (units.length > MAX_CARRYOVER_UNITS) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, carryoverUnitLimitMessage(units.length));
  }

  // 종목의 시나리오는 그 종목 단위들의 켜짐 상태마다 한 번만 만든다(조합 수와 무관).
  const built = new Map<string, T>();
  const buildItem = (i: number, mask: number): T => {
    const own = unitsOf.get(i)!;
    const on = own.filter((u) => (mask >> u.bit) & 1);
    const key = `${i}:${on.map((u) => u.bit).join(",")}`;
    const cached = built.get(key);
    if (cached) return cached;
    const v = inputs[i];
    const income = (x: unknown) => evaluateItem(x as T).transferIncome;
    let item: T;
    if (isForeign(v)) {
      item = (on.length > 0 ? buildForeignScenarioA(v, income) : buildForeignScenarioB(v)) as T;
    } else {
      const d = v as StockTransferInput;
      if (on.length === 0) item = buildStockScenarioB(d) as T;
      else {
        const applied = buildStockScenarioA(d, income);
        const off = new Set(own.filter((u) => !on.includes(u)).map((u) => u.lot));
        item = (
          off.size === 0
            ? applied
            : { ...applied, acquisitionLots: applied.acquisitionLots!.map((l, k) => (off.has(k) ? revertLotToPurchase(l) : l)) }
        ) as T;
      }
    }
    built.set(key, item);
    return item;
  };
  const materialize = (mask: number): T[] => base.map((v, i) => (unitsOf.has(i) ? buildItem(i, mask) : v));
  const saleDateBasis = new Map<number, CarryoverComparisonFigures["commonExpenseBasis"]>();
  const { mask: solved, taxOf } = solveCarryoverCombination({
    unitCount: units.length,
    materialize,
    computeTotalTax: (list: T[], mask) => {
      const total = computeTotalTax(list);
      if (typeof total === "number") return total;
      saleDateBasis.set(mask, total.commonExpenseBasis);
      return total.tax;
    },
  });

  /**
   * (이동평균) 이번에 팔지 않아 세액을 바꾸지 않는 매수 건은 동률로 「적용」이 된다. 켜 둔 채로 두면 실제로 판 건이
   * 모두 배제된 종목까지 「적용」으로 표시되므로 꺼서 내보낸다(세액은 같다). 비교표에도 싣지 않는다.
   */
  const inert = new Set(
    units.flatMap((u, bit) =>
      u.lot !== undefined &&
      taxOf(solved | (1 << bit)) === taxOf(solved & ~(1 << bit)) &&
      evaluateItem(buildItem(u.item, solved)).ofLot(u.lot).soldShares === 0
        ? [bit]
        : [],
    ),
  );
  const withoutInert = [...inert].reduce((m, bit) => m & ~(1 << bit), solved);
  if (taxOf(withoutInert) !== taxOf(solved)) inert.clear();
  const best = inert.size > 0 ? withoutInert : solved;
  const filingUnitCount = units.length - inert.size;

  /** ②3호가 견준 **두 세액**과 그때의 필요경비·세율 — 켤 단위만 켜고 끈 값이다 */
  const compare = (i: number, bits: number, lot?: number) => {
    const on = best | bits;
    const off = best & ~bits;
    const a = evaluateItem(buildItem(i, on));
    const b = evaluateItem(buildItem(i, off));
    const basis = (mask: number, own: CarryoverItemFigures) =>
      taxOf(mask) > 0 ? (own.commonExpenseBasis ?? saleDateBasis.get(mask)) : undefined;
    const commonExpenseBasis = basis(on, a) ?? basis(off, b);
    return {
      appliedTotalTax: taxOf(on),
      excludedTotalTax: taxOf(off),
      adjusted: lot === undefined ? undefined : a.ofLot(lot).adjusted,
      giftTaxCap: lot === undefined ? undefined : a.ofLot(lot).giftTaxCap,
      figures: {
        applied: {
          donorCapex: a.donorCapex - b.donorCapex,
          giftTax: a.giftTax - b.giftTax,
          rates: lot === undefined ? a.rates : a.ofLot(lot).rates,
        },
        excluded: { rates: lot === undefined ? b.rates : b.ofLot(lot).rates },
        ...(commonExpenseBasis ? { commonExpenseBasis } : {}),
      },
    };
  };

  return materialize(best).map((item, i) => {
    const shown = unitsOf.get(i)?.filter((u) => !inert.has(u.bit));
    if (!shown) return item;
    // 판 주식에 이월과세 증여 건이 없다 — 비교할 것이 없으므로 결과에도 싣지 않는다
    if (shown.length === 0) return { ...item, carryoverOutcome: undefined };
    const whole = compare(i, shown.reduce((m, u) => m | (1 << u.bit), 0), shown.length === 1 ? shown[0].lot : undefined);
    const lotUnits = shown.flatMap((u): CarryoverUnitDetail[] => {
      if (u.lot === undefined) return [];
      const lot = (inputs[i] as StockTransferInput).acquisitionLots![u.lot];
      const { appliedTotalTax, excludedTotalTax, figures, adjusted, giftTaxCap } = compare(i, 1 << u.bit, u.lot);
      return [
        {
          lotIndex: u.lot,
          giftDate: lot.acquisitionDate,
          shareCount: adjusted?.shareCount ?? lot.shareCount,
          soldShares: evaluateItem(item).ofLot(u.lot).soldShares,
          outcome: (best >> u.bit) & 1 ? "applied" : "excluded",
          priceInherited: lot.donorAcquisitionPrice !== undefined,
          donorAcquisitionPricePerShare: adjusted ? adjusted.donorPerShare : lot.donorAcquisitionPrice,
          giftDateValuationPerShare: adjusted?.perShare ?? lot.perShareAcquisitionPrice,
          ...(adjusted ? { capitalAdjusted: true as const } : {}),
          appliedTotalTax,
          excludedTotalTax,
          figures,
          ...(giftTaxCap ? { giftTaxCap } : {}),
        },
      ];
    });
    return {
      ...item,
      carryoverComparison: { appliedTotalTax: whole.appliedTotalTax, excludedTotalTax: whole.excludedTotalTax },
      // 증여 건이 둘 이상이면 건별 비교(`carryoverUnits`)가 정본이다
      ...(shown.length === 1 ? { carryoverComparisonFigures: whole.figures } : {}),
      ...(lotUnits.length > 0
        ? {
            carryoverUnits: lotUnits,
            carryoverPriceInherited: lotUnits.some((u) => u.outcome === "applied" && u.priceInherited),
          }
        : {}),
      carryoverFilingUnitCount: filingUnitCount,
    };
  });
}
