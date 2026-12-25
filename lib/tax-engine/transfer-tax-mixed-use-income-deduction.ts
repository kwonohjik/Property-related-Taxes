/**
 * 겸용주택 × 조특법 §99·§99의3·§98의3~§98의8 양도소득금액 차감 (§99 리뷰 NH-33 · Q-14 (a) · NH-75 / §98 시리즈 리뷰 US-13 · Q-14 (a)).
 *
 * ## 종전 결함
 *
 * 겸용 경로는 §99·§99의3 선택을 «차감형은 계산하지 않고 고지»(`transfer-tax-mixed-use-totals.ts`)로만 다뤘다. 그런데 같은 함수가
 * §97의5 감면 대상 소득은 주택분으로 한정해 계산한다. 선택한 §99·§99의3 입력(감면 패널의 15개 이상 칸)은 ⑫·⑭를 지나 엔진 입력까지 오지만
 * 겸용 엔진이 읽지 않아 조용히 버려졌다(NH-75 — 세액 영향은 NH-33과 같은 값).
 *
 * ## 계산 (사용자 결정 Q-14 (a) — 주택분에서 계산)
 *
 * 조특법 §99①·§99의3①은 «신축주택»(주택에 딸린 토지 포함 — 조특령 §99의3②1호가 소득세법 §95① 준용)의 양도소득금액에서 일정액을
 * 차감한다(소득세법 §90②). 겸용주택에서 주택으로 보는 부분은 주택분(주택 + 그 부수토지)뿐이다(소득세법 시행령 §160①·§161⑤ — 상가분은
 * 일반 건물·토지이므로 «주택» 감면 대상이 아니다). 그래서 단건 경로(`transfer-tax-income-steps.ts` STEP 4.6)와 **같은 라우터**
 * (`resolveIncomeDeduction`)를 **주택분 양도소득금액**을 기초로 불러 그 금액을 주택분에서만 뺀다.
 *   · 5년 이내 양도: 주택분 양도소득금액 전액 차감(라우터가 정한다)
 *   · 5년 후 양도: 기준시가 안분 — 감면 입력의 취득·5년·양도 시 기준시가(`standardPriceAt…`)로 라우터가 정한다
 *   · 비과세 부분·상가분은 주택분 소득에 들어 있지 않아 차감되지 않는다.
 *   · 배율 초과 비사업용 토지분: §99·§99의3은 차감하지 않는다(「연면적 2배」 문언이 따로 있다). §98의3·5·6·7·8은 부수토지 면적 문언이 없어 일반 주택과 같이
 *     **주택 부수토지에서 온 초과분**도 차감 대상에 넣는다(재산세과-861 등 · 사용자 결정 2026-12-25 Q-3 A — `excess-land-scope.ts`). 상가 토지에서 온 몫은 넣지 않는다.
 *
 * 파트 간 차손 통산(시행령 §167의2①)이 있으면 차감액을 다건 합산과 **같은 leaf**(`reducibleShiftOf`)로 안분한다 —
 * 시행령 §167의2②: 통산받은 차손을 «순양도소득금액 : 감면소득금액» 비율로 안분해 감면소득금액을 줄인다.
 *
 * ## 농어촌특별세 · 중과
 *
 * · 농특세: 단건 STEP 7.5와 같은 leaf(`applyIncomeDeductionSurtax`) — (차감 전 산출세액 − 차감 후 산출세액) × 20%.
 * · 중과 배제: 별도(`transfer-tax-mixed-use-reduction-surcharge.ts` — NH-09)가 같은 조문으로 선판정한다.
 *
 * ## §98 시리즈 (리뷰 US-13 · Q-14 (a) 사용자 결정 2026-11-08)
 *
 * §98의3·§98의5·§98의6·§98의7·§98의8도 같은 라우터·같은 주택분 소득으로 계산한다(`MIXED_INCOME_DEDUCTION_COMPUTED_IDS`).
 *   · 기준시가 축은 A1 — 감면 카드의 취득시·5년 시점·양도시 기준시가를 「주택부분 + 부수토지」 가격으로 받는다(NH-33과 같은 규약,
 *     감면 패널이 겸용 자산에 안내한다). 겸용 경로는 2022.1.1. 이후 양도만 받아 5년 이내(세액감면형) 분기는 닿지 않는다.
 *   · 토지 선보유분: 산식은 확정 판결 노선(전체 양도소득금액 · 신축주택 취득당시 기준시가)을 유지하고 안내만 한다(Q-7 (b)).
 *
 * ## 이 파일이 다루지 않는 것
 *
 * §98(세율 특칙)·§99의2·§98의4는 «계산하지 않고 고지»한다(`computeMixedUsePostTax`). §98의2(장특·세율 특칙)는 `transfer-tax-mixed-use-unsold982.ts`가 계산한다.
 */

