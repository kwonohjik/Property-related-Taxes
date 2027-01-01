/**
 * anchor: 다주택 중과 한시 완화 — 「지방세법」 §103의3⑪ · ⑫(법률 제22177호, 2026.12.31. 공포) (계획서 2027-amendment-gap-fix A-2 · LI2-x)
 *
 * 「대통령령으로 정하는 주택」은 2027년 양도 +0.5/+1.0%p, 2028년 양도 +1.0/+1.5%p(지방 눈금). 2026.5.10.~12.31. 양도분은 부칙 §10②로 2027년 가산율.
 * 절대값은 과세표준에서 손으로 계산했다: (497,500,000 × 40% − 25,940,000)의 10% = 17,306,000 + 지방 가산.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { resolveLocalSurchargeAddonRate } from "@/lib/tax-engine/data/local-surcharge-rate-history";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
type Answer = "yes" | "no" | "unknown" | undefined;
const run = (answer: Answer, o: Partial<TransferTaxInput> = {}) =>
  calculateTransferTax(
    baseTransferInput({
      transferDate: D("2027-01-01"), acquisitionDate: D("2015-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
      householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, surchargeReliefHouse: answer, ...o,
    }),
    rates,
  );

describe("지방 가산율 표(국세 눈금)", () => {
  it.each([
    ["2026-05-09", 0.2, 0.3], ["2026-05-10", 0.05, 0.1], ["2027-01-01", 0.05, 0.1], ["2027-12-31", 0.05, 0.1],
    ["2028-01-01", 0.1, 0.15], ["2028-12-31", 0.1, 0.15], ["2029-01-01", 0.2, 0.3],
  ] as const)("%s 완화 대상: 2주택 %d · 3주택 %d, 그 밖에는 +20/+30%p", (d, two, three) => {
    expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_2", "yes")).toBe(two);
    expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_3plus", "yes")).toBe(three);
    for (const a of ["no", "unknown", undefined] as const) {
      expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_2", a)).toBe(0.2);
      expect(resolveLocalSurchargeAddonRate(D(d), "multi_house_3plus", a)).toBe(0.3);
    }
  });
});

describe("단건", () => {
  it.each([
    ["LI2-1", "2027-01-01", 2, 197_935_000, 19_793_500, 217_728_500],
    ["LI2-2", "2027-12-31", 3, 222_810_000, 22_281_000, 245_091_000],
    ["LI2-3", "2028-01-01", 2, 222_810_000, 22_281_000, 245_091_000],
    ["LI2-3", "2028-12-31", 3, 247_685_000, 24_768_500, 272_453_500],
    ["LI2-4", "2029-01-01", 2, 272_560_000, 27_256_000, 299_816_000],
    ["LI2-4", "2029-01-01", 3, 322_310_000, 32_231_000, 354_541_000],
  ] as const)("%s %s %i주택 완화 「예」 → 국세 %i · 지방 %i", (_id, d, count, national, local, total) => {
    const r = run("yes", { transferDate: D(d), householdHousingCount: count });
    expect([r.calculatedTax, r.localIncomeTax, r.totalTax]).toEqual([national, local, total]);
    // 완화 대상은 국세 · 지방이 같은 비율이라 산출 내역이 갈리지 않는다
    expect(r.localIncomeTaxDetail).toBeUndefined();
  });

  it.each(["2026-05-10", "2026-12-31"])("LI2-5 %s — 2027년 신고 「예」는 +0.5%포인트, 「아니오」는 +2.0%포인트", (d) => {
    expect(run("yes", { transferDate: D(d), filedFrom2027: "yes" }).localIncomeTax).toBe(19_793_500);
    expect(run("yes", { transferDate: D(d), filedFrom2027: "no" }).localIncomeTax).toBe(27_256_000);
  });

  it("LI2-7 완화 「모름」 — 본 세액은 불변, 병기에는 지방 완화를 반영한다", () => {
    const r = run("unknown", { transferDate: D("2027-06-01") });
    expect([r.calculatedTax, r.localIncomeTax]).toEqual([272_560_000, 27_256_000]);
    expect(r.surchargeReliefReference).toEqual({ determinedTax: 197_935_000, localIncomeTax: 19_793_500, totalTax: 217_728_500 });
  });

  it("LI2-8 보유 18개월 3주택 — ⑫: 단기 6%(29,850,000)가 완화 가산세액 22,281,000보다 크다", () => {
    const r = run("yes", { transferDate: D("2027-06-01"), acquisitionDate: D("2025-12-01"), householdHousingCount: 3 });
    expect([r.calculatedTax, r.localIncomeTax, r.totalTax]).toEqual([298_500_000, 29_850_000, 328_350_000]);
  });

  describe("LI2-14 위기 취득(2010-06-01) — 병기 금액도 완화 답을 따른다", () => {
    const crisis = (a: Answer) => run(a, { transferDate: D("2027-06-01"), acquisitionDate: D("2010-06-01") });
    const notice = (a: Answer) => crisis(a).warnings?.find((w) => w.startsWith("위기 취득 주택")) ?? "";
    it("「예」 → ⑪ 19,793,500, 본 지방소득세 17,306,000은 불변", () => {
      expect(crisis("yes").localIncomeTax).toBe(17_306_000);
      expect(notice("yes")).toContain("19,793,500원");
    });
    it.each(["no", "unknown"] as const)("「%s」 → ⑩ 27,256,000", (a) => {
      expect(notice(a)).toContain("27,256,000원");
    });
  });
});

// LI2-9 — 다건 A(8억−3억)·B(7억−3억), 둘 다 완화: 897,500,000 × 47% − 35,940,000 = 385,885,000의 10%
it("LI2-9 다건 2027년 두 주택 완화 「예」 → 국세 385,885,000 · 지방 38,588,500 · 총 424,473,500", () => {
  const item = (id: string, transferPrice: number) =>
    ({
      ...baseTransferInput({
        transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice, acquisitionPrice: 300_000_000,
        householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, surchargeReliefHouse: "yes",
      }),
      propertyId: id, propertyLabel: id,
    }) as unknown as TransferTaxItemInput;
  const r = calculateTransferTaxAggregate({ taxYear: 2027, properties: [item("A", 800_000_000), item("B", 700_000_000)], annualBasicDeductionUsed: 0 }, rates);
  expect([r.calculatedTax, r.localIncomeTax, r.totalTax]).toEqual([385_885_000, 38_588_500, 424_473_500]);
});
