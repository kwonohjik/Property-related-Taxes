/**
 * STEP 7 산출세액 결정과 그에 따르는 고지 — `transfer-tax.ts`에서 분리(800줄 정책).
 */
import { RATE_SPECIAL_REDUCTION_IDS } from "./transfer-reductions/income-deduction-router";
import { resolveSplitAwareTax, buildCalculatedTaxStep } from "./transfer-tax-split-rate";
import { adoptedSplitReductionTiers } from "./transfer-tax-split-reduction-parts";
import { basicOrdersOf, resolveFavorableTax, TOTAL_BURDEN_TIE_NOTICE } from "./transfer-tax-104-5-after-reduction";
import type { BasicOrder } from "./transfer-tax-104-5-after-reduction";
import { selectActiveIncomeDeduction, applyIncomeDeductionSurtax } from "./transfer-tax-income-deduction-details";
import { resolveTaxBeforeIncomeDeduction } from "./transfer-tax-income-deduction-surtax-step";
import { singleAssetReductions } from "./transfer-tax-single-asset-reductions";
import { splitPartBasicUnits } from "./transfer-tax-split-part-seeds";
import { keepsDefaultPartOrder, reductionPartWiseOf } from "./reduction-part-wise";
import { unsold98RateNotices } from "./transfer-tax-unsold98-rate-notice";
import { unsoldExcessLandRateNotice } from "./transfer-reductions/unsold-hybrid-p4";
import { housingReductionExcessLandNotice } from "./transfer-reductions/excess-land-scope";
import { appurtenantLand2xNotice } from "./transfer-reductions/new-housing-appurtenant-land-2x";
import { transferRateEraNotices } from "./transfer-tax-rate-era-notice";
import { buildingSec164ApportionNotice, houseLandSec164Notice, landBeforeBuildingAcquisitionRateNotice } from "./transfer-tax-appurtenant-land";
import { landRebuildNoticeOf } from "./transfer-tax-rebuild-notice";
import type { runSurchargeAndLandSteps } from "./transfer-tax-precalc";
import type { runIncomeAndBaseSteps } from "./transfer-tax-income-steps";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { calcTax } from "./transfer-tax-rate-calc";
import type { TransferTaxInput, TransferTaxResult, CalculationStep } from "./types/transfer.types";

