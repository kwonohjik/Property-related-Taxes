/**
 * 사후관리 두 화면과 globals.css의 인쇄 처리.
 *
 * 종전: 계산·사건 추가·삭제 버튼과 고르지 않은 라디오 카드·꺼진 토글이 그대로 인쇄됐고, 다크 모드로 인쇄하면
 * html의 인라인 color-scheme: dark 때문에 네이티브 컨트롤이 검게 칠해졌다.
 */
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import FarmingPostMgmtPage from "@/app/calc/inheritance-postmgmt/page";
import FamilyBusinessPostMgmtPage from "@/app/calc/family-business-postmgmt/page";

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });
const CHOSEN_ONLY = [
  "print:[&_[data-slot=radio-card-group]:has([data-checked])>label:not([data-checked])]:hidden",
  "print:[&_[data-slot=toggle-card]:not([data-checked])]:hidden",
];

describe("사후관리 화면 인쇄", () => {
  it("가업 — 버튼과 고르지 않은 항목은 인쇄에서 빠진다", () => {
    const { container } = render(<FamilyBusinessPostMgmtPage />);
    fireEvent.click(button("+ 사건 추가"));
    for (const el of [button("추징세액 계산"), button("+ 사건 추가"), ...screen.getAllByRole("button", { name: "삭제" })]) {
      expect(el.classList.contains("print:hidden")).toBe(true);
    }
    for (const c of CHOSEN_ONLY) expect((container.firstElementChild as HTMLElement).classList.contains(c)).toBe(true);
    // 꺼진 ③ 고용 판정 섹션은 제목까지 뺀다
    expect(screen.getByTestId("fb-postmgmt-employment-toggle").closest("section")!.classList.contains("print:hidden")).toBe(true);
  });

  it("영농 — 계산 버튼과 고르지 않은 항목은 인쇄에서 빠진다", () => {
    const { container } = render(<FarmingPostMgmtPage />);
    expect(button("추징세액 계산").classList.contains("print:hidden")).toBe(true);
    for (const c of CHOSEN_ONLY) expect((container.firstElementChild as HTMLElement).classList.contains(c)).toBe(true);
  });

  it("globals.css — 인쇄에서는 color-scheme을 라이트로 되돌린다", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css.slice(css.indexOf("@media print {"))).toMatch(/\n  html \{\s*color-scheme: light !important;\s*\}/);
  });
});
