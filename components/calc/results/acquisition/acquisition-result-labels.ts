/**
 * 취득세 결과 화면 라벨·판정 보조 (RO2612 C3)
 *
 * - 비과세 사유 문구 (view-06) — 현행 지방세법 §9①은 호가 없는 단일 항이다(KoreanLaw 2026.7.1. 시행본).
 *   신탁 종료 반환은 §9③2호, 임시건축물은 §9⑤. 묘지·종교·자경농지는 §9에 없는 사유라 조문을 적지 않는다
 *   (엔진 `acquisition-tax.ts`가 이 세 플래그를 false로 고정해 현재 화면에 도달하지 않는다).
 * - 법인·공장 중과 유형 라벨 (view-18) — 엔진 내부 id를 그대로 노출하지 않는다.
 * - 증여 취득 중과 판정 (view-10·11) — 다주택 중과(§13의2①)와 같은 rateType(surcharge_regulated)이라
 *   세율 값만으로는 구별되지 않는다.
 */
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import type { CorpSurchargeResult } from "@/lib/tax-engine/acquisition-corp-surcharge";
import type { AcquisitionExemptionType, AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

export const EXEMPTION_TYPE_LABELS = {
  government_acquisition: `국가·지방자치단체 취득 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_GOVERNMENT})`,
  trust_return: `신탁의 종료로 위탁자에게 반환 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_TRUST_RETURN})`,
  cemetery: "묘지 취득 — 취득세 비과세 (근거 조문 확인 필요)",
  religious_nonprofit: "종교·비영리 법인 용도 취득 — 취득세 비과세 (근거 조문 확인 필요)",
  temporary_building: `임시건축물 취득 — 취득세 비과세 (${ACQUISITION.NON_TAXABLE_TEMPORARY_BUILDING})`,
  self_cultivated_farmland: "자경농지 취득 — 취득세 비과세 (근거 조문 확인 필요)",
} satisfies Record<AcquisitionExemptionType, string>;

export const CORP_SURCHARGE_TYPE_LABELS = {
  pre17473_metro_corp_housing: "대도시 법인 주택 취득 (2020.8.12. 전 종전 규정)",
  pre17473_metro_corp_gratuitous: "대도시 법인 주택 무상취득 (2020.8.12. 전 종전 규정)",
  headquarters_new_build: "과밀억제권역 본점·주사무소 신축·증축",
  metro_corp_5yr: "대도시 법인 설립·전입 5년 이내 취득",
  headquarters_metro_combined: "본점·주사무소 신축·증축 + 대도시 법인 동시 중과",
  factory_land: "공장 신설·증설 — 토지",
  factory_building: "공장 신설·증설 — 건축물",
  excluded: "중과 제외 업종",
  not_applicable: "해당 없음",
} satisfies Record<CorpSurchargeResult["surchargeType"], string>;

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
  const cause = result.acquisitionCause;
  return cause === "gift" || cause === "donation" || (cause === "burdened_gift" && !result.burdenedGiftBreakdown);
}
