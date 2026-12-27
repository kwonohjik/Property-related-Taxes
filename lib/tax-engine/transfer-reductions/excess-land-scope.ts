/**
 * 주택 감면(§98의3·5·6·7·8 · §99의2) × 주택 부수토지 **배율 초과분** — 감면 대상 범위 leaf.
 * 계획서: `docs/00-pm/housing-reduction-excess-land.plan.md` (사용자 결정 2026-12-25 — Q-1 A · Q-2 A · Q-3 A)
 *
 * - **§99의2 감면대상기존주택**(1세대1주택자에게서 산 주택): 조특령 §99의2③이 「건물이 정착된 면적에 지역별로 정하는 배율을 곱하여 산정한 면적 **이내의 토지**」만
 *   포함한다 ⇒ 초과분 소득을 감면에서 뺀다. 배율은 같은 조 ④의 **5배(도시지역)·10배(그 밖)** 고정이다 — 비과세·비사업용 판정(소득세법 시행령 §154⑦)은
 *   2022.1.1. 이후 수도권 주거·상업·공업지역이 3배라 둘이 다르다(3배~5배 구간은 비사업용 토지이지만 감면 대상).
 * - **나머지**: 면적 문언이 없다. §98의3은 「부수토지에 대한 면적 제한은 없으나 실제 미분양주택의 부수토지로 사용되는 부분에 대하여만 적용」한다는 회신이 있다
 *   (재산세과-1450·1685·861 · 부동산거래관리과-841 — 과밀억제권역 밖) ⇒ 초과분도 넣고 확인을 안내한다.
 */
import { round2 } from "../area-utils";
import { appurtenantLandFactsOfInput, housingExcessAreaOfInput } from "../housing-excess-split";
import { safeMultiplyThenDivide } from "../tax-utils";
import { REDUCTION_METADATA } from "./metadata";
import { markedReductionType } from "../transfer-reduction-choice";
import type { SplitGainResult, SplitNonBusinessLandPart } from "../types/transfer-split-gain.types";
import type { TransferTaxInput } from "../types/transfer.types";

type Row = { type: string; [key: string]: unknown };

/** 조특령 §99의2④1호 — 도시지역 안의 토지 배율. 2호(그 밖)는 10배. */
const URBAN_MULTIPLIER_99_2 = 5;

/** 배율 초과분도 감면 대상에 넣는 조문(면적 문언 없음). §99·§99의3은 「연면적 2배」 문언이 따로 있어 넣지 않는다. */
export const EXCESS_LAND_INCLUDED_IDS: ReadonlySet<string> = new Set(["unsold_98_3", "unsold_98_5", "unsold_98_6", "unsold_98_7", "unsold_98_8"]);

/** 이 감면 선언이 §99의2 감면대상기존주택인가 */
export function isExistingHouse992(r: { type: string }): boolean {
  return r.type === "unsold_99_2" && (r as Row).houseType992 === "existing_one_house";
}

const netIncomeOf = (nb: SplitNonBusinessLandPart): number => (nb.taxableGainAfterProration ?? nb.gain) - nb.longTermDeduction;

/**
 * §99의2 감면대상기존주택 — 감면 대상에서 뺄 배율 초과 토지 소득(장특 차감 후). 해당이 없으면 undefined.
 * `whole`: 비사업용으로 나눈 초과분 전부가 빠진다(두 배율이 같다). 아니면 그중 5배·10배를 넘는 면적의 몫만이다.
 */
export function excluded992LandIncome(
  reductions: ReadonlyArray<{ type: string }> | undefined,
  splitDetail: SplitGainResult | undefined,
): { income: number; whole: boolean } | undefined {
  const nb = splitDetail?.nonBusinessLandPart;
  if (!nb || !reductions?.some(isExistingHouse992)) return undefined;
  const income = netIncomeOf(nb);
  if (income <= 0) return undefined; // 초과분 차손은 감면 대상 소득을 늘리지 않는다
  const multiplier = Math.max(nb.appliedMultiplier, URBAN_MULTIPLIER_99_2);
  if (multiplier === nb.appliedMultiplier) return { income, whole: true };
  const landArea = round2(nb.limitArea + nb.excessArea);
  const excess992 = Math.max(0, round2(landArea - round2((nb.limitArea / nb.appliedMultiplier) * multiplier)));
  // 같은 토지라 소득은 면적에 비례한다 — 면적은 소수 둘째 자리라 정수로 바꿔 나눈다.
  const share = safeMultiplyThenDivide(income, Math.round(excess992 * 100), Math.round(nb.excessArea * 100));
  return share > 0 ? { income: share, whole: false } : undefined;
}

/**
 * 5년 후 차감(`reductionExcludedIncome`) — 배율 초과 토지 파트의 소득이 `nbIncome`(차손 통산 뒤)일 때 그중 감면 대상 몫. 해당하지 않으면 undefined.
 * 주택 쪽이 순차손이면 자산 안에서 초과 토지가 그 차손을 먼저 받는다 — 그 뒤 금액에서 제외 몫을 뺀 비율을 쓴다. 두 배율이 같으면(전부 제외) 항상 0이다.
 */
