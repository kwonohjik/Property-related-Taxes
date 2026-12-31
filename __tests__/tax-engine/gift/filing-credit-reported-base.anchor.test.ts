/**
 * 상증법 §69② 신고세액공제 — 과소신고면 신고한 과세표준에 대한 산출세액에만 준다 (상증령 §65의2)
 *
 * 비율 산식: 국세청 국세상담센터 증여세 Q&A · 기획재정부 재산세제과-118(2014.2.12.) · 사용자 결정 2026-12-25.
 * 기대값은 docs/00-pm/gift-filing-credit-reported-base.plan.md §7 손계산이다.
 *
 * 수정 전: 과소신고를 켜도 결정 전체 산출세액 × 3%(시료 A 6,750,000) — 정확히 신고했을 때와 같았다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import type { EstateItem, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const cash = (v: number, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "g", category: "cash", name: "현금", marketValue: v, ...over }) as EstateItem;

interface Case {
  value?: number;
  items?: EstateItem[];
  donor?: GiftTaxInput["donor"];
  date?: string;
  priors?: Partial<PriorGift>[];
  /** undefined = 과소신고 아님 */
  reported?: number;
  priorCredit?: number;
  filedTax?: number;
  status?: "on_time" | "late" | "none";
  credit?: Partial<GiftTaxInput["creditInput"]>;
  over?: Partial<GiftTaxInput>;
}
function input(c: Case): GiftTaxInput {
  const status = c.status ?? "on_time";
  const under = c.reported !== undefined;
  const donor = c.donor ?? "father";
  return {
    giftDate: c.date ?? "2024-03-15", donor, donorRelation: "lineal_ascendant_adult",
    giftItems: c.items ?? [cash(c.value ?? 10 * EOK)],
    priorGiftsWithin10Years: (c.priors ?? []).map((p) => ({ isHeir: true, giftTaxPaid: 0, donor, ...p })) as PriorGift[],
    isGenerationSkip: donor === "grandparent", isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: status === "on_time", ...(under ? { reportedTaxBase: c.reported, reportedPriorTaxCredit: c.priorCredit } : {}), ...c.credit },
    ...(under || c.status ? { filingPenalty: { filingStatus: status, isUnderReported: under, originalFiledTax: c.filedTax ?? 0 } } : {}),
    ...c.over,
  } as GiftTaxInput;
}
const run = (c: Case) => calcGiftTax(input(c));
const has = (r: { warnings: string[] }, t: string) => r.warnings.some((w) => w.includes(t));

/** 앞 증여 4억(부, 2020-05-01) — 과세표준 3.5억 · 산출 60,000,000 */
const PRIOR_4: Partial<PriorGift> = { giftDate: "2020-05-01", giftAmount: 4 * EOK, giftTaxBase: 3.5 * EOK, computedTax: 60_000_000 };