/**
 * Q-7 (b) 안내 — 토지를 신축주택보다 먼저 취득한 §98의3 겸용(자기건설 등). 세액 불변. 유리·불리 표현은 쓰지 않는다.
 * 리뷰 `unsold-98-series-review-2026-11.md` §3 Q-7 결정(2026-11-06): 엔진 산식은 현행을 유지하고 두 노선을 함께 적는다.
 */
export const UNSOLD_983_LAND_PRIOR_NOTICE =
  "조특법 §98의3 차감은 주택부분 양도소득금액 전체(토지를 신축주택보다 먼저 취득한 기간의 토지 양도소득 포함)와 신축주택 취득 당시 " +
  "기준시가로 계산했습니다(서울행정법원 2017구단61723 → 서울고법 2019누38627 → 대법원 2019두58353 심리불속행). 국세청·조세심판원은 " +
  "토지 취득일부터 신축주택 취득일 전일까지 발생한 토지의 양도소득금액을 감면에서 제외하고 5년 후 산식의 취득 당시 기준시가를 토지 " +
  "취득 당시 값으로 봅니다(재산세과-1450 · 조심2011전1378 · 재산세과-514).";

export function mixedLandPriorNotice(
  resolution: IncomeDeductionResolution | undefined,
  asset: Pick<MixedUseAssetInput, "landAcquisitionDate" | "buildingAcquisitionDate">,
): string | undefined {
  if (resolution?.appliedId !== "unsold_98_3" || resolution.reducible <= 0) return undefined;
  return asset.landAcquisitionDate.getTime() < asset.buildingAcquisitionDate.getTime() ? UNSOLD_983_LAND_PRIOR_NOTICE : undefined;
}
import { RATE_SPECIAL_REDUCTION_IDS } from "./transfer-reductions/unsold-hybrid-p3";
import { REDUCTION_METADATA } from "./transfer-reductions/metadata";
import type { TransferReductionId } from "./transfer-reductions/types";
import { buildIncomeDeductionStep, resolveIncomeDeduction } from "./transfer-reductions/income-deduction-router";
import type { IncomeDeductionResolution } from "./transfer-reductions/income-deduction-router";
import { EXCESS_LAND_INCLUDED_IDS } from "./transfer-reductions/excess-land-scope";
import { reducibleShiftOf } from "./reducible-loss-share-core";
import { safeMultiplyThenDivide } from "./tax-utils";
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS, mixedHighValueJudgmentPrice } from "./transfer-tax-mixed-use-reduction-surcharge";
import { isHousingRatePart } from "./transfer-tax-mixed-use-clause2";
import type { MixedUseRatePart } from "./transfer-tax-mixed-use-totals";
import type { MixedUseHousingPart, MixedUseNonBusinessLandPart } from "./types/transfer-mixed-use.types";
import type { MixedUseApportionment, MixedUseAssetInput, MixedUseStep } from "./types/transfer-mixed-use.types";

