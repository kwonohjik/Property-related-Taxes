/**
 * 금융재산(§22)·재해손실(§23) — ⑧·⑫·엔진 anchor (docs/00-pm/inheritance-financial-disaster-appraisal-fix.plan.md)
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { buildBesshi5Data } from "@/lib/calc/deduction-besshi-data";
import { resolveFormFinancialAssetValue, tryResolveFormFinancialAssetValue } from "@/lib/calc/financial-deduction-resolver";
import { getCategoryDefaultEligibility } from "@/lib/calc/financial-deduction-resolver";
import { resolveAssetToggleVisibility } from "@/lib/calc/asset-toggle-visibility";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { resolveEngineValuatedAmount } from "@/lib/tax-engine/property-valuation";
import { section22QuestionReasons } from "@/lib/tax-engine/section22-major-shareholder-conflict";
import { CASUALTY_LOSS_COMPENSATED_NOTICE, CASUALTY_LOSS_FILING_NOTICE, CASUALTY_LOSS_NON_RESIDENT_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import type { EstateItem, InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const D = "2026-06-10";
const KID = { id: "k", relation: "child" as const, name: "자녀", birthDate: "1980-01-01" };
const land: EstateItem = { id: "l", category: "real_estate_land", name: "토지", marketValue: 20 * E };
const deposit = (v: number): EstateItem => ({ id: "f", category: "financial", name: "예금", marketValue: v });

function input(over: Partial<InheritanceTaxInput> & { deduction?: object } = {}): InheritanceTaxInput {
  const { deduction, ...rest } = over;
  return {
    decedentType: "resident", deathDate: D, heirs: [KID], preGiftsWithin10Years: [], estateItems: [land],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [KID], ...deduction }, creditInput: { isFiledOnTime: true }, ...rest,
  } as InheritanceTaxInput;
}
async function post(i: InheritanceTaxInput) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(i),
    }),
  );
  return { status: res.status, json: (await res.json()) as { result: InheritanceTaxResult; issues?: { path: string[]; message: string }[] } };
}
async function calc(i: InheritanceTaxInput): Promise<InheritanceTaxResult> {
  expect(validateInheritanceTaxInput(i)).toBeNull();
  const r = await post(i);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  return r.json.result;
}
/** ⑧과 ⑫가 같은 문구로 막는다 */
async function blocked(i: InheritanceTaxInput, path: string): Promise<string> {
  const fe = validateInheritanceTaxInput(i);
  const r = await post(i);
  expect(r.status).toBe(400);
  const hit = r.json.issues?.find((x) => x.path.join(".") === path);
  expect(hit, JSON.stringify(r.json.issues)).toBeDefined();
  expect(fe).toBe(hit!.message);
  return fe!;
}

