/**
 * Phase 4 진입점 — 비상장주식 V2 평가 (별지 부표3 완전 재현)
 *
 * 법령: 상증법 §63 + 상증령 §54·§55·§56·§59 + 상증규 §17·§17의2·§17의3·§19
 *      (KoreanLaw 검증 2026-05-22)
 *
 * 파이프라인 (별지 부표3 6쪽 → 5쪽 → 2~3쪽 → 1쪽 순):
 *   STEP 1 — 사업연도별 다.순손익액 (fiscal-year-net-income.ts)
 *   STEP 2 — 라.유상증자·감자 조정 (capital-increase-adjustment.ts)
 *   STEP 3 — 마.최종 순손익액 = 다 + 라
 *   STEP 4 — 바.환산주식수 (converted-shares.ts)
 *   STEP 5 — 사.1주당 순손익액 / 아.가중평균 / 차.1주당 순손익가치 ⑤ (weighted-avg.ts)
 *   STEP 6 — 순자산가액 + 영업권 (net-asset-calc.ts + goodwill.ts) → ③·④
 *   STEP 7 — ⑥-㉠·㉡·⑥ 1주당 평가액 (weighted-avg.ts)
 *   STEP 8 — ⑦·⑧·⑨ 할증평가 (max-shareholder-premium.ts)
 *   STEP 9 — 최종 평가액 × 보유주식수
 *
 * §54④ short-circuit:
 *   1·2·6호 무조건 → 가중평균 비활성, ⑥ = ④
 *   3·5호 단서 → 가중평균 < 순자산일 때만 ⑥ = ④
 *   2호(사업개시 전·3년 미만)는 사업개시일로도 자동 판정 — 사용자 사유보다 먼저 (U-10)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation.engine.design.md
 */