describe("재산만 빠뜨린 과소신고 — 결정 10억 · 신고 6억 (부모→성년 자녀, 2024-03-15)", () => {
  it("GB-1 신고분 산출 130,263,157 · 공제 3,907,894 · 결정세액 221,092,106 · 가산세 11,924,210", () => {
    const r = run({ reported: 550_000_000, filedTax: 101_850_000 });
    expect(r.taxBase).toBe(950_000_000);
    expect(r.computedTax).toBe(225_000_000);
    expect(r.creditDetail.filingCreditReported).toEqual({
      reportedTaxBase: 550_000_000, taxBase: 950_000_000, reportedComputedTax: 130_263_157,
      giftTaxCredit: 0, specialTreatmentCredit: 0, corporateExemption: 0, base: 130_263_157,
    });
    expect(r.creditDetail.filingCredit).toBe(3_907_894);
    expect(r.finalTax).toBe(221_092_106);
    expect(r.underreportPenalty).toBe(11_924_210);
    expect(r.breakdown.find((s) => s.label === "신고한 과세표준에 대한 산출세액")).toMatchObject({
      amount: 130_263_157, note: "225,000,000 × 550,000,000 / 950,000,000", lawRef: "상증령 §65의2",
    });
    expect(r.warnings.filter((w) => w.includes("조심 2025서3928") && w.includes("재삼46014-2269"))).toHaveLength(1);
    // 별지 ㊹와 ⑪ 행도 같은 금액, ⑪ 산식 문구는 신고분
    expect(r.besshi10Rows!.find((x) => x.number === "㊹")!.amount).toBe(3_907_894);
    expect(r.filingFormRows.find((x) => x.number === "⑪")).toMatchObject({ amount: 3_907_894, formula: "신고한 과세표준에 대한 세액 × 3%" });
  });

  it("GB-2 대조군 — 정확히 신고 6,750,000 · 6억만 증여하면 당초 신고세액 101,850,000", () => {
    const exact = run({});
    expect(exact.creditDetail.filingCredit).toBe(6_750_000);
    expect(exact.creditDetail.filingCreditReported).toBeUndefined();
    expect(exact.filingFormRows.find((x) => x.number === "⑪")!.formula).toBe("(⑦ − ⑩) × 3%");
    expect(run({ value: 6 * EOK }).finalTax).toBe(101_850_000);
  });

  it("GB-3 신고한 과세표준 0원 → 공제 0 · 결정과 같음(세액만 적게 신고) → 전액 공제, 비율 안내 없음", () => {
    expect(run({ reported: 0 }).creditDetail.filingCredit).toBe(0);
    const same = run({ reported: 950_000_000 });
    expect(same.creditDetail.filingCredit).toBe(6_750_000);
    expect(has(same, "조심 2025서3928")).toBe(false);
  });

  it("GB-4 기한후신고·무신고는 종전대로 공제 0 — 신고분을 계산하지 않는다", () => {
    for (const status of ["late", "none"] as const) {
      const r = run({ status, reported: 550_000_000 });
      expect(r.creditDetail.filingCredit).toBe(0);
      expect(r.creditDetail.filingCreditReported).toBeUndefined();
    }
  });

  it("GB-5 신고한 과세표준 > 결정 과세표준이면 계산하지 않는다 · 결정 과세표준 0원이면 막지 않는다", () => {
    expect(() => calcGiftTaxWithDonorPaidTax(input({ reported: 950_000_001 }))).toThrow(TaxCalculationError);
    expect(() => calcGiftTaxWithDonorPaidTax(input({ reported: 950_000_001 }))).toThrow(/950,000,001원이 계산된 증여세 과세표준 950,000,000원보다 큽니다/);
    const zero = calcGiftTaxWithDonorPaidTax(input({ value: 50_100_000, reported: 200_000 }));
    expect([zero.taxBase, zero.finalTax]).toEqual([0, 0]);
  });
});

