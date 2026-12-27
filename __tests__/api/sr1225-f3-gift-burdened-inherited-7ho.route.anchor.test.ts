/**
 * SR1225-88 — 증여세 마법사(목록 입력 칸 없음)에서 증여하는 주택을 상속받은 날부터 5년이 지나지 않았으면 명부 없는 중과 고지에
 * 7호(영 §167의3①7호 — 2주택은 §167의10①2호 준용 · 권리 세대는 §167의11①2호 · §167의4③2호)를 짚는 문장을 더한다. 세액은 그대로.
 *
 * 수정 전 관측(route 경유 · 시드 세율, 증여 2026-07-01 · 9억 · 채무 4억): 상속 2023-01-01 · 2주택 → 157,626,667(총 173,389,333), 7호 문장 없음.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { gift } from "./_gift-burdened-pr7-harness";

const PNU = "1168010600100120034";
const OPTS = { pnu: PNU, standardPrice: 900_000_000, debt: 400_000_000 };
const BASE = { acquisitionDate: new Date("2005-01-01"), standardPriceAtAcquisition: 200_000_000, isRegulatedArea: undefined };
const INH = (d: string) => ({ acquisitionDate: new Date(d), acquisitionCause: "inheritance" as const, decedentAcquisitionDate: "2000-01-01" });
const SEVEN = "증여하는 주택은 상속받은 날부터 5년이 지나지 않았습니다";
const ws = (r: Record<string, unknown>) => (r.warnings as string[] | undefined) ?? [];

describe("SR1225-88 증여세 마법사 — 상속 5년 이내 주택에 7호를 짚는다", () => {
  it("F3-88: 상속 2023-01-01 · 2주택 — 세액은 그대로, 7호(2주택은 §167의10①2호 준용) 문장이 붙는다", async () => {
    const r = await gift("2026-07-01", { ...BASE, householdHousingCount: 2, ...INH("2023-01-01") }, OPTS);
    expect(r.calculatedTax).toBe(157_626_667);
    expect(r.totalTax).toBe(173_389_333);
    const notice = ws(r).find((w) => w.includes(SEVEN));
    expect(notice).toContain("상속받은 주택(소득세법 시행령 §167의3①7호 · 소득세법 시행령 §167의10①2호)이면 중과 대상이 아닙니다");
    expect(notice).toContain("양도소득세 계산기(부담부증여)에서 확인하세요");
  });

  it("F3-88 세대 구성: 3주택은 7호 그대로, 주택 1 + 권리 1은 §167의11①2호", async () => {
    const three = await gift("2026-07-01", { ...BASE, householdHousingCount: 3, ...INH("2023-01-01") }, OPTS);
    expect(ws(three).find((w) => w.includes(SEVEN))).toContain("상속받은 주택(소득세법 시행령 §167의3①7호)이면");
    const withRight = await gift("2026-07-01", { ...BASE, householdHousingCount: 1, householdRightCount: 1, ...INH("2023-01-01") }, OPTS);
    expect(ws(withRight).find((w) => w.includes(SEVEN))).toContain("§167의3①7호 · 소득세법 시행령 §167의11①2호");
  });

  it("F3-88 대조: 상속 5년 경과(2021-06-30) · 매매 취득에는 없다", async () => {
    const old = await gift("2026-07-01", { ...BASE, householdHousingCount: 2, ...INH("2021-06-30") }, OPTS);
    expect(old.surchargeRate).toBe(0.2);
    expect(ws(old).some((w) => w.includes(SEVEN))).toBe(false);
    const sale = await gift("2026-07-01", { ...BASE, householdHousingCount: 2 }, OPTS);
    expect(ws(sale).some((w) => w.includes(SEVEN))).toBe(false);
  });
});
