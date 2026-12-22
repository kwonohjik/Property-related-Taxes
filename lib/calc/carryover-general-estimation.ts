/**
 * 이월과세(증여) **자산 전체 일반 기준시가 환산** 술어 — ④ 주 본문(`primaryAcquisitionModeFlags.isCarryoverGeneral`)과
 * 양도 주택 기준시가 leaf(`selling-std-price-scope.ts`)가 같은 함수를 부른다.
 *
 * 참이면 양도 당시 기준시가는 이월과세 카드의 `carryover.donorStandardPriceAtTransfer` 한 칸이 받는다 — 환산 분모이자
 * 다주택 중과 판정의 양도 주택 행 값이다(계획서 `docs/00-pm/carryover-general-selling-std-price.plan.md` Q-1 a · Q-2 a).
 *
 * 제외: 파트 이월과세의 건물(P2 C·P4 B — 파트 환산 `partEstimated`가 정본) · 재개발 이월과세(§166③ 칸으로 계산 — 증여자 기준시가를 쓰지 않는다).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { partCarryover } from "./transfer-land-part-cause";
import { isRedevCarryoverDonorBasis } from "./redev-carryover-acq-mode";

export function isCarryoverGeneralEstimation(asset: AssetForm): boolean {
  return (
    asset.acquisitionCause === "carryover_gift" &&
    asset.carryover?.useEstimatedAcquisition === true &&
    asset.carryover?.estimationMode === "general" &&
    !partCarryover(asset).building &&
    !isRedevCarryoverDonorBasis(asset)
  );
}
