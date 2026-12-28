/**
 * 상속세 세액공제 리뷰 low — 계산 단계·근거 배지 문구 (docs/review/inheritance-tax-credit-2026-12/report.md)
 *
 *   N-55  §28 전단 한도 라벨은 ②항 (상증법 §28② 「…비율을 곱하여 계산한 금액을 한도로 한다」)
 *   N-57  외국납부세액공제가 남은 산출세액 때문에 줄면 사유와 실제 공제액 단계를 남긴다
 *   N-59  같은 날 재상속의 경과 구간은 「1년 이내」 (상증법 §30②2호 첫 구간)
 *   N-64  증여세액공제가 0원이면 근거 배지 「상증법 §28」이 없다
 *
 * 세액은 바뀌지 않는다 — 금액 단언은 수정 전 값과 같다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTaxCredit } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { foreignCreditClampReason } from "@/lib/tax-engine/credits/foreign-tax-credit";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" } as Heir;
const GC: Heir = {
  id: "gc", relation: "legatee", name: "손자", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "2000-01-01",
} as Heir;
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false } as Heir;
const cash = (heirId: string, v: number): EstateItem =>
  ({ id: `c-${heirId}`, category: "cash", name: "현금", marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const gift = (over: Partial<PriorGift>): PriorGift =>
  ({
    giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 300_000_000, giftTaxBase: 250_000_000,
    priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 40_000_000, ...over,
  }) as PriorGift;

function run(
  o: { items?: EstateItem[]; heirs?: Heir[]; gifts?: PriorGift[]; deathDate?: string; credit?: Record<string, unknown> } = {},
) {
  const heirs = o.heirs ?? [CH];
  const gifts = o.gifts ?? [];
  return calcInheritanceTax({
    decedentType: "resident", deathDate: o.deathDate ?? "2026-05-01", estateItems: o.items ?? [cash("ch", 2_500_000_000)],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs },
    creditInput: { priorGifts: gifts, isFiledOnTime: true, ...o.credit },
  } as InheritanceTaxInput);
}
const FOREIGN = { foreignTaxPaid: 900_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
const foreignSteps = (r: ReturnType<typeof run>) =>
  r.creditDetail.breakdown.filter((s) => s.label.startsWith("외국납부세액공제 — "));

describe("N-55 §28 전단 한도 라벨", () => {
  it("「상증법 §28 ② 안분 한도」로 적고 ①로 적지 않는다", () => {
    const { breakdown } = calcGiftTaxCredit([gift({ isHeir: false, doneeId: undefined })], 100_000_000, 1_000_000_000, 1_500_000_000);
    const step = breakdown.find((s) => s.label.includes("안분 한도 ("))!;
    expect(step.label.startsWith("상증법 §28 ② 안분 한도")).toBe(true);
    expect(step.amount).toBe(25_000_000);
  });
});

describe("N-57 외국납부세액공제가 줄어든 사유", () => {
  it("선행 공제 없음 — 산출세액까지만 · 실제 공제액 638,000,000", () => {
    const r = run({ credit: FOREIGN });
    expect(r.creditDetail.foreignTaxCredit).toBe(638_000_000);
    expect(foreignSteps(r)).toEqual([
      expect.objectContaining({
        label: "외국납부세액공제 — 산출세액까지만 공제",
        amount: 638_000_000,
        note: "한도와 외국세액 중 작은 금액 900,000,000, 남은 산출세액 638,000,000",
      }),
    ]);
  });

  it("세대생략 할증 있음 — 할증을 뺀 산출세액까지만 (Q-2 · 종전 714,713,426)", () => {
    const r = run({ items: [cash("ch", 1_500_000_000), cash("gc", 1_000_000_000)], heirs: [CH, GC], credit: FOREIGN });
    expect(r.computedTax).toBe(638_000_000);
    expect(r.creditDetail.foreignTaxCredit).toBe(638_000_000);
    expect(foreignSteps(r).map((s) => [s.label, s.amount])).toEqual([
      ["외국납부세액공제 — 산출세액(세대생략 할증 제외)까지만 공제", 638_000_000],
    ]);
  });

  it.each([
    ["증여세액공제만", [gift({})], "외국납부세액공제 — 증여세액공제 뒤 남은 산출세액까지만 공제"],
    ["조특법 특례만", [gift({ specialTreatmentType: "startup" })], "외국납부세액공제 — 조특법 특례 증여세 공제 뒤 남은 산출세액까지만 공제"],
    [
      "둘 다",
      [gift({}), gift({ giftDate: "2023-01-01", specialTreatmentType: "startup" })],
      "외국납부세액공제 — 증여세액공제·조특법 특례 증여세 공제 뒤 남은 산출세액까지만 공제",
    ],
  ])("%s", (_name, gifts, label) => {
    const r = run({ gifts, credit: { foreignTaxPaid: 3_000_000_000, foreignInheritanceTaxBase: 9_000_000_000 } });
    const c = r.creditDetail;
    expect(foreignSteps(r).map((s) => [s.label, s.amount])).toEqual([[label, c.foreignTaxCredit]]);
    expect(c.foreignTaxCredit).toBe(r.computedTax - c.giftTaxCredit - c.specialTreatmentCredit);
  });

  it("줄지 않으면 단계를 더하지 않는다", () => {
    const r = run({ credit: { foreignTaxPaid: 100_000_000, foreignInheritanceTaxBase: 1_000_000_000 } });
    expect(r.creditDetail.foreignTaxCredit).toBe(100_000_000);
    expect(foreignSteps(r)).toEqual([]);
  });

  it("사유 문구 — 할증과 선행 공제가 같이 있을 때", () => {
    expect(foreignCreditClampReason({ giftTaxCredit: 1, specialTreatmentCredit: 0, surcharge: "excluded" })).toBe(
      "증여세액공제 뒤 남은 산출세액(세대생략 할증 제외)까지만 공제",
    );
    // 2026-12-28 전에 저장된 이력 — 할증까지 공제한 결과라 그대로 적는다
    expect(foreignCreditClampReason({ giftTaxCredit: 0, specialTreatmentCredit: 0, surcharge: "included" })).toBe(
      "산출세액(세대생략 할증 포함)까지만 공제",
    );
  });
});

describe("N-59 경과 구간 표시", () => {
  const reinherit = (prior: string) =>
    run({
      items: [cash("ch", 5_000_000_000)],
      credit: {
        shortTermReinheritPriorDeathDate: prior, shortTermReinheritTaxPaid: 500_000_000,
        shortTermReinheritPriorEstateValue: 4_000_000_000, shortTermReinheritAssets: [{ name: "토지", priorValue: 1_000_000_000 }],
      },
    });
  it.each([
    ["2026-05-01", 0, "단기재상속 공제율 (경과 구간 1년 이내 → 100%)", 125_000_000],
    ["2024-01-01", 3, "단기재상속 공제율 (경과 구간 3년 이내 → 80%)", 100_000_000],
  ])("1차 %s — 구간 값 %i는 그대로, 라벨 「%s」", (prior, band, label, credit) => {
    const c = reinherit(prior).creditDetail;
    expect(c.shortTermReinheritDetail?.band).toBe(band);
    expect(c.shortTermReinheritCredit).toBe(credit);
    expect(c.breakdown.map((s) => s.label)).toContain(label);
  });
});

describe("N-64 근거 배지 「상증법 §28」", () => {
  it("사전증여가 없으면 §69만", () => {
    const r = run();
    expect(r.creditDetail.appliedLaws).toEqual(["상증법 §69"]);
    expect(r.appliedLaws).not.toContain("상증법 §28");
  });
  it("증여세액공제가 있으면 붙는다", () => {
    const r = run({ gifts: [gift({})] });
    expect(r.creditDetail.giftTaxCredit).toBeGreaterThan(0);
    expect(r.creditDetail.appliedLaws).toContain("상증법 §28");
  });
  it("영리법인 사전증여의 §28 공제만 있으면 결과 전체 근거에는 남는다", () => {
    const r = run({
      heirs: [CH, CORP],
      gifts: [gift({ isHeir: false, doneeId: "corp", beneficiaryType: "corporate", giftTaxPaid: 0, corporateGiftComputedTax: 40_000_000 })],
    });
    expect(r.corporateExemption?.amount).toBeGreaterThan(0);
    expect(r.creditDetail.giftTaxCredit).toBe(0);
    expect(r.creditDetail.appliedLaws).not.toContain("상증법 §28");
    expect(r.appliedLaws).toContain("상증법 §28");
  });
});