describe("앞 증여 — 신고서에 합산하지 않은 것의 기납부세액공제는 빼지 않는다", () => {
  it("GB-6 앞 증여 4억을 합산하지 않음 + 이번 6억 → 4,263,157 (빼면 2,463,157)", () => {
    const r = run({ value: 6 * EOK, priors: [{ ...PRIOR_4, filedGiftTaxBase: 0 }], reported: 600_000_000 });
    expect(r.creditDetail.giftTaxCredit).toBe(60_000_000); // §58 공제 자체는 그대로
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 142_105_263, giftTaxCredit: 0, base: 142_105_263 });
    expect(r.creditDetail.filingCredit).toBe(4_263_157);
    expect(has(r, "신고서에 합산하지 않은 앞 증여의 기납부세액공제")).toBe(true);
  });

  it("GB-7 앞 증여는 합산하고 이번 10억 중 6억만 신고 → 기납부세액 60,000,000을 빼고 6,222,222", () => {
    const r = run({ priors: [PRIOR_4], reported: 950_000_000 });
    expect(r.taxBase).toBe(1_350_000_000);
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 267_407_407, giftTaxCredit: 60_000_000, base: 207_407_407 });
    expect(r.creditDetail.filingCredit).toBe(6_222_222);
    expect(has(r, "신고서에 합산하지 않은 앞 증여")).toBe(false);
  });

  it("GB-8 일부만 합산 — 신고서에서 뺀 기납부세액을 그대로 쓴다", () => {
    const priors = [
      { giftDate: "2018-05-01", giftAmount: 2 * EOK, giftTaxBase: 1.5 * EOK, computedTax: 20_000_000, filedGiftTaxBase: 0 },
      { ...PRIOR_4, giftTaxBase: 5.5 * EOK, computedTax: 105_000_000 },
    ];
    const r = run({ value: 6 * EOK, priors, reported: 900_000_000, priorCredit: 85_000_000 });
    expect(r.taxBase).toBe(1_150_000_000);
    // 300,000,000 × 900,000,000 ÷ 1,150,000,000 = 234,782,608
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 234_782_608, giftTaxCredit: 85_000_000, base: 149_782_608 });
    expect(r.creditDetail.filingCredit).toBe(4_493_478);
    // 합산한 몫은 결정 기납부세액공제 105,000,000을 넘을 수 없다
    const over = (priorCredit: number) => () => calcGiftTaxWithDonorPaidTax(input({ value: 6 * EOK, priors, reported: 900_000_000, priorCredit }));
    expect(over(105_000_000)).not.toThrow();
    expect(over(105_000_001)).toThrow(/신고서에서 뺀 기납부세액 105,000,001원이 계산된 기납부세액공제 105,000,000원보다 큽니다/);
  });

  it("GB-9 합산하지 않았다면서 신고한 과세표준을 결정과 같게 넣으면 결정 전체 기준까지만 — 확인 안내", () => {
    const r = run({ value: 6 * EOK, priors: [{ ...PRIOR_4, filedGiftTaxBase: 0 }], reported: 950_000_000 });
    expect(r.creditDetail.filingCreditReported).toMatchObject({ base: 165_000_000, uncappedBase: 225_000_000 });
    expect(r.creditDetail.filingCredit).toBe(4_950_000);
    expect(has(r, "작은 금액으로 공제를 계산했습니다")).toBe(true);
  });
});

describe("세대생략 할증 (조부→성년 손자)", () => {
  it("GB-10 재산만 빠뜨림 → (225,000,000 + 67,500,000) × 55/95 = 169,342,105 · 공제 5,080,263", () => {
    const r = run({ donor: "grandparent", reported: 550_000_000 });
    expect(r.generationSkipSurcharge).toBe(67_500_000);
    expect(r.creditDetail.filingCreditReported).toMatchObject({ reportedComputedTax: 169_342_105, wholeComputedTax: 292_500_000, priorSurchargeCredit: 0 });
    expect(r.creditDetail.filingCredit).toBe(5_080_263);
    expect(has(r, "세대생략 할증(상증법 §57)도 산출세액과 같은 비율")).toBe(true);
  });

  const PRIOR_1 = { giftDate: "2020-05-01", giftAmount: EOK, giftTaxBase: 0.5 * EOK, computedTax: 5_000_000, additionalGenerationSkipSurcharge: 1_500_000 };
  it("GB-11 조부 1억을 합산하지 않고 이번 4천만원만 신고 → 당초 신고와 같은 5,200,000 · 공제 156,000", () => {
    const r = run({ donor: "grandparent", value: 40_000_000, priors: [{ ...PRIOR_1, filedGiftTaxBase: 0 }], reported: 40_000_000 });
    expect([r.taxBase, r.computedTax, r.generationSkipSurcharge]).toEqual([90_000_000, 9_000_000, 1_200_000]);
    expect(r.creditDetail.filingCreditReported).toMatchObject({ wholeComputedTax: 11_700_000, reportedComputedTax: 5_200_000, priorSurchargeCredit: 0, giftTaxCredit: 0, base: 5_200_000 });
    expect(r.creditDetail.filingCredit).toBe(156_000);
  });

  it("GB-12 합산해 신고하고 과세표준이 결정과 같으면 정확히 신고한 공제와 같다 — 할증 ⑪을 뺀다", () => {
    const exact = run({ donor: "grandparent", value: 40_000_000, priors: [PRIOR_1] });
    const same = run({ donor: "grandparent", value: 40_000_000, priors: [PRIOR_1], reported: 90_000_000 });
    expect(same.creditDetail.filingCreditReported).toMatchObject({ priorSurchargeCredit: 1_500_000, giftTaxCredit: 5_000_000, base: 5_200_000 });
    expect(same.creditDetail.filingCredit).toBe(exact.creditDetail.filingCredit);
    expect(has(same, "세대생략 할증(상증법 §57)도")).toBe(false); // 비율 1 — 나눈 것이 없다
  });
});