describe("N-15 최대주주로 답한 주식이 금융재산공제에 남아 있으면 고를 때까지 막는다", () => {
  const stock = (over: Partial<EstateItem> = {}): EstateItem =>
    ({ id: "s", category: "listed_stock", name: "가나전자", listedStockAvgPrice: 10_000, listedStockShares: 200_000, ...over }) as EstateItem;
  const premium = { isMaxShareholder: true, companySize: "large" } as Partial<EstateItem>;
  const farming = { type: "corporate", decedentEightYearFarming: false, decedentResidenceMet: false, decedentCorporateMet: true, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, heirCorporateOfficer: true };
  const PATH = "estateItems.1.isSection22MajorShareholder";
  const withStock = (s: EstateItem, deduction: object = {}, over: Partial<InheritanceTaxInput> = {}) =>
    input({ estateItems: [land, s], deduction: { netFinancialAssets: 20 * E, ...deduction }, ...over });

  it("할증을 켠 주식 — 답이 없으면 ⑧·⑫가 같은 문구로 막는다", async () => {
    expect(await blocked(withStock(stock(premium)), PATH)).toContain("최대주주 할증평가에서 최대주주 주식으로 다루는데");
  });
  it("「해당」이면 금융재산에서 빠지고, 「해당 안 함」이면 넣되 확인 필요로 알린다", async () => {
    const yes = stock({ ...premium, isSection22MajorShareholder: true });
    expect(suggestNetFinancialAssets([yes], undefined, D).value).toBe(0);
    expect((await calc(withStock(yes, { netFinancialAssets: undefined }))).finalTax).toBe(1_442_875_000);
    const no = await calc(withStock(stock({ ...premium, isSection22NotMajorConfirmed: true }), { netFinancialAssets: 24 * E }));
    expect(no.finalTax).toBe(1_345_875_000);
    expect(no.warnings.filter((w) => w.includes("「해당 안 함」으로 골라"))).toHaveLength(1);
  });
  it("영농·가업 법인 주식 — 요건을 충족으로 답했을 때만 막는다", async () => {
    const farm = stock({ farmingCategory: "corporate_stock" });
    expect(await blocked(withStock(farm, { farming, farmingAssetValue: 20 * E }), PATH)).toContain("영농상속공제");
    await calc(withStock(farm, { farming: { ...farming, decedentCorporateMet: false }, farmingAssetValue: 20 * E }));
    const fb = stock({ familyBusinessCategory: "corporate_stock" });
    const req = {
      businessType: "corporate", operatingYears: 30, enterpriseSize: "sme", totalAssets: 100 * E, isEligibleIndustry: true, isListedOnExchange: true,
      decedentCEORequirementMet: true, heirId: "k", heirIsAdult: true, heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true,
      heirCEOWithinTwoYears: true, unrelatedAssetsAcknowledged: true, postManagementAcknowledged: true,
    };
    expect(await blocked(withStock(fb, { familyBusiness: { ...req, decedentMajorShareholdingMetOverride: true } }), PATH)).toContain("가업상속공제");
    await calc(withStock(fb, { familyBusiness: { ...req, decedentMajorShareholdingMetOverride: false } }));
    // 요건 없이 공제액·가액만 넣어도 공제를 신청한 것이다
    await blocked(withStock(fb, { familyBusinessDirectAmount: 1 * E, familyBusinessYears: 12 }), PATH);
    await blocked(withStock(fb, { familyBusinessValue: 1 * E, familyBusinessYears: 12 }), PATH);
    await calc(withStock(fb));
  });
  it("공제가 0이거나 이미 뺀 주식·비거주자에게는 묻지 않는다", async () => {
    await calc(withStock(stock(premium), { netFinancialAssets: 0 }));
    await calc(withStock(stock({ ...premium, isFinancialAssetForDeduction: false })));
    expect(validateInheritanceTaxInput(withStock(stock(premium), {}, { decedentType: "non_resident" }))).toBeNull();
    expect(section22QuestionReasons(stock())).toEqual([]);
  });
  it("비상장은 지금 쓰는 평가 방식의 할증 답만 본다", () => {
    const both = { ...stock(), category: "unlisted_stock", isMaxShareholder: true, unlistedStockValuationV2: { isMaxShareholder: false } } as unknown as EstateItem;
    expect(section22QuestionReasons({ ...both, unlistedValuationMode: "formal" })).toEqual([]);
    expect(section22QuestionReasons({ ...both, unlistedValuationMode: "simple" })).toEqual(["premium"]);
    // 정식 표시인데 정식 자료가 없으면 엔진이 간편으로 평가한다
    expect(section22QuestionReasons({ ...both, unlistedValuationMode: "formal", unlistedStockValuationV2: undefined })).toEqual(["premium"]);
  });
});

