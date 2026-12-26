/**
 * N-32 — 과세가액에서 뺀 출연 재산(§16①·§17①)과 §74① 징수유예 대상이 겹치는 금액 가운데
 * 입력만으로 확정되는 하한은 징수유예 분자에서 뺀다(사용자 결정).
 *
 *  (a) 전체: max(0, 불산입한 출연액 − 문화유산 아닌 상속재산)
 *  (b) 출연자별: Σ max(0, 출연액 − 그가 받은 문화유산 아닌 재산) — 누가 무엇을 받았는지 정해진 때만
 *  둘 중 큰 값(문화유산 가액 상한). 확정되지 않는 나머지는 안내만 한다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { CULTURAL_DEFERRAL_CONTRIBUTION_OVERLAP_NOTICE as NOTICE } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/exemption-evaluator";

const M = 1_000_000;
const DEATH = "2025-10-01";
const DAUGHTER = { id: "d1", relation: "child", name: "딸", birthDate: "1970-01-01", isHeir: true } as Heir;
const SON = { id: "s1", relation: "child", name: "아들", birthDate: "1972-01-01", isHeir: true } as Heir;
const GRANDSON = {
  id: "g1", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
} as Heir;

const item = (id: string, amount: number, to?: string, type?: EstateItem["culturalHeritageType"]): EstateItem =>
  ({
    id, category: "other", name: id, marketValue: amount,
    ...(to ? { heirAllocations: [{ heirId: to, amount }] } : {}),
    ...(type ? { culturalHeritageType: type } : {}),
  }) as EstateItem;

const donation = (amount: number, heirId?: string, extra?: Partial<ExemptionCheckedItem>): ExemptionCheckedItem => ({
  ruleId: "inh_public_interest",
  claimedAmount: amount,
  ...(heirId ? { heirAllocations: [{ heirId, amount }] } : {}),
  ...extra,
});

const calc = (items: EstateItem[], exemptions: ExemptionCheckedItem[], heirs: Heir[] = [DAUGHTER, SON], extra?: Partial<InheritanceTaxInput>) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, deathDate: DEATH }, creditInput: { isFiledOnTime: true },
    exemptions, ...extra,
  } as InheritanceTaxInput);

const detailOf = (r: ReturnType<typeof calc>) => r.culturalHeritageDeferralDetail!;
const notices = (r: ReturnType<typeof calc>) => detailOf(r).notices ?? [];

/** 보고서 N-32 재현 */
const N32_ITEMS = [item("토지", 2000 * M, "d1"), item("박물관자료", 600 * M, "s1", "museum")];

describe("N-32 재현 — 아들이 받은 문화유산 전부를 출연", () => {
  const r = calc(N32_ITEMS, [donation(600 * M, "s1")]);

  it("㉗ 0 · ㊶ 424,860,000, 차감 금액이 detail에 남는다", () => {
    expect(r.culturalHeritageDeferredTax).toBe(0);
    expect(r.finalTax).toBe(424_860_000);
    expect(detailOf(r).contributionDeductedValue).toBe(600 * M);
    expect(detailOf(r).qualifyingAssetValue).toBe(0);
    expect(notices(r)).not.toContain(NOTICE); // 남은 겹침 가능성 없음
  });

  it("산식 note에 차감 금액이 보인다", () => {
    const step = r.breakdown.find((s) => s.label.includes("징수유예"));
    expect(step?.amount ?? 0).toBe(0);
    expect(step?.note).toContain("600,000,000");
  });

  it("별지9호 ㉗ 0에 차감 금액 주석 · ㊶ 424,860,000", () => {
    const d = buildFilingForm9Data(r, [DAUGHTER, SON], DEATH);
    expect(d.values["㉗"]).toBe(0);
    expect(d.values["㊶"]).toBe(424_860_000);
    const note = d.leftRows.find((x) => x.number === "㉗")?.note;
    expect(note).toContain("600,000,000원");
    expect(note!.length).toBeLessThanOrEqual(150);
  });
});

