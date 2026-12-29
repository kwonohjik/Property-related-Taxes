/**
 * 가업이 둘 이상이면 기업마다 판정한다 — 규모(상증법 §18의2①·상증령 §15①②), 대표이사 취임 요건과
 * 기회발전특구 면제(상증령 §15③2호라목·㉕ 후단 「개별 기업별로」), 중견기업 200% 배제(상증법 §18의2②).
 * 사후관리는 다루지 않는다.
 */
import { describe, expect, it } from "vitest";

import { buildBesshi1Data } from "@/lib/calc/deduction-besshi-data";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, FamilyBusinessInheritanceInput, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { FB_ADDITIONAL_MET } from "@/__tests__/_helpers/fb-additional-met";

const E = 100_000_000;
const A: Heir = { id: "A", relation: "child", name: "A", birthDate: "1980-01-01", isHeir: true };
const B: Heir = { id: "B", relation: "child", name: "B", birthDate: "1982-01-01", isHeir: true };

type Additional = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

const extra = (over: Partial<Additional> = {}): Additional => ({
  ...FB_ADDITIONAL_MET, operatingYears: 12, businessValue: 0, estateItemIds: ["창고"], label: "B가업",
  enterpriseSize: "sme", totalAssets: 1000 * E, averageRevenue3Y: 2000 * E, ...over,
});
const FB = (main: Partial<FamilyBusinessInheritanceInput> = {}, add: Partial<Additional> = {}): FamilyBusinessInheritanceInput => ({
  businessType: "individual", operatingYears: 30, enterpriseSize: "sme", totalAssets: 1000 * E, averageRevenue3Y: 2000 * E,
  isEligibleIndustry: true, decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
  heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
  // 대표이사 취임은 주 가업과 같은 값으로 둔다(따로 주면 그 값)
  heirId: "A", additionalFamilyBusinesses: [extra({ heirCEOWithinTwoYears: main.heirCEOWithinTwoYears ?? true, ...add })], ...main,
});
const asset = (id: string, value: number): EstateItem =>
  ({ id, category: "real_estate_building", name: id, marketValue: value, areaSqm: 1000, familyBusinessCategory: "business_real_estate" }) as EstateItem;
const cash = (value: number): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value }) as EstateItem;
const ITEMS = [asset("공장", 100 * E), asset("창고", 50 * E), cash(50 * E)];

function input(fb: FamilyBusinessInheritanceInput, death = "2026-06-01", items = ITEMS, heirs: Heir[] = [A]): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: death, estateItems: items, heirs, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, debtItems: [], preGiftsWithin10Years: [],
    deductionInput: { heirs, familyBusiness: fb },
    creditInput: { isFiledOnTime: true, priorGifts: [] },
  } as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof input>) => calcInheritanceTax(input(...args));
const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.familyBusinessDeduction, r.finalTax];
const detail = (r: ReturnType<typeof run>) => r.deductionDetail.familyBusinessDetail!;
const excluded = (r: ReturnType<typeof run>) => (detail(r).excludedBusinesses ?? []).map((b) => [b.label, b.reason]);

const SIZE = "enterprise_size_exceeded";
const CEO = "heir_ceo_not_scheduled";
const OVER = "medium_other_estate_exceeds_200pct";
const BOTH = [150 * E, 1_733_875_000];
const MAIN_ONLY = [100 * E, 4_158_875_000];
const ADD_ONLY = [50 * E, 6_583_875_000];
const NONE = [0, 9_008_875_000];