export function eligibleExcessLandIncome(splitDetail: SplitGainResult | undefined, nbIncome: number): number | undefined {
  const nb = splitDetail?.nonBusinessLandPart;
  const excluded = nb?.reductionExcludedIncome ?? 0;
  if (!nb || excluded <= 0) return undefined;
  const selfOwns = splitDetail?.selfOwns ?? "both";
  const net = (p: { gain: number; taxableGainAfterProration?: number; longTermDeduction: number }) => (p.taxableGainAfterProration ?? p.gain) - p.longTermDeduction;
  const house = (selfOwns === "building_only" ? 0 : net(splitDetail!.land)) + (selfOwns === "land_only" ? 0 : net(splitDetail!.building));
  const own = net(nb) + Math.min(0, house);
  if (own <= excluded || nbIncome <= 0) return 0;
  return safeMultiplyThenDivide(nbIncome, own - excluded, own);
}

/** 결과 카드 한 줄 — 감면 대상에서 뺀 토지 소득 */
export const excluded992LandStep = (income: number) => ({
  label: "배율 초과 토지 제외 (조특령 §99의2③·④)",
  value: income,
  formula: `건물 정착면적의 5배(도시지역 밖은 10배)를 넘는 토지의 양도소득금액 ${income.toLocaleString("ko-KR")}은 감면 대상에서 뺐습니다`,
});

export const EXISTING_HOUSE_992_EXCESS_NOTICE =
  "조특법 §99의2 1세대1주택자의 주택(감면대상기존주택)은 건물 정착면적의 5배(도시지역 밖은 10배) 이내의 부수토지까지만 감면 대상이라(조특령 §99의2③·④), " +
  "이 배율을 넘는 토지의 소득은 감면에서 제외했습니다.";

export const EXISTING_HOUSE_992_NOT_SEPARATED_NOTICE =
  "조특법 §99의2 1세대1주택자의 주택(감면대상기존주택)은 건물 정착면적의 5배(도시지역 밖은 10배) 이내의 부수토지까지만 감면 대상입니다(조특령 §99의2③·④). " +
  "이 계산은 배율을 넘는 토지의 소득을 따로 나누지 않아(용도지역·토지면적·정착면적이 없거나 분리 계산 대상이 아닌 입력) 감면에서 제외하지 못했습니다 — 대지가 넓은 단독주택 등은 확인이 필요합니다.";

/** 배율 초과분을 감면 대상에 넣은 사실의 안내(세액 불변) — 조문마다 근거가 다르다. */
export function excessLandIncludedNotice(reductionId: string): string {
  const article = REDUCTION_METADATA[reductionId as keyof typeof REDUCTION_METADATA]?.article ?? reductionId;
  const basis =
    reductionId === "unsold_98_3"
      ? "조특법 §98의3은 수도권과밀억제권역 밖이면 「부수토지에 대한 면적 제한은 없으나 실제 미분양주택의 부수토지로 사용되는 부분에 대하여만 적용」한다는 회신(재산세과-861, 2009.11.26. 등)에 따른 것입니다. "
      : `${article}에는 부수토지 면적 제한이 없고 직접 다룬 해석례는 찾지 못해, 조특법 §98의3에 관한 회신(재산세과-861, 2009.11.26. 등 — 면적 제한 없음)과 같은 방식으로 계산했습니다. `;
  return (
    `주택 부수토지 배율을 넘는 토지의 소득도 ${article} 감면 대상에 넣어 계산했습니다. ${basis}` +
    "실제 주택 부수토지로 사용하지 않은 부분이 있으면 그 몫은 감면 대상이 아니므로 확인이 필요합니다."
  );
}

/** 적용한 감면과 배율 초과 토지의 안내 — 없으면 undefined. */
export function housingReductionExcessLandNotice(args: {
  /** 실제로 적용되는 감면 조문(`eligibleId`) */
  eligibleId: string | undefined;
  input: TransferTaxInput;
  splitDetail: SplitGainResult | undefined;
}): string | undefined {
  const { eligibleId, input, splitDetail } = args;
  if (!eligibleId) return undefined;
  // 겹친 감면(§127⑦) 중 다른 감면을 골라 계산한 결과면 이 감면은 적용되지 않는다
  const marked = markedReductionType(input.reductions ?? []);
  if (marked !== undefined && marked !== eligibleId) return undefined;
  const nb = splitDetail?.nonBusinessLandPart;
  const row = input.reductions?.find((r) => r.type === eligibleId);
  if (row && isExistingHouse992(row)) {
    if (excluded992LandIncome(input.reductions, splitDetail)) return EXISTING_HOUSE_992_EXCESS_NOTICE;
    if (input.selfOwns === "building_only") return undefined; // 본인 소득에 토지가 없다
    const { zone, footprintM2, landAreaM2 } = appurtenantLandFactsOfInput(input);
    const areaKnown = zone !== undefined && footprintM2 > 0 && landAreaM2 > 0;
    return nb || (areaKnown && housingExcessAreaOfInput(input) <= 0) ? undefined : EXISTING_HOUSE_992_NOT_SEPARATED_NOTICE;
  }
  if (!nb || netIncomeOf(nb) <= 0) return undefined;
  return EXCESS_LAND_INCLUDED_IDS.has(eligibleId) || eligibleId === "unsold_99_2" ? excessLandIncludedNotice(eligibleId) : undefined;
}
