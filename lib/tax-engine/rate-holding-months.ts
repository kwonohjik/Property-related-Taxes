/**
 * 단기세율(「소득세법」 §104①2·3호·⑦ 후단) 비교용 세율 보유기간(개월) leaf.
 *
 * `calcTax`(transfer-tax-rate-calc.ts)와 판정 메뉴 사실 묶음(multi-house-surcharge-rate-facts.ts)이
 * 같은 계산을 쓰도록 한 곳에 둔다 — 두 화면의 기산일이 갈릴 수 없다.
 * MHS2612-MS-28 — 동작 불변 추출(기능 변경 0).
 */

import { calculateHoldingPeriod } from "./tax-utils";
import { redevRateBasisAcquisitionDate } from "./one-house/redev-apt-judgment-input";
import { resolveRateBasis, resolveRateBasisAcquisitionDate } from "./transfer-rate-holding-basis";
import type { TransferTaxInput } from "./types/transfer.types";

export function rateHoldingBasis(input: TransferTaxInput): { months: number; redevBasisUsed: boolean } {
  // MHS2612-MS-20 (O-38) — 승계·토지 출자 신축주택의 §104② 보유기간은 준공일(영 §162①4호)부터. 장기보유특별공제 기산은 이와 따로다(영 §166⑤ 구분).
  const redevRateBasis = redevRateBasisAcquisitionDate(input);
  // 토지 출자 가드는 원 입력 사실로 — 이월과세 A 입력은 acquisitionCause가 "gift"(rule "own")로 바뀌어 있다(O-51 전까지 현행 유지). 승계는 취득원인과 무관(종전과 같다).
  const redevBasisUsed =
    redevRateBasis !== undefined &&
    (input.redevelopment?.isSuccessorMember === true ||
      (input.carryoverHoldingStartDate === undefined && resolveRateBasis(input).rule === "own"));
  const rateBasisAcquisitionDate = redevBasisUsed ? redevRateBasis : resolveRateBasisAcquisitionDate(input);
  const holdingForRate = calculateHoldingPeriod(rateBasisAcquisitionDate, input.transferDate);
  return { months: holdingForRate.years * 12 + holdingForRate.months, redevBasisUsed };
}