describe("㊷ 규모 — 기업마다", () => {
  const medium = { enterpriseSize: "medium" as const, averageRevenue3Y: 6000 * E };

  it("A0 둘 다 통과", () => {
    const r = run(FB());
    expect(pair(r)).toEqual(BOTH);
    expect(detail(r).excludedBusinesses).toBeUndefined();
  });

  it("A1 추가 가업(중견) 매출 6,000억 — 추가 가업만 빠진다", () => {
    const r = run(FB({}, medium));
    expect(pair(r)).toEqual(MAIN_ONLY);
    expect(excluded(r)).toEqual([["B가업", SIZE]]);
    expect(detail(r).excludedEstateItemIds).toEqual(["창고"]);
    expect(detail(r).multipleBusinessDetail!.lineItems).toHaveLength(1);
  });

  it("A1' 추가 가업(중소) 자산총액 5천억 — 빠진다", () => {
    expect(pair(run(FB({}, { totalAssets: 5000 * E })))).toEqual(MAIN_ONLY);
  });

  it("A2 주 가업 자산총액 6,000억 — 추가 가업이 공제를 잇는다", () => {
    const r = run(FB({ totalAssets: 6000 * E }));
    expect(pair(r)).toEqual(ADD_ONLY);
    expect(detail(r).eligible).toBe(true);
    expect(excluded(r)).toEqual([["주 가업", SIZE]]);
    expect(detail(r).operatingYears).toBe(12);
  });

  it("A3 둘 다 초과", () => {
    const r = run(FB({ totalAssets: 6000 * E }, { totalAssets: 6000 * E }));
    expect(pair(r)).toEqual(NONE);
    expect(detail(r).ineligibleReasons).toEqual([SIZE]);
  });
});

describe("㊶ 기회발전특구 — 기업마다", () => {
  const ofz = { isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true };
  const noCeo = { heirCEOWithinTwoYears: false };

  it("B1 주 가업만 특구 — 추가 가업은 대표이사 요건 미충족", () => {
    const r = run(FB({ ...noCeo, ...ofz }));
    expect(pair(r)).toEqual(MAIN_ONLY);
    expect(excluded(r)).toEqual([["B가업", CEO]]);
    expect(detail(r).ofzExemptionActive).toBe(true);
  });

  it("B2 추가 가업만 특구 — 주 가업이 빠진다", () => {
    const r = run(FB(noCeo, ofz));
    expect(pair(r)).toEqual(ADD_ONLY);
    expect(excluded(r)).toEqual([["주 가업", CEO]]);
    expect(detail(r).ofzExemptionActive).toBe(true);
  });

  it("B3 둘 다 특구", () => {
    expect(pair(run(FB({ ...noCeo, ...ofz }, ofz)))).toEqual(BOTH);
  });

  it("B4 2024.2.29. 전 상속에는 면제가 없다", () => {
    const r = run(FB({ ...noCeo, ...ofz }, ofz), "2024-02-28");
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    expect(detail(r).ineligibleReasons).toEqual([CEO]);
  });

  it("B5 대표이사 취임 — 특구 여부는 기업별 행에 남고 전체 표시는 아니다", () => {
    const r = run(FB(ofz));
    expect(pair(r)).toEqual(BOTH);
    expect(detail(r).multipleBusinessDetail!.lineItems.map((l) => [l.businessKey, l.ofzExempt])).toEqual([[0, true], [1, false]]);
    expect(detail(r).ofzExemptionActive).toBeUndefined();
  });

  it("배우자가 요건을 갖추면 어느 기업도 빠지지 않는다", () => {
    expect(pair(run(FB({ ...noCeo, spouseFulfillsRequirements: true })))).toEqual(BOTH);
  });
});

