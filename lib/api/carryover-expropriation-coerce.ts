/** ⑭ 이월과세 수용 배제의 사실(`carryoverTaxation.expropriation` · `carryoverGiftEvent.expropriation`) — 고시일 string → Date. 키가 없으면 수용이 아니다. */
import { toOptionalDate } from "./date-coerce";
import type { CarryoverTaxationInput } from "@/lib/tax-engine/types/transfer-carryover.types";

export function toEngineCarryoverExpropriation(raw: { noticeDate?: string | Date } | undefined): CarryoverTaxationInput["expropriation"] {
  return raw && { noticeDate: toOptionalDate(raw.noticeDate) };
}
