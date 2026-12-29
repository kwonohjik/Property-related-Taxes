/**
 * 부표 2·부표 3 표시 정정 anchor — docs/00-pm/inheritance-buppyo-2-3-display-fix.plan.md §5
 * 세액은 바꾸지 않는다. 교재 「박세경」 사례(상속개시일 2026.2.10.)의 값이다.
 */

import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { buildBuppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { collateralDebtDisplayRows } from "@/lib/calc/collateral-debt-display";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [
  { id: "sp", name: "김배우", relation: "spouse" },
  { id: "c1", name: "박동일", relation: "child" },
  { id: "c2", name: "박동이", relation: "child" },
];

const APT: EstateItem = {
  id: "apt",
  category: "real_estate_apartment",
  name: "서초동 아파트",
  marketValue: 630_000_000,
  mortgageAmount: 130_000_000,
  deductSecuredClaimAsDebt: true,
  securedClaimIsFinancialDebt: true,
  securedClaimCreditorName: "우리은행",
  heirAllocations: [{ heirId: "c2", amount: 630_000_000 }],
};
const SHOP: EstateItem = {
  id: "shop",
  category: "real_estate_building",
  name: "송파동 상가건물",
  marketValue: 1_400_000_000,
  leaseDeposit: 300_000_000,
  deductSecuredClaimAsDebt: true,
  heirAllocations: [{ heirId: "sp", amount: 1_400_000_000 }],
};

function run(estateItems: EstateItem[]): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2026-02-10",
    estateItems,
    heirs: HEIRS,
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: {
      heirs: HEIRS,
      spouseActualAmount: 0,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
    },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput);
}

