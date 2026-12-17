/**
 * §73 면제 × 다른 감면 순차 적용(지특법 §180 단서) — 결과 화면 감면 요약 줄 (계획서 §8 #20)
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { replBuy } from "../tax-engine/_helpers/replacement";

const view = (r: ReturnType<typeof replBuy>) =>
  render(<AcquisitionTaxResultView result={r} isRegulatedArea={false} />).container.textContent ?? "";

describe("⑦ 결과 화면 — §73 + 생애최초 (5억 · 보상금 3억)", () => {
  const t = view(replBuy(500_000_000, 300_000_000, "2025-06-10", { isFirstHome: true }));
  it("감면 요약 — §73분 · 다른 감면분 · 합계를 모두 드러낸다", () => {
    expect(t).toContain("토지수용 대체취득 감면 — 취득세 (-)");
    expect(t).toContain("생애최초 감면 — 남은 초과액 세액 (-)");
    expect(t).toContain("감면 합계 — 취득세 (-)");
    expect(t).toContain("5,000,000");
    expect(t).toContain("감면분 농어촌특별세 (+)");
    expect(t).toContain("600,000");
  });
  it("카드 — 미적용 문구 없이 함께 적용된 다른 감면", () => {
    expect(t).toContain("함께 적용된 다른 감면");
    expect(t).not.toContain("면제 취득세(미적용)");
  });
});

describe("⑦ 결과 화면 — §73 단독은 종전 한 줄", () => {
  const t = view(replBuy(500_000_000, 300_000_000, "2025-06-10"));
  it("합계·분해 행 없음", () => {
    expect(t).toContain("토지수용 대체취득 감면 — 취득세 (-)");
    expect(t).not.toContain("감면 합계 — 취득세 (-)");
    expect(t).not.toContain("함께 적용된 다른 감면");
  });
});
