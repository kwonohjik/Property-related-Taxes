/**
 * @vitest-environment jsdom
 *
 * Step4 「사치성 + 대도시 법인 중복 중과 (§13⑦)」 카드 표시 술어 — ④ 전송 술어와 같은 `isLuxuryReductionExcluded`.
 * 2023.3.14. 이후 취득 별장은 §13⑤ 중과 대상이 아니라 카드를 보이지 않는다(유형·날짜를 모르면 유지).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step4 } from "@/components/calc/acquisition/Step4";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

afterEach(cleanup);

const TITLE = "사치성 + 대도시 법인 중복 중과 (§13⑦)";

function show(p: Partial<FormState>): boolean {
  const form: FormState = {
    ...INITIAL_FORM,
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation",
    reportedPrice: "1000000000", balancePaymentDate: "2026-06-10",
    isLuxuryProperty: true, luxuryType: "villa",
    ...p,
  };
  const { container } = render(<Step4 form={form} set={() => {}} isHousing={false} isCorporation isLand={false} />);
  return (container.textContent ?? "").includes(TITLE);
}

describe("Step4 §13⑦ 카드 표시", () => {
  it("법인 · 별장 2026 → 카드 없음", () => expect(show({})).toBe(false));
  it("별장 2023-03-13 → 카드 있음", () => expect(show({ balancePaymentDate: "2023-03-13" })).toBe(true));
  it("골프장 2026 → 카드 있음", () => expect(show({ luxuryType: "golf_course" })).toBe(true));
  it("유형 미선택 → 카드 있음(모름 = 유지)", () => expect(show({ luxuryType: "" })).toBe(true));
  it("사치성 끔 → 카드 없음", () => expect(show({ isLuxuryProperty: false })).toBe(false));
});
