/**
 * 상증법 §69①1호 — 신고세액공제 기준에서 §74 징수유예액을 뺀다 + 구 §12 2호 시기 게이트 (RO2612 별건).
 *
 * §69①(현행, 시행 2026.1.2.): 「상속세산출세액(제27조에 따라 산출세액에 가산하는 금액을 포함한다)에서 다음 각 호의
 *   금액을 공제한 금액의 100분의 3 … 1. 제74조에 따라 징수를 유예받은 금액 2. 이 법 또는 다른 법률에 따라 산출세액에서
 *   공제되거나 감면되는 금액」. 1호는 1997.1.1. 전부개정본부터 같은 문언이고 율만 시기별로 바뀌었다(10·7·5·3%).
 * 결정세액(finalTax)에서는 징수유예를 빼지 않는다(별지9호 ㊲에서만 뺀다 — 종전 설계 유지).
 *
 * 상속인별 귀속(사용자 결정 2026-12-08): 징수유예 몫은 그 문화유산을 받은 상속인(heirAllocations 비율)에게 귀속하고,
 *   몫이 그 상속인 ⑬을 넘으면 넘는 부분은 다른 자연인 납세의무자에게 납부비율로 다시 배부한다. ⑭ = round((⑬ − 몫) × 율),
 *   ⑮ = ⑬ − ⑭. 이 귀속 방식을 정한 명문 규정·해석례는 찾지 못했다(확인 필요).
 *
 * 구 상증법 §12 2호(2022.12.31. 이전 시행본): 「「문화재보호법」에 따른 국가지정문화재 및 시ㆍ도지정문화재와 같은 법에
 *   따른 보호구역에 있는 토지로서 대통령령으로 정하는 토지」 → 비과세. 법률 제19195호(2022.12.31.) 부칙 제6조:
 *   「이 법 시행 전에 상속이 개시된 종전의 제12조제2호의 재산에 대한 상속세 비과세에 관하여는 … 종전의 규정에 따른다.」
 *   ⇒ 2023.1.1. 전 상속개시분의 3호(designated)·4호(natural_monument — 당시 문화재보호법상 국가·시도지정문화재인
 *     천연기념물·명승·기념물)는 징수유예가 아니라 비과세. 1호·2호는 그 전에도 §74 징수유예.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const SPOUSE = { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true } as Heir;

function land(id: string, amount: number, allocs: Array<[string, number]>): EstateItem {
  return {
    id, category: "real_estate_land", name: id, marketValue: amount,
    heirAllocations: allocs.map(([heirId, a]) => ({ heirId, amount: a })),
  } as EstateItem;
}
function heritage(
  id: string, amount: number, type: EstateItem["culturalHeritageType"], allocs: Array<[string, number]>,
): EstateItem {
  return { ...land(id, amount, allocs), category: "other", culturalHeritageType: type } as EstateItem;
}
function input(deathDate: string, heirs: Heir[], estateItems: EstateItem[], over: Partial<InheritanceTaxInput> = {}) {
  return {
    decedentType: "resident", deathDate, estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 자동 계산이 아니다
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate }, creditInput: { isFiledOnTime: true }, ...over,
  } as InheritanceTaxInput;
}
const sumPerHeir = (r: ReturnType<typeof calcInheritanceTax>, f: (h: { finalTax: number; filingCredit: number }) => number) =>
  Object.values(r.heirAllocationResult?.perHeir ?? {}).reduce((s, h) => s + f(h), 0);

describe("§69①1호 — 신고세액공제 기준에서 §74 징수유예액 차감", () => {
  it("P1 자녀 단독, 토지 30억 + 국가지정 10억(2026-06-01): 기준 965,222,153 · 공제 28,956,665 · 결정세액 1,258,543,335", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ]));
    // §76① 분모 = 상속세 과세가액 3,995,000,000 (서일46014-10683) — 종전 평가액 4,000,000,000 분모는 321,875,000
    expect(r.culturalHeritageDeferredTax).toBe(322_277_847);
    expect(r.creditDetail.filingCreditBase).toBe(965_222_153);
    expect(r.creditDetail.filingCredit).toBe(28_956_665);
    expect(r.finalTax).toBe(1_258_543_335);
    const f9 = buildFilingForm9Data(r, [CHILD], "2026-06-01").values ?? {};
    expect(f9["㉞"]).toBe(28_956_665);
    expect(f9["㊶"]).toBe(936_265_488);
    expect(r.heirAllocationResult?.perHeir.c1.culturalDeferralShare).toBe(322_277_847);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
  });

  it("P2 배우자 + 자녀, 문화유산 10억은 자녀 수령: 요약 공제 6,252,391 = Σ⑭ · 자녀 ⑭ 3,127,239 · 배우자 ⑭ 3,125,152", () => {
    const r = calcInheritanceTax(input("2026-06-01", [SPOUSE, CHILD], [
      land("e1", 3_000_000_000, [["s1", 1_500_000_000], ["c1", 1_500_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ]));
    expect(r.culturalHeritageDeferredTax).toBe(69_586_983);
    // 총액 원 미만 반올림(RO2612 별건 1) — 종전 상속인별 반올림 합 6,252,390 · 결정세액 271,747,610
    expect(r.creditDetail.filingCredit).toBe(6_252_391);
    expect(r.finalTax).toBe(271_747_609);
    const ph = r.heirAllocationResult!.perHeir;
    expect(ph.c1.culturalDeferralShare).toBe(69_586_983);
    expect(ph.s1.culturalDeferralShare ?? 0).toBe(0);
    expect(ph.c1.filingCredit).toBe(3_127_239);
    expect(ph.s1.filingCredit).toBe(3_125_152); // 총액 6,252,391의 최대잔여법 배분
    expect(ph.c1.finalTax).toBe(ph.c1.preFilingCreditTax - ph.c1.filingCredit); // ⑮ = ⑬ − ⑭ 유지
    expect(sumPerHeir(r, (h) => h.filingCredit)).toBe(r.creditDetail.filingCredit);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
  });

  it("P4 자녀 단독, 문화유산 20억(100%): 공제 0 · 결정세액 438,000,000 = 징수유예 · ㊶ 0", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      heritage("e1", 2_000_000_000, "designated", [["c1", 2_000_000_000]]),
    ]));
    expect(r.culturalHeritageDeferredTax).toBe(438_000_000);
    expect(r.creditDetail.filingCredit).toBe(0);
    expect(r.finalTax).toBe(438_000_000);
    expect(buildFilingForm9Data(r, [CHILD], "2026-06-01").values?.["㊶"]).toBe(0);
  });

  it("시기별 율: 2016-06-01 상속개시(10%) — 1호 문화유산자료 10억: 공제 96,522,215 · 결정세액 1,190,977,785", () => {
    const r = calcInheritanceTax(input("2016-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "heritage_data", [["c1", 1_000_000_000]]),
    ]));
    expect(r.culturalHeritageDeferredTax).toBe(322_277_847);
    expect(r.creditDetail.filingCredit).toBe(96_522_215);
    expect(r.finalTax).toBe(1_190_977_785);
  });

  it("넘침 재배부: 문화유산을 받은 자녀 ⑬이 0(특례 증여세액 공제)이면 징수유예 몫 전액을 배우자에게 납부비율로 다시 배부", () => {
    // 특례 증여세액(조특법 §30의5⑩ — §28② 한도 밖)을 크게 넣어 자녀 ⑬을 0으로 만든 구조 검증용 입력
    const gift = { id: "g2", giftDate: "2020-01-01", giftAmount: 600_000_000, giftTaxPaid: 350_000_000, doneeId: "c1", isHeir: true, specialTreatmentType: "startup" } as never;
    const r = calcInheritanceTax(input("2026-06-01", [SPOUSE, CHILD], [
      land("e1", 4_000_000_000, [["s1", 4_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ], { preGiftsWithin10Years: [gift], creditInput: { isFiledOnTime: true, priorGifts: [gift] } }));
    const a = r.heirAllocationResult!;
    expect(r.culturalHeritageDeferredTax).toBe(121_179_624);
    expect(a.perHeir.c1.preFilingCreditTax).toBe(0);
    expect(a.perHeir.c1.culturalDeferralShare ?? 0).toBe(0);
    expect(a.perHeir.s1.culturalDeferralShare).toBe(121_179_624);
    expect(a.culturalDeferralRedistributed).toBe(121_179_624);
    expect(a.culturalDeferralUnallocated).toBeUndefined();
    expect(r.creditDetail.filingCreditBase).toBe(206_820_376);
    expect(r.creditDetail.filingCredit).toBe(6_204_611);
    expect(r.finalTax).toBe(321_795_389);
    expect(sumPerHeir(r, (h) => h.filingCredit)).toBe(r.creditDetail.filingCredit);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
  });

  it("기한 내 신고가 아니면(§69 없음) 기준에서 빼지 않고 상속인별 몫도 나누지 않는다 — echo·⑭ 라벨 행 없음, Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(input("2026-06-01", [SPOUSE, CHILD], [
      land("e1", 3_000_000_000, [["s1", 1_500_000_000], ["c1", 1_500_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ], { creditInput: { isFiledOnTime: false } }));
    expect(r.culturalHeritageDeferredTax).toBe(69_586_983);
    expect(r.creditDetail.filingCredit).toBe(0);
    expect(r.creditDetail.filingCreditCulturalDeferral).toBeUndefined();
    expect(r.creditDetail.filingCreditBase).toBe(r.computedTax);
    const ph = Object.values(r.heirAllocationResult!.perHeir);
    expect(ph.every((h) => (h.culturalDeferralShare ?? 0) === 0)).toBe(true);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
  });

  it("세액공제 단위: 영리법인 면제(§69①2호)와 징수유예(1호)를 함께 빼고 0 하한", () => {
    const base = {
      creditInput: { isFiledOnTime: true }, computedTax: 1_000_000_000, generationSkipSurcharge: 0,
      taxableEstateValue: 4_000_000_000, taxBase: 3_000_000_000, deathDate: "2026-06-01",
    };
    const r = calcInheritanceTaxCredits({ ...base, corporateExemptionAmount: 100_000_000, culturalHeritageDeferredTax: 200_000_000 });
    expect(r.filingCreditBase).toBe(700_000_000);
    expect(r.filingCredit).toBe(21_000_000);
    const r0 = calcInheritanceTaxCredits({ ...base, corporateExemptionAmount: 600_000_000, culturalHeritageDeferredTax: 600_000_000 });
    expect(r0.filingCreditBase).toBe(0);
    expect(r0.filingCredit).toBe(0);
  });
});

describe("구 상증법 §12 2호 시기 게이트 — 2022.12.31. 이전 상속개시 국가·시도지정문화재(천연기념물 포함)는 비과세", () => {
  const withHeritage = (deathDate: string, type: EstateItem["culturalHeritageType"]) =>
    calcInheritanceTax(input(deathDate, [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, type, [["c1", 1_000_000_000]]),
    ]));
  const landOnly = (deathDate: string) =>
    calcInheritanceTax(input(deathDate, [CHILD], [land("e1", 3_000_000_000, [["c1", 3_000_000_000]])]));

  it.each(["designated", "natural_monument"] as const)("2022-06-01 %s → 비과세 10억 · 징수유예 0 · 세액은 그 재산이 없는 경우와 같다", (type) => {
    const r = withHeritage("2022-06-01", type);
    const base = landOnly("2022-06-01");
    expect(r.exemptAmount).toBe(1_000_000_000);
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);
    expect(r.taxableEstateValue).toBe(base.taxableEstateValue);
    expect(r.finalTax).toBe(base.finalTax);
    expect(r.heirAllocationResult?.perHeir.c1.taxableValueShare).toBe(base.heirAllocationResult?.perHeir.c1.taxableValueShare);
  });

  it("2022-06-01 배우자 + 자녀(국가지정 10억은 자녀): 비과세로 과세가액 2,995,000,000 · 결정세액 144,045,000 (종전 징수유예 경로 269,660,000)", () => {
    const r = calcInheritanceTax(input("2022-06-01", [SPOUSE, CHILD], [
      land("e1", 3_000_000_000, [["s1", 1_500_000_000], ["c1", 1_500_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ]));
    expect(r.exemptAmount).toBe(1_000_000_000);
    expect(r.taxableEstateValue).toBe(2_995_000_000);
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);
    expect(r.finalTax).toBe(144_045_000);
    expect(r.exemptionDetail?.itemResults.some((x) => x.ruleId.startsWith("inh_legacy_cultural_designated:"))).toBe(true);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
  });

  it("2022-06-01 1호 문화유산자료 → 종전대로 §74 징수유예(비과세 아님)", () => {
    const r = withHeritage("2022-06-01", "heritage_data");
    expect(r.exemptAmount).toBe(0);
    expect(r.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
  });

  it("2023-01-01 상속개시 국가지정 → §74 징수유예(부칙 제6조 경과조치 밖)", () => {
    const r = withHeritage("2023-01-01", "designated");
    expect(r.exemptAmount).toBe(0);
    expect(r.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
  });

  it("별지 제9호서식 부표2: 2022 개시 국가지정 10억을 받은 자녀 비과세(기타) = 10억 · 배우자 0 — 2023 개시는 0", () => {
    const heirs = [SPOUSE, CHILD];
    const items = [
      land("e1", 3_000_000_000, [["s1", 1_500_000_000], ["c1", 1_500_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ];
    const sheet = (deathDate: string) => {
      const r = calcInheritanceTax(input(deathDate, heirs, items));
      const d = buildBuppyo2Data(r, heirs, items, [], [], deathDate);
      return (id: string) => d.find((x) => x.heirId === id)!.sectionTotal.nonTaxableOther;
    };
    const y2022 = sheet("2022-06-01");
    expect(y2022("c1")).toBe(1_000_000_000);
    expect(y2022("s1")).toBe(0);
    expect(sheet("2023-01-01")("c1")).toBe(0);
  });
});
