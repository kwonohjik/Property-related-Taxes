/**
 * 배부표 ⑮ 합계 = 결정세액 (결정세액은 수정 전 값 그대로).
 *   - 상증령 §3① 비율(1호 나목·2호 분모)이 0 이하라 나누지 못하던 산출세액 → 받은 순재산 비율(사용자 결정 2027-01-01)
 *   - ⑬ 합계가 음수이던 구성 → 0
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";

const DEATH = "2026-06-01";
const child = (id = "a") => ({ id, relation: "child", name: `자녀${id}`, birthDate: "1975-01-01" });
const dil = { id: "dil", relation: "other", name: "며느리", isHeir: false, birthDate: "1980-01-01" };
const grandson = { id: "gk", relation: "legatee", name: "손자", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "1990-01-01" };
const legatee = { id: "leg", relation: "legatee", name: "수유자", isHeir: false, birthDate: "1980-01-01", legateeKinship: "none" };
const corp = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: [] };
const cash = (v: number, to?: string) => ({
  id: "x", category: "cash", name: "현금", marketValue: v,
  ...(to ? { heirAllocations: [{ heirId: to, amount: v }] } : {}),
});
const land = (v: number) => ({ id: "l", category: "real_estate_land", name: "토지", appraisedValue: v, marketValue: 0 });
const heritage = (v: number) => ({ id: "h", category: "other", name: "문화유산", marketValue: v, culturalHeritageType: "heritage_data" });
const gift = (doneeId: string | null, amount: number, paid: number, extra: Record<string, unknown> = {}) => ({
  giftDate: "2023-01-01", giftAmount: amount, giftTaxPaid: paid, computedTax: paid,
  ...(doneeId
    ? { doneeId, isHeir: /^(a|b)$/.test(doneeId), beneficiaryType: /^(a|b)$/.test(doneeId) ? "heir" : "legatee" }
    : { isHeir: false, beneficiaryType: "legatee", manualDoneeName: "지인", doneeRelation: "none", doneeWasMinorAtGift: false }),
  ...extra,
});
const corpGift = (amount: number, tax: number) => ({
  giftDate: "2024-01-01", doneeId: "corp", beneficiaryType: "corporate", isHeir: false,
  giftAmount: amount, giftTaxPaid: 0, corporateGiftComputedTax: tax, computedTax: tax, giftTaxBase: amount,
});

interface Case {
  heirs: unknown[];
  items: unknown[];
  gifts: unknown[];
  debts?: number;
  appraisalFee?: number;
}

function run(c: Case) {
  const input = {
    decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: c.debts ?? 0,
    heirs: c.heirs, estateItems: c.items, preGiftsWithin10Years: c.gifts,
    deductionInput: { heirs: c.heirs, deathDate: DEATH },
    creditInput: { priorGifts: c.gifts, isFiledOnTime: true },
    ...(c.appraisalFee ? { appraisalFee: { realEstateAppraisalFee: c.appraisalFee } } : {}),
  } as unknown as Parameters<typeof calcInheritanceTax>[0];
  const result = calcInheritanceTax(input);
  const alloc = result.heirAllocationResult!;
  const payers = Object.values(alloc.perHeir).filter((h) => h.isTaxPayer !== false);
  const table = buildSummaryTable(result, c.heirs as Parameters<typeof buildSummaryTable>[1]);
  return {
    result, alloc,
    sum15: payers.reduce((s, h) => s + h.finalTax, 0),
    notes: buildAllocationNotices(table, result.finalTax).map((n) => n.key),
    gapWarnings: result.warnings.filter((w) => w.includes("⑮")),
  };
}

describe("비율이 0 이하라 못 나누던 산출세액 — 받은 순재산 비율로 배부", () => {
  it.each<[string, Case, number]>([
    ["2호 분모 ≤ 0 — 며느리 증여가 과세표준 이상", { heirs: [child(), dil], items: [cash(300e6)], gifts: [gift("dil", 400e6, 65_960_000)] }, 1_978_800],
    ["2호 분모 ≤ 0 — 카드 없는 수증자", { heirs: [child()], items: [cash(300e6)], gifts: [gift(null, 400e6, 0)] }, 67_900_000],
    ["2호 분모 ≤ 0 — 수유자 + 영리법인 사전증여", { heirs: [legatee, corp], items: [cash(50e6, "leg")], gifts: [corpGift(100e6, 10e6)] }, 4_365_000], // 한 명뿐인 수유자가 최소 장례비 500만원을 맡아 §24 한도가 그만큼 커진다
    ["1호 나목 ≤ 0 — 채무 > 상속재산(손자 수유)", { heirs: [child(), grandson], items: [cash(50e6, "gk")], gifts: [gift("gk", 10e6, 0)], debts: 600e6 }, 1_261_000], // 손자뿐이면 채무를 손자가 맡아 결정세액이 0원이다
    ["문화유산 징수유예만 있고 경고가 없던 구성", { heirs: [child()], items: [heritage(50e6)], gifts: [gift(null, 500e6, 88e6)] }, 2_000_000],
  ])("%s", (_label, c, finalTax) => {
    const r = run(c);
    expect(r.result.finalTax).toBe(finalTax);
    expect(r.sum15).toBe(finalTax);
    expect(r.alloc.unratedTax).toBeDefined();
    expect(r.notes).toContain("unrated-tax-by-received-note");
    expect(r.notes).not.toContain("unallocatable-computed-tax-note");
    expect(r.gapWarnings).toEqual([]);
  });

  it("2명이 받으면 받은 순재산 비율 — 합은 남는 산출세액과 같다", () => {
    const heirs = [child("a"), child("b"), dil];
    const items = [{ ...cash(300e6), heirAllocations: [{ heirId: "a", amount: 200e6 }, { heirId: "b", amount: 100e6 }] }];
    const r = run({ heirs, items, gifts: [gift("dil", 2000e6, 600e6)] });
    const u = r.alloc.unratedTax!;
    expect(u.cause).toBe("nonPayerGiftBase");
    const a = r.alloc.perHeir.a.unratedTaxShare!;
    const b = r.alloc.perHeir.b.unratedTaxShare!;
    expect(a + b).toBe(u.total);
    // 받은 순재산 = 현금 − 장례비 최소 500만원의 법정상속분(각 250만원)
    expect(r.alloc.perHeir.a.unratedTaxWeight).toBe(197_500_000);
    expect(r.alloc.perHeir.b.unratedTaxWeight).toBe(97_500_000);
    expect(Math.abs(a - Math.round((u.total * 1975) / 2950))).toBeLessThanOrEqual(1);
    expect(r.sum15).toBe(r.result.finalTax);
  });
});

describe("⑬ 합계가 음수이던 구성 → 0", () => {
  it("자녀 1명 · 감정 토지 4억 · 사전증여 10억 · 감정수수료 500만", () => {
    const r = run({
      heirs: [child()], items: [land(400e6)], appraisalFee: 5e6,
      gifts: [gift("a", 1000e6, 225e6, { giftTaxBase: 950e6 })],
    });
    expect(r.result.finalTax).toBe(0);
    expect(r.sum15).toBe(0);
    expect(r.alloc.perHeir.a.priorGiftCreditTrimmed).toBeGreaterThan(0);
    expect(r.notes).toContain("negative-tax-balanced-note");
    expect(r.gapWarnings).toEqual([]);
  });
});

describe("간접배부 분모(나목)가 0 이하 — 결정세액 유지", () => {
  it("자녀 사전증여 10억 + 채무 = 상속재산: ⑪이 배부대상을 넘지 않는다", () => {
    const r = run({ heirs: [child()], items: [land(50e6)], gifts: [gift("a", 1000e6, 200e6)], debts: 50e6, appraisalFee: 1e6 });
    expect(r.result.finalTax).toBe(23_959_000);
    expect(r.sum15).toBe(23_959_000);
    expect(r.alloc.perHeir.a.computedTaxShare).toBe(r.alloc.distributableTax);
  });

  it("끝수 1원도 남지 않는다", () => {
    const r = run({
      heirs: [child("a"), child("b")], items: [cash(581_030)],
      gifts: [gift(null, 5000e6, 2035e6, { doneeRelation: "other_relative" }), gift("a", 3_000_144_165, 0), gift("b", 400_803_525, 0)],
    });
    expect(r.result.finalTax).toBe(1_600_959_630);
    expect(r.sum15).toBe(1_600_959_630);
  });
});

describe("나눌 납부의무자가 없으면 이유를 적는다", () => {
  it("영리법인만 입력", () => {
    const r = run({ heirs: [corp], items: [cash(10e6, "corp")], gifts: [corpGift(50e6, 5e6)] });
    expect(r.result.finalTax).toBe(970_000);
    expect(r.gapWarnings.join()).toContain("납부의무자(상속인·수유자)가 없습니다");
    expect(r.gapWarnings.join()).not.toContain("원인 확인 필요");
  });
});

// 배부표 표시 조정이 배부표 밖 계산으로 새지 않는다 (적대 검토 2027-01-01)
describe("배부표 표시 조정은 판정·결정세액에 들어가지 않는다", () => {
  const M = 1_000_000;

  it("가업상속 200% 판정은 받은 재산 비율 배부 전의 ⑪로 본다 — 배제 유지", () => {
    const ids = ["n1", "n2", "n3", "n4"];
    const heirs = [child("c1"), ...ids.map((id) => ({ id, relation: "other", name: id, isHeir: false, birthDate: "1980-01-01" }))];
    const gifts = ids.map((id) => ({
      giftDate: "2024-01-01", giftAmount: 500 * M, doneeId: id, isHeir: false, beneficiaryType: "legatee",
      giftTaxBase: 490 * M, giftTaxPaid: 88 * M, computedTax: 88 * M,
    }));
    const familyBusiness = {
      businessType: "corporate", operatingYears: 20, enterpriseSize: "medium", averageRevenue3Y: 400_000 * M,
      isEligibleIndustry: true, decedentMajorShareholdingMet: true, isListedOnExchange: false,
      decedentCEORequirementMet: true, heirIsAdult: true, heirTwoYearEngagement: true,
      heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true,
      unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
    };
    const to = [{ heirId: "c1", amount: 390 * M }];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 0, heirs,
      estateItems: [
        { id: "s", category: "other", name: "가업주식", marketValue: 390 * M, familyBusinessCategory: "corporate_stock", isFamilyBusinessAsset: true, heirAllocations: to },
        { id: "c", category: "cash", name: "현금", marketValue: 70 * M, heirAllocations: [{ heirId: "c1", amount: 70 * M }] },
      ],
      preGiftsWithin10Years: gifts, deductionInput: { heirs, deathDate: DEATH, familyBusiness },
      creditInput: { priorGifts: gifts, isFiledOnTime: true }, appraisalFee: { realEstateAppraisalFee: 5 * M },
    } as unknown as Parameters<typeof calcInheritanceTax>[0]);
    expect(r.deductionDetail.familyBusinessDeduction).toBe(0);
    expect(r.deductionDetail.familyBusinessDetail?.mediumGuard?.exceeded).toBe(true);
    expect(r.finalTax).toBe(263_840_000);
  });

  it("가목·나목이 0 이하인 구성의 끝수는 흡수하지 않는다 — 결정세액 유지", () => {
    const g = (doneeId: string, giftDate: string, giftAmount: number, giftTaxBase: number, paid: number) => ({
      giftDate, doneeId, isHeir: true, beneficiaryType: "heir", giftAmount, giftTaxBase, giftTaxPaid: paid, computedTax: paid,
    });
    const heirs = [child("c0"), child("c1"), { id: "sp", relation: "spouse", name: "배우자", birthDate: "1975-01-01" }];
    const gifts = [
      g("sp", "2022-01-01", 3_000_619_443, 2_400_619_443, 800_247_777),
      g("c0", "2022-01-01", 600 * M, 550 * M, 136_500_000),
      g("c0", "2025-01-01", 2_000 * M, 1_950 * M, 620 * M),
      g("c1", "2019-01-01", 3_000 * M, 2_950 * M, 1_326 * M),
    ];
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: DEATH, funeralExpense: 0, funeralIncludesBongan: false, debts: 4_999_000_000,
      heirs, estateItems: [{ ...cash(5_000 * M), heirAllocations: [{ heirId: "c0", amount: 5_000 * M }] }],
      preGiftsWithin10Years: gifts, deductionInput: { heirs, deathDate: DEATH, spouseActualAmount: 10 * M },
      creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as unknown as Parameters<typeof calcInheritanceTax>[0]);
    expect(r.finalTax).toBe(588_222_110);
  });

  it("직접배부를 줄인 구성은 줄였다고 안내한다", () => {
    const r = run({
      heirs: [child()], items: [land(835_649)], appraisalFee: 5e6,
      gifts: [gift("a", 600e6, 105e6, { giftTaxBase: 550e6 })],
    });
    expect(r.alloc.directSharesScaled).toBe(true);
    expect(r.notes).toContain("direct-shares-scaled-note");
    expect(r.notes).not.toContain("nonpositive-indirect-base-note");
  });
});
