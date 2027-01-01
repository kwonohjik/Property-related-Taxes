/**
 * anchor: 2026.5.10.~12.31. 양도분 중과 가산율 완화 소급 — 법률 제22151호 부칙 §14② (PR-5 · 계획서 S-6~S-8)
 *
 * 요건 둘이 모두 «예»여야 한다: §104⑧의 주택 · 2027.1.1. 이후 예정신고(§105) 또는 확정신고(§110).
 * 497,500,000 × 40% − 25,940,000 = 173,060,000 + 가산(5% 24,875,000 · 20% 99,500,000 · 3주택 10% 49,750,000 · 30% 149,250,000).
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { withSurchargeReliefReference } from "@/lib/tax-engine/transfer-surcharge-relief";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
type A = "yes" | "no" | "unknown" | undefined;
const input = (house: A, filed: A, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferDate: D("2026-11-30"), acquisitionDate: D("2015-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
    householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, surchargeReliefHouse: house, filedFrom2027: filed, ...o,
  });
const run = (house: A, filed: A, o: Partial<TransferTaxInput> = {}) => calculateTransferTax(input(house, filed, o), rates);
const notice = (r: { lawChangeNotices?: { id: string; text: string }[] }, id = "surcharge_relief") => r.lawChangeNotices?.find((n) => n.id === id)?.text;

describe("단건", () => {
  it.each([["2026-05-10", 2, 197_935_000], ["2026-11-30", 2, 197_935_000], ["2026-12-31", 3, 222_810_000]] as const)(
    "S-6 %s 양도 %i주택 · 2027년 이후 신고 → %i", (d, count, tax) => {
      const r = run("yes", "yes", { transferDate: D(d), householdHousingCount: count });
      expect(r.calculatedTax).toBe(tax);
      expect(r.longTermHoldingDeduction).toBe(0);
      // 지방세법 부칙(법률 제22177호) §10② — 2주택 17,306,000 + 0.5%p · 3주택 17,306,000 + 1.0%p
      expect(r.localIncomeTax).toBe(count === 2 ? 19_793_500 : 22_281_000);
      expect(notice(r, "surcharge_relief_applied")).toContain("부칙 제14조 ②");
    });
  it.each([["yes", "no"], ["no", "yes"], ["no", "unknown"], ["unknown", "no"]] as const)("S-7 주택 %s · 신고 %s — 원칙 가산율, 고지 없음", (h, f) => {
    const r = run(h, f);
    expect(r.calculatedTax).toBe(272_560_000);
    expect([notice(r), r.surchargeReliefReference]).toEqual([undefined, undefined]);
  });
  it.each([["yes", undefined], ["yes", "unknown"], [undefined, "yes"], [undefined, undefined]] as const)("주택 %s · 신고 %s — 원칙 가산율 + 완화 시 세액 병기", (h, f) => {
    const r = run(h, f);
    expect(r.calculatedTax).toBe(272_560_000);
    expect(r.localIncomeTax).toBe(27_256_000);
    expect(r.surchargeReliefReference).toEqual({ determinedTax: 197_935_000, localIncomeTax: 19_793_500, totalTax: 217_728_500 });
    expect(notice(r)).toContain("2027.1.1. 이후 예정신고 또는 확정신고");
  });
  it("S-8 2026-05-09(유예)는 답과 무관하게 133,060,000이고 고지도 없다", () => {
    for (const [h, f] of [["yes", "yes"], [undefined, undefined]] as const) {
      const r = run(h, f, { transferDate: D("2026-05-09"), acquisitionDate: D("2015-06-01") }); // 보유 10년 공제 20% — 397,500,000
      expect(r.calculatedTax).toBe(133_060_000);
      expect(r.lawChangeNotices).toBeUndefined();
    }
  });
  it("2027년 양도에는 신고 시기를 보지 않는다", () => {
    for (const f of ["no", "unknown", undefined] as const) expect(run("yes", f, { transferDate: D("2027-06-01") }).calculatedTax).toBe(197_935_000);
  });
});

it("짝 부수토지 카드가 물려받는 판정에는 두 요건을 합친 답이 실린다", () => {
  expect(run("yes", "yes").surchargeEcho?.reliefHouse).toBe("yes");
  expect(run("yes", undefined).surchargeEcho?.reliefHouse).toBe("unknown");
  expect(run("yes", "no").surchargeEcho?.reliefHouse).toBe("no");
});

it("소득세가 전액 감면돼 결정세액이 같아도 지방소득세가 다르면 병기한다 — 셋 다 같을 때만 고지를 뺀다", () => {
  const base = { determinedTax: 0, localIncomeTax: 100, totalTax: 100, lawChangeNotices: [{ id: "surcharge_relief" as const, label: "", text: "문장", legalBasis: "" }] };
  expect(withSurchargeReliefReference(base, { determinedTax: 0, localIncomeTax: 80, totalTax: 80 }).lawChangeNotices[0].text).toContain("총 납부세액 80원");
  expect("lawChangeNotices" in withSurchargeReliefReference(base, { determinedTax: 0, localIncomeTax: 100, totalTax: 100 })).toBe(false);
});

describe("다건", () => {
  const item = (id: string, h: A, f: A) => ({ ...input(h, f), propertyId: id, propertyLabel: id }) as unknown as TransferTaxItemInput;
  const agg = (items: TransferTaxItemInput[]) => calculateTransferTaxAggregate({ taxYear: 2026, properties: items, annualBasicDeductionUsed: 2_500_000 }, rates);
  it("둘 다 완화 — 10억 × (42%+5%) − 35,940,000 = 434,060,000. 하나만이면 가산율별로 따로 계산한다", () => {
    expect(agg([item("A", "yes", "yes"), item("B", "yes", "yes")]).calculatedTax).toBe(434_060_000);
    // 5억 × 45% − 25,940,000 + 5억 × 60% − 25,940,000
    expect(agg([item("A", "yes", "yes"), item("B", "no", "yes")]).calculatedTax).toBe(473_120_000);
    const differ = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("답이 자산마다 다릅니다"));
    expect(differ(agg([item("A", "yes", "no"), item("B", "yes", "yes")]))[0]).toContain("A 「아니오」, B 「예」");
    expect(differ(agg([item("A", "yes", "yes"), item("B", "yes", "yes")]))).toEqual([]);
    expect(differ(agg([item("A", "no", undefined), item("B", "yes", "yes")]))).toEqual([]);
    expect(agg([item("A", undefined, undefined), item("B", "yes", undefined)]).surchargeReliefReference?.determinedTax).toBe(434_060_000);
  });
});
