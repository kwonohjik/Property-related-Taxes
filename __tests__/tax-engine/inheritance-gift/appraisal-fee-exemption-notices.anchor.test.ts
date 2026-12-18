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
  APPRAISAL_FEE_NOT_APPRAISED_NOTICE,
  APPRAISAL_FEE_PROOF_NOTICE,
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
const LAND_APPR = { id: "l", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisalValue: 2_000_000_000 } as EstateItem;
const LAND_MV = { id: "l", category: "real_estate_land", name: "토지", marketValue: 2_000_000_000 } as EstateItem;

describe("AF 상속", () => {
  it("AF-1 감정가 토지 · 1호 300만 → 공제 300만 · ④ 안내가 「주의 사항」에 남는다", () => {
    const r = inh([LAND_APPR], { realEstateAppraisalFee: 3_000_000 });
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(count(r.warnings, APPRAISAL_FEE_PROOF_NOTICE)).toBe(1);
    expect(inheritanceResidualWarnings(r)).toContain(APPRAISAL_FEE_PROOF_NOTICE);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_NOT_APPRAISED_NOTICE);
  });

  it("AF-2 감정가 자산 없음 · 1호만 → ② 안내만", () => {
    const r = inh([LAND_MV], { realEstateAppraisalFee: 3_000_000 });
    expect(r.appraisalFeeDeduction ?? 0).toBe(0);
    expect(inheritanceResidualWarnings(r)).toContain(APPRAISAL_FEE_NOT_APPRAISED_NOTICE);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_PROOF_NOTICE);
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
const NOM_APPR = { ...NOM, valuationMethod: "appraisal", appraisalValue: 300_000_000 };

describe("AF 증여 — 두 스트림을 합쳐 한 번", () => {
  it("AF-3 일반(감정가 아님) + 명의신탁(감정가) · 1호 300만 → ② 없음 · ④ 한 번", () => {
    const r = gift([ORD, NOM_APPR], { realEstateAppraisalFee: 3_000_000 });
    // 합산배제 스트림이 1호를 실제로 공제한다(픽스처 확인)
    const excl = (r.aggregationExcludedDetail?.breakdown ?? []).filter((b) => b.label.includes("감정평가")).map((b) => b.amount);
    expect(excl).toEqual([-3_000_000]);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_NOT_APPRAISED_NOTICE);
    expect(count(r.warnings, APPRAISAL_FEE_PROOF_NOTICE)).toBe(1);
  });

  it("AF-4 명의신탁만 · 2호 800만 → 합산배제 공제분에도 ④ 안내", () => {
    const r = gift([NOM], { unlistedStockAppraisalFee: 8_000_000 });
    expect(count(r.warnings, APPRAISAL_FEE_PROOF_NOTICE)).toBe(1);
    expect(giftResultWarnings(r)).toContain(APPRAISAL_FEE_PROOF_NOTICE);
  });

  it("AF-5 1호만 · 감정가 자산 없음 → ② 한 번 · ④ 없음", () => {
    const r = gift([ORD, NOM], { realEstateAppraisalFee: 3_000_000 });
    expect(count(r.warnings, APPRAISAL_FEE_NOT_APPRAISED_NOTICE)).toBe(1);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_PROOF_NOTICE);
  });

  it("AF-6 수수료 없음 → 안내 없음", () => {
    const r = gift([ORD, NOM]);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_NOT_APPRAISED_NOTICE);
    expect(r.warnings).not.toContain(APPRAISAL_FEE_PROOF_NOTICE);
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
    expect(count(special({ unlistedStockAppraisalFee: 8_000_000 }).warnings, APPRAISAL_FEE_PROOF_NOTICE)).toBe(1);
    expect(count(special({ realEstateAppraisalFee: 3_000_000 }).warnings, APPRAISAL_FEE_NOT_APPRAISED_NOTICE)).toBe(1);
  });

  it("TS-2 장애인 신탁 해지 과세 경고", () => {
    const r = special(undefined, [{ ruleId: "gift_disabled_trust", claimedAmount: 100_000_000 }]);
    expect(r.warnings.some((w) => w.startsWith("신탁 해지 시 잔존 원금 즉시 증여세 과세"))).toBe(true);
  });
});
