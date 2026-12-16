/**
 * anchor — 종부령 §4① 요건 확인형 15개 호(2·5·7·13·18·19·20·20의2·21·22·23·24·25·26·27호).
 * 법령 근거: 영 §4①(시행 2021.6.1.~2026.6.1. 시행본 · 시행규칙 §4의2~§4의5, KoreanLaw MCP 실독 2026-12-16).
 */
import { describe, it, expect } from "vitest";
import { validateOtherExclusion, applyAggregationExclusion } from "@/lib/tax-engine/comprehensive-exclusion";
import { CHECKLIST_SPECS, askedChecklistFacts, type ChecklistType } from "@/lib/tax-engine/comprehensive-exclusion-checklist";
import type { OtherExclusionInput, PropertyForExclusion } from "@/lib/tax-engine/types/comprehensive.types";

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);
const prop = (type: ChecklistType, over: Partial<PropertyForExclusion> = {}): PropertyForExclusion => ({
  propertyId: "p",
  assessedValue: 400_000_000,
  area: 80,
  location: "non_metro",
  exclusionType: type,
  ...over,
});
const allYes = (type: ChecklistType, asmt: string, dates: Record<string, string> = {}): OtherExclusionInput => {
  const spec = CHECKLIST_SPECS[type];
  const parsed = Object.fromEntries(Object.entries(dates).map(([k, v]) => [k, D(v)]));
  const facts = Object.fromEntries(askedChecklistFacts(spec, { asmt: D(asmt), dates: parsed }).map((f) => [f.id, !f.excludingWhenYes]));
  return { section4Facts: facts, section4Dates: parsed };
};
const run = (type: ChecklistType, info: OtherExclusionInput, asmt: string, over: Partial<PropertyForExclusion> = {}) =>
  validateOtherExclusion(prop(type, over), type, info, D(asmt));

/** 호별 (과세기준일, 날짜 입력) — 요건을 모두 갖춘 사례 */
const CASES: [ChecklistType, string, Record<string, string>][] = [
  ["dormitory", "2025-06-01", {}],
  ["in_kind_unsold", "2025-06-01", { firstTaxDate: "2022-06-01" }],
  ["research_staff_housing", "2025-06-01", {}],
  ["gyohyang_land", "2025-06-01", {}],
  ["power_line_purchase", "2025-06-01", {}],
  ["slb_reit_purchase", "2025-06-01", {}],
  ["land_lease_land", "2025-06-01", {}],
  ["land_lease_public_purchase", "2025-06-01", {}],
  ["demolition_planned", "2025-06-01", { acquisitionDate: "2024-06-01" }],
  ["public_rental_land", "2025-06-01", {}],
  ["long_term_rental_land", "2025-06-01", {}],
  ["temple_land", "2025-06-01", {}],
  ["equity_accumulation", "2025-06-01", {}],
  ["reit_unsold_after_completion", "2025-06-01", { firstTaxDate: "2025-06-01" }],
  ["airport_noise_purchase", "2025-06-01", {}],
];

describe("호별 — 요건을 모두 확인하면 성립", () => {
  it.each(CASES)("%s", (type, asmt, dates) => {
    const r = run(type, allYes(type, asmt, dates), asmt);
    expect(r.failReasons, JSON.stringify(r.failReasons)).toBeUndefined();
    expect(r.isExcluded).toBe(true);
    expect(r.reason).toContain(`§4①${CHECKLIST_SPECS[type].ho}호`);
  });
  it.each(CASES)("%s — 요건 중 하나라도 「아니오」면 불성립 · 비우면(모름) 확인 필요", (type, asmt, dates) => {
    const base = allYes(type, asmt, dates);
    for (const id of Object.keys(base.section4Facts ?? {})) {
      const excluding = CHECKLIST_SPECS[type].facts.find((f) => f.id === id)?.excludingWhenYes;
      const no = run(type, { ...base, section4Facts: { ...base.section4Facts, [id]: !!excluding } }, asmt);
      expect(no.isExcluded, `${type}.${id} 아니오`).toBe(false);
      const blank = { ...base.section4Facts } as Record<string, boolean>;
      delete blank[id];
      const unknown = run(type, { ...base, section4Facts: blank }, asmt);
      expect(unknown.isExcluded, `${type}.${id} 모름`).toBe(false);
      expect(unknown.failReasons?.join("|")).toContain("확인 필요");
    }
  });
});

