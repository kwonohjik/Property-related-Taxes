/**
 * 일반 주택 3-시점 환산의 §164⑦ 산식 괄호 단서(§164⑧ 준용) — ⑤ 안내·④ 전송·⑧ 차단·보조 카드의 단일 소스.
 *
 * 재개발(`redev-phd-same-sum.ts`)과 같은 규칙이고 읽는 칸(`phd*`)과 취득일만 다르다. 이월과세는 증여자 취득일로 본다.
 * 겸용주택은 다루지 않는다(자기 경로). 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { isPhdEligible } from "@/lib/calc/phd-eligibility";
import { isPhdApartment } from "@/lib/calc/phd-housing-term";
import { phdClause } from "@/lib/calc/phd-housing-term";
import { derivePre1990PlainHousePhdLandPricePerSqmAtAcq } from "@/lib/calc/transfer-pre1990-phd-bridge";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { resolveSec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
import type { Sec164_7PriorInputs } from "@/lib/tax-engine/sec164-7-proviso";
import type { Sec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** §164⑦의 「취득」일 — 이월과세(§97의2)는 증여자 취득일 */
export function phdCompareDateOf(asset: AssetForm): string {
  return asset.acquisitionCause === "carryover_gift" ? (asset.carryover?.donorAcquisitionDate ?? "") : asset.acquisitionDate;
}

/**
 * 토지·건물을 다른 날 취득했는가 — 「취득당시」가 하나가 아니라 준용 산정을 하지 않는다(⑧ 차단 유지).
 * 이월과세는 수증자 쪽 취득일(증여 등기접수일)과 비교한다 — 화면이 넘기는 사본은 `acquisitionDate`가 증여자 취득일로 바뀌어 있다.
 */
function hasSeparateLandDate(asset: AssetForm): boolean {
  const own = asset.acquisitionCause === "carryover_gift" ? asset.carryover?.giftRegistryDate : asset.acquisitionDate;
  return !!asset.hasSeperateLandAcquisitionDate && !!asset.landAcquisitionDate && !!own && asset.landAcquisitionDate !== own;
}

/** 전기 자료의 기준 — 취득일·최초공시일·지번. 하나라도 바뀌면 전기 고시분이 달라진다. */
export function phdPriorBasisOf(asset: AssetForm): string {
  return [phdCompareDateOf(asset), asset.phdFirstDisclosureDate, asset.addressJibun ?? ""].join("|");
}

/** 저장된 전기 자료 — 적용할 때의 기준이 지금과 다르면 없는 것으로 본다. 빈 칸은 0이 아니라 미입력이다. */
export function phdPriorInputs(asset: AssetForm): Sec164_7PriorInputs {
  if (!asset.phdPriorBasis || asset.phdPriorBasis !== phdPriorBasisOf(asset)) return {};
  return {
    priorLandPricePerSqm: parseAmount(asset.phdPriorLandPricePerSqm) || undefined,
    priorBuildingStdPrice: asset.phdPriorBuildingStdPrice ? parseAmount(asset.phdPriorBuildingStdPrice) : undefined,
    stdPriceAdjustMonths: parseAmount(asset.phdAdjustMonths) || undefined,
  };
}

/**
 * 준용 판정에 넣을 사실(전기 자료 제외). §164⑦ 대상이 아니거나 합계를 낼 수 없으면 null.
 * 화면이 그릴 때마다 부르므로 던지지 않는다 — 날짜를 고쳐 치는 도중에는 `2005-04-00`이 들어온다.
 * 합계 식은 엔진(`calcPreHousingDisclosureGain`)과 같다(면적 곱셈을 절사하지 않는다).
 */
export function phdProvisoFacts(asset: AssetForm, transferDate: string) {
  if (asset.assetKind === "housing" && asset.isMixedUseHouse) return null;
  const compareDate = phdCompareDateOf(asset);
  if (!isPhdEligible(compareDate, asset.phdFirstDisclosureDate)) return null;
  const acquisitionDate = toOptionalDate(compareDate);
  const firstDisclosureDate = toOptionalDate(asset.phdFirstDisclosureDate);
  const landArea = parseFloat(asset.acquisitionArea) || 0;
  const landAtAcq =
    parseAmount(asset.phdLandPricePerSqmAtAcq) || (derivePre1990PlainHousePhdLandPricePerSqmAtAcq(asset, transferDate) ?? 0);
  const landAtFirst = parseAmount(asset.phdLandPricePerSqmAtFirst);
  if (!acquisitionDate || !firstDisclosureDate || !(landArea > 0) || !(landAtAcq > 0) || !(landAtFirst > 0)) return null;
  return {
    sumAtAcq: landAtAcq * landArea + parseAmount(asset.phdBuildingStdPriceAtAcq),
    sumAtFirst: landAtFirst * landArea + parseAmount(asset.phdBuildingStdPriceAtFirst),
    landArea,
    acquisitionDate,
    firstDisclosureDate,
  };
}

/** `separate_dates` = 준용 대상인데 토지·건물 취득일이 달라 계산하지 않는 경우 */
export type PhdProviso = Sec164_7Proviso | { kind: "separate_dates" };

export function resolvePhdProviso(asset: AssetForm, transferDate: string): PhdProviso {
  const facts = phdProvisoFacts(asset, transferDate);
  if (!facts) return { kind: "not_applicable" };
  const proviso = resolveSec164_7Proviso({ ...facts, ...phdPriorInputs(asset) });
  return proviso.kind !== "not_applicable" && hasSeparateLandDate(asset) ? { kind: "separate_dates" } : proviso;
}

/**
 * 준용이 필요한데 계산할 수 없을 때의 안내(⑤·⑧ 공용). 계산하거나 준용 대상이 아니면 null.
 * `assist` — 환산이 아닌 방식의 계산 보조 카드(끌 3-시점 환산이 없다).
 */
export function phdProvisoBlockMessage(asset: AssetForm, transferDate: string, assist = false): string | null {
  const { kind } = resolvePhdProviso(asset, transferDate);
  if (kind !== "needs_input" && kind !== "separate_dates") return null;
  const clause = phdClause(isPhdApartment(asset));
  const head = `취득당시 기준시가 합계와 최초공시 당시 기준시가 합계가 같습니다 — 소득세법 시행령 ${clause} 산식 괄호 단서에 따라 §164⑧을 준용해야 합니다.`;
  const direct = assist
    ? "취득시 기준시가를 직접 입력하세요."
    : asset.acquisitionCause === "carryover_gift"
      ? "환산 방식을 「일반 기준시가 환산」으로 바꾸고 취득시 기준시가를 직접 입력하세요."
      : `3-시점 환산(${clause})을 끄고 취득시 기준시가를 직접 입력하세요.`;
  return kind === "separate_dates"
    ? `${head} 토지와 건물의 취득일이 달라 준용 가액을 계산하지 않습니다 — ${direct}`
    : `${head} 「§164⑧ 준용 가액 계산」 버튼을 눌러 전기(취득 직전 고시분)의 토지 단가·건물 기준시가와 기준시가 조정월수를 채우세요. 이미 산정한 가액이 있으면 ${direct}`;
}
