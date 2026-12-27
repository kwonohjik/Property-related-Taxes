/**
 * anchor: SR1225-123 — 2026년 소급분 완화 고지 두 개(적용 · 미확인)의 근거에 법률 제22151호 부칙 §14②를 함께 적는다(계획서 E §3.4 E2-123).
 * 2027.1.1. 이후 양도분은 §104⑧만이다. 판정 메뉴 설명문 결론은 부칙을 `basis`(조문 팝업)가 아니라 `sources`(일반 텍스트)에 싣는다 — PB-5.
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
import { C, houseForm, stepIssues, type J } from "./_helpers/sr1225-e2-forms";
import { buildSurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { buildSurchargeRateFacts } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const RETRO = "소득세법 §104 ⑧ · 소득세법 법률 제22151호 부칙 제14조 ②";
const basisOf = async (td: string, house: string, filed?: string) => {
  const f = houseForm("2014-01-01", td, [C()], filed ? { filedFrom2027: filed } : {}, { surchargeReliefHouse: house });
  expect(stepIssues(f)).toEqual([]);
  const s = await runSingle(f);
  expect(s.status).toBe(200);
  return ((s.r as J).lawChangeNotices ?? []).filter((n: J) => n.id.startsWith("surcharge_relief")).map((n: J) => [n.id, n.legalBasis]);
};

describe("SR1225-123 소급분 완화 고지의 근거", () => {
  it("E2-123 2026-11-30 예 · 예 / 미답 — §104⑧ · 부칙 제14조② · 2027-06-01은 §104⑧만", async () => {
    expect(await basisOf("2026-11-30", "yes", "yes")).toEqual([["surcharge_relief_applied", RETRO]]);
    expect(await basisOf("2026-11-30", "")).toEqual([["surcharge_relief", RETRO]]);
    expect(await basisOf("2027-06-01", "yes")).toEqual([["surcharge_relief_applied", "소득세법 §104 ⑧"]]);
    expect(await basisOf("2027-06-01", "")).toEqual([["surcharge_relief", "소득세법 §104 ⑧"]]);
  });

  it("판정 메뉴 결론 — 소급분은 부칙을 sources에, basis는 §104⑧ 그대로", () => {
    const narrate = (td: string) => {
      const house = (id: string) => ({ id, acquisitionDate: new Date("2014-01-01"), officialPrice: 500_000_000, region: "capital", regionCode: "1168010100", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false });
      const i = baseTransferInput({
        transferDate: new Date(td), acquisitionDate: new Date("2014-01-01"), isOneHousehold: true, isRegulatedArea: true, householdHousingCount: 2, residencePeriodMonths: 0,
        houses: [house("selling"), house("h2")] as TransferTaxInput["houses"], sellingHouseId: "selling", surchargeReliefHouse: "yes", filedFrom2027: "yes",
      } as Partial<TransferTaxInput>);
      const rates = parseRatesFromMap(loadFallbackTransferRates(i.transferDate));
      const hce = resolveHceGeneralHouseAcquisitionDate(i);
      const headline = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, hce)!;
      const rateFacts = buildSurchargeRateFacts(i, { isRateSurchargeApplied: true, reliefHouse: "yes" }, false);
      const n = buildSurchargeNarrative(i, rates, headline, hce, { rateFacts, surchargeExclusionByReduction: { excluded: false } as never })!;
      const c = n.steps.find((s) => s.id === "conclusion")!;
      return { basis: c.basis, sources: c.sources };
    };
    const retro = narrate("2026-11-30");
    expect(retro.basis).toContain("소득세법 §104 ⑧");
    expect(retro.sources).toEqual(["소득세법 법률 제22151호 부칙 제14조 ②"]);
    expect(narrate("2027-06-01").sources).toEqual([]);
  });
});
