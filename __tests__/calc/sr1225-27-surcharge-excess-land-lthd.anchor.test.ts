/**
 * SR1225-27(Q-13 (a)) — 다주택 중과 주택의 배율 초과 부수토지(비사업용 토지 — §104의3①5호)에는 비사업용 토지 세율(§104①8호)과
 * 장기보유특별공제 표1을 적용한다. 종전에는 L-1(중과 배제)이 공제를 0으로 두고 바로 돌아가 초과분 공제(표1)가 계산되지 않았다.
 * 한 자산 = 두 카드(주택 카드 + 초과 부수토지 카드)로 나눈 값이어야 한다. 정면 해석이 없어 확인 필요 고지를 단다.
 *
 * 시료: 서울 강남 2014-01-04 취득 5억 · 양도 10억 · 정착 100㎡ · 대지 500㎡(수도권 주거 3배 → 초과 200㎡ · 초과분 차익 85,714,286).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HOUSE, mk, issues, run, taxOf, type J } from "./_helpers/sr1225-d3-pipeline";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const FIVE = {
  standardPriceAtAcq: "300000000", standardPricePerSqmAtAcq: "400000", buildingStandardPriceAtAcq: "150000000",
  standardPricePerSqmAtTransfer: "800000", buildingStandardPriceAtTransfer: "400000000", standardPriceAtTransfer: "800000000",
};
const H = (o: J = {}) =>
  HOUSE({
    acquisitionDate: "2014-01-04", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", buildingFootprintArea: "100", appurtenantLandZone: "metropolitan_residential",
    isUrbanArea: true, areaScenario: "same", acquisitionArea: "500", transferArea: "500", surchargeReliefHouse: "no", ...FIVE, ...o,
  });

describe("SR1225-27 중과 주택의 배율 초과분 장기보유특별공제", () => {
  it.each([
    // [양도일, 다른 주택, 종전, 기대(= 두 카드)]
    ["2026-06-10", 1, 244_514_283, 237_519_997],
    ["2026-06-10", 2, 285_692_855, 278_698_569],
    ["2022-03-01", 1, 245_594_283, 240_931_427],
    ["2027-06-10", 1, 244_514_283, 236_937_141],
    ["2026-05-09", 1, 125_060_000, 125_060_000], // 유예 — 종전과 같다
    ["2026-06-10", 0, 15_538_570, 15_538_570], // 비과세 — 종전과 같다
  ] as [string, number, number, number][])("%s 다른 주택 %i채 — 종전 %i → %i", async (td, n, _before, expected) => {
    const f = mk({ assets: [H()], n, td, form: { filedFrom2027: "yes" } });
    expect(issues(f)).toEqual([]);
    const x = await run(f);
    expect(x.status).toBe(200);
    expect(taxOf(x)).toBe(expected);
  }, 30_000);

  it("초과분 표1 공제 20,571,428(12년 24%)을 싣고, 배제 사유(다주택 중과)는 유지하며 «배율 초과분 공제 적용 · 확인 필요»를 알린다", async () => {
    const x = await run(mk({ assets: [H()], n: 1, form: { filedFrom2027: "yes" } }));
    const r = x.r;
    expect(r.splitDetail.nonBusinessLandPart.longTermDeduction).toBe(20_571_428);
    expect(r.splitDetail.nonBusinessLandPart.longTermRate).toBe(0.24);
    expect(r.longTermHoldingDeduction).toBe(20_571_428);
    expect(r.lthdExclusionReason ?? r.longTermHoldingExclusionReason).toBe("multi_house_surcharge");
    expect((r.warnings ?? []).some((w: string) => w.includes("배율 초과 토지분") && w.includes("확인 필요"))).toBe(true);
    const step = (r.steps ?? []).find((s: J) => s.label === "장기보유특별공제");
    expect(step.amount).toBe(20_571_428);
    expect(step.formula).toContain("배율 초과 토지분 85,714,286 × 24% = 20,571,428");
  }, 30_000);

  it("고지의 배제 근거는 산식과 같은 양도일 분기 — 2028.1.1. 이후는 §95④2호 + §95④3호(초과분 공제 배제) · 2027년은 종전 그대로", async () => {
    const notice = async (td: string) => {
      const x = await run(mk({ assets: [H()], n: 1, td, form: { filedFrom2027: "yes" } }));
      const step = (x.r.steps ?? []).find((s: J) => s.label === "장기보유특별공제");
      return { w: (x.r.warnings ?? []).filter((s: string) => s.includes("배율 초과 토지분은 비사업용 토지")), formula: String(step.formula), tax: taxOf(x) };
    };
    const y2028 = await notice("2028-06-10");
    // 주택분 221,131,427 + 초과분 85,714,286 × 24% − 5,760,000 + 85,714,286 × 20%(공제 0) = 31,954,285
    expect(y2028.tax).toBe(253_085_712);
    expect(y2028.formula).toContain("소득세법 §95 ④2호");
    expect(y2028.w).toHaveLength(1);
    expect(y2028.w[0]).toContain("장기거주 소득공제를 적용하지 않았습니다(소득세법 §95 ④2호 — §104⑦ 각 호 자산)");
    expect(y2028.w[0]).toContain("장기보유 소득공제를 적용하지 않았습니다(소득세법 §95 ④3호)");
    expect(y2028.w[0]).toContain("확인 필요");
    expect(y2028.w[0]).not.toContain("§95② 괄호");
    const y2027 = await notice("2027-06-10");
    expect(y2027.w).toHaveLength(1);
    expect(y2027.w[0]).toContain("(소득세법 §95② 괄호 — §104⑦ 각 호 자산)");
    expect(y2027.w[0]).not.toContain("§95 ④3호");
  }, 30_000);
});
