/**
 * 영농상속공제(§18의3) 남은 항목 — ④·⑧·⑫·엔진 anchor (docs/00-pm/inheritance-farming-remaining-bundle-fix.plan.md)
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
import { suggestFarmingAssetValue } from "@/lib/calc/inheritance-deduction-suggest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { FARMING_FOREST_BURIAL_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import { FARMING_GRAVE_LAND_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import { FARMING_UNCLASSIFIED_BURIAL_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import { farmingHeirIncomeExemptNotice } from "@/lib/tax-engine/deductions/farming-notices";
import type { FarmingHeirAssessment } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const D = "2025-06-01";
const HEIRS: Heir[] = [
  { id: "a", relation: "child", name: "갑", birthDate: "1980-01-01" },
  { id: "b", relation: "child", name: "을", birthDate: "1982-01-01" },
];
const personal: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const corporate: FarmingInheritanceInput = { ...personal, type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true };
const assess = (heirId: string, over: Partial<FarmingHeirAssessment> = {}): FarmingHeirAssessment => ({
  heirId, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, ...over,
});
const cash: EstateItem = { id: "z", category: "cash", name: "현금", marketValue: 20 * E };
const farm = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 10 * E, ...over }) as EstateItem;
const stock: EstateItem = {
  id: "s", category: "listed_stock", name: "영농법인", farmingCategory: "corporate_stock",
  listedStockAvgPrice: 10_000, listedStockShares: 100_000,
  isSection22NotMajorConfirmed: false, isSection22MajorShareholder: true,
} as EstateItem;

interface Scenario {
  items: EstateItem[];
  farming?: FarmingInheritanceInput;
  deathDate?: string;
  exemptions?: InheritanceTaxInput["exemptions"];
}

/** ④ 자동값 → ⑧ → ⑫·엔진 */
async function run({ items, farming = personal, deathDate = D, exemptions }: Scenario) {
  const suggested = suggestFarmingAssetValue(items, farming, deathDate, HEIRS);
  const input = {
    decedentType: "resident", deathDate, heirs: HEIRS, estateItems: items, preGiftsWithin10Years: [],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, exemptions,
    deductionInput: { heirs: HEIRS, farming, farmingAssetValue: suggested.value > 0 ? suggested.value : undefined },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
  expect(validateInheritanceTaxInput(input)).toBeNull();
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }),
  );
  const json = (await res.json()) as { result: InheritanceTaxResult };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.result;
  return {
    value: suggested.value,
    notes: (suggested.notes ?? []).join("\n"),
    deduction: r.deductionDetail.farmingDeduction,
    reasons: (r.deductionDetail.farmingDetail?.ineligibleReasons ?? []).join(" / "),
    warnings: (r.warnings ?? []).join("\n"),
    finalTax: r.finalTax,
  };
}

const toA = { heirAllocations: [{ heirId: "a", amount: 10 * E }] };

describe("N-28 직접 영농 종사 요건이 없는 상속인의 소득은 보지 않는다", () => {
  const perHeir = (a: Partial<FarmingHeirAssessment>, over: Partial<FarmingInheritanceInput> = {}) => ({
    ...personal, ...over, heirAssessments: [assess("a", a), assess("b", { heirTwoYearFarming: false })],
  });
  const items = [farm(toA), cash];

  it("후계자 · 65세 이전 사망 상속인의 소득은 배제 사유가 아니고 확인 필요를 알린다", async () => {
    for (const farming of [
      perHeir({ isDesignatedSuccessor: true, hasDisqualifyingIncome: true }),
      perHeir({ heirTwoYearFarming: false, hasDisqualifyingIncome: true }, { decedentEarlyDeath: true }),
    ]) {
      const r = await run({ items, farming });
      expect(r).toMatchObject({ deduction: 10 * E, finalTax: 424_860_000 });
      expect(r.warnings).toContain(farmingHeirIncomeExemptNotice(D));
    }
  });

  it("2년 종사 요건을 지는 상속인의 소득은 그대로 배제한다", async () => {
    const r = await run({ items, farming: perHeir({ hasDisqualifyingIncome: true }) });
    expect(r).toMatchObject({ deduction: 0, finalTax: 812_860_000 });
  });

  it("일괄 칸은 피상속인의 소득으로 읽어 후계자 상속에도 배제한다", async () => {
    const r = await run({ items, farming: { ...personal, isDesignatedSuccessor: true, hasDisqualifyingIncome: true } });
    expect(r.deduction).toBe(0);
    expect(r.reasons).toContain("피상속인 사업소득금액+총급여");
  });

  it("2016.2.5. 전 상속은 종전대로 배제한다", async () => {
    const farming = perHeir({ isDesignatedSuccessor: true, hasDisqualifyingIncome: true });
    expect((await run({ items, farming, deathDate: "2016-02-04" })).deduction).toBe(0);
    expect((await run({ items, farming, deathDate: "2016-02-05" })).deduction).toBe(10 * E);
  });
});