import type {
  UnlistedStockValuationInput,
  UnlistedStockValuationResult,
  FiscalYearBreakdown,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { calcFiscalYearNetIncome } from "./fiscal-year-net-income";
import { calcConvertedShares } from "./converted-shares";
import { annualizePerShareNetIncome } from "./fiscal-year-annualize";
import { fiscalYearMonths } from "./fiscal-year-annualize";
import { computeMergerPerShareNetIncome } from "./merger-net-income";
import { acquirerYearHasTargetOverlap } from "./merger-net-income";
import { convertMergerAcquirerShares } from "./merger-share-conversion";
import { filterWindowCapitalChanges } from "./converted-shares";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import {
  calcWeightedAvg3y,
  calcPerShareNetIncomeValue,
  calcPerShareWeightedValuation,
  calcNetAssetFloor80,
  calcFinalPerShareValue,
} from "./weighted-avg";
import { calcNetAssetTotal, calcNetAssetPerShare } from "./net-asset-calc";
import { solveSelfReferentialValuation } from "./treasury-stock";
import { calcGoodwill } from "./goodwill";
import { calcCapitalIncreaseAdjustment } from "./capital-increase-adjustment";
import { calcMaxShareholderPremium } from "./max-shareholder-premium";
import { resolveEvaluationDelta } from "./evaluation-delta";
import { evaluateOtherUnlistedHoldings } from "./other-unlisted-holdings";
import { evaluateCrossHoldingReflection } from "./cross-holding-equations";
import { selectCrossHoldingInjectionTargets } from "./cross-holding-equations";
import { applyEvaluationCommittee } from "./evaluation-committee-section-54-6";
import { calcSimilarListedComparison, isSimilarListedActive } from "./similar-listed-comparison";
import {
  applyEstimatedProfit,
  ESTIMATED_PROFIT_REASON_LABEL,
} from "./estimated-profit-section-56-2";
import { applyPreIpoListing } from "./pre-ipo-listing-section-63-2";
import type { PreIpoListingResult } from "./pre-ipo-listing-section-63-2";
import { safeMultiply } from "@/lib/tax-engine/tax-utils";
import { truncateTowardZero } from "@/lib/tax-engine/tax-utils";
import { toDate, toOptionalDate } from "@/lib/api/date-coerce";
import { SECTION_53_8_2_FAIL_LABELS } from "@/lib/tax-engine/data/stock-premium-exclusion-labels";
import { hasSection54_4Proviso } from "./section-54-4-proviso-era";
import { resolveSection54_1FloorRate } from "./section-54-1-floor-era";
import { section54_1EraNotices } from "./section-54-1-floor-era";
import { hasSection56PaidInRule } from "./section-56-paid-in-era";
import { section56PaidInEraNotice } from "./section-56-paid-in-era";
import { hasSection56FreeReductionRule } from "./section-56-paid-in-era";
import { section56FreeReductionEraNotice } from "./section-56-paid-in-era";
import { section54_1FloorPercentLabel } from "./section-54-1-floor-era";
import { maxShareholderPremiumEraNotices } from "./max-shareholder-premium-era";
import { resolveSection54_4_2ByBusinessStart } from "./section-54-4-2-business-period";
import { isSection54_4_2ByBusinessStart } from "./section-54-4-2-business-period";
import { section54_4_2Notices } from "./section-54-4-2-business-period";

/**
 * 비상장주식 V2 평가 진입점
 */
export function evaluateUnlistedStockV2(
  input: UnlistedStockValuationInput,
): UnlistedStockValuationResult {
  const warnings: string[] = [];
  const appliedRules: string[] = ["상증법 §63 ① 1호 나목 + 상증령 §54 ①"];
  const capRate = input.capitalizationRate > 0 ? input.capitalizationRate : 0.10;
  const goodwillRate = input.goodwillRate ?? 0.10;
  // U-19 — §54① 단서 하한율은 평가기준일 연혁대로(2017.4.1. 전 없음 · 2018.3.31.까지 70% · 그 뒤 80%)
  const floorRate = resolveSection54_1FloorRate(toOptionalDate(input.evaluationDate));

  // U-10 — §54④2호(사업개시 전·사업개시 후 3년 미만)는 사업개시일로 판정한다(무조건 사유 · 휴업·폐업은 사용자 선택).
  const businessPeriod = resolveSection54_4_2ByBusinessStart(input.businessStartDate, input.evaluationDate);
  const autoLt3y = isSection54_4_2ByBusinessStart(businessPeriod);
  const userReason = input.netAssetOnlyReason;
  const netAssetOnlyUnconditional =
    userReason === "liquidation" || userReason === "lt3y" || userReason === "remaining_3y" || autoLt3y;
  // §55③ 배제 라벨 — 1호(청산·부동산 80%)는 사용자 사유, 그 밖에는 날짜로 성립한 2호가 앞선다
  const goodwillReason =
    userReason === "liquidation" || userReason === "real_estate_80"
      ? userReason
      : autoLt3y
        ? "lt3y"
        : userReason;

  // 자기주식 — 소각·감자목적은 발행주식총수에서 차감(N−t), 일시보유·미보유는 N 유지.
  //   소각·감자: 1주당 순손익가치(⑤)·순자산가치(④) 두 분모 모두 N−t (재산-240, 이미지 7쪽 ②).
  //   일시보유: 분모 N 유지하되 ⑥은 자기참조 solver로 override (STEP 7).
  const effectiveTotalShares =
    input.treasuryStock?.purpose === "cancellation"
      ? input.totalShares - input.treasuryStock.shares
      : input.totalShares;

  // STEP 1: 사업연도별 다.순손익액
  const adjustedIncomes = input.fiscalYears.map((fy) => calcFiscalYearNetIncome(fy));

  // STEP 2: 라.유상증자·감자 조정
  // 방어: sessionStorage/이력 복원 시 날짜가 string으로 도달하면 capital-increase·converted-shares의
  //       raw Date 비교(`>=`/`>`)가 silent false가 되어 §56⑤ 조정·환산주식수가 0으로 떨어진다
  //       (CLAUDE.md date-coerce 함정). 하위 모듈 진입 전 toOptionalDate로 Date 정규화한다.
  //       invalid(미입력 등)는 원본을 유지해 비교에서 안전하게 제외(0)된다.
  const fiscalYearEndDates: [Date, Date, Date] = [
    toOptionalDate(input.fiscalYears[0].fiscalYearEndDate) ?? input.fiscalYears[0].fiscalYearEndDate,
    toOptionalDate(input.fiscalYears[1].fiscalYearEndDate) ?? input.fiscalYears[1].fiscalYearEndDate,
    toOptionalDate(input.fiscalYears[2].fiscalYearEndDate) ?? input.fiscalYears[2].fiscalYearEndDate,
  ];
  const normalizedCapitalChanges = input.capitalChanges.map((c) => ({
    ...c,
    changeDate: toOptionalDate(c.changeDate) ?? c.changeDate,
  }));
  // H-26: 사업연도 개시일 명시 입력(§17의3② 1년미만 사업연도) — §56⑤ 월할·범위판정에 실제 개시일 사용.
  //   미입력 항목은 undefined → 하위 모듈이 "종료일−1년+1일" 역산 fallback.
  const fiscalYearStartDates: [Date | undefined, Date | undefined, Date | undefined] = [
    toOptionalDate(input.fiscalYears[0].fiscalYearStartDate),
    toOptionalDate(input.fiscalYears[1].fiscalYearStartDate),
    toOptionalDate(input.fiscalYears[2].fiscalYearStartDate),
  ];
  // §56③·⑤ 개정규정은 2011.7.25. 이후 상속·증여분부터(부칙 <제23040호> 제5조) — 그 전은 유상 변동 가산·환산 없음.
  const paidInEra = hasSection56PaidInRule(toOptionalDate(input.evaluationDate));
  // §56② 단서 무상감자는 2000.1.1. 이후 상속·증여분부터(대통령령 제16660호 부칙 제2조) — 그 전은 무상주 발행만 환산.
  const freeReductionEra = hasSection56FreeReductionRule(toOptionalDate(input.evaluationDate));
  const capitalAdjustments = calcCapitalIncreaseAdjustment(
    paidInEra ? normalizedCapitalChanges : [],
    fiscalYearEndDates,
    capRate,
    fiscalYearStartDates,
  );

  // STEP 3: 마.최종 순손익액 = 다 + 라
  const finalNetIncomes: [number, number, number] = [
    adjustedIncomes[0].adjustedNetIncome + capitalAdjustments[0],
    adjustedIncomes[1].adjustedNetIncome + capitalAdjustments[1],
    adjustedIncomes[2].adjustedNetIncome + capitalAdjustments[2],
  ];

  // STEP 4: 바.환산주식수 (§17의3⑤ 충실 — 연도별 누적 환산 + 3년 윈도우 필터)
  //   정상 complete-chain → [totalShares, totalShares, totalShares] (telescoping 항등식)
  const conversionResult = calcConvertedShares({
    totalShares: effectiveTotalShares,
    fiscalYearEndDates,
    evaluationDate: toOptionalDate(input.evaluationDate) ?? input.evaluationDate,
    capitalChanges: normalizedCapitalChanges,
    convertPaidChanges: paidInEra,
    convertFreeReductions: freeReductionEra,
  });
  const convertedShares = conversionResult.convertedShares;
  warnings.push(...conversionResult.warnings);
  appliedRules.push(
    `상증규 §17의3⑤ 환산주식수 — 평가기간(3년) 내 자본변동 ${conversionResult.windowChangeCount}건 반영`,
  );

  // STEP 5: 사.1주당 순손익액 — 원 미만 끝수 버림(결손도 0 쪽: △106.24 → △106, 교재 종합평가사례)
  const perShareNetIncomes: [number, number, number] = [
    convertedShares[0] > 0 ? truncateTowardZero(finalNetIncomes[0] / convertedShares[0]) : 0,
    convertedShares[1] > 0 ? truncateTowardZero(finalNetIncomes[1] / convertedShares[1]) : 0,
    convertedShares[2] > 0 ? truncateTowardZero(finalNetIncomes[2] / convertedShares[2]) : 0,
  ];

  // §17의3② 1년 미만 사업연도 연환산 (1주당 산출 후·가중평균 직전, §56④→⑤→환산주식수→1주당→§17의3②→§56①)
  const annualizedPerShare: [number, number, number] = [
    annualizePerShareNetIncome(perShareNetIncomes[0], input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate),
    annualizePerShareNetIncome(perShareNetIncomes[1], input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate),
    annualizePerShareNetIncome(perShareNetIncomes[2], input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate),
  ];
  const annualizationApplied: [boolean, boolean, boolean] = [
    fiscalYearMonths(input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate) < 12,
    fiscalYearMonths(input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate) < 12,
    fiscalYearMonths(input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate) < 12,
  ];

  // 합병 후 3년 미경과 순손익 합산 (상증통 63-56…12 제2호 · 사업연도 다르면 개월수 안분 서면4팀-1071). 설정 시 1주당 순손익액(사) 대체(연환산 포함).
  let perShareForWeighted: [number, number, number] = annualizedPerShare;
  // U-20: 영업권 가.(§59③)는 §56① 계산식을 준용하므로 그 계산식의 상증칙 §17의3②(1년 미만 사업연도 1년 환산)도
  //   회사 전체 순손익액에 연도별로 적용한다. 합병 경로는 아래에서 합산값으로 대체(연환산은 합병 모듈이 합병법인 사업연도로 판정, 1주당과 같다).
  let companyNetIncomes: [number, number, number] = [
    annualizePerShareNetIncome(finalNetIncomes[0], input.fiscalYears[0].fiscalYearStartDate, input.fiscalYears[0].fiscalYearEndDate),
    annualizePerShareNetIncome(finalNetIncomes[1], input.fiscalYears[1].fiscalYearStartDate, input.fiscalYears[1].fiscalYearEndDate),
    annualizePerShareNetIncome(finalNetIncomes[2], input.fiscalYears[2].fiscalYearStartDate, input.fiscalYears[2].fiscalYearEndDate),
  ];
  let mergerResult: UnlistedStockValuationResult["mergerResult"];
  if (input.mergerContext) {
    // 피합병 사업연도 없는 연도 분모 = 그 연도말 실제 주식수의 §17의3⑤ 환산(합병신주 제외) — merger-share-conversion.ts
    const evalDate = toOptionalDate(input.evaluationDate) ?? input.evaluationDate;
    // 날짜 정규화(위 normalizedCapitalChanges와 같은 방어) — string 도달 시 utc-date 헬퍼가 throw한다.
    const mc = input.mergerContext;
    const nd = (v: Date) => toOptionalDate(v) ?? v;
    const mergerCtx: typeof mc = {
      ...mc,
      mergerRegistrationDate: nd(mc.mergerRegistrationDate),
      acquirer: mc.acquirer.map((a) => ({ ...a, startDate: nd(a.startDate), endDate: nd(a.endDate) })) as typeof mc.acquirer,
      targetFiscalYears: mc.targetFiscalYears.map((t) => ({ ...t, startDate: nd(t.startDate), endDate: nd(t.endDate) })),
    };
    const hasOverlap = acquirerYearHasTargetOverlap(mergerCtx);
    const mergerConversion = convertMergerAcquirerShares({
      ctx: mergerCtx,
      hasOverlap,
      windowChanges: filterWindowCapitalChanges(normalizedCapitalChanges, fiscalYearEndDates, evalDate).inWindow,
      totalShares: input.totalShares,
      evaluationDate: evalDate,
      convertPaidChanges: paidInEra,
      convertFreeReductions: freeReductionEra,
    });
    // 환산 불가 경고는 비합병 calcConvertedShares와 같은 문구가 나올 수 있다 — 같은 문구는 한 번만
    warnings.push(...mergerConversion.warnings.filter((w) => !warnings.includes(w)));
    mergerResult = computeMergerPerShareNetIncome(mergerCtx, mergerConversion.shares);
    if (mergerConversion.appliedChangeCount > 0) {
      appliedRules.push(
        `${VALUATION.UNLISTED_SHARE_CONVERSION_FORMULA} 합병 합산 분모 환산 — 피합병 사업연도 없는 연도 = 그 사업연도말 합병법인 ` +
          `발행주식총수에 그 종료일 뒤 자본변동마다 변동 직후 발행주식총수를 곱하고 변동 직전 발행주식총수로 나눈 주식수 ` +
          `(${mergerConversion.appliedChangeCount}건) · 합병신주 환산 제외(${VALUATION.UNLISTED_MERGER_NO_TARGET_YEAR_RULING})`,
      );
    }
    perShareForWeighted = mergerResult.perShare;       // §17의3②: 합병법인 1년 미만 사업연도만 환산(합병 모듈)
    companyNetIncomes = mergerResult.combined;          // 영업권 companyWeighted도 합산값 일관 적용
    appliedRules.push(
      `${VALUATION.UNLISTED_MERGER_COMBINE_RULE} 합병 후 3년 미경과 — 합병법인·피합병법인 순손익액 합계를 ` +
        `합병후 발행주식총수로 나눈 1주당 순손익액 · 사업연도가 다르면 피합병법인 순손익액을 겹치는 개월수로 안분 ` +
        `(${VALUATION.UNLISTED_MERGER_TARGET_APPORTION_RULING})`,
    );
    if (mergerResult.breakdown.some((b) => b.annualization)) {
      appliedRules.push("상증규 §17의3② 합병 합산 — 합병법인의 1년 미만 사업연도 순손익액 1년 환산");
    }
  }
  // 아.1주당 가중평균 (§56①, 음수 시 0)
  const weightedNetIncomePerShare = calcWeightedAvg3y(perShareForWeighted);
  // 차.1주당 순손익가치 ⑤ = 아 ÷ 자.환원율
  let netIncomePerShare = calcPerShareNetIncomeValue(weightedNetIncomePerShare, capRate);

  // STEP 5.5: §56② 추정이익 갈음 (요건 충족 시 순손익가치 대체)
  let estimatedProfitResult: UnlistedStockValuationResult["estimatedProfitResult"];
  if (input.estimatedProfit) {
    // 평가기준일을 3번째 인자로 주입 → evaluationMethod(현행/구법) 안내 도출
    // ⚠️ 임계일 출처: 구 증권공시세칙 6 부칙 (확인 필요 — 폐지된 구 세칙)
    estimatedProfitResult = applyEstimatedProfit(
      input.estimatedProfit,
      capRate,
      toOptionalDate(input.evaluationDate) ?? input.evaluationDate,
    );
    if (estimatedProfitResult.applied) {
      netIncomePerShare = estimatedProfitResult.perShareIncomeValue; // §56② 갈음 (F-7: 결과도 이 값)
      appliedRules.push(
        `상증령 §56② 추정이익 평균가액 갈음 — ${ESTIMATED_PROFIT_REASON_LABEL[estimatedProfitResult.reasonCode!]}`,
      );
    }
    for (const w of estimatedProfitResult.warnings) warnings.push(`[추정이익] ${w}`);
  }

  // STEP 6: 순자산가액 + 영업권
  // PR-N: 행 단위 평가차액 입력 시 자산 합−부채 합 차액을 assetValuationDelta에 주입 (3중 패턴)
  //       행 미입력 시 기존 assetValuationDelta 총액 fallback. 별지 양식 2쪽 4.가.② 매핑.
  const evaluationDeltaResolved = resolveEvaluationDelta({
    assetDeltaRows: input.netAssetValueRaw.evaluationDeltaRows?.filter(
      (r) => r.category === "asset",
    ),
    liabilityDeltaRows: input.netAssetValueRaw.evaluationDeltaRows?.filter(
      (r) => r.category === "liability",
    ),
    assetEvaluationDeltaTotal: input.netAssetValueRaw.assetValuationDelta,
    valuationDate: toOptionalDate(input.evaluationDate) ?? input.evaluationDate,
    strict: true, // 부채 현가 방식(상증령 §58②) 행을 도출할 수 없으면 계산을 막는다
  });
  // PR-Q (C2 자산반영): 10% 초과 다른 비상장주식(상호출자 포함) 평가 → ②평가차액 주입.
  //   bsTotalAssets는 보유주식을 장부가로 포함 → 주입액 = Σ(Max(장부,보충적) − 장부) (uplift만).
  //   상호출자 시 cross-holding 연립방정식(준칙§60²)으로 평가대상·상대 1주당가액 동시 확정.
  const baseNetAsset = calcNetAssetTotal({
    ...input.netAssetValueRaw,
    assetValuationDelta: evaluationDeltaResolved.evaluationDelta,
  });
  // U-21: 연립식(evaluateCrossHoldingReflection)과 같은 술어 — 보유비율 10% 이하로 바뀐 행에 남은 상대 입력은
  //   연립식에서 빠지므로 장부가액도 빼지 않는다(상증령 §55① — 그 행은 bsTotalAssets에 장부가 그대로 남는다).
  const crossHoldingBook = selectCrossHoldingInjectionTargets(input.otherUnlistedHoldings)
    .reduce((s, h) => s + (h.bookValue ?? 0), 0);
  const crossHoldingReflection = evaluateCrossHoldingReflection(
    {
      // P − d = (주식 제외 순자산) — base 순자산(주입 전) − Σ장부 → totalLiabilities는 0으로 합산 (이미 차감됨)
      netAssetExStock: Math.max(0, baseNetAsset.netAssetBeforeGoodwill) - crossHoldingBook,
      totalLiabilities: 0,
      issuedShares: input.totalShares,
      netIncomePerShare,
      isRealEstateHeavy: input.isRealEstateHeavy,
      valuationBasis: netAssetOnlyUnconditional ? "net_asset_only" : "weighted",
      floorRate,
    },
    input.otherUnlistedHoldings,
  );
  // M-1: 연립방정식의 TARGET α는 **상대 법인 평가 보정용**(상대 β가 TARGET을 역참조하므로 필요).
  //      TARGET 최종 1주당가액(④⑤⑥)은 메인 파이프라인이 담당 — heldValuation(주입액)만 취한다.
  //      주입액이 메인 순자산에 반영 → 메인 α가 연립 α와 정합(사례Ⅲ 검증).
  const crossHoldingInjection = crossHoldingReflection?.assetValuationDeltaInjection ?? 0;
  const netAssetResult =
    crossHoldingInjection === 0
      ? baseNetAsset
      : calcNetAssetTotal({
          ...input.netAssetValueRaw,
          assetValuationDelta: evaluationDeltaResolved.evaluationDelta + crossHoldingInjection,
        });
  if (crossHoldingReflection) {
    appliedRules.push("상증 평가준칙 §60② + 상증령 §53⑧4호 (다른 비상장주식 10% 초과·상호출자 평가)");
    for (const w of crossHoldingReflection.warnings) warnings.push(`[상호출자] ${w}`);
  }

  // 영업권 산식용: 회사 전체 가중평균 순손익액 (§59③ 준용 §56①)
  // ★ §56① 후단 음수 시 0
  const companyWeightedRaw =
    (companyNetIncomes[0] * 3 + companyNetIncomes[1] * 2 + companyNetIncomes[2] * 1) / 6;
  let companyWeighted3y = Math.max(0, Math.floor(companyWeightedRaw));

  // PR-G2: §59③ 준용 §56② — 추정이익 적용 시 영업권 가중평균도 추정이익 기준.
  //   "1주당 추정이익은 순손익액으로 본다" → 회사 전체 = 평균가액 × 발행주식총수.
  //   (§59② 초과이익 = 가.순손익액×50% − 다.자기자본×10%, 다.가 회사 전체이므로 가.도 회사 전체 환산 필수)
  if (estimatedProfitResult?.applied) {
    companyWeighted3y = Math.max(
      0,
      safeMultiply(estimatedProfitResult.estimatedProfitAverage, input.totalShares),
    );
  }

  const goodwill = calcGoodwill({
    weightedAvg3y: companyWeighted3y,
    // 「자기자본」은 다(사실값)에 0 가드를 건 값 — 종전 값 유지(음수 자기자본 처리는 Q-1과 별개 논점)
    selfCapital: Math.max(0, netAssetResult.netAssetBeforeGoodwill),
    rate: goodwillRate,
    netAssetOnlyReason: goodwillReason,
    isContinuousLossLastThreeYears: input.isContinuousLossLastThreeYears,
  });

  // ③ = max(0, 다 + 라) — 상증령 §55① 후단 0원 하한은 §55③에 따라 영업권을 합산한 «뒤»에 건다(Q-1).
  //   §55③ 단서 1~3호는 calcGoodwill이 goodwillFinal 0 → max(0, 다).
  const netAssetBeforeFloor = netAssetResult.netAssetBeforeGoodwill + goodwill.goodwillFinal;
  const netAssetZeroFloorApplied = netAssetBeforeFloor < 0;
  const netAssetTotal = Math.max(0, netAssetBeforeFloor); // ③
  let netAssetPerShare = calcNetAssetPerShare(netAssetTotal, effectiveTotalShares); // ④

  // STEP 7: ⑥-㉠·㉡·⑥ 1주당 평가액
  let weightedAvgPerShare = calcPerShareWeightedValuation(
    netIncomePerShare,
    netAssetPerShare,
    input.isRealEstateHeavy,
  );
  let netAssetFloor80 = calcNetAssetFloor80(netAssetPerShare, floorRate);

  let finalPerShareValue: number;
  let netAssetFloorApplied = false;
  let netAssetOnlyBasis: UnlistedStockValuationResult["netAssetOnlyBasis"];
  let treasuryStockApplied: UnlistedStockValuationResult["treasuryStockApplied"];

  if (input.treasuryStock?.purpose === "temporary_holding") {
    // 자기주식 일시보유 — ⑥ 블록 전체(㉠·㉡·최종)를 자기참조 solver로 대체 (기존 3함수 우회).
    //   §54④ 3·5호(real_estate_80·stock_holding_80)도 자기참조로 판정한다 (U-22):
    //   - 평가기준일 2026.2.27. 전(단서 신설 전): 무조건 순자산 자기참조 X = floor(A/(N−t)) (부칙 <제36131호> 제11조 · U-03 형제)
    //   - 단서 시대: 가중평균 자기참조 X_w가 순자산가치보다 낮을 때만 순자산 자기참조.
    //     X_w < (A + t·X_w)/N ⇔ X_w < A/(N−t) — 비교 기준은 floor(A/(N−t)) 하나로 정해진다.
    const provisoReason = userReason === "real_estate_80" || userReason === "stock_holding_80";
    const provisoEra = hasSection54_4Proviso(toOptionalDate(input.evaluationDate));
    const treasuryShares = input.treasuryStock.shares;
    const solve = (netAssetOnly: boolean) =>
      solveSelfReferentialValuation({
        netAssetTotal,
        treasuryShares,
        totalShares: input.totalShares,
        netIncomeValuePerShare: netIncomePerShare,
        isRealEstateHeavy: input.isRealEstateHeavy,
        netAssetOnly,
        floorRate,
      });
    const preProvisoNetAssetOnly = !netAssetOnlyUnconditional && provisoReason && !provisoEra;
    let sr = solve(netAssetOnlyUnconditional || preProvisoNetAssetOnly);
    if (netAssetOnlyUnconditional) netAssetOnlyBasis = "unconditional";
    let provisoWeighted: number | undefined;
    if (preProvisoNetAssetOnly) {
      netAssetOnlyBasis = "pre_proviso";
      appliedRules.push(
        `§54④ ${userReason} — 순자산 단독 자기참조 (평가기준일 2026.2.27. 전 · 단서 신설 전)`,
      );
    } else if (!netAssetOnlyUnconditional && provisoReason) {
      const srNetAsset = solve(true); // X = floor(A/(N−t))
      if (sr.weightedSelfRef < srNetAsset.finalPerShareValue) {
        appliedRules.push(
          `§54④ ${userReason} 단서 발동 — 가중평균 자기참조(${sr.weightedSelfRef}) < 순자산 자기참조(${srNetAsset.finalPerShareValue})`,
        );
        provisoWeighted = sr.weightedSelfRef;
        netAssetOnlyBasis = "proviso_triggered";
        sr = srNetAsset;
      }
    }
    weightedAvgPerShare = provisoWeighted ?? sr.weightedSelfRef;
    netAssetPerShare = sr.selfRefNetAssetPerShare; // self-ref ④
    netAssetFloor80 = calcNetAssetFloor80(sr.selfRefNetAssetPerShare, floorRate);
    finalPerShareValue = sr.finalPerShareValue;
    netAssetFloorApplied = sr.floor80Applied;
    appliedRules.push(
      "상증령 §54②·§55① + 재재산-1494·자본거래-2616 — 자기주식 일시보유(자기참조 평가)",
    );
    if (sr.floor80Applied) {
      appliedRules.push(
        `재재산-616 — 가중평균이 순자산가치의 ${section54_1FloorPercentLabel(floorRate)} 미만 → 순자산가치 ${section54_1FloorPercentLabel(floorRate)} 자기참조 재계산`,
      );
      warnings.push(
        `자기주식 일시보유 — 손익가치가 낮아 1주당 순자산가치의 ${section54_1FloorPercentLabel(floorRate)}로 평가(순자산가치 재계산).`,
      );
    }
    treasuryStockApplied = {
      purpose: "temporary_holding",
      shares: input.treasuryStock.shares,
      effectiveTotalShares: input.totalShares,
      selfReferentialValue: sr.finalPerShareValue,
      revaluationPerShare: sr.weightedSelfRef,
      floor80SelfReferentialApplied: sr.floor80Applied,
      floor80NetAssetValue: sr.floor80NetAssetValue,
    };
  } else {
    // 미보유 + 소각·감자 공통 — 소각은 effectiveTotalShares=N−t 주입으로 ④·⑤가 차감 반영됨.
    if (input.netAssetOnlyReason || autoLt3y) {
      // 무조건 사유 (1·2·6호 · 사업개시일로 성립한 2호): 순자산 단독 — 3·5호 단서·연혁 분기보다 먼저
      if (netAssetOnlyUnconditional) {
        finalPerShareValue = netAssetPerShare;
        weightedAvgPerShare = 0; // 미적용 표시
        netAssetOnlyBasis = "unconditional";
        if (userReason === "liquidation" || userReason === "lt3y" || userReason === "remaining_3y") {
          appliedRules.push(`§54④ ${userReason} — 순자산 단독 (무조건)`);
        }
      } else if (!hasSection54_4Proviso(toOptionalDate(input.evaluationDate))) {
        // 3·5호 + 평가기준일 2026.2.27. 전: 단서 신설 전이라 무조건 순자산 단독 (부칙 <제36131호> 제11조 · U-03)
        finalPerShareValue = netAssetPerShare;
        weightedAvgPerShare = 0; // 미적용 표시
        netAssetOnlyBasis = "pre_proviso";
        appliedRules.push(
          `§54④ ${input.netAssetOnlyReason} — 순자산 단독 (평가기준일 2026.2.27. 전 · 단서 신설 전)`,
        );
      } else {
        // 단서 사유 (3·5호): 가중평균 < 순자산일 때만
        if (weightedAvgPerShare < netAssetPerShare) {
          finalPerShareValue = netAssetPerShare;
          netAssetOnlyBasis = "proviso_triggered";
          appliedRules.push(
            `§54④ ${input.netAssetOnlyReason} 단서 발동 — 가중평균(${weightedAvgPerShare}) < 순자산(${netAssetPerShare})`,
          );
        } else {
          const result = calcFinalPerShareValue(weightedAvgPerShare, netAssetFloor80);
          finalPerShareValue = result.finalValue;
          netAssetFloorApplied = result.floorApplied;
        }
      }
    } else {
      // 본칙 §54①: max(가중평균, 80% 하한)
      const result = calcFinalPerShareValue(weightedAvgPerShare, netAssetFloor80);
      finalPerShareValue = result.finalValue;
      netAssetFloorApplied = result.floorApplied;
    }

    if (netAssetFloorApplied) {
      appliedRules.push(`§54① 단서 — ${section54_1FloorPercentLabel(floorRate)} 하한 발동`);
    }

    if (input.treasuryStock?.purpose === "cancellation") {
      appliedRules.push(
        "재산-240·서일46014-10198 — 자기주식 소각·감자 목적(발행주식총수에서 차감)",
      );
      treasuryStockApplied = {
        purpose: "cancellation",
        shares: input.treasuryStock.shares,
        effectiveTotalShares,
      };
    }
  }

  // PR-L (§63②1호): 기업공개 준비 중 평가 override (STEP 7 직후, STEP 8 할증 직전).
  //   §54⑥ 평가심의위 범위(70~130%) 기준은 §54 보충적평가이므로 override 전 캡처 (C3).
  //   finalPerShareValue는 모든 §54 분기(본칙/순자산단독/단서) 결과를 포섭 → §57①2호나목 = §54 보충적평가.
  const supplementaryPerShareValue = finalPerShareValue;
  let preIpoListingResult: PreIpoListingResult | undefined;
  if (input.preIpoListing) {
    preIpoListingResult = applyPreIpoListing(
      {
        ...input.preIpoListing,
        // 날짜 JSON/sessionStorage 경유 string 도달 방어 (C1 — date-coerce silent-false)
        securitiesFilingDate: toDate(input.preIpoListing.securitiesFilingDate, "securitiesFilingDate"),
        listingDate: toOptionalDate(input.preIpoListing.listingDate),
      },
      finalPerShareValue, // = §54 보충적평가 (§57①2호나목)
      toOptionalDate(input.evaluationDate) ?? input.evaluationDate,
    );
    if (preIpoListingResult.applied) {
      finalPerShareValue = preIpoListingResult.appliedValue; // MAX(공모가, §54)
      // PR-L2: preparationType별 인용 분기 (§63②1호+§57① / §63②2호+§57②). D-1 거래소·협회 병기.
      appliedRules.push(
        preIpoListingResult.preparationType === "association_registration"
          ? "상증법 §63②2호 + 상증령 §57② — 거래소 상장신청·협회 등록 준비 중 공모가와 보충적평가액 중 큰 금액"
          : "상증법 §63②1호 + 상증령 §57① — 기업공개 준비 중 공모가와 보충적평가액 중 큰 금액",
      );
    } else {
      for (const w of preIpoListingResult.warnings) warnings.push(`[§63②] ${w}`);
    }
  }

  // STEP 8: ⑦·⑧·⑨ 할증평가 (§63③ — override된 finalPerShareValue 기준)
  // 할증 인자는 한 객체로 — 유사상장법인 비교평가액 할증(§54⑥ 블록)도 같은 인자를 쓴다(인자 추가 시 자동 추종).
  const premiumArgs = {
    finalPerShareValue,
    isMaxShareholder: input.isMaxShareholder,
    companySize: input.companySize,
    isContinuousLossLastThreeYears: input.isContinuousLossLastThreeYears,
    explicitExclusionReason: input.premiumExclusionReason,
    section53_8_2: input.section53_8_2,
    valuationDate: toOptionalDate(input.evaluationDate),
    isMaxShareholderOver50: input.isMaxShareholderOver50,
  };
  const premium = calcMaxShareholderPremium(premiumArgs);

  if (premium.exclusionReason) {
    appliedRules.push(`§53⑧ ${premium.exclusionReason} — 할증 배제`);
  } else if (premium.premiumRate > 0) {
    appliedRules.push(`§63③ 최대주주 할증 ×${100 + premium.premiumPercent}%`);
  }
  if (premium.section53_8_2FailReason) {
    warnings.push(SECTION_53_8_2_FAIL_LABELS[premium.section53_8_2FailReason]);
  }
  if (input.isMaxShareholder) {
    // U-04 — 중견기업 배제 연혁(2023.1.1.)·2020 전 100분의 30 단계 고지 (상장과 같은 문구)
    warnings.push(
      ...maxShareholderPremiumEraNotices({
        companySize: input.companySize,
        premiumRate: premium.premiumRate,
        exclusionReason: premium.exclusionReason,
        valuationDate: toOptionalDate(input.evaluationDate),
        isOver50: input.isMaxShareholderOver50,
        reasonIgnored: premium.reasonIgnored,
        smeExcludedBy: premium.smeExcludedBy,
      }),
    );
  }

  const finalPerShareForReporting = input.isMaxShareholder
    ? premium.premiumPerShare
    : premium.perShareValueNonMaxShareholder; // ⑨

  // STEP 9: 최종 평가액 × 보유주식수
  const totalValuation = finalPerShareForReporting * input.ownedShares;

  // 별지 6쪽 fiscalYearBreakdowns 조립
  const fiscalYearBreakdowns: [
    FiscalYearBreakdown,
    FiscalYearBreakdown,
    FiscalYearBreakdown,
  ] = [
    buildBreakdown(input, 0, adjustedIncomes[0], capitalAdjustments[0], finalNetIncomes[0], convertedShares[0], perShareNetIncomes[0]),
    buildBreakdown(input, 1, adjustedIncomes[1], capitalAdjustments[1], finalNetIncomes[1], convertedShares[1], perShareNetIncomes[1]),
    buildBreakdown(input, 2, adjustedIncomes[2], capitalAdjustments[2], finalNetIncomes[2], convertedShares[2], perShareNetIncomes[2]),
  ];

  // U-10 — 2호 자동 판정 근거·고지 (appliedRules·warnings)
  const businessPeriodNotices = section54_4_2Notices({
    period: businessPeriod,
    userReason,
    goodwillExcludedByLaw: goodwill.excludedByLaw,
    evaluationDate: toOptionalDate(input.evaluationDate),
  });
  appliedRules.push(...businessPeriodNotices.appliedRules);
  warnings.push(...businessPeriodNotices.warnings);
  // U-19 — §54① 단서 하한 연혁·§54④ 호 구성(2018.2.13. 전) 고지
  warnings.push(...section54_1EraNotices(toOptionalDate(input.evaluationDate)));
  warnings.push(...section56PaidInEraNotice(toOptionalDate(input.evaluationDate), input.capitalChanges));
  warnings.push(...section56FreeReductionEraNotice(toOptionalDate(input.evaluationDate), input.capitalChanges));

  // 경고 메시지
  if (goodwill.excludedByLaw) {
    warnings.push(`영업권 §55③ 자동 배제: ${goodwill.excludedByLaw}`);
  }
  // PR-G2: §59③ 준용 — 추정이익 적용 시 영업권 가중평균도 추정이익 기준 (goodwill>0 시 안내)
  if (estimatedProfitResult?.applied && goodwill.goodwillFinal > 0) {
    appliedRules.push("상증령 §59③ — 영업권 가중평균 순손익액도 추정이익 기준 적용");
  }
  if (netAssetZeroFloorApplied) {
    warnings.push("영업권 포함 순자산가액이 0 이하 — §55① 후단 0 처리");
  }
  if (perShareNetIncomes.some((v) => v < 0)) {
    warnings.push("일부 사업연도 1주당 순손익액 음수 — §56① 가중평균 후 음수는 0으로 처리");
  }

  // PR-P (§54③): 다른 비상장주식 10% 이하 보유 옵션 평가 (참고용 메타)
  const otherUnlistedHoldingsEvaluated = evaluateOtherUnlistedHoldings(input.otherUnlistedHoldings);
  if (otherUnlistedHoldingsEvaluated && otherUnlistedHoldingsEvaluated.length > 0) {
    appliedRules.push("상증령 §54③ + 법인령 §74①1호마목 (다른 비상장주식 옵션)");
    for (const r of otherUnlistedHoldingsEvaluated) {
      for (const w of r.warnings) {
        warnings.push(`[${r.issuerCorpName}] ${w.message}`);
      }
    }
  }

  // PR-K (§54⑥): 평가심의위원회 신청 옵션 (70~130% 4방법) — 참고용 메타, 본 결과 무변경
  let evaluationCommitteeApplied: UnlistedStockValuationResult["evaluationCommitteeApplied"];
  if (input.evaluationCommittee) {
    const ec = input.evaluationCommittee;
    // 유사상장법인 비교평가 계산기 ON — 신청 평가액 = 비교평가액 (운영규정 §21).
    //   80% 하한 기준 = 영 §54② 1주당 순자산가치(④) · 가중치 2:3 = §54① 부동산과다보유법인과 같은 정의(소법 §94①4호다목).
    //   최대주주 할증은 본 평가와 같은 §63③ 함수로 — 별지 제4호 서식 「최대주주 할증평가액」.
    const clm = isSimilarListedActive(ec)
      ? calcSimilarListedComparison(ec.similarListed, {
          isRealEstateHeavy: input.isRealEstateHeavy,
          netAssetValuePerShare: netAssetPerShare,
        })
      : undefined;
    const clmPremium =
      clm && input.isMaxShareholder
        ? calcMaxShareholderPremium({ ...premiumArgs, finalPerShareValue: clm.comparisonValue })
        : undefined;
    // C3: §54⑥ 70~130% 범위 기준은 §54 보충적평가 — §63② override값(finalPerShareValue)이 아닌
    //     override 전 supplementaryPerShareValue 전달 (범위 무오염).
    evaluationCommitteeApplied = applyEvaluationCommittee(
      clm ? { ...ec, taxpayerPerShareValuation: clm.comparisonValue } : ec,
      supplementaryPerShareValue,
    );
    if (clm) {
      evaluationCommitteeApplied.similarListed = {
        ...clm,
        premiumRate: clmPremium?.premiumRate ?? 0,
        premiumPerShare: clmPremium?.premiumPerShare,
      };
      if (input.netAssetOnlyReason === "lt3y" || input.netAssetOnlyReason === "real_estate_80") {
        warnings.push(
          `[평가심의위] 순자산 단독 평가 사유(${input.netAssetOnlyReason === "lt3y" ? "사업개시 3년 미만·휴·폐업" : "부동산 80% 이상"})가 있습니다 — 유사상장법인 비교평가 신청요건(평가심의위원회 운영규정 §18①2호·5호)을 확인하세요.`,
        );
      }
    }
    appliedRules.push("상증령 §54⑥ + §49의2 (평가심의위원회 신청 옵션)");
    for (const w of evaluationCommitteeApplied.warnings) {
      warnings.push(`[평가심의위] ${w.message}`);
    }
  }

  return {
    netAssetTotal,
    netAssetBeforeGoodwillRaw: netAssetResult.netAssetBeforeGoodwill,
    netAssetZeroFloorApplied,
    netAssetPerShare,
    netIncomePerShare,
    weightedAvgPerShare,
    netAssetFloor80,
    netAssetFloorRate: floorRate,
    finalPerShareValue,
    perShareValueNonMaxShareholder: premium.perShareValueNonMaxShareholder,
    premiumPerShare: premium.premiumPerShare,
    finalPerShareForReporting,
    netAssetFloorApplied,
    netAssetOnlyBasis,
    fiscalYearBreakdowns,
    weightedNetIncomePerShare,
    capitalizationRate: capRate,
    // §17의3② 연환산 echo (1년 미만 사업연도 있을 때만 — 합병 시에는 mergerResult.breakdown[].annualization)
    annualizationApplied:
      !mergerResult && annualizationApplied.some((a) => a) ? annualizationApplied : undefined,
    annualizedPerShareNetIncome:
      !mergerResult && annualizationApplied.some((a) => a) ? annualizedPerShare : undefined,
    annualizedCompanyNetIncome:
      !mergerResult && annualizationApplied.some((a) => a) ? companyNetIncomes : undefined,
    // 합병 합산 echo (mergerContext 입력 시) — 위 연환산 echo와 상호배타
    mergerApplied: mergerResult ? true : undefined,
    mergerResult,
    goodwillCalculation: goodwill,
    premiumRate: premium.premiumRate,
    premiumPercent: premium.premiumPercent,
    premiumExclusionReason: premium.exclusionReason,
    premiumSmeExcludedBy: premium.smeExcludedBy,
    totalValuation,
    treasuryStockApplied,
    warnings,
    appliedRules,
    otherUnlistedHoldingsEvaluated,
    crossHoldingReflection,
    evaluationCommitteeApplied,
    estimatedProfitResult,
    preIpoListingResult,
    section54_4_2ByBusinessStart:
      autoLt3y && businessPeriod.businessStartDate && businessPeriod.threeYearsEndDate
        ? {
            status: businessPeriod.status as "pre_start" | "under_3y",
            businessStartDate: businessPeriod.businessStartDate,
            threeYearsEndDate: businessPeriod.threeYearsEndDate,
          }
        : undefined,
  };
}

function buildBreakdown(
  input: UnlistedStockValuationInput,
  idx: 0 | 1 | 2,
  adjusted: { addTotal: number; subTotal: number; adjustedNetIncome: number },
  capitalAdj: number,
  finalNetIncome: number,
  convertedShares: number,
  perShareNetIncome: number,
): FiscalYearBreakdown {
  const fy = input.fiscalYears[idx];
  return {
    label: fy.fiscalYearLabel,
    taxableIncome: fy.taxableIncome,
    addTotal: adjusted.addTotal,
    subTotal: adjusted.subTotal,
    adjustedNetIncome: adjusted.adjustedNetIncome,
    capitalIncreaseAdjustment: capitalAdj,
    finalNetIncome,
    convertedShares,
    perShareNetIncome,
    // 별지 6쪽 ②~㉒ echo (산식 무관 — 표시용 pass-through)
    addRefundInterest: fy.addRefundInterest,
    addLossFromDividend: fy.addLossFromDividend,
    addCarriedDonation: fy.addCarriedDonation,
    addCarriedCarPayment: fy.addCarriedCarPayment,
    addForexValuationGain: fy.addForexValuationGain,
    addOtherByOrdinance: fy.addOtherByOrdinance,
    subCorporateTax: fy.subCorporateTax,
    subAdditionalTaxes: fy.subAdditionalTaxes,
    subFines: fy.subFines,
    subCompulsoryPublicCharges: fy.subCompulsoryPublicCharges,
    subPunitiveDamages: fy.subPunitiveDamages,
    subWithholdingPenalty: fy.subWithholdingPenalty,
    subExcessiveExpenses: fy.subExcessiveExpenses,
    subDonationExcess: fy.subDonationExcess,
    subEntertainmentExcess: fy.subEntertainmentExcess,
    subNonBusinessExpenses: fy.subNonBusinessExpenses,
    subNonBusinessCarExpenses: fy.subNonBusinessCarExpenses,
    subInterestPayment: fy.subInterestPayment,
    subDepreciationShortage: fy.subDepreciationShortage,
    subForexValuationLoss: fy.subForexValuationLoss,
    subOtherByOrdinance: fy.subOtherByOrdinance,
  };
}
