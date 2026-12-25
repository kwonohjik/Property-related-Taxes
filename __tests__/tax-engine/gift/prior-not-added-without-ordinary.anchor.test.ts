/**
 * 이번 증여가 합산배제증여재산·조특법 특례 재산뿐이면 앞의 일반 증여를 가산하지 않는다.
 *   상증법 §47② 단서 「합산배제증여재산의 경우에는 그러하지 아니하다」 · 조특법 §30의5⑪(2022.12.31.까지 ⑩) — KoreanLaw 원문 2026-12-25.
 *
 * 수정 전: 일반 스트림이 앞 증여만으로 과세표준 3.5억을 만들고 앞 산출세액을 공제했다. 공제가 모자라면 차액이 결정세액에 남았다
 *   — 부과제척기간 만료 60,000,000 × 97% = 58,200,000, 회차 산출세액 5천만원이면 10,000,000 × 97% = 9,700,000.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import type { EstateItem, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const cash = (v: number, over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: `g${v}${over.isAggregationExcludedGift ? "x" : ""}`, category: "cash", name: "현금", marketValue: v, ...over }) as EstateItem;
const EXCLUDED = cash(10 * EOK, { isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" });
const FUND = cash(10 * EOK, { isSpecialTreatmentAsset: true });

const input = (items: EstateItem[], priors: PriorGift[], over: Partial<GiftTaxInput> = {}): GiftTaxInput =>
  ({
    giftDate: "2024-03-15", donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items,
    priorGiftsWithin10Years: priors, isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true }, ...over,
  }) as GiftTaxInput;
/** 부 2020-05-01 4억 — 과세표준 3.5억 · 산출 60,000,000 */
const prior = (over: Partial<PriorGift> = {}): PriorGift =>
  ({ isHeir: true, giftTaxPaid: 0, donor: "father", giftDate: "2020-05-01", giftAmount: 4 * EOK, giftTaxBase: 3.5 * EOK, computedTax: 60_000_000, ...over }) as PriorGift;
const STARTUP: Partial<GiftTaxInput> = {
  creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
};

const PRIORS: [string, PriorGift][] = [
  ["그대로", prior()],
  ["부과제척기간 만료", prior({ giftTaxTimeBarred: true })],
  ["회차 산출세액이 다시 계산한 값보다 작음", prior({ computedTax: 50_000_000 })],
];

