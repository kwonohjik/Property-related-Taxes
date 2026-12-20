/** 비용 줄 — 구독 CLI로 분석하면 「API 요금 없음」 + 정가 환산, API면 종전 문구 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { UnlistedPdfUsageLine } from "@/components/calc/tools/unlisted-pdf/UnlistedPdfProgressStep";

afterEach(cleanup);
const base = { calls: 11, input: 1, cacheRead: 0, cacheWrite: 0, output: 1, costUsd: 0.6543, costPartial: false };

describe("UL — 비용 줄", () => {
  it("UL-1 API → 「이번 분석 비용 약 $0.654 (정가 기준 추정 · 호출 11회 합산)」", () => {
    render(<UnlistedPdfUsageLine usage={base} />);
    const p = screen.getByTestId("unlisted-pdf-usage");
    expect(p.getAttribute("data-billing")).toBe("api");
    expect(p.textContent).toBe("이번 분석 비용 약 $0.654 (정가 기준 추정 · 호출 11회 합산)");
  });
  it("UL-2 구독 → API 요금 없음 · 금액은 「API로 썼다면」 환산 · 「이번 분석 비용」 문구 없음", () => {
    render(<UnlistedPdfUsageLine usage={{ ...base, subscription: true }} />);
    const p = screen.getByTestId("unlisted-pdf-usage");
    expect(p.getAttribute("data-billing")).toBe("subscription");
    expect(p.textContent).toBe("Claude 구독으로 분석 — API 요금 없음(구독 사용 한도에서 차감) · API로 썼다면 약 $0.654 (정가 환산 추정 · 호출 11회 합산)");
    expect(p.textContent).not.toContain("이번 분석 비용");
  });
  it("UL-3 단가표 밖 모델 → 「(일부 호출 제외)」 두 문구 모두", () => {
    render(<UnlistedPdfUsageLine usage={{ ...base, costPartial: true, subscription: true }} />);
    expect(screen.getByTestId("unlisted-pdf-usage").textContent).toContain("API로 썼다면 약 (일부 호출 제외) $0.654");
  });
});