describe("A — 담보채무의 채무종류·채권자", () => {
  const result = run([APT, SHOP]);
  const bp3 = buildBuppyo3Data(result, []);
  const collateralRows = bp3.debtRows;

  it("A-1: 금융회사 저당 — ① 금융채무 (자산명) · ③ 채권자", () => {
    expect(collateralRows[0]).toMatchObject({
      kindLabel: "금융채무 (서초동 아파트)",
      creditorName: "우리은행",
      amount: 130_000_000,
    });
  });
  it("A-2: 임대보증금 — ① 임대보증금 (자산명) · ③ 빈칸", () => {
    expect(collateralRows[1]).toMatchObject({
      kindLabel: "임대보증금 (송파동 상가건물)",
      amount: 300_000_000,
    });
    expect(collateralRows[1].creditorName).toBeUndefined();
  });
  it("A-3: 저당+임대보증금 자산은 2행, 상속인별 합 = 엔진 배부액", () => {
    const mixed: EstateItem = {
      ...SHOP,
      mortgageAmount: 100_000_001,
      leaseDeposit: 200_000_000,
      securedClaimCreditorName: "국민은행",
      heirAllocations: [
        { heirId: "sp", amount: 600_000_000 },
        { heirId: "c1", amount: 500_000_000 },
        { heirId: "c2", amount: 300_000_000 },
      ],
    };
    const detail = run([mixed]).collateralDebtDetail!;
    const rows = collateralDebtDisplayRows(detail);
    expect(rows.map((r) => [r.name, r.category, r.creditorName, r.amount])).toEqual([
      ["담보채무 (송파동 상가건물)", "personal", "국민은행", 100_000_001],
      ["임대보증금 (송파동 상가건물)", "personal", undefined, 200_000_000],
    ]);
    for (const a of detail[0].heirAllocations!) {
      const split = rows.reduce((s, r) => s + (r.heirAllocations!.find((x) => x.heirId === a.heirId)?.amount ?? 0), 0);
      expect(split).toBe(a.amount);
    }
  });
  it("A-4: 협의분할표 — 금융채무 130,000,000 · 사적채무 300,000,000", () => {
    const rows = collateralDebtDisplayRows(result.collateralDebtDetail!);
    const sum = (c: string) => rows.filter((r) => r.category === c).reduce((s, r) => s + r.amount, 0);
    expect(sum("financial")).toBe(130_000_000);
    expect(sum("personal")).toBe(300_000_000);
  });
  it("A-5: echo 없는 옛 저장 결과는 지금과 같이 표시", () => {
    const rows = collateralDebtDisplayRows([
      { estateItemId: "old", creditorName: "우리은행", amount: 130_000_000, financialDebtAmount: 130_000_000 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "우리은행", category: "personal", amount: 130_000_000 });
    expect(rows[0].creditorName).toBeUndefined();
  });
});

describe("B — 부표 2 ⑩ 재산종류코드", () => {
  const land: EstateItem = {
    id: "land",
    category: "real_estate_land",
    name: "양평군 토지",
    marketValue: 260_000_000,
    heirAllocations: [{ heirId: "sp", amount: 260_000_000 }],
  };
  const items = [APT, SHOP, land];
  const result = run(items);
  const bp2 = buildBuppyo2Data(result, HEIRS, items, []);
  const codeOf = (name: string) => bp2.flatMap((d) => d.itemRows).find((r) => r.locationOrName === name)!.typeCode;

  it("B-1: 주택·상업용 건물은 빈칸 + 주석 (부표 1과 같다)", () => {
    const bp1 = buildBuppyo1Data({ result, heirs: HEIRS, estateItems: items, priorGifts: [] })!;
    for (const name of ["서초동 아파트", "송파동 상가건물"]) {
      expect(codeOf(name)).toBe("");
      expect(bp1.rows.find((r) => r.locationOrName === name)!.typeCode).toBe("");
    }
    expect(bp2[0].notes.some((n) => n.includes("재산종류코드"))).toBe(true);
  });
  it("B-2: 토지는 02, 빈칸이 없으면 코드 주석도 없다", () => {
    expect(codeOf("양평군 토지")).toBe("02");
    const only = buildBuppyo2Data(run([land]), HEIRS, [land], []);
    expect(only[0].notes.some((n) => n.includes("재산종류코드"))).toBe(false);
  });
});

describe("C·D — 부표 2 ⑥·⑦", () => {
  const gift = (doneeId: string, giftAmount: number) =>
    ({ giftDate: "2023-03-09", isHeir: true, doneeId, giftAmount, giftTaxPaid: 0 }) as PriorGift;
  // 교재 사례의 상속인별 본래상속·추정상속·사전증여 — ⑧ = 19.99억 · 15.80억 · 8.71억
  const result = {
    taxableEstateValue: 4_155_000_000,
    appliedLawDate: "2026-02-10",
    deductionDetail: { spouseDeductionDetail: { legalShareTable: { numerator: 3_920_000_000 } } },
    heirAllocationResult: {
      usedLegalShareFallback: false,
      perHeir: {
        sp: { grossInheritance: 1_924_000_000, presumedAmount: 75_000_000 },
        c1: { grossInheritance: 1_130_000_000, presumedAmount: 50_000_000 },
        c2: { grossInheritance: 821_000_000, presumedAmount: 50_000_000 },
      },
    },
  } as unknown as InheritanceTaxResult;
  const bp2 = buildBuppyo2Data(result, HEIRS, [], [gift("c1", 400_000_000)], [], "2026-02-10");

  it("C-1: ⑦ = ⑧ ÷ 상속인 ⑧의 합", () => {
    expect(bp2.map((d) => d.sectionA.actualShareAmount)).toEqual([1_999_000_000, 1_580_000_000, 871_000_000]);
    expect(bp2.map((d) => (d.sectionA.actualShareRatio * 100).toFixed(2))).toEqual(["44.92", "35.51", "19.57"]);
  });
  it("D-1: ⑥은 배우자 상속공제 한도 기준액 × 지분 그대로, 근거를 주석으로 알린다", () => {
    expect(bp2[0].sectionA.legalShareAmount).toBe(1_680_000_000);
    expect(bp2[0].notes.some((n) => n.startsWith("⑥") && n.includes("배우자 상속공제 한도"))).toBe(true);
    expect(bp2[0].notes.some((n) => n.startsWith("⑦"))).toBe(true);
  });
});