describe("㊼ 추가 가업의 요건 — 기업마다 확인 칸으로 판정", () => {
  const cases: [string, Partial<Additional>, string][] = [
    ["업종", { isEligibleIndustry: false }, "industry_not_eligible"],
    ["법인 지분", { businessType: "corporate" }, "decedent_majority_share_failed"],
    ["피상속인 재직", { decedentCEORequirementMet: false }, "decedent_ceo_requirement_failed"],
    ["상속인 2년 종사", { heirTwoYearEngagement: false }, "heir_engagement_short"],
    ["상속인 임원", { heirOfficerByFilingDeadline: false }, "heir_officer_not_appointed"],
  ];

  it.each(cases)("%s 칸을 끄면 추가 가업만 빠진다", (_name, add, reason) => {
    const r = run(FB({}, add));
    expect(pair(r)).toEqual(MAIN_ONLY);
    expect(excluded(r)).toEqual([["B가업", reason]]);
    expect(detail(r).excludedEstateItemIds).toEqual(["창고"]);
  });

  it("법인 지분 칸을 켜면 남는다", () => {
    expect(pair(run(FB({}, { businessType: "corporate", decedentMajorShareholdingMet: true })))).toEqual(BOTH);
  });

  it("65세 이전 사망이면 2년 종사 칸을 보지 않는다", () => {
    expect(pair(run(FB({ decedentEarlyDeath: true }, { heirTwoYearEngagement: false })))).toEqual(BOTH);
  });

  it("주 가업만 업종이 아니면 추가 가업이 공제를 잇는다", () => {
    const r = run(FB({ isEligibleIndustry: false }));
    expect(pair(r)).toEqual(ADD_ONLY);
    expect(excluded(r)).toEqual([["주 가업", "industry_not_eligible"]]);
  });

  it("별지 부표 1 주석 — 뺀 사유마다 문구가 있다", () => {
    const fb = FB({}, { isEligibleIndustry: false });
    const sheet = buildBesshi1Data(run(fb), ITEMS, fb, [A], undefined, undefined, "2026-06-01")!;
    expect(sheet.notes!.join("\n")).toContain("B가업 — 별표 업종이 아니라");
  });

  it("2017.2.7. 전 상속 — 업종 제외 사유가 계산 단계·부표 1 주석 모두 당시 문구", () => {
    const fb = FB({}, { isEligibleIndustry: false });
    const r = run(fb, "2016-06-01");
    const sheet = buildBesshi1Data(r, ITEMS, fb, [A], undefined, undefined, "2016-06-01")!;
    const step = detail(r).breakdown.map((s) => s.label).find((l) => l.startsWith("B가업"));
    expect(step).toContain("당시 업종 요건 미충족");
    expect(sheet.notes!.join("\n")).toContain("B가업 — 당시 업종 요건");
    expect(`${step}${sheet.notes!.join("")}`).not.toContain("별표");
  });

  it("⑫ — 확인 칸이 엔진에 닿는다", () => {
    const fb = FB({}, { businessType: "corporate", decedentMajorShareholdingMet: true });
    const parsed = inheritanceTaxInputSchema.safeParse(input(fb));
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(pair(calcInheritanceTax(parsed.data as InheritanceTaxInput))).toEqual(BOTH);
  });
});

