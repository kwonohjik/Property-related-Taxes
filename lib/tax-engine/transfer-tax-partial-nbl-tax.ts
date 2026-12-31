/**
 * 한 필지 중 일부만 비사업용인 토지의 §104⑤ 비교과세 — `transfer-tax-split-rate.ts`에서 분리(800줄 정책 · 동작 무변경).
 */
import { calculateProgressiveTax } from "./tax-utils";
import { calcTax } from "./transfer-tax-rate-calc";
import { computeBracketBreakdown } from "./transfer-tax-rate-calc";
import { allocateBasicDeductionAcrossParts } from "./transfer-tax-aggregate-helpers";
import { hasPartialNonBusinessLand } from "./transfer-tax-split-part-seeds";
import { partialNblIncome } from "./transfer-tax-split-part-seeds";
import { partialNblRateInputs } from "./transfer-tax-split-part-seeds";
import type { SplitPartRateContext, SplitPartRateResult } from "./transfer-tax-split-rate";
import type { TransferTaxInput } from "./types/transfer.types";

/**
 * 한 필지 중 **일부만** 비사업용인 토지 — §104⑤ 비교과세 (계획서 D-10 · P8).
 *
 * [법령 — §104⑤ 본문 **후단**]
 *   "이 경우 **제2호의 금액을 계산할 때** … **한 필지의 토지가 제104조의3에 따른 비사업용
 *    토지와 그 외의 토지로 구분되는 경우에는 각각을 별개의 자산으로 보아** 양도소득
 *    산출세액을 계산한다." (2018.1.1. 이후 양도분 · 대법원 2014.10.30. 2012두15371 취지)
 *
 * ⚠️ **양도일 게이트를 두지 않는다 — 결정 사항.** 후단은 2018.1.1. 신설이나(법률 제15225호 부칙 제1조 본문),
 *   2018.1.1. 전 양도분도 같은 계산을 한다(사용자 결정 2026-10-16 — 계획서 `transfer-104-5-latter-clause-start-date.plan.md` Q-1).
 *   그 시기 권위 자료(국세청 해석·조세심판)를 확보하지 못했다. 게이트를 넣으려면 같은 계획서 Phase 2 착수 조건을 먼저 충족할 것.
 *
 * 종전에는 `calcTax` T-2가 「누진(**전체** 과세표준) + 10%p × 비사토분」을 냈다(모델 A).
 * 1호(가산 없는 합산 누진)도 2호(호별 산출세액 합)도 아니어서 항상 MAX를 초과했다.
 *
 * **`calcTax`는 건드리지 않는다** — 호출부가 9곳이고 그 계약은 「자산 하나의 세액」이다.
 * 여기서 파트를 나눠 각각 `calcTax`에 위임하므로 **신규 세율 로직이 0**이다.
 *
 * @returns 부분 비사토가 아니면 `null`(호출부가 종전 경로로 후퇴)
 */
