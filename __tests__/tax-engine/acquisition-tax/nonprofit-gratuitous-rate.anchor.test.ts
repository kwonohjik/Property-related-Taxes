/**
 * 지방세법 §11①2호 단서 — 「대통령령으로 정하는 비영리사업자의 취득은 1천분의 28로 한다」
 *
 * - 본문: 상속 외 무상취득(증여·기부) 1천분의 35.
 * - 단서: 시행령 §22 비영리사업자(종교·제사 단체·학교 등·사회복지법인·지특법 §22① 사회복지법인등·정당)는 1천분의 28.
 * - 모든 비영리법인이 §22에 해당하지는 않는다 → 취득자가 비영리법인이고 사용자가 해당을 선택한 경우만 적용
 *   (`isNonprofitBusinessOperatorInput`). 선택하지 않으면 본문 3.5%.
 * - 부담부증여는 무상분(§7⑫ 증여 부분)에 같은 표준세율을 쓴다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const GIFT_LAND: Partial<AcquisitionTaxInput> = {
  propertyType: "land",
  acquisitionCause: "gift",
  acquiredBy: "nonprofit",
  reportedPrice: 0,
  standardValue: 500_000_000,
  houseCountAfter: 0,
  isRegulatedArea: false,
  balancePaymentDate: "2026-11-01",
  giftRelation: "other",
};

function calc(input: Partial<AcquisitionTaxInput>) {
  return calcAcquisitionTax({ ...GIFT_LAND, ...input } as AcquisitionTaxInput);
}

describe("§11①2호 단서 — 비영리사업자 상속 외 무상취득 1천분의 28", () => {
  it("비영리법인 + 시행령 §22 해당 → 토지 증여 5억 × 2.8% = 14,000,000 · 근거 §11①2호 단서", () => {
    const r = calc({ isNonprofitBusinessOperator: true });
    expect(r.appliedRate).toBe(0.028);
    expect(r.acquisitionTax).toBe(14_000_000);
    // 지방교육세 = 과세표준 × (표준세율 − 2%) × 20% = 5억 × 0.8% × 20%
    expect(r.localEducationTax).toBe(800_000);
    expect(r.legalBasis).toContain(ACQUISITION.NONPROFIT_GRATUITOUS_RATE);
  });

  it("기부(donation)도 같은 단서 → 2.8%", () => {
    const r = calc({ acquisitionCause: "donation", isNonprofitBusinessOperator: true });
    expect(r.acquisitionTax).toBe(14_000_000);
  });

  it("비영리법인이라도 §22 해당을 선택하지 않으면 본문 3.5% = 17,500,000", () => {
    const r = calc({});
    expect(r.appliedRate).toBe(0.035);
    expect(r.legalBasis).not.toContain(ACQUISITION.NONPROFIT_GRATUITOUS_RATE);
    expect(r.acquisitionTax).toBe(17_500_000);
  });

  it("비영리법인이 아닌 취득자는 남은 선택값이 있어도 3.5%", () => {
    expect(calc({ acquiredBy: "individual", isNonprofitBusinessOperator: true }).acquisitionTax).toBe(17_500_000);
    expect(calc({ acquiredBy: "corporation", isNonprofitBusinessOperator: true }).acquisitionTax).toBe(17_500_000);
  });

  it("유상취득(매매)에는 단서가 없다 — 토지 4% 유지", () => {
    const r = calc({ acquisitionCause: "purchase", reportedPrice: 500_000_000, isNonprofitBusinessOperator: true });
    expect(r.appliedRate).toBe(0.04);
    expect(r.acquisitionTax).toBe(20_000_000);
  });

  it("주택 증여(비조정) — 2.8%", () => {
    const r = calc({ propertyType: "housing", houseCountAfter: 1, isNonprofitBusinessOperator: true });
    expect(r.appliedRate).toBe(0.028);
    expect(r.acquisitionTax).toBe(14_000_000);
  });

  it("부담부증여 토지 — 유상분 채무 2억 × 4% + 무상분 3억 × 2.8% = 16,400,000 (선택 안 하면 무상분 3.5%)", () => {
    const base = { acquisitionCause: "burdened_gift", encumbrance: 200_000_000 } as const;
    const np = calc({ ...base, isNonprofitBusinessOperator: true });
    expect(np.acquisitionTax).toBe(8_000_000 + 8_400_000);
    expect(np.burdenedGiftBreakdown?.gratuitousRate).toBe(0.028);
    expect(np.legalBasis).toContain(ACQUISITION.NONPROFIT_GRATUITOUS_RATE);
    const plain = calc({ ...base });
    expect(plain.acquisitionTax).toBe(8_000_000 + 10_500_000);
    expect(plain.legalBasis).not.toContain(ACQUISITION.NONPROFIT_GRATUITOUS_RATE);
  });
});

describe("화면 동기화 — ③ normalize · ④ API · ⑥ 사이드바", () => {
  const form: FormState = {
    ...INITIAL_FORM,
    propertyType: "land",
    acquisitionCause: "gift",
    acquiredBy: "nonprofit",
    isNonprofitBusinessOperator: true,
    standardValue: "500,000,000",
    reportedPrice: "500,000,000",
  };

  it("④ 비영리법인 + 선택 → body.isNonprofitBusinessOperator = true", () => {
    expect(buildAcquisitionTaxBody(form).isNonprofitBusinessOperator).toBe(true);
  });

  it("④ 다른 취득자로 바꾼 뒤 남은 선택값은 보내지 않는다", () => {
    expect(buildAcquisitionTaxBody({ ...form, acquiredBy: "corporation" }).isNonprofitBusinessOperator).toBeUndefined();
    expect(buildAcquisitionTaxBody({ ...form, isNonprofitBusinessOperator: false }).isNonprofitBusinessOperator).toBeUndefined();
  });

  it("③ normalize — 저장값 보존, 없으면 false", () => {
    expect(normalizeAcquisitionForm({ acquiredBy: "nonprofit", isNonprofitBusinessOperator: true }).isNonprofitBusinessOperator).toBe(true);
    expect(normalizeAcquisitionForm({ acquiredBy: "nonprofit" }).isNonprofitBusinessOperator).toBe(false);
  });

  it("⑥ 사이드바 비주택 예상 세율 — 선택 시 2.8%, 아니면 3.5%", () => {
    expect(computeAcquisitionSummary(form).estimatedBaseRate).toBe("2.8%");
    expect(computeAcquisitionSummary({ ...form, isNonprofitBusinessOperator: false }).estimatedBaseRate).toBe("3.5%");
  });
});
