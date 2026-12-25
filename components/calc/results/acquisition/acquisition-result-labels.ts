/**
 * 취득세 결과 화면 라벨·판정 보조 (RO2612 C3)
 *
 * - 비과세 사유 문구 (view-06) — 현행 지방세법 §9①은 호가 없는 단일 항이다(KoreanLaw 2026.7.1. 시행본).
 *   신탁 종료 반환은 §9③2호, 임시건축물은 §9⑤. 묘지·종교·자경농지는 §9에 없는 사유라 엔진 비과세 유형에서
 *   지웠다(RO2612 X-acq-nontax).
 * - 법인·공장 중과 유형 라벨 (view-18) — 엔진 내부 id를 그대로 노출하지 않는다.
 * - 증여 취득 중과 판정 (view-10·11) — 다주택 중과(§13의2①)와 같은 rateType(surcharge_regulated)이라
 *   세율 값만으로는 구별되지 않는다.
 */
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_NON_REALTY } from "@/lib/tax-engine/legal-codes";
import { CORP_SURCHARGE_TYPE_LABELS } from "@/lib/tax-engine/acquisition-corp-surcharge";
import type { AcquisitionExemptionType, AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

export const EXEMPTION_TYPE_LABELS = {
  government_acquisition: `국가·지방자치단체 취득 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_GOVERNMENT})`,
  trust_return: `신탁의 종료로 위탁자에게 반환 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_TRUST_RETURN})`,
  temporary_building: `임시건축물 취득 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_TEMPORARY_BUILDING})`,
  inherited_vehicle: `사용할 수 없는 차량의 상속 — 취득세 비과세 (${ACQUISITION_NON_REALTY.NON_TAXABLE_INHERITED_VEHICLE})`,
} satisfies Record<AcquisitionExemptionType, string>;

// 법인·공장 중과 유형 라벨은 엔진 계산 과정 산식도 쓰므로 엔진 모듈(CORP_SURCHARGE_TYPE_LABELS)이 단일 출처다 (RO2612 S4)
export function corpSurchargeTypeLabel(type: string): string {
  return (CORP_SURCHARGE_TYPE_LABELS as Record<string, string>)[type] ?? "기타 법인·공장 중과";
}

/**
 * 증여(무상) 취득 중과(§13의2②) 여부.
 * 부담부증여가 유상·무상으로 나뉘지 않았다면(`burdenedGiftBreakdown` 없음) 엔진이 전체를 증여로 본 경우다
 * (`acquisition-tax.ts` P1-6 — 배우자·직계존비속 간 부담부증여).
 */
export function isGiftSurcharge(result: AcquisitionTaxResult): boolean {
  if (!result.isSurcharged || result.rateType !== "surcharge_regulated") return false;
  const cause = effectiveResultCause(result);
  return cause === "gift" || cause === "donation" || (cause === "burdened_gift" && !result.burdenedGiftBreakdown);
}

/** 세율·감면이 따른 취득원인 — 배우자·직계존비속 매매(§7⑪)는 전체 증여면 증여, 일부 유상이면 부담부증여와 같은 분리 계산이다 */
export function effectiveResultCause(result: AcquisitionTaxResult): AcquisitionTaxResult["acquisitionCause"] {
  if (result.familySaleOutcome === "gift") return "gift";
  if (result.familySaleOutcome === "split") return "burdened_gift";
  return result.acquisitionCause;
}
