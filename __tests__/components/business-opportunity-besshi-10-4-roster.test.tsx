/**
 * @vitest-environment jsdom
 *
 * §45의4 별지 제10호의4서식 부표1·부표2 재현 — 국세청 2026 신고안내 사례 1(수증자 김일감: 직접 40 + 간접 4 = 44).
 * 주주 명부(`BoRoster`)에서 계산한 값만 그린다. 인적사항 칸은 빈칸.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { BoBesshiDeemedSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import type { BoRoster, BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

afterEach(cleanup);

const pct = (p: number) => ({ numer: p, denom: 100 });
type Sh = BoRoster["shareholders"][number];
const ind = (id: string, name: string, relation: Sh["relation"], direct: number): Sh => ({ id, name, relation, directRatio: pct(direct), isCorporate: false });
const corp = (id: string, name: string, direct: number): Sh => ({ id, name, relation: "other", directRatio: pct(direct), isCorporate: true });

const CASE1: BoRoster = {
  shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 30), corp("banpo", "㈜반포", 10), ind("etc", "기타", "other", 20)],
  intermediaryCorps: [{ corpShareholderId: "banpo", stakeInBeneficiary: pct(10), owners: [{ individualId: "kim", ratio: pct(40) }, { individualId: "jung", ratio: pct(40) }] }],
  doneeId: "kim",
};
const BASE = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: pct(1),
  groupRatio: pct(1),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 205_650_000,
  distributableProfit: 2_000_000_000,
  profitMode: "division",
  divisionProfit: 2_850_000_000,
} satisfies BusinessOpportunityInput;

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
const render1 = (roster: BoRoster) =>
  render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...BASE, roster }).businessOpportunityDetail!} />).container;

describe("부표1 — 사례 1", () => {
  it("F-14 ㉠ 최대주주등: 주주명·관계·지분율·최대주주 ○ · 계 80%", () => {
    const c = render1(CASE1);
    expect([0, 1, 2, 3].map((i) => text(c, `bo101-holder-${i}-name`))).toEqual(["김일감", "정배우", "㈜반포", "기타"]);
    expect([0, 1, 2, 3].map((i) => text(c, `bo101-holder-${i}-rel`))).toEqual(["지배주주(본인)", "친족", "법인주주", "해당 없음"]);
    expect([0, 1, 2, 3].map((i) => text(c, `bo101-holder-${i}-ratio`))).toEqual(["40%", "30%", "10%", "20%"]);
    expect([0, 1, 2, 3].map((i) => text(c, `bo101-holder-${i}-max`))).toEqual(["○", "", "", ""]);
    expect(text(c, "bo101-holder-sum")).toBe("100%");
    expect(text(c, "bo101-controller")).toBe("김일감");
  });

  it("F-15 다. 직접·간접·합계 — 김일감 40+4=44 ○ · 정배우 30+4=34 ○ · 계 70/8/78", () => {
    const c = render1(CASE1);
    expect([text(c, "bo101-person-0-direct"), text(c, "bo101-person-0-indirect"), text(c, "bo101-person-0-total"), text(c, "bo101-person-0-donee")]).toEqual(["40%", "4%", "44%", "○"]);
    expect([text(c, "bo101-person-1-direct"), text(c, "bo101-person-1-indirect"), text(c, "bo101-person-1-total"), text(c, "bo101-person-1-donee")]).toEqual(["30%", "4%", "34%", "○"]);
    expect([text(c, "bo101-person-sum-direct"), text(c, "bo101-person-sum-indirect"), text(c, "bo101-person-sum-total")]).toEqual(["70%", "8%", "78%"]);
    expect(text(c, "bo101-person-0-rel")).toBe("지배주주");
    expect(text(c, "bo101-person-1-rel")).toBe("친족");
  });

  it("F-16 ㉡ 간접보유비율 — ㈜반포 10% × 40% = 4%, 법인주주 1개·개인 소유뿐이라 부표 2 없음", () => {
    const c = render1(CASE1);
    expect(text(c, "bo101-ind-0-corp")).toBe("㈜반포");
    expect(text(c, "bo101-ind-0-ratio")).toBe("4%");
    expect(c.querySelector('[data-testid="bo102"]')).toBeNull();
    expect(text(c, "bo104-section")).toContain("부표 1·3");
  });

  it("F-17 ㉗ ㉘ — 손익 명세(부문)가 없으면 빈칸", () => {
    const c = render1(CASE1);
    expect(text(c, "bo101-27")).toBe("");
    expect(text(c, "bo101-28")).toBe("");
  });

  it("F-18 지배주주 판정이 입력과 다르면 안내", () => {
    const c = render1({ ...CASE1, shareholders: CASE1.shareholders.map((s) => (s.id === "kim" ? { ...s, relation: "relative" as const } : s.id === "jung" ? { ...s, relation: "self" as const } : s)) });
    expect(text(c, "bo101-controller-notice")).toContain("확인 필요");
    expect(text(c, "bo101-controller")).toBe("정배우");
  });

  it("F-19 명부가 없으면(직접 입력) 부표1·2를 그리지 않는다", () => {
    const { container: c } = render(<BoBesshiDeemedSection detail={calcBusinessOpportunityGift({ ...BASE, doneeRatio: pct(44), groupRatio: pct(78) }).businessOpportunityDetail!} />);
    expect(c.querySelector('[data-testid="bo101"]')).toBeNull();
    expect(text(c, "bo104-section")).toContain("(본표)·부표 3");
  });
});

describe("부표2 — 법인 둘 이상·다층", () => {
  const MULTI: BoRoster = {
    shareholders: [ind("kim", "김일감", "self", 10), corp("a", "A", 30), corp("b", "B", 20), ind("etc", "기타", "other", 40)],
    intermediaryCorps: [
      { corpShareholderId: "a", stakeInBeneficiary: pct(30), owners: [{ individualId: "kim", ratio: pct(50) }], corpOwners: [{ corpId: "h", ratio: pct(50) }] },
      { corpShareholderId: "b", stakeInBeneficiary: pct(20), owners: [{ individualId: "kim", ratio: pct(25) }] },
      { corpShareholderId: "h", stakeInBeneficiary: { numer: 0, denom: 1 }, name: "H", owners: [{ individualId: "kim", ratio: pct(40) }] },
    ],
    doneeId: "kim",
  };

  it("F-20 ⓐ 2행 · ⓑ 1행 — 김일감 간접 = 30%×50% + 20%×25% + 30%×50%×40%", () => {
    const c = render1(MULTI);
    // ⓐ: A 30%×50%=15%, B 20%×25%=5% / ⓑ: H→A 30%×50%×40% = 6%
    expect(text(c, "bo102-a-0-ratio")).toBe("15%");
    expect(text(c, "bo102-a-1-ratio")).toBe("5%");
    expect(text(c, "bo102-b-0-ratio")).toBe("6%");
    expect(text(c, "bo102-b-0-stake")).toBe("50%");
    expect(text(c, "bo102-b-0-corp")).toContain("H");
    expect(text(c, "bo102-b-0-corp")).toContain("→ A");
    expect(text(c, "bo101-person-0-indirect")).toBe("26%");
    expect(text(c, "bo101-person-0-total")).toBe("36%");
    expect(text(c, "bo104-section")).toContain("부표 1·2·3");
    expect(c.querySelector('[data-testid="bo101-note-s2"]')).not.toBeNull();
  });
});
