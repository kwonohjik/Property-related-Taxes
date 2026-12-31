/**
 * SR1225-40 · SR1225-97 — 직접 해석이 없는 두 갈래에 확인 필요 고지를 단다. 세액은 그대로다(사용자 결정 Q-20 (가) · Q-43 (가)).
 *
 * - SR-40: 주택 1 + 조합원입주권·분양권만 있는 합 3 이상 세대 — 「소득세법 시행령」 §167의4③4호(「제1호 및 제2호에 해당하는 주택을 제외하고
 *   1개의 주택만 소유하고 있는 경우 해당 주택」)에 해당할 수 있으나 직접 해석이 없어 중과로 계산한다.
 * - SR-97: 10호(「1개의 주택만 소유」)가 섰는데 §167의3①12호로 주택 수에서 뺀 주택이 따로 있다.
 *
 * 시료: 강남 주택(2015-01-01 취득 · 6억 → 12억) · 2026-09-18 양도. 금액은 지방소득세를 포함한 총액이다.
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
import { GUMI, calcErrors, mkCalc, reasonTypes, right, row, runCalc, type A2Args } from "./_helpers/sr1225-a2-forms";

const T = { td: "2026-09-18", price: "1200000000", asset: { acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "600000000" } };
const local = row("L", { region: "non_capital", regionCode: GUMI, officialPrice: "200000000" });
const day = row("D", { isDayCareCenter: true, dayCareOperationYears: "7", dayCareInUse: true });
const mort = row("M", { isMortgageExecution: true, acquisitionDate: "2025-06-01" });
const newH = row("N", { acquisitionDate: "2024-08-01", completionDate: "2024-06-20", exclusiveArea: "55", acquisitionPrice: "500000000", isApartment: false });
const R2 = [right("a"), right("b")];

const SR40 = /양도 주택 말고 주택 수에 넣은 다른 주택이 없고 조합원입주권·분양권만 (\d)개입니다\. 소득세법 시행령 §167의4③4호에 해당할 수 있으나 직접 해석이 없어 중과로 계산했습니다 — 확인이 필요합니다\./;
const SR97 = /소득세법 시행령 §167의3①12호에 해당해 주택 수에 넣지 않은 주택 (\d)채가 따로 있습니다\. 이때도 「1개의 주택만 소유」\((소득세법 시행령 §167의(?:10|3)①10호)\)로 보는지 직접 해석이 없습니다 — 확인이 필요합니다\./;

async function calc(o: A2Args) {
  const f = mkCalc({ ...T, ...o });
  expect(calcErrors(f)).toEqual([]);
  const c = await runCalc(f);
  expect(c.status).toBe(200);
  const hit = (re: RegExp) => c.warnings.filter((w) => re.test(w)).map((w) => w.match(re)!.slice(1).join(" · "));
  return { total: c.totalTax, n: c.detail.effectiveHouseCount, type: c.result.surchargeType, reasons: reasonTypes(c.detail), sr40: hit(SR40), sr97: hit(SR97) };
}

describe("SR1225-40 권리만 남은 합 3 이상 세대 — §167의4③4호 확인 필요 (세액 그대로)", () => {
  it("R4-1 주택 1 + 권리 2 → 433,686,000 · 고지 1건", async () => {
    expect(await calc({ rights: R2 })).toMatchObject({ total: 433_686_000, n: 3, type: "multi_house_3plus", sr40: ["2"], sr97: [] });
  });
  it("R4-2 여기에 지방 저가주택 1(주택 수에서 빠짐) → 433,686,000 · 고지 1건", async () => {
    expect(await calc({ houses: [local], rights: R2 })).toMatchObject({ total: 433_686_000, n: 3, type: "multi_house_3plus", sr40: ["2"] });
  });
  it("R4-3 여기에 가목 신축 1(12호 — 주택 수에서 빠짐) → 433,686,000 · 고지 1건", async () => {
    expect(await calc({ houses: [newH], rights: R2 })).toMatchObject({ total: 433_686_000, n: 3, type: "multi_house_3plus", sr40: ["2"] });
  });
  it("R4-4 일반주택 1 + 권리 1(산입한 다른 주택이 있다) → 433,686,000 · 고지 없음", async () => {
    expect(await calc({ houses: [row("G")], rights: [right("a")] })).toMatchObject({ total: 433_686_000, n: 3, type: "multi_house_3plus", sr40: [] });
  });
  it("R4-5 주택 1 + 권리 1(합 2) → 367,961,000 · 고지 없음", async () => {
    expect(await calc({ rights: [right("a")] })).toMatchObject({ total: 367_961_000, n: 2, type: "multi_house_2", sr40: [] });
  });
  it("R4-6 주택 1 + 권리 2 + 어린이집 주택 1 → 10호 배제(176,286,000) · 고지 없음", async () => {
    expect(await calc({ houses: [day], rights: R2 })).toMatchObject({ total: 176_286_000, n: 4, reasons: ["only_one_remaining"], sr40: [], sr97: [] });
  });
});

describe("SR1225-97 10호 + 12호로 뺀 주택 — 확인 필요 (세액 그대로)", () => {
  it("T12-1 가목 신축 + 어린이집 → 2주택 10호(176,286,000) · 고지 1건", async () => {
    expect(await calc({ houses: [newH, day] })).toMatchObject({
      total: 176_286_000, n: 2, reasons: ["only_general_two_house"], sr97: ["1 · 소득세법 시행령 §167의10①10호"], sr40: [],
    });
  });
  it("T12-2 가목 신축 + 어린이집 + 저당권 → 3주택 10호(176,286,000) · 고지 1건", async () => {
    expect(await calc({ houses: [newH, day, mort] })).toMatchObject({
      total: 176_286_000, n: 3, reasons: ["only_one_remaining"], sr97: ["1 · 소득세법 시행령 §167의3①10호"],
    });
  });
  it("T12-3 어린이집만 → 2주택 10호(176,286,000) · 고지 없음", async () => {
    expect(await calc({ houses: [day] })).toMatchObject({ total: 176_286_000, n: 2, reasons: ["only_general_two_house"], sr97: [] });
  });
  it("대조 — 가목 신축 + 일반주택(10호가 서지 않음) → 2주택 중과 · 고지 없음", async () => {
    expect(await calc({ houses: [newH, row("G")] })).toMatchObject({ total: 367_961_000, type: "multi_house_2", sr97: [] });
  });
});
