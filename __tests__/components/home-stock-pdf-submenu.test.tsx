/**
 * 홈 「주식 평가」 하위 메뉴 — PDF로 비상장주식 자동 입력(개발 서버 전용 게이트와 같다) · `?pdf=1`이면 추가 창을 연 채로 시작.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/components/admin/LegalVerifyPanel", () => ({ LegalVerifyPanel: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/use-auto-save-calculation")>()),
  useAutoSaveCalculation: () => ({ savedId: null }),
}));
const gate = vi.fn(() => false);
vi.mock("@/lib/unlisted-stock-ai/access-guard", async (orig) => ({
  ...(await orig<typeof import("@/lib/unlisted-stock-ai/access-guard")>()),
  isUnlistedStockAiEnabled: () => gate(),
}));

import HomePage from "@/app/page";
import StockValuationPage from "@/app/tools/stock-valuation/page";

afterEach(() => {
  cleanup();
  gate.mockReset();
});

describe("HM — 홈 하위 메뉴", () => {
  it("게이트가 닫히면(배포) 하위 링크가 없고 주식 평가 카드는 종전 그대로", () => {
    gate.mockReturnValue(false);
    render(<HomePage />);
    expect(screen.queryByTestId("home-stock-pdf-import")).toBeNull();
    expect(screen.getByRole("link", { name: /주식 평가/ }).getAttribute("href")).toBe("/tools/stock-valuation?new=1");
  });
  it("게이트가 열리면 주식 평가 카드 안에 하위 링크 → ?new=1&pdf=1", () => {
    gate.mockReturnValue(true);
    render(<HomePage />);
    const sub = screen.getByTestId("home-stock-pdf-import");
    expect(sub.getAttribute("href")).toBe("/tools/stock-valuation?new=1&pdf=1");
    expect(screen.getByTestId("home-stock-valuation-card").contains(sub)).toBe(true);
  });
  it("도구 페이지 ?pdf=1 → 추가 창이 열린 채로 · 게이트가 닫히면 열지 않는다", async () => {
    gate.mockReturnValue(true);
    render(await StockValuationPage({ searchParams: Promise.resolve({ new: "1", pdf: "1" }) }));
    expect(await screen.findByTestId("unlisted-pdf-import-dialog")).toBeTruthy();
    cleanup();
    gate.mockReturnValue(false);
    render(await StockValuationPage({ searchParams: Promise.resolve({ pdf: "1" }) }));
    expect(screen.queryByTestId("unlisted-pdf-import-dialog")).toBeNull();
    expect(screen.queryByTestId("unlisted-pdf-import-open")).toBeNull();
  });
});
