// @vitest-environment jsdom
/**
 * 집행기준 6-0-1 · 종합부동산세법 §6③ — 재산세 감면 토지의 공시가격 안내.
 * 토지는 감면율 칸이 없다: 집계 직접 입력은 감면 후 금액을 넣으라고, 필지별 자동 계산은
 * 감면이 반영되지 않으니 집계 직접 입력을 쓰라고 안내한다(세액 계산은 바꾸지 않음).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { LandReductionNotice } from "@/components/calc/comprehensive/LandReductionNotice";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";

afterEach(cleanup);

const text = (kind: "aggregate" | "separate", mode: "summary" | "parcels") => {
  render(<LandReductionNotice kind={kind} mode={mode} />);
  return screen.getByTestId(`land-${kind}-reduction-notice`).textContent ?? "";
};

describe("토지 재산세 감면 안내", () => {
  it("조문 상수 = 종부세법 §6③", () => {
    expect(COMPREHENSIVE.PROPERTY_TAX_REDUCTION_PRICE).toBe("종합부동산세법 §6③");
  });

  it.each(["aggregate", "separate"] as const)("%s — 공통: 감면비율 공제·비과세 100%%", (kind) => {
    const t = text(kind, "summary");
    expect(t).toContain("(공시가격 × 감면비율)을 뺀 금액");
    expect(t).toContain("비과세·과세면제는 감면비율 100%");
  });

  it("집계 직접 입력 — 감면 후 금액 입력 + 집행기준 사례(20억·25% → 15억)", () => {
    const t = text("aggregate", "summary");
    expect(t).toContain("감면 후 금액을 넣으세요");
    expect(t).toContain("20억원, 경감 25% → 15억원");
    expect(t).not.toContain("반영하지 않습니다");
  });

  it("필지별 자동 계산 — 감면 미반영 고지 + 집계 직접 입력 유도", () => {
    const t = text("separate", "parcels");
    expect(t).toContain("필지별 자동 계산은 재산세 감면을 반영하지 않습니다");
    expect(t).toContain("「집계 직접 입력」에서 감면 후 공시가격으로 입력하세요");
    expect(t).not.toContain("15억원");
  });
});
