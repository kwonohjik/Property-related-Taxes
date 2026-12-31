/**
 * 완공 APT 양도 × 청산금 수령 **동시신고** — 두 양도일의 다주택 중과 결론이 갈려 한 세율로 계산할 수 없는 입력(SR1225-33 · 사용자 결정 Q-17).
 * ⑧ 폼과 ⑫ 본문이 같은 함수 · 문구를 쓴다.
 *
 * 청산금은 종전 부동산 일부의 양도이고 양도시기는 소유권이전 고시일의 다음날이라(법규재산2012-358 · 집행기준 98-162-14) 중과도 그 날로 판정한다.
 * 동시신고는 세율이 하나라 신축주택 양도일의 결론이 청산금 몫에도 걸린다. 다른 해면 엔진이 청산금분을 빼므로 막지 않는다.
 * SR1225-33 · 추가 결정 12 — 주택 출자 신축주택이 경과조치(나목 · 다목)로 유예돼도 청산금 양도일이 유예 기간 밖이면 막는다(F1은 고지만 했다).
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { checkGracePeriodExemption } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import { meetsSurchargeSuspensionHolding } from "@/lib/tax-engine/tax-utils";
import { MULTI_HOUSE_SURCHARGE_START_DATE } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW } from "@/lib/tax-engine/legal-codes";

const inSuspensionWindow = (ymd: string): boolean =>
  ymd >= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start && ymd <= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end;

/** 두 양도일(YYYY-MM-DD) 중 하나만 다주택 중과 한시 유예(2022.5.10.~2026.5.9.) 안인가 */
export const straddlesSuspensionWindow = (a: string, b: string): boolean => inSuspensionWindow(a) !== inSuspensionWindow(b);

const SPLIT_GUIDE =
  "이 화면에서는 「청산금분을 빼고 신축주택분만 계산」을 고르고, 청산금분은 「청산금 수령분 단독 신고」로 따로 계산하세요.";

export const REDEV_SETTLEMENT_WINDOW_MESSAGE = `청산금 양도일과 신축주택 양도일의 다주택 중과 결론이 다를 수 있어 한 번에 계산할 수 없습니다. ${SPLIT_GUIDE}`;

/** 한시 유예 나 · 다목 경과조치 입력 — ⑧ 폼과 ⑫ 본문이 같은 모양(날짜는 YYYY-MM-DD)이다 */
export interface SettlementWindowGracePeriod {
  contractDate: string;
  isLandPermitTarget?: boolean;
  permitApplicationDate?: string;
  permitGranted?: boolean;
  depositReceiptConfirmed?: boolean;
}

/** 유예 기간 뒤에 판 신축주택이 나 · 다목 경과조치 요건을 **실제로 채우는가** — 엔진과 같은 함수로 본다. 칸이 있기만 하고 요건을 못 채우면 엔진은 중과를 적용한다. */
function meetsTransition(sale: string, grace: SettlementWindowGracePeriod | undefined, regionCode: string | undefined): boolean {
  if (!grace || sale <= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end) return false;
  const transferDate = toOptionalDate(sale);
  const contractDate = toOptionalDate(grace.contractDate);
  if (!transferDate || !contractDate) return false;
  return checkGracePeriodExemption(
    transferDate,
    { ...grace, contractDate, permitApplicationDate: toOptionalDate(grace.permitApplicationDate) },
    regionCode,
  ).suspended;
}

/**
 * 유예의 보유 2년(`SURCHARGE_TRANSITION_CLAUSE`의 네 호 — 영 §167의10①12의2 · §167의3①12의2 · §167의11①12호 · §167의4③6의2)을
 * 못 채운 신축주택인가. 기산일을 모르면 아니라고 본다.
 */
function shortHeld(holdingStart: string | undefined, sale: string): boolean {
  const start = toOptionalDate(holdingStart);
  const transferDate = toOptionalDate(sale);
  return !!start && !!transferDate && !meetsSurchargeSuspensionHolding(start, transferDate);
}

/** 추가 질문 8 기본안 (가) — 토지만 출자한 조합원의 청산금은 종전 토지의 양도라 중과 대상이 아니다(SR1225-34 · 사용자 결정 Q-18). 두 양도일이 같아도 갈린다. */
export const REDEV_LAND_SETTLEMENT_MESSAGE = `토지만 출자한 조합원의 청산금은 종전 토지의 양도로 보아 신축주택과 다주택 중과 결론이 다를 수 있어 한 번에 계산할 수 없습니다. ${SPLIT_GUIDE}`;

export function redevSettlementWindowIssue(f: {
  /** 원조합원 완공 APT의 청산금 수령 동시신고이고 수령액이 있는가 */
  simultaneous: boolean;
  /** 토지만 출자했는가 */
  landContributed: boolean;
  settlementSaleDate?: string;
  transferDate: string;
  /** 「청산금분을 빼고 신축주택분만 계산」 답 */
  separate: boolean;
  /** 신축주택 양도일의 조정대상지역 여부 */
  isRegulatedArea: boolean;
  /** 세대의 주택 수 + 조합원입주권 · 분양권 수 */
  housePlusRights: number;
  /** 한시 유예 나 · 다목 경과조치 입력 — 요건을 채우면 유예 기간 뒤의 신축주택도 유예된다(주택 출자는 청산금 양도일이 유예 기간 밖이면 막는다 — 추가 결정 12) */
  gracePeriod?: SettlementWindowGracePeriod;
  /**
   * 토지만 출자한 신축주택의 유예 보유기간 기산일(준공일 · 세대원 건물 통산이면 그 건물 취득일). 2년 미만이면 유예 기간 안이어도 중과다.
   * 주택 출자는 두 몫의 기산일이 같은 종전주택 취득일이라 결론이 갈리지 않아 읽지 않는다.
   */
  landHoldingStart?: string;
  /** 엔진이 경과조치 지역 요건을 보는 양도 주택 행의 법정동코드 */
  regionCode?: string;
}): string | null {
  const { settlementSaleDate: settle, transferDate: sale } = f;
  if (!f.simultaneous || f.separate || !settle || !sale || settle.slice(0, 4) !== sale.slice(0, 4)) return null;
  if (!f.isRegulatedArea || f.housePlusRights < 2) return null;
  const transition = meetsTransition(sale, f.gracePeriod, f.regionCode);
  // 토지 출자 — 청산금은 어느 날이든 중과가 아니므로 신축주택에 중과가 걸릴 때만 갈린다. 신축주택이 유예되면 청산금 양도일이 유예 기간 밖이어도 막지 않는다.
  if (f.landContributed) {
    const suspended = (inSuspensionWindow(sale) || transition) && !shortHeld(f.landHoldingStart, sale);
    return sale >= MULTI_HOUSE_SURCHARGE_START_DATE && !suspended ? REDEV_LAND_SETTLEMENT_MESSAGE : null;
  }
  // SR1225-33 · 추가 결정 12 — 주택 출자: 신축주택이 경과조치(나목 · 다목)로 유예되고 청산금 양도일이 유예 기간 밖(2026.5.10. 이후)이면 갈린다 — 막는다.
  //   청산금 양도일이 유예 기간 안이면 두 몫 모두 유예라 막지 않는다.
  if (transition) return settle > SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end ? REDEV_SETTLEMENT_WINDOW_MESSAGE : null;
  return straddlesSuspensionWindow(settle, sale) ? REDEV_SETTLEMENT_WINDOW_MESSAGE : null;
}
