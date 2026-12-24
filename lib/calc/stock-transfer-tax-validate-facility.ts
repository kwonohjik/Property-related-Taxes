/**
 * 회원권(시설물이용권) 단계별 검증 (14지점 ⑧) — ④가 만든 본문을 ⑫와 같은 leaf로 판정한다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { facilityRightIssues } from "./stock-facility-right-issues";
import { buildFacilityRightApiBody } from "./stock-transfer-tax-api-facility";

export function facilityStepErrors(form: StockTransferFormData, step: 1 | 2 | 3): StockValidationError[] {
  return facilityRightIssues(buildFacilityRightApiBody(form))
    .filter((i) => i.step === step)
    .map((i) => ({ field: i.field, message: i.message, severity: "error" as const }));
}
