/**
 * anchor: SR1225-122 — 2026년 소급분(법률 제22151호 부칙 §14②) × 완화 「예」 × 보유 2년 미만: 계산은 두고(단기세율 60%가 이김 — 298,500,000)
 * 근거를 「소득세법 §104①2호 · 3호」로 적고 「부칙 제14조②에는 단기세율과 비교하는 규정이 없어 확인이 필요」를 더한다(사용자 결정 Q-48 · 계획서 E §3.4 E2-122).
 * 2027.1.1. 이후 양도분은 §104⑨가 비교를 두므로 그대로다. 판정 메뉴의 단기 줄도 같은 근거를 쓴다.
 *
 * 손계산: 과세표준 497,500,000(보유 1년 6개월 · 장기보유특별공제 없음) × 60% = 298,500,000 · 완화 10%p만이면 497,500,000 × 50% − 25,940,000 = 222,810,000.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { C, D, houseForm, stepIssues, type J } from "./_helpers/sr1225-e2-forms";
import { buildSurchargeRateFacts, shortTermRateNote } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const SHORT = "보유기간 2년 미만 단기세율(소득세법 §104 ①2호 · 소득세법 §104 ①3호)로 계산한 세액이 더 커서 단기세율을 적용했습니다.";
const UNSETTLED = "부칙 제14조②에는 단기세율과 비교하는 규정이 없어 확인이 필요합니다.";
const relief = async (td: string, filed?: string) => {
  const f = houseForm("2025-05-30", td, [C(), D()], filed ? { filedFrom2027: filed } : {}, { surchargeReliefHouse: "yes" });
  expect(stepIssues(f)).toEqual([]);
  const s = await runSingle(f);
  expect(s.status).toBe(200);
  const r = s.r as J;
  return { calc: r.calculatedTax, text: (r.lawChangeNotices ?? []).find((n: J) => n.id === "surcharge_relief_applied")?.text as string };
};

describe("SR1225-122 소급분 단기세율 비교의 근거와 확인 필요", () => {
  it("E2-122 2026-11-30 · 3주택 · 예 · 예 — 산출 298,500,000 그대로 + §104①2호 · 3호 근거와 확인 필요", async () => {
    const r = await relief("2026-11-30", "yes");
    expect(r.calc).toBe(298_500_000);
    expect(r.text).toContain(SHORT);
    expect(r.text).toContain(UNSETTLED);
  });

  it("짝: 2027-06-01 양도(§104⑨가 비교를 둔다) — 단기세율 문장은 있고 부칙 확인 필요는 없다", async () => {
    const r = await relief("2027-04-30");
    expect(r.text).toContain("단기세율을 적용했습니다.");
    expect(r.text).not.toContain(UNSETTLED);
  });

  it("판정 메뉴 단기 줄 — 소급분 완화 「예」는 §104①2호를 인용하고 확인 필요, 완화 「모름」은 §104 ⑦ 후단 그대로", () => {
    const input = baseTransferInput({ acquisitionDate: new Date("2025-05-30"), transferDate: new Date("2026-11-30") });
    const yes = shortTermRateNote(buildSurchargeRateFacts(input, { isRateSurchargeApplied: true, reliefHouse: "yes" }, false));
    expect(yes).toContain("소득세법 §104 ①2호 세율로 계산한 세액과 비교해 큰 세액을 산출세액으로 합니다");
    expect(yes).toContain(UNSETTLED);
    expect(yes).not.toContain("⑦ 후단");
    const unknown = shortTermRateNote(buildSurchargeRateFacts(input, { isRateSurchargeApplied: true, reliefHouse: "unknown" }, false));
    expect(unknown).toContain("소득세법 §104 ⑦ 후단에 따라");
    expect(unknown).not.toContain(UNSETTLED);
  });
});
