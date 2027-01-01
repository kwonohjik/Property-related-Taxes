/**
 * 별지 제9호서식 세액공제 칸 ㉘~㊲ — 신고서 리뷰 N-17·N-18·N-19 (inheritance-filing-form-2026-12)
 *
 * 법령(KoreanLaw MCP 현행 본문 확인 2026-12-26):
 *  - 상증법 §28① 「…증여세액(…)은 상속세산출세액에서 공제한다.」
 *  - 상증법 §30③ 「…상속세 산출세액에서 제28조에 따라 공제되는 증여세액 및 제29조에 따라 공제되는 외국 납부세액을
 *    차감한 금액을 한도로 한다.」 영리법인 사전증여의 증여세액공제도 §28 공제다(상속증여세과-544).
 *
 * 세 항목 모두 결정세액은 바꾸지 않는다 — 결정세액 기대값은 고치기 전 실측값이다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const CH: Heir = { id: "c0", relation: "child", name: "자녀", birthDate: "1975-01-01" };
const CO: Heir = { id: "co", relation: "corporate", name: "영리법인" };
const G = (i: number): Heir => ({
  id: `g${i}`,
  relation: "legatee",
  name: `손자${i}`,
  birthDate: `200${i}-01-01`,
  isGenerationSkipBeneficiary: true,
});

const land = (id: string, heirId: string, v: number, appraised = false): EstateItem =>
  ({
    id,
    category: "real_estate_land",
    name: id,
    ...(appraised ? { appraisedValue: v } : { marketValue: v }),
    heirAllocations: [{ heirId, amount: v }],
  }) as EstateItem;

/** 화면 자동값과 같은 증여세 산출세액을 채운 사전증여 */
function filled(gifts: PriorGift[], heirs: Heir[]): PriorGift[] {
  const out = gifts.map((g) => ({ ...g }));
  out.forEach((g, i) => {
    const tax = autoComputePriorGiftTaxInList(out, i, heirs);
    if (g.beneficiaryType === "corporate") g.corporateGiftComputedTax = tax;
    else g.giftTaxPaid = tax;
  });
  return out;
}

const childGift = (amount: number): PriorGift =>
  ({ giftDate: "2022-03-01", giftAmount: amount, giftTaxPaid: 0, doneeId: "c0", isHeir: true, beneficiaryType: "heir", doneeRelation: "lineal_descendant" }) as PriorGift;
const corpGift = (amount: number): PriorGift =>
  ({ giftDate: "2024-03-01", giftAmount: amount, giftTaxPaid: 0, doneeId: "co", isHeir: false, beneficiaryType: "corporate" }) as PriorGift;

function run(
  heirs: Heir[],
  estateItems: EstateItem[],
  gifts: PriorGift[],
  extra: Partial<InheritanceTaxInput> = {},
  credit: Partial<InheritanceTaxInput["creditInput"]> = {},
) {
  const priorGifts = filled(gifts, heirs);
  const result = calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2026-03-05",
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: priorGifts,
    heirs,
    deductionInput: { heirs },
    creditInput: { priorGifts, isFiledOnTime: true, ...credit },
    ...extra,
  } as InheritanceTaxInput);
  const form = buildFilingForm9Data(result, heirs, "2026-03-05");
  const note = (box: string) => [...form.leftRows, ...form.rightRows].find((r) => r.number === box)?.note ?? "";
  return { result, v: form.values, note };
}

/** 서식 산식 — ㉘ = ㉙ + ㉜ + ㉝ + ㉞ + ㉟ · ㊲ = ㉕ − ㉗ − ㉘ + ㊱(0 아래는 0) */
function expectFormSums(v: Record<string, number>, finalTax: number) {
  expect(v["㉙"]).toBe(v["㉚"] + v["㉛"]);
  expect(v["㉘"]).toBe(v["㉙"] + v["㉜"] + v["㉝"] + v["㉞"] + v["㉟"]);
  expect(v["㊲"]).toBe(Math.max(0, v["㉕"] - v["㉗"] - v["㉘"]) + v["㊱"]);
  expect(Math.max(0, v["㉕"] - v["㉘"])).toBe(finalTax);
}