describe("N-84 고른 영농 유형의 자산만 더한다", () => {
  const items = [farm({ marketValue: 5 * E }), stock, cash];

  it("개인 영농 — 법인 주식을 빼고 알린다", async () => {
    const r = await run({ items });
    expect(r).toMatchObject({ value: 5 * E, deduction: 5 * E, finalTax: 812_860_000 });
    expect(r.notes).toContain("영농법인 주식 1건 제외");
    expect(r.warnings).toContain("영농법인 주식 1건 제외");
  });

  it("법인 영농 — 농지를 뺀다", async () => {
    const r = await run({ items, farming: corporate });
    expect(r).toMatchObject({ value: 10 * E, deduction: 10 * E, finalTax: 618_860_000 });
    expect(r.notes).toContain("개인 영농 자산 1건 제외");
  });
});

describe("N-85 취득 2년 이내 자산은 먼저 경작했어도 뺀다", () => {
  const leased = { farmingUseStartDate: "2015-03-01" };

  it("취득일이 2년 이내 — ⑫를 지나 0", async () => {
    const r = await run({ items: [farm({ ...leased, farmingAcquisitionDate: "2024-04-01" }), cash] });
    expect(r).toMatchObject({ value: 0, deduction: 0, finalTax: 812_860_000 });
    expect(r.warnings).toContain("취득일이 상속개시 2년 이내인 자산 1건 제외");
    expect(r.warnings).toContain("조심2014중4319");
  });

  it("경계 — 2년 전 같은 날은 넣고 하루 뒤는 뺀다", async () => {
    expect((await run({ items: [farm({ farmingAcquisitionDate: "2023-06-01" }), cash] })).value).toBe(10 * E);
    expect((await run({ items: [farm({ farmingAcquisitionDate: "2023-06-02" }), cash] })).value).toBe(0);
  });

  it("취득일을 비우면 사용 개시일로 판정하고 확인을 알린다", async () => {
    const r = await run({ items: [farm(leased), cash] });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 424_860_000 });
    expect(r.warnings).toContain("취득일을 넣지 않은 영농 자산 1건");
  });

  it("취득일을 넣으면 그 안내를 내지 않는다", async () => {
    const r = await run({ items: [farm({ farmingAcquisitionDate: "2015-01-01" }), cash] });
    expect(r.deduction).toBe(10 * E);
    expect(r.warnings).not.toContain("취득일을 넣지 않은");
  });
});

describe("N-91 법인 영농 주식에는 2년 사용 요건이 없다", () => {
  it.each([{ farmingUseStartDate: "2024-06-01" }, { farmingUsedTwoYears: false }])("%o 이어도 넣는다", async (over) => {
    const r = await run({ items: [{ ...stock, ...over }, cash], farming: corporate });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 424_860_000 });
  });
});

describe("N-96 비과세 금양임야·묘토와 겹치는지 알린다 (계산은 그대로)", () => {
  const forest = farm({ name: "산림지", farmingCategory: "forest_land", farmingAcquisitionDate: "2015-01-01" });
  const burial = [{ ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 5_000 }];

  it("산림지 + 금양임야", async () => {
    const r = await run({ items: [forest, cash], exemptions: burial });
    expect(r).toMatchObject({ deduction: 10 * E, finalTax: 347_260_000 });
    expect(r.warnings).toContain(FARMING_FOREST_BURIAL_NOTICE);
  });

  it("농지 + 묘토는 확인 필요, 농지 + 금양임야는 안내하지 않는다", async () => {
    const grave = await run({
      items: [farm(), cash], exemptions: [{ ruleId: "inh_grave_land", claimedAmount: 1 * E, claimedAreaM2: 1_000 }],
    });
    expect(grave.warnings).toContain(FARMING_GRAVE_LAND_NOTICE);
    const other = await run({ items: [farm(), cash], exemptions: burial });
    expect(other.warnings).not.toContain(FARMING_FOREST_BURIAL_NOTICE);
  });
});

describe("N-138 상속개시일의 한도를 적는다", () => {
  // ⑧·⑫는 2016.1.1. 전 상속을 막는다 — 옛 한도는 ④ 자동값과 엔진 직접 호출로 고정한다
  it("2015년 상속은 5억", () => {
    const items = [farm({ marketValue: 40 * E }), cash];
    const suggested = suggestFarmingAssetValue(items, personal, "2015-06-01", HEIRS);
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2015-06-01", heirs: HEIRS, estateItems: items, preGiftsWithin10Years: [],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      deductionInput: { heirs: HEIRS, farming: personal, farmingAssetValue: suggested.value },
      creditInput: { isFiledOnTime: true },
    } as InheritanceTaxInput);
    expect(r.deductionDetail.farmingDeduction).toBe(5 * E);
    expect((suggested.notes ?? []).join("\n")).toContain("5억 한도 적용 시 공제액 = 5억");
  });
});