export function computePartialNblTax(
  ctx: SplitPartRateContext,
  fallback: () => ReturnType<typeof calcTax>,
): (ReturnType<typeof calcTax> & { splitPartDetail?: SplitPartRateResult }) | null {
  const input = ctx.taxRateInput;
  if (!hasPartialNonBusinessLand(input)) return null;
  const ratio = input.nonBusinessLandAreaRatio!;
  if (ctx.taxBase <= 0) return null;

  // 파트 소득은 면적비율로 나눈다 — 다건에서 파트 단위로 통산했으면(`partIncomeWeights`) 통산 후 파트 소득이다.
  // 기본공제는 split과 같은 규칙으로 세율 높은 파트부터 준다.
  // 그 기준으로 나눈 값이 분리 신고와 같다(계획서 `transfer-partial-nbl-loss-offset.investigation.plan.md` §6).
  const w = ctx.partIncomeWeights?.length === 2 ? ctx.partIncomeWeights : undefined;
  const { nbl: nblRateInput, other: otherRateInput } = partialNblRateInputs(input);
  const nblIncome = w ? w[0] : partialNblIncome(ctx.transferIncome, ratio, input.nonBusinessLandPartShare);
  const otherIncome = ctx.transferIncome - nblIncome;
  if (!w && (nblIncome <= 0 || otherIncome <= 0)) return null;
  const rateOf = (income: number, rateInput: TransferTaxInput) =>
    calcTax(Math.max(0, income), ctx.parsedRates, rateInput, ctx.multiHouseSurchargeResult).appliedRate;
  const allocation = allocateBasicDeductionAcrossParts(
    [
      { idx: 0, income: nblIncome, rate: rateOf(nblIncome, nblRateInput) },
      // 장기거주주택 초과분은 비사업용이 아닌 쪽(주택과 딸린 토지)에서만 뺀다.
      { idx: 1, income: otherIncome - (ctx.longResidenceBasic ?? 0), rate: rateOf(otherIncome, otherRateInput) },
    ],
    ctx.basicDeduction - (ctx.longResidenceBasic ?? 0),
  );
  const nblBasic = ctx.nationalPartBasic?.[0] ?? allocation.find((a) => a.idx === 0)?.amount ?? 0;
  const nblBase = nblIncome - nblBasic;
  const otherBase = ctx.taxBase - nblBase;

  // 2호 — 각 파트를 `calcTax`에 그대로 위임한다.
  //   비사토 파트: `ratio`를 1로 되돌려 자기 과세표준 **전량**에 §104①8호(+ §104① 후단) 적용
  //   그 외 파트 : 비사업용이 아니므로 §104①1호(2년 미만이면 2·3호)
  // 파트별 세율 판정 입력 — 아래 파트 상세가 **같은 객체**를 실어 보낸다(재구성 금지).
  const nblPart = calcTax(nblBase, ctx.parsedRates, nblRateInput, ctx.multiHouseSurchargeResult);
  const otherPart = calcTax(otherBase, ctx.parsedRates, otherRateInput, ctx.multiHouseSurchargeResult);
  const clause2 = nblPart.calculatedTax + otherPart.calculatedTax;
  // 1호 — 양도소득과세표준 합계액에 §55①에 따른 세율만. 가산이 없다.
  const clause1 = calculateProgressiveTax(ctx.taxBase, ctx.parsedRates.brackets);

  // ── 파트 상세 (P12 1단계) ───────────────────────────────────────────
  // **세액 판정에는 쓰지 않는다.** split 경로(`computeSplitPartTax`)와 **같은 형태**로
  // 파트를 내보내, 다건 `aggregateByGroup`이 §104⑤2호 본문의 **호별 합산** 단위를 잡을 수
  // 있게 한다(예규 「"자산별" = 각 호별로 합산한 자산」 — §1.6-A). 2단계에서 소비한다.
  //
  const splitPartDetail: SplitPartRateResult = {
    parts: [
      {
        kind: "non_business_land",
        // 한 필지 내부 분할이라 두 파트의 §104② 기산일은 같다(취득일이 하나다).
        basisDate: input.acquisitionDate,
        income: nblIncome,
        allocatedBasicDeduction: nblIncome - nblBase,
        taxBase: nblBase,
        calculatedTax: nblPart.calculatedTax,
        appliedRate: nblPart.appliedRate,
        rateClause: nblPart.rateClause,
        candidateClauses: nblPart.candidateClauses,
        bucketFlatRate: nblPart.bucketFlatRate,
        rateInput: nblRateInput,
        surchargeType: nblPart.surchargeType,
        surchargeRate: nblPart.surchargeRate,
        nblSurchargeExcluded: nblPart.nblSurchargeExcluded,
        nblSurchargeExcludedBy: nblPart.nblSurchargeExcludedBy,
        nonBusinessLandShortTerm: nblPart.nonBusinessLandShortTerm,
      },
      {
        // 비사업용이 아닌 나머지 토지 — split의 「토지」 파트와 같은 자리다.
        kind: "land",
        basisDate: input.acquisitionDate,
        income: otherIncome,
        allocatedBasicDeduction: otherIncome - otherBase,
        ...(ctx.longResidenceBasic ? { longResidenceBasic: ctx.longResidenceBasic } : {}),
        taxBase: otherBase,
        calculatedTax: otherPart.calculatedTax,
        appliedRate: otherPart.appliedRate,
        rateClause: otherPart.rateClause,
        candidateClauses: otherPart.candidateClauses,
        bucketFlatRate: otherPart.bucketFlatRate,
        rateInput: otherRateInput,
        surchargeType: otherPart.surchargeType,
        surchargeRate: otherPart.surchargeRate,
      },
    ],
    perAssetTotal: clause2,
    aggregateProgressive: clause1,
    // 아래 분기와 **같은 규약**(`clause1 >= clause2`이면 1호)을 쓴다.
    chosen: clause1 >= clause2 ? "aggregate" : "per_asset",
  };

  if (clause1 >= clause2) {
    const base = fallback();
    // 1호가 이겼고 값이 종전과 같으면 **세액은 아무것도 바뀌지 않는다** — 산식 문구까지 종전
    // 그대로 둔다(위기취득 중과배제로 가산이 0인 경우가 여기다).
    // 파트 상세만 얹는다 — 호별 합산 단위는 승패와 무관하게 필요하다(P12).
    if (base.calculatedTax === clause1) return { ...base, splitPartDetail };
    const { baseRate, deduction } = computeBracketBreakdown(ctx.taxBase, ctx.parsedRates.brackets);
    return {
      calculatedTax: clause1,
      appliedRate: baseRate,
      progressiveDeduction: deduction,
      surchargeSuspended: false,
      ...(nblPart.nblSurchargeExcluded
        ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblPart.nblSurchargeExcludedBy }
        : {}),
      shortTermNote:
        `한 필지 중 비사업용 ${Math.round(ratio * 100)}% 분리(소득세법 §104⑤ 본문 후단): ` +
        `합산 누진세액 ${clause1.toLocaleString("ko-KR")}이 별개 자산별 합계 ` +
        `${clause2.toLocaleString("ko-KR")}보다 크다`,
      splitPartDetail,
    };
  }
  return {
    splitPartDetail,
    calculatedTax: clause2,
    appliedRate: Math.max(nblPart.appliedRate, otherPart.appliedRate),
    progressiveDeduction: 0,
    surchargeSuspended: false,
    // 파트 중과 사실을 자산 단위로 끌어올린다 — 결과 카드의 중과 배지·법령근거가 사라지지 않도록.
    surchargeType: nblPart.surchargeType,
    surchargeRate: nblPart.surchargeRate,
    ...(nblPart.nblSurchargeExcluded
      ? { nblSurchargeExcluded: true, nblSurchargeExcludedBy: nblPart.nblSurchargeExcludedBy }
      : {}),
    shortTermNote:
      `한 필지 중 비사업용 ${Math.round(ratio * 100)}% 분리(소득세법 §104⑤ 2호·본문 후단): ` +
      `비사업용 ${nblPart.calculatedTax.toLocaleString("ko-KR")} + 그 외 ` +
      `${otherPart.calculatedTax.toLocaleString("ko-KR")} ` +
      `(합산 누진세액 ${clause1.toLocaleString("ko-KR")}과 비교한 큰 세액)`,
  };
}
