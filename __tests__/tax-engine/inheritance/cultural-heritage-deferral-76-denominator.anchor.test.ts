/**
 * 상증령 §76① 문화유산 등 징수유예액 — 분모 = 상속세 과세가액 상당액 · 세대생략 할증 중 문화유산 몫 포함 (RO2612 별건).
 *
 * 상증령 §76①(현행): 「법 제74조제1항에 따라 징수를 유예하는 상속세액은 상속세산출세액에 상속재산(법 제13조에 따라
 *   상속재산에 가산하는 증여재산을 포함한다) 중 법 제74조제1항 각 호의 어느 하나에 해당하는 재산이 차지하는 비율을 곱하여
 *   계산한 금액으로 한다.」
 * 국세청 서일46014-10683(2003.5.28.): 「…같은법시행령 제76조…의 규정을 적용할 때, 상속재산은 상속세 과세가액 상당액을
 *   말하는 것입니다.」
 * 국세청 서면인터넷방문상담4팀-1746(2004.10.28.) 회신: 「이 경우 상속재산은 상속세과세가액 상당액을 말하는 것입니다.
 *   문화재자료 등을 상속 또는 유증받은 자가 피상속인의 자녀를 제외한 직계비속인 경우 같은법 제27조의 규정에 의하여
 *   할증과세된 상속세액 중 문화재자료 등에 대하여 할증과세된 상속세액 상당액은 같은법 제74조 제1항의 규정에 의하여
 *   징수유예되는 상속세액에 포함되는 것입니다.」
 *
 * 할증 몫 = 그 상속인 §27 할증액 × 그 상속인이 받은 문화유산 가액 / 그 상속인 §27 분자(사용자 결정 A — 산식은 해석례에
 *   없어 설계 선택, 확인 필요). 상속인별 배부: 할증 몫은 그 세대생략 상속인에게 직접, 기본 몫만 종전 수령 비율.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const SPOUSE = { id: "s1", relation: "spouse", name: "배우자", birthDate: "1950-01-01", isHeir: true } as Heir;
const GRANDSON = {
  id: "g1", relation: "legatee", name: "손자", birthDate: "1995-01-01", isHeir: false, isGenerationSkipBeneficiary: true,
} as Heir;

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
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs, deathDate }, creditInput: { isFiledOnTime: true }, ...over,
  } as InheritanceTaxInput;
}
const f9 = (r: ReturnType<typeof calcInheritanceTax>, heirs: Heir[], d: string) =>
  buildFilingForm9Data(r, heirs, d).values ?? {};
const sumPerHeir = (r: ReturnType<typeof calcInheritanceTax>, f: (h: { finalTax: number; filingCredit: number }) => number) =>
  Object.values(r.heirAllocationResult?.perHeir ?? {}).reduce((s, h) => s + f(h), 0);
/** 카드 산식 자기일관 — 기본 몫 + Σ할증 몫 = 징수유예세액 */
const selfConsistent = (r: ReturnType<typeof calcInheritanceTax>) => {
  const d = r.culturalHeritageDeferralDetail!;
  const shares = (d.surchargeShares ?? []).reduce((s, x) => s + x.share, 0);
  return d.baseDeferredTax! + shares === r.culturalHeritageDeferredTax;
};

