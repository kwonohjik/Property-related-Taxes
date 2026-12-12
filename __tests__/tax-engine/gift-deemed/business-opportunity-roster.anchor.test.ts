/**
 * §45의4 주주 명부 — 비율 계산(별지 제10호의4서식 부표1·2).
 * 국세청 「2026년 일감몰아주기·일감떼어주기 증여세 신고안내」 사례 1: 수혜법인 ㈜정동진 — 김일감 직접 40% · 정배우 직접 30%
 * · ㈜반포 10%(김일감·정배우가 각 40% 보유 → 간접 각 4%) · 그 밖 20%. 수증자 김일감 44%(직접 40 + 간접 4), 지배주주등 78%.
 */
import { describe, expect, it } from "vitest";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { analyzeBoRoster, boRosterIssue } from "@/lib/tax-engine/gift-deemed/business-opportunity-roster";
import type { BoRoster, BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";

const pct = (p: number) => ({ numer: p, denom: 100 });
/** 엔진이 돌려주는 약분 분수 */
const red = (n: number, d: number) => ({ numer: n, denom: d });
type Sh = BoRoster["shareholders"][number];
const ind = (id: string, name: string, relation: Sh["relation"], direct: number): Sh => ({ id, name, relation, directRatio: pct(direct), isCorporate: false });
const corp = (id: string, name: string, direct: number): Sh => ({ id, name, relation: "other", directRatio: pct(direct), isCorporate: true });

const CASE1: BoRoster = {
  shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 30), corp("banpo", "㈜반포", 10), ind("etc", "기타", "other", 20)],
  intermediaryCorps: [
    {
      corpShareholderId: "banpo",
      stakeInBeneficiary: pct(10),
      owners: [
        { individualId: "kim", ratio: pct(40) },
        { individualId: "jung", ratio: pct(40) },
      ],
    },
  ],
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

describe("사례 1 — 명부에서 비율 계산", () => {
  it("김일감 직접 40 + 간접 4 = 44, 정배우 34, 지배주주등 78", () => {
    const r = analyzeBoRoster(CASE1);
    expect(r.doneeRatio).toEqual(red(11, 25));
    expect(r.doneeIndirectRatio).toEqual(red(1, 25));
    expect(r.groupRatio).toEqual(red(39, 50));
    expect(r.echo.persons.map((p) => [p.name, p.total])).toEqual([
      ["김일감", red(11, 25)],
      ["정배우", red(17, 50)],
    ]);
    expect(r.echo.holders.find((h) => h.isMax)?.name).toBe("김일감");
  });

  it("명부 입력과 직접 비율 입력은 세액까지 같다 (책자 ㉑ 2,742,000,000 · ㉗ 2,536,350,000)", () => {
    const viaRoster = calcBusinessOpportunityGift({ ...BASE, roster: CASE1 });
    const direct = calcBusinessOpportunityGift({ ...BASE, doneeRatio: pct(44), groupRatio: pct(78), doneeIndirectRatio: pct(4) });
    expect(viaRoster.deemedGiftValue).toBe(2_536_350_000);
    expect(viaRoster.deemedGiftValue).toBe(direct.deemedGiftValue);
    expect(viaRoster.businessOpportunityDetail?.form?.doneeRatio).toEqual(red(11, 25));
    expect(viaRoster.businessOpportunityDetail?.form?.roster?.group).toEqual({ numer: 39, denom: 50 });
  });

  it("직접 입력한 비율은 명부가 있으면 무시한다", () => {
    const r = calcBusinessOpportunityGift({ ...BASE, doneeRatio: pct(99), groupRatio: pct(99), roster: CASE1 });
    expect(r.deemedGiftValue).toBe(2_536_350_000);
  });

  it("부표2 출자관계 — 김일감·정배우 각 ㈜반포 경유 4%", () => {
    const { paths } = analyzeBoRoster(CASE1).echo;
    expect(paths.map((p) => [p.personName, p.chain.map((c) => c.name), p.personStake, p.ratio])).toEqual([
      ["김일감", ["㈜반포"], red(2, 5), red(1, 25)],
      ["정배우", ["㈜반포"], red(2, 5), red(1, 25)],
    ]);
  });
});

