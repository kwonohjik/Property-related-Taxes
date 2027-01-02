/**
 * anchor — 조특법 §133 감면 한도를 쓰는 순서(연간 합산).
 *
 * §133①·② 후단: 감면세액의 합계액은 「자산양도의 순서에 따라 합산한다」. 같은 날 2필지 이상을 양도하면 「당해 거주자가 선택하는 순서에 따라 합산」한다(재산세과-355, 2009.10.1.).
 *  ① 같은 날 — 가산세가 가장 적은 순서(사용자 결정 2027-01-02). 종전: 기본공제를 다 쓴 신고는 입력 순서(최대 24,791,800 차이),
 *     남은 신고는 세율이 높은 건이 한도까지 먼저 썼다.
 *  ② 2024년 이전 양도 — 자경과 수용이 1억을 함께 쓴다. 종전: 감면세액 비율로 나눠 자경을 먼저 팔아도 수용 몫에 농어촌특별세가 붙었다(2,007,168).
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
import { POST } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildMultiItemPayload } from "@/lib/calc/multi-transfer-tax-api";
import { LAND, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";

const FARM = { type: "self_farming", farmingYears: "15", decedentFarmingYears: "0" };
const E77 = (approval: string, over: J = {}) => ({ type: "public_expropriation", expropriationCash: "1200000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: approval, ...over });
const UNFILED = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-08-31", actualPaymentDate: "2026-12-31" };
const UNDER = { ...UNFILED, filingType: "under", originalFiledTax: "0" };
/** 12억 토지 — 취득가액으로 세율을 가른다(2·3억 = 42% · 9억 = 38%) */
const land = (acquisition: string, lot: string, reduction: J | null, over: J = {}): J => ({
  ...mkForm({
    houses: [],
    assets: [LAND({ acquisitionDate: "2008-01-01", fixedAcquisitionPrice: acquisition, actualSalePrice: "1200000000", addressJibun: `서울특별시 강남구 역삼동 ${lot}`, reductions: reduction ? [reduction] : [] })],
    form: { isOneHousehold: false, householdHousingCount: "0" },
  }),
  ...over,
});

