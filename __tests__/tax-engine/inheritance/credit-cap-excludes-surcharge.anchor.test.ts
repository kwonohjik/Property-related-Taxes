/**
 * 외국납부세액공제(§29)·조특법 특례 증여세 공제의 상한 — 세대생략 할증(§27)을 뺀 산출세액 (세액공제 리뷰 Q-2 · N-10 · N-12 · C-1)
 *
 * 사용자 결정(2026-12-28): 단기재상속공제(§30③)와 같은 기준으로 통일한다.
 *   상한 = max(0, 산출세액(§26, 할증 제외) − 증여세액공제(§28) − 영리법인 사전증여분 §28 공제)
 *   근거: §29 「상속세산출세액에서 공제한다」 · 서일46014-10996(제28조~제30조 공제 합계가 산출세액을 넘으면 넘는 부분은 없는 것으로).
 *   회신은 할증이 산출세액에 드는지 말하지 않는다 — 할증 제외는 §26 정의어와 §69① 괄호의 대비에 따른 해석이다.
 *   할증·특례 증여세를 직접 다룬 해석례는 찾지 못했다(확인 필요).
 *
 * 배부표: 요약에서 공제하지 않은 특례 증여세(비환급)를 먼저 떼고 나머지만 다른 상속인에게 나눈다 — Σ⑮ = 결정세액.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const H = {
  s: { id: "s", relation: "spouse", name: "배우자" },
  a: { id: "a", relation: "child", name: "장남", birthDate: "1975-01-01" },
  b: { id: "b", relation: "child", name: "차녀", birthDate: "1977-01-01" },
  g: { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true },
  co: { id: "co", relation: "corporate", name: "법인", isHeir: false, isForProfit: true },
} as unknown as Record<string, Heir>;
const cash = (to: string, v: number) => ({ id: `c-${to}`, category: "cash", name: to, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });
const corpGift = (giftAmount: number, tax: number) => ({
  giftDate: "2024-02-01", isHeir: false, doneeId: "co", beneficiaryType: "corporate", giftAmount, giftTaxPaid: 0, corporateGiftComputedTax: tax,
});
const special = (giftAmount: number, giftTaxPaid: number, over: object = {}) => ({
  giftDate: "2020-01-01", isHeir: true, doneeId: "a", giftAmount, giftTaxPaid, specialTreatmentType: "startup", ...over,
});
const base = (giftTaxBase: number) => ({ giftTaxBase, priorGiftTaxBaseInputMode: "manual" });

function run(o: { death: string; heirs: string; items: object[]; gifts?: object[]; credit?: object; debts?: number }) {
  const heirs = o.heirs.split(" ").map((k) => H[k]);
  const gifts = o.gifts ?? [];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: o.death, estateItems: o.items, funeralExpense: 0, funeralIncludesBongan: false, debts: o.debts ?? 0,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs }, creditInput: { priorGifts: gifts, isFiledOnTime: true, ...o.credit },
  } as unknown as InheritanceTaxInput);
  const per = r.heirAllocationResult!.perHeir;
  const sum15 = Object.values(per).filter((h) => h.isTaxPayer !== false).reduce((s, h) => s + h.finalTax, 0);
  const notices = buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax);
  return { r, c: r.creditDetail, per, sum15, notices, form: buildFilingForm9Data(r, heirs, o.death).values! };
}
/** 채무가 상속재산보다 커 간접배부 분모가 0 이하 — ⑪ 합계가 산출세액보다 크다 */
const OVER_DISTRIBUTED = {
  death: "2026-05-01", heirs: "a", items: [cash("a", 610_392_260)], debts: 1_042_000_000,
  gifts: [
    { giftDate: "2023-03-01", isHeir: true, doneeId: "a", giftAmount: 3_600_000_000, giftTaxPaid: 1_272_578_270, ...base(3_501_799_260) },
    { ...special(240_000_000, 85_429_962, base(230_122_473)), giftDate: "2023-03-01" },
  ],
  credit: { foreignTaxPaid: 264_000_000, foreignInheritanceTaxBase: 5e9 },
};
const gapWarnings = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("⑮"));

