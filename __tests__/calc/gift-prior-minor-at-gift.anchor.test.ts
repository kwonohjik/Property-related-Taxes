/**
 * anchor — 증여세 계산기 사전증여 행 「그 증여 때 수증자가 미성년」 (2027-01-02).
 *
 * 직계존속 증여의 공제 한도는 그 증여 때 수증자가 미성년이면 작다(상증법 §53 2호 단서 — 2014년부터 2천만 · 그 전 1,500만). 칸이 없을 때는
 * 지금 성년이면 앞 증여도 성년 한도로 보아, 앞 회차가 그때 받은 공제와 이번에 남은 공제가 어긋났다.
 */
import { describe, expect, it } from "vitest";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { priorDoneeAge } from "@/lib/calc/gift-donee-minor";
import { buildPriorBaseTaxPrefillPatch } from "@/lib/calc/gift-prior-prefill-gate";
import { aggregatedPriorGifts } from "@/lib/calc/gift-reported-filing";
import { isReplaceablePriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { farmlandRoundDeduction } from "@/lib/tax-engine/gift-prior-round-rules";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import type { GiftDonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const MAN = 10_000;
const TODAY = "2025-06-01";
const row = (giftDate: string, donor: GiftDonorRelation, amount: number, base: number, tax: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate, donor, giftAmount: amount * MAN, giftTaxPaid: 0, isHeir: false, giftTaxBase: base * MAN, computedTax: tax * MAN, ...extra,
});
const form = (priorGifts: PriorGift[], amount: number, over: Partial<FormState> = {}): FormState =>
  ({
    ...INITIAL_FORM, giftDate: TODAY, donor: "father", priorUsedDeduction: "0", priorGifts,
    giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: amount * MAN }], ...over,
  }) as FormState;

/** 화면 폼 → ⑧ → ④ → JSON → ⑫ → 엔진 */
function run(f: FormState) {
  for (const step of [0, 1, 2, 3]) expect(validateStep(step, f)).toBeNull();
  const input = giftTaxInputSchema.parse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  const r = calcGiftTax(input as Parameters<typeof calcGiftTax>[0]);
  return [r.taxBase, r.finalTax];
}

// 조부 2015-05 1억(미성년 공제 2천만) → 부 2020-03 2억(성년, 남은 3천만 공제 → 1.7억) → 이번 부 3천만
const grandpa = (extra: Partial<PriorGift> = {}) => row("2015-05-01", "grandparent", 10_000, 8000, 800, { additionalGenerationSkipSurcharge: 2_400_000, ...extra });
const father2020 = row("2020-03-01", "father", 20_000, 17_000, 2400);

describe("세액 — 양도세 계산기 부담부증여와 같은 값", () => {
  it("표시하면 180,000,000 / 1,940,000, 표시하지 않으면 성년 한도로 보아 200,000,000 / 5,820,000", () => {
    expect(run(form([grandpa({ doneeWasMinorAtGift: true }), father2020], 3000))).toEqual([180_000_000, 1_940_000]);
    expect(run(form([grandpa(), father2020], 3000))).toEqual([200_000_000, 5_820_000]);
  });

  it("수증자 주민등록번호가 있으면 표시하지 않아도 같고, 성년으로 판정되면 남은 표시를 쓰지 않는다", () => {
    // 1997-06-01생 — 2015-05-01 만 17세 · 2020-03-01 만 22세
    expect(run(form([grandpa(), father2020], 3000, { doneeResidentNumber: "970601-1000000" }))).toEqual([180_000_000, 1_940_000]);
    // 1990-06-01생 — 2015-05-01 만 24세
    expect(run(form([grandpa({ doneeWasMinorAtGift: true }), father2020], 3000, { doneeResidentNumber: "900601-1000000" }))).toEqual([200_000_000, 5_820_000]);
  });

  it("더 늦은 증여 때 미성년이면 그 전 증여에는 표시하지 않아도 된다", () => {
    // 부 2014-03 3억 · 부 2016-03 2억(미성년 한도 2천만은 2014에 다 씀) → 이번(성년) 1억: 2억 + 1억 − 5천만
    const rows = (first: boolean, second: boolean) => [
      row("2014-03-01", "father", 30_000, 28_000, 4600, { roundGiftTaxableValue: 30_000 * MAN, ...(first ? { doneeWasMinorAtGift: true } : {}) }),
      row("2016-03-01", "father", 20_000, 48_000, 8600, { roundGiftTaxableValue: 50_000 * MAN, ...(second ? { doneeWasMinorAtGift: true } : {}) }),
    ];
    const both = run(form(rows(true, true), 10_000));
    expect(both[0]).toBe(250_000_000);
    expect(run(form(rows(false, true), 10_000))).toEqual(both);
  });
});

