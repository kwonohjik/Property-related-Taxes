/**
 * 국가유공자 대부금(§29①)·천재지변(§92) anchor 공용 팩토리 (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §8)
 * 기본 = 개인 · 비조정 · 1주택 · 비수도권 · 취득 2026-06-01.
 */
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

export type Res = ReturnType<typeof calcAcquisitionTax>;
const B = { acquiredBy: "individual", houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: false, balancePaymentDate: "2026-06-01" };

/** 매매 계열(주택·건물·토지) — 감면 입력은 x로 */
export const buy = (propertyType: string, price: number, x: Partial<AcquisitionTaxInput> = {}): Res =>
  calcAcquisitionTax({ ...B, propertyType, acquisitionCause: "purchase", reportedPrice: price, ...x } as AcquisitionTaxInput);

/** 건물 신축(공사비) */
export const build = (cost: number, x: Partial<AcquisitionTaxInput> = {}): Res =>
  calcAcquisitionTax({ ...B, propertyType: "building", acquisitionCause: "new_construction", reportedPrice: 0, constructionCost: cost, balancePaymentDate: undefined, usageApprovalDate: "2026-06-01", ...x } as AcquisitionTaxInput);

/** 상속(시가표준액) */
export const inherit = (propertyType: string, standardValue: number, x: Partial<AcquisitionTaxInput> = {}): Res =>
  calcAcquisitionTax({ ...B, propertyType, acquisitionCause: "inheritance", reportedPrice: 0, standardValue, ...x } as AcquisitionTaxInput);

export const vet = { isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20" } as const;
export const cal = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: 100, calamityNewFloorArea: 100, ...x,
});
export const base4 = (r: Res) => [r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax, r.totalTax];
/** 감면 후 본세/6호/교육세 = 감면 전 − 감면 (6호는 감면분 농특세 가산 전) */
export const after3 = (r: Res) => [
  r.acquisitionTax - r.reductionAmount,
  r.ruralSpecialTax - (r.ruralSpecialTaxReduction ?? 0),
  r.localEducationTax - (r.localEducationTaxReduction ?? 0),
];
