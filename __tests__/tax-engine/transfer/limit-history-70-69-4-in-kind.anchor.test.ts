/**
 * 조특법 §133① 5개 과세기간 합산 — §70·§69의4·종전 §66~§68 현물출자 감면 이력 (계획서 transfer-2027-amendment §6.1b FX-2)
 *
 * 종전에는 2025년 이후 양도의 한도군이 자경 3종·축산·어업만 담아, 화면에서 고를 수 있는 §70·§69의4 이력을 합산하지 않았다
 * (당해 자경 1억 + 이력 1.5억 → 감면 1억. 조문대로면 5년 2억 − 1.5억 = 5천만).
 *
 * | 양도연도 | §70·§69의4 | 현물출자(종전 §66④·§67④·§68②) | 근거 |
 * |---|---|---|---|
 * | 2016~2024 | 합산 | 합산 | §133①1호·2호 「제66조부터 제69조까지 … 제70조」 |
 * | 2025~2026 | 합산 | 합산 | 같다(§77 계열만 ②로 분리) |
 * | 2027~ | 합산 | 5년 합산에만 | §133①(법률 제22152호) · 부칙 §35② |
 */
import { describe, it, expect } from "vitest";
import { applyFiveYearLimits, buildLimitGroups } from "@/lib/tax-engine/aggregate-reduction-limits";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const E = 100_000_000;
const IN_KIND = "in_kind_contribution_66_68";
const selfGroup = (y: number) => buildLimitGroups(y).find((g) => g.types.includes("self_farming"))!;
/** 산출세액이 1억 한도를 넘는 자경농지 — 이력이 없으면 감면 1억 */
const farmland = (y: number): TransferTaxInput =>
  baseTransferInput({
    propertyType: "land", isOneHousehold: false, householdHousingCount: 0, transferPrice: 1_500_000_000, acquisitionPrice: 100_000_000,
    acquisitionDate: new Date("1995-01-01"), transferDate: new Date(`${y}-06-01`), residencePeriodMonths: 0,
    reductions: [{ type: "self_farming", farmingYears: 12 }],
  });
type History = { year: number; type: string; amount: number }[];
const single = (y: number, priorReductionUsage: History) => {
  const input = { ...farmland(y), priorReductionUsage } as TransferTaxInput;
  return calculateTransferTax(input, loadFallbackTransferRates(input.transferDate)).reductionAmount;
};
const multi = (y: number, priorReductionUsage: History) => {
  const p = farmland(y);
  return calculateTransferTaxAggregate(
    { taxYear: y, properties: [{ ...p, propertyId: "a", propertyLabel: "a" }], annualBasicDeductionUsed: 0, priorReductionUsage } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(p.transferDate),
  ).reductionAmount;
};

describe("LH-1 §70 1억 + §69의4 5천만 이력 → 당해 자경 감면 5천만 (5년 2억 − 1.5억)", () => {
  const history = (y: number): History => [
    { year: y - 1, type: "farmland_substitute_70", amount: E },
    { year: y - 2, type: "self_cultivated_forest_69_4", amount: E / 2 },
  ];
  it.each([2024, 2025, 2026, 2027, 2028])("%i년 양도 — 단건·다건", (y) => {
    expect(single(y, [])).toBe(E);
    expect(single(y, history(y))).toBe(E / 2);
    expect(multi(y, history(y))).toBe(E / 2);
  });
  it("합산 창 밖(T−5) 이력은 빼지 않는다", () => {
    expect(single(2026, [{ year: 2021, type: "farmland_substitute_70", amount: 2 * E }])).toBe(E);
  });
});

describe("LH-2 현물출자 감면 이력 1.5억 → 당해 자경 감면 5천만", () => {
  it.each([2024, 2026, 2027, 2030])("%i년 양도 — 단건·다건", (y) => {
    const history = [{ year: Math.min(y - 1, 2026), type: IN_KIND, amount: 1.5 * E }];
    expect(single(y, history)).toBe(E / 2);
    expect(multi(y, history)).toBe(E / 2);
  });
  it("§133② 공익수용 한도군(2025년~)에는 섞이지 않는다", () => {
    const r = applyFiveYearLimits(new Map([["public_expropriation", 2 * E]]), [{ year: 2026, type: IN_KIND, amount: 3 * E }], 2027, buildLimitGroups(2027));
    expect(r.fiveYearCappedByType.get("public_expropriation")).toBe(2 * E);
  });
});

describe("LH-3 한도군 구성 — 현물출자는 2027년부터 5년 열거에만 있다", () => {
  it.each([
    [2015, false, false],
    [2016, true, true],
    [2024, true, true],
    [2026, true, true],
    [2027, false, true],
  ])("%i년 — 연 한도 %s · 5년 합산 %s", (y, annual, five) => {
    const g = selfGroup(y);
    expect(g.types.includes(IN_KIND)).toBe(annual);
    expect((g.fiveYearTypes ?? g.types).includes(IN_KIND)).toBe(five);
    for (const t of ["farmland_substitute_70", "self_cultivated_forest_69_4"]) expect(g.types, `${y} ${t}`).toContain(t);
  });
});
