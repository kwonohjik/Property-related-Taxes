/**
 * 재개발 환산(§166③)의 §164⑦ 산식 괄호 단서 — ⑧ 차단·⑤ 안내·④ 전송의 단일 소스.
 *
 * 「소득세법 시행령」 §164⑦ 산식은 취득당시와 최초공시당시의 기준시가 합계가 같으면 §164⑧을 준용하도록 정한다.
 * 준용 산정에 필요한 전기(취득 직전 고시분) 자료는 계산 모달(`Sec164_7ProvisoModal`)이 채우고, 없으면 ⑧이 막는다.
 * 최초공시가 취득 다음 연도 말일 뒤(「소득세법 시행규칙」 §80①2호)면 비율 1이 법령이 정한 값이라 막지 않는다.
 */
import { parseAmount, parseDecimal } from "@/lib/calc/number-parse";
import { isRedevPhdTriggered } from "@/lib/calc/redev-phd-trigger";
import { redevPreApprovalAcquisitionDate } from "@/lib/calc/redev-carryover-acq-mode";
import { effectiveRedevLandPricePerSqmAtAcq } from "@/lib/calc/transfer-pre1990-redev-bridge";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { resolveSec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
import type { Sec164_7PriorInputs } from "@/lib/tax-engine/sec164-7-proviso";
import type { Sec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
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

/** 전기 자료의 기준 — 취득일(이월과세면 증여자 취득일)·최초공시일·지번. 하나라도 바뀌면 전기 고시분이 달라진다. */
export function redevPhdPriorBasisOf(asset: AssetForm): string {
  return [redevPreApprovalAcquisitionDate(asset) ?? "", asset.redevFirstDisclosureDate, asset.addressJibun ?? ""].join("|");
}

/** 저장된 전기 자료 — 적용할 때의 기준이 지금과 다르면 없는 것으로 본다. 빈 칸은 0이 아니라 미입력이다. */
export function redevPhdPriorInputs(asset: AssetForm): Sec164_7PriorInputs {
  if (!asset.redevPhdPriorBasis || asset.redevPhdPriorBasis !== redevPhdPriorBasisOf(asset)) return {};
  return {
    priorLandPricePerSqm: parseAmount(asset.redevPhdPriorLandPricePerSqm) || undefined,
    priorBuildingStdPrice: asset.redevPhdPriorBuildingStdPrice ? parseAmount(asset.redevPhdPriorBuildingStdPrice) : undefined,
    stdPriceAdjustMonths: parseAmount(asset.redevPhdAdjustMonths) || undefined,
  };
}

/**
 * 준용 판정에 넣을 사실(전기 자료 제외). §164⑦ 본문이 발동하지 않았거나 합계를 낼 수 없으면 null.
 * 화면이 그릴 때마다 부르므로 던지지 않는다 — 날짜를 고쳐 치는 도중에는 `2005-04-00`이 들어온다.
 */
export function redevPhdProvisoFacts(asset: AssetForm, isFractionalSplit?: boolean) {
  if (!isRedevPhdTriggered(asset, isFractionalSplit)) return null;
  const sums = redevPhdSums(asset);
  const acquisitionDate = toOptionalDate(redevPreApprovalAcquisitionDate(asset));
  const firstDisclosureDate = toOptionalDate(asset.redevFirstDisclosureDate);
  if (!sums || !acquisitionDate || !firstDisclosureDate) return null;
  return {
    sumAtAcq: sums.atAcq,
    sumAtFirst: sums.atFirst,
    landArea: parseDecimal(asset.redevLandArea),
    acquisitionDate,
    firstDisclosureDate,
  };
}

/** §164⑦ 산식 괄호 단서 판정 — ⑤ 미리보기·④ 전송·⑧ 차단이 같이 쓴다(엔진·⑫와 같은 leaf). */
export function resolveRedevPhdProviso(asset: AssetForm, isFractionalSplit?: boolean): Sec164_7Proviso {
  const facts = redevPhdProvisoFacts(asset, isFractionalSplit);
  return facts ? resolveSec164_7Proviso({ ...facts, ...redevPhdPriorInputs(asset) }) : { kind: "not_applicable" };
}

export const REDEV_PHD_SAME_SUM_MESSAGE =
  "취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다 — 소득세법 시행령 §164⑦ 산식 괄호 단서에 따라 §164⑧을 준용해야 합니다. 「§164⑧ 준용 가액 계산」 버튼을 눌러 전기(취득 직전 고시분)의 토지 단가·건물 기준시가와 기준시가 조정월수를 채우세요. 이미 산정한 가액이 있으면 최초공시일을 비우고, 나타나는 취득당시 주택공시가격 칸에 직접 입력해도 됩니다.";