describe("합산배제증여재산만 있는 신고 (§47② 단서)", () => {
  it.each(PRIORS)("PN-1 앞 증여 %s — 앞 증여가 없는 신고와 세액이 같다(232,800,000)", (_, p) => {
    const alone = calcGiftTax(input([EXCLUDED], []));
    const r = calcGiftTax(input([EXCLUDED], [p]));
    expect(r.finalTax).toBe(232_800_000);
    for (const k of ["finalTax", "taxBase", "computedTax", "totalTaxCredit", "aggregatedGiftValue", "totalDeduction"] as const) expect(r[k]).toBe(alone[k]);
    expect(r.besshi10Rows!.map((x) => x.amount)).toEqual(alone.besshi10Rows!.map((x) => x.amount));
    expect(r.priorGiftCreditDetail).toBeNull();
    expect(r.priorGiftsNotAggregated).toBe(true);
    expect(r.warnings.filter((w) => w.includes("앞 증여 1건을 과세가액에 가산하지 않았습니다(상증법 §47② 단서)"))).toHaveLength(1);
    expect(r.warnings.some((w) => w.includes("§47② 합산은 그대로 합니다"))).toBe(false);
  });

  it("PN-2 조부의 세대생략 할증도 앞 증여 몫이 붙지 않는다", () => {
    const over = { donor: "grandparent", isGenerationSkip: true } as Partial<GiftTaxInput>;
    const p = prior({ donor: "grandparent", giftTaxTimeBarred: true, additionalGenerationSkipSurcharge: 18_000_000 });
    expect(calcGiftTax(input([EXCLUDED], [p], over)).finalTax).toBe(calcGiftTax(input([EXCLUDED], [], over)).finalTax);
  });

  it("PN-3 일반 증여재산이 함께 있으면 종전대로 합산한다 — 표시 없음", () => {
    const r = calcGiftTax(input([EXCLUDED, cash(EOK)], [prior()]));
    expect(r.aggregatedGiftValue).toBe(5 * EOK);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-4 증여자가 세금을 대납하면 그 금액은 일반 증여라 앞 증여와 합산한다 — 수정 전과 같다", () => {
    const r = calcGiftTaxWithDonorPaidTax(input([EXCLUDED], [prior()], { donorPaysGiftTax: true }));
    expect(r.finalTax).toBe(307_827_926);
    expect(r.aggregatedGiftValue).toBe(4 * EOK + 307_827_926);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-5 합산 대상이 없는 앞 증여(다른 증여자)는 종전 안내 그대로 — 표시 없음", () => {
    const r = calcGiftTax(input([EXCLUDED], [prior({ donor: "spouse" })]));
    expect(r.finalTax).toBe(232_800_000);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
    expect(r.warnings.some((w) => w.includes("다른 동일인 그룹"))).toBe(true);
  });

  it("PN-6 동시증여 — 합산배제만 있는 건의 앞 증여가 상대 건 세액을 바꾸지 않는다", () => {
    const pair = (priors: PriorGift[]) =>
      calcSimultaneousGifts([input([EXCLUDED], priors), input([cash(3 * EOK)], [], { donor: "grandparent", isGenerationSkip: true })]);
    const [a, b] = pair([prior({ giftTaxTimeBarred: true })]);
    const [a0, b0] = pair([]);
    expect([a.finalTax, b.finalTax]).toEqual([a0.finalTax, b0.finalTax]);
  });

  it("PN-10 동시증여 3건 — 공제 대상 과세가액이 없는 건 때문에 기사용 공제 불일치 경고가 붙지 않는다", () => {
    const gp = (id: string, v: number, over: Partial<GiftTaxInput> = {}) =>
      input([cash(v, { id })], [], {
        donor: "grandparent", isGenerationSkip: true,
        deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 50_000_000 }, ...over,
      });
    const rs = calcSimultaneousGifts([
      input([EXCLUDED], [prior()]), gp("a", 3 * EOK), gp("b", 2 * EOK, { isDifferentDonorFromEarlier: true } as Partial<GiftTaxInput>),
    ]);
    expect(rs.map((r) => r.finalTax)).toEqual([232_800_000, 63_050_000, 37_830_000]);
    expect(rs.some((r) => r.warnings.some((w) => w.includes("서로 맞지 않습니다")))).toBe(false);
  });

  it("PN-11 평가액 0원인 일반 재산이 있으면 두 경로 모두 종전대로 합산한다", () => {
    const zero = cash(0, { isSpecialTreatmentAsset: false });
    expect(calcGiftTax(input([EXCLUDED, zero], [prior()])).aggregatedGiftValue).toBe(4 * EOK);
    expect(calcGiftTax(input([FUND, zero], [prior()], STARTUP)).aggregatedGiftValue).toBe(4 * EOK);
  });
});

describe("창업자금 특례 재산만 있는 신고 (조특법 §30의5⑪)", () => {
  it.each(PRIORS)("PN-7 앞 증여 %s — 특례분 50,000,000만 낸다", (_, p) => {
    const r = calcGiftTax(input([FUND], [p], STARTUP));
    expect(r.finalTax).toBe(50_000_000);
    expect(r.ordinaryStreamTax).toBe(0);
    expect(r.taxBase).toBe(0);
    expect(r.priorGiftsNotAggregated).toBe(true);
    expect(r.warnings.some((w) => w.includes("조특법 §30의5⑪, 가업승계는 조특법 §30의6⑤ 준용"))).toBe(true);
  });

  it("PN-8 일반 재산이 함께 있으면 일반분에 합산한다", () => {
    const r = calcGiftTax(input([FUND, cash(EOK, { isSpecialTreatmentAsset: false })], [prior()], STARTUP));
    expect(r.aggregatedGiftValue).toBe(5 * EOK);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-9 요건을 못 갖춰 일반 과세되면 합산한다", () => {
    const r = calcGiftTax(input([FUND], [prior()], { creditInput: { ...STARTUP.creditInput!, specialTreatmentDonorAge: 50 } }));
    expect(r.aggregatedGiftValue).toBe(14 * EOK);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });
});

