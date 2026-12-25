/**
 * Anchor — 상속세 분납·연부연납·물납 기준과 신고불성실가산세 기준에서 §74 문화유산 징수유예를 뺀다
 * (RO2612 확인 필요 5 · 사용자 결정 5-1 B · 5-2 포함, 2026-12-09)
 *
 * 법령(KoreanLaw MCP 현행 2026.1.2. 시행본 실독):
 *   - 상증법 §70① 「각 산출세액에서 다음 각 호의 어느 하나에 규정된 금액을 뺀 금액을 … 납부하여야 한다.
 *     1. 제69조제1항제1호 및 제2호에 규정된 금액 … 6. 제73조에 따라 물납을 신청한 금액」
 *   - 상증법 §69①1호 「제74조에 따라 징수를 유예받은 금액」
 *   - 상증법 §70② 「제1항에 따라 납부할 금액이 1천만원을 초과하는 경우에는 … 그 납부할 금액의 일부를 … 분할납부」
 *   - §71①·§73①2·3호 「상속세 납부세액」은 정의가 없다 — 재산상속46014-1877 「실제납부할 상속세액」과
 *     §74① 「징수를 유예한다」로 같은 기준을 쓴다(확인 필요).
 *   - 신고불성실가산세 기준(국세기본법 §47의2①·§47의3①) — 사용자 결정 5-1 B: 결정세액 − 징수유예(0 하한) + ㊱.
 *     직접 해석례 없음 — 확인 필요 경고.
 *
 * 사례(자녀 단독, 상속개시 2026-06-01, 신고기한 2026-12-31):
 *   A 국가지정 보호구역 토지 20억(100% 문화유산) · B 일반 토지 10억 + 국가지정 10억(50%)
 *   C 일반 토지 20억(징수유예 없음 — 불변) · D = B + 금융 1억
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { inheritancePayableBaseTax } from "@/lib/calc/inheritance-split-payment";
import { inheritanceSplitPaymentFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { inheritancePaymentInKindFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { validateInheritanceSplitPaymentLimit } from "@/lib/calc/inheritance-validate";
import { validateInheritanceSplitPaymentForResult } from "@/lib/calc/inheritance-validate";
import { calcInstallmentSchedule } from "@/lib/tax-engine/credits/installment-schedule";
import { isInstallmentEligible } from "@/lib/tax-engine/credits/installment-schedule";
import { calcPaymentInKindAssessment } from "@/lib/tax-engine/credits/payment-in-kind";
import { derivePaymentInKindAssets } from "@/lib/tax-engine/credits/payment-in-kind";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const land = (id: string, amt: number, type?: EstateItem["culturalHeritageType"]) =>
  ({
    id, category: "real_estate_land", name: id, marketValue: amt, heirAllocations: [{ heirId: "c1", amount: amt }],
    ...(type ? { culturalHeritageType: type } : {}),
  }) as EstateItem;
const cash = (id: string, amt: number) =>
  ({ id, category: "financial", name: id, marketValue: amt, heirAllocations: [{ heirId: "c1", amount: amt }] }) as EstateItem;

const A_ITEMS = [land("h", 2_000_000_000, "designated")];
const B_ITEMS = [land("g", 1_000_000_000), land("h", 1_000_000_000, "designated")];
const C_ITEMS = [land("g", 2_000_000_000)];
const D_ITEMS = [...B_ITEMS, cash("f", 100_000_000)];

function run(items: EstateItem[], fp?: InheritanceTaxInput["filingPenalty"]): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs: [CHILD], deductionInput: { heirs: [CHILD], deathDate: DEATH },
    creditInput: { isFiledOnTime: fp ? fp.filingStatus === "on_time" : true }, ...(fp ? { filingPenalty: fp } : {}),
  } as InheritanceTaxInput);
}
const SPLIT = { installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", deathDate: DEATH, decedentType: "resident" as const, foreignAddressHeir: undefined };
const f9 = (r: InheritanceTaxResult) => buildFilingForm9Data(r, [CHILD], DEATH).values ?? {};
const schedule = (base: number) =>
  calcInstallmentSchedule({
    finalTax: base, eventDate: parseISO(DEATH), filingDeadline: parseISO("2026-12-31"), requestedYears: 10,
    futureSurchargeRate: 0.031, today: parseISO("2026-12-09"),
  });
const pik = (r: InheritanceTaxResult, items: EstateItem[]) =>
  calcPaymentInKindAssessment({
    finalTax: inheritancePayableBaseTax(r), grossEstateValue: r.grossEstateValue, exemptAmount: r.exemptAmount,
    priorGiftToHeirTotal: r.priorGiftToHeirTotal ?? 0, taxableEstateValue: r.taxableEstateValue,
    assets: derivePaymentInKindAssets(items, r, 0),
  });
const PIK_ON = {
  paymentInKindEnabled: true, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false,
  deathDate: DEATH, decedentType: "resident" as const, foreignAddressHeir: undefined,
};

describe("A 100% 문화유산 — 납부할 세액 0이라 분납·연부연납·물납 모두 없음", () => {
  const r = run(A_ITEMS);
  it("결정세액·징수유예 echo는 그대로 (finalTax 438,000,000 = 징수유예)", () => {
    expect(r.finalTax).toBe(438_000_000);
    expect(r.culturalHeritageDeferredTax).toBe(438_000_000);
    expect(inheritancePayableBaseTax(r)).toBe(0);
  });
  it("㊹ 분납 없음 · 연부연납 부적격 · 물납 부적격(㊸ 없음)", () => {
    expect(inheritanceSplitPaymentFilingAmount(inheritancePayableBaseTax(r), SPLIT)).toBeUndefined();
    expect(isInstallmentEligible(inheritancePayableBaseTax(r))).toBe(false);
    expect(pik(r, A_ITEMS).eligible).toBe(false);
    expect(inheritancePaymentInKindFilingAmount(r, A_ITEMS, PIK_ON)).toBeUndefined();
  });
});

describe("B 50% 문화유산 — 기준 = 결정세액 − 징수유예 = ㊲ = ㊶", () => {
  const r = run(B_ITEMS);
  const base = inheritancePayableBaseTax(r);
  it("기준 211,897,594 = ㊲ = ㊶", () => {
    expect(r.finalTax).toBe(431_446_466);
    expect(r.culturalHeritageDeferredTax).toBe(219_548_872);
    expect(base).toBe(211_897_594);
    expect(f9(r)["㊶"]).toBe(base);
  });
  it("㊹ 105,948,797 (종전 결정세액 기준 215,723,233)", () => {
    expect(inheritanceSplitPaymentFilingAmount(base, SPLIT)).toBe(105_948_797);
  });
  it("연부연납 대상 192,634,100 · 가산금 32,844,060 (종전 392,224,000 · 66,874,140)", () => {
    const s = schedule(base);
    expect(s.deferredTotal).toBe(192_634_100);
    expect(s.totalSurcharge).toBe(32_844_060);
  });
  it("물납 허용한도 211,897,594 (종전 431,446,466) — ㊸ = 같은 값", () => {
    expect(pik(r, B_ITEMS).allowedLimit).toBe(211_897_594);
    expect(inheritancePaymentInKindFilingAmount(r, B_ITEMS, PIK_ON)).toBe(211_897_594);
  });
});

describe("C 징수유예 없음 — 전부 불변", () => {
  const r = run(C_ITEMS);
  it("㊹ 212,430,000 · 연부연납 대상 386,236,300 · 물납 한도 424,860,000", () => {
    expect(inheritancePayableBaseTax(r)).toBe(r.finalTax);
    expect(r.finalTax).toBe(424_860_000);
    expect(inheritanceSplitPaymentFilingAmount(inheritancePayableBaseTax(r), SPLIT)).toBe(212_430_000);
    expect(schedule(inheritancePayableBaseTax(r)).deferredTotal).toBe(386_236_300);
    expect(pik(r, C_ITEMS).allowedLimit).toBe(424_860_000);
  });
});

describe("D 물납 + 분납 동시 — §70①6호 물납 신청액을 분납 기준에서 뺀다 (㊸ + ㊹ ≤ ㊶)", () => {
  const r = run(D_ITEMS);
  it("㊸ 142,342,578 · ㊹ = (242,342,578 − 142,342,578) × 50% = 50,000,000", () => {
    const b41 = f9(r)["㊶"] as number;
    expect(b41).toBe(242_342_578);
    const b43 = inheritancePaymentInKindFilingAmount(r, D_ITEMS, PIK_ON)!;
    expect(b43).toBe(142_342_578);
    const b44 = inheritanceSplitPaymentFilingAmount(inheritancePayableBaseTax(r, { paymentInKindRequested: b43 }), SPLIT)!;
    expect(b44).toBe(50_000_000);
    expect(b43 + b44).toBeLessThanOrEqual(b41);
  });
  it("물납 OFF면 ㊸ 없음 · ㊹ 121,171,289", () => {
    expect(inheritancePaymentInKindFilingAmount(r, D_ITEMS, { ...PIK_ON, paymentInKindEnabled: false })).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(inheritancePayableBaseTax(r), SPLIT)).toBe(121_171_289);
  });
});

describe("⑧ 분납 희망액 한도 — 징수유예를 뺀 납부할 세액 기준", () => {
  const r = run(B_ITEMS);
  it("150,000,000 차단(종전 통과) · 문구에 「결정세액 − 문화유산 징수유예」", () => {
    const err = validateInheritanceSplitPaymentLimit(r, { ...SPLIT, splitPaymentAmount: "150000000" });
    expect(err).not.toBeNull();
    expect(err).toContain("납부할 세액 211,897,594원(결정세액 − 문화유산 징수유예) 기준 한도");
  });
  it("한도 105,948,797은 통과 · 빈칸 통과", () => {
    expect(validateInheritanceSplitPaymentLimit(r, { ...SPLIT, splitPaymentAmount: "105948797" })).toBeNull();
    expect(validateInheritanceSplitPaymentLimit(r, SPLIT)).toBeNull();
  });
  it("물납 신청액이 있으면 그만큼 한도가 줄고 문구에 「물납 신청액」", () => {
    const rd = run(D_ITEMS);
    const err = validateInheritanceSplitPaymentLimit(rd, { ...SPLIT, splitPaymentAmount: "50000001" }, 142_342_578);
    expect(err).toContain("납부할 세액 100,000,000원(결정세액 − 문화유산 징수유예 − 물납 신청액) 기준 한도");
    expect(validateInheritanceSplitPaymentLimit(rd, { ...SPLIT, splitPaymentAmount: "50000000" }, 142_342_578)).toBeNull();
  });
  it("징수유예 없으면 종전 문구(결정세액 N원 기준 한도)", () => {
    const rc = run(C_ITEMS);
    expect(validateInheritanceSplitPaymentLimit(rc, { ...SPLIT, splitPaymentAmount: "300000000" })).toContain(
      "결정세액 424,860,000원 기준 한도",
    );
  });
});

describe("신고불성실가산세 기준 = 결정세액 − 징수유예(0 하한) + ㊱ (사용자 결정 5-1 B)", () => {
  it("A-무신고: ㊴ 0 · ㊶ 0 (종전 ㊴ 87,600,000) + 확인 필요 경고", () => {
    const r = run(A_ITEMS, { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"]);
    expect(r.finalTax).toBe(438_000_000);
    expect(r.underreportPenalty).toBe(0);
    expect(f9(r)["㊶"]).toBe(0);
    expect(r.warnings.some((w) => w.includes("징수유예") && w.includes("확인 필요"))).toBe(true);
  });
  it("B-무신고: ㊴ 43,690,225 · ㊶ 262,141,353 (종전 87,600,000 · 306,051,128)", () => {
    const r = run(B_ITEMS, { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"]);
    expect(r.underreportPenalty).toBe(43_690_225);
    expect(f9(r)["㊶"]).toBe(262_141_353);
    expect(r.totalPayableWithPenalty).toBe(r.finalTax + 43_690_225);
    expect(r.warnings.some((w) => w.includes("징수유예") && w.includes("확인 필요"))).toBe(true);
  });
  it("C-무신고: ㊴ 87,600,000 불변 · 징수유예 경고 없음", () => {
    const r = run(C_ITEMS, { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"]);
    expect(r.underreportPenalty).toBe(87_600_000);
    expect(r.warnings.some((w) => w.includes("징수유예"))).toBe(false);
  });
  it("B 기한 내 신고 — 당초 신고세액 = ㊲(211,897,594)이면 과소신고가산세 0 (종전 21,954,887)", () => {
    const r = run(B_ITEMS, { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 211_897_594 } as InheritanceTaxInput["filingPenalty"]);
    expect(r.underreportPenalty).toBe(0);
    expect(f9(r)["㊶"]).toBe(211_897_594);
  });
});

describe("⑧ 호출 조립(validateInheritanceSplitPaymentForResult) — 폼이 ㊸을 같은 헬퍼로 넘긴다", () => {
  const rd = run(D_ITEMS);
  it("D + 물납: 50,000,001 차단 · 50,000,000 통과", () => {
    const err = validateInheritanceSplitPaymentForResult(rd, { ...SPLIT, ...PIK_ON, splitPaymentAmount: "50000001" }, D_ITEMS);
    expect(err).toContain("납부할 세액 100,000,000원(결정세액 − 문화유산 징수유예 − 물납 신청액) 기준 한도");
    expect(validateInheritanceSplitPaymentForResult(rd, { ...SPLIT, ...PIK_ON, splitPaymentAmount: "50000000" }, D_ITEMS)).toBeNull();
  });
  it("짝: 물납 OFF면 한도 121,171,289 — 50,000,001 통과", () => {
    const off = { ...PIK_ON, paymentInKindEnabled: false };
    expect(validateInheritanceSplitPaymentForResult(rd, { ...SPLIT, ...off, splitPaymentAmount: "50000001" }, D_ITEMS)).toBeNull();
  });
});
