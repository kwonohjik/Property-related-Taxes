/**
 * 재개발 환산(§166③)의 §164⑦ 산식 괄호 단서 — ⑧ 차단과 ⑤ 안내의 단일 소스.
 *
 * 「소득세법 시행령」 §164⑦ 산식은 취득당시와 최초공시당시의 기준시가 합계가 같으면 §164⑧을 준용하도록 정한다.
 * 준용 산정에는 전기(취득 직전 고시분) 기준시가 합계와 조정월수가 필요한데 입력 칸이 없어, 일반 주택(`transfer-tax-validate-phd-general.ts` A11)처럼 막고 직접 입력으로 안내한다.
 * 최초공시가 취득 다음 연도 말일 뒤(「소득세법 시행규칙」 §80①2호)면 비율 1이 법령이 정한 값이라 막지 않는다.
 */
import { parseAmount, parseDecimal } from "@/lib/calc/number-parse";
import { isRedevPhdTriggered } from "@/lib/calc/redev-phd-trigger";
import { redevPreApprovalAcquisitionDate } from "@/lib/calc/redev-carryover-acq-mode";
import { effectiveRedevLandPricePerSqmAtAcq } from "@/lib/calc/transfer-pre1990-redev-bridge";
import { classifySameAdjustmentPeriod } from "@/lib/tax-engine/same-adjustment-period-std-price";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** 두 시점의 토지·건물 기준시가 합계 — 엔진(`redevelopment-valuation.ts`)과 같은 식. 토지 값이 비면 null. */
function redevPhdSums(asset: AssetForm): { atAcq: number; atFirst: number } | null {
  const area = parseDecimal(asset.redevLandArea);
  const landAtAcq = effectiveRedevLandPricePerSqmAtAcq(asset);
  const landAtFirst = parseAmount(asset.redevLandPricePerSqmAtFirst);
  if (!(area > 0) || !(landAtAcq > 0) || !(landAtFirst > 0)) return null;
  return {
    atAcq: landAtAcq * area + parseAmount(asset.redevBuildingStdPriceAtAcq),
    atFirst: landAtFirst * area + parseAmount(asset.redevBuildingStdPriceAtFirst),
  };
}

/** 두 합계가 같은가(날짜는 보지 않는다) — 안내대로 최초공시일을 비운 뒤 가려진 칸에 남은 값을 「부분 입력」으로 막지 않는 데 쓴다. */
export function redevPhdSumsEqual(asset: AssetForm): boolean {
  const sums = redevPhdSums(asset);
  return sums !== null && sums.atAcq === sums.atFirst;
}

/** §164⑧ 준용이 필요해 이 화면의 산식으로 산정할 수 없는가. */
export function redevPhdNeedsSec164_8(asset: AssetForm, isFractionalSplit?: boolean): boolean {
  if (!isRedevPhdTriggered(asset, isFractionalSplit)) return false;
  const sums = redevPhdSums(asset);
  if (!sums) return false;
  return (
    classifySameAdjustmentPeriod({
      standardPriceAtAcquisition: sums.atAcq,
      // §164⑦ 준용에서 「양도」 자리는 「최초공시」다
      standardPriceAtTransfer: sums.atFirst,
      acquisitionDate: new Date(redevPreApprovalAcquisitionDate(asset)!),
      transferDate: new Date(asset.redevFirstDisclosureDate),
    }) === "clause_1"
  );
}

export const REDEV_PHD_SAME_SUM_MESSAGE =
  "취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다 — 소득세법 시행령 §164⑦ 산식 괄호 단서에 따라 §164⑧을 준용해야 하는데, 준용 산정에 필요한 전기(취득 직전 고시분) 기준시가 합계 입력 칸이 아직 없습니다. 최초공시일을 비우고, 나타나는 취득당시 주택공시가격 칸에 §164⑧을 준용해 산정한 가액을 직접 입력하세요.";