describe("N-55·N-56 순 금융재산에서 가려내지 못한 재산·채무를 알린다", () => {
  const items = [land, deposit(5 * E)];
  const has = (r: InheritanceTaxResult, t: string) => r.warnings.filter((w) => w.includes(t)).length;
  const donate = (ruleId: string) => ({ exemptions: [{ ruleId, claimedAmount: 5 * E }] });

  it("공익법인 출연 — 세액은 그대로 두고 알린다. 금양임야만 있으면 알리지 않는다", async () => {
    const r = await calc(input({ estateItems: items, deduction: { netFinancialAssets: 5 * E }, ...donate("inh_public_interest") }));
    expect([r.finalTax, has(r, "서면4팀-3277"), has(r, "직접 답한 해석례는 찾지 못했습니다")]).toEqual([386_060_000, 1, 0]);
    const other = await calc(input({ estateItems: items, deduction: { netFinancialAssets: 5 * E }, ...donate("inh_state_bequest") }));
    expect([has(other, "대상이 아닐 수 있습니다"), has(other, "서면4팀-3277")]).toEqual([1, 0]);
    const grave = await calc(input({ estateItems: items, deduction: { netFinancialAssets: 5 * E }, exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 1 * E, claimedAreaM2: 5000 }] }));
    expect(has(grave, "서면4팀-3277")).toBe(0);
  });
  it("한 금액으로 넣은 채무 — 자동값을 쓴 때만 알린다", async () => {
    const T = "순 금융재산에서 빼지 않았습니다. 금융재산공제는";
    const auto = await calc(input({ estateItems: [land, deposit(10 * E)], debts: 8 * E, deduction: { netFinancialAssets: 10 * E } }));
    expect([auto.finalTax, has(auto, T)]).toEqual([424_860_000, 1]);
    const typed = await calc(input({ estateItems: [land, deposit(10 * E)], debts: 8 * E, deduction: { netFinancialAssets: 2 * E } }));
    expect([typed.finalTax, has(typed, T)]).toEqual([486_940_000, 0]);
    expect(has(await calc(input({ estateItems: [land, deposit(10 * E)], deduction: { netFinancialAssets: 10 * E } })), T)).toBe(0);
    const itemized = await calc(input({ estateItems: [land, deposit(10 * E)], deduction: { netFinancialAssets: 2 * E },
      debtItems: [{ id: "d", name: "은행", category: "financial", amount: 8 * E }] }));
    expect(has(itemized, T)).toBe(0);
  });
  it("4단계 자동 제안도 같은 문구를 낸다", () => {
    const notes = suggestNetFinancialAssets(items, undefined, D, { aggregateDebt: 8 * E, exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 5 * E }] }).notes!.join();
    expect(notes).toContain("800,000,000원은 순 금융재산에서 빼지 않았습니다");
    expect(notes).toContain("서면4팀-3277");
    expect(suggestNetFinancialAssets([land], undefined, D, { aggregateDebt: 8 * E }).notes!.join()).not.toContain("빼지 않았습니다");
    expect(suggestNetFinancialAssets(items, undefined, D, { aggregateDebt: 8 * E, decedentType: "non_resident" }).notes!.join()).not.toContain("빼지 않았습니다");
    // 금액이 빈 카드만 있으면 0원 제안을 띄우지 않는다
    expect(suggestNetFinancialAssets([deposit(0)], undefined, D).isApplicable).toBe(false);
  });
});

