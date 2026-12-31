/**
 * 부가세 지방교육세 유형 결정 — §151①1호 가목·나목 분기 (`acquisition-tax.ts` 800줄 정책 분리, 동작 그대로)
 * 사치성·§13의2·법인 중과 판정 결과 → `calcTaxWithAdditional`의 `surchargeType`.
 */
import { corpOnerousHousingEduType } from "./acquisition-tax-rate";
import type { AdditionalTaxInput } from "./acquisition-tax-rate";
import { isLuxuryCorpProvisoHousing } from "./acquisition-surcharge/luxury";
import type { assessCorpSurcharge } from "./acquisition-corp-surcharge";
import type { assessSurcharge } from "./acquisition-tax-surcharge";
import type { resolvePre17473Rate } from "./acquisition-surcharge/transitional-17473";
import { ACQUISITION } from "./legal-codes";

export function resolveSurchargeTypeForEdu(args: {
  pre17473: ReturnType<typeof resolvePre17473Rate> | undefined;
  corpSurchargeResult: ReturnType<typeof assessCorpSurcharge>;
  surchargeDecision: ReturnType<typeof assessSurcharge>;
  acquisitionDate: string;
  propertyType: string;
  effectiveCause: string;
}): AdditionalTaxInput["surchargeType"] {
  const { pre17473, corpSurchargeResult, surchargeDecision, acquisitionDate, propertyType, effectiveCause } = args;
  // [E-6] 종전 §11④2호 4%는 §11①8호 주택세율이 아니다 → §151①1 본문 (표준세율 4% − 2%) × 20%
  if (pre17473?.fourHouseRate !== undefined) return "pre17473_four_house";
  // [E-6] 종전 §13② 대도시 법인 주택 → §151①1가 단서(법인 §11①8호 주택) → 나목 0.4%. 단서는 2020.8.12. 이후
  //   납세의무 성립분부터라(법률 제17473호 부칙 제2조) 그 전 취득은 가목(본문액 × 300%)
  if (corpSurchargeResult.isSurcharged && corpSurchargeResult.surchargeType === "pre17473_metro_corp_housing") return corpOnerousHousingEduType(acquisitionDate);
  // 2020.8.12. 전 대도시 법인 무상취득 주택 → 종전 §13② 본문 → §151①1가 본문액×300%(§11①8호 주택 아님)
  if (corpSurchargeResult.isSurcharged && corpSurchargeResult.surchargeType === "pre17473_metro_corp_gratuitous") return "section13_gamok";
  // [R3-05] 법인 §13②(대도시 5년내)·§13⑥(본점+대도시 중복) 중과(§11①8호 주택 외) → §151①1가 본문×300%.
  //   §13①만(headquarters_new_build·factory_land/building/movable)은 §151①1가 열거 제외 → 본문(0.4%).
  //   공장 §13⑥(factory_metro_combined, 개인 포함)도 가목.
  //   §13② 중과는 corpSurchargeResult에서만 isSurcharged=true가 되므로 여기서 매핑.
  if (
    corpSurchargeResult.isSurcharged &&
    !isLuxuryCorpProvisoHousing(propertyType, effectiveCause) &&
    (corpSurchargeResult.surchargeType === "metro_corp_5yr" ||
      corpSurchargeResult.surchargeType === "headquarters_metro_combined" ||
      corpSurchargeResult.surchargeType === "factory_metro_combined")
  ) {
    return "section13_gamok";
  }
  if (!surchargeDecision.isSurcharged) return undefined;
  const branch = (surchargeDecision as { appliedBranch?: string }).appliedBranch;
  if (branch === "luxury_solo") return "luxury_solo";
  if (branch === "luxury_multi") return "luxury_multi";
  // [R3-05] §13⑦(사치성+대도시법인) 본문(비주택·§11①8호 외 주택) → 가목 ×300%. §13⑦ 단서(법인 §11①8호
  //   유상거래 주택)는 §151①1가 단서로 나목(2020.8.12. 전 취득은 단서 없는 가목 — `corpOnerousHousingEduType`).
  if (branch === "luxury_corp") {
    return isLuxuryCorpProvisoHousing(propertyType, effectiveCause)
      ? corpOnerousHousingEduType(acquisitionDate)
      : "section13_gamok";
  }
  if (branch === "corp_housing") return "corp_metro";
  if (branch === "multi_house_8") return "multi_house_8";
  if (branch === "multi_house_12") return "multi_house_12";
  if (branch === "gift_12") return "gift_12";
  return undefined;
}

/** §151①1호 나목(§13의2 중과 교육세) 유형 */
const NAMOK_TYPES: ReadonlyArray<AdditionalTaxInput["surchargeType"]> = ["multi_house_8", "multi_house_12", "corp_metro", "gift_12", "corp_onerous_housing_namok"];

/**
 * 리뷰 AR-11 — 나목 중과 교육세에 감면율(다목1))을 걸면 법문(라목)은 「가목을 적용하여 산출한 지방교육세액」 기준이다.
 * 2020.8.12. 나목 신설 때 「나목」만 끼워 넣어 입법 잔재일 수 있어 계산은 나목 교육세 × (1 − 감면율)을 유지하고 확인 필요만 단다.
 */
export function eduSurchargeOverlapNotice(eduType: AdditionalTaxInput["surchargeType"], reductionRate: number | undefined, eduReduction: number): string | undefined {
  if (!NAMOK_TYPES.includes(eduType) || reductionRate === undefined || !(eduReduction > 0)) return undefined;
  return `중과(${ACQUISITION.LOCAL_EDU_REDUCTION_SURCHARGE_OVERLAP} — 나목)와 감면율(다목1))이 함께 적용됩니다 — 법문은 「가목을 적용하여 산출한 지방교육세액을 해당 취득세 감면율로 감면하고 남은 금액」이나, 중과를 반영한 지방교육세(나목)에 감면율을 적용해 계산했습니다(나목 신설 때 남은 문구일 수 있어 확인 필요).`;
}
