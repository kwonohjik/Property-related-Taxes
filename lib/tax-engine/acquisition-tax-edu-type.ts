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
  //   §13①(본점·공장: headquarters_new_build/factory_*)는 §151①1가 열거 제외 → 본문(0.4%).
  //   §13② 중과는 corpSurchargeResult에서만 isSurcharged=true가 되므로 여기서 매핑.
  if (
    corpSurchargeResult.isSurcharged &&
    !isLuxuryCorpProvisoHousing(propertyType, effectiveCause) &&
    (corpSurchargeResult.surchargeType === "metro_corp_5yr" ||
      corpSurchargeResult.surchargeType === "headquarters_metro_combined")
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