type Item = [id: string, form: J];
async function calc(items: Item[], used = 0, taxYear = 2026): Promise<J> {
  const body = { taxYear, annualBasicDeductionUsed: used, properties: items.map(([id, f]) => ({ propertyId: id, propertyLabel: id, ...buildMultiItemPayload(f, false) })) };
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer/multi", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
const penalties = (r: J) => Object.fromEntries((r.properties as J[]).map((p) => [p.propertyId, p.filingDelayedPenaltyTax]));
const USED = 2_500_000;
const at = (f: J, transferDate: string): J => ({ ...f, transferDate });

describe("① 같은 날 — 가산세가 가장 적은 순서로 한도를 쓴다", () => {
  const A42 = land("200000000", "9", FARM), B42 = land("300000000", "10", FARM), C38 = land("900000000", "11", FARM);
  const CASES: [string, J, J, number, number][] = [
    ["42% 무신고 / 42% 정상 · 공제 소진", { ...A42, ...UNFILED }, B42, USED, 515_001_918],
    ["42% 무신고 / 42% 과소신고 · 공제 소진", { ...A42, ...UNFILED }, { ...B42, ...UNDER }, USED, 546_538_247],
    ["38% 무신고 / 42% 정상 · 공제 소진", { ...C38, ...UNFILED }, A42, USED, 270_886_000],
    ["38% 무신고 / 42% 정상 · 공제 남음", { ...C38, ...UNFILED }, A42, 0, 269_731_000],
    ["42% 무신고 / 38% 정상 · 공제 소진", { ...A42, ...UNFILED }, C38, USED, 310_071_918],
  ];
  it.each(CASES)("%s — 입력 순서와 무관", async (_n, a, b, used, total) => {
    const ab = await calc([["A", a], ["B", b]], used), ba = await calc([["B", b], ["A", a]], used);
    expect([ab.totalTax, ba.totalTax]).toEqual([total, total]);
    expect(penalties(ab)).toEqual(penalties(ba));
  });
  it("무신고 건이 한도를 먼저 쓰면 세액이 0이라 가산세도 0이다 — 하루 먼저 판 것과 같다", async () => {
    const same = await calc([["B", A42], ["A", { ...C38, ...UNFILED }]], USED);
    const earlier = await calc([["A", at({ ...C38, ...UNFILED }, "2026-06-09")], ["B", A42]], USED);
    expect(penalties(same)).toEqual({ A: 0, B: 0 });
    expect(same.totalTax).toBe(earlier.totalTax);
  });
  it("날짜가 다르면 §133 후단 그대로 — 먼저 판 정상 신고 건이 한도를 먼저 쓴다", async () => {
    const r = await calc([["A", { ...C38, ...UNFILED }], ["B", at(A42, "2026-06-09")]], USED);
    expect(penalties(r)).toEqual({ A: 13_565_473, B: 0 });
  });
  it("3건(세율·신고 상태가 모두 다름) — 여섯 가지 입력 순서가 모두 같다", async () => {
    const x: Item[] = [["A", { ...A42, ...UNFILED }], ["B", { ...B42, ...UNDER }], ["C", { ...C38, ...UNFILED }]];
    for (const used of [0, USED]) {
      const totals = await Promise.all([[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(async (o) => (await calc(o.map((i) => x[i]), used)).totalTax));
      expect(new Set(totals).size).toBe(1);
    }
  });
  it.each([5, 6])("%i건 — 정상 신고 건이 앞에 있어도 무신고 건이 한도를 먼저 쓴다", async (n) => {
    // 마지막 한 건만 무신고(38%) — 그 건의 감면세액이 한도 안이라 가산세가 0이 된다
    const filed: Item[] = Array.from({ length: n - 1 }, (_, k) => [`F${k}`, land(String(200_000_000 + k * 50_000_000), String(20 + k), FARM)]);
    const r = await calc([...filed, ["U", { ...C38, ...UNFILED }]], USED);
    expect(r.penaltyTax).toBe(0);
  });
  it("1원당 가산세가 큰 건이 먼저가 아닐 수 있다 — 감면 건이 적으면 모든 순서를 견준다", async () => {
    // A는 이미 낸 세액 2천만원을 넘는 부분에만 가산세가 붙어, 한도를 먼저 쓰면 일부가 가산세를 줄이지 못한다(순위만 쓰면 125,935,637)
    const A = { ...land("750000000", "9", FARM), ...UNDER, penaltyReason: "fraudulent", priorPaidTax: "20000000", originalFiledTax: "20000000" };
    const B = { ...land("850000000", "10", FARM), ...UNFILED };
    for (const items of [[["A", A], ["B", B]], [["B", B], ["A", A]]] as Item[][]) {
      const r = await calc(items);
      expect([r.totalTax, penalties(r)]).toEqual([124_224_037, { A: 14_810_496, B: 0 }]);
    }
  });
  it("가산세율이 모두 같은 6건 — 자산별 가산세도 입력 순서와 무관하다", async () => {
    const six: Item[] = Array.from({ length: 6 }, (_, i) => [`P${i}`, { ...land(String(200_000_000 + i * 90_000_000), String(20 + i), FARM), ...UNFILED }]);
    const [ab, ba] = [await calc(six, USED), await calc([...six].reverse(), USED)];
    expect(penalties(ab)).toEqual(penalties(ba));
    expect([ab.totalTax, ba.totalTax]).toEqual([1_690_194_900, 1_690_194_900]);
  });
});

describe("② 2024년 양도 — 자경·수용이 함께 쓰는 1억을 양도 순서로 채운다", () => {
  const F = land("300000000", "9", FARM), E = land("200000000", "10", E77("2023-06-01"));
  const byType = (r: J) => Object.fromEntries((r.reductionBreakdown as J[]).map((b) => [b.type, b.cappedAggregateReduction]));
  const run = (f: string, e: string, order: "FE" | "EF" = "FE") => {
    const items: Item[] = [["F", at(F, f)], ["E", at(E, e)]];
    return calc(order === "FE" ? items : items.reverse(), 0, 2024);
  };
  it("자경을 먼저 팔면 자경이 1억을 다 쓰고 농어촌특별세가 없다", async () => {
    const r = await run("2024-06-09", "2024-06-10");
    expect(byType(r)).toEqual({ self_farming: 100_000_000, public_expropriation: 0 });
    expect([r.determinedTax, r.ruralSurtax]).toEqual([431_435_000, 0]);
  });
  it("수용을 먼저 팔면 수용분을 전부 감면하고 나머지를 자경이 쓴다", async () => {
    const r = await run("2024-06-10", "2024-06-09");
    const raw = (r.reductionBreakdown as J[]).find((b) => b.type === "public_expropriation").rawAggregateReduction;
    expect(raw).toBeLessThan(100_000_000);
    expect(byType(r)).toEqual({ self_farming: 100_000_000 - raw, public_expropriation: raw });
    expect([r.determinedTax, r.ruralSurtax]).toEqual([431_435_000, Math.floor(raw * 0.2)]);
  });
  it("같은 날이면 농어촌특별세가 없는 자경부터 — 입력 순서와 무관", async () => {
    const [fe, ef] = [await run("2024-06-10", "2024-06-10"), await run("2024-06-10", "2024-06-10", "EF")];
    expect([fe.ruralSurtax, ef.ruralSurtax, fe.totalTax]).toEqual([0, 0, ef.totalTax]);
  });
  it("짝 — 2026년 양도는 한도가 따로라 순서가 결과를 바꾸지 않는다", async () => {
    const e = land("200000000", "10", E77("2025-06-01"));
    const [a, b] = [await calc([["F", at(F, "2026-06-09")], ["E", at(e, "2026-06-10")]]), await calc([["F", at(F, "2026-06-10")], ["E", at(e, "2026-06-09")]])];
    expect(byType(a).self_farming).toBe(100_000_000);
    expect(byType(a).public_expropriation).toBe((a.reductionBreakdown as J[]).find((x) => x.type === "public_expropriation").rawAggregateReduction);
    expect(byType(b).self_farming).toBe(100_000_000);
  });
});