describe("㊷ 200% 배제 — 중견기업 몫만", () => {
  const over = { heirOtherEstateValue: 10_000 * E };
  const m = { enterpriseSize: "medium" as const };
  const mixedNotice = (r: ReturnType<typeof run>) => (r.warnings ?? []).filter((w) => w.includes("중견기업 가업재산에만"));

  it("C1 주 중견 + 추가 중소 — 중소 가업은 남는다", () => {
    const r = run(FB({ ...m, ...over }));
    expect(pair(r)).toEqual(ADD_ONLY);
    expect(excluded(r)).toEqual([["주 가업", OVER]]);
    expect(mixedNotice(r)).toHaveLength(1);
    expect(mixedNotice(r)[0]).toContain("확인 필요");
  });

  it("C2 주 중소 + 추가 중견 — 추가 가업만 빠진다", () => {
    const r = run(FB(over, m));
    expect(pair(r)).toEqual(MAIN_ONLY);
    expect(excluded(r)).toEqual([["B가업", OVER]]);
    expect(detail(r).excludedEstateItemIds).toEqual(["창고"]);
    expect(detail(r).mediumGuard!.exceeded).toBe(true);
    expect(mixedNotice(r)).toHaveLength(1);
  });

  it("C3 둘 다 중견 — 전부 배제, 혼합 안내 없음", () => {
    const r = run(FB({ ...m, ...over }, m));
    expect(pair(r)).toEqual(NONE);
    expect(detail(r).ineligibleReasons).toEqual([OVER]);
    expect(mixedNotice(r)).toHaveLength(0);
  });

  it("2019.1.1. 전 상속은 판정하지 않는다", () => {
    const r = run(FB(over, m), "2018-06-01");
    expect(detail(r).mediumGuard).toBeUndefined();
    expect(detail(r).excludedBusinesses).toBeUndefined();
  });

  it("C4 공동 가업상속인 중 한 명만 초과 — 그 사람의 중견 몫만 뺀다", () => {
    const half = (i: EstateItem): EstateItem =>
      ({ ...i, heirAllocations: [{ heirId: "A", amount: i.marketValue! / 2 }, { heirId: "B", amount: i.marketValue! / 2 }] });
    const items = [half(asset("공장", 100 * E)), half(asset("창고", 50 * E)), half(cash(50 * E))];
    const fb = FB({ ...m, ...over, coHeirIds: ["B"] });
    const r = run(fb, "2026-06-01", items, [A, B]);
    // 중견(주) 100억 중 B의 50억 + 중소(추가) 50억 전부
    expect(r.deductionDetail.familyBusinessDeduction).toBe(100 * E);
    const lines = detail(r).multipleBusinessDetail!.lineItems;
    expect(lines.map((l) => [l.businessKey, l.value])).toEqual([[0, 50 * E], [1, 50 * E]]);
    expect(detail(r).mediumGuards!.map((g) => [g.heirId, g.exceeded, g.mediumValue])).toEqual([["A", true, 50 * E], ["B", false, 50 * E]]);
    // 별지 부표 1 — 중소 가업 재산은 두 사람 몫, 중견 가업 재산은 B 몫만
    const sheet = buildBesshi1Data(r, items, fb, [A, B], undefined, undefined, "2026-06-01")!;
    expect(sheet.assetRows.map((x) => [x.note, x.amount])).toEqual([["공장", 50 * E], ["창고", 50 * E]]);
    expect(sheet.heirName).toBe("A, B");
  });
});

describe("㊷ 200% 판정 — 대표로 고른 가업상속인에 따라 달라지지 않는다", () => {
  const to = (i: EstateItem, heirId: string): EstateItem => ({ ...i, heirAllocations: [{ heirId, amount: i.marketValue! }] });
  const items = [to(asset("공장", 500 * E), "A"), to(asset("창고", 300 * E), "A"), to(asset("점포", 1 * E), "B"), to(cash(1000 * E), "B")];
  const third = (over: Partial<Additional>) => extra({ estateItemIds: ["점포"], label: "C가업", ...over });
  const summary = (r: ReturnType<typeof run>) => ({
    pair: pair(r), cap: detail(r).appliedCap, excluded: excluded(r),
    lines: detail(r).multipleBusinessDetail!.lineItems.map((l) => [l.businessKey, l.value]),
  });
  const bothWays = (main: Partial<FamilyBusinessInheritanceInput>) =>
    [["A", "B"], ["B", "A"]].map(([heirId, co]) => summary(run(FB({ ...main, heirId, coHeirIds: [co] }), "2026-06-01", items, [A, B])));

  it("추가 중견 가업을 B만 받고 B만 초과", () => {
    const [a, b] = bothWays({
      operatingYears: 20,
      additionalFamilyBusinesses: [extra(), third({ operatingYears: 40, enterpriseSize: "medium", averageRevenue3Y: 3000 * E })],
    });
    expect(a).toEqual(b);
    expect(a.pair[0]).toBe(400 * E);
    expect(a.cap).toBe(400 * E);
    expect(a.excluded).toEqual([["C가업", OVER]]);
  });

  it("주 가업이 중견(40년)이고 B만 받으며 B만 초과", () => {
    // 주 가업 = 연결하지 않은 「점포」(B), 추가 가업 = 「공장」(A)·「창고」(A)
    const [a, b] = bothWays({
      operatingYears: 40, enterpriseSize: "medium", averageRevenue3Y: 3000 * E,
      additionalFamilyBusinesses: [extra({ estateItemIds: ["공장"], operatingYears: 20 }), third({ estateItemIds: ["창고"] })],
    });
    expect(a).toEqual(b);
    expect(a.pair[0]).toBe(400 * E);
    expect(a.excluded).toEqual([["주 가업", OVER]]);
  });
});