describe("지배주주등 범위", () => {
  it("해당 없음 개인은 합계에서 빠진다 — 친족을 other로 바꾸면 합계가 줄고 30% 미만이면 과세 제외", () => {
    const roster: BoRoster = {
      ...CASE1,
      shareholders: CASE1.shareholders.map((s) => (s.id === "jung" ? { ...s, relation: "other" as const } : s)),
    };
    const r = analyzeBoRoster(roster);
    expect(r.groupRatio).toEqual(red(11, 25));
    const low = calcBusinessOpportunityGift({ ...BASE, roster: { ...roster, shareholders: roster.shareholders.map((s) => (s.id === "kim" ? { ...s, directRatio: pct(20) } : s)) } });
    expect(low.applied).toBe(false);
  });

  it("법인을 두 단계 경유한 간접보유 — 각 단계 곱(영 §34의3②)", () => {
    const roster: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 10), corp("a", "A", 50), ind("etc", "기타", "other", 40)],
      intermediaryCorps: [
        { corpShareholderId: "a", stakeInBeneficiary: pct(50), owners: [], corpOwners: [{ corpId: "b", ratio: pct(50) }] },
        { corpShareholderId: "b", stakeInBeneficiary: { numer: 0, denom: 1 }, name: "B", owners: [{ individualId: "kim", ratio: pct(80) }] },
      ],
      doneeId: "kim",
    };
    // 김일감: 직접 10 + B 80% × A 50% × 수혜법인 50% = 20 → 30
    expect(boRosterIssue(roster)).toBeNull();
    const r = analyzeBoRoster(roster);
    expect(r.doneeRatio).toEqual(red(3, 10));
    expect(r.doneeIndirectRatio).toEqual(red(1, 5));
    expect(r.echo.paths[0].chain.map((c) => c.name)).toEqual(["B", "A"]);
    expect(r.echo.paths[0].chain.map((c) => c.stakeInNext)).toEqual([red(1, 2), red(1, 2)]);
  });

  it("같은 개인이 법인 둘을 경유하면 두 출자관계를 합한다", () => {
    const roster: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 20), corp("a", "A", 20), corp("b", "B", 20), ind("etc", "기타", "other", 40)],
      intermediaryCorps: [
        { corpShareholderId: "a", stakeInBeneficiary: pct(20), owners: [{ individualId: "kim", ratio: pct(50) }] },
        { corpShareholderId: "b", stakeInBeneficiary: pct(20), owners: [{ individualId: "kim", ratio: pct(25) }] },
      ],
      doneeId: "kim",
    };
    // 직접 20 + A 50%×20% = 10 + B 25%×20% = 5 → 35
    expect(analyzeBoRoster(roster).doneeRatio).toEqual({ numer: 7, denom: 20 });
  });
});

describe("지배주주 판정(영 §34의3①) — 확인용", () => {
  it("최대주주가 개인이면 그 개인 — 입력한 본인과 다르면 확인 필요 안내", () => {
    const roster: BoRoster = {
      ...CASE1,
      shareholders: CASE1.shareholders.map((s) => (s.id === "kim" ? { ...s, relation: "relative" as const } : s.id === "jung" ? { ...s, relation: "self" as const } : s)),
    };
    const { echo } = analyzeBoRoster(roster);
    expect(echo.statuteControllerId).toBe("kim");
    expect(echo.controllerNotice).toContain("확인 필요");
  });

  it("입력한 본인과 같으면 안내가 없다", () => {
    expect(analyzeBoRoster(CASE1).echo.controllerNotice).toBeUndefined();
  });

  it("최대주주가 법인이면 그 법인을 거쳐 가진 개인 중 직·간접 합이 가장 큰 개인", () => {
    const roster: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 10), ind("jung", "정배우", "relative", 5), corp("banpo", "㈜반포", 50), ind("etc", "기타", "other", 35)],
      intermediaryCorps: [
        { corpShareholderId: "banpo", stakeInBeneficiary: pct(50), owners: [{ individualId: "kim", ratio: pct(60) }, { individualId: "jung", ratio: pct(40) }] },
      ],
      doneeId: "kim",
    };
    expect(analyzeBoRoster(roster).echo.statuteControllerId).toBe("kim");
  });

  it("최대 직접보유가 동률이면 판정하지 않는다", () => {
    const roster: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 40), ind("etc", "기타", "other", 20)],
      intermediaryCorps: [],
      doneeId: "kim",
    };
    expect(analyzeBoRoster(roster).echo.statuteControllerId).toBeUndefined();
  });
});

describe("명부 오류 — ⑧·⑫ 공용 판정", () => {
  it.each([
    ["주주 없음", { ...CASE1, shareholders: [], intermediaryCorps: [] }, "주주를 입력"],
    ["본인 0명", { ...CASE1, shareholders: CASE1.shareholders.map((s) => (s.id === "kim" ? { ...s, relation: "relative" as const } : s)) }, "지배주주(본인)"],
    ["본인 2명", { ...CASE1, shareholders: CASE1.shareholders.map((s) => (s.id === "jung" ? { ...s, relation: "self" as const } : s)) }, "지배주주(본인)"],
    ["수증자 미선택", { ...CASE1, doneeId: "" }, "수증자"],
    ["수증자가 해당 없음", { ...CASE1, doneeId: "etc" }, "지배주주 또는 친족"],
    ["직접지분 합계 100% 초과", { ...CASE1, shareholders: CASE1.shareholders.map((s) => (s.id === "etc" ? { ...s, directRatio: pct(60) } : s)) }, "100%를 넘습니다"],
    ["법인 지분이 노드와 다름", { ...CASE1, intermediaryCorps: [{ ...CASE1.intermediaryCorps[0], stakeInBeneficiary: pct(5) }] }, "같아야 합니다"],
    ["소유주가 법인", { ...CASE1, intermediaryCorps: [{ ...CASE1.intermediaryCorps[0], owners: [{ individualId: "banpo", ratio: pct(40) }] }] }, "개인 주주가 아닙니다"],
  ])("%s", (_name, roster, text) => {
    expect(boRosterIssue(roster as BoRoster)).toContain(text);
  });

  it("엔진은 오류 명부를 던진다", () => {
    expect(() => calcBusinessOpportunityGift({ ...BASE, roster: { ...CASE1, doneeId: "" } })).toThrow("주주 명부");
  });

  it("정상 명부는 오류가 없다", () => {
    expect(boRosterIssue(CASE1)).toBeNull();
  });
});
