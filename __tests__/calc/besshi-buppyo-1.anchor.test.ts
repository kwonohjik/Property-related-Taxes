/**
 * 별지 제9호서식 부표 1 「상속세과세가액계산명세서」 데이터 anchor.
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §1.1 · §1.2 · §2 · §4.1(A1~A8)
 */
import { describe, it, expect } from "vitest";
import { buildBuppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import type { Buppyo1Data } from "@/lib/calc/besshi-buppyo-1-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { buildBuppyo4Data } from "@/lib/calc/besshi-buppyo-4-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { DebtItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SPOUSE: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1950-01-01", gender: "female", isHeir: true };
const CHILD: Heir = { id: "c", relation: "child", name: "자녀", birthDate: "1975-01-01", gender: "male", isHeir: true };
const LEGATEE: Heir = { id: "x", relation: "legatee", name: "친구", birthDate: "1980-01-01", isHeir: false };

interface Case {
  deathDate?: string;
  decedentType?: "resident" | "non_resident";
  heirs?: Heir[];
  estateItems: EstateItem[];
  priorGifts?: PriorGift[];
  debtItems?: DebtItem[];
  legacy?: LegacyFuneralDebtInput;
  exemptions?: ExemptionCheckedItem[];
  presumedItems?: PresumedInheritanceItem[];
}

function run(c: Case) {
  const deathDate = c.deathDate ?? "2026-03-10";
  const heirs = c.heirs ?? [SPOUSE, CHILD];
  const legacy = c.debtItems
    ? undefined
    : (c.legacy ?? { funeralExpense: 0, funeralIncludesBongan: false, debts: 0 });
  const result = calcInheritanceTax({
    decedentType: c.decedentType ?? "resident",
    deathDate,
    estateItems: c.estateItems,
    funeralExpense: legacy?.funeralExpense ?? 0,
    funeralBonganExpense: legacy?.funeralBonganExpense,
    funeralIncludesBongan: false,
    debts: legacy?.debts ?? 0,
    debtItems: c.debtItems,
    exemptions: c.exemptions,
    presumedItems: c.presumedItems,
    preGiftsWithin10Years: c.priorGifts ?? [],
    heirs,
    deductionInput: { heirs, deathDate },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  const data = buildBuppyo1Data({
    result, heirs, estateItems: c.estateItems, priorGifts: c.priorGifts ?? [],
    debtItems: c.debtItems, legacyFuneralDebt: legacy, deathDate,
  })!;
  return { result, data, heirs, legacy, deathDate };
}

const sumRows = (data: Buppyo1Data, ...codes: string[]) =>
  data.rows.filter((r) => codes.includes(r.kindCode)).reduce((s, r) => s + r.valuatedAmount, 0);

const gift = (over: Partial<PriorGift>): PriorGift =>
  ({ giftDate: "2025-01-10", isHeir: true, giftAmount: 0, giftTaxPaid: 0, ...over }) as PriorGift;

/** 여러 원인이 섞인 기본 사례 — 협의분할 양쪽·추정상속·비과세·불산입·사전증여 */
const MIXED: Case = {
  heirs: [SPOUSE, CHILD, LEGATEE],
  estateItems: [
    {
      id: "land", category: "real_estate_land", name: "토지", marketValue: 1_000_000_000,
      estateAddress: { road: "세종특별자치시 국세청로 8-14", jibun: "나성동 1" },
      heirAllocations: [{ heirId: "c", amount: 700_000_000 }, { heirId: "x", amount: 300_000_000 }],
    },
    {
      id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 900_000_000, areaSqm: 84.99,
      estateAddress: { jibun: "어진동 100", dong: "101동", ho: "1203" },
      heirAllocations: [{ heirId: "s", amount: 900_000_000 }],
    },
    { id: "ls", category: "listed_stock", name: "상장전자", companyName: "(주)상장", listedStockAvgPrice: 50_000, listedStockShares: 1_000 },
    { id: "cash", category: "cash", name: "", marketValue: 500_000_000, heirAllocations: [{ heirId: "c", amount: 500_000_000 }] },
  ],
  presumedItems: [{ id: "pd", category: "deposit", amountWithin1Y: 500_000_000, amountWithin2Y: 0, verifiedUseAmount: 100_000_000 }],
  exemptions: [
    { ruleId: "inh_forest_burial", claimedAmount: 100_000_000, claimedAreaM2: 3_000 },
    { ruleId: "inh_state_bequest", claimedAmount: 50_000_000 },
    { ruleId: "inh_public_interest", claimedAmount: 30_000_000 },
  ],
  priorGifts: [
    gift({ doneeId: "c", giftAmount: 200_000_000, propertyCategory: "cash" }),
    gift({ doneeId: "x", isHeir: false, giftAmount: 40_000_000, giftDate: "2024-05-01", doneeRelation: "none" }),
  ],
  debtItems: [
    { id: "t", category: "tax", name: "종합소득세", amount: 3_000_000 },
    { id: "f", category: "funeral", name: "장례식장", amount: 8_000_000 },
    { id: "p", category: "personal", name: "사채", amount: 20_000_000 },
  ],
};

describe("부표 1 — 합계 등식(섞인 사례)", () => {
  const { result, data, heirs, legacy, deathDate } = run(MIXED);
  const b = data.b;

  it("A1 · ㉙ = 과세가액 = 별지9호 ⑱", () => {
    const form9 = buildFilingForm9Data(result, heirs, deathDate);
    expect(b["29"]).toBe(result.taxableEstateValue);
    expect(b["29"]).toBe(form9.leftRows.find((r) => r.number === "⑱")!.amount);
  });

  it("A2 · ⑩ = 상속재산 행 합, ⑪ = A13 행 합 = 부표4 합계, ⑫ = ⑩+⑪", () => {
    expect(b["10"]).toBe(result.grossEstateValue);
    expect(sumRows(data, "A11", "A12", "B13")).toBe(b["10"]);
    expect(b["11"]).toBeGreaterThan(0);
    expect(sumRows(data, "A13")).toBe(b["11"]);
    expect(b["11"]).toBe(buildBuppyo4Data(result)!.total);
    expect(b["12"]).toBe(b["10"] + b["11"]);
  });

  it("A3 · ⑨ = 행 합 = ⑫+㉕", () => {
    expect(data.rowsTotal).toBe(data.rows.reduce((s, r) => s + r.valuatedAmount, 0));
    expect(data.rowsTotal).toBe(b["12"] + b["25"]);
  });

  it("A4 · ㉕ = ㉖+㉗+㉘ = 가산 증여 행 합 = 엔진 값", () => {
    expect(b["25"]).toBe(result.priorGiftAggregated);
    expect(b["25"]).toBe(b["26"] + b["27"] + b["28"]);
    expect(sumRows(data, "A21", "A22", "A23", "A24")).toBe(b["25"]);
    expect(b["25"]).toBe(240_000_000);
  });

  it("A5 · ㉒·㉓·㉔ = 부표3 ⑫·⑰·⑦, ㉑ = 차감액", () => {
    const bp3 = buildBuppyo3Data(result, MIXED.debtItems, legacy);
    expect([b["22"], b["23"], b["24"]]).toEqual([bp3.utilityTotal, bp3.funeralTotal, bp3.debtTotal]);
    expect([b["22"], b["23"], b["24"]]).toEqual([3_000_000, 8_000_000, 20_000_000]);
    expect(b["21"]).toBe(result.deductedBeforeAggregation);
  });

  it("A6 · ⑬+⑰ = 비과세·불산입 합, 칸별 분류", () => {
    expect([b["14"], b["15"], b["16"]]).toEqual([100_000_000, 50_000_000, 0]);
    expect([b["18"], b["19"], b["20"]]).toEqual([30_000_000, 0, 0]);
    expect(b["13"]).toBe(b["14"] + b["15"] + b["16"]);
    expect(b["17"]).toBe(b["18"] + b["19"] + b["20"]);
    expect(b["13"] + b["17"]).toBe(result.exemptAmount);
  });

  it("A7 · ㉙ = ⑫ − (⑬+⑰+㉑) + ㉕", () => {
    expect(b["29"]).toBe(b["12"] - (b["13"] + b["17"] + b["21"]) + b["25"]);
    expect(data.notes.join()).not.toContain("㉙");
  });

  it("① 재산구분코드 — 협의분할 양쪽은 2행, 그 밖 1행", () => {
    const rows = data.rows.filter((r) => r.source === "estate");
    expect(rows.map((r) => [r.kindCode, r.valuatedAmount])).toEqual([
      ["A11", 700_000_000],
      ["A12", 300_000_000],
      ["A11", 900_000_000],
      ["A11", 50_000_000],
      ["A11", 500_000_000],
    ]);
  });

  it("②~⑧ 칸 — 주택 번호 빈칸, 소재지·법인명·분류명, 상장 수량·단가", () => {
    const [landA, , apt, ls, cash] = data.rows;
    expect(landA).toMatchObject({ typeCode: "02", locationOrName: "세종특별자치시 국세청로 8-14", quantityOrArea: null, bizNo: "", unitPrice: null, valuationMethodCode: "01" });
    expect(apt).toMatchObject({ typeCode: "", locationOrName: "어진동 100 101동 1203", quantityOrArea: 84.99 });
    expect(ls).toMatchObject({ typeCode: "09", locationOrName: "(주)상장", quantityOrArea: 1_000, unitPrice: 50_000, valuatedAmount: 50_000_000 });
    expect(cash).toMatchObject({ typeCode: "01", locationOrName: "현금", valuationMethodCode: "06" });
  });

  it("추정상속·사전증여 행 — 코드 A13 / A21·A22 · ⑧은 추정상속 빈칸, 사전증여는 부표 2와 같은 값", () => {
    const presumed = data.rows.find((r) => r.source === "presumed")!;
    expect(presumed).toMatchObject({ kindCode: "A13", typeCode: "", locationOrName: "현금·예금·유가증권 인출·처분액", valuationMethodCode: "" });
    const gifts = data.rows.filter((r) => r.source === "gift");
    expect(gifts.map((r) => [r.kindCode, r.typeCode, r.valuationMethodCode])).toEqual([
      ["A21", "01", "06"],
      ["A22", "12", "08"],
    ]);
  });

  it("주석 — 비과세는 계산표에만 · 주택 번호 · 항상 문구", () => {
    const text = data.notes.join("\n");
    expect(text).toContain("⑬~⑳");
    expect(text).toContain("재산종류코드");
    expect(text).toContain("국외자산");
    expect(data.notes.every((n) => !n.includes("A12로 구분되지"))).toBe(true);
  });
});

describe("부표 1 — 고정값(설계 §4.1)", () => {
  const house = (value: number): EstateItem => ({ id: "h", category: "cash", name: "예금", marketValue: value });

  it("채무 초과 — ㉑ 505,000,000 · ㉙ 800,000,000 · 초과 205,000,000 주석 · ㉔ 합산 입력 주석", () => {
    const { data, result } = run({
      estateItems: [house(300_000_000)],
      legacy: { funeralExpense: 0, funeralIncludesBongan: false, debts: 500_000_000 },
      priorGifts: [gift({ doneeId: "c", giftAmount: 800_000_000, giftDate: "2020-01-01" })],
    });
    expect(data.b["21"]).toBe(505_000_000);
    expect(data.b["21"]).toBe(result.deductedBeforeAggregation);
    expect(data.b["24"]).toBe(500_000_000);
    expect(data.b["22"]).toBe(0);
    expect(data.b["29"]).toBe(800_000_000);
    const formula = data.b["12"] - (data.b["13"] + data.b["17"] + data.b["21"]) + data.b["25"];
    expect(data.b["29"] - formula).toBe(result.debtExcessDisregarded);
    expect(result.debtExcessDisregarded).toBe(205_000_000);
    expect(data.notes.join()).toContain("205,000,000원");
    expect(data.notes.join()).toContain("없는 것으로");
    expect(data.notes.join()).toContain("합친 금액");
  });

  const GIFT_CASE: PriorGift[] = [
    gift({ isHeir: false, giftAmount: 70_000_000, giftDate: "2025-01-10", doneeRelation: "none" }),
    gift({ doneeId: "c", giftAmount: 90_000_000, giftDate: "2010-01-10" }),
    gift({ doneeId: "c", giftAmount: 1_000_000_000, giftDate: "2010-06-01", specialTreatmentType: "startup" }),
  ];

  it("증여 — ㉕ 1,070,000,000 (기간 지난 9천만 제외) · A8 반례: 수증자 없는 증여는 부표2에 없다", () => {
    const { data, result, heirs } = run({ estateItems: [house(3_000_000_000)], priorGifts: GIFT_CASE });
    expect([data.b["25"], data.b["26"], data.b["27"], data.b["28"]]).toEqual([1_070_000_000, 70_000_000, 1_000_000_000, 0]);
    expect(data.rows.filter((r) => r.source === "gift").map((r) => r.kindCode)).toEqual(["A22", "A23"]);
    const bp2 = buildBuppyo2Data(result, heirs, [house(3_000_000_000)], GIFT_CASE, [], "2026-03-10");
    const bp2Gifts = bp2.reduce((s, h) => s + h.sectionTotal.priorGift13 + h.sectionTotal.priorGift30_5 + h.sectionTotal.priorGift30_6, 0);
    expect(bp2Gifts).toBe(1_000_000_000);
  });

  it("비거주자 — ㉒ 3,000,000 · ㉓ 0 · ㉔ 0", () => {
    const { data, result } = run({
      decedentType: "non_resident",
      estateItems: [house(1_000_000_000)],
      debtItems: [
        { id: "t", category: "tax", name: "공과금", amount: 3_000_000 },
        { id: "f", category: "funeral", name: "장례", amount: 9_000_000 },
        { id: "p", category: "personal", name: "사채", amount: 20_000_000 },
      ],
    });
    expect([data.b["21"], data.b["22"], data.b["23"], data.b["24"]]).toEqual([3_000_000, 3_000_000, 0, 0]);
    expect(data.b["21"]).toBe(result.deductedBeforeAggregation);
  });

  it("2000년 전 — ㉑ 1,005,000,000 · ㉙ 0 · 0원 처리 주석", () => {
    const { data, result } = run({
      deathDate: "1999-05-01",
      estateItems: [house(100_000_000)],
      debtItems: [{ id: "p", category: "personal", name: "사채", amount: 1_000_000_000 }],
      priorGifts: [gift({ doneeId: "c", giftAmount: 100_000_000, giftDate: "1998-01-01" })],
    });
    expect(data.b["21"]).toBe(1_005_000_000);
    expect(data.b["29"]).toBe(0);
    expect(data.b["12"] - data.b["21"] + data.b["25"]).toBe(-805_000_000);
    expect(result.debtExcessDisregarded ?? 0).toBe(0);
    expect(data.notes.join()).toContain("805,000,000원");
    expect(data.notes.join()).toContain("0원보다 작으면");
  });
});

describe("부표 1 — A8 부표2와 같은 값(전부 협의분할 · 수증자가 모두 상속인)", () => {
  const estateItems: EstateItem[] = [
    { id: "a", category: "cash", name: "현금", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "s", amount: 800_000_000 }, { heirId: "c", amount: 1_200_000_000 }] },
  ];
  const exemptions: ExemptionCheckedItem[] = [
    { ruleId: "inh_forest_burial", claimedAmount: 90_000_000, claimedAreaM2: 100 },
    { ruleId: "inh_public_interest", claimedAmount: 30_000_001 },
  ];
  const priorGifts = [
    gift({ doneeId: "c", giftAmount: 200_000_000 }),
    gift({ doneeId: "s", giftAmount: 1_000_000_000, giftDate: "2012-01-01", specialTreatmentType: "family_business" }),
  ];
  const { data, result, heirs, deathDate } = run({ estateItems, exemptions, priorGifts });
  const bp2 = buildBuppyo2Data(result, heirs, estateItems, priorGifts, exemptions, deathDate);
  const total = (f: (t: (typeof bp2)[number]["sectionTotal"]) => number) => bp2.reduce((s, h) => s + f(h.sectionTotal), 0);

  it("부표2 ⑲~㉔ 합 = ⑭~⑳, ㉕~㉗ 합 = ㉖~㉘", () => {
    expect([
      total((t) => t.nonTaxableFarmland), total((t) => t.nonTaxablePublic), total((t) => t.nonTaxableOther),
      total((t) => t.exclusionPublicCorp), total((t) => t.exclusionPublicTrust), total((t) => t.exclusionOther),
    ]).toEqual([data.b["14"], data.b["15"], data.b["16"], data.b["18"], data.b["19"], data.b["20"]]);
    expect([total((t) => t.priorGift13), total((t) => t.priorGift30_5), total((t) => t.priorGift30_6)])
      .toEqual([data.b["26"], data.b["27"], data.b["28"]]);
    expect(data.b["28"]).toBe(1_000_000_000);
  });

  it("사전증여 행 ⑧ = 부표2 ⑯ — 고른 코드도 두 부표에 같이 적는다", () => {
    const chosen = [gift({ doneeId: "c", giftAmount: 200_000_000, propertyCategory: "real_estate_apartment", valuationMethodCode: "02" })];
    const r = run({ estateItems, priorGifts: chosen });
    const bp2Gift = buildBuppyo2Data(r.result, r.heirs, estateItems, chosen, [], r.deathDate)
      .flatMap((h) => h.itemRows)
      .filter((row) => row.kindCode.startsWith("A2"));
    expect([r.data.rows.find((row) => row.source === "gift")!.valuationMethodCode, ...bp2Gift.map((row) => row.valuationMethodCode)]).toEqual(["02", "02"]);
  });
});

describe("부표 1 — 행 규칙", () => {
  const land = (allocs: EstateItem["heirAllocations"], over: Partial<EstateItem> = {}): EstateItem => ({
    id: "l", category: "real_estate_land", name: "토지", marketValue: 1_000_000_000, heirAllocations: allocs, ...over,
  });
  const heirs = [CHILD, LEGATEE];

  it("2행 ⑤ — 그 묶음의 배분 모두에 면적이 있으면 합, 아니면 빈칸(전체 면적을 나누지 않는다)", () => {
    const { data } = run({
      heirs,
      estateItems: [land([{ heirId: "c", amount: 600_000_000, areaM2: 60.5 }, { heirId: "x", amount: 400_000_000 }], { areaSqm: 100 })],
    });
    expect(data.rows.map((r) => [r.kindCode, r.quantityOrArea])).toEqual([["A11", 60.5], ["A12", null]]);
  });

  it("1행 ⑤ — 전체 면적이 없으면 배분 면적 합(모두 입력한 때만)", () => {
    const both = run({ heirs, estateItems: [land([{ heirId: "c", amount: 600_000_000, areaM2: 60.1 }, { heirId: "c", amount: 400_000_000, areaM2: 40.2 }])] });
    expect(both.data.rows[0].quantityOrArea).toBe(100.3);
    const one = run({ heirs, estateItems: [land([{ heirId: "c", amount: 600_000_000, areaM2: 60.1 }, { heirId: "c", amount: 400_000_000 }])] });
    expect(one.data.rows[0].quantityOrArea).toBeNull();
  });

  it("협의분할 미입력 — 1행 A11", () => {
    const { data } = run({ heirs, estateItems: [land(undefined)] });
    expect(data.rows.map((r) => [r.kindCode, r.valuatedAmount])).toEqual([["A11", 1_000_000_000]]);
  });

  it("상속인 아닌 사람만 받음 — 1행 A12", () => {
    const { data } = run({ heirs, estateItems: [land([{ heirId: "x", amount: 1_000_000_000 }])] });
    expect(data.rows.map((r) => r.kindCode)).toEqual(["A12"]);
  });

  it("양쪽인데 배분 합 ≠ 평가액 — 1행 ① 빈칸 + 주석", () => {
    const { data, result } = run({ heirs, estateItems: [land([{ heirId: "c", amount: 600_000_000 }, { heirId: "x", amount: 100_000_000 }])] });
    expect(data.rows.map((r) => [r.kindCode, r.valuatedAmount])).toEqual([["", 1_000_000_000]]);
    expect(data.b["10"]).toBe(result.grossEstateValue);
    expect(data.notes.join()).toContain("① 재산구분코드");
  });

  it("구 §12 2호 문화재 — 그 재산 행 ① B13, 금액은 ⑯", () => {
    const { data, result } = run({
      deathDate: "2022-05-01",
      estateItems: [
        { id: "m", category: "real_estate_building", name: "지정문화재", marketValue: 100_000_000, culturalHeritageType: "designated" },
        { id: "c", category: "cash", name: "현금", marketValue: 900_000_000 },
      ],
    });
    expect(data.rows.map((r) => r.kindCode)).toEqual(["B13", "A11"]);
    expect(data.b["16"]).toBe(100_000_000);
    expect(data.b["13"] + data.b["17"]).toBe(result.exemptAmount);
    expect(data.notes.join()).not.toContain("⑬~⑳");
  });

  it("금액만 입력한 상속인 외 유증 — A12 행보다 크면 주석", () => {
    const heirsWithSpouse = [SPOUSE, CHILD, LEGATEE];
    const items = [land(undefined)];
    const result = calcInheritanceTax({
      decedentType: "resident", deathDate: "2026-03-10", estateItems: items, funeralExpense: 0,
      funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs: heirsWithSpouse,
      deductionInput: { heirs: heirsWithSpouse, legateeAmountNonHeir: 100_000_000 }, creditInput: { isFiledOnTime: true },
    } as InheritanceTaxInput);
    const data = buildBuppyo1Data({ result, heirs: heirsWithSpouse, estateItems: items, priorGifts: [] })!;
    expect(data.notes.join()).toContain("A12로 구분되지");
  });

  it("④ — 간편평가 비상장에 남은 정식평가 사업자번호는 싣지 않는다", () => {
    const stock = {
      id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "simple",
      unlistedStockData: { totalShares: 1_000, ownedShares: 100, netAssetValue: 1_000_000_000, weightedNetIncome: 100_000_000 },
      unlistedStockValuationV2: { businessRegistrationNumber: "111-11-11111" },
    } as unknown as EstateItem;
    const { data } = run({ estateItems: [stock, { id: "c", category: "cash", name: "현금", marketValue: 500_000_000 }] });
    expect(data.rows[0]).toMatchObject({ bizNo: "", typeCode: "10", quantityOrArea: 100 });
  });

  it("③ — 정식평가 비상장은 자산명이 비어도 발행 법인명(작성방법 4)", () => {
    const fy = (year: number, taxableIncome: number) => ({
      fiscalYearLabel: `${year}`, fiscalYearEndDate: new Date(`${year}-12-31`), taxableIncome,
    });
    // 정식평가 카드는 item.name 을 쓰지 않는다 — 법인명은 corpName 에만 남는다
    const stock = {
      id: "v2", category: "unlisted_stock", name: "", unlistedValuationMode: "formal",
      unlistedStockValuationV2: {
        corpName: "주식회사 정식평가법인", businessRegistrationNumber: "123-45-67890",
        businessStartDate: new Date("2000-01-01"), evaluationDate: new Date("2026-03-10"),
        faceValuePerShare: 5_000, totalShares: 10_000, ownedShares: 5_000, isRealEstateHeavy: false,
        fiscalYears: [fy(2025, 500_000_000), fy(2024, 300_000_000), fy(2023, 100_000_000)], capitalChanges: [],
        netAssetValueRaw: {
          bsTotalAssets: 1_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
          otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0,
          corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
          otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
        },
        isContinuousLossLastThreeYears: false, capitalizationRate: 0.1, isMaxShareholder: false, companySize: "large",
      },
    } as unknown as EstateItem;
    const { data } = run({ estateItems: [stock] });
    expect(data.rows[0]).toMatchObject({
      locationOrName: "주식회사 정식평가법인", bizNo: "123-45-67890", typeCode: "10", quantityOrArea: 5_000,
    });
    // 협의분할 주석도 ③과 같은 이름으로 부른다
    const split = run({ heirs: [SPOUSE, CHILD, LEGATEE], estateItems: [{ ...stock, heirAllocations: [{ heirId: "c", amount: 1 }, { heirId: "x", amount: 1 }] }] });
    expect(split.data.notes.join()).toContain("주식회사 정식평가법인: 협의분할");
  });

  it("장이 안 나오는 조건 — 배분표 없음·상속인 0명", () => {
    const { result, heirs: h } = run({ estateItems: [land(undefined)] });
    const base = { estateItems: [], priorGifts: [] };
    expect(buildBuppyo1Data({ result: { ...result, heirAllocationResult: undefined }, heirs: h, ...base })).toBeNull();
    expect(buildBuppyo1Data({ result, heirs: [], ...base })).toBeNull();
  });
});
