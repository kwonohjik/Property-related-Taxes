/**
 * 사전증여 과세표준 자동 도출 — 조특법 특례(창업자금·가업승계) 증여는 §53 관계공제가 아니라 특례 공제
 * (RO2612 법령 근거 inh-28 별건 B, 사용자 결정 2026-12-08)
 *
 * 법령(KoreanLaw MCP 재확인 2026-12-08):
 *  - 조특법 §30의5①(현행·2007.1.1. 제정본·2016.1.1. 시행본 모두): 「…「상속세 및 증여세법」 제53조[현행 제53조,
 *    제53조의2] 및 제56조에도 불구하고 … 증여세 과세가액에서 5억원을 공제하고 …」 후단 「창업자금을 2회 이상 증여받거나
 *    부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을 합산하여 적용한다」.
 *  - 조특법 §30의6①: 2008.1.1. 제정본~2022.12.8. 시행본 「증여세 과세가액에서 5억원을 공제」, 2023.1.1. 시행본
 *    (법률 제19199호)부터 「10억원을 공제」. 부칙 제19199호 제35조① 「이 법 시행 전에 증여를 받은 경우의 …
 *    과세특례에 관하여는 제30조의6제1항의 개정규정에도 불구하고 종전의 규정에 따른다」 → 2022.12.31.까지 증여분 5억.
 *  - 조특법 §30의5⑪: 창업자금 외의 다른 증여재산은 창업자금 과세가액에 가산하지 않는다 — 일반 증여의 §53 공제는
 *    특례 증여와 별개로 일반 증여에 쓴다.
 *
 * 종전 결함: 특례 증여도 §53 관계공제 순차 묶음에 들어가 (1) 특례 증여에 §53(5천만)만 빠지고 특례 공제 5억이 안 빠졌고
 * (2) 날짜가 앞선 특례 증여가 §53 한도를 먼저 써 일반 증여 과세표준이 과대가 됐다.
 */
import { describe, it, expect } from "vitest";
import { derivePriorGiftTaxBase } from "@/lib/tax-engine/inheritance-prior-gift-taxbase";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { familyBusinessMultiDoneeAutoTaxBase } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_MULTI_DONEE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const HEIRS = [SP, CH];

const gen = (date: string, amount: number, tax = 0): PriorGift =>
  ({ giftDate: date, isHeir: true, doneeId: "ch", giftAmount: amount, giftTaxPaid: tax }) as PriorGift;
const spec = (date: string, amount: number, type: "startup" | "family_business", tax = 0): PriorGift =>
  ({ giftDate: date, isHeir: true, doneeId: "ch", giftAmount: amount, giftTaxPaid: tax, specialTreatmentType: type }) as PriorGift;
const bases = (gifts: PriorGift[]) => derivePriorGiftTaxBase(gifts, HEIRS).map((g) => g.giftTaxBase);

describe("derivePriorGiftTaxBase — 특례 공제", () => {
  it("창업자금 30억(2020) + 일반 10억(2022): 특례 25억(30억 − 5억) · 일반 9.5억(§53 직계비속 5천만 전부)", () => {
    expect(bases([gen("2022-01-01", 1_000_000_000), spec("2020-01-01", 3_000_000_000, "startup")])).toEqual([
      950_000_000, 2_500_000_000,
    ]);
  });

  it("창업자금 3억: 5억 공제 → 0", () => {
    expect(bases([spec("2020-01-01", 300_000_000, "startup")])).toEqual([0]);
  });

  it("창업자금 2회 합산(§30의5① 후단): 3억 + 4억 → 0 · 2억(공제 잔여 2억)", () => {
    expect(bases([spec("2019-01-01", 300_000_000, "startup"), spec("2021-01-01", 400_000_000, "startup")])).toEqual([
      0, 200_000_000,
    ]);
  });

  it("가업승계 2022.12.31. 증여 20억 → 15억(5억 공제) · 2023.1.1. 증여 20억 → 10억(10억 공제)", () => {
    expect(bases([spec("2022-12-31", 2_000_000_000, "family_business")])).toEqual([1_500_000_000]);
    expect(bases([spec("2023-01-01", 2_000_000_000, "family_business")])).toEqual([1_000_000_000]);
  });

  it("가업승계 2020 10억(5억 공제) + 2024 20억: 2024분 공제 = 10억 − 앞서 쓴 5억 = 5억 → 15억", () => {
    expect(
      bases([spec("2020-01-01", 1_000_000_000, "family_business"), spec("2024-01-01", 2_000_000_000, "family_business")]),
    ).toEqual([500_000_000, 1_500_000_000]);
  });

  it("직접 입력한 과세표준은 그대로", () => {
    expect(bases([{ ...spec("2020-01-01", 3_000_000_000, "startup"), giftTaxBase: 2_400_000_000 } as PriorGift])).toEqual([
      2_400_000_000,
    ]);
  });
});

