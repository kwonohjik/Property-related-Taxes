/**
 * 조특법 §30의5⑩ 후단(§30의6⑤ 준용) — 특례 증여세액이 상속세 산출세액보다 많은 차액은 「환급하지 아니한다」.
 *
 * 수정 전: 그 차액이 §29·§30 미배부 잔액과 합쳐져 「배부하지 못했습니다 … (확인 필요)」로 고지됐다(2026-12-20 리뷰 실측).
 * 수정 후: 엔진 echo specialCreditNonRefundable로 분리하고, 법문을 인용한 확정 고지(special-credit-non-refundable-note)를 낸다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type { EstateItem, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true };
const heirs = [SP, CH];

const cash = (v: number, heirId = "sp", id = "c"): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;

function mk(
  items: EstateItem[],
  gifts: PriorGift[],
  o: { heirs?: Heir[]; deathDate?: string; credit?: Record<string, unknown> } = {},
): InheritanceTaxInput {
  const heirs = o.heirs ?? [SP, CH];
  return {
    decedentType: "resident",
    deathDate: o.deathDate ?? "2026-01-01",
    estateItems: items,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs },
    creditInput: { priorGifts: gifts, isFiledOnTime: true, ...(o.credit ?? {}) },
  } as InheritanceTaxInput;
}

// 창업자금 증여 501,000,000(과세표준 1,000,000 · 증여세 100,000)
const STARTUP: PriorGift = {
  giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 501_000_000, giftTaxBase: 1_000_000,
  priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 100_000, specialTreatmentType: "startup",
} as PriorGift;

const notices = (r: ReturnType<typeof calcInheritanceTax>, hs: Heir[] = heirs) =>
  buildAllocationNotices(buildSummaryTable(r, hs), r.finalTax);
const noteText = (r: ReturnType<typeof calcInheritanceTax>, key: string, hs: Heir[] = heirs) =>
  notices(r, hs).find((n) => n.key === key)?.text;

describe("§30의5⑩ 후단 — 특례 증여세 비환급 차액 고지", () => {
  it("NR-1: 상속세 산출세액 0 — 특례 증여세 100,000원 전액이 비환급 고지 · 「배부하지 못함(확인 필요)」 고지 없음", () => {
    const r = calcInheritanceTax(mk([cash(100_000_000)], [STARTUP]));
    expect(r.computedTax).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(100_000);
    expect(r.heirAllocationResult!.otherCreditUnallocated).toBeUndefined();

    const ns = notices(r);
    const keys = ns.map((n) => n.key);
    expect(keys).toContain("special-credit-non-refundable-note");
    expect(keys).not.toContain("unallocated-remainder-note");
    const text = ns.find((n) => n.key === "special-credit-non-refundable-note")!.text;
    expect(text).toContain("100,000원");
    expect(text).toContain("환급하지 아니한다");
    expect(text).not.toContain("확인 필요");
  });

  it("NR-2: 상속세가 특례 증여세보다 커 전액 공제되는 경우 — 비환급 echo·고지 없음", () => {
    const r = calcInheritanceTax(mk([cash(3_000_000_000)], [STARTUP]));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(100_000);
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBeUndefined();
    expect(notices(r).map((n) => n.key)).not.toContain("special-credit-non-refundable-note");
  });

  it("NR-3: 비환급 차액 = 특례 증여세 − 요약 특례 공제액 (요약 경로와 같은 금액)", () => {
    const r = calcInheritanceTax(mk([cash(100_000_000)], [STARTUP]));
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(
      STARTUP.giftTaxPaid! - (r.creditDetail!.specialTreatmentCredit ?? 0),
    );
  });

  it("NR-4: 영리법인 몫이 커서 ⑬이 모자란 경우 — 요약은 특례 전액 공제 · 비환급 0 · 남은 금액은 종전 「배부하지 못함」 고지", () => {
    const hs = [SP, CH, CORP];
    const big: PriorGift = { ...STARTUP, giftAmount: 3_000_000_000, giftTaxBase: 100_000_000, giftTaxPaid: 250_000_000 } as PriorGift;
    const r = calcInheritanceTax(mk([cash(100_000_000, "ch", "c1"), cash(9_000_000_000, "corp", "c2")], [big], { heirs: hs }));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    expect(r.creditDetail!.specialTreatmentNonRefundable).toBeUndefined();
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBeUndefined();
    expect((r.heirAllocationResult!.otherCreditUnallocated ?? 0)).toBeGreaterThan(0);
    const keys = notices(r, hs).map((n) => n.key);
    expect(keys).not.toContain("special-credit-non-refundable-note");
    expect(keys).toContain("unallocated-remainder-note");
  });

  it("NR-5: 상속개시 2022-06-01 — §30의5⑨ 후단 · 가업승계 §30의6④ 준용으로 인용", () => {
    const r = calcInheritanceTax(mk([cash(100_000_000)], [STARTUP], { deathDate: "2022-06-01" }));
    const t = noteText(r, "special-credit-non-refundable-note")!;
    expect(t).toContain("조특법 §30의5⑨ 후단");
    expect(t).toContain("조특법 §30의6④ 준용");
    expect(t).not.toContain("§30의5⑩");
  });

  it("NR-6: 상속개시 2019-06-01 → §30의6③ · 2026-01-01 → §30의5⑩ 후단·§30의6⑤", () => {
    const old = calcInheritanceTax(mk([cash(100_000_000)], [STARTUP], { deathDate: "2019-06-01" }));
    expect(noteText(old, "special-credit-non-refundable-note")).toContain("조특법 §30의6③ 준용");
    const cur = calcInheritanceTax(mk([cash(100_000_000)], [STARTUP]));
    const t = noteText(cur, "special-credit-non-refundable-note")!;
    expect(t).toContain("조특법 §30의5⑩ 후단");
    expect(t).toContain("조특법 §30의6⑤ 준용");
  });

  it("NR-7: 일반 증여세액공제가 먼저 빠진 경우 — 비교 기준이 법문과 달라 확인 필요 문장을 붙인다", () => {
    const general: PriorGift = {
      giftDate: "2022-01-01", isHeir: true, doneeId: "sp", giftAmount: 2_000_000_000, giftTaxPaid: 500_000_000,
    } as PriorGift;
    const big: PriorGift = { ...STARTUP, giftAmount: 3_000_000_000, giftTaxBase: 100_000_000, giftTaxPaid: 2_000_000_000 } as PriorGift;
    const r = calcInheritanceTax(mk([cash(1_000_000_000)], [general, big]));
    expect(r.creditDetail!.giftTaxCredit).toBeGreaterThan(0);
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(r.creditDetail!.specialTreatmentNonRefundable);
    const t = noteText(r, "special-credit-non-refundable-note")!;
    expect(t).toContain("일반 증여세액공제를 먼저 뺀");
    expect(t).toContain("확인 필요");
  });

  it("NR-8: §28② 후단 재계산(세대생략 수유자 증여)으로 비환급액이 바뀌어도 배부표 비환급 = 요약 비환급 · 미배부 고지 없음", () => {
    const C = { id: "ch", relation: "child", name: "장남", birthDate: "1970-01-01", isHeir: true } as Heir;
    const G = {
      id: "g", relation: "legatee", name: "손녀", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
    } as unknown as Heir;
    const hs = [C, G];
    const general: PriorGift = {
      giftDate: "2022-01-01", isHeir: false, doneeId: "g", giftAmount: 300_000_000, giftTaxPaid: 300_000_000,
    } as PriorGift;
    const big: PriorGift = { ...STARTUP, giftAmount: 5_000_000_000, giftTaxBase: 100_000_000, giftTaxPaid: 3_000_000_000 } as PriorGift;
    let checked = 0;
    for (const [cv, gv] of [[1_000_000_000, 500_000_000], [800_000_000, 1_000_000_000], [2_000_000_000, 300_000_000]]) {
      const r = calcInheritanceTax(
        mk([cash(cv, "ch", "c1"), cash(gv, "g", "c2")], [general, big], { heirs: hs }),
      );
      const summaryNR = r.creditDetail!.specialTreatmentNonRefundable;
      if (!summaryNR) continue;
      checked++;
      expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(summaryNR);
      expect(notices(r, hs).map((n) => n.key)).not.toContain("unallocated-remainder-note");
    }
    expect(checked).toBeGreaterThan(0);
  });
});