describe("판정 — 근거가 없을 때만 선택 칸을 연다", () => {
  const adult = { isMinorNow: false };
  const rows = [row("2014-03-01", "grandparent", 1, 0, 0), row("2016-03-01", "father", 1, 0, 0, { doneeWasMinorAtGift: true }), row("2018-03-01", "mother", 1, 0, 0)];
  it("더 늦은 표시 · 그 행의 표시 · 표시 없음 · 이번 증여일에 미성년 · 주민등록번호", () => {
    expect(rows.map((_, i) => priorDoneeAge(rows, i, adult))).toEqual([
      { minor: true, source: "later", laterDate: "2016-03-01" }, { minor: true, source: "row" }, { minor: false, source: "row" },
    ]);
    expect(priorDoneeAge(rows, 2, { isMinorNow: true })).toEqual({ minor: true, source: "current" });
    expect(priorDoneeAge(rows, 1, { isMinorNow: false, residentNumber: "900601-1000000" })).toEqual({ minor: false, source: "resident", age: 25 });
  });
  it("같은 날 두 행에 모두 표시해도 각각 선택 칸이 남는다(끌 수 없는 상태가 되지 않는다)", () => {
    const same = ["father", "grandparent"].map((d) => row("2016-03-01", d as GiftDonorRelation, 1, 0, 0, { doneeWasMinorAtGift: true }));
    expect(same.map((_, i) => priorDoneeAge(same, i, adult)?.source)).toEqual(["row", "row"]);
  });
  it("직계존속이 아닌 증여자 · 조특법 특례 행 · 증여일 없는 행에는 없고, 그 행에 남은 표시는 보내지 않는다", () => {
    const stale = [
      row("2020-03-01", "sibling", 1, 0, 0, { doneeWasMinorAtGift: true }),
      row("2020-03-01", "father", 1, 0, 0, { doneeWasMinorAtGift: true, specialTreatmentType: "startup" }),
      row("", "father", 1, 0, 0, { doneeWasMinorAtGift: true }),
    ];
    expect(stale.map((_, i) => priorDoneeAge(stale, i, adult))).toEqual([null, null, null]);
    const sent = buildGiftTaxInput(form([...stale.slice(0, 2), row("2018-03-01", "father", 1, 0, 0)], 1000)).priorGiftsWithin10Years ?? [];
    expect(sent.map((g) => g.doneeWasMinorAtGift)).toEqual([undefined, undefined, undefined]);
  });
});

describe("과세표준 ⑤·산출세액 ⑦ 자동 채움", () => {
  const base: PriorGift = { giftDate: "2020-01-01", giftAmount: 3000 * MAN, donor: "father", giftTaxPaid: 0, isHeir: false };
  const step2 = (g: PriorGift, over: Partial<FormState> = {}) => validateStep(2, form([g], 1000, over));
  it("미성년 한도로 채우면 통과한다 — 3천만 − 2천만 = 1천만 / 100만", () => {
    const g = { ...base, doneeWasMinorAtGift: true, ...buildPriorBaseTaxPrefillPatch(base, true) };
    expect([g.giftTaxBase, g.computedTax]).toEqual([10_000_000, 1_000_000]);
    expect(step2(g)).toBeNull();
  });
  it("성년 한도로 채운 뒤 미성년으로 바뀌면 막고, 반대로 바뀌어도 막는다", () => {
    expect(step2({ ...base, doneeWasMinorAtGift: true, ...buildPriorBaseTaxPrefillPatch(base) })).toContain("자동 채움 값은 성년 한도(5,000만원) 기준");
    expect(step2({ ...base, ...buildPriorBaseTaxPrefillPatch(base, true) })).toContain("저장된 자동 채움 값이 증여일 기준 추정과 다릅니다");
  });
});