describe("확정되는 하한만 뺀다", () => {
  it("(a) 전체: 문화유산 아닌 재산 1억 < 출연 6억 → 5억만 뺀다(협의분할 없어도)", () => {
    const r = calc([item("현금", 100 * M), item("박물관자료", 3000 * M, undefined, "museum")], [donation(600 * M)]);
    expect(detailOf(r).contributionDeductedValue).toBe(500 * M);
    expect(detailOf(r).qualifyingAssetValue).toBe(2500 * M);
    expect(notices(r)).toContain(NOTICE); // 나머지 1억은 확정되지 않는다
  });

  const mixed = (landTo?: string) => [
    item("토지", 2000 * M, landTo), item("박물관자료", 600 * M, "s1", "museum"), item("현금", 100 * M, "s1"),
  ];

  it("(b) 출연자별: 아들이 받은 문화유산 아닌 재산 1억 → 5억을 뺀다", () => {
    const r = calc(mixed("d1"), [donation(600 * M, "s1")]);
    expect(detailOf(r).contributionDeductedValue).toBe(500 * M);
    expect(detailOf(r).qualifyingAssetValue).toBe(100 * M);
    expect(r.culturalHeritageDeferredTax).toBeGreaterThan(0);
    expect(notices(r)).toContain(NOTICE);
  });

  it("협의분할이 하나라도 비면(상속인 2명) 출연자별로 보지 않는다 — 법정상속분 가정은 확정이 아니다", () => {
    const r = calc(mixed(undefined), [donation(600 * M, "s1")]);
    expect(detailOf(r).contributionDeductedValue).toBeUndefined();
    expect(detailOf(r).qualifyingAssetValue).toBe(600 * M);
    expect(notices(r)).toContain(NOTICE);
  });

  it("상속인 1명 — 협의분할이 없어도 그가 모두 받는다", () => {
    const r = calc(
      [item("박물관자료", 600 * M, undefined, "museum"), item("현금", 100 * M)],
      [donation(600 * M, "s1")],
      [SON],
    );
    expect(detailOf(r).contributionDeductedValue).toBe(500 * M);
  });

  it("출연자를 정하지 않으면 (a)만 본다", () => {
    const r = calc(mixed("d1"), [donation(600 * M)]);
    expect(detailOf(r).contributionDeductedValue).toBeUndefined();
    expect(notices(r)).toContain(NOTICE);
  });

  it("문화유산 가액이 상한 — 출연 10억, 문화유산 6억", () => {
    const r = calc(
      [item("박물관자료", 600 * M, "s1", "museum"), item("현금", 500 * M, "d1")],
      [donation(1000 * M, "s1")],
    );
    expect(detailOf(r).contributionDeductedValue).toBe(600 * M);
    expect(detailOf(r).qualifyingAssetValue).toBe(0);
  });

  it("§16② 주식 한도 초과분은 과세되므로 불산입한 금액만 겹친다", () => {
    const r = calc(N32_ITEMS, [donation(600 * M, "s1", { relatedStockExceeded: true, excessStockAmount: 100 * M })]);
    expect(detailOf(r).contributionDeductedValue).toBe(500 * M);
  });

  it("공익신탁(§17)도 같다", () => {
    const r = calc(N32_ITEMS, [{ ...donation(600 * M, "s1"), ruleId: "inh_public_trust" }]);
    expect(detailOf(r).contributionDeductedValue).toBe(600 * M);
  });

  it("협의분할 합계가 청구액을 넘는 출연(API 입력)은 출연자별 하한에 쓰지 않는다 — 불산입액보다 많이 빼지 않는다", () => {
    const r = calc(N32_ITEMS, [donation(1, undefined, { heirAllocations: [{ heirId: "s1", amount: 600 * M }] })]);
    expect(detailOf(r).contributionDeductedValue).toBeUndefined();
    expect(r.culturalHeritageDeferredTax).toBe(156_763_005);
    expect(r.finalTax).toBe(662_362_889);
    expect(notices(r)).toContain(NOTICE);
  });

  it("합계가 넘는 항목만 빼고, 맞는 항목의 출연자 배분은 쓴다", () => {
    const r = calc(N32_ITEMS, [
      donation(200 * M, "s1"),
      donation(1, undefined, { ruleId: "inh_public_trust", heirAllocations: [{ heirId: "s1", amount: 400 * M }] }),
    ]);
    expect(detailOf(r).contributionDeductedValue).toBe(200 * M);
  });

  it("출연이 없으면 종전과 같다", () => {
    const r = calc(N32_ITEMS, []);
    expect(detailOf(r).contributionDeductedValue).toBeUndefined();
    expect(detailOf(r).qualifyingAssetValue).toBe(600 * M);
  });
});

