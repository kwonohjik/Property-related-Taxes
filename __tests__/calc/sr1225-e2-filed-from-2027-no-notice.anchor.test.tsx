/**
 * anchor: SR1225-120 — 2026년 소급분 신고 시기를 「아니오」로 답했는데 신고일이 2027.1.1. 이후이고 기한 안이면 결과에 확인 필요를 알린다
 * (사용자 결정 Q-47 — 결과에 고지만 · 계획서 E §3.4 E2-120 · 00-main §3.4 ⑤ 카드만 세대 시료).
 *
 * 법률 제22151호 부칙 §14② — 2026.5.10.~12.31. 양도분은 2027.1.1. 이후 예정신고 · 확정신고하면 완화 가산율을 적용한다.
 * 세액은 답을 따르므로 그대로다(2주택 · 20%p: 272,560,000 + 지방 27,256,000 = 299,816,000).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { runSingle } from "./_helpers/single-multi-route-parity";
import { C, houseForm, stepIssues, type J } from "./_helpers/sr1225-e2-forms";
import { card, mkForm } from "../api/_helpers/sr1225-card-only-forms";
import { filedFrom2027NoAnswerNotice } from "@/lib/calc/surcharge-relief-scope";
import { FiledFrom2027AnswerLine } from "@/components/calc/results/transfer/FiledFrom2027AnswerLine";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TEXT = (d: string) =>
  `신고 시기를 「아니오」로 답했는데 신고일(${d})은 2027.1.1. 이후이고 신고 기한 안입니다. 2027.1.1. 이후 예정신고 또는 확정신고를 하는 것이면 「예」로 답해야 합니다 — 확인 필요.`;
const A = (filingDate: string, over: J = {}, house = "yes") => houseForm("2014-01-01", "2026-11-30", [C()], { filedFrom2027: "no", filingDate, ...over }, { surchargeReliefHouse: house });

describe("SR1225-120 신고 시기 「아니오」 × 2027년 기한 안 신고일 — 확인 필요 고지", () => {
  it("E2-120 신고일 빈칸 / 2026-12-31 / 2027-01-15 / 2027-05-20 — 세액 299,816,000 그대로, 뒤 둘만 고지", async () => {
    const got: [string, number, string | undefined][] = [];
    for (const d of ["", "2026-12-31", "2027-01-15", "2027-05-20"]) {
      const f = A(d);
      expect(stepIssues(f)).toEqual([]);
      const s = await runSingle(f);
      expect(s.status).toBe(200);
      got.push([d, (s.r as J).totalTax, filedFrom2027NoAnswerNotice(f)]);
    }
    expect(got).toEqual([
      ["", 299_816_000, undefined],
      ["2026-12-31", 299_816_000, undefined],
      ["2027-01-15", 299_816_000, TEXT("2027-01-15")],
      ["2027-05-20", 299_816_000, TEXT("2027-05-20")],
    ]);
  });

  it("짝: 기한후(2027-03-02) · 「예」 · 수정신고 · 주택 답이 모두 「아니오」 — 고지 없음", () => {
    expect(filedFrom2027NoAnswerNotice(A("2027-03-02"))).toBeUndefined();
    expect(filedFrom2027NoAnswerNotice(A("2027-05-20", { filedFrom2027: "yes" }))).toBeUndefined();
    expect(filedFrom2027NoAnswerNotice(A("2027-05-20", { amendmentMode: true }))).toBeUndefined();
    expect(filedFrom2027NoAnswerNotice(A("2027-05-20", {}, "no"))).toBeUndefined();
  });

  it("⑤ 명부 없이 §155⑳ 카드만 적은 세대(카드 1호 = 2주택)도 같은 조건에서 고지한다", () => {
    const f = mkForm({ transferDate: "2026-11-30", asset: { surchargeReliefHouse: "yes", ...card(1) }, form: { filedFrom2027: "no", filingDate: "2027-05-20" } });
    expect(filedFrom2027NoAnswerNotice(f)).toBe(TEXT("2027-05-20"));
    const none = mkForm({ transferDate: "2026-11-30", asset: { surchargeReliefHouse: "yes" }, form: { filedFrom2027: "no", filingDate: "2027-05-20" } });
    expect(filedFrom2027NoAnswerNotice(none)).toBeUndefined();
  });

  it("결과 한 줄이 그 문구를 그리고, 네 결과 화면이 조정대상지역 확인 줄 옆에 둔다", () => {
    render(<FiledFrom2027AnswerLine form={A("2027-05-20")} label="자산1" />);
    expect(screen.getByTestId("filed-from-2027-answer-line").textContent).toContain(TEXT("2027-05-20"));
    cleanup();
    // 고지 없음 — 「예」. 2026-11-30 「아니오」는 지방소득세 예정신고기한이 2027년이라 A-6 안내가 뜬다(local-filed-from-2027-a6-notice)
    const { container } = render(<FiledFrom2027AnswerLine form={A("", { filedFrom2027: "yes" })} />);
    expect(container.innerHTML).toBe("");
    for (const p of [
      "components/calc/results/TransferTaxResultView.tsx",
      "components/calc/results/MultiTransferTaxResultView.tsx",
      "components/calc/results/BundledAllocationCard.tsx",
      "components/calc/results/mixed-use/MixedUseResultCard.tsx",
    ]) {
      expect([p, readFileSync(p, "utf8").includes("<FiledFrom2027AnswerLine")]).toEqual([p, true]);
    }
  });
});
