/**
 * anchor — 같은 날 판 건들의 예정신고 가산세가 입력 순서와 무관하다(재일46014-1685 · 사용자 결정 2027-01-02).
 *
 * 종전: 같은 날이면 1번으로 입력한 건에서 기본공제 250만원을 빼, 토지 A(42%)·B(38%) 무신고의 총세액이 A 먼저 502,268,068 ↔ B 먼저 502,292,860이었다.
 * 지금: 공제로 세액이 가장 많이 줄어드는(세율이 높은) 건에서 뺀다. 폼 → ④ → ⑫⑭ → 예정신고 세액 → 합산 엔진(시드 세율).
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
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { HOUSE, LAND, MIX_BG, mkForm, type J } from "../api/_helpers/sr1225-mixed-forms";
import { APT, redevForm } from "./_helpers/sr1225-redev-route";

const UNFILED = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-08-31", actualPaymentDate: "2026-12-31" };
const unfiled = (f: J): J => ({ ...f, ...UNFILED });
const plain = (a: J, over: J = {}): J => mkForm({ houses: [], assets: [a], form: { isOneHousehold: false, householdHousingCount: "0" }, ...over });
/** 12억 토지 — 취득가액으로 세율을 가른다 */
const land = (acquisition: string, lot: string, over: J = {}) => plain(LAND({ fixedAcquisitionPrice: acquisition, actualSalePrice: "1200000000", addressJibun: `서울특별시 강남구 역삼동 ${lot}` }), over);
const GB = {
  ...makeDefaultAsset(2), addressJibun: "서울특별시 강남구 역삼동 77-7", assetKind: "general_building", acquisitionCause: "purchase", acquisitionDate: "2015-03-01", gbBuildingAcquisitionCause: "purchase",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbZoneType: "general_residential", gbTransferLandPricePerSqm: "2000000", gbTransferBuildingValue: "200000000",
  gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000", actualSalePrice: "1000000000", fixedAcquisitionPrice: "600000000",
};

type Item = [id: string, form: J];
async function calc(items: Item[], used = 0): Promise<J> {
  const body = { taxYear: 2026, annualBasicDeductionUsed: used, properties: items.map(([id, f]) => ({ propertyId: id, propertyLabel: id, ...buildMultiItemPayload(f, false) })) };
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer/multi", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
  );
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}
/** 행 id → 국세 가산세. 묶음 자산은 첫 카드에만 실린다. */
const penalties = (r: J) => Object.fromEntries((r.properties as J[]).map((p) => [p.propertyId, p.filingDelayedPenaltyTax]));

const A = land("200000000", "9"); // 과세표준 7억대 — 42%
const B = land("900000000", "10"); // 2억대 — 38%

describe("같은 날 · 둘 다 무신고", () => {
  it.each([["A 먼저", [["A", unfiled(A)], ["B", unfiled(B)]]], ["B 먼저", [["B", unfiled(B)], ["A", unfiled(A)]]]] as [string, Item[]][])("%s 입력 — 42% 건에서 공제한다", async (_n, items) => {
    const r = await calc(items);
    // A (760,000,000 − 2,500,000) 세액 282,210,000 · B 228,000,000 세액 66,700,000 — 각 20% + 0.022% × 121일
    expect(penalties(r)).toEqual({ A: 56_442_000 + 7_512_430, B: 13_340_000 + 1_775_554 });
    expect(r.totalTax).toBe(502_268_068);
  });

  const PAIRS: [string, J, J][] = [
    ["중과 주택 + 토지", mkForm({ assets: [HOUSE()] }), land("800000000", "9")],
    ["겸용주택 + 일반건물", mkForm(), plain(GB)],
    ["겸용주택(배율 초과 토지) + 일반건물", mkForm({ houses: [] }), plain({ ...GB, gbBuildingFootprintArea: "10", gbLandArea: "400" })],
    ["겸용주택 부담부증여 + 일반건물", mkForm({ assets: [MIX_BG({ bgDoneeSameHousehold: "no" })] }), plain(GB)],
    ["재개발 완공 APT + 토지", redevForm("2026-06-10", APT, 1), land("900000000", "9")],
  ];
  it.each(PAIRS)("%s — 입력 순서를 바꿔도 총세액이 같다", async (_n, a, b) => {
    const ab = await calc([["A", unfiled(a)], ["B", unfiled(b)]]);
    const ba = await calc([["B", unfiled(b)], ["A", unfiled(a)]]);
    expect(ab.penaltyTax).toBeGreaterThan(0);
    expect([ab.totalTax, penalties(ab)]).toEqual([ba.totalTax, penalties(ba)]);
  });

  it("세율이 같은 토지 2건 — 총세액이 같다(공제가 표시되는 행만 입력 순서를 따른다)", async () => {
    const same = unfiled(land("300000000", "10"));
    const [ab, ba] = [await calc([["A", unfiled(A)], ["B", same]]), await calc([["B", same], ["A", unfiled(A)]])];
    expect(ab.totalTax).toBe(ba.totalTax);
  });

  it("3건 — 여섯 가지 입력 순서가 모두 같다", async () => {
    const [a, b, c]: Item[] = [["A", unfiled(A)], ["B", unfiled(B)], ["C", unfiled(land("600000000", "11"))]];
    const totals = await Promise.all([[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]].map(async (x) => (await calc(x)).totalTax));
    expect(new Set(totals).size).toBe(1);
  });
});