describe("상속세 — 자동 도출 결과가 직접 입력(일반 9.5억·창업 25억)과 같은 세액", () => {
  // 배우자 60억 · 장남 40억, 장남 일반 10억(증여세 6억) + 창업자금 30억(증여세 2.5억), 2026-01-01 개시
  const cash = (id: string, heirId: string, v: number): EstateItem =>
    ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
  const mk = (gifts: PriorGift[]): InheritanceTaxInput =>
    ({
      decedentType: "resident", deathDate: "2026-01-01", estateItems: [cash("a", "sp", 6e9), cash("b", "ch", 4e9)],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs: HEIRS,
      deductionInput: { heirs: HEIRS }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
    }) as InheritanceTaxInput;
  const auto = calcInheritanceTax(mk([gen("2022-01-01", 1_000_000_000, 600_000_000), spec("2020-01-01", 3_000_000_000, "startup", 250_000_000)]));
  const per = (r: InheritanceTaxResult) => r.heirAllocationResult!.perHeir.ch;

  it("직접배부 3,450,000,000(= 9.5억 + 25억) · 특례 과세표준 2,500,000,000", () => {
    expect(per(auto).directTaxBaseShare).toBe(3_450_000_000);
    expect(per(auto).priorGiftSpecialTaxBase).toBe(2_500_000_000);
  });

  it("요약 §28 = 433,361,124 · 결정세액 3,981,014,710 (종전 자동 도출 456,169,605 · 3,958,890,483)", () => {
    expect(auto.creditDetail!.giftTaxCredit).toBe(433_361_124);
    // §69 총액 원 미만 반올림(RO2612 별건 1) — 종전 상속인별 반올림 합 기준 3,981,014,709보다 1원 많다
    expect(auto.finalTax).toBe(3_981_014_710);
    const ph = Object.values(auto.heirAllocationResult!.perHeir);
    expect(ph.reduce((s, h) => s + h.preFilingCreditTax, 0)).toBe(auto.creditDetail!.filingCreditBase);
    expect(ph.reduce((s, h) => s + h.finalTax, 0)).toBe(auto.finalTax);
  });
});

describe("조특법 §30의6② — 가업승계 특례 수증자 2인 이상이면 자동 도출을 막는다(⑧·⑫ 같은 술어)", () => {
  // §30의6②: 「주식등을 증여받고 가업을 승계한 거주자가 2인 이상인 경우에는 각 거주자가 증여받은 주식등을 1인이 모두
  //   증여받은 것으로 보아 증여세를 부과한다. 이 경우 각 거주자가 납부하여야 하는 증여세액은 대통령령으로 정하는 방법에
  //   따라 계산한 금액으로 한다.」 — 자동 도출은 수증자마다 10억을 빼 합계 20억(1인 의제면 40억 − 10억 = 30억)이 된다.
  const CH2: Heir = { id: "ch2", relation: "child", name: "차남", birthDate: "1977-01-01" };
  const heirs = [SP, CH, CH2];
  const fbA = spec("2024-01-01", 2_000_000_000, "family_business", 100_000_000);
  const fbB = { ...fbA, doneeId: "ch2" } as PriorGift;
  const mk = (gifts: PriorGift[]): InheritanceTaxInput =>
    ({
      decedentType: "resident", deathDate: "2026-01-01",
      estateItems: [{ id: "a", category: "cash", name: "a", marketValue: 6e9, heirAllocations: [{ heirId: "sp", amount: 6e9 }] }],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs,
      deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;
  const zodMessages = (v: InheritanceTaxInput) => {
    const r = inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(v)));
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it("두 자녀 각 20억 가업승계(과세표준 미입력) → ⑧·⑫ 차단", () => {
    expect(familyBusinessMultiDoneeAutoTaxBase([fbA, fbB])).toBe(true);
    expect(validateInheritanceTaxInput(mk([fbA, fbB]))).toBe(FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
    expect(zodMessages(mk([fbA, fbB]))).toContain(FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
  });

  it("구별력 — 과세표준을 모두 직접 입력했거나 수증자가 1명이거나 창업자금이면 막지 않는다", () => {
    const manual = [{ ...fbA, giftTaxBase: 1_500_000_000 }, { ...fbB, giftTaxBase: 1_500_000_000 }] as PriorGift[];
    expect(familyBusinessMultiDoneeAutoTaxBase(manual)).toBe(false);
    expect(validateInheritanceTaxInput(mk(manual))).not.toBe(FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
    expect(zodMessages(mk(manual))).not.toContain(FAMILY_BUSINESS_MULTI_DONEE_MESSAGE);
    expect(familyBusinessMultiDoneeAutoTaxBase([fbA, spec("2025-01-01", 1_000_000_000, "family_business")])).toBe(false);
    const startup = (g: PriorGift) => ({ ...g, specialTreatmentType: "startup" }) as PriorGift;
    expect(familyBusinessMultiDoneeAutoTaxBase([startup(fbA), startup(fbB)])).toBe(false);
  });

  it("한 명만 직접 입력하고 다른 한 명은 비우면 막는다(비운 쪽이 10억을 따로 뺀다)", () => {
    expect(familyBusinessMultiDoneeAutoTaxBase([{ ...fbA, giftTaxBase: 1_500_000_000 } as PriorGift, fbB])).toBe(true);
  });
});