describe("같은 사실을 쓰는 다른 판정", () => {
  it("합산기간이 지난 회차의 역산 공제가 미성년 한도와 같으면 「그 회차 증여세 과세가액」을 묻지 않는다", () => {
    const rows = (minor: boolean) => [
      row("2014-03-01", "father", 30_000, 28_000, 4600, minor ? { doneeWasMinorAtGift: true } : {}),
      row("2020-03-01", "father", 20_000, 45_000, 8000, {}),
    ];
    expect(validateStep(2, form(rows(false), 1000))).toContain("「그 회차 증여세 과세가액」");
    expect(validateStep(2, form(rows(true), 1000))).toBeNull();
  });
  it("감면 농지 회차의 공제 한도 — 미성년(만 18세) 한도가 증여재산공제 규칙과 같다", () => {
    for (const d of ["2013-12-31", "2014-01-01", "2020-01-01"])
      expect(farmlandRoundDeduction(d, 0, 0, true)).toBe(resolveGiftDeductionRule(d).limits.lineal_ascendant_minor);
  });
  it("이력 불러오기 — 그 계산이 쓴 판정(주민등록번호 우선)대로 표시를 옮긴다", () => {
    // 조부 2016-05-01 1억 이력. 주민등록번호를 넣어도 저장된 관계 값은 바뀌지 않는다
    const load = (donorRelation: string, doneeResidentNumber: string) => {
      const record = {
        id: "h", taxType: "gift", title: "증여세", clientId: null, createdAt: "2016-05-02T00:00:00Z",
        inputData: { giftDate: "2016-05-01", donor: "grandparent", donorRelation, doneeResidentNumber, priorGifts: [], giftItems: [], stockItems: [] },
        resultData: { grossGiftValue: 100_000_000, netCurrentGiftValue: 100_000_000, aggregatedGiftValue: 100_000_000, taxBase: 80_000_000, computedTax: 8_000_000, finalTax: 9_000_000, totalDeduction: 20_000_000, deductionDetail: {}, creditDetail: {}, exemptAmount: 0 },
      };
      const { candidates, warnings } = filterPriorGiftCandidates([record] as unknown as CalculationRecord[], TODAY, null, [], "father");
      expect(warnings).toEqual([]);
      return candidateToPriorGift(candidates[0]).doneeWasMinorAtGift;
    };
    expect([
      load("lineal_ascendant_minor", ""), load("lineal_ascendant_adult", ""),
      load("lineal_ascendant_adult", "000101-3000000"), // 만 16세 — 관계 값은 성년으로 남아 있다
      load("lineal_ascendant_minor", "800101-1000000"), // 미성년을 켠 뒤 성년 주민등록번호를 넣었다
    ]).toEqual([true, undefined, true, undefined]);
  });
  it("과소신고 「신고서에 합산하지 않은 앞 증여」 — 더 늦은 표시로 미성년이 정해진 행도 폼의 행 그대로 돌려준다", () => {
    const priors = [row("2016-03-01", "father", 5000, 3000, 300), row("2018-03-01", "father", 5000, 8000, 800, { doneeWasMinorAtGift: true })];
    const f = form(priors, 10_000);
    expect(aggregatedPriorGifts(f).map((g) => priors.indexOf(g)).sort()).toEqual([0, 1]);
  });
  it("표시 없는 ⑤·⑦이 미성년 한도 추정값과 같으면 신고서에서 옮긴 값으로 본다", () => {
    const typed = row("2020-03-01", "father", 10_000, 8000, 800);
    expect(isUserEnteredPriorGiftBaseTax(typed)).toBe(true);
    expect(isReplaceablePriorGiftBaseTax({ ...typed, baseTaxPrefilled: true }, "father", typed.giftAmount)).toBe(true);
  });
});
