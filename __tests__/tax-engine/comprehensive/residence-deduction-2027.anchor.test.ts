/**
 * 2027 귀속 납세의무 기준(§7①)·거주별 기본공제(§8①②) anchor — 법률 제22153호.
 *
 * 세액 기대값은 docs/00-pm/comprehensive-2027-amendment.plan.md §7.1의 손계산(엔진과 따로 짠 스크립트, 독립 검토자가 재계산).
 * 재산세 비율은 현행 시행령 본칙 60%, 공정시장가액비율 70%. 세액공제(§9⑤⑧⑨)는 one-house-credit-2027.anchor.test.ts가 고정하므로 여기서는 세액공제 없는 사례만 쓴다.
 */
import { describe, it, expect } from "vitest";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import type { ComprehensiveProperty, ComprehensiveTaxInput, ResidenceStatus } from "@/lib/tax-engine/types/comprehensive.types";

const EOK = 100_000_000;
const h = (id: string, eok: number, residenceStatus?: ResidenceStatus, over: Partial<ComprehensiveProperty> = {}): ComprehensiveProperty => ({
  propertyId: id,
  assessedValue: Math.round(eok * EOK),
  residenceStatus,
  ...over,
});
const run = (properties: ComprehensiveProperty[], over: Partial<ComprehensiveTaxInput> = {}) =>
  calculateComprehensiveTax({ assessmentYear: 2027, isOneHouseOwner: false, properties, ...over });
/** 요건을 모두 갖춘 기숙사(시행령 §4①2호) — 합산배제 성립용 */
const excluded = (id: string, eok: number) =>
  h(id, eok, undefined, {
    exclusionType: "dormitory",
    area: 80,
    location: "non_metro",
    otherInfo: { section4Facts: { dorm: true } },
  });

describe("1세대 1주택 (§7①1호·§8①1호)", () => {
  const one = (eok: number, s: ResidenceStatus) => run([h("a", eok, s)], { isOneHouseOwner: true });
  it("거주 14억 / 비거주 12억 공제", () => {
    expect(one(30, "resident").basicDeduction).toBe(14 * EOK);
    expect(one(30, "non_resident").basicDeduction).toBe(12 * EOK);
  });
  it("비거주여도 14억까지는 과세하지 않는다 — 13억·14억 0원", () => {
    for (const v of [13, 14]) {
      const r = one(v, "non_resident");
      expect(r.isSubjectToHousingTax).toBe(false);
      expect(r.taxBase).toBe(0);
      expect(r.totalHousingTax).toBe(0);
      expect(r.warnings.join()).toContain("납세의무 기준 14억원 이하");
    }
  });
  it("비거주 14억 100만 → 438,984 (공제는 12억)", () => {
    const r = one(14.01, "non_resident");
    expect(r.taxBase).toBe(140_700_000);
    expect(r.totalHousingTax).toBe(438_984);
  });
  it("거주 14억 100만 → 과세표준 70만", () => {
    expect(one(14.01, "resident").taxBase).toBe(700_000);
  });
});

describe("그 밖의 개인 (§7①3호·§8①4호 — 4억 + 5억 × 거주주택가액 ÷ 합계액)", () => {
  it("10억+10억 한 채 거주 → 공제 6.5억, 7,391,576", () => {
    const r = run([h("a", 10, "resident"), h("b", 10, "non_resident")]);
    expect(r.basicDeduction).toBe(650_000_000);
    expect(r.totalHousingTax).toBe(7_391_576);
    expect(r.housingDeduction2027).toMatchObject({ kind: "general", residenceHouseValue: 10 * EOK, totalHouseValue: 20 * EOK });
  });
  it("10억+10억 비거주 → 공제 4억, 9,693,721", () => {
    const r = run([h("a", 10, "non_resident"), h("b", 10, "non_resident")]);
    expect(r.basicDeduction).toBe(400_000_000);
    expect(r.totalHousingTax).toBe(9_693_721);
  });
  it("10억 3채 한 채 거주 → 공제 566,666,666 (원 미만 버림)", () => {
    expect(run([h("a", 10, "resident"), h("b", 10, "non_resident"), h("c", 10, "non_resident")]).basicDeduction).toBe(566_666_666);
  });
  it("5억+4억 = 9억은 0원, 100만원 넘으면 1,572,375", () => {
    expect(run([h("a", 5, "non_resident"), h("b", 4, "non_resident")]).totalHousingTax).toBe(0);
    expect(run([h("a", 5, "non_resident"), h("b", 4.01, "non_resident")]).totalHousingTax).toBe(1_572_375);
  });
  it("지분·감면을 반영한 공시가격으로 비율을 낸다", () => {
    // 거주 10억×50% = 5억, 비거주 10억 → 4억 + 5억 × 5/15 = 566,666,666
    const r = run([h("a", 10, "resident", { ownershipRatio: 0.5 }), h("b", 10, "non_resident")]);
    expect(r.basicDeduction).toBe(566_666_666);
  });
});

describe("부부 공동명의 1주택 각자 납부 (§8①2호)", () => {
  const each = (eok: number, s: ResidenceStatus) => run([h("a", eok, s, { ownershipRatio: 0.5 })], { isSpouseJointSeparate: true });
  it("거주 9억 / 비거주 6억", () => {
    expect(each(24, "resident").basicDeduction).toBe(9 * EOK);
    expect(each(24, "non_resident").basicDeduction).toBe(6 * EOK);
  });
  it("24억·50%·비거주 → 한 사람 1,429,056 (부부 합계 2,858,112)", () => {
    expect(each(24, "non_resident").totalHousingTax).toBe(1_429_056);
  });
  it("지분 상당 9억까지 0원: 18억 → 0, 18억 200만 → 532,646", () => {
    expect(each(18, "non_resident").totalHousingTax).toBe(0);
    expect(each(18.02, "non_resident").totalHousingTax).toBe(532_646);
  });
});