describe("㊷ 200% 판정 — 혼합 안내와 별지", () => {
  const medium = { enterpriseSize: "medium" as const };

  it("초과가 없으면 「배제를 적용했다」고 적지 않는다", () => {
    const r = run(FB(medium));
    expect(pair(r)).toEqual(BOTH);
    expect(detail(r).mediumGuard!.exceeded).toBe(false);
    const notice = (r.warnings ?? []).filter((w) => w.includes("두 가업의 재산을 모두"));
    expect(notice).toHaveLength(1);
    expect(notice[0]).toContain("확인 필요");
    expect(notice[0]).not.toContain("적용했고");
  });

  it("금액만 넣은 추가 가업이 초과자 몫이라 0원이면 「신고액에 넣었다」고 적지 않는다", () => {
    const half = { ...asset("공장", 100 * E), heirAllocations: [{ heirId: "A", amount: 50 * E }, { heirId: "B", amount: 50 * E }] } as EstateItem;
    const rest = { ...cash(50 * E), heirAllocations: [{ heirId: "A", amount: 50 * E }] } as EstateItem;
    const fb = FB({ ...medium, coHeirIds: ["B"], heirOtherEstateValue: 10_000 * E }, { ...medium, estateItemIds: [], businessValue: 40 * E });
    const i = input(fb, "2026-06-01", [half, rest], [A, B]);
    i.deductionInput.familyBusinessValue = 100 * E;
    const r = calcInheritanceTax(i);
    expect(detail(r).multipleBusinessDetail!.lineItems.map((l) => [l.businessKey, l.value])).toEqual([[0, 50 * E], [1, 0]]);
    const notes = buildBesshi1Data(r, i.estateItems, fb, [A, B], undefined, undefined, "2026-06-01")!.notes!.join("\n");
    expect(notes).toContain("B가업 4,000,000,000원은 금액만 입력해 행이 없습니다");
    expect(notes).toContain("신고액에 넣지 않았습니다");
    expect(notes).not.toContain("이 금액까지 넣어");
  });
});

describe("기업별 사유로 전체가 불충족인 중견기업 — 200% 판정도 함께 보인다", () => {
  const single = (over: Partial<FamilyBusinessInheritanceInput>) =>
    FB({ enterpriseSize: "medium", heirOtherEstateValue: 10_000 * E, additionalFamilyBusinesses: [], ...over });

  it("대표이사 취임 요건 미충족 + 200% 초과", () => {
    const r = run(single({ heirCEOWithinTwoYears: false }), "2019-01-01");
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    expect(detail(r).ineligibleReasons).toEqual([CEO, OVER]);
    expect(detail(r).mediumGuard!.exceeded).toBe(true);
    expect(detail(r).excludedBusinesses).toBeUndefined();
  });

  it("매출 요건 초과 + 200% 초과", () => {
    const r = run(single({ averageRevenue3Y: 6000 * E }));
    expect(detail(r).ineligibleReasons).toEqual([SIZE, OVER]);
  });

  it("추가 가업이 대신하면 빠진 주 가업에는 200%를 보지 않는다", () => {
    const r = run(FB({ enterpriseSize: "medium", averageRevenue3Y: 6000 * E, heirOtherEstateValue: 10_000 * E }));
    expect(pair(r)).toEqual(ADD_ONLY);
    expect(detail(r).mediumGuard).toBeUndefined();
  });
});