describe("C-1 — 외국납부세액공제는 할증에서 빼지 않는다", () => {
  // 과세표준 14.95억 · 산출세액 438,000,000 · 할증 52,691,729 · 외국세액 8억
  it.each([14.95e8, 20e8])("국외 과세표준 %i — 공제 438,000,000 · 결정세액 51,110,977(할증 − 3%)", (foreignInheritanceTaxBase) => {
    const { r, c, sum15 } = run({
      death: "2026-03-10", heirs: "a g", items: [cash("a", 12e8), cash("g", 8e8)], credit: { foreignTaxPaid: 8e8, foreignInheritanceTaxBase },
    });
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([438_000_000, 52_691_729]);
    expect(c.foreignTaxCredit).toBe(438_000_000);
    expect(r.finalTax).toBe(51_110_977); // 종전 국외 과세표준 20억이면 공제 490,691,729 · 결정 0
    expect(sum15).toBe(r.finalTax);
  });
});

describe("N-12 — 특례 증여세 공제는 할증에서 빼지 않는다", () => {
  // 배우자·장남·손녀(현금 3억 전부) · 장남 창업자금 8억 · 산출세액 50,000,000 · 할증 4,109,589
  it.each([
    [45_000_000, 45_000_000, undefined, 8_836_301],
    [52_000_000, 50_000_000, 2_000_000, 3_986_301],
    [80_000_000, 50_000_000, 30_000_000, 3_986_301],
  ])("특례세액 %i → 공제 %i · 비환급 %s · 결정세액 %i = Σ⑮", (tax, credit, nonRefundable, finalTax) => {
    const { r, c, sum15, per } = run({ death: "2025-05-06", heirs: "s a g", items: [cash("g", 3e8)], gifts: [special(8e8, tax)] });
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([50_000_000, 4_109_589]);
    expect(c.specialTreatmentCredit).toBe(credit);
    expect(c.specialTreatmentNonRefundable).toBe(nonRefundable);
    expect(r.finalTax).toBe(finalTax);
    expect(sum15).toBe(finalTax);
    expect(per.a.priorGiftSpecialNonRefundable).toBe(nonRefundable);
    expect(gapWarnings(r)).toEqual([]);
  });

  it("비환급 고지 — 할증만 있으면 법문 기준과 같아 「확인 필요」를 붙이지 않는다 · 옛 이력은 종전 문구", () => {
    const { r, notices } = run({ death: "2025-05-06", heirs: "s a g", items: [cash("g", 3e8)], gifts: [special(8e8, 80_000_000)] });
    const text = (ns: typeof notices) => ns.find((n) => n.key === "special-credit-non-refundable-note")!.text;
    expect(text(notices)).toContain("30,000,000원");
    expect(text(notices)).toContain("합계에 들어가지 않습니다");
    expect(text(notices)).not.toContain("확인 필요");
    // 할증은 결정세액에 남는다 — 「상속세가 남지 않아」라고 하면 결정세액 3,986,301과 맞지 않는다
    expect(text(notices)).toContain("산출세액이 남지 않아 공제하지 않았습니다(세대생략 할증에서는 빼지 않습니다)");
    const old = structuredClone(r);
    delete old.creditDetail.taxCreditCap;
    expect(text(buildAllocationNotices(buildSummaryTable(old, [H.s, H.a, H.g]), old.finalTax))).toContain(
      "산출세액에 세대생략 할증을 더하고 일반 증여세액공제를 먼저 뺀 나머지",
    );
  });
});