describe("인수채무가 증여재산가액과 같은 신고 — 전액 양도라 증여가 아니다 (사용자 결정 2026-12-25 · 소득세법 §88 1호 후단)", () => {
  const sold = cash(3 * EOK, { assumedDebtForGift: 3 * EOK });

  it.each(PRIORS)("PN-12 앞 증여 %s — 증여세 0원(수정 전 만료 회차 58,200,000)", (_, p) => {
    const r = calcGiftTax(input([sold], [p]));
    expect([r.finalTax, r.aggregatedGiftValue, r.taxBase, r.computedTax]).toEqual([0, 0, 0, 0]);
    expect(r.priorGiftsNotAggregated).toBe(true);
    expect(r.warnings.filter((w) => w.includes("인수한 채무가 증여재산가액 이상이라") && w.includes("소득세법 §88 1호 후단"))).toHaveLength(1);
  });

  it("PN-13 채무가 재산가액보다 1원이라도 적으면 증여분이 있어 종전대로 합산한다", () => {
    const r = calcGiftTax(input([cash(3 * EOK, { assumedDebtForGift: 3 * EOK - 1 })], [prior()]));
    expect(r.aggregatedGiftValue).toBe(4 * EOK + 1);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-14 채무 없는 증여재산이 함께 있으면 합산한다", () => {
    const r = calcGiftTax(input([sold, cash(EOK)], [prior()]));
    expect(r.aggregatedGiftValue).toBe(5 * EOK);
  });

  it("PN-16 한 재산의 채무가 그 가액을 넘어도 채무 없는 다른 재산은 증여다 — 재산별로 판정", () => {
    const over = cash(3 * EOK, { assumedDebtForGift: 5 * EOK });
    const r = calcGiftTax(input([over, cash(2 * EOK)], [prior({ giftTaxTimeBarred: true })]));
    expect(r.priorGiftsNotAggregated).toBeUndefined();
    expect(r.finalTax).toBe(58_200_000);
  });

  it("PN-15 특례 경로의 일반 재산 · 특례 요건 미충족 재산도 같다", () => {
    const ordinary = cash(3 * EOK, { assumedDebtForGift: 3 * EOK, isSpecialTreatmentAsset: false });
    expect(calcGiftTax(input([FUND, ordinary], [prior({ giftTaxTimeBarred: true })], STARTUP)).finalTax).toBe(50_000_000);
    const ineligible = { creditInput: { ...STARTUP.creditInput!, specialTreatmentDonorAge: 50 } };
    const fund = cash(3 * EOK, { assumedDebtForGift: 3 * EOK, isSpecialTreatmentAsset: true });
    expect(calcGiftTax(input([fund], [prior({ giftTaxTimeBarred: true })], ineligible)).finalTax).toBe(0);
  });
});

