/**
 * anchor: 구 §41의2② — 2017.12.31. 이전 증여분은 소득세 상당액을 §56 산출세액에서만 공제한다.
 *
 * 2016.1.1.(MST 177183) · 2017.1.1.(MST 188353) 시행본: 「소득세 상당액은 제56조에 따른 증여세산출세액에서 공제한다」.
 * 2018.1.1.(MST 199741): 「제56조 및 제57조에 따른 증여세산출세액에서 공제한다」 <개정 2017.12.19>.
 * 법률 제15224호 부칙 §1·§2: 2018.1.1. 시행, 시행 이후 증여받는 경우부터 적용(§41의2 별도 적용례·경과조치 없음).
 *
 * ③의 비교 「증여세액」은 §57 할증을 포함한 통상의 증여세액이다(대법원 2024.3.12. 2022두32931의 산정방법 판시).
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput, buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { ExcessDividendGiftTaxContext } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const grandchild: ExcessDividendGiftTaxContext = { donorRelationship: "lineal_ascendant_adult", isGenerationSkip: true };

/** 최대주주 50%(배당 0) · 특수관계인 50% → 초과배당금액 = 실수령 ÷ 2 */
const run = (date: string, excess: number, giftTaxContext: ExcessDividendGiftTaxContext = grandchild) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext,
  });
const legacy = (...args: Parameters<typeof run>) => run(...args).excessDividendDetail!.legacyCredit!;

describe("증여의제 화면 — 2017.12.31. 이전은 세대생략 할증액을 공제하지 않는다", () => {
  // 2017.6.1. 30억: §56 1,020,000,000 · §57 306,000,000 · 소득세 상당액 1,170,600,000
  it("2017 손자녀 30억 → 공제 1,020,000,000 · 납부 306,000,000(할증액)", () => {
    const r = run("2017-06-01", 3_000_000_000);
    expect(r.applied).toBe(true);
    expect(r.excessDividendDetail?.incomeTaxEquivalent).toBe(1_170_600_000);
    expect(r.excessDividendDetail?.legacyCredit).toMatchObject({
      grossGiftTax: 1_326_000_000,
      legacyCreditAmount: 1_020_000_000,
      finalTax: 306_000_000,
      surchargeNotCredited: 306_000_000,
    });
  });

  it("경계: 2017.12.31. 은 §56 한도, 2018.1.1. 은 §57까지 공제", () => {
    expect(legacy("2017-12-31", 3_000_000_000).finalTax).toBe(306_000_000);
    const after = legacy("2018-01-01", 3_000_000_000);
    expect(after.legacyCreditAmount).toBe(1_224_600_000);
    expect(after.finalTax).toBe(101_400_000);
    expect(after.surchargeNotCredited).toBeUndefined();
  });

  it("미성년 손자녀 20억 초과(40%) → 납부 412,800,000(할증액)", () => {
    const d = legacy("2017-06-01", 3_000_000_000, { donorRelationship: "lineal_ascendant_minor", isGenerationSkip: true });
    expect(d.legacyCreditAmount).toBe(1_032_000_000);
    expect(d.finalTax).toBe(412_800_000);
  });

  it("10년 합산: §56 한도 = 합산 산출세액(§56) − §58", () => {
    // 사전 1억(2015): 산출 5,000,000 · 할증 1,500,000. 합산 §56 660,000,000 · 순할증 196,500,000 · §58 5,000,000
    const d = legacy("2017-06-01", 2_000_000_000, {
      ...grandchild,
      priorGifts: [
        { giftDate: "2015-01-01", giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, additionalGenerationSkipSurcharge: 1_500_000 },
      ],
    });
    expect(d.grossGiftTax).toBe(851_500_000);
    expect(d.legacyCreditAmount).toBe(655_000_000);
    expect(d.finalTax).toBe(196_500_000);
  });

  it("소득세 상당액이 §56 산출세액 이하면 달라지지 않는다 (2017 손자녀 50억)", () => {
    const d = legacy("2017-06-01", 5_000_000_000);
    expect(d.legacyCreditAmount).toBe(1_970_600_000);
    expect(d.finalTax).toBe(648_900_000);
    expect(d.surchargeNotCredited).toBeUndefined();
  });

  it("③ 과세 제외 판정은 할증 포함 증여세액 그대로 (2017 손자녀 5억 → 제외)", () => {
    const r = run("2017-06-01", 500_000_000);
    expect(r.applied).toBe(false);
    expect(r.excessDividendDetail?.legacyCredit?.grossGiftTax).toBe(104_000_000);
    expect(r.excessDividendDetail?.legacyCredit?.surchargeNotCredited).toBeUndefined();
  });
});