describe("N-10 — 영리법인 사전증여의 증여세액공제를 먼저 뺀다", () => {
  it("§29: 장남 26억 · 법인 증여 8억(1.8억) · 외국세액 15억 → ㉜ 818,000,000 · ㉘ = ㉕ 998,000,000 · 미배부 고지 없음", () => {
    const { r, form, notices, sum15 } = run({
      death: "2026-03-10", heirs: "a co", items: [cash("a", 26e8)], gifts: [corpGift(8e8, 1.8e8)],
      credit: { foreignTaxPaid: 15e8, foreignInheritanceTaxBase: 30e8 },
    });
    expect([form["㉕"], form["㉘"], form["㉜"]]).toEqual([998_000_000, 998_000_000, 818_000_000]);
    expect([r.finalTax, sum15]).toEqual([0, 0]);
    expect(notices.map((n) => n.key)).not.toContain("unallocated-remainder-note");
  });

  it("특례: 장남·차녀 8억씩 · 법인 증여 3억(5천만) · 가업승계 증여세 5억 → 공제 합계 = 산출세액, 나머지는 비환급", () => {
    const { r, c, form, notices } = run({
      death: "2026-08-01", heirs: "a b co", items: [cash("a", 8e8), cash("b", 8e8)],
      gifts: [corpGift(3e8, 5e7), special(1e8, 5e8, { ...base(1_000_000), specialTreatmentType: "family_business" })],
    });
    const corp = r.corporateExemption!.priorGiftCreditAmount!;
    expect(corp).toBe(50_000_000);
    expect(c.specialTreatmentCredit).toBe(r.computedTax - corp);
    expect(c.specialTreatmentNonRefundable).toBe(500_000_000 - c.specialTreatmentCredit);
    expect(form["㉘"]).toBe(form["㉕"]);
    const keys = notices.map((n) => n.key);
    expect(keys).toContain("special-credit-non-refundable-note");
    expect(keys).not.toContain("unallocated-remainder-note");
    expect(notices.find((n) => n.key === "special-credit-non-refundable-note")!.text).toContain("산출세액에서 영리법인 사전증여의 증여세액공제를 먼저 뺀 나머지");
  });

  it("§30: 상한이 영리법인분만큼 줄어 0원이면 「배부하지 못했습니다」 고지를 내지 않는다(종전 영리법인분만큼 거짓 고지)", () => {
    const { r, c, notices, sum15 } = run({
      death: "2026-08-01", heirs: "a co", items: [cash("a", 15e8)], gifts: [corpGift(4e8, 7e7)],
      credit: {
        shortTermReinheritPriorDeathDate: "2026-01-01", shortTermReinheritTaxPaid: 9e9, shortTermReinheritPriorEstateValue: 1e10,
        shortTermReinheritAssets: [{ name: "재산", priorValue: 1e10 }],
      },
    });
    expect(c.shortTermReinheritCredit).toBe(r.computedTax - r.corporateExemption!.priorGiftCreditAmount!);
    expect([r.finalTax, sum15]).toEqual([0, 0]);
    expect(notices.map((n) => n.key)).not.toContain("unallocated-remainder-note");
  });
});

describe("배부표 — ⑪ 합계가 배부할 산출세액과 다른 구성에서도 Σ⑮ = 결정세액", () => {
  it("비환급 특례 증여세를 다른 상속인의 할증에서 빼지 않는다", () => {
    const { r, sum15 } = run({
      death: "2026-05-01", heirs: "a b g", items: [cash("a", 3e8), cash("b", 4e8), cash("g", 5e8)],
      gifts: [special(6e8, 9e8, base(2e8))],
    });
    expect(r.creditDetail.specialTreatmentNonRefundable).toBeGreaterThan(0);
    expect(r.finalTax).toBeGreaterThan(0);
    expect(sum15).toBe(r.finalTax);
  });

  it("간접배부 음수로 ⑪ 합계가 산출세액보다 큰 경우 — 넘는 만큼 비환급분을 덜 뗀다", () => {
    const g = (o: object) => ({ giftDate: "2023-03-01", ...o });
    const { r, sum15 } = run({
      death: "2026-05-01", heirs: "a g co", items: [cash("a", 72_723_990)], debts: 240_000_000,
      gifts: [
        g({ isHeir: true, doneeId: "a", giftAmount: 269_000_000, giftTaxPaid: 73_558_256, ...base(187_311_281) }),
        g({ isHeir: false, doneeId: "g", giftAmount: 261_000_000, giftTaxPaid: 96_006_962, ...base(245_601_606) }),
        g({ isHeir: true, doneeId: "a", giftAmount: 726_000_000, giftTaxPaid: 182_952_577, specialTreatmentType: "startup", ...base(720_035_798) }),
      ],
    });
    const eleven = Object.values(r.heirAllocationResult!.perHeir).reduce((s, h) => s + h.computedTaxShare, 0);
    expect(eleven).toBeGreaterThan(r.computedTax);
    expect(sum15).toBe(r.finalTax);
  });
});