describe("부부 공동명의 특례 (§10의2)·§8⑤ 의제", () => {
  it("특례는 거주 14억·비거주 12억이고 납세의무 기준을 적용하지 않는다", () => {
    const r = run([h("a", 24, "non_resident")], { isJointOwnershipSpecialCase: true });
    expect(r.basicDeduction).toBe(12 * EOK);
    expect(r.totalHousingTax).toBe(5_644_800); // 과세표준 8.4억, 세액공제 없음
    expect(r.housingDeduction2027?.threshold).toBeNull();
    expect(r.warnings.join()).toContain("§10의2②");
  });
  it("의제: 12억 거주 + 3억 일시적 2주택 → 공제 14억, 248,946", () => {
    const r = run([h("a", 12, "resident"), h("b", 3, "non_resident", { section8para4Type: "temporary_two_house" })]);
    expect(r.basicDeduction).toBe(14 * EOK);
    expect(r.totalHousingTax).toBe(248_946);
  });
  it("같은 주택을 의제 없이 → 공제 8억, 2,198,618", () => {
    const r = run([h("a", 12, "resident"), h("b", 3, "non_resident")]);
    expect(r.basicDeduction).toBe(8 * EOK);
    expect(r.totalHousingTax).toBe(2_198_618);
  });
  it("특례주택 거주는 일시적 2주택 신규주택만 거주로 본다", () => {
    const f = (type: "temporary_two_house" | "inherited_house") =>
      run([h("a", 12, "non_resident"), h("b", 3, "resident", { section8para4Type: type })]).basicDeduction;
    expect(f("temporary_two_house")).toBe(14 * EOK);
    expect(f("inherited_house")).toBe(12 * EOK);
  });
  it("의제자는 9억 기준으로 과세하고, 14억 기준이면 0원임을 함께 낸다", () => {
    const r = run([h("a", 10, "non_resident"), h("b", 3, "non_resident", { section8para4Type: "inherited_house" })]);
    expect(r.housingDeduction2027?.threshold).toBe(9 * EOK);
    expect(r.taxBase).toBe(70_000_000); // (13억 − 12억) × 70%
    expect(r.alternativeHousingOutcomes).toEqual([{ id: "deemed_one_house_threshold", totalHousingTax: 0 }]);
  });
});

describe("합산배제 주택과 납세의무 기준 (Q-3 — 기준 합산에는 넣고 과세표준에서는 뺀다)", () => {
  it("과세 8억 비거주 + 배제 3억 = 11억 > 9억 → 873,600, 배제분을 세지 않으면 0원", () => {
    const r = run([h("a", 8, "non_resident"), excluded("x", 3)]);
    expect(r.aggregationExclusion.excludedCount).toBe(1);
    expect(r.housingDeduction2027?.thresholdValue).toBe(11 * EOK);
    expect(r.totalHousingTax).toBe(873_600);
    expect(r.alternativeHousingOutcomes).toEqual([{ id: "excluded_houses_not_counted", totalHousingTax: 0 }]);
  });
  it("합계가 9억 이하이면 배제분을 넣어도 0원 · 비율 분모에는 배제분을 넣지 않는다", () => {
    expect(run([h("a", 8, "non_resident"), excluded("x", 1)]).totalHousingTax).toBe(0);
    expect(run([h("a", 20, "resident"), excluded("x", 5)]).basicDeduction).toBe(9 * EOK);
  });
  it("배제된 주택의 거주 여부는 공제·고지에 쓰지 않는다", () => {
    const r = run([h("a", 20, "non_resident"), { ...excluded("x", 5), residenceStatus: "unavoidable" }]);
    expect(r.basicDeduction).toBe(4 * EOK);
    expect(r.alternativeHousingOutcomes).toBeUndefined();
  });
});

describe("법인·부득이한 사유·미입력", () => {
  it("법인은 거주와 무관: 일반법인 0원, 공공주택사업자 9억", () => {
    const corp = (t: ComprehensiveTaxInput["corporateHousingType"]) =>
      run([h("a", 10, "resident")], { taxpayerType: "corporate", corporateHousingType: t });
    expect(corp("general_corp").basicDeduction).toBe(0);
    expect(corp("public_housing_operator").basicDeduction).toBe(9 * EOK);
  });
  it("부득이한 사유는 비거주로 계산하고 거주로 인정될 때의 세액을 함께 낸다", () => {
    const r = run([h("a", 10, "unavoidable"), h("b", 10, "non_resident")]);
    expect(r.totalHousingTax).toBe(9_693_721);
    expect(r.alternativeHousingOutcomes).toEqual([{ id: "unavoidable_as_resident", totalHousingTax: 7_391_576 }]);
    expect(r.warnings.join()).toContain("총 4회");
  });
  it("미입력은 비거주로 계산하고 알린다", () => {
    const r = run([h("a", 10), h("b", 10)]);
    expect(r.basicDeduction).toBe(4 * EOK);
    expect(r.warnings.join()).toContain("거주 여부를 입력하지 않은 주택");
  });
});

describe("2026까지는 그대로", () => {
  it("거주 여부를 보내도 공제·세액이 바뀌지 않는다", () => {
    const at = (s?: ResidenceStatus) => run([h("a", 10, s), h("b", 10, s)], { assessmentYear: 2026, isSpouseJointSeparate: true });
    expect(at("resident")).toEqual(at(undefined));
    expect(at("resident").basicDeduction).toBe(9 * EOK);
    expect(at("resident").housingDeduction2027).toBeUndefined();
  });
});
