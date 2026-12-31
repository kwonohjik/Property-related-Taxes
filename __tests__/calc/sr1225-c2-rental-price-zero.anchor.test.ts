/**
 * 묶음 C2 — 장기임대주택(영 §167의3①2호) 유형별 공시가격 「0」 anchor(⑧ → ④ → ⑫ → route).
 *
 * SR1225-66 공시가격 「0」은 빈 값과 같다 — ⑧은 칸이 비었는지만 보고 ⑫는 값이 있는지만 봐서, 엔진이 0원을 한도 안으로 읽어 배제했다
 *   (고치기 전 관측: 마목 · 나목 「0」 모두 ⑧ 0건 · 200 · 결정세액 286,410,000 = 배제). 부득이 사유 칸과 같은 술어(`acquisitionOfficialPriceMissing`)로 막는다.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { TD, form, g2, own, rental, run, type J } from "./_helpers/sr1225-c1-rental-forms";

const fieldKeys = (o: { error?: J }) => Object.keys(o.error?.fieldErrors ?? {});

describe("SR1225-66 공시가격 「0」", () => {
  it("C2-66a 마목 임대개시 당시 0원 → ⑧ 1건 · 400", async () => {
    const o = await run(form(TD, [rental("h1", "E", "2018-01-01", { rentalStartOfficialPrice: "0" })]));
    expect(o.issues.map((i: J) => i.message)).toEqual(["보유 주택 1: 임대개시 당시 공시가격을 입력하세요."]);
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual(["houses.1.rentalStartOfficialPrice"]);
  });
  it("C2-66b 나목 취득 당시 0원 → ⑧ 1건 · 400", async () => {
    const o = await run(form(TD, [rental("h1", "B", "2003-01-01", { acquisitionOfficialPrice: "0", isNationalSizeHousing: true, hasMinimum2Units: true })]));
    expect(o.issues.map((i: J) => i.message)).toEqual(["보유 주택 1: 취득 당시 공시가격을 입력하세요."]);
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual(["houses.1.acquisitionOfficialPrice"]);
  });
  const SA: J = { rentalCancellationDate: "2026-06-01", hasHalfDutyPeriodMet: true, terminatedRegistrationType: "short_term" };
  it.each([
    ["가", { rentalStartOfficialPrice: "0" }, /말소 전에 해당하던 목의 임대개시 당시 공시가격/, "rentalStartOfficialPrice"],
    ["라", { acquisitionOfficialPrice: "0", rentalLandArea: "100", rentalTotalFloorArea: "80", firstSaleContractDate: "2009-01-10" }, /말소 전에 해당하던 라목의 취득 당시 공시가격/, "acquisitionOfficialPrice"],
  ])("C2-66c 사목 · 말소 전 목 %s의 0원 → ⑧ 1건 · 400", async (base, over, msg, key) => {
    const o = await run(form(TD, [rental("h1", "G", "2016-06-01", { ...SA, ...over, saMokBaseArticle: base })]));
    expect(o.issues).toHaveLength(1);
    expect(o.issues[0].message).toMatch(msg);
    expect(o.status).toBe(400);
    expect(fieldKeys(o)).toEqual([`houses.1.${key}`]);
  });
  it("C2-66 짝: 양도 주택 마목 임대개시 당시 0원 → ⑧ 1건 · 400", async () => {
    const o = await run(form(TD, g2(), own({ ...rental("x", "E", "2018-01-01"), rentalStartOfficialPrice: "0" })));
    expect(o.issues.map((i: J) => i.message)).toEqual(["양도 주택 장기임대: 임대개시 당시 공시가격을 입력하세요."]);
    expect(o.status).toBe(400);
  });
});
