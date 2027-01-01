/**
 * anchor(화면 폼 → ④ → route): SR1225-126 · SR1225-127 — 지금 값을 고정한다(계획서 E §3.4 E2-126a · b · E2-127).
 *
 * SR1225-126: 2026년 양도 소급분(법률 제22151호 부칙 §14②)의 첫날(2026-05-10) · 끝날(2026-12-31)과 하루 밖(2026-05-09 · 2027-01-01).
 *   신고 시기를 묻는지 정하는 `isRetroSurchargeReliefPeriod`의 두 경계를 하루 틀리면 「아니오」가 무시되거나 병기가 사라진다.
 * SR1225-127: 완화로 신고(197,935,000)한 2027년 양도를 완화 아님으로 수정신고 — 당초 지방소득세(19,793,500)를 넣으면 지방 추가분은 7,462,500이다.
 *
 * 손계산(과세표준 497,500,000 · 2023년 이후 누진표): 가산 없음 × 40% − 25,940,000 = 173,060,000 · 20%p 가산 272,560,000 · 완화 5%p 197,935,000.
 * 지방세법 §103의3⑪ · 부칙 §10②로 지방소득세도 완화돼 19,793,500. 합 217,728,500 / 299,816,000.
 * 2026-05-09는 유예 기간이라 장기보유특별공제 24%(보유 12년): 377,500,000 × 40% − 25,940,000 = 125,060,000, 지방 포함 137,566,000.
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

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const A = (td: string, filed: string, over: J = {}, house = "yes") => houseForm("2014-01-01", td, [C()], { filedFrom2027: filed, ...over }, { surchargeReliefHouse: house });
const calc = async (f: J) => {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  return s.r as J;
};

describe("SR1225-126 소급분 경계 — 주택 「예」 × 신고 시기 답", () => {
  it.each(["2026-05-10", "2026-12-31"])("%s — 「예」 217,728,500 · 「아니오」 299,816,000 · 미답 299,816,000(병기 217,728,500)", async (td) => {
    expect(stepIssues(A(td, "yes"))).toEqual([]);
    const yes = await calc(A(td, "yes"));
    expect([yes.determinedTax, yes.localIncomeTax, yes.totalTax, yes.surchargeReliefReference]).toEqual([197_935_000, 19_793_500, 217_728_500, undefined]);
    const no = await calc(A(td, "no"));
    expect([no.determinedTax, no.totalTax, no.surchargeReliefReference]).toEqual([272_560_000, 299_816_000, undefined]);
    const blank = await calc(A(td, ""));
    expect([blank.determinedTax, blank.totalTax]).toEqual([272_560_000, 299_816_000]);
    expect(blank.surchargeReliefReference).toEqual({ determinedTax: 197_935_000, localIncomeTax: 19_793_500, totalTax: 217_728_500 });
  });
  it("하루 밖 — 2026-05-09는 유예라 137,566,000, 2027-01-01은 신고 시기를 묻지 않아 217,728,500. 답과 무관", async () => {
    for (const filed of ["yes", "no", ""]) {
      const before = await calc(A("2026-05-09", filed));
      expect([before.totalTax, before.surchargeReliefReference]).toEqual([137_566_000, undefined]);
      const after = await calc(A("2027-01-01", filed));
      expect([after.determinedTax, after.totalTax, after.surchargeReliefReference]).toEqual([197_935_000, 217_728_500, undefined]);
    }
  });
});

it("SR1225-127 완화로 신고한 197,935,000을 완화 아님으로 수정신고 — 당초 지방 19,793,500을 넣으면 추가 74,625,000 · 추가 지방 7,462,500", async () => {
  const amend = {
    amendmentMode: true, correctionKind: "amend", underReductionMode: "auto_48_2", underReportingReason: "normal", statutoryFilingDeadline: "2028-05-31",
    amendedFilingDate: "2028-07-31", amendedPaymentDate: "2028-07-31", originalDeterminedTax: "197935000", originalLocalDeterminedTax: "19793500",
    applyUnderReportingPenalty: false, applyLatePaymentPenalty: false,
  };
  const f = A("2027-06-01", "", amend, "no");
  expect(stepIssues(f)).toEqual([]);
  const r = await calc(f);
  const d = r.amendmentDetail as J;
  expect([r.determinedTax, d.additionalTax, d.additionalLocalIncomeTax, d.localIncomeTaxNote]).toEqual([272_560_000, 74_625_000, 7_462_500, undefined]);
});
