/**
 * 1세대1주택 보유기간 — **주택 외 용도로 사용한 기간은 통산하지 않는다** (판정 메뉴 입력 `nonHousingUsePeriod`)
 *
 * 집행기준 89-154-24 「점포를 주택으로 용도 변경한 경우 보유기간 계산」 — 주택을 점포로 용도변경해 사업장으로 쓰다 다시 주택으로
 * 용도변경한 뒤 그 주택을 양도하면, 거주기간·보유기간은 **취득일부터 양도일까지 중 주택으로 사용한 기간을 통산**한다.
 *
 * 통산은 기산일을 주택 외 용도 기간만큼 뒤로 미는 것으로 계산한다(`nonResidentHoldingPeriod`와 같은 일수 이동 — `non-resident-holding.ts`).
 *
 * ⚠️ 비과세 보유·거주 요건(§154①) 판정 전용이다 — 장기보유특별공제 보유기간은 §95④(취득일~양도일)라 이 기산일을 쓰지 않는다.
 * ⚠️ 비주택으로 취득해 주택으로 바꾼 자산(`nonHousingToHousingConversion` · §154⑤ 단서)은 이 입력의 대상이 아니다 — 두 입력은 함께 쓰지 못한다
 *    (⑧·⑫가 막는다). 엔진 단독 호출에서는 §154⑤ 단서 기산일을 그대로 둔다.
 * ⚠️ `transfer-tax-exemption-holding.ts`가 이 파일을 import한다 — 이 파일은 그쪽을 import하지 않는다(순환 금지).
 */
import type { TransferTaxInput } from "../types/transfer.types";

export function excludeNonHousingUseHoldingPeriod(
  input: Pick<TransferTaxInput, "nonHousingUsePeriod" | "nonHousingToHousingConversion" | "nonResidentHoldingPeriod" | "transferDate">,
  /** 비거주 기간을 뺀 뒤의 기산일 */
  baseStart: Date,
  /** 비거주 기간을 빼기 **전**의 기산일 — 점포 기간은 이 날부터 센다(민 뒤의 날짜로 자르면 그 앞 기간이 빠지지 않는다) */
  unshiftedStart: Date = baseStart,
): Date {
  const p = input.nonHousingUsePeriod;
  if (!p || input.nonHousingToHousingConversion) return baseStart;
  const from = p.startDate > unshiftedStart ? p.startDate : unshiftedStart;
  const to = p.endDate < input.transferDate ? p.endDate : input.transferDate;
  if (to <= from) return baseStart;
  // 비거주 기간으로 이미 뺀 날은 다시 빼지 않는다(⑧이 겹침을 막지만 API 직접 입력은 겹칠 수 있다).
  const nr = input.nonResidentHoldingPeriod;
  let overlap = 0;
  if (nr && baseStart > unshiftedStart) {
    const nrFrom = nr.startDate && nr.startDate > unshiftedStart ? nr.startDate : unshiftedStart;
    overlap = Math.max(0, Math.min(to.getTime(), nr.endDate.getTime()) - Math.max(from.getTime(), nrFrom.getTime()));
  }
  return new Date(baseStart.getTime() + (to.getTime() - from.getTime() - overlap));
}
