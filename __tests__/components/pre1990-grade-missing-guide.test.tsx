/**
 * 집행기준 99-164-7·8 안내 카드 — 취득당시 토지등급이 없거나 1984.7.1. 신등급이 재설정되지 않은 경우.
 * 안내만 한다(자동 변환 없음 — 사용자 결정). 사례의 203등급(89,300)·204등급(93,700)은 등급가액표와 일치해야 한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Pre1990LandValuationInput } from "@/components/calc/inputs/Pre1990LandValuationInput";
import { getGradeValue } from "@/lib/tax-engine/data/land-grade-values";

afterEach(cleanup);

const FORM = { pre1990Enabled: true, pre1990PricePerSqm_1990: "", pre1990PricePerSqm_atTransfer: "", pre1990Grade_current: "", pre1990Grade_prev: "", pre1990Grade_atAcq: "", pre1990GradeMode: "number" as const };

describe("집행기준 99-164-7·8 안내 카드", () => {
  it("4단계 순서와 0.3025 환산·사례가 입력 화면에 있다", () => {
    const { getByTestId } = render(
      <Pre1990LandValuationInput form={FORM} onChange={() => {}} acquisitionDate="1984-07-31" transferDate="2026-06-30" acquisitionArea="100" alwaysOpen />,
    );
    const t = getByTestId("pre1990-grade-missing-guide").textContent ?? "";
    expect(t).toContain("재산세과세대장상에 등재된 토지등급");
    expect(t).toContain("해당 토지 소재지 동(리)의 최하등급");
    expect(t).toContain("0.3025");
    expect(t).toContain("203등급(89,300원)");
  });

  it("사례의 등급가액이 등급표와 일치한다 (203=89,300 · 204=93,700, ㎡당 90,749.5는 그 사이)", () => {
    expect(getGradeValue(203)).toBe(89_300);
    expect(getGradeValue(204)).toBe(93_700);
    expect(90_749.5).toBeGreaterThan(getGradeValue(203));
    expect(90_749.5).toBeLessThan(getGradeValue(204));
  });
});
