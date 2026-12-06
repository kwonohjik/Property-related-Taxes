/**
 * Phase 1 anchor — resolveValuationAnchor + buildSurroundingSlotsFromAnchor.
 *
 * 이미지 13 ㉮·㉯·㉰ + AS-04~AS-08 사례 정합 검증.
 * Plan: docs/00-pm/listed-stock-valuation-anchor-shift-fix.plan.md §2
 */

import { describe, it, expect } from "vitest";
import {
  resolveValuationAnchor,
  buildSurroundingSlotsFromAnchor,
} from "@/lib/kiwoom/calendar";
import { isYearEndNonTrading, yearEndNonTradingLabel } from "@/lib/kiwoom/year-end-holiday";

describe("isYearEndNonTrading — 납회기간 year-agnostic 판정", () => {
  it.each([
    ["2001-12-29", true],
    ["2001-12-30", true],
    ["2001-12-31", true],
    ["2024-12-29", true],
    ["2024-12-30", true],
    ["2024-12-31", true],
    ["2025-12-31", true],
    ["2022-12-28", false], // 12.28은 납회 아님
    ["2022-12-15", false],
    ["2022-01-01", false],
    ["invalid", false],
  ])("'%s' → %s", (iso, expected) => {
    expect(isYearEndNonTrading(iso)).toBe(expected);
  });

  it("yearEndNonTradingLabel — 납회면 '납회기간', 아니면 undefined", () => {
    expect(yearEndNonTradingLabel("2024-12-30")).toBe("납회기간");
    expect(yearEndNonTradingLabel("2024-12-28")).toBeUndefined();
  });
});

describe("resolveValuationAnchor — 이미지 13 사례", () => {
  it("AS-01 (㉮) 2022-12-03 토요일 → 12-02 (금)", () => {
    expect(resolveValuationAnchor("2022-12-03")).toBe("2022-12-02");
  });

  it("AS-02 (㉯) 2022-12-15 목 (거래일) → 그대로", () => {
    expect(resolveValuationAnchor("2022-12-15")).toBe("2022-12-15");
  });

  it("AS-03 (㉰) 2001-12-31 납회 → 12-28 (금)", () => {
    // 2001-12-28 = 금요일 (거래일)
    expect(resolveValuationAnchor("2001-12-31")).toBe("2001-12-28");
  });

  it("AS-04 2022-12-04 일요일 → 12-02 (금)", () => {
    expect(resolveValuationAnchor("2022-12-04")).toBe("2022-12-02");
  });

  it("AS-05 2024-01-01 신년 휴장 → 2023-12-28 (목)", () => {
    // 2024-01-01(월)은 신년 휴장(KRX 휴장 fixture) → 12-31 납회 → 12-30 토 → 12-29 일 → 12-28 목
    expect(resolveValuationAnchor("2024-01-01")).toBe("2023-12-28");
  });

  it("AS-07 2024-12-30 납회·월 → 12-28(토) → 12-27 (금)", () => {
    // 2024-12-30 ∈ 납회 → jump 12-28(토) → search 12-27(금)
    expect(resolveValuationAnchor("2024-12-30")).toBe("2024-12-27");
  });

  it("AS-08 2025-12-31 납회·수 → 12-28(일) → 12-27(토) → 12-26 (금)", () => {
    // 2025-12-28 = 일요일, 12-27 = 토, 12-26 = 금
    expect(resolveValuationAnchor("2025-12-31")).toBe("2025-12-26");
  });
});

describe("buildSurroundingSlotsFromAnchor — 교재 방식(D − 2개월 + 1일 ~ D + 2개월 − 1일, 사용자 결정 2026-12-06)", () => {
  const cases: Array<[string, string, string, string]> = [
    ["AS-01 이미지 13 ㉮", "2022-12-02", "2022-10-03", "2023-02-01"],
    ["AS-02 이미지 13 ㉯", "2022-12-15", "2022-10-16", "2023-02-14"],
    ["AS-03 이미지 13 ㉰", "2001-12-28", "2001-10-29", "2002-02-27"],
    ["AS-05", "2023-12-28", "2023-10-29", "2024-02-27"],
    ["AS-07", "2024-12-27", "2024-10-28", "2025-02-26"],
    ["AS-08", "2025-12-26", "2025-10-27", "2026-02-25"],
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
