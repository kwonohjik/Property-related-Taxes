/**
 * anchor — 연간 합산 건별 상세의 「양도차익」 행은 재개발·재건축도 안분 전 전체 금액이다(일반 고가주택과 같은 규약).
 *
 * 종전: §166 결과의 `transferGain`이 안분 후 과세분이라 15억 1주택 재개발 APT가 「양도차익 200,000,000」으로 나왔다 — 같은 화면 신고서는 1,000,000,000.
 * 세액은 바뀌지 않는다. 폼 → ④ → ⑫⑭ → 합산 엔진(시드 세율) → 아코디언.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax/multi",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { PropertyBreakdownAccordion } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { effectiveGrossGain } from "@/components/calc/results/transfer/exempt-gross-gain";
import { pdfTextsFromView } from "./_helpers/result-pdf-texts";
import { multiGainStep } from "@/components/calc/results/transfer/multi-gain-formula";
import { runMulti } from "./_helpers/single-multi-route-parity";
import { APT, redevForm, simultaneous, type J } from "./_helpers/sr1225-redev-route";

afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});
const DATE = "2026-06-10";
const RIGHT: J = { ...APT, assetKind: "right_to_move_in", redevSubject: "right", redevExemptionEligibleAtApproval: "yes" };

/** 건별 상세 앞쪽 행들의 글자(「장기보유특별공제」 앞까지) */
const show = async (form: J) => {
  const m = await runMulti([form]);
  expect(m.status).toBe(200);
  const breakdown = m.props[0] as J;
  const { container } = render(<PropertyBreakdownAccordion breakdown={breakdown} property={{ propertyId: "p1", form } as never} />);
  return { breakdown, text: container.textContent!.split("장기보유특별공제")[0] };
};

describe("재개발·재건축 고가주택 안분 — 전체 양도차익과 과세대상을 나눠 적는다", () => {
  it.each([
    ["완공 APT 1주택", redevForm(DATE, APT, 0), "1세대1주택 12억 초과 과세대상 양도차익 안분"],
    ["1세대1입주권", redevForm(DATE, RIGHT, 0, { householdHousingCount: "0" }), "1세대1입주권 12억 초과 과세대상 양도차익 안분"],
  ])("%s 15억 — 1,000,000,000 중 200,000,000", async (_n, form, label) => {
    const { breakdown, text } = await show(form);
    expect([effectiveGrossGain(breakdown), breakdown.transferGain]).toEqual([1_000_000_000, 200_000_000]);
    expect(text).toMatch(/양도차익인가 전 · 인가 후 · 청산금 분 합산[^₩]*1,000,000,000/);
    expect(multiGainStep(breakdown.steps)?.label).toContain("인가전 분"); // 근거 조문은 안분 단계가 아니라 차익 단계에서 온다
    expect(text).toMatch(new RegExp(`${label}.*비과세분 800,000,000.*200,000,000`));
  });
  it("일반 주택 15억 — 종전대로 전체와 과세분", async () => {
    const { text } = await show(redevForm(DATE, { acquisitionDate: "2005-03-01" }, 0));
    expect(text).toMatch(/1,100,000,000.*과세 양도차익 \(12억 초과분\).*220,000,000/);
  });
  it("안분이 없는 재개발 2주택 — 과세대상 행을 따로 그리지 않는다", async () => {
    const { breakdown, text } = await show(redevForm(DATE, APT, 1));
    expect(effectiveGrossGain(breakdown)).toBe(breakdown.transferGain);
    expect(text).toContain("1,000,000,000");
    expect(text).not.toContain("과세대상 양도차익");
  });
  it("청산금 수령 동시신고 1주택 — 전체 = 신고서 전체, 과세분은 자기 금액", async () => {
    const { breakdown, text } = await show(redevForm(DATE, { ...APT, ...simultaneous("2020-09-01"), redevExemptionEligibleAtApproval: "yes" }, 0));
    const gross = effectiveGrossGain(breakdown);
    expect(gross).toBeGreaterThan(breakdown.transferGain);
    expect(text).toContain(gross.toLocaleString("ko-KR"));
    expect(text).toContain(breakdown.transferGain.toLocaleString("ko-KR"));
    expect(text).toContain("과세대상 양도차익");
  });
});

describe("「선택 항목 PDF」 — 합산 표와 자산별 표", () => {
  it("재개발 15억 1주택 — 전체 1,000,000,000 · 과세대상 200,000,000", async () => {
    const form = redevForm(DATE, APT, 0);
    const result = ((await runMulti([form])).json as J).data;
    render(<MultiTransferTaxResultView result={result} properties={[{ propertyId: "p1", propertyLabel: "p1", form, completionPercent: 100 }] as never} taxYear={2026} />);
    const texts = pdfTextsFromView(downloadMock);
    const after = (label: string) => texts.flatMap((t, i) => (t === label ? [texts.slice(i + 1, i + 3).join("")] : []));
    expect([after("총 양도차익"), after("비과세 양도차익"), after("전체 양도차익")].map((v) => v.length)).toEqual([1, 1, 1]);
    expect(after("총 양도차익")[0]).toContain("1,000,000,000");
    expect(after("비과세 양도차익")[0]).toContain("- 800,000,000");
    expect(after("전체 양도차익")[0]).toContain("1,000,000,000");
    expect(after("과세대상 양도차익")).toHaveLength(2);
    for (const v of after("과세대상 양도차익")) expect(v).toContain("200,000,000");
  }, 60_000);
});
