/**
 * anchor(화면 폼 → ④ → route → 정정 카드): SR1225-59 · SR1225-125 — 당초 신고가 중과 가산율 완화(소득세법 §104⑧ · 부칙 §14②)였을 수 있는 정정에서
 * 당초 지방소득세를 비우면, 지방소득세 정정 금액은 국세 차액의 10%로 본 참고값이고 확정할 수 없다는 표시가 붙는다(계획서 E §3.4 E2-59a~d · E2-125).
 *
 * 지방세법 §103의3⑩에는 완화가 없어 완화로 신고한 당초 지방소득세는 소득세의 10%가 아니다(197,935,000의 10%는 19,793,500, 지방세법 세율로는 27,256,000).
 * 금액은 바꾸지 않는다 — 당초 지방소득세를 넣으면 지금처럼 지방세액끼리 뺀다(SR1225-127 anchor).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { AmendmentResultCard } from "@/components/calc/results/transfer/AmendmentResultCard";
import type { AmendmentDetail } from "@/lib/tax-engine/types/transfer-amendment.types";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { C, houseForm, stepIssues, type J } from "./_helpers/sr1225-e2-forms";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));
vi.mock("@/lib/tax-engine/transfer-amendment-2027", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withWholePeriodAmendmentScope(await orig()));

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BASE = { amendmentMode: true, underReductionMode: "auto_48_2", underReportingReason: "normal", statutoryFilingDeadline: "2028-05-31", amendedFilingDate: "2028-07-31" };
const amend = (original: string, local = "") => ({
  ...BASE, correctionKind: "amend", amendedPaymentDate: "2028-07-31", originalDeterminedTax: original, originalLocalDeterminedTax: local,
  applyUnderReportingPenalty: false, applyLatePaymentPenalty: false,
});
const claim = (original: string, local = "") => ({ ...BASE, correctionKind: "refund_claim", claimReasonType: "ordinary", originalDeterminedTax: original, originalLocalDeterminedTax: local });
const detailOf = async (f: J): Promise<AmendmentDetail> => {
  expect(stepIssues(f)).toEqual([]);
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  return (s.r as J).amendmentDetail;
};
const UNCONFIRMED = "당초 지방소득세를 입력하지 않아 확정할 수 없습니다 — 확인 필요";
/** 정정 카드 본문 — 펼치지 않은 화면에 보이는 글자 */
const cardText = (d: AmendmentDetail) => render(<AmendmentResultCard detail={d} fullTotalTax={0} />).container.textContent ?? "";

describe("SR1225-59 당초 지방소득세를 비운 정정 — 금액은 그대로, 확정할 수 없다는 표시", () => {
  it("E2-59a 완화 197,935,000 → 완화 아님 수정신고: 추가 지방 7,462,500 + 표시 · SR1225-125 카드에 보인다", async () => {
    const d = await detailOf(houseForm("2014-01-01", "2027-06-01", [C()], amend("197935000"), { surchargeReliefHouse: "no" }));
    expect([d.additionalTax, d.additionalLocalIncomeTax]).toEqual([74_625_000, 7_462_500]);
    expect(d.localIncomeTaxNote).toContain(UNCONFIRMED);
    expect(d.steps.find((s) => s.label.includes("지방소득세"))?.formula).toContain("참고값");
    expect(cardText(d)).toContain(UNCONFIRMED);
  });
  it("E2-59b 1주택 비과세 결과로 경정청구(당초 2.5억): 환급 지방 25,000,000 + 표시 · 환급 카드에도 보인다", async () => {
    const d = await detailOf(houseForm("2014-01-01", "2027-06-01", [], claim("250000000")));
    expect([d.amendedDeterminedTax, d.refundTax, d.refundLocalIncomeTax]).toEqual([0, 250_000_000, 25_000_000]);
    expect(d.localIncomeTaxNote).toContain(UNCONFIRMED);
    expect(cardText(d)).toContain(UNCONFIRMED);
  });
  it("E2-59c 경정청구(당초 349,435,000 → 272,560,000): 환급 지방 7,687,500 + 표시", async () => {
    const d = await detailOf(houseForm("2014-01-01", "2027-06-01", [C()], claim("349435000"), { surchargeReliefHouse: "no" }));
    expect([d.refundTax, d.refundLocalIncomeTax]).toEqual([76_875_000, 7_687_500]);
    expect(d.localIncomeTaxNote).toContain(UNCONFIRMED);
  });
  it("E2-59d 짝 — 완화 기간 전(2026-05-09) 양도이거나 당초 지방소득세를 넣으면 표시 없음", async () => {
    const before = await detailOf(houseForm("2014-01-01", "2026-05-09", [C()], amend("100000000")));
    expect(before.localIncomeTaxNote).toBeUndefined();
    expect(cardText(before)).not.toContain(UNCONFIRMED);
    const known = await detailOf(houseForm("2014-01-01", "2027-06-01", [C()], claim("349435000", "34943500"), { surchargeReliefHouse: "no" }));
    expect(known.localIncomeTaxNote).toBeUndefined();
  });
});
