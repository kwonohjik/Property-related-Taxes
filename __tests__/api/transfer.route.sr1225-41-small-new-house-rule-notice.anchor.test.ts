/**
 * anchor — SR1225-41 (결정 Q-21 (다)): 명부 행이 「소득세법 시행령」 §167의3①12호 가·나목으로 주택 수에서 빠지면 계산 결과 고지에
 * 「소득세법 시행규칙」 §82①·② 요건(최초 매매계약 등) 확인 필요 1건. 세액·주택 수는 그대로다(SR1225-104 E12-2 · E12-4 시료).
 * 화면 경로: ⑧ → ④ → POST /api/calc/transfer.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { calcForm, row, runCalc } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const BASE = { transferDate: "2026-09-18", price: "1000000000", asset: { acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000" } };
const NOTICE = /소형 신축 또는 준공 후 미분양으로 주택 수에서 뺀 주택이 있습니다\. 사업주체와 맺은 최초 매매계약인지 등 소득세법 시행규칙 §82①·② 요건을 확인하세요/;
const smallNew = (o: Obj = {}) =>
  row("h1", { acquisitionDate: "2024-06-01", officialPrice: "400000000", acquisitionPrice: "500000000", exclusiveArea: "59", completionDate: "2024-05-01", ...o });
const unsold = () =>
  row("h1", {
    acquisitionDate: "2026-02-27", region: "non_capital", regionCode: "4420010100", officialPrice: "400000000",
    acquisitionPrice: "700000000", exclusiveArea: "84", completionDate: "2025-06-01", isUnsoldNewHouse: true,
  });
const run = (h1: Obj) => runCalc(calcForm({ ...BASE, houses: [h1, row("h2")] }));
const count = (notices: string[]) => notices.filter((n) => NOTICE.test(n)).length;

describe("SR1225-41 가·나목 배제 행 — 결과에 시행규칙 §82 요건 확인 필요", () => {
  it("가목 59㎡ 행이 빠짐 → 2주택 299,816,000 그대로 · 고지 1건", async () => {
    const r = await run(smallNew());
    expect([r.effectiveHouseCount, r.totalTax]).toEqual([2, 299_816_000]);
    expect(count(r.notices)).toBe(1);
  });

  it("나목 7억 미분양 행이 빠짐 → 고지 1건", async () => {
    const r = await run(unsold());
    expect(r.effectiveHouseCount).toBe(2);
    expect(count(r.notices)).toBe(1);
  });

  it("(대조) 60.01㎡ — 산입 · 고지 없음", async () => {
    const r = await run(smallNew({ exclusiveArea: "60.01" }));
    expect(r.effectiveHouseCount).toBe(3);
    expect(count(r.notices)).toBe(0);
  });
});