describe("N-17 — ㉚과 ㊲은 같은 금액을 기준으로 한다", () => {
  // 세대생략 수유자 2명 + 영리법인 유증, 채무를 배분하지 않아 증여받은 손자의 과세표준 상당액이 음수.
  // 영리법인 유증이 없으면 ⑧·⑫가 부담할 사람을 고르게 하고(2027-01-01 #7), 고르면 두 값이 갈리지 않는다
  const { result, v, note } = run(
    [G(0), G(1), CO],
    [land("a", "g0", 2_000_000_000), land("b", "g1", 1_000_000_000), land("c", "co", 100_000_000)],
    [{ giftDate: "2022-03-01", giftAmount: 200_000_000, giftTaxPaid: 0, doneeId: "g0", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant" } as PriorGift],
    { debtItems: [{ id: "d", category: "financial", name: "은행채무", amount: 2_500_000_000 }] } as Partial<InheritanceTaxInput>,
  );

  it("전제 — 결정세액은 그대로이고 배부표 ⑫c에는 결정세액에서 빼지 않은 공제가 있다", () => {
    expect(result.finalTax).toBe(225_088_500);
    expect(result.creditDetail.giftTaxCredit).toBe(0);
    expect(result.heirAllocationResult!.perHeir.g0.priorGiftCredit).toBe(20_000_000);
  });

  it("㉚ = 결정세액에서 뺀 증여세액공제, ㉕ − ㉘ = ㊲", () => {
    expect(v["㉚"]).toBe(0);
    expect(v["㊲"]).toBe(225_088_500);
    expectFormSums(v, result.finalTax);
  });

  it("배부표와 다른 금액은 ㉚ 주석에서 확인 필요로 알린다", () => {
    expect(note("㉚")).toContain("20,000,000");
    expect(note("㉚")).toContain("확인 필요");
  });
});

describe("N-18 — ㉚은 산출세액을 넘지 않고 ㉜은 음수가 아니다", () => {
  // 감정평가수수료로 증여 과세표준(9.5억)이 상속세 과세표준(9.45억)보다 크다
  const { result, v, note } = run(
    [CH],
    [land("h", "c0", 300_000_000, true)],
    [childGift(1_000_000_000)],
    { appraisalFee: { realEstateAppraisalFee: 5_000_000 } },
  );

  it("㉚ = ㉙ = ㉘ = ㉕, ㉜ = 0, 결정세액 0", () => {
    expect(v["㉕"]).toBe(223_500_000);
    expect(v["㉚"]).toBe(223_500_000);
    expect(v["㉜"]).toBe(0);
    expect(result.creditDetail.giftTaxCredit).toBe(223_500_000);
    expect(result.creditDetail.foreignTaxCredit).toBe(0);
    expect(result.finalTax).toBe(0);
    expectFormSums(v, result.finalTax);
  });

  it("배부표 ⑫c 합계도 ㉕까지다(종전 224,682,540 — ⑬ 합계 음수 조정) · ⑮ 합계 0", () => {
    const payers = Object.values(result.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
    expect(payers.reduce((s, h) => s + h.priorGiftCredit, 0)).toBe(223_500_000);
    expect(payers.reduce((s, h) => s + h.finalTax, 0)).toBe(0);
  });

  it("영리법인 증여만으로 넘는 경우에도 ㉚은 ㉕까지다", () => {
    const corp = run(
      [CH, CO],
      [land("h", "c0", 300_000_000, true)],
      [corpGift(1_000_000_000)],
      { appraisalFee: { realEstateAppraisalFee: 5_000_000 } },
    );
    expect(corp.result.corporateExemption!.priorGiftCreditAmount).toBe(239_698_492);
    expect(corp.v["㉕"]).toBe(238_500_000);
    expect(corp.v["㉚"]).toBe(238_500_000);
    expect(corp.result.finalTax).toBe(0);
    expectFormSums(corp.v, corp.result.finalTax);
  });
});

describe("N-19(가) — 영리법인 사전증여 + 단기재상속: ㉝은 영리법인분까지 뺀 세액이 한도", () => {
  const { result, v } = run(
    [CH, CO],
    [land("a", "c0", 600_000_000)],
    [corpGift(1_000_000_000)],
    {},
    {
      shortTermReinheritPriorDeathDate: "2025-06-01",
      shortTermReinheritTaxPaid: 300_000_000,
      shortTermReinheritPriorEstateValue: 500_000_000,
      shortTermReinheritAssets: [{ name: "토지", priorValue: 500_000_000 }],
    },
  );

  it("㉝ = 278,000,000 − 240,000,000 = 38,000,000, ㉘ = ㉕", () => {
    expect(v["㉕"]).toBe(278_000_000);
    expect(v["㉚"]).toBe(240_000_000);
    expect(v["㉝"]).toBe(38_000_000);
    expect(v["㉘"]).toBe(278_000_000);
    expect(result.finalTax).toBe(0);
    expectFormSums(v, result.finalTax);
  });

  it("산출근거 echo도 같은 한도", () => {
    expect(result.creditDetail.shortTermReinheritCredit).toBe(38_000_000);
    expect(result.creditDetail.shortTermReinheritDetail!.limit).toBe(38_000_000);
    expect(result.creditDetail.shortTermReinheritDetail!.corporatePriorGiftCredit).toBe(240_000_000);
  });
});

describe("N-19(가) — 배부표는 영리법인분을 두 번 빼지 않는다", () => {
  const SP: Heir = { id: "s", relation: "spouse", name: "배우자", birthDate: "1960-01-01" };
  const { result, v } = run(
    [SP, CH, CO],
    [land("a", "c0", 599_000_000, true)],
    [
      { giftDate: "2015-03-01", giftAmount: 3_892_000_000, giftTaxPaid: 0, doneeId: "s", isHeir: true, beneficiaryType: "heir", doneeRelation: "spouse" } as PriorGift,
      { giftDate: "2018-03-01", giftAmount: 55_000_000, giftTaxPaid: 0, doneeId: "co", isHeir: false, beneficiaryType: "corporate" } as PriorGift,
    ],
    { deathDate: "2019-03-05", debts: 647_000_000, appraisalFee: { realEstateAppraisalFee: 5_000_000 } },
    {
      shortTermReinheritPriorDeathDate: "2016-06-01",
      shortTermReinheritTaxPaid: 364_000_000,
      shortTermReinheritPriorEstateValue: 500_000_000,
      shortTermReinheritAssets: [{ name: "토지", priorValue: 500_000_000 }],
    },
  );

  it("결정세액 0이면 납부 상속인 ⑮ 합계도 0 — 차이 경고 없음", () => {
    expect(result.finalTax).toBe(0);
    expect(v["㉝"]).toBe(19_500_000);
    const payers = Object.values(result.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
    expect(payers.reduce((s, h) => s + h.finalTax, 0)).toBe(0);
    expect(result.warnings?.filter((w) => w.includes("차감자진납부세액 합계")) ?? []).toEqual([]);
  });
});

// Q-8(사용자 결정 2026-12-29): §29·§30 한도에서 영리법인 면제를 먼저 뺀다 — ㉜가 줄고 ㉘은 ㉕를 넘지 않는다.
describe("N-19(나) — 영리법인 유증 면제 + 외국납부: 면제를 뺀 한도까지만 ㉜에 적고 알린다", () => {
  const { result, v, note } = run(
    [CH, CO],
    [land("a", "co", 1_500_000_000), land("b", "c0", 1_000_000_000)],
    [],
    {},
    { foreignTaxPaid: 400_000_000, foreignInheritanceTaxBase: 1_800_000_000 },
  );

  it("㉜ = 산출세액 − 면제 · ㉘ = ㉕ · ㉘ 주석에 확인 필요", () => {
    expect(v["㉟"]).toBeGreaterThan(0);
    expect(v["㉜"]).toBe(v["㉓"] - v["㉟"]);
    expect(v["㉘"]).toBe(v["㉕"]);
    expect(result.finalTax).toBe(0);
    expect(note("㉘")).toContain("영리법인 면제(㉟)를 뺀 한도");
    expect(note("㉘")).toContain("확인 필요");
  });
});
