/**
 * Pre-Do anchor(리뷰 2026-11-30 F-11) — 공동주택(02xxx) 층수 derive의 경계 층수에 신뢰도 high를 붙인다.
 *
 * 표제부 `grndFlrCnt`는 건물 전체 지상층수라 필로티(1층 전부 주차) 층을 뺄 수 없다.
 * 건축법 시행령 별표1 제2호 단서는 아파트·연립 층수를 셀 때 그 필로티 층을 빼고(「2026년 건물 기준시가 계산방법 해설」 20쪽),
 * 아파트는 「주택으로 쓰는 층수가 5개 층 이상」이다. 그래서 지상 5층은 필로티 1층이면 주택 4개 층(#2)일 수 있다.
 * 계획서 `docs/00-pm/building-register-autofill.plan.md:87`이 「경계(4~5층) 사례는 medium」으로 정했으나
 * 구현은 전 구간 high라 「확인 권장」 배지가 뜨지 않았다. usageNo 판정(≥5 → #1)은 그대로 둔다.
 * 4층은 필로티를 빼도 주택 층수가 4 이하(#2)라 판정이 바뀌지 않으므로 high 유지(지상 5층만 medium).
 */
import { describe, it, expect } from "vitest";
import { mapUsage } from "@/lib/tax-engine/data/building-standard-price/building-register-map";

describe("F-11 — 공동주택 층수 경계 신뢰도", () => {
  it("지상 5층 → #1이되 medium(필로티 가능 구간)", () => {
    expect(mapUsage("02000", 5, undefined, 2026)).toEqual({ usageNo: 1, confidence: "medium" });
  });
  it("필로티 제외는 층수를 줄이기만 하므로 지상 4층 이하(#2)·6층 이상(#1)은 종전대로 high", () => {
    expect(mapUsage("02000", 4, undefined, 2026)).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 3, undefined, 2026)).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 6, undefined, 2026)).toEqual({ usageNo: 1, confidence: "high" });
    expect(mapUsage("02000", 14, undefined, 2026)).toEqual({ usageNo: 1, confidence: "high" });
  });
});
