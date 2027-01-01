/**
 * K-OTC 중소·중견 과세 제외(소득세법 §94①3 나목 단서) 판정이 필요한 폼인가 — ⑤ 합산 입력 카드와 ⑧ 필수 검사가 함께 쓴다.
 *
 * 엔진과 같은 조건이다: 2018.1.1. 이후 양도 · 비상장 · K-OTC · 중소/중견, 그리고 제4호(기타자산)로 분류되지 않는 주식.
 * 제4호 소득에는 단서가 닿지 않으므로 합산 지분율·시가총액을 묻지 않는다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { isKotcExclusionContext } from "@/lib/tax-engine/stock-transfer/stock-classification";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { effectiveTransferDate } from "./stock-effective-transfer-date";
import { isSection94_4Form, type Section94_4FormFields } from "./stock-transfer-section94-4-form";

export type KotcExclusionFormFields = Section94_4FormFields &
  Pick<StockTransferFormData, "isKOTCTrading" | "isSmallMediumEnterprise" | "isMidsizeEnterprise">;

export function isKotcExclusionForm(form: KotcExclusionFormFields): boolean {
  return (
    isKotcExclusionContext({ ...form, transferDate: toOptionalDate(effectiveTransferDate(form)) }) &&
    !isSection94_4Form(form)
  );
}
