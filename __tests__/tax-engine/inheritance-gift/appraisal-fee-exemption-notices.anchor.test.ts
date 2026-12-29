/**
 * 결과 「주의 사항」(화면·PDF)에 닿지 않던 엔진 안내 2종 (2026-12-18)
 *
 * | # | 주장 |
 * |---|---|
 * | AF-1 | 상속: §20의3④ 입증서류 안내(공제 > 0)가 result.warnings에 있고 화면·PDF 「주의 사항」 목록에 남는다 |
 * | AF-2 | 상속: 1호만 입력·감정가 자산 없음 → §20의3② 안내만(공제 0이라 ④ 없음) |
 * | AF-3 | 증여: 일반(감정가 아님) + 명의신탁(감정가) · 1호 300만 → 합산배제가 1호를 공제하므로 ② 안내 없음 · ④ 한 번 |
 * | AF-4 | 증여: 명의신탁만 · 2호 800만 → 합산배제 스트림 공제분도 ④ 안내(종전에는 결과에 실리지 않았다) |
 * | AF-5 | 증여: 1호만 · 감정가 자산 없음 → ② 한 번 · ④ 없음 |
 * | AF-6 | 증여: 수수료 없음 → 두 안내 모두 없음 |
 * | EX-1 | 증여: 장애인 신탁 6억 → 5억 초과·§52의2④ 해지 과세 경고, 생활비 riskNote가 result.warnings에 있다 |
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  appraisalFeeNotAppraisedNotice,
  appraisalFeeProofNotice,
  SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE,
} from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
import type {
  AppraisalFeeInput,
  EstateItem,
  GiftTaxInput,
  Heir,
  InheritanceTaxInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const count = (ws: string[], w: string) => ws.filter((x) => x === w).length;

// ── 상속 ──
const DEATH = "2024-03-01";
const CHILD: Heir = { id: "c1", relation: "child", name: "장남", birthDate: "1980-01-01", isHeir: true } as Heir;
const inh = (items: EstateItem[], fee: AppraisalFeeInput) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, heirs: [CHILD],
    preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [CHILD], deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
    appraisalFee: fee,
  } as InheritanceTaxInput);
const LAND_APPR = { id: "l", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisedValue: 2_000_000_000 } as EstateItem;
const LAND_MV = { id: "l", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000 } as EstateItem;

const INH_NOT = appraisalFeeNotAppraisedNotice("inheritance");
const INH_PROOF = appraisalFeeProofNotice("inheritance");

describe("AF 상속", () => {
  it("AF-1 감정가 토지 · 1호 300만 → 공제 300만 · ④ 안내가 「주의 사항」에 남는다", () => {
    const r = inh([LAND_APPR], { realEstateAppraisalFee: 3_000_000 });
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(count(r.warnings, INH_PROOF)).toBe(1);
    expect(inheritanceResidualWarnings(r)).toContain(INH_PROOF);
    expect(r.warnings).not.toContain(INH_NOT);
  });

  it("AF-2 감정가 자산 없음 · 1호만 → ② 안내만", () => {
    const r = inh([LAND_MV], { realEstateAppraisalFee: 3_000_000 });
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(inheritanceResidualWarnings(r)).toContain(INH_NOT);
    expect(r.warnings).not.toContain(INH_PROOF);
  });
});

// ── 증여 ── (픽스처는 gift-appraisal-fee-23-once.anchor.test.ts와 같다)
const gift = (items: unknown[], fee?: AppraisalFeeInput, extra: Partial<GiftTaxInput> = {}) =>
  calcGiftTax({
    giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
    ...(fee ? { appraisalFee: fee } : {}),
    ...extra,
  } as unknown as GiftTaxInput);
const ORD = { id: "n", category: "other", name: "일반", marketValue: 800_000_000 };
const NOM = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };
const NOM_APPR = { ...NOM, valuationMethod: "appraisal", appraisedValue: 300_000_000 };

const GIFT_NOT = appraisalFeeNotAppraisedNotice("gift");
const GIFT_PROOF = appraisalFeeProofNotice("gift");

describe("AF 증여 — 두 스트림을 합쳐 한 번", () => {
  it("AF-3 일반(감정가 아님) + 명의신탁(감정가) · 1호 300만 → ② 없음 · ④ 한 번", () => {
    const r = gift([ORD, NOM_APPR], { realEstateAppraisalFee: 3_000_000 });
    // 합산배제 스트림이 1호를 실제로 공제한다(픽스처 확인)
    const excl = (r.aggregationExcludedDetail?.breakdown ?? []).filter((b) => b.label.includes("감정평가")).map((b) => b.amount);
    expect(excl).toEqual([-3_000_000]);
    expect(r.warnings).not.toContain(GIFT_NOT);
    expect(count(r.warnings, GIFT_PROOF)).toBe(1);
  });

  it("AF-4 명의신탁만 · 2호 800만 → 합산배제 공제분에도 ④ 안내", () => {
    const r = gift([NOM], { unlistedStockAppraisalFees: [8_000_000] });
    expect(count(r.warnings, GIFT_PROOF)).toBe(1);
    expect(giftResultWarnings(r)).toContain(GIFT_PROOF);
  });

  it("AF-5 1호만 · 감정가 자산 없음 → ② 한 번 · ④ 없음", () => {
    const r = gift([ORD, NOM], { realEstateAppraisalFee: 3_000_000 });
    expect(count(r.warnings, GIFT_NOT)).toBe(1);
    expect(r.warnings).not.toContain(GIFT_PROOF);
  });

  it("AF-6 수수료 없음 → 안내 없음", () => {
    const r = gift([ORD, NOM]);
    expect(r.warnings).not.toContain(GIFT_NOT);
    expect(r.warnings).not.toContain(GIFT_PROOF);
  });
});

describe("EX 증여 비과세 항목 경고", () => {
  it("EX-1 장애인 신탁 6억 · 생활비 1천만 → 항목 경고가 result.warnings에", () => {
    const r = gift([{ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }], undefined, {
      exemptions: [
        { ruleId: "gift_disabled_trust", claimedAmount: 600_000_000 },
        { ruleId: "gift_living_cost", claimedAmount: 10_000_000 },
      ],
    } as Partial<GiftTaxInput>);
    expect(r.exemptAmount).toBe(510_000_000);
    const ws = giftResultWarnings(r);
    expect(ws).toContain("장애인 신탁 한도(5억) 초과 100,000,000원은 일반 증여세 과세");
    expect(ws.some((w) => w.startsWith("신탁 해지 시 잔존 원금 즉시 증여세 과세"))).toBe(true);
    expect(ws).toContain("받은 돈을 예금·주식 등 재산 증식에 사용 시 즉시 과세 전환");
  });
});

describe("2-스트림(조특법 특례) 경로도 같다", () => {
  const special = (fee?: AppraisalFeeInput, exemptions?: unknown[]) =>
    gift(
      [
        { id: "cash", category: "cash", name: "현금", marketValue: 300_000_000, isSpecialTreatmentAsset: false },
        { id: "fund", category: "cash", name: "창업자금", marketValue: 500_000_000, isSpecialTreatmentAsset: true },
      ],
      fee,
      {
        creditInput: { isFiledOnTime: false, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
        ...(exemptions ? { exemptions } : {}),
      } as Partial<GiftTaxInput>,
    );

  it("TS-1 2호 800만 → ④ 한 번 · 1호만(감정가 없음) → ② 한 번", () => {
    expect(count(special({ unlistedStockAppraisalFees: [8_000_000] }).warnings, GIFT_PROOF)).toBe(1);
    expect(count(special({ realEstateAppraisalFee: 3_000_000 }).warnings, GIFT_NOT)).toBe(1);
  });

  it("TS-2 장애인 신탁 해지 과세 경고", () => {
    const r = special(undefined, [{ ruleId: "gift_disabled_trust", claimedAmount: 100_000_000 }]);
    expect(r.warnings.some((w) => w.startsWith("신탁 해지 시 잔존 원금 즉시 증여세 과세"))).toBe(true);
  });

  const LAND_APPR_SP = { id: "land", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisedValue: 1_000_000_000, isSpecialTreatmentAsset: true };
  const startup = (doneeAge: number) =>
    gift([LAND_APPR_SP], { realEstateAppraisalFee: 3_000_000 }, {
      creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: doneeAge, specialTreatmentDonorAge: 65 },
    } as Partial<GiftTaxInput>);

  it("TS-3 특례 미적격(수증자 15세) → 감정가 토지가 일반 과세되므로 1호 공제 · 특례 없이 계산한 것과 같다", () => {
    const plain = gift([{ ...LAND_APPR_SP, isSpecialTreatmentAsset: undefined }], { realEstateAppraisalFee: 3_000_000 });
    expect(plain.appraisalFeeDeduction).toBe(3_000_000);
    const r = startup(15);
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    // 손계산: (10억 − 5천만 − 300만) = 9.47억 × 30% − 6천만 = 224,100,000 − 3% 6,723,000 = 217,377,000
    expect(plain.finalTax).toBe(217_377_000);
    expect(r.finalTax).toBe(217_377_000);
    expect(r.warnings).not.toContain(GIFT_NOT);
    expect(count(r.warnings, GIFT_PROOF)).toBe(1);
  });

  it("TS-4 감정가 자산이 적격 특례 스트림에만 → 특례 과세표준에서 1호를 뺀다(2026-12-18 사용자 결정 A) · ② 없음 · ④ 한 번", () => {
    const r = startup(30);
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.specialStreamAppraisalFee).toBe(3_000_000);
    expect(r.warnings).not.toContain(GIFT_NOT);
    expect(r.warnings).not.toContain(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
    expect(count(r.warnings, GIFT_PROOF)).toBe(1);
  });
});

describe("근거 표기", () => {
  it("CT-1 증여 안내는 §46의2 준용으로, 상속 안내는 §20의3으로 인용한다", () => {
    expect(GIFT_NOT).toContain("상증령 §46의2에 따라 준용하는 상증령 §20의3②");
    expect(GIFT_PROOF).toContain("상증령 §46의2에 따라 준용하는 상증령 §20의3④");
    expect(INH_NOT).toContain("(상증령 §20의3②)");
    expect(INH_PROOF).not.toContain("§46의2");
  });
});