describe("비과세·과세가액 불산입으로 과세가액이 0원인 신고 (사용자 결정 2026-12-26 · 상증법 §46·§52의2)", () => {
  const living = (v: number): Partial<GiftTaxInput> => ({ exemptions: [{ ruleId: "gift_living_cost", claimedAmount: v }] });
  const trust = (v: number): Partial<GiftTaxInput> => ({ exemptions: [{ ruleId: "gift_disabled_trust", claimedAmount: v }] });
  const barred = prior({ giftTaxTimeBarred: true });

  it.each(PRIORS)("PN-17 전액 비과세 · 앞 증여 %s — 증여세 0원(수정 전 만료 회차 58,200,000)", (_, p) => {
    const r = calcGiftTax(input([cash(3 * EOK)], [p], living(3 * EOK)));
    expect([r.finalTax, r.aggregatedGiftValue, r.taxBase, r.computedTax]).toEqual([0, 0, 0, 0]);
    expect(r.priorGiftsNotAggregated).toBe(true);
    expect(r.warnings.filter((w) => w.includes("비과세·과세가액 불산입 금액을 빼면 과세할 금액이 없어") && w.includes("(상증법 §46)"))).toHaveLength(1);
  });

  it("PN-18 비과세가 1원이라도 모자라면 과세할 재산이 있어 종전대로 합산한다", () => {
    const r = calcGiftTax(input([cash(3 * EOK)], [barred], living(3 * EOK - 1)));
    expect(r.aggregatedGiftValue).toBe(4 * EOK + 1);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-19 장애인 신탁 — 한도 5억원 안이면 합산하지 않고, 넘는 금액이 있으면 합산한다", () => {
    const within = calcGiftTax(input([cash(5 * EOK)], [barred], trust(5 * EOK)));
    expect([within.finalTax, within.priorGiftsNotAggregated]).toEqual([0, true]);
    expect(within.warnings.some((w) => w.includes("(상증법 §52의2)"))).toBe(true);
    // 한도를 다 써 인정액이 0원인 항목의 조문은 근거로 적지 않는다
    const usedUp = { exemptions: [{ ruleId: "gift_living_cost", claimedAmount: EOK }, { ruleId: "gift_disabled_trust", claimedAmount: EOK, priorDisabledTrustUsed: 5 * EOK }] };
    expect(calcGiftTax(input([cash(EOK)], [barred], usedUp)).warnings.some((w) => w.includes("가산하지 않았습니다(상증법 §46)."))).toBe(true);
    const over = calcGiftTax(input([cash(6 * EOK)], [barred], trust(6 * EOK)));
    expect(over.aggregatedGiftValue).toBe(5 * EOK);
    expect(over.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-20 채무를 뺀 나머지가 모두 비과세면 합산하지 않는다 — 한 재산 안에서도, 재산이 나뉘어도 같다", () => {
    const same = calcGiftTax(input([cash(3 * EOK, { assumedDebtForGift: EOK })], [barred], living(2 * EOK)));
    expect([same.finalTax, same.priorGiftsNotAggregated]).toEqual([0, true]);
    const split = [cash(3 * EOK, { assumedDebtForGift: 3 * EOK }), cash(2 * EOK)];
    expect(calcGiftTax(input(split, [barred], living(2 * EOK))).finalTax).toBe(0);
  });

  it("PN-21 한 재산의 초과 채무로 다른 재산의 모자란 비과세를 메우지 않는다", () => {
    const items = [cash(3 * EOK, { assumedDebtForGift: 5 * EOK }), cash(2 * EOK)];
    const r = calcGiftTax(input(items, [barred], living(EOK)));
    expect(r.priorGiftsNotAggregated).toBeUndefined();
    expect(r.finalTax).toBe(58_200_000);
  });

  it("PN-22 특례 경로 — 일반 재산이 전액 비과세면 특례분만 낸다 · 요건 미충족이면 특례 재산이 남아 합산한다", () => {
    const items = [FUND, cash(EOK, { isSpecialTreatmentAsset: false })];
    const r = calcGiftTax(input(items, [barred], { ...STARTUP, ...living(EOK) }));
    expect([r.finalTax, r.priorGiftsNotAggregated]).toEqual([50_000_000, true]);
    const ineligible = { creditInput: { ...STARTUP.creditInput!, specialTreatmentDonorAge: 50 }, ...living(EOK) };
    expect(calcGiftTax(input(items, [barred], ineligible)).aggregatedGiftValue).toBe(14 * EOK);
  });

  it("PN-23 특례 한도를 넘어 일반으로 넘어온 가액이 있으면 합산한다", () => {
    const items = [cash(60 * EOK, { isSpecialTreatmentAsset: true }), cash(EOK, { isSpecialTreatmentAsset: false })];
    const r = calcGiftTax(input(items, [barred], { ...STARTUP, ...living(EOK) }));
    expect(r.aggregatedGiftValue).toBe(14 * EOK); // 한도 50억 초과 10억 + 앞 증여 4억
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });

  it("PN-24 전액 비과세면 대납할 세액이 없어 대납을 켜도 0원이다", () => {
    const r = calcGiftTaxWithDonorPaidTax(input([cash(3 * EOK)], [barred], { ...living(3 * EOK), donorPaysGiftTax: true }));
    expect([r.finalTax, r.donorPaidTaxGrossUp?.donorPaidTax]).toEqual([0, 0]);
  });

  it("PN-25 2004~2018년 명의신탁만의 신고는 비과세 입력을 쓰지 않으므로 종전대로 합산한다", () => {
    const nominee = cash(3 * EOK, { isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" });
    const p = prior({ giftDate: "2012-05-01" });
    const r = calcGiftTax(input([nominee], [p], { giftDate: "2015-03-15", ...living(3 * EOK) }));
    expect(r.aggregatedGiftValue).toBe(7 * EOK);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });
});
