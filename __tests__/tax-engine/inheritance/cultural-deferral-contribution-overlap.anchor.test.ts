/**
 * N-32 — 과세가액에서 뺀 출연 재산(§16①·§17①)이 §74① 징수유예 대상과 겹칠 수 있으면 알린다.
 *
 * §16①·§17①: 공익법인·공익신탁 출연재산 가액은 상속세 과세가액에 산입하지 않는다.
 * §74①: 상속재산에 포함된 문화유산 등의 「그 재산가액에 상당하는 상속세액」을 유예한다.
 * 어느 재산을 출연했는지는 입력에 없다 — 확정되지 않는 겹침은 계산을 바꾸지 않고 알린다.
 * (확정되는 하한을 빼는 것은 cultural-deferral-contribution-deduction.anchor.test.ts — 여기서는 아들이 문화유산 아닌
 *  재산 10억도 받아 하한이 0이다.)
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { CULTURAL_DEFERRAL_CONTRIBUTION_OVERLAP_NOTICE as NOTICE } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/exemption-evaluator";

const DAUGHTER = { id: "d1", relation: "child", name: "딸", birthDate: "1970-01-01", isHeir: true } as Heir;
const SON = { id: "s1", relation: "child", name: "아들", birthDate: "1972-01-01", isHeir: true } as Heir;

const land: EstateItem = {
  id: "e1", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000,
  heirAllocations: [{ heirId: "d1", amount: 2_000_000_000 }],
} as EstateItem;
const museum: EstateItem = {
  id: "e2", category: "other", name: "박물관자료", marketValue: 600_000_000, culturalHeritageType: "museum",
  heirAllocations: [{ heirId: "s1", amount: 600_000_000 }],
} as EstateItem;

const cash: EstateItem = {
  id: "e3", category: "other", name: "현금", marketValue: 1_000_000_000,
  heirAllocations: [{ heirId: "s1", amount: 1_000_000_000 }],
} as EstateItem;

const calc = (exemptions?: ExemptionCheckedItem[]) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: "2025-10-01", estateItems: [land, museum, cash], funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs: [DAUGHTER, SON],
    deductionInput: { heirs: [DAUGHTER, SON], deathDate: "2025-10-01" }, creditInput: { isFiledOnTime: true },
    exemptions,
  } as InheritanceTaxInput);
const donation = (heirId?: string, ruleId = "inh_public_interest"): ExemptionCheckedItem => ({
  ruleId,
  claimedAmount: 600_000_000,
  ...(heirId ? { heirAllocations: [{ heirId, amount: 600_000_000 }] } : {}),
});
const notices = (r: ReturnType<typeof calcInheritanceTax>) => r.culturalHeritageDeferralDetail?.notices ?? [];

describe("§74① 징수유예와 출연 재산의 겹침 안내", () => {
  it.each([
    ["문화유산을 받은 상속인의 출연", donation("s1")],
    ["출연자를 정하지 않음(법정상속분)", donation()],
    ["공익신탁", donation("s1", "inh_public_trust")],
  ])("%s → 확정분이 없으면 알린다(계산은 그대로)", (_, item) => {
    const r = calc([item]);
    expect(r.culturalHeritageDeferredTax).toBeGreaterThan(0);
    expect(r.culturalHeritageDeferralDetail?.contributionDeductedValue).toBeUndefined();
    expect(notices(r)).toContain(NOTICE);
    expect(NOTICE.length).toBeLessThanOrEqual(150);
  });

  it("문화유산을 받지 않은 상속인의 출연 → 겹칠 수 없어 알리지 않는다", () => {
    expect(notices(calc([donation("d1")]))).not.toContain(NOTICE);
  });

  it("출연이 없으면 알리지 않는다", () => {
    expect(notices(calc())).not.toContain(NOTICE);
    expect(notices(calc([{ ruleId: "inh_public_interest", claimedAmount: 0 }]))).not.toContain(NOTICE);
  });
});
