/**
 * 증여세 §58① 단서 — 「증여세 과세가액에 가산하는 증여재산에 대하여 「국세기본법」 제26조의2제4항 또는 제5항에 따른 기간의
 * 만료로 인하여 증여세가 부과되지 아니하는 경우에는 그러하지 아니하다」(1997.1.1. 전부개정본부터 — KoreanLaw MCP 2026-12-21 실독).
 * 만료 회차도 §47② 합산은 그대로 하고 그 세액만 납부세액공제에서 뺀다(대법원 2013두23195·조심2013부2245).
 *
 * 회차별 ⑤·⑦은 「그 회차 신고서·결정 내역」 값 — 만료 회차는 뒤 회차 결정에 들어가지 않았다고 본다(사용자 결정 2026-12-21):
 *   공제 ⑭ = 만료 안 된 가장 최근 합산 회차의 ⑦. 더 이른 회차만 만료면 바꿀 것이 없다. §58② 한도 분자(직전 ⑤)는 그대로.
 * 수정 전: giftTaxTimeBarred를 켜도 엔진이 무시했다(C1 35,000,000 그대로).
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSpecialTreatmentStream } from "@/lib/tax-engine/gift-special-stream";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { giftPriorTimeBarredIssue } from "@/lib/calc/gift-required-inputs";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";

const EOK = 100_000_000;

const prior = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number, barred = false): PriorGift => ({
  giftDate,
  donor: "father",
  isHeir: false,
  giftAmount,
  giftTaxPaid: 0,
  giftTaxBase,
  computedTax,
  wasGenerationSkip: false,
  ...(barred ? { giftTaxTimeBarred: true } : {}),
});

const input = (current: number, priors: PriorGift[]): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: current }],
  priorGiftsWithin10Years: priors,
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
});

describe("§58① 단서 — 한 회차", () => {
  // 2014 1억(⑤ 5천만·⑦ 500만) + 2024 2억 → 과세표준 2.5억 · 산출 4천만 · 한도 4천만 × 0.5억 ÷ 2.5억 = 800만
  it("C1 만료 아님 → 공제 5,000,000 · 결정세액 35,000,000 (종전)", () => {
    const r = calcGiftTax(input(2 * EOK, [prior("2014-06-01", EOK, 50_000_000, 5_000_000)]));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(5_000_000);
    expect(r.finalTax).toBe(35_000_000);
  });

  it("C1 만료 → 합산은 그대로(과세표준 2.5억) · 공제 0 · 결정세액 40,000,000 · 안내", () => {
    const r = calcGiftTax(input(2 * EOK, [prior("2014-06-01", EOK, 50_000_000, 5_000_000, true)]));
    expect(r.taxBase).toBe(250_000_000);
    expect(r.computedTax).toBe(40_000_000);
    expect(r.creditDetail?.giftTaxCredit ?? 0).toBe(0);
    expect(r.priorGiftCreditDetail).toBeNull();
    expect(r.finalTax).toBe(40_000_000);
    expect(r.warnings.some((w) => w.includes("2014-06-01") && w.includes("상증법 §58 ① 단서"))).toBe(true);
  });
});

describe("§58① 단서 — 회차 여럿(결정 내역 기준)", () => {
  // 2015 1억(⑤ 5천만·⑦ 500만) → 2019 1억(⑤ 1.5억·⑦ 2천만, 2015 합산 신고) → 2024 1억
  // 과세표준 3억 − 5천만 = 2.5억 · 산출 4천만 · 한도 4천만 × 1.5억 ÷ 2.5억 = 2,400만
  const rows = (b2015: boolean, b2019: boolean) => [
    prior("2015-06-01", EOK, 50_000_000, 5_000_000, b2015),
    prior("2019-06-01", EOK, 150_000_000, 20_000_000, b2019),
  ];

  it("만료 없음 → 공제 20,000,000 · 20,000,000", () => {
    expect(calcGiftTax(input(EOK, rows(false, false))).finalTax).toBe(20_000_000);
  });

  it("가장 최근(2019) 만료 → ⑭ = 2015 ⑦ 5,000,000 · 한도 분자는 그대로 1.5억 → 35,000,000 · echo 2019-06-01", () => {
    const r = calcGiftTax(input(EOK, rows(false, true)));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(5_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(150_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(24_000_000);
    expect(r.priorGiftCreditDetail?.timeBarredLatestRoundDate).toBe("2019-06-01");
    expect(r.finalTax).toBe(35_000_000);
  });

  it("더 이른 회차(2015)만 만료 → 2019 결정 ⑦에 2015가 없다고 보므로 그대로 20,000,000", () => {
    const r = calcGiftTax(input(EOK, rows(true, false)));
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(20_000_000);
    expect(r.priorGiftCreditDetail?.timeBarredLatestRoundDate).toBeUndefined();
    expect(r.finalTax).toBe(20_000_000);
  });

  it("둘 다 만료 → 공제 0 · 40,000,000", () => {
    expect(calcGiftTax(input(EOK, rows(true, true))).finalTax).toBe(40_000_000);
  });
});

describe("⑧·⑫ 공용 giftPriorTimeBarredIssue — 계산할 수 없는 조합", () => {
  it("만료 표시가 없으면 검사하지 않는다", () => {
    expect(giftPriorTimeBarredIssue("2024-06-01", "father", [prior("2019-06-01", EOK, 50_000_000, 5_000_000)])).toBeUndefined();
  });

  it("같은 증여일 행끼리 만료 표시가 다르면 막는다 · ⑫ giftTaxInputSchema도 같은 문구", () => {
    const priors = [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true), prior("2019-06-01", EOK, 150_000_000, 20_000_000)];
    const m = giftPriorTimeBarredIssue("2024-06-01", "father", priors);
    expect(m).toContain("같은 증여일(2019-06-01)");
    const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(EOK, priors))));
    const messages = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
    expect(messages).toContain(m);
  });

  it("⑧ validateStep(2)·(3) — 폼 → buildGiftTaxInput → ⑫ 와 같은 문구 · 만료가 아닌 정상 조합은 통과", () => {
    const priors = [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true), prior("2019-06-01", EOK, 150_000_000, 20_000_000)];
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "father",
      giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: EOK } as EstateItem],
      priorGifts: priors,
    };
    const m = giftPriorTimeBarredIssue("2024-06-01", "father", priors);
    expect(validateStep(2, form)).toBe(m);
    const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.message)).toContain(m);
    // ④ buildGiftTaxInput이 만료 표시를 보낸다(⑬)
    expect(buildGiftTaxInput(form).priorGiftsWithin10Years?.[0]?.giftTaxTimeBarred).toBe(true);
    const ok = { ...form, priorGifts: [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true)] };
    expect(validateStep(2, ok)).toBeNull();
  });

  it("⑧·⑫ 합산배제증여재산만 있으면 앞 증여를 쓰지 않으므로(§47② 단서) 막지 않고, 대납을 켜면 다시 막는다", () => {
    const priors = [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true), prior("2019-06-01", EOK, 150_000_000, 20_000_000)];
    const form: FormState = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "father",
      donorRelation: "lineal_ascendant_adult",
      giftItems: [{ id: "x", category: "cash", name: "합산배제 이익", marketValue: 10 * EOK, isAggregationExcludedGift: true, aggregationExcludedClass: "general" }],
      priorGifts: priors,
    };
    const m = giftPriorTimeBarredIssue("2024-06-01", "father", priors)!;
    const zod = (f: FormState) => {
      const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
      return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
    };
    expect([validateStep(2, form), validateStep(3, form), zod(form)]).toEqual([null, null, []]);
    const paid = { ...form, donorPaysGiftTax: true };
    expect([validateStep(2, paid), validateStep(3, paid)]).toEqual([m, m]);
    expect(zod(paid)).toContain(m);
  });

  it("⑧·⑫ 인수채무가 재산가액과 같으면(전액 양도) 앞 증여로 막지 않는다 — 1원이라도 적으면 막는다", () => {
    const priors = [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true), prior("2019-06-01", EOK, 150_000_000, 20_000_000)];
    const m = giftPriorTimeBarredIssue("2024-06-01", "father", priors)!;
    const at = (debt: number) => {
      const form: FormState = {
        ...INITIAL_FORM,
        giftDate: "2024-06-01",
        donor: "father",
        donorRelation: "lineal_ascendant_adult",
        giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: 3 * EOK, assumedDebtForGift: debt }],
        priorGifts: priors,
      };
      const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
      return [validateStep(2, form), validateStep(3, form), ...(parsed.success ? [] : parsed.error.issues.map((i) => i.message))];
    };
    expect(at(3 * EOK)).toEqual([null, null]);
    expect(at(3 * EOK - 1)).toEqual([m, m, m]);
  });

  it("⑧·⑫ 전액 비과세면 앞 증여로 막지 않는다 — 1원이라도 모자라거나 대납을 켜면 막는다", () => {
    const priors = [prior("2019-06-01", EOK, 150_000_000, 20_000_000, true), prior("2019-06-01", EOK, 150_000_000, 20_000_000)];
    const m = giftPriorTimeBarredIssue("2024-06-01", "father", priors)!;
    const at = (exempt: number, over: Partial<FormState> = {}) => {
      const form: FormState = {
        ...INITIAL_FORM,
        giftDate: "2024-06-01",
        donor: "father",
        donorRelation: "lineal_ascendant_adult",
        giftItems: [{ id: "m", category: "cash", name: "현금", marketValue: 3 * EOK }],
        exemptionItems: [{ ruleId: "gift_living_cost", claimedAmount: exempt }],
        priorGifts: priors,
        ...over,
      };
      const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
      return [validateStep(2, form), validateStep(3, form), ...(parsed.success ? [] : parsed.error.issues.map((i) => i.message))];
    };
    expect(at(3 * EOK)).toEqual([null, null]);
    expect(at(3 * EOK - 1)).toEqual([m, m, m]);
    expect(at(3 * EOK, { donorPaysGiftTax: true })).toEqual([m, m, m]);
    // §63④ 자동 계산 예금 — ⑧도 ⑫처럼 미수이자를 더한 평가액으로 본다. 원금만큼만 비과세면 이자가 남아 막고, 이자까지 덮으면 통과
    const deposit = [{
      id: "d", category: "financial", name: "예금", savingsValuationMode: "auto", savingsPrincipal: 3 * EOK, savingsAnnualRate: 5, savingsStartDate: "2023-06-01",
    }] as unknown as EstateItem[];
    expect(at(3 * EOK, { giftItems: deposit })).toEqual([m, m, m]);
    expect(at(4 * EOK, { giftItems: deposit })).toEqual([null, null]);
    // 특례 재산만 비과세액이 덮고 일반 재산은 0원 — 특례 요건을 갖추면 엔진은 비과세액을 일반 재산에만 쓰고 앞 증여를 합산한다
    const special = [
      { id: "s", category: "cash", name: "창업자금", marketValue: 3 * EOK, isSpecialTreatmentAsset: true },
      { id: "z", category: "cash", name: "현금", marketValue: 0, isSpecialTreatmentAsset: false },
    ] as EstateItem[];
    expect(at(3 * EOK, { giftItems: special })).toContain(m);
  });
});

describe("§58① 단서 — 특례 스트림(조특법 §30의5⑬ — 상증법 §58)", () => {
  it("창업자금 2020 20억(낸 세액 1.5억, 만료) + 2024 20억 → 낸 세액 합계에서 빼서 (40억 − 5억) × 10% = 3.5억", () => {
    const priors = [
      { giftDate: "2020-06-01", isHeir: false, donor: "father", giftAmount: 20 * EOK, giftTaxPaid: 0, specialTreatmentType: "startup", priorSpecialTaxPaid: 150_000_000 },
    ] as PriorGift[];
    const run = (barred: boolean) =>
      calcSpecialTreatmentStream(
        20 * EOK,
        priors.map((p) => ({ ...p, ...(barred ? { giftTaxTimeBarred: true } : {}) })),
        { isFiledOnTime: true, specialTreatment: "startup", startupInvestmentCompleted: true, startupNewHiresAtLeast10: true },
        "2024-06-01",
        "recorded",
        [],
        { ageRequirementRecorded: true },
      );
    expect(run(false).finalTax).toBe(200_000_000);
    const r = run(true);
    expect(r.aggregatedValue).toBe(40 * EOK);
    expect(r.priorSpecialTaxPaid).toBe(0);
    expect(r.finalTax).toBe(350_000_000);
    expect(r.breakdown.some((b) => b.label.includes("부과제척기간 만료 회차 세액 공제 제외"))).toBe(true);
  });
});

describe("리뷰 2026-12-21 — 대신 쓰는 회차 기준 판정 · 세대생략 ⑨ · 부담부증여 경로", () => {
  it("대신 쓰는 회차(2014-06-15)가 합산한 2004-06-20 회차가 이번 합산기간 밖(drop-out) → ⑧·⑫ 차단", () => {
    // 만료 회차(2014-07-01)의 창에는 2004-06-20이 없어 종전 drop-out 판정에 안 걸렸다 — 대신 쓰는 회차 창 기준으로 본다
    const priors = [
      prior("2004-06-20", EOK, 50_000_000, 4_000_000),
      prior("2014-06-15", EOK, 170_000_000, 24_000_000),
      prior("2014-07-01", EOK, 150_000_000, 20_000_000, true),
    ];
    const agg = aggregatePriorGiftsForGift([...priors], "2024-06-01", "father");
    expect(agg.priorRoundHadDropout).toBe(false);
    expect(agg.timeBarredSubstituteNeedsMarginal).toBe(true);
    expect(giftPriorTimeBarredIssue("2024-06-01", "father", priors)).toContain("이 조합은 계산을 지원하지 않습니다");
  });

  it("대신 쓰는 회차 증여일 당시 살아 있다가 이번 증여 전 사망한 증여자(부) 회차 → 차단", () => {
    const fatherDeceased: PriorGift = { ...prior("2014-06-05", EOK, 50_000_000, 5_000_000), donorDeceasedDate: "2014-06-20" };
    const mother = (giftDate: string, base: number, tax: number, barred = false): PriorGift => ({ ...prior(giftDate, EOK, base, tax, barred), donor: "mother" });
    const priors = [fatherDeceased, mother("2014-06-10", 150_000_000, 20_000_000), mother("2014-07-01", 150_000_000, 20_000_000, true)];
    const agg = aggregatePriorGiftsForGift([...priors], "2024-06-01", "mother");
    expect(agg.priorRoundHadDeceasedExclusion).toBe(false);
    expect(agg.timeBarredSubstituteNeedsMarginal).toBe(true);
    expect(giftPriorTimeBarredIssue("2024-06-01", "mother", priors)).toContain("이 조합은 계산을 지원하지 않습니다");
  });

  it("합산 회차가 모두 만료면 대신 쓸 ⑦이 없어(0) drop-out이 있어도 막지 않고, ⑤_prior는 drop-out 보정값 그대로", () => {
    const priors = [prior("2013-01-01", EOK, 50_000_000, 5_000_000), prior("2016-01-01", EOK, 150_000_000, 20_000_000, true)];
    expect(giftPriorTimeBarredIssue("2024-06-01", "father", priors)).toBeUndefined();
    const r = calcGiftTax(input(EOK, priors));
    expect(r.creditDetail?.giftTaxCredit ?? 0).toBe(0);
    // 만료 표시 없는 같은 목록과 §58② 분자(drop-out 보정 ⑤_prior)가 같다 — 한도 분자는 단서와 무관
    const plain = calcGiftTax(input(EOK, priors.map((p) => ({ ...p, giftTaxTimeBarred: undefined }))));
    expect(r.taxBase).toBe(plain.taxBase);
    expect(plain.priorGiftCreditDetail?.priorAddedTaxBase).toBeGreaterThan(0);
  });

  it("2016.2.5. 전 세대생략 — 모두 만료 + drop-out이어도 §57⑩ 할증 한도 분자(drop-out 보정 ⑤_prior)는 만료 표시와 무관", () => {
    // 이번 2015-06-01 조부모 → 2004-01-01(이번 합산기간 밖, 2006 회차에 합산됨) · 2006-01-01(만료)
    const gpRow = (giftDate: string, base: number, tax: number, barred = false): PriorGift => ({
      ...prior(giftDate, EOK, base, tax, barred), donor: "grandparent", wasGenerationSkip: true, additionalGenerationSkipSurcharge: 0,
    });
    const make = (barred: boolean): GiftTaxInput => ({
      ...input(3 * EOK, [gpRow("2004-01-01", 70_000_000, 7_000_000), gpRow("2006-01-01", 170_000_000, 24_000_000, barred)]),
      giftDate: "2015-06-01",
      donor: "grandparent",
      isGenerationSkip: true,
    });
    const plain = calcGiftTax(make(false));
    const barred = calcGiftTax(make(true));
    expect(plain.generationSkipSurchargeDetail?.surchargeCreditLimit).not.toBeNull();
    expect(barred.generationSkipSurchargeDetail?.surchargeCreditLimit).toBe(plain.generationSkipSurchargeDetail?.surchargeCreditLimit);
    expect(barred.creditDetail?.giftTaxCredit ?? 0).toBe(0);
  });

  it("세대생략 — 만료 회차 ⑫ 할증세액은 「종전에 납부한 할증과세액」⑨에서 뺀다(상증령 §46의3②)", () => {
    const gp = (barred: boolean): GiftTaxInput => ({
      ...input(2 * EOK, [{ ...prior("2014-07-01", EOK, 50_000_000, 5_000_000, barred), donor: "grandparent", wasGenerationSkip: true, additionalGenerationSkipSurcharge: 1_500_000 }]),
      donor: "grandparent",
      isGenerationSkip: true,
    });
    const before = calcGiftTax(gp(false)).generationSkipSurchargeDetail;
    const after = calcGiftTax(gp(true)).generationSkipSurchargeDetail;
    expect(before?.priorSurchargeCredit).toBe(1_500_000);
    expect(after?.priorSurchargeCredit).toBe(0);
    expect(after?.priorAdditionalCumulative).toBe(0);
    expect((after?.additionalSurcharge ?? 0) - (before?.additionalSurcharge ?? 0)).toBe(1_500_000);
  });

  it("부담부증여 양도 경로(⑫ burdenedGiftInfoSchema → buildBurdenedGiftGiftTax)도 만료 표시를 받아 공제 0", () => {
    const row = { giftDate: "2014-06-01", giftAmount: EOK, giftTaxPaid: 0, computedTax: 5_000_000, giftTaxBase: 50_000_000, giftTaxTimeBarred: true };
    const parsed = burdenedGiftInfoSchema.shape.priorGiftsWithin10Years.parse([row]);
    expect(parsed?.[0]?.giftTaxTimeBarred).toBe(true);
    const tax = (rows: typeof parsed) =>
      buildBurdenedGiftGiftTax({
        info: { donorRelation: "lineal_ascendant_adult", isFiledOnTime: false, priorGiftsWithin10Years: rows } as BurdenedGiftInfo,
        giftDate: new Date("2024-06-01"),
        giftValuationMax: 3 * EOK,
        assumedDebtAmount: EOK,
        gratuitousPortion: 2 * EOK,
      });
    const barred = tax(parsed);
    const plain = tax(parsed?.map((p) => ({ ...p, giftTaxTimeBarred: undefined })));
    expect(plain?.priorGiftCredit ?? 0).toBe(5_000_000);
    expect(barred?.priorGiftCredit ?? 0).toBe(0);
  });
});