describe("상속인별 몫 · 세대생략 할증 · 2023 전 비과세", () => {
  it("받은 문화유산을 전부 출연한 상속인에게는 징수유예 몫이 없다", () => {
    const r = calc(
      [item("토지", 2000 * M, "d1"), item("딸문화", 400 * M, "d1", "museum"), item("아들문화", 600 * M, "s1", "museum")],
      [donation(600 * M, "s1")],
    );
    expect(detailOf(r).contributionDeductedValue).toBe(600 * M);
    const ph = r.heirAllocationResult!.perHeir;
    expect(ph.s1.culturalDeferralShare ?? 0).toBe(0);
    expect(ph.d1.culturalDeferralShare).toBeGreaterThan(0);
  });

  it("세대생략 할증 몫의 문화유산 가액에서도 뺀다", () => {
    const items = [item("토지", 2000 * M, "d1"), item("박물관자료", 600 * M, "g1", "museum"), item("현금", 100 * M, "g1")];
    const heirs = [DAUGHTER, GRANDSON];
    const without = calc(items, [], heirs);
    const r = calc(items, [donation(600 * M, "g1")], heirs);
    expect(detailOf(without).surchargeShares?.[0].culturalValue).toBe(600 * M);
    expect(detailOf(r).surchargeShares?.[0].culturalValue).toBe(100 * M);
  });

  const DEATH_2022 = "2022-10-01";
  const calc2022 = (items: EstateItem[]) =>
    calc(items, [donation(600 * M, "s1")], [DAUGHTER, SON], {
      deathDate: DEATH_2022, deductionInput: { heirs: [DAUGHTER, SON], deathDate: DEATH_2022 },
    } as Partial<InheritanceTaxInput>);

  // 구 §12 2호 비과세 재산은 이미 과세가액에서 빠져 불산입 출연액의 원천일 수 없고, 문화유산이 아닌 재산도 아니다
  it.each(["d1", "s1"])("2022 상속: 비과세 국가지정문화재(받은 사람 %s)는 「문화유산 아닌 재산」에 넣지 않는다", (to) => {
    const r = calc2022([item("박물관자료", 600 * M, "s1", "museum"), item("국가지정", 1000 * M, to, "designated")]);
    expect(detailOf(r).contributionDeductedValue).toBe(600 * M);
    expect(detailOf(r).qualifyingAssetValue).toBe(0);
    expect(r.culturalHeritageDeferredTax).toBe(0);
  });

  it("2022 상속: 아들이 비과세 천연기념물을 함께 받아도 과세가액·㉗이 없을 때와 같다", () => {
    const without = calc2022(N32_ITEMS);
    const r = calc2022([...N32_ITEMS, item("천연기념물", 1000 * M, "s1", "natural_monument")]);
    expect(r.taxableEstateValue).toBe(without.taxableEstateValue);
    expect(r.culturalHeritageDeferredTax).toBe(without.culturalHeritageDeferredTax);
    expect(r.finalTax).toBe(without.finalTax);
  });
});
