/**
 * anchor: 구법(2020.12.31. 이전) 초과배당 — 소득세 상당액 공제가 증여세 마법사 세액까지 간다
 *
 * 개정 전 「상증법」§41의2②: 「초과배당금액에 대하여 증여세를 부과할 때 해당 초과배당금액에 대한 소득세
 * 상당액은 제56조 및 제57조에 따른 증여세산출세액에서 공제한다」(2019.1.1. 시행본 MST 206310).
 * §69②2호(같은 시행본): 신고세액공제는 「산출세액에서 공제되거나 감면되는 금액」을 뺀 금액의 3%.
 *
 * 종전에는 「이 금액으로 증여세 계산하기」가 증여재산가액만 넘겨 공제가 사라졌다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput, buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { ExcessDividendInput } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 최대주주 50%(배당 0) · 특수관계인 50% 200억 → 초과배당 100억 · 소득세 상당액 4,164,600,000 */
const form = (giftDate: string) =>
  ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate,
    edDonorRelationship: "lineal_ascendant_adult",
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: "20000000000" },
    ],
  }) as DeemedFormState;

function prefillItem(giftDate: string): EstateItem {
  const f = form(giftDate);
  const r = calcExcessDividendGift(buildDeemedGiftInput(f) as ExcessDividendInput);
  const item = buildGiftWizardPrefill(f, r).giftItems![0];
  return estateItemSchema.parse(item) as EstateItem; // ⑫ strip 방지까지 함께 고정
}

function wizard(items: EstateItem[], giftDate = "2019-06-01"): GiftTaxInput {
  return {
    giftDate,
    donor: "father",
    donorRelation: "lineal_ascendant_adult",
    giftItems: items,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput;
}

const other = { id: "cash", category: "cash", name: "현금", marketValue: 100_000_000 } as unknown as EstateItem;
const stale = {
  id: "x",
  category: "other",
  name: "초과배당",
  marketValue: 400_000_000,
  excessDividendIncomeTaxCredit: { amount: 134_600_000, basis: { deemedGiftValue: 400_000_000 } },
} as unknown as EstateItem;
const warned = (r: { warnings: string[] }, s: string) => r.warnings.some((w) => w.includes(s));

describe("구법 초과배당 소득세 상당액 — 이관 → 증여세 산출세액 공제", () => {
  it("이관 항목이 소득세 상당액을 싣고 스키마를 통과한다", () => {
    expect(prefillItem("2019-06-01").excessDividendIncomeTaxCredit).toEqual({
      amount: 4_164_600_000,
      basis: { deemedGiftValue: 10_000_000_000 },
    });
  });

  it("2021.1.1. 이후 배당은 싣지 않는다 (과세표준에서 이미 차감)", () => {
    expect(prefillItem("2021-01-01").excessDividendIncomeTaxCredit).toBeUndefined();
  });

  it("산출 45억1,500만 − 소득세 41억6,460만 → §69 3% 후 결정세액 339,888,000", () => {
    const r = calcGiftTax(wizard([prefillItem("2019-06-01")]));
    expect(r.computedTax).toBe(4_515_000_000);
    expect(r.creditDetail.excessDividendIncomeTaxCredit).toBe(4_164_600_000);
    expect(r.creditDetail.filingCreditBase).toBe(350_400_000);
    expect(r.creditDetail.filingCredit).toBe(10_512_000);
    expect(r.totalTaxCredit).toBe(4_175_112_000);
    expect(r.finalTax).toBe(339_888_000);
  });

  it("신고서 항등식: 별지10호 ㊺·㊶·㊿ · 12행 산식 문구", () => {
    const r = calcGiftTax(wizard([prefillItem("2019-06-01")]));
    const row = (n: string) => r.besshi10Rows!.find((x) => x.number === n)!.amount;
    expect(row("㊺")).toBe(4_164_600_000);
    expect(row("㊶")).toBe(r.totalTaxCredit);
    expect(row("㊿")).toBe(row("㊳") - row("㊶"));
    const last = r.filingFormRows!.at(-1)!;
    expect(last.formula).toContain("초과배당 소득세 상당액");
  });

  it("다른 증여재산이 함께 있어도 공제한다 — 산출 45억6,500만 → 388,388,000", () => {
    const r = calcGiftTax(wizard([prefillItem("2019-06-01"), other]));
    expect(r.computedTax).toBe(4_565_000_000);
    expect(r.finalTax).toBe(388_388_000);
  });

  it("2-스트림(창업자금 특례 동반)에서도 일반 스트림 산출세액에서 공제한다", () => {
    const startup = { id: "s", category: "cash", name: "창업자금", marketValue: 1_000_000_000, isSpecialTreatmentAsset: true };
    const r = calcGiftTax({
      ...wizard([prefillItem("2019-06-01"), startup as unknown as EstateItem]),
      creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, startupInvestmentCompleted: true },
    } as unknown as GiftTaxInput);
    expect(r.specialStreamTax).toBeDefined(); // 2-스트림 경로 확인
    expect(r.creditDetail.excessDividendIncomeTaxCredit).toBe(4_164_600_000);
    expect(r.creditDetail.filingCreditBase).toBe(350_400_000);
  });

  it("증여가액을 바꾸면 적용하지 않고 알린다", () => {
    const r = calcGiftTax(wizard([{ ...prefillItem("2019-06-01"), marketValue: 9_000_000_000 }]));
    expect(r.creditDetail.excessDividendIncomeTaxCredit ?? 0).toBe(0);
    expect(warned(r, "증여재산가액이 증여의제 화면과 달라")).toBe(true);
  });

  it("증여일을 2021.1.1. 이후로 바꾸면 적용하지 않고 알린다", () => {
    const r = calcGiftTax(wizard([prefillItem("2019-06-01")], "2021-01-01"));
    expect(r.creditDetail.excessDividendIncomeTaxCredit ?? 0).toBe(0);
    expect(warned(r, "2021.1.1. 이후")).toBe(true);
  });

  it("산출세액 < 소득세 상당액 · 이 항목뿐 → 세액 0 + 과세 대상 아님 안내", () => {
    const r = calcGiftTax(wizard([stale]));
    expect(r.computedTax).toBe(60_000_000);
    expect(r.finalTax).toBe(0);
    expect(r.creditDetail.excessDividendIncomeTaxCredit).toBe(60_000_000);
    expect(warned(r, "과세 대상이 아닙니다")).toBe(true);
  });

  it("산출세액 < 소득세 상당액 · 다른 재산 동반 → 다른 재산 세액을 지우지 않는다", () => {
    const r = calcGiftTax(wizard([stale, { ...other, marketValue: 10_000_000 }]));
    expect(r.creditDetail.excessDividendIncomeTaxCredit ?? 0).toBe(0);
    expect(r.finalTax).toBeGreaterThan(0);
    expect(warned(r, "이 항목을 삭제")).toBe(true);
  });
});