const dividendOf = (won: string): Partial<DeemedFormState> => ({
  edShareholders: [
    { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
    { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: won },
  ] as DeemedFormState["edShareholders"],
});

const form = (giftDate: string) =>
  ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate,
    edDonorRelationship: "lineal_ascendant_adult",
    edIsGenerationSkip: true,
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: "6000000000" },
    ],
  }) as DeemedFormState;

function wizard(giftDate: string, patch: Partial<DeemedFormState> = {}) {
  const f = { ...form(giftDate), ...patch };
  const deemed = calcExcessDividendGift(buildDeemedGiftInput(f) as Parameters<typeof calcExcessDividendGift>[0]);
  const item = estateItemSchema.parse(buildGiftWizardPrefill(f, deemed).giftItems![0]) as EstateItem;
  return calcGiftTax({
    giftDate,
    donor: "grandparent",
    donorRelation: "lineal_ascendant_adult",
    giftItems: [item],
    priorGiftsWithin10Years: [],
    isGenerationSkip: true,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput);
}

describe("증여세 계산기 이관 — 같은 한도", () => {
  it("2017: 공제 1,020,000,000 · §69 7% 21,420,000 · 결정세액 284,580,000 + 한도 안내", () => {
    const r = wizard("2017-06-01");
    expect(r.computedTax).toBe(1_020_000_000);
    expect(r.generationSkipSurcharge).toBe(306_000_000);
    expect(r.creditDetail.excessDividendIncomeTaxCredit).toBe(1_020_000_000);
    expect(r.creditDetail.filingCredit).toBe(21_420_000);
    expect(r.finalTax).toBe(284_580_000);
    expect(r.warnings.some((w) => w.includes("§56 산출세액"))).toBe(true);
  });

  it("2018: 종전대로 1,224,600,000 공제 · 결정세액 96,330,000 · 안내 없음", () => {
    const r = wizard("2018-06-01");
    expect(r.creditDetail.excessDividendIncomeTaxCredit).toBe(1_224_600_000);
    expect(r.finalTax).toBe(96_330_000);
    expect(r.warnings.some((w) => w.includes("§56 산출세액"))).toBe(false);
  });
});

describe("2017.12.31. 이전 세대생략 할증 — 확인 필요 안내 (「2018 개정세법 해설」 명확화·2018.1.1. 적용)", () => {
  const verify = (...args: Parameters<typeof run>) => legacy(...args).pre2018SurchargeToVerify;
  const warnings = (r: ReturnType<typeof wizard>) => r.warnings.filter((w) => w.includes("확인 필요 — 2017.12.31. 이전"));

  it("과세되는 2016·2017 손자녀 배당: 할증액을 안내 대상으로 알린다", () => {
    expect(verify("2017-06-01", 3_000_000_000)).toBe(306_000_000);
    expect(verify("2016-06-01", 3_000_000_000)).toBe(306_000_000);
    // 소득세 상당액 ≤ §56 산출세액이라 공제 한도에는 안 걸려도 할증 부과 자체는 확인 대상
    expect(verify("2017-06-01", 5_000_000_000)).toBe(604_500_000);
    expect(verify("2017-12-31", 3_000_000_000)).toBe(306_000_000);
  });

  it("안내하지 않는 경우: 2018.1.1. 이후 · 세대생략 아님 · ③ 과세 제외", () => {
    expect(verify("2018-01-01", 3_000_000_000)).toBeUndefined();
    expect(verify("2017-06-01", 5_000_000_000, { donorRelationship: "lineal_ascendant_adult", isGenerationSkip: false })).toBeUndefined();
    expect(verify("2017-06-01", 500_000_000)).toBeUndefined();
  });

  it("안내만 붙고 세액은 그대로", () => {
    expect(legacy("2017-06-01", 3_000_000_000).finalTax).toBe(306_000_000);
    expect(wizard("2017-06-01").finalTax).toBe(284_580_000);
  });

  it("증여세 계산기: 공제 한도에 걸린 건·걸리지 않은 건 모두 안내 1건, 2018 이후는 없음", () => {
    const bound = warnings(wizard("2017-06-01"));
    expect(bound).toHaveLength(1);
    expect(bound[0]).toContain("§56 산출세액");
    expect(bound[0]).toContain("306,000,000원");
    const unbound = wizard("2017-06-01", dividendOf("10000000000"));
    expect(unbound.creditDetail.excessDividendIncomeTaxCredit).toBe(1_970_600_000);
    expect(warnings(unbound)).toHaveLength(1);
    expect(warnings(unbound)[0]).toContain("604,500,000원");
    expect(warnings(wizard("2018-06-01"))).toHaveLength(0);
  });
});
