/**
 * Phase 1 anchor — resolveValuationAnchor + buildSurroundingSlotsFromAnchor.
 *
 * 이미지 13 ㉮·㉯·㉰ + AS-04~AS-08 사례 정합 검증.
 * Plan: docs/00-pm/listed-stock-valuation-anchor-shift-fix.plan.md §2
 *
 * 연말 기대값은 사용자 결정 Q-21(2027-01-02 — 실제로 쉰 날만 뺀다)로 바꿨다. 종전 값은 2026-05-28 지시
 * (12-29~31은 해마다 비거래일)였다. 해마다의 표는 `__tests__/kiwoom/year-end-q21.anchor.test.ts`.
 */

import { describe, it, expect } from "vitest";
import {
  resolveValuationAnchor,
  buildSurroundingSlotsFromAnchor,
} from "@/lib/kiwoom/calendar";
import { isYearEndNonTrading } from "@/lib/kiwoom/year-end-holiday";

describe("isYearEndNonTrading — 실제로 쉰 연말 평일만 (Q-21)", () => {
  it.each([
    ["2001-12-29", false], // 토 — 주말은 isWeekend가 본다
    ["2001-12-30", false], // 일
    ["2001-12-31", true],
    ["2024-12-29", false], // 일
    ["2024-12-30", false], // 거래일
    ["2024-12-31", true],
    ["2025-12-31", true],
    ["2022-12-28", false],
    ["2022-12-15", false],
    ["2022-01-01", false],
    ["invalid", false],
  ])("'%s' → %s", (iso, expected) => {
    expect(isYearEndNonTrading(iso)).toBe(expected);
  });
});

describe("resolveValuationAnchor — 이미지 13 사례", () => {
  it("AS-01 (㉮) 2022-12-03 토요일 → 12-02 (금)", () => {
    expect(resolveValuationAnchor("2022-12-03")).toBe("2022-12-02");
  });

  it("AS-02 (㉯) 2022-12-15 목 (거래일) → 그대로", () => {
    expect(resolveValuationAnchor("2022-12-15")).toBe("2022-12-15");
  });

  it("AS-03 (㉰) 2001-12-31 연말 휴장 → 12-28 (금)", () => {
    // 2001-12-28 = 금요일 (거래일)
    expect(resolveValuationAnchor("2001-12-31")).toBe("2001-12-28");
  });

  it("AS-04 2022-12-04 일요일 → 12-02 (금)", () => {
    expect(resolveValuationAnchor("2022-12-04")).toBe("2022-12-02");
  });

  it("AS-05 2024-01-01 신년 휴장 → 2023-12-28 (목)", () => {
    // 2024-01-01(월) 신년 휴장 → 12-31 일 → 12-30 토 → 12-29 금 연말 휴장 → 12-28 목
    expect(resolveValuationAnchor("2024-01-01")).toBe("2023-12-28");
  });

  it("AS-07 2024-12-30 월 (거래일) → 그대로", () => {
    // Q-21 — 종전 12-27
    expect(resolveValuationAnchor("2024-12-30")).toBe("2024-12-30");
  });

  it("AS-08 2025-12-31 연말 휴장·수 → 12-30 (화)", () => {
    // Q-21 — 종전 12-26
    expect(resolveValuationAnchor("2025-12-31")).toBe("2025-12-30");
  });
});

describe("buildSurroundingSlotsFromAnchor — 교재 방식(D − 2개월 + 1일 ~ D + 2개월 − 1일, 사용자 결정 2026-12-06)", () => {
  const cases: Array<[string, string, string, string]> = [
    ["AS-01 이미지 13 ㉮", "2022-12-02", "2022-10-03", "2023-02-01"],
    ["AS-02 이미지 13 ㉯", "2022-12-15", "2022-10-16", "2023-02-14"],
    ["AS-03 이미지 13 ㉰", "2001-12-28", "2001-10-29", "2002-02-27"],
    ["AS-05", "2023-12-28", "2023-10-29", "2024-02-27"],
    ["AS-07", "2024-12-30", "2024-10-31", "2025-02-28"],
    ["AS-08", "2025-12-30", "2025-10-31", "2026-02-28"],
    ["LS-01 교재 H사", "2022-07-06", "2022-05-07", "2022-09-05"],
    // 말일 — 종료 쪽 해당일이 없으면 그 달 말일(민법 §160③), 시작 쪽은 소급 말일 다음날
    ["말일 종료 클램프", "2023-12-31", "2023-11-01", "2024-02-29"],
    ["말일 시작 클램프", "2023-04-30", "2023-03-01", "2023-06-29"],
  ];
  it.each(cases)("%s: anchor %s → [%s ~ %s]", (_label, anchor, start, end) => {
    const slots = buildSurroundingSlotsFromAnchor(anchor);
    expect(slots[0]).toBe(start);
    expect(slots[slots.length - 1]).toBe(end);
    expect(slots).toContain(anchor);
  });
});
