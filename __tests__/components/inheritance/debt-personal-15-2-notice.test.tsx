/**
 * 사적채무 편집 모달 — 상증법 §15② 안내.
 *
 * 채무를 빼는 요건(§14④·상증령 §10①2호)과 §15② 산입 요건(상증령 §11③)이 같은 서류 기준이라,
 * 증명되지 않은 사적채무를 입력하지 않는 것이 「빼지 않고 산입」과 세액상 같다 → 입력 칸 대신 안내만 둔다(사용자 결정).
 * 안내는 사적채무에만 뜨고 금융채무·공과금·장례비에는 뜨지 않는다.
 */
import { afterEach, describe, expect, it } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { DebtItemEditor } from "@/components/calc/inheritance/DebtItemEditor";
import type { DebtCategory, DebtItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const item = (category: DebtCategory): DebtItem => ({ id: "d1", category, name: "", amount: 0 });

describe("사적채무 §15② 안내", () => {
  it("사적채무 — 증명 서류·§15② 산입 안내를 보인다", () => {
    render(<DebtItemEditor item={item("personal")} heirs={[]} onUpdate={() => {}} />);
    const text = screen.getByTestId("debt-personal-15-2-notice").textContent ?? "";
    expect(text).toContain("상증령 §10①2호");
    expect(text).toContain("상증법 §15②");
    expect(text).toContain("과세가액에 산입");
  });

  it.each(["financial", "tax", "funeral"] as const)("%s — 안내를 보이지 않는다", (c) => {
    render(<DebtItemEditor item={item(c)} heirs={[]} onUpdate={() => {}} />);
    expect(screen.queryByTestId("debt-personal-15-2-notice")).toBeNull();
  });
});
