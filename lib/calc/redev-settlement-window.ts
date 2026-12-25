/**
 * 완공 APT 양도 × 청산금 수령 **동시신고** — 두 양도일의 다주택 중과 결론이 갈려 한 세율로 계산할 수 없는 입력(SR1225-33 · 사용자 결정 Q-17).
 * ⑧ 폼과 ⑫ 본문이 같은 함수 · 문구를 쓴다.
 *
 * 청산금은 종전 부동산 일부의 양도이고 양도시기는 소유권이전 고시일의 다음날이라(법규재산2012-358 · 집행기준 98-162-14) 중과도 그 날로 판정한다.
 * 동시신고는 세율이 하나라 신축주택 양도일의 결론이 청산금 몫에도 걸린다. 다른 해면 엔진이 청산금분을 빼므로 막지 않는다.
 */
import { SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW } from "@/lib/tax-engine/legal-codes";

const inSuspensionWindow = (ymd: string): boolean =>
  ymd >= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start && ymd <= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end;

/** 두 양도일(YYYY-MM-DD) 중 하나만 다주택 중과 한시 유예(2022.5.10.~2026.5.9.) 안인가 */
export const straddlesSuspensionWindow = (a: string, b: string): boolean => inSuspensionWindow(a) !== inSuspensionWindow(b);

export const REDEV_SETTLEMENT_WINDOW_MESSAGE =
  "청산금 양도일과 신축주택 양도일의 다주택 중과 결론이 다를 수 있어 한 번에 계산할 수 없습니다. " +
  "이 화면에서는 「청산금분을 빼고 신축주택분만 계산」을 고르고, 청산금분은 「청산금 수령분 단독 신고」로 따로 계산하세요.";

export function redevSettlementWindowIssue(f: {
  /** 원조합원 완공 APT의 청산금 수령 동시신고이고 수령액이 있는가 */
  simultaneous: boolean;
  settlementSaleDate?: string;
  transferDate: string;
  /** 「청산금분을 빼고 신축주택분만 계산」 답 */
  separate: boolean;
  /** 신축주택 양도일의 조정대상지역 여부 */
  isRegulatedArea: boolean;
  /** 세대의 주택 수 + 조합원입주권 · 분양권 수 */
  housePlusRights: number;
  /** 한시 유예 나 · 다목 경과조치를 입력했는가 — 유예 기간 뒤의 신축주택도 유예될 수 있어 막지 않고 고지한다 */
  hasGracePeriod: boolean;
}): string | null {
  const { settlementSaleDate: settle, transferDate: sale } = f;
  if (!f.simultaneous || f.separate || !settle || !sale || settle.slice(0, 4) !== sale.slice(0, 4)) return null;
  if (!f.isRegulatedArea || f.housePlusRights < 2) return null;
  const graceMayApply = f.hasGracePeriod && sale > SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end;
  return straddlesSuspensionWindow(settle, sale) && !graceMayApply ? REDEV_SETTLEMENT_WINDOW_MESSAGE : null;
}
