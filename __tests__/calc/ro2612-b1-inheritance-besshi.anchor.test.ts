/**
 * RO2612 B1 — 상속 별지 제9호서식·부표2·부표3 칸 값이 엔진과 맞는지 (실제 calcInheritanceTax 경유).
 *
 * - pdf-besshi-inheritance-01: 기본 모드(협의분할 OFF)의 장례비·「공과금+채무」가 부표3에 실린다.
 * - pdf-besshi-inheritance-07: 비거주자(§14②)는 엔진이 공제하지 않은 장례비·무담보 채무를 부표3에 싣지 않는다.
 * - pdf-besshi-inheritance-02: 별지9호 ㉞ = 엔진 신고세액공제(creditDetail.filingCredit).
 * - pdf-besshi-inheritance-05: 별지9호 ㉛ = 조특법 §30의5·§30의6 특례 증여세액공제, ㉙ = ㉚ + ㉛.
 * - pdf-besshi-inheritance-03·06: 부표2는 §13 기간이 지난 증여를 빼고, 특례 증여는 ㉖·㉗로 나눈다.
 * - pdf-besshi-inheritance-12: 가상자산 재산종류코드 13.
 * - view-inheritance-02: 별지9호 ㊹ = 분납 카드와 같은 한도 조정값, 한도 초과 입력은 ⑧에서 막는다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { buildLegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import { inheritanceSplitPaymentFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { validateInheritanceSplitPaymentLimit } from "@/lib/calc/inheritance-validate";
import { toEstateItemTypeCode } from "@/components/calc/results/inheritance-filing-form-helpers";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-05-03";
const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1965-01-01" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01" },
] as Heir[];
const ESTATE = [
  {
    id: "land",
    category: "real_estate_land",
    name: "토지",
    marketValue: 3_000_000_000,
    heirAllocations: [
      { heirId: "sp", amount: 1_800_000_000 },
      { heirId: "c1", amount: 1_200_000_000 },
    ],
  },
] as EstateItem[];

function run(over: Partial<InheritanceTaxInput> & { credit?: Record<string, unknown> } = {}): InheritanceTaxResult {
  const { credit, ...rest } = over;
  const gifts = (rest.preGiftsWithin10Years ?? []) as PriorGift[];
  const raw = calcInheritanceTax({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: ESTATE,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    exemptions: [],
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: {
      heirs: HEIRS,
      spouseActualAmount: 1_800_000_000,
      netFinancialAssets: 0,
      cohabitHouseStdPrice: 0,
      farmingAssetValue: 0,
      familyBusinessValue: 0,
    },
    creditInput: { priorGifts: gifts, isFiledOnTime: true, ...(credit ?? {}) },
    ...rest,
  } as unknown as InheritanceTaxInput);
  // 화면·PDF는 API JSON을 받는다 — 직렬화 경유
  return JSON.parse(JSON.stringify(raw)) as InheritanceTaxResult;
}

const bp3Sum = (d: ReturnType<typeof buildBuppyo3Data>) => d.debtTotal + d.utilityTotal + d.funeralTotal;

describe("pdf-besshi-inheritance-01 — 기본 모드(협의분할 OFF) 장례비·채무가 부표3에 실린다", () => {
  const form = {
    debtItems: undefined,
    funeralExpense: "8000000",
    funeralBonganExpense: "",
    funeralIncludesBongan: false,
    debts: "300000000",
  };

  it("⑦ 「채무·공과금」 3억 · ⑰ 장례비 800만 = 엔진 장례·채무 차감", () => {
    const legacy = buildLegacyFuneralDebtInput(form)!;
    const r = run({ ...legacy });
    expect(r.deductedBeforeAggregation).toBe(308_000_000);
    const d = buildBuppyo3Data(r, undefined, legacy);
    expect(d.debtRows).toEqual([{ kindLabel: "채무·공과금", amount: 300_000_000 }]);
    expect(d.debtTotal).toBe(300_000_000);
    expect(d.funeralTotal).toBe(8_000_000);
    expect(d.combinedDebtUtilityRow).toBe(true);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("봉안 금액 별도 입력(§9②2호) — 식대 800만 + 봉안 300만 = ⑰ 1,100만 (엔진 분기와 같다)", () => {
    const legacy = buildLegacyFuneralDebtInput({ ...form, funeralBonganExpense: "3000000" })!;
    const r = run({ ...legacy });
    const d = buildBuppyo3Data(r, undefined, legacy);
    expect(d.funeralTotal).toBe(11_000_000);
    expect(d.funeralRows.map((x) => x.amount)).toEqual([8_000_000, 3_000_000]);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("장례비 미입력이면 ⑰ 최소 500만(§9②1호) — 엔진과 같다", () => {
    const legacy = buildLegacyFuneralDebtInput({ ...form, funeralExpense: "" })!;
    const r = run({ ...legacy });
    const d = buildBuppyo3Data(r, undefined, legacy);
    expect(d.funeralTotal).toBe(5_000_000);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("§14 담보채무 자동도출분이 있어도 기본 모드 금액을 버리지 않는다", () => {
    const legacy = buildLegacyFuneralDebtInput(form)!;
    const estate = [
      {
        ...ESTATE[0],
        deductSecuredClaimAsDebt: true,
        mortgageAmount: 50_000_000,
      },
    ] as unknown as EstateItem[];
    const r = run({ ...legacy, estateItems: estate });
    expect(r.collateralDebtDetail?.length).toBe(1);
    const d = buildBuppyo3Data(r, undefined, legacy);
    expect(d.debtRows[0]).toEqual({ kindLabel: "채무·공과금", amount: 300_000_000 });
    expect(d.debtTotal).toBe(350_000_000);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("협의분할 ON(debtItems 있음)이면 legacy 입력은 없다", () => {
    const items: DebtItem[] = [{ id: "d1", category: "financial", name: "은행", amount: 1 }];
    expect(buildLegacyFuneralDebtInput({ ...form, debtItems: items })).toBeUndefined();
  });
});

describe("pdf-besshi-inheritance-07 — 비거주자 §14②: 공제되지 않은 장례비·무담보 채무를 싣지 않는다", () => {
  it("협의분할: 은행대출 2억·장례식장 700만·재산세 1천만 → ⑦ 0 · ⑫ 1천만 · ⑰ 0 = 엔진", () => {
    const items: DebtItem[] = [
      { id: "d1", category: "financial", name: "은행대출", amount: 200_000_000 },
      { id: "d2", category: "funeral", name: "장례식장", amount: 7_000_000 },
      { id: "d3", category: "tax", name: "재산세", amount: 10_000_000 },
    ];
    const r = run({ decedentType: "non_resident", debtItems: items });
    expect(r.deductedBeforeAggregation).toBe(10_000_000);
    const d = buildBuppyo3Data(r, items);
    expect(d.debtRows).toEqual([]);
    expect(d.utilityTotal).toBe(10_000_000);
    expect(d.funeralRows).toEqual([]);
    expect(d.funeralTotal).toBe(0);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("공과금만 입력 → 합성 장례비 500만 행을 넣지 않는다", () => {
    const items: DebtItem[] = [{ id: "d3", category: "tax", name: "재산세", amount: 10_000_000 }];
    const r = run({ decedentType: "non_resident", debtItems: items });
    const d = buildBuppyo3Data(r, items);
    expect(d.funeralTotal).toBe(0);
    expect(bp3Sum(d)).toBe(r.deductedBeforeAggregation);
  });

  it("기본 모드: 미분류 「공과금+채무」·장례비 모두 배제 → 부표3 0", () => {
    const legacy = buildLegacyFuneralDebtInput({
      debtItems: undefined,
      funeralExpense: "8000000",
      funeralBonganExpense: "",
      funeralIncludesBongan: false,
      debts: "300000000",
    })!;
    const r = run({ ...legacy, decedentType: "non_resident" });
    expect(r.deductedBeforeAggregation).toBe(0);
    const d = buildBuppyo3Data(r, undefined, legacy);
    expect(bp3Sum(d)).toBe(0);
    expect(d.combinedDebtUtilityRow).toBe(false);
  });
});

describe("pdf-besshi-inheritance-02·05 — 별지9호 ㉘ 세액공제가 엔진 결정세액과 맞는다", () => {
  it("02 외국납부세액공제가 있으면 ㉞ = 엔진 신고세액공제, ㉕ − ㉘ = 결정세액", () => {
    const r = run({ credit: { foreignTaxPaid: 50_000_000, foreignInheritanceTaxBase: 1_000_000_000 } });
    const v = buildFilingForm9Data(r, HEIRS, DEATH).values;
    expect(v["㉞"]).toBe(r.creditDetail.filingCredit);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
  });

  it("05 창업자금 특례 증여 기납부세액 → ㉛ = 특례 공제 3천만, ㉙ = ㉚ + ㉛, ㉕ − ㉘ = 결정세액", () => {
    const gifts = [
      {
        giftDate: "2015-01-01", isHeir: true, giftAmount: 500_000_000, giftTaxBase: 0,
        giftTaxPaid: 30_000_000, doneeId: "c1", beneficiaryType: "heir", specialTreatmentType: "startup",
      },
    ] as PriorGift[];
    const r = run({ preGiftsWithin10Years: gifts });
    expect(r.creditDetail.specialTreatmentCredit).toBe(30_000_000);
    const v = buildFilingForm9Data(r, HEIRS, DEATH).values;
    expect(v["㉛"]).toBe(30_000_000);
    expect(v["㉙"]).toBe(v["㉚"] + v["㉛"]);
    expect(v["㉞"]).toBe(r.creditDetail.filingCredit);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
  });
});

describe("pdf-besshi-inheritance-03·06 — 부표2 가산하는 증여재산가액", () => {
  it("03 §13 합산 기간(상속인 10년)이 지난 증여는 ⑧·나 명세·㉕·㉘에 넣지 않는다", () => {
    const gifts = [
      {
        giftDate: "2010-01-01", isHeir: true, giftAmount: 300_000_000, giftTaxBase: 250_000_000,
        giftTaxPaid: 40_000_000, doneeId: "c1", beneficiaryType: "heir",
      },
    ] as PriorGift[];
    const r = run({ preGiftsWithin10Years: gifts });
    const c1 = buildBuppyo2Data(r, HEIRS, ESTATE, gifts, [], DEATH).find((x) => x.heirId === "c1")!;
    expect(c1.sectionTotal.priorGift13).toBe(0);
    expect(c1.sectionA.actualShareAmount).toBe(1_200_000_000);
    expect(c1.sectionTotal.total).toBe(1_200_000_000);
    expect(c1.itemRows.some((row) => row.kindCode === "A21")).toBe(false);
  });

  it("03 기간 안 증여는 그대로 가산한다", () => {
    const gifts = [
      { giftDate: "2020-01-01", isHeir: true, giftAmount: 300_000_000, giftTaxBase: 250_000_000, giftTaxPaid: 40_000_000, doneeId: "c1", beneficiaryType: "heir" },
    ] as PriorGift[];
    const r = run({ preGiftsWithin10Years: gifts });
    const c1 = buildBuppyo2Data(r, HEIRS, ESTATE, gifts, [], DEATH).find((x) => x.heirId === "c1")!;
    expect(c1.sectionTotal.priorGift13).toBe(300_000_000);
  });

  it("06 창업자금 특례는 ㉖ §30의5, 가업승계 특례는 ㉗ §30의6 — 기간과 관계없이 가산(조특법 §30의5⑨·§30의6⑤)", () => {
    const gifts = [
      // 2006-06-01 — §30의5 신설(2006.1.1.) 뒤 · 10년(2016-05-03) 밖. 신설 전 날짜는 ⑧·⑫가 막는다
      { giftDate: "2006-06-01", isHeir: true, giftAmount: 500_000_000, giftTaxBase: 0, giftTaxPaid: 0, doneeId: "c1", beneficiaryType: "heir", specialTreatmentType: "startup" },
      { giftDate: "2015-01-01", isHeir: true, giftAmount: 200_000_000, giftTaxBase: 0, giftTaxPaid: 0, doneeId: "c1", beneficiaryType: "heir", specialTreatmentType: "family_business" },
    ] as PriorGift[];
    const r = run({ preGiftsWithin10Years: gifts });
    const c1 = buildBuppyo2Data(r, HEIRS, ESTATE, gifts, [], DEATH).find((x) => x.heirId === "c1")!;
    expect(c1.sectionTotal.priorGift13).toBe(0);
    expect(c1.sectionTotal.priorGift30_5).toBe(500_000_000);
    expect(c1.sectionTotal.priorGift30_6).toBe(200_000_000);
    expect(c1.sectionTotal.total).toBe(1_200_000_000 + 700_000_000);
    expect(c1.sectionA.actualShareAmount).toBe(c1.sectionTotal.total);
  });
});

describe("pdf-besshi-inheritance-12 — 재산종류코드", () => {
  it("가상자산 = 13 (부표1·부표2 작성방법 — 기타재산 12는 13을 뺀 재산)", () => {
    expect(toEstateItemTypeCode("crypto_asset")).toBe("13");
  });
});

describe("view-inheritance-02 — 별지9호 ㊹ 분납액 = 분납 카드 값, 한도 초과 입력은 ⑧에서 막는다", () => {
  const FINAL = 812_860_000; // 최대 분납액 406,430,000
  it("희망액이 비면 최대 분납액", () => {
    expect(inheritanceSplitPaymentFilingAmount(FINAL, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", foreignAddressHeir: undefined })).toBe(406_430_000);
  });
  it("한도 안 희망액은 그대로", () => {
    expect(inheritanceSplitPaymentFilingAmount(FINAL, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "100000000", foreignAddressHeir: undefined })).toBe(100_000_000);
  });
  it("연부연납 ON·분납 OFF·결정세액 1천만 이하면 ㊹ 없음", () => {
    expect(inheritanceSplitPaymentFilingAmount(FINAL, { installmentEnabled: true, splitPaymentEnabled: true, splitPaymentAmount: "", foreignAddressHeir: undefined })).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(FINAL, { installmentEnabled: false, splitPaymentEnabled: false, splitPaymentAmount: "1", foreignAddressHeir: undefined })).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(9_000_000, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", foreignAddressHeir: undefined })).toBeUndefined();
  });
  it("⑧ 희망액이 최대 분납액을 넘으면 오류, 한도 안·빈칸은 통과", () => {
    const over = validateInheritanceSplitPaymentLimit({ finalTax: FINAL }, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "900000000", foreignAddressHeir: undefined });
    expect(over).toContain("406,430,000");
    expect(validateInheritanceSplitPaymentLimit({ finalTax: FINAL }, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "406430000", foreignAddressHeir: undefined })).toBeNull();
    expect(validateInheritanceSplitPaymentLimit({ finalTax: FINAL }, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", foreignAddressHeir: undefined })).toBeNull();
    expect(validateInheritanceSplitPaymentLimit({ finalTax: FINAL }, { installmentEnabled: true, splitPaymentEnabled: true, splitPaymentAmount: "900000000", foreignAddressHeir: undefined })).toBeNull();
  });
  it("별지9호 ㊹ 행에 그 값이 찍힌다", () => {
    const r = run();
    const amt = inheritanceSplitPaymentFilingAmount(r.finalTax, { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", foreignAddressHeir: undefined });
    const row = buildFilingForm9Data(r, HEIRS, DEATH, undefined, undefined, amt).rightRows.find((x) => x.number === "㊹")!;
    expect(row.amount).toBeGreaterThan(0);
    expect(row.display).toBe("amount");
  });
});