/** 겸용 감면 선택 중 이 파일이 계산하는 것 — 없으면 undefined(라우터를 부르지 않는다). 미등기는 조특법 §129②로 적용하지 않는다. */
export function resolveMixedIncomeDeduction(args: {
  asset: MixedUseAssetInput;
  transferDate: Date;
  transferPrice: number;
  apportionment: MixedUseApportionment;
  /** 주택분 양도소득금액(장기보유특별공제 후 · 비과세 부분 제외) — 차감의 한도 기초 */
  housingIncome: number;
  /** 주택 부수토지 배율 초과분의 양도소득금액(`mixedHousingExcessLandIncome`) */
  excessLandIncome: number;
  isUnregistered: boolean;
  isOneHouseExempt: boolean;
}): MixedIncomeDeductionResolution | undefined {
  const { asset, transferDate, transferPrice, apportionment, housingIncome, excessLandIncome, isUnregistered } = args;
  const selected = (asset.reductions ?? []).filter((r) => MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(r.type));
  if (isUnregistered || selected.length === 0) return undefined;
  const resolve = (rows: typeof selected, transferIncome: number) => resolveIncomeDeduction(rows, {
    transferDate,
    // 감면 취득일 = 건물 취득일(겸용 §89 판정의 주택 부분 취득일) — NH-09 중과 배제 선판정과 같은 인자
    acquisitionDate: asset.buildingAcquisitionDate,
    assetContractDate: asset.assetContractDate,
    transferPrice,
    totalPropertyTransferPrice: mixedHighValueJudgmentPrice(asset, transferPrice, apportionment, args.isOneHouseExempt),
    acquisitionCause: asset.acquisitionCause,
    transferIncome,
  });
  const base = Math.max(0, housingIncome);
  const housingOnly = resolve(selected, base);
  const id = housingOnly.appliedId;
  if (id === undefined || excessLandIncome <= 0 || !EXCESS_LAND_INCLUDED_IDS.has(id)) return housingOnly;
  return { ...resolve(selected.filter((r) => r.type === id), base + excessLandIncome), excessLandIncome };
}

/** 라우터 결과 + 차감 대상에 넣은 배율 초과 토지 소득(넣지 않았으면 없음) */
export type MixedIncomeDeductionResolution = IncomeDeductionResolution & { excessLandIncome?: number };

/**
 * 세율 특칙(§98의3④2호 · §98의5③2호 · §98의6③2호 「세율: 「소득세법」 제104조제1항제1호에 따른 세율」)이 주택분에 걸리는 조문 — 일반 엔진 STEP 7과 같은 목록·같은 술어(`eligibleId`).
 * 겸용주택의 미분양주택 특례는 주택부분에만 적용한다(재산세과-1174) — 상가부분과 배율 초과 토지는 각자의 세율이다. §98의2는 `transfer-tax-mixed-use-unsold982.ts`가 정한다.
 */
export const mixedRateSpecialIdOf = (resolution: MixedIncomeDeductionResolution | undefined): string | undefined =>
  resolution?.eligibleId !== undefined && RATE_SPECIAL_REDUCTION_IDS.includes(resolution.eligibleId) ? resolution.eligibleId : undefined;

/** 위 특칙 때문에 주택분 단기보유 세율이 배제된 사실의 고지 — 보유 2년 이상이면 특칙이 세율을 바꾸지 않아 내지 않는다. */
export function mixedRateSpecialNotice(reductionId: string | undefined, housingRateYears: number): string | undefined {
  if (reductionId === undefined || housingRateYears >= 2) return undefined;
  const article = REDUCTION_METADATA[reductionId as TransferReductionId].article;
  return (
    `${article} 세율 특칙에 따라 주택부분(배율 이내 부수토지 포함)에는 단기보유 세율 대신 기본세율(소득세법 §104①1호)을 적용했습니다. ` +
    "상가부분과 배율을 넘는 토지에는 각자의 보유기간에 따른 세율을 적용했습니다."
  );
}

/** 비사업용 토지 파트 소득 중 **주택 부수토지**의 배율 초과분 몫 — 상가 토지에서 온 몫(OH-17 · 1구 · 기준면적 초과)을 뺀다. 차손이면 0. */
export function mixedHousingExcessLandIncome(
  nb: Pick<MixedUseNonBusinessLandPart, "transferGain" | "incomeAmount"> | null | undefined,
  housingPart: Pick<MixedUseHousingPart, "nonBusinessTransferredGain">,
): number {
  if (!nb || nb.transferGain <= 0 || nb.incomeAmount <= 0) return 0;
  const own = Math.min(nb.transferGain, Math.max(0, housingPart.nonBusinessTransferredGain));
  return safeMultiplyThenDivide(nb.incomeAmount, own, nb.transferGain);
}

/**
 * 주택분과 배율 초과 토지에 차감액을 나눠 뺀다 — 산식이 소득에 한 비율을 곱하는 것이라 소득 비례 배분이 산식과 같다(조특령 §40①).
 * 초과 토지는 비사업용 토지 파트(상가 토지에서 온 몫 포함) 단위로 통산되므로 그 파트의 통산 전후 소득으로 §167의2② 안분을 한다.
 */