describe("연혁 — 호가 생긴 과세연도", () => {
  const first = (type: ChecklistType, asmt: string) => run(type, {}, asmt);
  it("21호는 2022.2.15. 시행본부터 · 22~25호는 2024년분부터 · 20의2·26·27호는 2025년분부터", () => {
    expect(first("demolition_planned", "2021-06-01").reason).toContain("2022년분부터");
    expect(first("demolition_planned", "2022-06-01").reason).not.toContain("년분부터 있는");
    for (const t of ["public_rental_land", "long_term_rental_land", "temple_land", "equity_accumulation"] as const) {
      expect(first(t, "2023-06-01").reason, t).toContain("2024년분부터");
      expect(first(t, "2024-06-01").reason, t).not.toContain("년분부터 있는");
    }
    for (const t of ["land_lease_public_purchase", "reit_unsold_after_completion", "airport_noise_purchase"] as const) {
      expect(first(t, "2024-06-01").reason, t).toContain("2025년분부터");
      expect(first(t, "2025-06-01").reason, t).not.toContain("년분부터 있는");
    }
  });
  it("시행 전 과세연도는 요건을 다 답해도 성립하지 않는다", () => {
    const r = run("equity_accumulation", { section4Facts: { house: true } }, "2023-06-01");
    expect(r.isExcluded).toBe(false);
  });
});

describe("5호 — 공사대금으로 받은 미분양: 재산세 최초 성립일부터 5년 · 2022.8.2. 전 단서", () => {
  const ok = (first: string, asmt: string) => run("in_kind_unsold", allYes("in_kind_unsold", asmt, { firstTaxDate: first }), asmt).isExcluded;
  it("5주년 당일까지 성립, 그 뒤 불성립 (규칙 §4 미분양과 같은 읽기 — 확인 필요)", () => {
    expect(ok("2020-06-01", "2025-06-01")).toBe(true);
    expect(ok("2020-06-01", "2026-06-01")).toBe(false);
  });
  it("2021~2022 건축허가자 단서(주택법 §54 비공급·타인 거주 1년↑)는 2022.8.2. 전 시행본에만 묻는다", () => {
    const asked = (asmt: string) => askedChecklistFacts(CHECKLIST_SPECS.in_kind_unsold, { asmt: D(asmt), dates: {} }).map((f) => f.id);
    expect(asked("2022-06-01")).toContain("occupied1y");
    expect(asked("2023-06-01")).not.toContain("occupied1y");
    const info: OtherExclusionInput = { section4Facts: { received: true, occupied1y: true }, section4Dates: { firstTaxDate: D("2021-06-01") } };
    expect(run("in_kind_unsold", info, "2022-06-01").isExcluded).toBe(false);
  });
});

describe("21호 — 멸실 예정: 취득일부터 3년 이내, 지나면 정당한 사유(규칙 §4의4)", () => {
  it("3년 이내면 정당한 사유 칸을 묻지 않고 성립, 3년이 지나면 사유가 있어야 성립", () => {
    const within = run("demolition_planned", allYes("demolition_planned", "2025-06-01", { acquisitionDate: "2022-06-01" }), "2025-06-01");
    expect(within.isExcluded).toBe(true); // 2025-06-01 = 취득 3주년 당일
    const over = { section4Facts: { builder: true }, section4Dates: { acquisitionDate: D("2022-05-31") } };
    expect(run("demolition_planned", { ...over, section4Facts: { builder: true, justified: true } }, "2025-06-01").isExcluded).toBe(true);
    expect(run("demolition_planned", { ...over, section4Facts: { builder: true, justified: false } }, "2025-06-01").isExcluded).toBe(false);
    expect(run("demolition_planned", over, "2025-06-01").failReasons?.join("|")).toContain("확인 필요");
  });
});

describe("26호 — 기업구조조정 리츠 미분양: 수도권 밖 · 5년 · 2026년분부터 준공 후 미분양 요건", () => {
  const info = (asmt: string) => allYes("reit_unsold_after_completion", asmt, { firstTaxDate: "2025-06-01" });
  it("수도권에 있으면 불성립", () => {
    expect(run("reit_unsold_after_completion", info("2025-06-01"), "2025-06-01", { location: "metro" }).isExcluded).toBe(false);
  });
  it("재산세 최초 성립일 5주년이 지나면 불성립", () => {
    expect(run("reit_unsold_after_completion", info("2030-06-01"), "2030-06-01").isExcluded).toBe(true);
    expect(run("reit_unsold_after_completion", info("2031-06-01"), "2031-06-01").isExcluded).toBe(false);
  });
  it("준공 후 미분양 요건 칸은 2026년분부터만 묻는다", () => {
    const asked = (asmt: string) => askedChecklistFacts(CHECKLIST_SPECS.reit_unsold_after_completion, { asmt: D(asmt), dates: {} }).map((f) => f.id);
    expect(asked("2025-06-01")).toEqual(["reit"]);
    expect(asked("2026-06-01")).toEqual(["reit", "completed"]);
  });
});

describe("일괄 판정", () => {
  it("기숙사 주택을 확인하면 합산배제 금액이 공시가격과 같다", () => {
    const r = applyAggregationExclusion([{ ...prop("dormitory"), otherInfo: allYes("dormitory", "2025-06-01") }], D("2025-06-01"));
    expect(r.excludedCount).toBe(1);
    expect(r.totalExcludedValue).toBe(400_000_000);
  });
});
