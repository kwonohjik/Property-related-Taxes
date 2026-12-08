/**
 * @vitest-environment jsdom
 *
 * RO2612 F3 — 결과 화면 법령 배지(LawArticleModal) 화면 단위 회귀.
 *  - 07: 복합 인용 「농어촌특별세법 §5①1호·③, 농어촌특별세법 시행령 §5②」는 법 §5를 열면서
 *        시행령의 ②까지 법 §5②(조합법인 등)로 강조했다.
 *  - 05: 「지방세법 법률 제16855호 부칙 제3조」는 law=지방세법 법률·articleNum=16855로 조회했다.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, waitFor, screen } from "@testing-library/react";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes/acquisition";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ARTICLE_5 =
  "제5조(과세표준과 세율)\n① 감면세액의 100분의 20\n② 「조세특례제한법」 제72조제1항에 따른 조합법인 등의 경우에는\n③ 소득세 감면세액 계산";

describe("LawArticleModal — RO2612 F3", () => {
  it("F3-M07 농특세 차감 단계 배지: 법 §5의 ①③만 강조하고 ②는 강조하지 않는다", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ content: ARTICLE_5 }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<LawArticleModal legalBasis={TRANSFER.RURAL_SURTAX_DEDUCTION} />);
    fireEvent.click(screen.getByRole("button", { name: /농어촌특별세법 §5/ }));
    await waitFor(() => expect(document.querySelector('[data-clause="②"]')).not.toBeNull());
    const hi = (m: string) => document.querySelector(`[data-clause="${m}"]`)?.getAttribute("data-highlighted");
    expect(hi("①")).toBe("true");
    expect(hi("③")).toBe("true");
    expect(hi("②")).toBeNull();
    const url = new URL(String(fetchMock.mock.calls[0][0]), "http://x");
    expect(url.searchParams.get("law")).toBe("농어촌특별세법");
    expect(url.searchParams.get("articleNum")).toBe("5");
  });

  it("F3-M05 부칙 인용 배지: 조회하지 않고 안내 · 제목은 원문 · 외부 링크는 지방세법", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<LawArticleModal legalBasis={ACQUISITION.HOUSING_RATE_16855_APPLICATION} />);
    fireEvent.click(screen.getByRole("button", { name: /부칙 제3조/ }));
    await waitFor(() => expect(screen.getByText(/개정 전 법령·부칙 인용은/)).toBeTruthy());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/제16855조/)).toBeNull();
    const link = screen.getByRole("link", { name: /국가법령정보센터에서 보기/ });
    expect(link.getAttribute("href")).toBe(`https://www.law.go.kr/법령/${encodeURIComponent("지방세법")}`);
  });
});
