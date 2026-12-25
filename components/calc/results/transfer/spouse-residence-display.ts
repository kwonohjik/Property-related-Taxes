/**
 * 배우자 이월과세를 적용한 주택의 거주기간 표시 — 표2 거주기간별 공제율에 증여 전 거주를 더했으면 신고서·상세명세서의 거주기간도 그 값이다
 * (사전-2022-법규재산-0523). 폼의 거주기간 칸은 증여 등기접수일 이후 거주만 담으므로 엔진 echo를 읽는다.
 */
import { SPOUSE_CARRYOVER_RESIDENCE_RULING, type SpouseResidenceEcho } from "@/lib/tax-engine/one-house/spouse-carryover-residence";
import { LTHD_RESIDENCE_STEP_LABEL } from "@/lib/tax-engine/transfer-tax-lthd-steps";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";

type ResultLike = Pick<TransferTaxResult, "carryoverTaxationDetail" | "splitDetail" | "rentalHousingExceptionDetail" | "redevelopmentDetail"> & Partial<Pick<TransferTaxResult, "steps">>;

/** 거주기간별 공제율로 공제했는가 — 표1이거나 전액 비과세면 증여 전 거주를 더한 개월을 쓰지 않았다. */
function usedResidenceRate(r: ResultLike): boolean {
  if (r.redevelopmentDetail) return r.redevelopmentDetail.lthdResidenceAttribution?.existingTable === "table2";
  return !!r.steps?.some((s) => s.label === LTHD_RESIDENCE_STEP_LABEL && s.amount > 0);
}

/** 채택된 계산이 증여 전 거주를 더해 공제했을 때만 — 토지·건물을 나눠 이월과세를 적용한 자산은 건물(주택) 파트 값이다. */
export function spouseResidenceOf(r: ResultLike): SpouseResidenceEcho | undefined {
  if (!usedResidenceRate(r)) return undefined;
  if (r.rentalHousingExceptionDetail?.applied) return r.rentalHousingExceptionDetail.spouseResidence;
  const detail = r.carryoverTaxationDetail;
  if (detail) return detail.adoptedScenario === "A" ? detail.scenarioA?.spouseResidence : undefined;
  return r.splitDetail?.building.carryover?.spouseResidence;
}

export const spouseResidenceNote = (e: SpouseResidenceEcho): string =>
  `배우자에게 증여받기 전 같은 세대로 거주한 ${e.priorMonths}개월 포함 — 이월과세 적용 (${SPOUSE_CARRYOVER_RESIDENCE_RULING})`;