describe("별지 부표 1 — 뺀 가업", () => {
  it("추가 가업이 빠지면 그 재산과 금액을 적지 않는다", () => {
    const fb = FB({}, { enterpriseSize: "medium", averageRevenue3Y: 6000 * E });
    const sheet = buildBesshi1Data(run(fb), ITEMS, fb, [A], undefined, undefined, "2026-06-01")!;
    expect(sheet.assetRows.map((x) => x.note)).toEqual(["공장"]);
    expect(sheet.notes!.join("\n")).toContain("B가업 — 기업 규모 요건");
  });

  it("금액만 넣은 추가 가업이 빠지면 「신고액에 넣었다」 주석을 적지 않는다", () => {
    const fb = FB({}, { estateItemIds: [], businessValue: 70 * E, totalAssets: 6000 * E });
    const i = input(fb);
    i.deductionInput.familyBusinessValue = 100 * E;
    const sheet = buildBesshi1Data(calcInheritanceTax(i), ITEMS, fb, [A], undefined, undefined, "2026-06-01")!;
    expect(sheet.notes!.join("\n")).not.toContain("금액만 입력해");
  });

  it("주 가업이 빠지면 대신한 중견 가업의 매출을 적는다", () => {
    const fb = FB({ totalAssets: 6000 * E }, { enterpriseSize: "medium", averageRevenue3Y: 1234 * E });
    const sheet = buildBesshi1Data(run(fb), ITEMS, fb, [A], undefined, undefined, "2026-06-01")!;
    expect(sheet.avgRevenue3Y).toBe(1234 * E);
    expect(sheet.isMedium).toBe(true);
    expect(sheet.assetRows.map((x) => x.note)).toEqual(["창고"]);
  });
});

describe("⑫ — 새 칸이 살아남아 엔진에 닿는다", () => {
  it("추가 가업의 규모·매출·특구 칸", () => {
    const fb = FB(
      { heirCEOWithinTwoYears: false, isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true },
      { enterpriseSize: "medium", averageRevenue3Y: 2000 * E, priorYearRevenue: 7 * E, isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true },
    );
    const parsed = inheritanceTaxInputSchema.safeParse(input(fb));
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(parsed.data!.deductionInput.familyBusiness!.additionalFamilyBusinesses![0]).toMatchObject({
      totalAssets: 1000 * E, averageRevenue3Y: 2000 * E, priorYearRevenue: 7 * E,
      isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true,
    });
    expect(pair(calcInheritanceTax(parsed.data as InheritanceTaxInput))).toEqual(BOTH);
  });
});

describe("옛 저장 이력 — 추가 가업의 새 칸이 없다", () => {
  const legacy = (fb: FamilyBusinessInheritanceInput): FamilyBusinessInheritanceInput => ({
    ...fb,
    additionalFamilyBusinesses: [{ operatingYears: 12, businessValue: 0, estateItemIds: ["창고"], label: "B가업" }],
  });

  it("다시 계산하면 추가 가업의 규모를 묻는다 — 기본값으로 판정하지 않는다", () => {
    const i = input(legacy(FB()));
    expect(validateInheritanceTaxInput(i)).toContain("B가업 — 개인사업인지 법인인지");
    expect(inheritanceTaxInputSchema.safeParse(i).success).toBe(false);
  });

  it("특구 칸이 없으면 면제하지 않는다 — 규모를 채운 뒤 추가 가업은 대표이사 요건으로 빠진다", () => {
    const old = FB({ heirCEOWithinTwoYears: false, isInOpportunityDevelopmentZone: true, ofzWorkforceRatio50PlusMet: true });
    expect(excluded(run(old))).toEqual([["B가업", CEO]]);
  });

  it("저장된 2016년 결과(뺀 순번 없음)를 다시 그려도 뺀 가업의 금액 주석을 적지 않는다", () => {
    const fb = FB(
      { enterpriseSize: "sme", heirCEOAppointDate: "2017-01-01" },
      { estateItemIds: [], businessValue: 70 * E, enterpriseSize: "medium", priorYearRevenue: 2000 * E },
    );
    const i = input(fb, "2016-06-01");
    i.deductionInput.familyBusinessValue = 100 * E;
    const r = calcInheritanceTax(i);
    delete detail(r).excludedBusinessKeys;
    const sheet = buildBesshi1Data(r, ITEMS, fb, [A], undefined, undefined, "2016-06-01")!;
    expect(sheet.notes!.join("\n")).toContain("B가업 — 「규모의 확대 등");
    expect(sheet.notes!.join("\n")).not.toContain("금액만 입력해");
  });
});