describe("고지 — 직접 입력·시행 전·빠진 자산", () => {
  const items = [farm({ marketValue: 5 * E }), stock, cash];

  it("개인·법인을 함께 해 직접 입력하면 「들어 있지 않은지」 문장을 붙이지 않는다", async () => {
    const r = await run({ items });
    expect(r.warnings).toContain("§22②");
    expect(r.warnings).not.toContain("들어 있지 않은지 확인하세요");
  });

  it("취득일 사유로 뺀 자산에는 그 문장을 마침표 뒤에 붙인다", async () => {
    const kept = farm({ farmingAcquisitionDate: "2015-01-01" });
    const bought = farm({ id: "n", farmingAcquisitionDate: "2024-04-01" });
    const r = await run({ items: [kept, bought, cash] });
    expect(r.warnings).toContain("(§16⑤1호). 직접 입력한 금액이면 취득일·사용 기간·면허 사유로");
  });

  it("2026.2.27. 전 상속에는 총수입금액·§16⑭을 적지 않고, 총수입금액 칸만으로는 알리지 않는다", async () => {
    const heir = (a: Partial<FarmingHeirAssessment>) => ({
      ...personal, heirAssessments: [assess("a", { isDesignatedSuccessor: true, ...a })],
    });
    const farmA = [farm(toA), cash];
    const only = await run({ items: farmA, farming: heir({ hasDisqualifyingGrossReceipt: true }) });
    expect(only.warnings).not.toContain("종사 요건이 없는 상속인");
    const r = await run({ items: farmA, farming: heir({ hasDisqualifyingIncome: true }) });
    expect(r.warnings).toContain("3,700만원 소득은 배제 사유로 보지 않습니다 (상증령 §16③·④)");
    const after = await run({ items: farmA, farming: heir({ hasDisqualifyingGrossReceipt: true }), deathDate: "2026-02-27" });
    expect(after.warnings).toContain("§16③·⑭");
  });

  it("2년 사용을 꺼 둔 법인 주식은 넣고 알린다", async () => {
    const r = await run({ items: [{ ...stock, farmingUsedTwoYears: false }, cash], farming: corporate });
    expect(r.deduction).toBe(10 * E);
    expect(r.notes).toContain("1건을 넣었습니다 (§16⑤2호)");
    expect(r.warnings).toContain("1건을 넣었습니다 (§16⑤2호)");
  });

  it("영농 분류 없이 직접 입력해도 금양임야와 겹치는지 알린다", async () => {
    const input = {
      decedentType: "resident", deathDate: D, heirs: HEIRS, preGiftsWithin10Years: [],
      estateItems: [farm({ farmingCategory: undefined, name: "임야" }), cash],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      exemptions: [{ ruleId: "inh_forest_burial", claimedAmount: 2 * E, claimedAreaM2: 5_000 }],
      deductionInput: { heirs: HEIRS, farmingAssetValue: 10 * E }, creditInput: { isFiledOnTime: true },
    } as InheritanceTaxInput;
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      }),
    );
    const json = (await res.json()) as { result: InheritanceTaxResult };
    expect(json.result.warnings).toContain(FARMING_UNCLASSIFIED_BURIAL_NOTICE);
  });
});

describe("재해손실 겹침 안내는 영농상속재산에 넣은 자산만 센다", () => {
  async function lossOn(estateItemId: string) {
    const estateItems = [farm(), farm({ id: "n", name: "산 농지", marketValue: 3 * E, farmingAcquisitionDate: "2025-12-01" }), cash];
    const deathDate = "2026-06-01";
    const input = {
      decedentType: "resident", deathDate, heirs: HEIRS, estateItems, preGiftsWithin10Years: [],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      deductionInput: {
        heirs: HEIRS, farming: personal,
        farmingAssetValue: suggestFarmingAssetValue(estateItems, personal, deathDate, HEIRS).value,
        casualtyLoss: { items: [{ estateItemId, lossValue: 1 * E }], disasterType: "fire", disasterDate: "2026-07-01" },
      },
      creditInput: { isFiledOnTime: true },
    } as InheritanceTaxInput;
    const res = await POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      }),
    );
    const json = (await res.json()) as { result: InheritanceTaxResult };
    expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
    expect(json.result.deductionDetail.casualtyLossDeduction).toBeGreaterThan(0);
    return (json.result.warnings ?? []).join("\n");
  }

  it("넣은 농지의 손실은 겹침으로 알리고, 뺀 농지의 손실은 알리지 않는다", async () => {
    expect(await lossOn("f")).toContain("함께 적용했습니다: 영농상속공제");
    expect(await lossOn("n")).not.toContain("함께 적용했습니다: 영농상속공제");
  });
});
