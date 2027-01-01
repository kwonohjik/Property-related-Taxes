/**
 * ⑫ 생애최초(지특법 §36의3) 요건 대조 — `acquisition-input.ts` superRefine이 부른다(800줄 정책).
 * ⑧(`lib/calc/acquisition-tax-validate.ts`)·엔진과 같은 술어(`acquisition-first-home-era.ts`).
 */
import {
  isOfficetelCheckApplicable,
  isSmallHouseCheckApplicable,
  officetelInputIssue,
  officetelInputIssueMessage,
  smallHouseIssueMessage,
  smallHouseRequirementIssue,
} from "@/lib/tax-engine/acquisition-first-home-era";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import { reductionWholeHouseValue, wholeHouseShare } from "@/lib/tax-engine/acquisition-reduction-whole-value";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

export function refineFirstHome(d: AcquisitionTaxInput, issue: (path: string[], message: string) => void): void {
  // 개인만 — 엔진은 법인·비영리의 생애최초를 불성립으로 계산한다(§36의3① 「본인 … 및 배우자」 · ⑧과 같은 술어).
  if (d.acquiredBy !== "individual" || d.isFirstHome !== true) return;
  const isSmallHouse = d.propertyType === "housing" && d.isSmallHouseFirstHome === true;
  const isOfficetel = d.propertyType === "building" && d.isOfficetelFirstHome === true;
  if (!isSmallHouse && !isOfficetel) return;
  // 엔진이 요건을 보는 경우만 — 엔진과 같은 §20 취득일(`acquisition-tax.ts` timingResult)
  const acquisitionDate = determineAcquisitionTiming({
    acquisitionCause: d.acquisitionCause,
    balancePaymentDate: d.balancePaymentDate || undefined,
    registrationDate: d.registrationDate || undefined,
    contractDate: d.contractDate || undefined,
    usageApprovalDate: d.usageApprovalDate || undefined,
    actualUsageDate: d.actualUsageDate || undefined,
    deemedAcquisitionDate: d.balancePaymentDate || undefined,
    installments: d.installments,
  }).acquisitionDate;
  const applicable = { acquisitionCause: d.acquisitionCause, acquisitionDate };
  // 공유지분은 주택 전체 가액(지분 가액 ÷ 지분율)으로 — 엔진·⑧과 같은 값(조세심판원 2025지2487)
  const values = {
    areaSqm: d.areaSqm,
    acquisitionValue: reductionWholeHouseValue(d.reportedPrice, wholeHouseShare(d)),
    isMetropolitanRegion: d.isMetropolitanRegion,
  };
  if (isOfficetel) {
    if (!isOfficetelCheckApplicable(applicable)) return;
    const office = officetelInputIssue(values);
    if (office) issue([office === "area_missing" ? "areaSqm" : "isMetropolitanRegion"], officetelInputIssueMessage(office));
    return;
  }
  if (!isSmallHouseCheckApplicable(applicable)) return;
  // 생애최초 소형주택(①1호 가~다목) — 전용 60㎡·3억(수도권 6억) 요건과 모순이면 300만원 한도가 조용히 적용됐다(면적 필수)
  const small = smallHouseRequirementIssue(values);
  if (small) {
    const path = small === "area_missing" || small === "area_over" ? "areaSqm" : small === "metro_missing" ? "isMetropolitanRegion" : "reportedPrice";
    issue([path], smallHouseIssueMessage(small, d.isMetropolitanRegion, d.balancePaymentDate || undefined));
  }
}