describe("독립 검토 반영 — 배부표", () => {
  it("수증자를 고르지 않은 특례 행의 공제도 납부비율로 나눈다 — 결정세액 0이면 Σ⑮도 0(고치기 전 48,500,000)", () => {
    const unlisted = { giftDate: "2020-01-01", isHeir: false, giftAmount: 5e8, giftTaxPaid: 5e7, specialTreatmentType: "family_business", ...base(4e8) };
    const { r, sum15, notices, per } = run({
      death: "2026-05-01", heirs: "a co", items: [cash("a", 20e8)], gifts: [corpGift(8e8, 1.8e8), unlisted],
      credit: { foreignTaxPaid: 30e8, foreignInheritanceTaxBase: 60e8 },
    });
    expect(r.creditDetail.specialTreatmentCredit).toBe(50_000_000);
    expect([r.finalTax, sum15]).toEqual([0, 0]);
    expect(per.a.priorGiftOverflowShare).toBe(50_000_000);
    expect(notices.find((n) => n.key === "unlisted-special-credit-note")!.text).toContain("50,000,000원은 표에 받은 사람의 열이 없어");
    expect(notices.map((n) => n.key)).not.toContain("prior-gift-overflow-note"); // 수증 상속인의 세액을 넘은 금액이 아니다
    expect(gapWarnings(r)).toEqual([]);
  });

  it("더 배부된 ⑪을 메운 금액은 세액공제 행이 아니라 조정 행에 적는다 — §29·§30 공제가 0원이면 안분 행이 없다", () => {
    const { r, sum15, notices } = run(OVER_DISTRIBUTED);
    expect([r.creditDetail.foreignTaxCredit, r.creditDetail.shortTermReinheritCredit]).toEqual([0, 0]);
    const rows = buildSummaryTable(r, [H.a]).rows;
    expect(rows.find((x) => x.rowId === "row-other-credit-alloc")).toBeUndefined();
    const adjustment = rows.find((x) => x.rowId === "row-over-distributed-adjustment")!;
    expect(adjustment.total).toBeGreaterThan(0);
    expect(notices.find((n) => n.key === "over-distributed-adjustment-note")!.text).toContain("이 금액은 세액공제가 아니며");
    expect(notices.map((n) => n.key)).not.toContain("other-credit-note");
    expect(sum15).toBe(r.finalTax);
  });

  it("징수유예가 있고 할증만 남아도 Σ⑮ = 결정세액 3,765,690(고치기 전 112,971 적음)", () => {
    const heritage = { id: "h", category: "real_estate_land", name: "문화유산", marketValue: 1e8, culturalHeritageType: "designated", heirAllocations: [{ heirId: "a", amount: 1e8 }] };
    const { r, sum15 } = run({
      death: "2026-05-01", heirs: "s a g", items: [cash("g", 3e8), heritage], gifts: [special(8e8, 4.5e7)],
      credit: { foreignTaxPaid: 10e8, foreignInheritanceTaxBase: 20e8 },
    });
    expect(r.creditDetail.filingCreditCulturalDeferral).toBeGreaterThan(0);
    expect(r.creditDetail.foreignTaxCredit).toBe(5_000_000);
    expect(r.finalTax).toBe(3_765_690);
    expect(sum15).toBe(r.finalTax);
  });
});
