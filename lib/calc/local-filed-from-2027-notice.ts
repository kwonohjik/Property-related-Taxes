/**
 * A-6 — 2026년 양도분: 국세 신고 시기는 「아니오」여도 지방소득세 예정신고기한이 2027년이면 지방세만 완화될 수 있다.
 *
 * 지방세법 §103의5①(지방 예정신고기한 = 국세 신고기한 + 2개월) · 법률 제22177호 부칙 §10②(2027.1.1. 이후 예정신고 · 확정신고).
 * 계산은 국세와 지방이 같은 답을 쓰므로 안내만 한다(세액 불변). 계산기와 증여 마법사 부담부증여가 같은 문장을 쓴다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { TRANSFER_AMENDMENT_2027 } from "@/lib/tax-engine/legal-codes/transfer-amendment-2027";
import { isRetroSurchargeReliefPeriod } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { localDeadlineOf } from "@/lib/tax-engine/transfer-tax-local-income-penalty";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { getFilingDeadline } from "./filing-deadline";

export function localFiledFrom2027Text(transferDate: string, isBurdenedGift: boolean): string | undefined {
  const date = toOptionalDate(transferDate);
  if (!date || !isRetroSurchargeReliefPeriod(date)) return undefined;
  const national = getFilingDeadline(transferDate, isBurdenedGift);
  if (!national) return undefined;
  const local = localDeadlineOf(parseISO(national)).end;
  if (local.getUTCFullYear() < 2027) return undefined;
  return (
    `지방소득세 예정신고기한(${local.toISOString().slice(0, 10)})은 2027년입니다. 2027.1.1. 이후에 지방소득세 예정신고 또는 확정신고를 하면 ` +
    `다주택 중과가 적용되는 경우 지방소득세에는 가산율 완화가 적용될 수 있습니다(${TRANSFER_AMENDMENT_2027.LOCAL_SURCHARGE_RELIEF_RETRO}). ` +
    "이 계산은 「아니오」 답에 따라, 중과 가산율이 적용되면 지방소득세도 종전 가산율로 계산합니다 — 확인 필요."
  );
}