describe("§76① 분모 = 상속세 과세가액 (서일46014-10683·서면4팀-1746)", () => {
  it("S1-D0 자녀 단독, 토지 30억 + 국가지정 10억(2026-06-01): 징수유예 322,277,847 · 결정세액 1,258,543,335 · ㊶ 936,265,488", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ]));
    expect(r.culturalHeritageDeferredTax).toBe(322_277_847);
    expect(r.culturalHeritageDeferralDetail?.denominatorTaxableValue).toBe(3_995_000_000);
    expect(r.culturalHeritageDeferralDetail?.baseDeferredTax).toBe(322_277_847);
    expect(r.creditDetail.filingCreditBase).toBe(965_222_153);
    expect(r.creditDetail.filingCredit).toBe(28_956_665);
    expect(r.finalTax).toBe(1_258_543_335);
    const v = f9(r, [CHILD], "2026-06-01");
    expect(v["㉗"]).toBe(322_277_847);
    expect(v["㊲"]).toBe(936_265_488); // 결정세액 − ㉗
    expect(v["㊶"]).toBe(936_265_488);
    expect(r.culturalHeritageDeferralDetail?.notices ?? []).toHaveLength(0);
    expect(selfConsistent(r)).toBe(true);
  });

  it("S1-D10 채무 10억: 징수유예 279,799,666 · 결정세액 821,253,990 · ㊶ 541,454,324", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ], { debts: 1_000_000_000 }));
    expect(r.culturalHeritageDeferredTax).toBe(279_799_666);
    expect(r.finalTax).toBe(821_253_990);
    expect(f9(r, [CHILD], "2026-06-01")["㊶"]).toBe(541_454_324);
  });

  it("S2-2022 비과세 혼재(2022-06-01, 토지 35억 + 1호 5억 + 구 §12 2호 비과세 국가지정 5억): 분모 3,995,000,000 · 161,138,923", () => {
    const r = calcInheritanceTax(input("2022-06-01", [CHILD], [
      land("e1", 3_500_000_000, [["c1", 3_500_000_000]]),
      heritage("e2", 500_000_000, "heritage_data", [["c1", 500_000_000]]),
      heritage("e3", 500_000_000, "designated", [["c1", 500_000_000]]),
    ]));
    expect(r.culturalHeritageDeferralDetail?.denominatorTaxableValue).toBe(3_995_000_000);
    expect(r.culturalHeritageDeferralDetail?.qualifyingAssetValue).toBe(500_000_000); // 비과세 5억은 분자에서도 제외
    expect(r.culturalHeritageDeferredTax).toBe(161_138_923);
    expect(r.finalTax).toBe(1_253_709_168);
  });

  it("S-BIGHER 채무 60억(토지 30억 + 국가지정 50억): 비율 상한 1.0 → 산출세액 전액 438,000,000 + 확인 필요 고지", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 5_000_000_000, "designated", [["c1", 5_000_000_000]]),
    ], { debts: 6_000_000_000 }));
    expect(r.culturalHeritageDeferralDetail?.denominatorTaxableValue).toBe(1_995_000_000);
    expect(r.computedTax).toBe(438_000_000);
    expect(r.culturalHeritageDeferredTax).toBe(438_000_000);
    const notices = r.culturalHeritageDeferralDetail?.notices ?? [];
    expect(notices.some((n) => n.includes("관련 채무를 빼는지") && n.includes("확인 필요"))).toBe(true);
  });

  it("짝 — 전부 문화유산·채무 0(2024-06-10 국가지정 30억): 장례비 500만원 때문에 분모 2,995,000,000 < 분자여도 뺄 채무가 없어 고지 없음", () => {
    const r = calcInheritanceTax(input("2024-06-10", [CHILD], [
      heritage("e1", 3_000_000_000, "designated", [["c1", 3_000_000_000]]),
    ]));
    expect(r.culturalHeritageDeferralDetail?.denominatorTaxableValue).toBe(2_995_000_000);
    expect(r.computedTax).toBe(838_000_000);
    expect(r.culturalHeritageDeferredTax).toBe(838_000_000); // 순액·총액 어느 쪽이든 비율 1.0
    expect(r.culturalHeritageDeferralDetail?.notices ?? []).toHaveLength(0);
  });

  it("§15 추정상속재산 4.8억(예금 인출 6억 − 기준금액 1.2억)은 분모에 들어간다: 분모 4,475,000,000 · 341,340,782", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ], { presumedItems: [{ id: "p1", category: "deposit", amountWithin1Y: 600_000_000, amountWithin2Y: 0, verifiedUseAmount: 0 }] }));
    expect(r.culturalHeritageDeferralDetail?.denominatorTaxableValue).toBe(4_475_000_000);
    expect(r.computedTax).toBe(1_527_500_000);
    expect(r.culturalHeritageDeferredTax).toBe(341_340_782);
    expect(r.finalTax).toBe(1_491_915_223);
  });
});

