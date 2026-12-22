/**
 * 취득세 PDF — 지식산업센터 §58의2 · 창업중소기업 §58의3 · 공장 지방 이전 §80 감면 상세
 * 화면 결과 카드(`BusinessReductionDetailCards`)와 같은 정보가 PDF에 실린다. 화면 폼 → ④ 변환 → 엔진 실측 결과를 그대로 넣고 구조 순회로 문구를 확인한다.
 */
import { describe, it, expect } from "vitest";
import type { ReactNode, ReactElement } from "react";
import { isValidElement } from "react";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { AcquisitionReductionDetailsPdf } from "@/lib/pdf/sections/acquisition-reduction-details-section";
import { replBuy } from "../tax-engine/_helpers/replacement";
import { fr } from "../tax-engine/acquisition-tax/business-fixtures";
import { KnowledgeCenterDetailCard } from "@/components/calc/results/acquisition/BusinessReductionDetailCards";

function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (typeof el.type === "function") return texts((el.type as (p: unknown) => ReactNode)(el.props));
    return texts(el.props.children as ReactNode);
  }
  return [];
}
const pdfText = (r: unknown) => texts(<AcquisitionReductionDetailsPdf r={r as never} />).join("\n");
const engineOf = (f: FormState) => {
  const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
  expect(parsed.success).toBe(true);
  return calcAcquisitionTax((parsed.success ? parsed.data : {}) as unknown as AcquisitionTaxInput);
};

const building = (p: Partial<FormState>): FormState => ({
  ...INITIAL_FORM, propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15", ...p,
});
const land = (p: Partial<FormState>): FormState => ({
  ...INITIAL_FORM, propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "1200000000", balancePaymentDate: "2026-12-15", ...p,
});
const FR: Partial<FormState> = {
  isFactoryRelocReduction: true, factoryRelocFromMajorCity: true, factoryRelocToOutsideCongestion: "yes", factoryRelocMovedAfter2022: true,
  factoryRelocIndustryScale: true, factoryRelocOldOperationStartDate: "2015-03-01", factoryRelocOldOperationStopDate: "2026-12-01", factoryRelocOldLeased: "no",
  factoryRelocNewBusinessStartDate: "2027-01-10", factoryRelocOldClosedDate: "2027-03-31", factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: "2027-02-01",
  factoryRelocExceeds: "no", minTaxSameOwnerPriorTax: "0",
};

describe("지식산업센터 §58의2", () => {
  it("설립자 · 강릉 · 10억 — 경로 · 감면율 · 감면 취득세 9,800,000 · 근거", () => {
    const r = engineOf(building({
      isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: "51150",
    }));
    const d = r.knowledgeCenterDetail!;
    expect(d.isEligible).toBe(true);
    const t = pdfText(r);
    expect(t).toContain("지식산업센터 감면 (지특법 §58의2)");
    expect(t).toContain("경로: 설립자(§58의2①)");
    expect(t).toContain("취득세 감면율(지방교육세 연동)");
    expect(t).toContain("감면 취득세");
    expect(t).toContain("9,800,000");
    expect(t).toContain(`근거: ${d.legalBasis.join(" · ")}`);
  });
});

describe("AF-13(b) 설립자 경로 라벨 — 토지 매입(Q-8)에도 「신축·증축하여 취득」이라 쓰지 않는다", () => {
  const KC: Partial<FormState> = { isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: "51150" };
  it("PDF · 화면 결과 카드 — 토지 매입 설립자", () => {
    const r = engineOf(land(KC));
    expect(r.knowledgeCenterDetail?.path).toBe("founder");
    const t = pdfText(r);
    expect(t).toContain("경로: 설립자(§58의2①) — 신축·증축 또는 건축할 토지 매매");
    expect(t).not.toContain("신축·증축하여 취득");
    const card = texts(<KnowledgeCenterDetailCard detail={r.knowledgeCenterDetail!} />).join("");
    expect(card).toContain("설립자(§58의2①) — 신축·증축 또는 건축할 토지 매매");
    expect(card).not.toContain("신축·증축하여 취득");
  });
});

describe("창업중소기업 §58의3", () => {
  it("청년 · 75% — 취득 기간 만료일 2027-03-01 · 감면 취득세 21,000,000", () => {
    const r = engineOf(building({
      isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: "yes", startupOutsideCongestion: "yes",
      startupIndustry: "manufacturing", startupIndustryExcluded: "no", startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true, startupDirectUseWhole: true,
    }));
    const t = pdfText(r);
    expect(t).toContain("창업중소기업 감면 (지특법 §58의3)");
    expect(t).toContain("2027-03-01");
    expect(t).toContain("21,000,000");
  });
  it("청년 아님 — 4년 지나 불성립: 사유가 실린다", () => {
    const r = engineOf(building({
      isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: "no", startupOutsideCongestion: "yes",
      startupIndustry: "manufacturing", startupIndustryExcluded: "no", startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true, startupDirectUseWhole: true,
    }));
    const t = pdfText(r);
    expect(r.startupDetail!.isEligible).toBe(false);
    for (const x of r.startupDetail!.ineligibleReasons) expect(t).toContain(`• ${x}`);
  });
});

describe("공장 지방 이전 §80", () => {
  it("초과액 없음 — 감면(면제) 취득세 40,800,000", () => {
    const r = engineOf(land(FR));
    const t = pdfText(r);
    expect(t).toContain("공장 지방 이전 감면 (지특법 §80)");
    expect(t).toContain("감면(면제) 취득세");
    expect(t).toContain("40,800,000");
  });
  it("초과액 있음 — 초과액 · 초과액 세액 줄 · 감면 36,720,000", () => {
    const r = engineOf(land({
      ...FR, factoryRelocExceeds: "yes", factoryRelocValueBasis: "actual_price",
      factoryRelocOldTotal: "1,800,000,000", factoryRelocNewLandTotal: "1,200,000,000", factoryRelocNewBuildingTotal: "800,000,000",
    }));
    const t = pdfText(r);
    expect(t).toContain("초과액에 부과하는 취득세(면제하지 않음)");
    expect(t).toContain("4,800,000");
    expect(t).toContain("36,720,000");
  });
  it("AF-05 §73 뒤 순차 적용 + 초과액 3억 — 줄어드는 교육세·6호는 실제 반영액 1,360,000·680,000(상한 전 2,380,000·1,190,000 아님)", () => {
    const r = replBuy(1_000_000_000, 600_000_000, "2026-12-15", {
      propertyType: "land", acquiredBy: "corporation", areaSqm: undefined, replacementBasisDate: "2025-12-20", replacementContractDate: "2026-11-01",
      ...fr({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 700_000_000, factoryRelocNewLandTotal: 1_000_000_000, factoryRelocNewBuildingTotal: 0 }),
    });
    expect(r.stackedReduction?.localEducationTaxReduction).toBe(1_360_000);
    const t = pdfText(r);
    expect(t).toContain("1,360,000");
    expect(t).toContain("680,000");
    expect(t).not.toContain("2,380,000");
    expect(t).not.toContain("1,190,000");
  });
  it("조업 3개월 — 불성립 사유 · 감면 줄 없음", () => {
    const r = engineOf(land({ ...FR, factoryRelocOldOperationStartDate: "2026-09-01" }));
    const t = pdfText(r);
    expect(r.factoryRelocDetail!.isEligible).toBe(false);
    for (const x of r.factoryRelocDetail!.ineligibleReasons) expect(t).toContain(`• ${x}`);
    expect(t).not.toContain("감면(면제) 취득세");
  });
});
