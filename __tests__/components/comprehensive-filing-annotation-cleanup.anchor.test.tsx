/**
 * anchor — 종부세 별지 제31·35호 서식: 칸·머리에서 앱 설명을 빼고 서식 페이지 끝 「신고서 항목 주석」 상자로 (2026-12-18 사용자 요청 · P5)
 *
 * 계획서: `docs/02-design/features/filing-form-annotation-cleanup.plan.md`
 * 소스 단언 — 서식 컴포넌트는 큰 결과 픽스처가 필요해, 칸·머리에 설명이 다시 들어오는 회귀를 소스로 막는다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(`components/calc/results/comprehensive-filing/${f}`, "utf8");

describe("P5 — 종부세 서식 주석", () => {
  it("🔴 별지 제31호 머리에 판본 hint를 붙이지 않고 「신고서 항목 주석」에 싣는다", () => {
    const src = read("ComprehensiveFilingFormMain.tsx");
    const head = src.slice(src.indexOf("{/* 서식 헤더 */}"), src.indexOf("{/* 과세기준일 안내 */}"));
    expect(head).not.toContain("header.hint");
    expect(src.slice(src.indexOf('<FilingNotesFrame testId="comp-main-filing-annotations">'))).toContain("header.hint");
  });

  it("🔴 부표 5 부속 ⑪ 항목명 칸에 「(xx% 적용)」을 붙이지 않는다 — 비율은 주석 줄로", () => {
    const src = read("ComprehensiveFilingFormBuppyo5Sub.tsx");
    const frame = src.indexOf('<FilingNotesFrame testId="comp-b5sub-filing-annotations">');
    expect(frame).toBeGreaterThan(0);
    expect(src.slice(0, frame)).not.toContain("주택만 기재");
    expect(src.slice(0, frame)).not.toMatch(/oneHouseDeductionRate\)\} 적용/);
    expect(src.slice(frame)).toContain("⑪ 1세대1주택자 세액공제액 — {fmtPct(d.oneHouseDeductionRate)} 적용");
  });

  it("부표 3 ⑨ 산식 해석·부표 5 ⑯ 상한비율 안내는 주석 상자 안에 있다", () => {
    const b3 = read("ComprehensiveFilingFormBuppyo3.tsx");
    expect(b3.indexOf("※ ⑨ 괄호 산식")).toBeGreaterThan(b3.indexOf('<FilingNotesFrame testId="comp-b3-filing-annotations">'));
    const b5 = read("ComprehensiveFilingFormBuppyo5.tsx");
    expect(b5.indexOf("※ ⑯ 상한비율")).toBeGreaterThan(b5.indexOf('<FilingNotesFrame testId="comp-b5-filing-annotations">'));
  });
});