describe("경계", () => {
  it("세율이 같고 한 건만 무신고 — 무신고 건에서 공제한다(입력 순서와 무관)", async () => {
    const filed = land("300000000", "10");
    const first = await calc([["A", unfiled(A)], ["B", filed]]);
    const last = await calc([["B", filed], ["A", unfiled(A)]]);
    expect([first.penaltyTax, last.penaltyTax]).toEqual([63_954_430, 63_954_430]);
  });
  const same = land("300000000", "10"); // 과세표준 6억대 — A와 같은 42%
  const penalized = (f: J, over: J): J => ({ ...unfiled(f), ...over });
  const TIES: [string, J, J][] = [
    ["무신고 20% ↔ 과소신고 10%", unfiled(same), penalized(A, { filingType: "under", originalFiledTax: "100000000" })],
    ["부정행위 무신고 40% ↔ 무신고 20%", penalized(same, { penaltyReason: "fraudulent" }), unfiled(A)],
    ["납부지연이 긴 건 ↔ 짧은 건", penalized(same, { actualPaymentDate: "2026-12-31" }), penalized(A, { actualPaymentDate: "2026-09-30" })],
  ];
  it.each(TIES)("세율이 같고 가산세율이 다르다(%s) — 가산세율이 높은 건에서 공제한다", async (_n, high, low) => {
    const first = await calc([["H", high], ["L", low]]);
    const last = await calc([["L", low], ["H", high]]);
    expect([last.totalTax, penalties(last)]).toEqual([first.totalTax, penalties(first)]);
    // 공제를 다 쓴 신고와 비교하면 높은 건의 가산세만 줄어든다
    const none = penalties(await calc([["H", high], ["L", low]], 2_500_000));
    expect(penalties(first).L).toBe(none.L);
    expect(penalties(first).H).toBeLessThan(none.H);
  });
  it("세율이 가산세율보다 먼저다 — 42% 과소신고와 38% 무신고면 42% 건에서 공제한다", async () => {
    const under = penalized(A, { filingType: "under", originalFiledTax: "100000000" });
    const [ab, ba] = [await calc([["A", under], ["B", unfiled(B)]]), await calc([["B", unfiled(B)], ["A", under]])];
    expect(penalties(ab)).toEqual(penalties(ba));
    expect(penalties(ab).B).toBe(15_115_554); // 공제를 받지 않은 값
  });
  it("날짜가 다르면 종전대로 먼저 판 건 — 38%라도 §103② 순서다", async () => {
    const earlier = unfiled(land("900000000", "10", { transferDate: "2026-06-09" }));
    const r = await calc([["A", unfiled(A)], ["B", earlier]]);
    expect(penalties(r)).toEqual({ A: 64_192_381, B: 14_900_265 });
  });
  it("기본공제를 이미 다 썼으면 순서가 결과를 바꾸지 않는다", async () => {
    const ab = await calc([["A", unfiled(A)], ["B", unfiled(B)]], 2_500_000);
    const ba = await calc([["B", unfiled(B)], ["A", unfiled(A)]], 2_500_000);
    expect(penalties(ab)).toEqual(penalties(ba));
    expect(penalties(ab)).toEqual({ A: 64_192_381, B: 15_115_554 });
  });
});