export function runCalculatedTaxStep(args: {
  input: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  parsedRates: ParsedRates;
  multiHouseSurchargeResult: ReturnType<typeof runSurchargeAndLandSteps>["multiHouseSurchargeResult"];
  splitDetail: TransferTaxResult["splitDetail"];
  incomeDeduction: ReturnType<typeof runIncomeAndBaseSteps>["incomeDeduction"];
  taxRateInputBase: TransferTaxInput;
  taxableGain: number;
  longTermHoldingDeduction: number;
  transferIncome: number;
  basicDeduction: number;
  taxBase: number;
  longResidenceBasic: number;
  longResidenceHouseCap: number | undefined;
  transferIncomeBefore993: number;
  longResidenceBasicBeforeReduction: number;
  longResidenceHouseCapBeforeReduction: number | undefined;
  nblDeferralNoticeFor: (r: ReturnType<typeof calcTax>) => string | undefined;
  steps: CalculationStep[];
  warnings: string[];
}) {
  const {
    input, effectiveInput, parsedRates, multiHouseSurchargeResult, splitDetail, incomeDeduction, taxRateInputBase,
    taxableGain, longTermHoldingDeduction, transferIncome, basicDeduction, taxBase, longResidenceBasic, longResidenceHouseCap, steps, warnings,
  } = args;

  // STEP 7: 산출세액
  // selfOwns="land_only" 시 단기/장기 세율 판정은 토지 취득일 기준 (소령 §166⑥)
  // P3 특칙: §98의3④·§98의5③·§98의6③ — 적격 시 단기세율(§104①2·3호) 배제 (세율 §104①1호 강제)
  // 겸용 배율 초과 토지 카드(`incomeDeductionShare`)는 주택이 아니라 세율 특칙이 닿지 않는다 — 소득금액 차감만 받는다.
  const rateSpecialActive =
    input.incomeDeductionShare === undefined &&
    incomeDeduction.eligibleId !== undefined &&
    RATE_SPECIAL_REDUCTION_IDS.includes(incomeDeduction.eligibleId);
  // P5: §98①1호 — 세율 20% 단일 강제 (§104① 불구)
  const flatRate20Active = incomeDeduction.eligibleId === "unsold_98";
  const taxRateInput = flatRate20Active
    ? { ...taxRateInputBase, forceFlatRate20: true }
    : rateSpecialActive
      ? { ...taxRateInputBase, suppressShortTermRate: true, suppressShortTermRateBy: incomeDeduction.eligibleId as TransferTaxInput["suppressShortTermRateBy"] }
      : taxRateInputBase;
  // 토지·건물 취득일이 다른 split 자산은 파트별 세율 + §104⑤ 비교과세 (transfer-tax-split-rate.ts)
  const partReductionTiers = adoptedSplitReductionTiers(input, effectiveInput, splitDetail); // §103② — 감면 제외 파트에 기본공제 먼저
  const resolveTax = (choice: Parameters<Parameters<typeof resolveFavorableTax>[2]>[0]) => resolveSplitAwareTax({
    taxBase, transferIncome, basicDeduction, longResidenceBasic, longResidenceHouseCap, splitDetail, parsedRates, taxRateInput, multiHouseSurchargeResult, partReductionTiers, ...choice,
  });
  /** 파트가 만들어지고 감면소득이 파트에 나뉘는 자산만 파트 순서를 고른다 — 다건 배분 단위와 같은 술어다. */
  function orderedPartCount(): number {
    if (!splitDetail) return 0;
    const units = splitPartBasicUnits({ taxBase, transferIncome, basicDeduction, splitDetail, parsedRates, taxRateInput, multiHouseSurchargeResult });
    if (!units) return 0;
    const r = reduce(resolveTax({}));
    const partWise = reductionPartWiseOf(r.reductionTypeApplied, { ...r, unsold992Detail: r.hybridTaxDetail });
    const keepsDefault = keepsDefaultPartOrder(!!r.reductionTypeApplied || (r.reducibleIncome ?? 0) > 0, partWise, units.map((u) => u.key));
    return keepsDefault ? 0 : units.length;
  }
  // 파트 사이의 기본공제 순서(토지·건물 분리)와 감면율 순서는 감면까지 끝낸 총 부담이 가장 작은 것을 쓴다. 후보가 하나면 그대로다.
  const reduce = (tax: ReturnType<typeof resolveTax>) =>
    singleAssetReductions({ input, effectiveInput, parsedRates, taxableGain, longTermHoldingDeduction, basicDeduction, taxBase, splitDetailForRate: splitDetail }, tax);
  const orders = basicOrdersOf(orderedPartCount(), partReductionTiers);
  // 소득금액 차감형의 농특세는 (감면 전 − 감면 후) × 20%라 감면 전 세액이 순서마다 다르면 부담이 갈린다 — 다건 집계의 순서 후보도 총세액으로 고른다.
  const activeDeduction = selectActiveIncomeDeduction(incomeDeduction);
  const surtaxOf = (order: BasicOrder, tax: ReturnType<typeof resolveTax>) =>
    activeDeduction
      ? applyIncomeDeductionSurtax(incomeDeduction, activeDeduction, {
          before: resolveTaxBeforeIncomeDeduction({ ...args, splitDetailForRate: splitDetail, taxRateInput }, order).calculatedTax,
          after: tax.calculatedTax,
        }).ruralSurtax
      : 0;
  /** 감면이 산출세액 전부면 1호 · 2호가 감면 후 0원 동률일 수 있다 — 총 납부세액으로 갈라야 한다. */
  const fullyReduced = () => {
    const tax = resolveTax({});
    const { reductionAmount } = reduce(tax);
    return reductionAmount > 0 && reductionAmount >= tax.calculatedTax;
  };
  // 감면 순위가 있으면 후보가 하나여도 §104⑤ 감면 차감 후 비교를 거친다.
  const favorable = partReductionTiers || orders.length > 1 || (!input.skipBasicDeduction && fullyReduced()) ? resolveFavorableTax(input, orders, resolveTax, reduce, surtaxOf) : undefined;
  const taxResult = favorable?.tax ?? resolveTax({});
  if (favorable?.byTotalBurden) warnings.push(TOTAL_BURDEN_TIE_NOTICE);
  if (splitDetail) splitDetail.partRateBasisApplied = taxResult.partRateBasisApplied; // D1-3 「세율 기산일」 표시 게이트
  if (rateSpecialActive && taxResult.splitPartDetail?.chosen === "per_asset") warnings.push(unsoldExcessLandRateNotice(incomeDeduction.eligibleId!));
  // §98①1호 — 중과 우선(Q-11 (b)) 또는 기본세율 비교(Q-10 (b)) 고지. 비교값은 같은 경로·같은 과세표준에서 20% 강제만 뺀 산출세액이다.
  warnings.push(...unsold98RateNotices({
    flatRate20Active, taxRateInput, multiHouseSurchargeResult, surchargeSpecialRules: parsedRates.surchargeSpecialRules, flatRateTax: taxResult.calculatedTax,
    generalRateTax: () => resolveSplitAwareTax({ taxBase, transferIncome, basicDeduction, longResidenceBasic, longResidenceHouseCap, splitDetail, parsedRates, taxRateInput: taxRateInputBase, multiHouseSurchargeResult, partReductionTiers }).calculatedTax,
  }));
  // NH-22 — §99·§99의3 딸린 토지가 연면적의 2배를 확정적으로 넘으면 확인 필요 고지(세액 불변 — 안분 방법이 법령에 없다).
  const land2xNotice = appurtenantLand2xNotice(input.reductions, incomeDeduction.appliedId);
  if (land2xNotice) warnings.push(land2xNotice);
  // §98의3·5·6·7·8·§99의2 × 배율 초과 부수토지 — 감면 대상에 넣었거나(확인 안내) 뺀(§99의2 감면대상기존주택) 사실.
  const excessLandNotice = housingReductionExcessLandNotice({ eligibleId: incomeDeduction.eligibleId, input, splitDetail });
  if (excessLandNotice) warnings.push(excessLandNotice);
  // US-10·US-11·Q-30 (b) — 세율표·표1 연혁 미지원 고지(세액 불변). 장특은 실제 공제가 걸렸을 때만.
  warnings.push(...transferRateEraNotices({
    transferDate: effectiveInput.transferDate,
    propertyType: effectiveInput.propertyType,
    householdHousingCount: effectiveInput.householdHousingCount,
    redevelopmentRightCount: (effectiveInput.presaleRights ?? []).filter((r) => r.type === "redevelopment_right").length,
    hasLongTermDeduction: longTermHoldingDeduction > 0,
  }));
  const nblDeferralNotice = args.nblDeferralNoticeFor(taxResult);
  if (nblDeferralNotice) warnings.push(nblDeferralNotice);
  // D2(계획서 §12 D2-Q1) — 건물 상속·증여 전에 취득한 토지의 세율 기산이 건물 취득일로 정해져 구간이 갈린 사실 고지(세액 불변).
  const landBeforeBuildingNotice = landBeforeBuildingAcquisitionRateNotice(effectiveInput, splitDetail);
  if (landBeforeBuildingNotice) warnings.push(landBeforeBuildingNotice);
  // D2-4(계획서 §13 Q-D24-1) — 건물 취득가액 단서 2호 비교(영 §164⑦ 건물 몫 안분)가 돈 경우의 방법·한계 고지(세액 불변).
  // D1-H(계획서 transfer-house-land-163-9-2.plan.md) — 주택 부수토지 단서 2호 비교의 방법·한계 또는 비교하지 않은 사실(세액 불변).
  // 해석 (5) 구주택 멸실·신축 통산 — 파트별 세율 판정을 거쳤으면 두 구간·합산 개월과 확인 필요, 자산 단위 세율로 후퇴했으면 반영되지 않았다는 확인 필요(세액 불변).
  const rebuildNotice = landRebuildNoticeOf(effectiveInput, splitDetail);
  for (const n of [buildingSec164ApportionNotice(splitDetail), houseLandSec164Notice(effectiveInput, splitDetail), rebuildNotice]) if (n) warnings.push(n);
  steps.push(buildCalculatedTaxStep(taxResult, taxBase));

  return { taxResult, taxRateInput, basicOrder: favorable?.order };
}
