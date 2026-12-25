/**
 * MHS2612-MS-20 — 계산기 재개발 완공APT의 12의2·구 12호 기산·위기 취득 판정일 확인 필요(W1·W2·W3·W3′).
 *
 * 재개발 결과에는 표시용 `multiHouseSurchargeDetail`이 없어(`transfer-tax-redevelopment.ts` 반환) 계산기 중과 카드가 그려지지 않는다.
 * 그래서 `MultiHouseSurchargeResult.warnings`에만 실리면 화면에 닿지 않는다 — `runSurchargeAndLandSteps`가 받는 호출부 `warnings`(결과 `warnings`로 실린다)에 옮긴다.
 *
 *  · W1·W2와 그 밖의 판정 경고(1호·3호·9호 기준시가 미입력, 정비구역 「모름」, 취득 경위 배제 등) — 래퍼(`determineMultiHouseSurcharge`)가 이미 낸 문장을
 *    그대로 옮긴다(같은 상수 · 조건 사본 없음 · SR1225-38 — 겸용 `transfer-tax-mixed-use.ts`와 같은 방식). W3만 빼는 이유는 아래 반사실이 준공일로 다시 판정해 싣기 때문이다.
 *  · W3 — 주택을 출자한 원조합원은 본문 취득일(종전주택 취득일)이 위기 취득 판정일이다(O-50 기본안). 준공일을 위기 취득 판정일로 바꾼 반사실이
 *    **세율 가산 여부**(`surchargeApplicable`)를 바꿀 때만 알린다.
 *  · W3′ — 그 갈래의 준공일은 필수 칸이 아니라(§99 감면 패널 칸) 반사실을 만들 수 없을 때가 많다. 준공일이 판정을 가를 수 있는 입력에만 알린다:
 *    중과 대상 ∧ 한시 유예 아님 ∧ (위기 취득 배제됨 ∨ 관리처분계획 인가일 ≤ 2012-12-31 — 준공일은 인가일 뒤이므로 인가일이 창 뒤면 준공일도 창 안일 수 없다).
 *  · W3·W3′는 신축주택 양도의 고지다. 청산금 단독신고(`receiveOnlyMode`)는 종전주택의 분할양도라 준공일이 결론을 가르지 않는다 — 내지 않는다(SR1225-90).
 *  · 토지만 출자한 원조합원의 청산금 단독신고는 중과를 적용하지 않으므로(SR1225-34) 판정 경고를 하나도 옮기지 않는다.
 * 판정 결론은 바꾸지 않는다. 명부 없는 fallback은 반사실을 낼 판정 결과가 없어 싣지 않는다(남은 한계 P-03-V29).
 */
import { CRISIS_HOUSE_CONTRIBUTED_NOTICE } from "./multi-house-surcharge-holding-start";
import { CRISIS_HOUSE_CONTRIBUTED_NO_COMPLETION_NOTICE } from "./multi-house-surcharge-holding-start";
import { CRISIS_ACQ_EXCLUSION_WINDOW } from "./legal-codes";
import { showsSurchargeJudgment } from "./transfer-tax-surcharge-predicate";
import type { MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import type { TransferTaxInput } from "./types/transfer.types";

export function redevCalcSurchargeNotices(
  workingInput: TransferTaxInput,
  result: MultiHouseSurchargeResult | undefined,
  rerun: (alt: TransferTaxInput) => MultiHouseSurchargeResult | undefined,
): string[] {
  const redev = workingInput.redevelopment;
  if (!result || workingInput.propertyType !== "redevelopment_apt" || redev?.subject !== "apt" || !showsSurchargeJudgment(workingInput)) return [];
  const out = result.warnings.filter((w) => w !== CRISIS_HOUSE_CONTRIBUTED_NOTICE);
  const housing = redev.isSuccessorMember !== true && redev.originalAssetType === "housing" && !workingInput.carryoverHoldingStartDate;
  if (!housing || redev.receiveOnlyMode === true || result.surchargeType === "none") return out;
  if (redev.completionDate) {
    const sellingId = workingInput.sellingHouseId ?? workingInput.houses?.[0]?.id;
    const alt = rerun({
      ...workingInput,
      houses: workingInput.houses?.map((h) => (h.id === sellingId ? { ...h, crisisAcquisitionDate: redev.completionDate } : h)),
    });
    if (alt && alt.surchargeApplicable !== result.surchargeApplicable) out.push(CRISIS_HOUSE_CONTRIBUTED_NOTICE);
    return out;
  }
  if (!result.isSurchargeSuspended && (result.rateSurchargeStatutoryExcluded === true || redev.approvalDate.toISOString().slice(0, 10) <= CRISIS_ACQ_EXCLUSION_WINDOW.end)) {
    out.push(CRISIS_HOUSE_CONTRIBUTED_NO_COMPLETION_NOTICE);
  }
  return out;
}