export function applyMixedIncomeDeduction(args: {
  resolution: MixedIncomeDeductionResolution;
  before: { housingIncome: number; nonBizIncome: number };
  after: { housingIncome: number; nonBizIncome: number };
  rateParts?: MixedUseRatePart[];
}): { applied: number; excessLandApplied: number; housingIncome: number; nonBizIncome: number; rateParts?: MixedUseRatePart[] } {
  const { resolution, before, after, rateParts } = args;
  const excess = resolution.excessLandIncome ?? 0;
  const reducibleOnExcess = excess > 0 ? safeMultiplyThenDivide(resolution.reducible, excess, Math.max(0, before.housingIncome) + excess) : 0;
  const housing = applyHousingIncomeDeduction({
    reducible: resolution.reducible - reducibleOnExcess, housingBeforeOffset: before.housingIncome, housingAfterOffset: after.housingIncome, rateParts,
  });
  const shift = reducibleShiftOf({ loss: before.nonBizIncome - after.nonBizIncome, base: before.nonBizIncome }, reducibleOnExcess);
  const onExcess = Math.min(Math.max(0, reducibleOnExcess - shift), Math.max(0, after.nonBizIncome));
  return {
    applied: housing.applied + onExcess,
    excessLandApplied: onExcess,
    housingIncome: housing.housingIncome,
    nonBizIncome: after.nonBizIncome - onExcess,
    rateParts: onExcess > 0 ? housing.rateParts?.map((p) => (p.kind === "non_business_land" ? { ...p, income: p.income - onExcess } : p)) : housing.rateParts,
  };
}

/**
 * 통산 후 주택분 소득에서 뺄 차감액과 차감 후 주택분·세율 파트 소득.
 * `reducible`은 통산 **전** 주택분 소득 기준으로 라우터가 정한 값이다 — 통산으로 주택분 소득이 줄었으면 §167의2② 안분으로 줄인다.
 */
export function applyHousingIncomeDeduction(args: {
  reducible: number;
  housingBeforeOffset: number;
  housingAfterOffset: number;
  rateParts?: MixedUseRatePart[];
}): { applied: number; housingIncome: number; rateParts?: MixedUseRatePart[] } {
  const { reducible, housingBeforeOffset, housingAfterOffset, rateParts } = args;
  if (reducible <= 0 || housingAfterOffset <= 0) return { applied: 0, housingIncome: housingAfterOffset, rateParts };
  const shift = reducibleShiftOf({ loss: housingBeforeOffset - housingAfterOffset, base: housingBeforeOffset }, reducible);
  const applied = Math.min(Math.max(0, reducible - shift), housingAfterOffset);
  return {
    applied,
    housingIncome: housingAfterOffset - applied,
    rateParts: rateParts && deductFromHousingParts(rateParts, applied),
  };
}

/** 주택분 파트에서 차감액을 한 번만 뺀다 — 토지·건물로 갈렸으면(SR1225-23) 소득 비율로 나누고 나머지는 마지막 파트가 받는다. */
function deductFromHousingParts(rateParts: MixedUseRatePart[], applied: number): MixedUseRatePart[] {
  let leftIncome = rateParts.reduce((s, p) => s + (isHousingRatePart(p.kind) ? Math.max(0, p.income) : 0), 0);
  let left = applied;
  return rateParts.map((p) => {
    if (!isHousingRatePart(p.kind)) return p;
    const own = Math.max(0, p.income);
    const take = own === leftIncome ? left : safeMultiplyThenDivide(left, own, leftIncome);
    leftIncome -= own;
    left -= take;
    return { ...p, income: p.income - take };
  });
}

/** 결과 step — 단건 STEP 4.6과 같은 라벨·산식 문구(`buildIncomeDeductionStep`). 적용 불가여도 사유를 싣는다(조용히 버리지 않는다). */
export function buildMixedIncomeDeductionStep(
  resolution: MixedIncomeDeductionResolution,
  housingIncome: number,
  applied: number,
): MixedUseStep {
  const before = housingIncome + (resolution.excessLandIncome ?? 0);
  const s = buildIncomeDeductionStep(resolution, before, before - applied);
  return {
    id: "income-deduction-new-housing",
    title: `${s.label} (${resolution.excessLandIncome ? "주택분·배율 초과 부수토지" : "주택분"})`,
    legalBasis: s.legalBasis,
    values: [{ label: s.formula, value: s.amount, isResult: true }],
  };
}