describe("N-57 전환사채 기본값", () => {
  const cb = (over: Partial<EstateItem>): EstateItem =>
    ({ id: "cb", category: "convertible_bond", name: "전환사채A", cbTradedOnExchange: true, cbHasTradeRecord: true, cbExchange2mAvg: 5 * E, cbExchangeLatestPrice: 5 * E, ...over }) as EstateItem;
  it("거래소 거래분은 기본 포함 — 끈 뒤에도 칩이 남는다", async () => {
    expect(getCategoryDefaultEligibility(cb({}))).toBe(true);
    expect(getCategoryDefaultEligibility(cb({ cbSecurityType: "bond_with_warrant" }))).toBe(true);
    expect(resolveAssetToggleVisibility(cb({ isFinancialAssetForDeduction: false })).financialDeduction).toBe("default");
    const auto = suggestNetFinancialAssets([land, cb({})], undefined, D);
    expect(auto.value).toBe(5 * E);
    expect((await calc(input({ estateItems: [land, cb({})], deduction: { netFinancialAssets: auto.value } }))).finalTax).toBe(580_060_000);
  });
  it("비거래소·신주인수권증권·증서는 기본 제외, 비거래소 회사채는 결과에 알린다", async () => {
    expect(getCategoryDefaultEligibility(cb({ cbTradedOnExchange: false }))).toBe(false);
    expect(getCategoryDefaultEligibility(cb({ cbSecurityType: "warrant_certificate" }))).toBe(false);
    expect(getCategoryDefaultEligibility(cb({ cbSecurityType: "preemptive_right" }))).toBe(false);
    const off = cb({ cbTradedOnExchange: false, cbPrincipal: 5 * E, cbConvertible: false, cbCouponRate: 3, cbMaturityYears: 4 });
    const has = async (item: EstateItem) => {
      const [i] = buildInheritanceEngineItems([item], D);
      return (await calc(input({ estateItems: [land, i] }))).warnings.filter((w) => w.includes("상증칙 §8 2호")).length;
    };
    expect(await has(off)).toBe(1);
    expect(await has({ ...off, isFinancialAssetForDeduction: false })).toBe(0);
    // 제안할 금액이 없어도 4단계 배지가 알린다
    expect(suggestNetFinancialAssets([land, off], undefined, D)).toMatchObject({ value: 0, isApplicable: true });
  });
});

describe("N-58 순금융재산 자동값 = 서버 평가액", () => {
  const trust = (trustBeneficiaryType: "diff_income" | "diff_principal"): EstateItem => ({
    id: "t", category: "trust_benefit", name: "신탁", isFinancialAssetForDeduction: true, trustBeneficiaryType,
    trustAssets: [{ kind: "cash", value: 10 * E }], trustAnnuityType: "finite", trustFirstIncomeDate: "2027-06-10", trustIncomeMaturityDate: "2036-06-10",
  });
  const loan: EstateItem = {
    id: "r", category: "receivable", name: "대여금", isFinancialAssetForDeduction: true, receivableMode: "discounted", receivablePrincipal: 3 * E,
    receivableSchedule: [{ recoverDate: "2028-06-10", amount: 1 * E }, { recoverDate: "2031-06-10", amount: 2 * E }],
  };
  const bond: EstateItem = {
    id: "cb", category: "convertible_bond", name: "전환사채", isFinancialAssetForDeduction: true, cbTradedOnExchange: false, cbConvertible: false,
    cbPrincipal: 5 * E, cbCouponRate: 1, cbHasRedemptionPremium: false, cbMaturityYears: 6, cbInterestBaseDate: "2026-01-01",
  };

  it.each([
    ["신탁 수익권", trust("diff_income"), 255_906_080],
    ["신탁 원본권", trust("diff_principal"), 744_093_920],
    ["할인 평가 대여금", loan, 221_850_521],
    ["비거래소 전환사채", bond, undefined],
  ])("%s", async (_n, item, expected) => {
    const auto = suggestNetFinancialAssets([land, item], undefined, D).value;
    if (expected !== undefined) expect(auto).toBe(expected);
    const [server] = buildInheritanceEngineItems([item], D);
    expect(auto).toBe(resolveEngineValuatedAmount(server, D));
    // 서버 분해 행과 같으므로 「직접 입력」 표시가 붙지 않는다
    const r = await calc(input({ estateItems: [land, server], deduction: { netFinancialAssets: auto } }));
    expect(r.deductionDetail.financialDeductionDetail!.itemizedNetFinancial).toBeUndefined();
    // 이미 변환한 항목을 다시 넣어도 같다
    expect(resolveFormFinancialAssetValue(server, D)).toBe(auto);
  });
  it("평가 함수가 예외를 던지는 입력은 멈추지 않고 알린다", () => {
    const blank = { id: "dep", category: "deposit", name: "전세보증금", isFinancialAssetForDeduction: true } as EstateItem;
    expect(tryResolveFormFinancialAssetValue(blank, D)).toBeUndefined();
    expect(suggestNetFinancialAssets([blank], undefined, D).notes!.join()).toContain("평가액을 구하지 못한 금융재산");
  });
});

