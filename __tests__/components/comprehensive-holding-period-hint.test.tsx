// @vitest-environment jsdom
/**
 * 집행기준 9-4의5-1·2 — 장기보유 세액공제 보유기간 기산일 특례 안내 (시행령 §4의5①② · 2021년분 §4의4).
 * 조문 번호는 과세연도로 갈린다: 2021년분 §4의4(법 §9⑦ 인용) · 2022년분부터 §4의5(법 §9⑧⑨ 인용).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import {
  HoldingPeriodHint,
  holdingPeriodDecreeArticle,
} from "@/components/calc/comprehensive/HoldingPeriodHint";

afterEach(cleanup);

const hintText = (year: number) => {
  render(<HoldingPeriodHint assessmentYear={year} />);
  return screen.getByTestId("comprehensive-holding-period-hint").textContent ?? "";
};

describe("조문 번호 — 과세연도 경계", () => {
  it.each([
    [2021, "§4의4"],
    [2022, "§4의5"],
    [2026, "§4의5"],
  ] as const)("%i년분 → 시행령 %s", (year, article) => {
    expect(holdingPeriodDecreeArticle(year)).toBe(article);
    expect(hintText(year)).toContain(`시행령 ${article}①②`);
  });
});

describe("기산일 3유형 안내", () => {
  it("재건축·재개발 / 배우자 상속 / 재산분할 문구가 모두 있다", () => {
    const t = hintText(2025);
    expect(t).toContain("멸실된 주택을 취득한 날");
    expect(t).toContain("피상속인이 해당 주택을 취득한 날");
    expect(t).toContain("재산분할 등으로 인한 소유권이전등기 접수일");
  });
});
