/**
 * 자본적지출 칸 hint의 조사 — 「토지이 환산취득가여서」·「토지은 추계 취득가액이라」 오류 회귀 방지.
 * 받침 없는 「토지」는 가·는, 받침 있는 「건물」은 이·은.
 */
import { describe, it, expect } from "vitest";
import { capexHint } from "@/components/calc/transfer/capexHint";

describe("capexHint 조사", () => {
  it("환산 — 토지가 / 건물이", () => {
    expect(capexHint("토지", "estimated")).toMatch(/^토지가 환산취득가여서/);
    expect(capexHint("건물", "estimated")).toMatch(/^건물이 환산취득가여서/);
  });

  it("감정·매매사례 — 토지는 / 건물은", () => {
    for (const m of ["appraisal", "salesCase"] as const) {
      expect(capexHint("토지", m)).toMatch(/^토지는 추계 취득가액이라/);
      expect(capexHint("건물", m)).toMatch(/^건물은 추계 취득가액이라/);
    }
  });
});