describe("세대생략 할증 중 문화유산 몫 (서면4팀-1746 둘째 문장)", () => {
  it("S3-GS 자녀 토지 30억 + 성년 손자 국가지정 10억: 할증 몫 96,683,354 → 징수유예 418,961,201 · 결정세액 1,355,226,689 · 손자 ⑭ 0", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, GRANDSON], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ]));
    expect(r.generationSkipSurcharge).toBe(96_683_354);
    const d = r.culturalHeritageDeferralDetail!;
    expect(d.baseDeferredTax).toBe(322_277_847);
    expect(d.surchargeShares).toEqual([
      expect.objectContaining({ heirId: "g1", culturalValue: 1_000_000_000, numerator: 1_000_000_000, surcharge: 96_683_354, share: 96_683_354 }),
    ]);
    expect(r.culturalHeritageDeferredTax).toBe(418_961_201);
    expect(r.creditDetail.filingCreditBase).toBe(965_222_153);
    expect(r.finalTax).toBe(1_355_226_689);
    expect(f9(r, [CHILD, GRANDSON], "2026-06-01")["㊶"]).toBe(936_265_488);
    const g = r.heirAllocationResult!.perHeir.g1;
    expect(g.culturalDeferralShare).toBe(418_961_201);
    expect(g.filingCredit).toBe(0);
    expect(selfConsistent(r)).toBe(true);
  });

  it("S3d 문화유산 10억을 자녀·손자 5억씩: 할증 몫 48,341,677은 손자에게 직접 — 자녀 161,138,923 · 손자 209,480,601", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, GRANDSON], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 500_000_000], ["g1", 500_000_000]]),
    ]));
    expect(r.generationSkipSurcharge).toBe(48_341_677);
    expect(r.culturalHeritageDeferredTax).toBe(370_619_524);
    const ph = r.heirAllocationResult!.perHeir;
    expect(ph.c1.culturalDeferralShare).toBe(161_138_923);
    expect(ph.g1.culturalDeferralShare).toBe(209_480_601);
    expect(sumPerHeir(r, (h) => h.filingCredit)).toBe(28_956_665);
    expect(r.creditDetail.filingCredit).toBe(28_956_665);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
    expect(r.finalTax).toBe(1_306_885_012);
    expect(selfConsistent(r)).toBe(true);
  });

  it("S3b 손자 토지 10억 + 문화유산 10억(§27 분자 20억): 할증 193,366,708 중 문화유산 몫 96,683,354 · 결정세액 1,449,009,543", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, GRANDSON], [
      land("e1", 2_000_000_000, [["c1", 2_000_000_000]]),
      land("e3", 1_000_000_000, [["g1", 1_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ]));
    expect(r.generationSkipSurcharge).toBe(193_366_708);
    expect(r.culturalHeritageDeferralDetail?.surchargeShares?.[0].share).toBe(96_683_354);
    expect(r.culturalHeritageDeferredTax).toBe(418_961_201);
    expect(r.finalTax).toBe(1_449_009_543);
    expect(f9(r, [CHILD, GRANDSON], "2026-06-01")["㊶"]).toBe(1_030_048_342);
    expect(r.heirAllocationResult!.perHeir.g1.filingCredit).toBe(12_568_836);
  });

  it("S3c 미성년 손자 25억(40%): 할증 322,277,847 중 문화유산 몫 128,911,138 · 징수유예 451,188,985 · 결정세액 1,575,020,181", () => {
    const minor = { ...GRANDSON, birthDate: "2015-01-01" } as Heir;
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, minor], [
      land("e1", 1_500_000_000, [["c1", 1_500_000_000]]),
      land("e3", 1_500_000_000, [["g1", 1_500_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ]));
    expect(r.generationSkipDetail?.rows[0].rate).toBe(0.4);
    expect(r.generationSkipSurcharge).toBe(322_277_847);
    expect(r.culturalHeritageDeferralDetail?.surchargeShares?.[0].share).toBe(128_911_138);
    expect(r.culturalHeritageDeferredTax).toBe(451_188_985);
    // §69 총액 원 미만 반올림(RO2612 별건 1)으로 종전 상속인별 반올림 합보다 1원 더 공제 — 결정세액·㊶ −1
    expect(r.finalTax).toBe(1_575_020_181);
    expect(f9(r, [CHILD, minor], "2026-06-01")["㊶"]).toBe(1_123_831_196);
  });

  it("넘침 — 손자 ⑬이 0(특례 증여세액 공제)이면 할증 몫을 포함한 징수유예 전액이 배우자에게 다시 배부된다(종전 2단계 규칙 그대로 — 확인 필요)", () => {
    // 특례 증여세액(조특법 §30의5⑩)을 크게 넣어 손자 ⑬을 0으로 만든 구조 검증용 입력
    const gift = { id: "g2", giftDate: "2020-01-01", giftAmount: 600_000_000, giftTaxPaid: 350_000_000, doneeId: "g1", isHeir: false, specialTreatmentType: "startup" } as never;
    const r = calcInheritanceTax(input("2026-06-01", [SPOUSE, GRANDSON], [
      land("e1", 4_000_000_000, [["s1", 4_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ], { preGiftsWithin10Years: [gift], creditInput: { isFiledOnTime: true, priorGifts: [gift] } }));
    const d = r.culturalHeritageDeferralDetail!;
    expect(d.baseDeferredTax).toBe(142_627_345);
    expect(d.surchargeShares?.[0].share).toBe(42_788_203);
    expect(r.culturalHeritageDeferredTax).toBe(185_415_548);
    const a = r.heirAllocationResult!;
    expect(a.perHeir.g1.preFilingCreditTax).toBe(0);
    expect(a.perHeir.g1.culturalDeferralShare ?? 0).toBe(0);
    expect(a.perHeir.s1.culturalDeferralShare).toBe(185_415_548); // 할증 몫 42,788,203 포함 — 할증을 부담하지 않는 배우자에게 넘어감
    expect(a.culturalDeferralRedistributed).toBe(185_415_548);
    expect(r.creditDetail.filingCredit).toBe(9_931_367);
    expect(sumPerHeir(r, (h) => h.filingCredit)).toBe(r.creditDetail.filingCredit);
    expect(sumPerHeir(r, (h) => h.finalTax)).toBe(r.finalTax);
    expect(r.finalTax).toBe(506_529_759);
  });

  it("대습상속 손자(§27 단서, 할증 0)는 할증 몫 0 — 징수유예 = 기본 몫", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, { ...GRANDSON, isSubstituteInheritance: true } as Heir], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ]));
    expect(r.generationSkipSurcharge).toBe(0);
    expect(r.culturalHeritageDeferralDetail?.surchargeShares ?? []).toHaveLength(0);
    expect(r.culturalHeritageDeferredTax).toBe(r.culturalHeritageDeferralDetail?.baseDeferredTax);
  });

  it("옛 전역 세대생략 입력(상속인별 표시 없음)과 문화유산이 같이 있으면 할증 몫 0 + 확인 필요 경고", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["c1", 1_000_000_000]]),
    ], { isGenerationSkip: true, generationSkipAssetAmount: 1_000_000_000 }));
    expect(r.generationSkipSurcharge).toBeGreaterThan(0);
    expect(r.generationSkipDetail?.prorationActive).toBe(false);
    expect(r.culturalHeritageDeferredTax).toBe(322_277_847);
    const notices = r.culturalHeritageDeferralDetail?.notices ?? [];
    expect(notices.some((n) => n.includes("할증 몫은 반영하지 못했습니다") && n.includes("확인 필요"))).toBe(true);
  });

  it("짝 — 상속인별 경로(손자 표시)에는 옛 전역 경고가 나오지 않는다", () => {
    const r = calcInheritanceTax(input("2026-06-01", [CHILD, GRANDSON], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 1_000_000_000, "designated", [["g1", 1_000_000_000]]),
    ]));
    const notices = r.culturalHeritageDeferralDetail?.notices ?? [];
    expect(notices.some((n) => n.includes("할증 몫은 반영하지 못했습니다"))).toBe(false);
  });

  it("S3-2022 손자가 1호 5억 + 구 §12 2호 비과세 국가지정 5억(2022-06-01): 할증 몫의 문화유산 수령액은 1호 5억만 — 44,549,356", () => {
    // 손자 §27 분자는 비과세 국가지정 5억을 뺀 5억(별지9호 리뷰 N-31, 2026-12-25) — 할증 전액이 1호 문화유산 몫이다. 종전 분자 10억·할증 89,098,712.
    const r = calcInheritanceTax(input("2022-06-01", [CHILD, GRANDSON], [
      land("e1", 3_000_000_000, [["c1", 3_000_000_000]]),
      heritage("e2", 500_000_000, "heritage_data", [["g1", 500_000_000]]),
      heritage("e3", 500_000_000, "designated", [["g1", 500_000_000]]),
    ]));
    const d = r.culturalHeritageDeferralDetail!;
    expect(d.qualifyingAssetValue).toBe(500_000_000);
    expect(d.denominatorTaxableValue).toBe(3_495_000_000);
    expect(d.baseDeferredTax).toBe(148_497_854);
    expect(d.surchargeShares).toEqual([
      expect.objectContaining({ heirId: "g1", culturalValue: 500_000_000, numerator: 500_000_000, surcharge: 44_549_356, share: 44_549_356 }),
    ]);
    expect(r.culturalHeritageDeferredTax).toBe(193_047_210);
    expect(r.finalTax).toBe(1_055_864_292); // 종전 1,099,077,167 − 할증 차이 44,549,356 × 97%
    expect(r.heirAllocationResult!.perHeir.g1.culturalDeferralShare).toBe(193_047_210);
    expect(selfConsistent(r)).toBe(true);
  });
});
