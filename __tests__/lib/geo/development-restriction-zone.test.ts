/**
 * 토지이용계획 행 → 개발제한구역 관계 판정 (2026-12-15 vWorld 실측 · 22필지 교차 비교로 정한 분류)
 * 포함=구역 안 · 접함=맞닿음 · 저촉=토지 일부가 구역 범위와 겹침(사용자 결정 2026-12-15 · 법령에 정의 없음) → 전체를 구역 안으로 보는 판정은 안 하고 확인 필요 · 이름이 다른 행은 무시.
 */
import { describe, it, expect } from "vitest";
import { classifyDevelopmentRestriction } from "@/lib/geo/development-restriction-zone";

const row = (name: string, c: string, lastUpdtDt = "2026-12-06") => ({
  prposAreaDstrcCodeNm: name,
  cnflcAtNm: c,
  lastUpdtDt,
});

describe("classifyDevelopmentRestriction", () => {
  it.each([
    ["포함", "inside"],
    ["저촉", "partial"],
    ["접함", "adjacent"],
    ["접합", "adjacent"],
    ["생소한값", "unknown"],
  ] as const)("개발제한구역 | %s → %s", (c, relation) => {
    expect(classifyDevelopmentRestriction([row("자연녹지지역", "포함"), row("개발제한구역", c)]).relation).toBe(relation);
  });

  it("개발제한구역 행이 없으면 none(다른 구역의 「포함」은 무시)", () => {
    expect(classifyDevelopmentRestriction([row("도시지역", "포함"), row("자연녹지지역", "포함")]).relation).toBe("none");
    expect(classifyDevelopmentRestriction([]).relation).toBe("none");
  });

  it("비슷한 이름(도시자연공원구역·개발제한구역 접함 아님)을 구역으로 보지 않는다", () => {
    expect(classifyDevelopmentRestriction([row("도시자연공원구역", "포함"), row("개발제한구역해제", "포함")]).relation).toBe("none");
  });

  it("여러 행이면 가장 강한 관계(포함 > 저촉 > 알 수 없음 > 접함)와 그 행의 갱신일", () => {
    const r = classifyDevelopmentRestriction([row("개발제한구역", "접함", "2026-01-01"), row("개발제한구역", "포함", "2026-12-06")]);
    expect(r).toEqual({ relation: "inside", updatedAt: "2026-12-06" });
    expect(classifyDevelopmentRestriction([row("개발제한구역", "접함"), row("개발제한구역", "저촉")]).relation).toBe("partial");
    expect(classifyDevelopmentRestriction([row("개발제한구역", "접함"), row("개발제한구역", "???")]).relation).toBe("unknown");
  });
});
