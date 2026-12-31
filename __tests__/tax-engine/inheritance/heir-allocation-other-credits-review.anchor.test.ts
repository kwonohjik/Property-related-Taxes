/**
 * 상속인별 배부 §29·§30 안분 — 리뷰 반영 anchor (RO2612 법령 근거 레인 inh-29-30, 2026-12-08)
 *
 *  R1) reconcile 가드 통과 시 creditDetail.totalCredit에 조특법 특례 증여세액이 빠지지 않는다
 *      (산출세액 + 할증 − totalCredit = 결정세액).
 *  R2) 안분 전부터 ⑬이 음수인 상속인(일반 §28 공제 > ⑪ + 할증) — 음수 ⑬은 종전대로 두어 Σ⑬을 보존하고,
 *      그 상속인 몫이 다른 상속인에게 옮겨 가면 재배부로 센다(경계값에 따라 안내가 갈리지 않는다).
 *  R3) 특례 ⑫c가 수증 상속인 ⑪ + 할증을 넘는 초과분은 §29·§30과 별도 풀(priorGiftOverflowShare)로 배부 —
 *      Σ특례 ⑫c + Σ초과분 재배부 = 요약 specialTreatmentCredit.
 *  R4) 흡수 상속인(최다 과세표준상당액)이 특례 수증자여도 특례분이 ⑫c에 남는다.
 *  R5) 반올림 잔차는 가중치 최대 납세의무자가 흡수한다 (Σ안분 = 공제 합).
 *
 * 기대값은 엔진 출력과 별도로 세액 항등식(Σ⑬ = 요약 §69 기준, Σ⑮ = 결정세액)을 함께 단언한다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CH2: Heir = { id: "ch2", relation: "child", name: "차남", birthDate: "1977-01-01" };
const CH3: Heir = { id: "ch3", relation: "child", name: "삼남", birthDate: "1979-01-01" };
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true };

const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const apt = (v: number): EstateItem =>
  ({ id: "a", category: "real_estate_apartment", name: "아파트", marketValue: v, heirAllocations: [{ heirId: "sp", amount: v }] }) as EstateItem;

function mk(o: { heirs?: Heir[]; items: EstateItem[]; credit?: Record<string, unknown>; gifts?: PriorGift[]; debtItems?: DebtItem[]; spouseActual?: number }): InheritanceTaxInput {
  const heirs = o.heirs ?? [SP, CH];
  return {
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: o.items,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    ...(o.debtItems ? { debtItems: o.debtItems } : {}),
    preGiftsWithin10Years: o.gifts ?? [],
    heirs,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: o.spouseActual ?? 3_000_000_000 },
    creditInput: { priorGifts: o.gifts ?? [], isFiledOnTime: true, ...(o.credit ?? {}) },
  } as InheritanceTaxInput;
}

type R = ReturnType<typeof calcInheritanceTax>;
const per = (r: R, id: string) => r.heirAllocationResult!.perHeir[id];
function sum(r: R, key: "preFilingCreditTax" | "finalTax" | "priorGiftCredit" | "priorGiftSpecialCredit" | "priorGiftOverflowShare" | "otherCreditShare") {
  return Object.values(r.heirAllocationResult!.perHeir)
    .filter((h) => h.isTaxPayer !== false)
    .reduce((s, h) => s + (h[key] ?? 0), 0);
}

// 창업자금 30억 증여(증여세 2.5억 납부) — 사용자가 직접 입력한 증여세 과세표준 5억(법규과-1702형 가산 증여 과세표준 축소)
const SPECIAL: PriorGift = {
  giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxBase: 500_000_000,
  priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 250_000_000, specialTreatmentType: "startup",
} as PriorGift;
// 증여세 과세표준 1억으로 줄면 ⑪(한도 아님) 자체가 증여세 2.5억보다 작아 초과분이 생긴다
const SPECIAL_OVER: PriorGift = { ...SPECIAL, giftTaxBase: 100_000_000 } as PriorGift;
const F29 = { foreignTaxPaid: 300_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
const F29_SMALL = { foreignTaxPaid: 30_000_000, foreignInheritanceTaxBase: 1_000_000_000 };

describe("R1 — reconcile 통과 시 totalCredit에 특례 증여세액 포함", () => {
  it("특례 한도 케이스: 산출세액 + 할증 − totalCredit = 결정세액 (371,125,000 = 특례 250,000,000 + §69 121,125,000)", () => {
    const r = calcInheritanceTax(mk({ items: [apt(6e9), cash("b", "ch", 4e9)], gifts: [SPECIAL] }));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    expect(r.creditDetail!.totalCredit).toBe(371_125_000);
    expect(r.computedTax + r.generationSkipSurcharge - r.creditDetail!.totalCredit).toBe(r.finalTax);
    expect(r.finalTax).toBe(3_916_375_000);
  });

  it("특례 + §29 3억: totalCredit 662,125,000 = 산출 4,287,500,000 − 결정 3,625,375,000", () => {
    const r = calcInheritanceTax(mk({ items: [apt(6e9), cash("b", "ch", 4e9)], gifts: [SPECIAL], credit: F29 }));
    expect(r.creditDetail!.totalCredit).toBe(662_125_000);
    expect(r.computedTax + r.generationSkipSurcharge - r.creditDetail!.totalCredit).toBe(r.finalTax);
    expect(sum(r, "finalTax")).toBe(r.finalTax);
  });
});

describe("R2 — 안분 전부터 ⑬ 음수인 상속인: 음수 ⑬ 유지(Σ⑬ 보존) · 몫 이동은 재배부로 계상", () => {
  // 배우자 0원 · 장남 현금 3억(장례비 500만 부담)과 일반 증여 10억(증여세 입력 4억, 과세표준 9.5억) · 차남 창업자금 특례 30억(과세표준 25억)
  //   과세가액 42.95억 − 일괄 5억 − 배우자 최소 5억 = 과세표준 3,295,000,000 · 산출 1,187,500,000
  //   가목 3,295,000,000 − 34.5억 = −155,000,000(특례 증여는 §24 3호에서 빼지 않는다) → 전부 장남 ⇒ 장남 ⑥ 795,000,000 < 증여 과세표준 9.5억
  //   장남 ⑪ = 1,187,500,000 × 795/3,295 = 286,513,657 · ⑫b = 1,187,500,000 × 950/3,295 = 342,374,810 → ⑬ −55,861,153
  //   음수의 원인이 일반 §28(한도 > ⑪)이다. 종전 시료(장남 받은 재산 0 · 장례비 분담으로 −24,583)는 다목을 0으로 보게 되어 0이 됐다 — 아래 마지막 it.
  const G: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 400_000_000 } as PriorGift;
  const S: PriorGift = { ...SPECIAL, doneeId: "ch2", giftTaxBase: 2_500_000_000 } as PriorGift;
  const heirs = [SP, CH, CH2];
  const items = [cash("a", "ch", 3e8)];
  const debtItems = [{ id: "f", category: "funeral", name: "장례비", amount: 5_000_000, heirAllocations: [{ heirId: "ch", amount: 5_000_000 }] }] as DebtItem[];

  it("[대조군] 공제 없음 — 장남 ⑬ −55,861,153 · Σ⑮ = 결정세액(요약 §28이 상속인별 후단 한도 합이라 가드 통과)", () => {
    const r = calcInheritanceTax(mk({ heirs, items, gifts: [G, S], debtItems, spouseActual: 0 }));
    expect(per(r, "ch").computedTaxShare).toBe(286_513_657);
    expect(per(r, "ch").priorGiftCredit).toBe(342_374_810);
    expect(per(r, "ch").preFilingCreditTax).toBe(-55_861_153);
    expect(per(r, "ch").otherCreditShare).toBeUndefined();
    expect(r.heirAllocationResult!.negativeNetShareTotal).toBeUndefined();
    // 종전 −2: 요약 §28이 전단 floor라 Σ⑬ ≠ 요약 §69 기준 → 가드 미통과. §28② 후단 상속인별 한도 합으로 같아졌다.
    expect(sum(r, "finalTax") - r.finalTax).toBe(0);
  });

  it("§29 3천만: 장남 ⑬ 음수 유지 · 차남이 3천만 전부 흡수 · 장남 몫 이동 7,238,240 재배부 · Σ⑬·Σ⑮ 항등식 ±2", () => {
    // 장남 1차 몫 = 30,000,000 × 795/3,295 = 7,238,240 · 차남 ⑬ = 900,986,343 − 특례 2.5억 − 3천만 = 620,986,343
    const r = calcInheritanceTax(mk({ heirs, items, gifts: [G, S], debtItems, spouseActual: 0, credit: F29_SMALL }));
    expect(per(r, "ch").preFilingCreditTax).toBe(-55_861_153);
    expect(per(r, "ch").otherCreditShare).toBeUndefined();
    expect(per(r, "ch2").otherCreditShare).toBe(30_000_000);
    expect(per(r, "ch2").preFilingCreditTax).toBe(620_986_343);
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBe(7_238_240);
    expect(Math.abs(sum(r, "preFilingCreditTax") - r.creditDetail!.filingCreditBase!)).toBeLessThanOrEqual(1);
    expect(Math.abs(sum(r, "finalTax") - r.finalTax)).toBeLessThanOrEqual(2);
    // 재배부가 있으니 고지도 나온다
    const notices = buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax).map((n) => n.key);
    expect(notices).toContain("other-credit-redistributed-note");
  });

  it("종전 시료(배우자 현금 30억 · 장남 증여 10억·증여세 3억): 장례비 분담만으로 생기던 ⑬ −24,583이 0이 된다", () => {
    // 과세표준 1,095,000,000 · 산출 278,000,000 · 장남 ⑪ = ⑫b = 278,000,000 × 950/1,095 = 241,187,215
    const g = { ...G, giftTaxPaid: 300_000_000 } as PriorGift;
    const r = calcInheritanceTax(mk({ items: [cash("a", "sp", 3e9)], gifts: [g] }));
    expect(per(r, "ch").computedTaxShare).toBe(241_187_215);
    expect(per(r, "ch").priorGiftCredit).toBe(241_187_215);
    expect(per(r, "ch").preFilingCreditTax).toBe(0);
    expect(sum(r, "finalTax")).toBe(r.finalTax);
  });
});

describe("R3 — 특례 ⑫c 초과분은 §29·§30과 별도 풀로 재배부", () => {
  // 과세표준 8,995,000,000 − 35억 = 5,495,000,000 · 산출 2,287,500,000. 장남은 받은 재산 없이 장례비 200만을 분담해 다목 0
  //   (사용자 결정 2026-12-25 N-06) → ⑥ = 증여 과세표준 1억 · ⑪ = 2,287,500,000 × 100/5,495 = 41,628,753
  //   · 초과분 250,000,000 − 41,628,753 = 208,371,247. 수정 전(다목 −200만) ⑪ 40,879,505 · 초과 209,120,495
  const items = [apt(6e9)];

  it("§29 없음: 장남 ⑫c 특례분 41,628,753(⑪) · 초과 208,371,247은 배우자 ⑬에서 · Σ특례 ⑫c + Σ초과 = 요약 특례 250,000,000", () => {
    const r = calcInheritanceTax(mk({ items, gifts: [SPECIAL_OVER] }));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    expect(per(r, "ch").priorGiftSpecialCredit).toBe(41_628_753);
    expect(per(r, "ch").priorGiftSpecialCut).toBe(208_371_247);
    expect(per(r, "ch").preFilingCreditTax).toBe(0);
    expect(per(r, "sp").priorGiftOverflowShare).toBe(208_371_247);
    expect(per(r, "sp").otherCreditShare).toBeUndefined();
    expect(sum(r, "priorGiftSpecialCredit") + sum(r, "priorGiftOverflowShare")).toBe(r.creditDetail!.specialTreatmentCredit);
    expect(r.heirAllocationResult!.priorGiftOverflowTotal).toBe(208_371_247);
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBeUndefined();
    expect(sum(r, "preFilingCreditTax")).toBe(r.creditDetail!.filingCreditBase);
    expect(sum(r, "finalTax")).toBe(r.finalTax);
  });

  it("§29·§30이 0인데 「§29·§30 안분」 행·고지가 나오지 않고 ⑫c 초과분 행·고지만 나온다", () => {
    const r = calcInheritanceTax(mk({ items, gifts: [SPECIAL_OVER] }));
    const d = buildSummaryTable(r, [SP, CH]);
    expect(d.rows.some((x) => x.rowId === "row-other-credit-alloc")).toBe(false);
    const ov = d.rows.find((x) => x.rowId === "row-prior-gift-overflow");
    expect(ov?.total).toBe(208_371_247);
    expect(ov?.perHeir).toEqual({ sp: 208_371_247, ch: null });
    expect(d.rows.find((x) => x.rowId === "row-13-preFiling")?.label).toBe("차가감세액 (⑪ + *4 − ⑫c − 특례 초과분 재배부)");
    expect(d.rows.find((x) => x.rowId === "row-12c-credit")?.label).toContain("Min(a − 특례, b) + 특례 증여세");
    // 장남 장례비 분담 200만(받은 재산 0) → 다목 0 고지가 함께 나온다
    const keys = buildAllocationNotices(d, r.finalTax).map((n) => n.key);
    expect(keys).toEqual(["prior-gift-overflow-note", "negative-net-share-note"]);
  });

  it("§29 3천만 추가: 초과분 → §29 순서 · 수증 상속인(⑬ = 0 시작) 몫 545,951이 재배부로 계상 · Σ⑬ = 요약 §69 기준 · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ items, gifts: [SPECIAL_OVER], credit: F29_SMALL }));
    expect(per(r, "sp").priorGiftOverflowShare).toBe(208_371_247);
    expect(per(r, "sp").otherCreditShare).toBe(30_000_000);
    expect(per(r, "ch").otherCreditShare).toBeUndefined();
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBe(545_951);
    expect(sum(r, "preFilingCreditTax")).toBe(r.creditDetail!.filingCreditBase);
    expect(sum(r, "finalTax")).toBe(r.finalTax);
    expect(r.finalTax).toBe(1_947_275_000);
  });
});

describe("R4 — 흡수 상속인이 특례 수증자여도 특례분이 ⑫c에 남는다", () => {
  it("장남(최다 과세표준상당액 = 흡수자) 특례 250,000,000 유지 · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(
      mk({ heirs: [SP, CH, CORP], items: [apt(2e9), cash("b", "ch", 6e9), cash("c", "corp", 1e9)], gifts: [SPECIAL] }),
    );
    const ph = r.heirAllocationResult!.perHeir;
    expect(ph.ch.taxBaseShare).toBeGreaterThan(ph.sp.taxBaseShare);
    expect(ph.ch.priorGiftSpecialCredit).toBe(250_000_000);
    expect(ph.ch.priorGiftCredit).toBe(250_000_000);
    expect(sum(r, "finalTax")).toBe(r.finalTax);
  });
});

describe("R5 — 반올림 잔차는 가중치 최대 납세의무자가 흡수", () => {
  it("3자녀 §29 1억: Σ안분 = 100,000,000 · 최대 가중치(장남)가 +1원 흡수 33,333,334 / 33,333,333 / 33,333,333", () => {
    const r = calcInheritanceTax(
      mk({
        heirs: [CH, CH2, CH3],
        items: [cash("a", "ch", 2e9), cash("b", "ch2", 2e9), cash("c", "ch3", 2e9)],
        credit: { foreignTaxPaid: 100_000_000, foreignInheritanceTaxBase: 1_000_000_000 },
      }),
    );
    expect(r.creditDetail!.foreignTaxCredit).toBe(100_000_000);
    expect(per(r, "ch").otherCreditShare).toBe(33_333_334);
    expect(per(r, "ch2").otherCreditShare).toBe(33_333_333);
    expect(per(r, "ch3").otherCreditShare).toBe(33_333_333);
    expect(sum(r, "otherCreditShare")).toBe(100_000_000);
  });
});

// Q-8(사용자 결정 2026-12-29): §29 한도에서 영리법인 면제를 먼저 뺀다 — 종전 미배부 잔액 573,180,340은 생기지 않는다.
describe("영리법인 면제와 §29가 겹치는 경우 — 면제를 뺀 한도까지만 공제해 미배부 잔액이 없다", () => {
  it("장남 현금 10억 · 영리법인 유증 90억 · §29 10억: Σ⑮ = 결정세액 = 0 · 공제 = 산출세액 − 면제", () => {
    const r = calcInheritanceTax(
      mk({
        heirs: [CH, CORP],
        items: [cash("a", "ch", 1e9), cash("b", "corp", 9e9)],
        credit: { foreignTaxPaid: 1_000_000_000, foreignInheritanceTaxBase: 9_000_000_000 },
      }),
    );
    expect(r.finalTax).toBe(0);
    expect(sum(r, "finalTax")).toBe(0);
    expect(r.creditDetail!.foreignTaxCredit).toBe(r.computedTax - r.corporateExemption!.amount);
    expect(r.heirAllocationResult!.otherCreditUnallocated ?? 0).toBe(0);
    const notices = buildAllocationNotices(buildSummaryTable(r, [CH, CORP]), r.finalTax);
    const keys = notices.map((n) => n.key);
    expect(keys).not.toContain("unallocated-remainder-note");
    expect(keys).not.toContain("unallocated-credit-note");
    expect(notices.map((n) => n.text).join("")).not.toContain("다릅니다");
  });
});