describe("N-126 직접 입력한 순금융재산 — 별지5호 ③ ≠ ① − ②의 이유를 서식 밖에 적는다", () => {
  const run = async (net: number) => {
    const items = [land, deposit(10 * E)];
    const r = await calc(input({ estateItems: items, deduction: { netFinancialAssets: net } }));
    return { r, b5: buildBesshi5Data(r, items, undefined, [KID], undefined, undefined, D)! };
  };
  it("다르면 주석, 같으면 없음", async () => {
    const typed = await run(3 * E);
    expect(typed.r.deductionDetail.financialDeductionDetail!.itemizedNetFinancial).toBe(10 * E);
    expect(typed.b5.notes![0]).toContain("③ 순금융재산가액은 직접 입력한 금액입니다");
    expect([typed.b5.assetTotal, typed.b5.netFinancial]).toEqual([10 * E, 3 * E]);
    const same = await run(10 * E);
    expect([same.r.deductionDetail.financialDeductionDetail!.itemizedNetFinancial, same.b5.notes]).toEqual([undefined, undefined]);
  });
});

describe("N-62·N-129 재해손실 — 재산별로 받고 그 재산의 평가액까지", () => {
  const house: EstateItem = { id: "h", category: "real_estate_building", name: "건물", marketValue: 3 * E };
  const estate = [{ ...land, marketValue: 57 * E }, house];
  const row = (estateItemId: string, lossValue: number, compensatedValue?: number) => ({ estateItemId, lossValue, compensatedValue });
  const loss = (items: object[], over: object = {}, rest: Partial<InheritanceTaxInput> = {}) =>
    input({ estateItems: estate, deduction: { casualtyLoss: { items, disasterType: "fire", disasterDate: "2026-07-01", ...over } }, ...rest });
  const P = "deductionInput.casualtyLoss.items";

  it("건물 3억에 재건축비 12억 → 막는다. 3억이면 2,073,375,000", async () => {
    expect(await blocked(loss([row("h", 12 * E)]), `${P}.0.lossValue`)).toContain("300,000,000원보다 큽니다");
    const r = await calc(loss([row("h", 3 * E)]));
    expect(r.finalTax).toBe(2_073_375_000);
    expect(r.warnings).toContain(CASUALTY_LOSS_FILING_NOTICE);
    expect(r.warnings).not.toContain(CASUALTY_LOSS_COMPENSATED_NOTICE);
  });
  it("재산 미선택·없는 재산·같은 재산 두 번·금액 0·보전 초과를 막는다", async () => {
    await blocked(loss([]), P);
    await blocked(loss([row("zz", 1 * E)]), `${P}.0.estateItemId`);
    await blocked(loss([row("h", 1 * E), row("h", 1 * E)]), `${P}.1.estateItemId`);
    await blocked(loss([row("h", 0)]), `${P}.0.lossValue`);
    await blocked(loss([row("h", 1 * E, 2 * E)]), `${P}.0.compensatedValue`);
  });
  it("재산을 고르지 않은 옛 모양(lossValue 하나)은 조용히 버리지 않고 거절한다", async () => {
    const r = await post(input({ estateItems: estate, deduction: { casualtyLoss: { lossValue: 1 * E, disasterDate: "2026-07-01" } } }));
    expect(r.status).toBe(400);
  });
  it("재산별로 (손실 − 보전)을 더한다", async () => {
    const r = await calc(loss([row("h", 2 * E, 1 * E), row("l", 5 * E)]));
    expect(r.deductionDetail.casualtyLossDeduction).toBe(6 * E);
    expect(r.deductionDetail.casualtyLossDeductionDetail!.items.map((i) => i.netDeduction)).toEqual([1 * E, 5 * E]);
    expect(r.warnings).toContain(CASUALTY_LOSS_COMPENSATED_NOTICE);
  });
  it("비과세 재산이 함께 있으면 겹침을 알리고, 기한 밖(엔진 0)·비거주자는 고지하지 않는다", async () => {
    const overlap = await calc(loss([row("h", 1 * E)], {}, { exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 1 * E, claimedAreaM2: 5000 }] }));
    expect(overlap.warnings.some((w) => w.includes("함께 적용했습니다: 비과세·과세가액 불산입."))).toBe(true);
    const late = (await post(loss([row("h", 1 * E)], { disasterDate: "2027-03-01" }))).json.result;
    expect([late.deductionDetail.casualtyLossDeduction, late.warnings.includes(CASUALTY_LOSS_FILING_NOTICE)]).toEqual([0, false]);
    // 「기한 내」라고 함께 보내도 기한 밖 날짜를 뒤집지 못한다
    const forced = (await post(loss([row("h", 1 * E)], { disasterDate: "2027-03-01", isWithinFilingDeadline: true }))).json.result;
    expect(forced.deductionDetail.casualtyLossDeduction).toBe(0);
    const nr = await calc(loss([], {}, { decedentType: "non_resident" }));
    expect([nr.deductionDetail.casualtyLossDeduction, nr.warnings.includes(CASUALTY_LOSS_FILING_NOTICE), nr.warnings.includes(CASUALTY_LOSS_NON_RESIDENT_NOTICE)]).toEqual([0, false, true]);
    // 배우자공제와의 겹침 — 나누지 않은 재산은 배우자 몫이 있다
    const spouse = { id: "sp", relation: "spouse" as const, name: "배우자", birthDate: "1950-01-01" };
    const both = await calc({ ...loss([row("h", 1 * E)]), heirs: [spouse, KID], deductionInput: { ...loss([row("h", 1 * E)]).deductionInput, heirs: [spouse, KID] } });
    expect(both.warnings.some((w) => w.includes("함께 적용했습니다: 배우자 상속공제"))).toBe(true);
    const renounced = { ...spouse, isHeir: false };
    const without = await calc({ ...loss([row("h", 1 * E)]), heirs: [renounced, KID], deductionInput: { ...loss([row("h", 1 * E)]).deductionInput, heirs: [renounced, KID] } });
    expect(without.warnings.some((w) => w.includes("함께 적용했습니다"))).toBe(false);
  });
  it("문화유산 징수유예와의 겹침은 무관한 비과세가 있어도 알린다", async () => {
    const heritage = { ...house, culturalHeritageType: "heritage_data" as const };
    const r = await calc({
      ...loss([row("h", 1 * E)], {}, { exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 1 * E, claimedAreaM2: 5000 }] }),
      estateItems: [{ ...land, marketValue: 57 * E }, heritage],
    });
    expect(r.warnings.some((w) => w.includes("문화유산 등 징수유예, 비과세·과세가액 불산입"))).toBe(true);
  });
  it("날짜 없이 「기한 내」만 보내면 재난 발생일을 요구한다", async () => {
    await blocked(loss([row("h", 1 * E)], { disasterDate: undefined, isWithinFilingDeadline: true }), "deductionInput.casualtyLoss.disasterDate");
  });
  it("이름이 없거나 같은 재산은 순번으로 부른다", async () => {
    const twin = { ...house, name: "" };
    const i = { ...loss([row("h2", 9 * E)]), estateItems: [land, twin, { ...twin, id: "h2" }] };
    expect(await blocked(i, `${P}.0.lossValue`)).toMatch(/ 2 — 재해손실재산가액 900,000,000원/);
  });
});
