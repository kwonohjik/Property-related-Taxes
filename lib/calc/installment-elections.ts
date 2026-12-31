/** 연부연납 가산율 부칙 선택 토글을 보일지 — 입력 칸(상속·증여)이 계산과 같은 날짜로 가른다 */
import { surchargeElectionAvailability } from "@/lib/tax-engine/credits/installment-payment";
import { isRealIsoDate, parseISO } from "@/lib/tax-engine/utc-date";

/** `filing` = 달력상 신고기한(미정이면 빈 문자열), `permitDate` = 허가일(선택). 신고기한이 없으면 둘 다 없음 */
export function installmentElectionsFor(
  filing: string,
  permitDate: string,
): { elect2020Amendment: boolean; optOut2023Split: boolean } {
  if (!isRealIsoDate(filing)) return { elect2020Amendment: false, optOut2023Split: false };
  return surchargeElectionAvailability(
    parseISO(filing),
    isRealIsoDate(permitDate) ? parseISO(permitDate) : undefined,
  );
}