describe("다른 공제·한도", () => {
  it("GB-13 외국납부세액공제는 전부 빼고 알린다", () => {
    const r = run({ reported: 550_000_000, credit: { foreignTaxPaid: 50_000_000, foreignGiftTaxBase: 4 * EOK } });
    expect(r.creditDetail.foreignTaxCredit).toBe(50_000_000);
    expect(r.creditDetail.filingCredit).toBe(2_407_894); // (130,263,157 − 50,000,000) × 3%
    expect(has(r, "외국납부세액공제(상증법 §59)을(를) 신고한 재산의 것으로 보고 전부 뺐습니다")).toBe(true);
  });

  it("GB-14 농지 감면도 전부 뺀다", () => {
    const farm = cash(10 * EOK, { category: "real_estate_land", isFarmlandGiftReduction: true });
    const exact = run({ items: [farm] });
    const reduction = exact.farmlandReductionDetail!.reductionAmount;
    expect(reduction).toBe(100_000_000);
    const r = run({ items: [farm], reported: 550_000_000 });
    expect(r.creditDetail.filingCredit).toBe(907_894); // (130,263,157 − 100,000,000) × 3%
    expect(has(r, "농지 감면세액(")).toBe(true);
  });

  it("GB-15 특정법인 한도(§45의5②)가 걸리면 자른 세액에 비율을 곱한다", () => {
    const item = { ...cash(10 * EOK), deemedGiftTaxCap: { limitAmount: 150_000_000, basis: { deemedGiftValue: 10 * EOK, giftDeduction: 50_000_000 } } } as EstateItem;
    const exact = run({ items: [item] });
    expect(exact.computedTax).toBe(150_000_000);
    expect(exact.creditDetail.filingCredit).toBe(4_500_000);
    const r = run({ items: [item], reported: 550_000_000 });
    expect(r.creditDetail.filingCreditReported!.reportedComputedTax).toBe(86_842_105); // 150,000,000 × 55/95
    expect(r.creditDetail.filingCredit).toBe(2_605_263);
    // 조부모 — 한도 후 산출세액 150,000,000(= 225,000,000 − 75,000,000) + 할증 30% 45,000,000
    const direct = { ...item, deemedGiftTaxCap: { ...item.deemedGiftTaxCap!, directGift: { value: 10 * EOK, corpTaxShare: 75_000_000 } } } as EstateItem;
    const same = run({ items: [direct], donor: "grandparent", reported: 950_000_000 });
    expect(same.creditDetail.filingCredit).toBe(5_850_000);
  });
});

describe("마지막 과세표준으로만 비교한다 — 대납 반복·동시증여", () => {
  it("GB-16 대납: 첫 회 과세표준(9.5억)보다 크고 최종보다 작은 신고 과세표준은 계산된다", () => {
    const over = { donorPaysGiftTax: true };
    const exact = calcGiftTaxWithDonorPaidTax(input({ over }));
    expect(exact.taxBase).toBe(1_298_692_811);
    const r = calcGiftTaxWithDonorPaidTax(input({ over, reported: 1_200_000_000 }));
    const d = r.creditDetail.filingCreditReported!;
    expect(r.taxBase).toBeGreaterThan(1_298_692_811); // 공제가 줄어 대납액이 늘어난다
    // 고정점: 결정세액 = 대납액, 공제 = 산출세액 × 신고 ÷ 최종 과세표준 × 3%
    expect(r.donorPaidTaxGrossUp!.donorPaidTax).toBe(r.finalTax);
    expect(d.reportedComputedTax).toBe(Number((BigInt(r.computedTax) * 1_200_000_000n) / BigInt(r.taxBase)));
    expect(r.creditDetail.filingCredit).toBe(Math.floor((d.reportedComputedTax * 3) / 100));
    expect(() => calcGiftTaxWithDonorPaidTax(input({ over, reported: 1_400_000_000 }))).toThrow(/보다 큽니다/);
  });

  it("GB-17 동시증여: 공제를 나눈 뒤의 과세표준과 비교하고, 과소신고한 건만 줄인다", () => {
    const father = (reported?: number) => input({ reported });
    const grand = input({ donor: "grandparent", value: 5 * EOK });
    const [exact, g0] = calcSimultaneousGifts([father(), grand]);
    expect(exact.taxBase).toBe(966_666_667);
    const [r, g1] = calcSimultaneousGifts([father(966_666_667), grand]); // 1차 과세표준 950,000,000보다 크다
    expect(r.creditDetail.filingCredit).toBe(exact.creditDetail.filingCredit);
    const [half] = calcSimultaneousGifts([father(550_000_000), grand]);
    expect(half.creditDetail.filingCredit).toBeLessThan(exact.creditDetail.filingCredit);
    expect(g1.creditDetail.filingCredit).toBe(g0.creditDetail.filingCredit);
    expect(() => calcSimultaneousGifts([father(966_666_668), grand])).toThrow(/보다 큽니다/);
  });

  it("GB-17b 같은 증여자(부·모)로 나뉜 건은 과소신고면 합치지 않고 거부한다 — 둘째 건의 신고한 과세표준이 조용히 빠졌다", () => {
    const mother = input({ donor: "mother", reported: 550_000_000 });
    expect(() => calcSimultaneousGifts([input({}), mother])).toThrow(/한 건으로 합쳐 입력하세요/);
    expect(() => calcSimultaneousGifts([input({}), input({ donor: "mother" })])).not.toThrow();
  });
});

describe("다른 스트림", () => {
  const STARTUP = { specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 } as const;
  it("GB-18 창업자금 특례가 요건 미충족(투자 미완료)이면 일반분 — 전부 특례로 신청했으면 0원 신고, 공제 0", () => {
    const c = { ...STARTUP, startupInvestmentCompleted: false };
    expect(run({ credit: c }).creditDetail.filingCredit).toBe(6_750_000);
    expect(run({ credit: c, reported: 0 }).creditDetail.filingCredit).toBe(0);
    const partly = run({ credit: c, reported: 550_000_000 });
    expect(partly.creditDetail.filingCredit).toBe(3_907_894);
    expect(has(partly, "조심 2025서3928")).toBe(true);
  });

  it("GB-19 특례분만 있는 신고는 신고세액공제가 없어 신고분도 없다", () => {
    const r = run({ credit: { ...STARTUP, startupInvestmentCompleted: true }, reported: 0 });
    expect(r.specialStreamTax).toBeGreaterThan(0);
    expect(r.creditDetail.filingCredit).toBe(0);
    expect(r.creditDetail.filingCreditReported).toBeUndefined();
  });

  const EXCL = { isAggregationExcludedGift: true } as const;
  it("GB-20 합산배제분(§55①3호)만 — 결정 9.7억 · 신고 4.7억 → 111,927,835 · 공제 3,357,835 · 가산세 14,616,216", () => {
    const items = [cash(10 * EOK, EXCL)];
    expect(run({ items }).aggregationExcludedDetail!.totalCredit).toBe(6_930_000); // 정확히 신고
    // 당초 신고세액: 과세표준 4.7억 → 84,000,000 − 2,520,000
    const r = run({ items, reported: 470_000_000, filedTax: 81_480_000 });
    const d = r.aggregationExcludedDetail!;
    expect([d.taxBase, d.computedTax]).toEqual([970_000_000, 231_000_000]);
    expect(d.filingCreditReported).toMatchObject({ reportedTaxBase: 470_000_000, taxBase: 970_000_000, reportedComputedTax: 111_927_835, base: 111_927_835 });
    expect([d.totalCredit, d.finalTax, r.finalTax, r.underreportPenalty]).toEqual([3_357_835, 227_642_165, 227_642_165, 14_616_216]);
    expect(has(r, "조심 2025서3928")).toBe(true);
    expect(d.breakdown.find((s) => s.label === "신고한 과세표준에 대한 산출세액")?.note).toBe("231,000,000 × 470,000,000 / 970,000,000");
    expect(r.creditDetail.filingCredit).toBe(0);
  });

  it("GB-20b 2019년 이후 명의신탁(1호)·증여의제이익(2호 + 할증)도 같다", () => {
    const nominee = run({ items: [cash(10 * EOK, { ...EXCL, aggregationExcludedClass: "nominee_trust" })], reported: 4 * EOK });
    expect(nominee.aggregationExcludedDetail!.totalCredit).toBe(2_880_000); // 240,000,000 × 4/10 × 3%
    const deemed = run({ donor: "grandparent", items: [cash(10 * EOK, { ...EXCL, aggregationExcludedClass: "deemed_profit" })], reported: 4 * EOK });
    expect(deemed.aggregationExcludedDetail!.totalCredit).toBe(3_744_000); // (240,000,000 + 72,000,000) × 4/10 × 3%
    expect(has(deemed, "세대생략 할증(상증법 §57)도")).toBe(true);
  });

  it("GB-20c 앞 증여는 합산하지 않으므로 그 기납부세액을 빼지 않고, 신고 > 결정이면 막는다", () => {
    const c = { items: [cash(10 * EOK, EXCL)], priors: [PRIOR_4] };
    expect(run({ ...c, reported: 470_000_000 }).aggregationExcludedDetail!.totalCredit).toBe(3_357_835);
    expect(() => calcGiftTaxWithDonorPaidTax(input({ ...c, reported: 970_000_000 }))).not.toThrow();
    expect(() => calcGiftTaxWithDonorPaidTax(input({ ...c, reported: 970_000_001 }))).toThrow(/970,000,001원이 계산된 증여세 과세표준 970,000,000원보다 큽니다/);
  });

  it("GB-20d §55① 호가 둘 이상이면 과세표준이 따로라 과소신고만 막는다", () => {
    const items = [cash(5 * EOK, EXCL), cash(5 * EOK, { ...EXCL, id: "p", aggregationExcludedClass: "deemed_profit" })];
    expect(() => run({ items, reported: 4 * EOK })).toThrow(/합산배제\(§55①3호\)·증여의제이익\(§55①2호\)은 과세표준이 따로라 .*서식\(신고\)별로 나눠/);
    expect(() => run({ items })).not.toThrow();
  });

  it("GB-20e 대납한 세액은 일반분으로 따로 과세된다 — 그 몫의 공제는 전부 신고한 것으로 주고 알린다", () => {
    const c = { items: [cash(10 * EOK, EXCL)], over: { donorPaysGiftTax: true } };
    const r = calcGiftTaxWithDonorPaidTax(input({ ...c, reported: 470_000_000 }));
    expect(r.aggregationExcludedDetail!.totalCredit).toBe(3_357_835);
    expect(r.creditDetail.filingCredit).toBeGreaterThan(0);
    expect(r.creditDetail.filingCreditReported).toBeUndefined();
    expect(has(r, "합산배제증여재산과 따로 과세한 금액")).toBe(true);
    expect(has(calcGiftTaxWithDonorPaidTax(input(c)), "합산배제증여재산과 따로 과세한 금액")).toBe(false);
  });
});

describe("불변식 (격자)", () => {
  it("GB-21 0 ≤ 신고분 공제 ≤ 정확히 신고한 공제 · 신고한 과세표준이 늘면 줄지 않는다", () => {
    for (const donor of ["father", "grandparent"] as const)
      for (const value of [3 * EOK, 12 * EOK, 35 * EOK])
        for (const priors of [[], [{ ...PRIOR_4, additionalGenerationSkipSurcharge: donor === "grandparent" ? 18_000_000 : undefined }]]) {
          const full = run({ donor, value, priors });
          let prev = 0;
          for (let k = 0; k <= 10; k++) {
            const c = run({ donor, value, priors, reported: Math.floor((full.taxBase * k) / 10) }).creditDetail.filingCredit;
            expect(c).toBeGreaterThanOrEqual(prev);
            expect(c).toBeLessThanOrEqual(full.creditDetail.filingCredit);
            prev = c;
          }
          expect(prev).toBe(full.creditDetail.filingCredit);
        }
  });
});
