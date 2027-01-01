/**
 * 상속인별 산출세액 배부 (상증법 §3·§28, 집행기준 19-17-1, 재재산 46014-247, 2000.8.26.)
 *
 * 상속재산을 협의분할로 여러 상속인·수유자·영리법인이 나눠 받는 경우 산출세액을
 * 상속인별로 안분하여 납부 세액을 계산.
 *
 * 산출 순서 (Design §5 STEP 13):
 *   13-2: 상속인별 과세가액상당액 = 사전증여 + max(0, 본래·간주·추정 − 채무·공과·장례비 분담 − 비과세)
 *   13-3: 직접배부 과세표준 = max(0, 상속인별 사전증여 과세표준 − 증여공제)
 *   13-4: 간접배부 분모 = grossEstateWithGifts − Σ사전증여 + 0으로 본 상속인의 넘는 금액 (inheritance-allocation-net-share.ts)
 *   13-5: 간접배부 분자 = taxBase − Σ직접배부 − corporateGiftTaxBase
 *   13-6: 상속인별 간접배부 = floor(분자 × (상속인별 과세가액상당액 − 사전증여 가액) / 분모)
 *   13-7: 상속인별 과세표준상당액 = 직접 + 간접
 *   13-8: 상속인별 산출세액상당액 = floor(배부대상 산출세액 × 과세표준상당액 / (taxBase − corporateGiftTaxBase))
 *   13-9: 세대생략 수유자 할증 가산 (분리 가산 — distributableTax는 할증 미포함)
 *   13-10: 사전증여세액공제 (§28 안분 한도)
 *   13-11: 차가감세액 = ⑪ + 할증 − ⑫c − §29·§30 납부비율 안분액 (inheritance-allocation-other-credits.ts)
 *   13-12: 신고세액공제 (§69 상속개시일 연도율 — 2016이전 10·2017 7·2018 5·2019~ 3%) — 총액 반올림·최대잔여법 배분
 *   13-13: 자진납부세액
 *
 * Pure Engine.
 */

import { buildAllocationBreakdown } from "./inheritance-allocation-breakdown";
import { computeLegalShares } from "./inheritance-legal-share";
import { emptyCategoryBreakdown } from "./inheritance-asset-category";
import { isForProfitCorporate, isInheritanceTaxPayer } from "./inheritance-gift-common";
import { assignedHeirIds, corporateLegateeIds } from "./inheritance-bequest-recipients";
import {
  bigIntRoundDiv,
  buildCorporateRow,
  balanceAllocationTotals,
  heirPriorGiftCreditLimit,
} from "./inheritance-allocation-corporate";
import { allocateOtherCredits } from "./inheritance-allocation-other-credits";
import { allocateCulturalDeferral } from "./inheritance-allocation-cultural-deferral";
import { allocateFilingCreditByLargestRemainder } from "./inheritance-allocation-filing-credit";
import { sumPriorGiftsByDonee } from "./inheritance-allocation-aggregate";
import { filterCreditableGifts } from "./inheritance-gift-credit-proviso";
import { heirValueRatioLimit } from "./inheritance-gift-credit-value-ratio";
import { valueRatioLimit } from "./inheritance-gift-credit-value-ratio";
import { safeMultiplyThenDivide } from "./tax-utils";
import { sumManualNonHeirGifts } from "./inheritance-allocation-manual-non-heir";
import { resolveNetShares } from "./inheritance-allocation-net-share";
import { redistributeNegativeTaxBaseShares } from "./inheritance-allocation-net-share";
import { allocateUnratedTaxByReceived } from "./inheritance-allocation-residual";
import { balanceNegativeTax } from "./inheritance-allocation-residual";
// 800줄 정책 분리 — 기존 import 경로(inheritance-allocation) 유지용 re-export
export {
  aggregateEstateByHeir,
  aggregatePriorGiftByDonee,
  calcHeirTaxBaseShare,
  type HeirTaxBaseShareInput,
} from "./inheritance-allocation-aggregate";
import {
  resolveAllocationsByHeir,
  computePresumedByHeir,
  computeExemptByHeir,
  computeDebtByHeirWithFuneralCap,
  fillUnassignedDebtsByReceived,
  aggregateCategoryBreakdownByHeir,
} from "./inheritance-allocation-deductions";
import type {
  Heir,
  HeirAllocation,
  HeirAllocationResult,
  AllocationMismatch,
  HeirTaxBreakdown,
} from "./types/inheritance-gift.types";
import type { HeirAllocationParams } from "./types/inheritance-allocation-params.types";
export type { HeirAllocationParams } from "./types/inheritance-allocation-params.types";

// ────────────────────────────────────────────────────
// 통합 배부 계산
// ────────────────────────────────────────────────────

/**
 * 상속인·수유자·영리법인별 산출세액 배부 (Design §5 STEP 13).
 */
export function calcHeirAllocation(
  params: HeirAllocationParams,
): HeirAllocationResult {
  const {
    heirs,
    estateItems,
    presumedItems,
    debtItems,
    funeralDeduction,
    aggregateDebt = 0,
    priorGifts,
    presumedAddedById,
    valuatedAmountById,
    taxBase,
    computedTax,
    generationSkipSurcharge,
    perHeirSurcharge,
    corporateExemption,
    corporateGiftTaxBase,
    grossEstateWithGifts,
    isFiledOnTime,
    filingCreditRate,
    exemptionItems = [],
    recognizedExemptByRuleId = new Map(),
    foreignTaxCredit,
    shortTermReinheritCredit,
    specialTreatmentNonRefundable = 0,
    specialTreatmentCredit,
    creditCutByCap,
    culturalDeferral,
    giftCreditExcludedByThreshold,
    giftCreditValueRatio,
    keepNegativeShares,
  } = params;

  // §69 율 → 정수 퍼센트 (이산값 0.1·0.07·0.05·0.03 — 부동소수 반올림·절사 회피 위해 임계 비교).
  //   per-heir 안분 신고세액공제는 bigIntRoundDiv(정수 round-half-up)로 산정.
  const filingRatePct =
    filingCreditRate >= 0.1
      ? 10
      : filingCreditRate >= 0.07
        ? 7
        : filingCreditRate >= 0.05
          ? 5
          : 3;

  // §3의2① 납부의무자 — 유증이 없는 「수유자」·비영리법인 카드는 뺀다(상증법 §2 5호)
  const bequestSource = { estateItems, exemptions: exemptionItems, presumedItems, debtItems };
  const assigned = assignedHeirIds(bequestSource);
  const isPayer = (h: Heir) => isInheritanceTaxPayer(h, heirs, assigned);
  // 유증받은 영리법인 — 수유자라 사전증여 과세표준을 분모에서 빼지 않는다(상증령 §3①2호). corporateExemption·corporateGiftTaxBase는
  //   수유자가 아닌 영리법인 몫만 받는다. 2001.1.1. 전 개시분(재산가액 비율)은 종전 계산(⑧·⑫가 막는 시기)
  const corporateLegatees = giftCreditValueRatio ? new Set<string>() : corporateLegateeIds(heirs, bequestSource);

  // 법정상속분 (협의분할 미입력 자산 자동 배분 기준 — 민법 §1009·§1003·§1000)
  const legalShares = computeLegalShares(heirs);

  // 비과세·과세가액 불산입 상속인별 차감액 (작업4 — 후보② 별도 항 차감)
  // ㉠ 분리: 비과세(§11·§12) / 과세가액 불산입(§16·§17) 2맵. exemptShare(합)는 heir 분기에서 재구성.
  const { nonTaxableByHeir, notIncludedByHeir } = computeExemptByHeir(
    exemptionItems,
    recognizedExemptByRuleId,
    legalShares,
  );

  // echo — 미입력 자산이 법정상속분으로 자동 배분되었는지 (결과 카드 안내용)
  const isUnallocated = (x: { heirAllocations?: HeirAllocation[] }) =>
    !x.heirAllocations || x.heirAllocations.length === 0;
  const usedLegalShareFallback =
    legalShares.shares.length > 0 &&
    (estateItems.some(isUnallocated) ||
      debtItems.some(isUnallocated) ||
      aggregateDebt > 0 ||
      presumedItems.some(
        (pi) => (presumedAddedById.get(pi.id) ?? 0) > 0 && isUnallocated(pi),
      ));

  // 13-1: 자산-수준 분배 집계 (미입력 자산은 법정상속분 fallback)
  const estateByHeir = resolveAllocationsByHeir(
    estateItems,
    (it) => valuatedAmountById.get(it.id) ?? 0,
    legalShares,
  );

  // Phase B4: 자산 4분류 categoryBreakdown 집계 (PDF 표8 상단 4행 echo)
  const categoryBreakdownByHeir = aggregateCategoryBreakdownByHeir(
    heirs,
    estateItems,
    valuatedAmountById,
    legalShares,
  );
  // T7 (R3): 장례비 §14 한도(식대 1천만·봉안 5백만)를 인별 배부에도 적용.
  //   엔진 과세가액 차감(deductedBeforeAggregation)은 capped인데 per-heir debtShare가
  //   uncapped(it.amount)면 ㉡ 합계≠실제공제(18M 갭)·per-heir ④ 과다차감.
  //   funeral을 식대/봉안 category별로 raw 분배 → capped로 scaleAllocations(잔액 흡수)하여 병합.
  // ㉡ 분리: 채무(financial+personal) / 공과금(tax) / 장례비(funeral, capped) 3맵.
  //   debtShare(합)는 heir 분기에서 재구성 → 기존 산식 불변.
  //   합산 입력 공과금·채무는 4번째 맵(aggregateDebtByHeir) — 공과금이 섞여 「채무 §14①3호」 행에 넣지 않는다.
  const debtMaps = computeDebtByHeirWithFuneralCap(debtItems, legalShares, funeralDeduction, aggregateDebt);
  const { debtPrincipalByHeir, publicChargeByHeir, funeralByHeir, aggregateDebtByHeir } = debtMaps;

  const presumedByHeir = computePresumedByHeir(presumedItems, presumedAddedById, legalShares);
  // 법정상속인이 없으면 부담할 사람을 정하지 않은 채무·공과금·장례비를 받은 재산의 비율로 나눈다(세액공제 리뷰 N-20).
  //   나누는 방법이 결정세액까지 바꾸는 구성은 종전대로 둔다(잔차 흡수): 영리법인 유증 — 면제세액(§3의2① · D-5 상한·고지) ·
  //   수증자를 고른 사전증여 — §28② 후단 상속인별 한도 · 세대생략 수유자 — §27 분자는 이 분담을 빼지 않으므로 배부표만 나누면 두 값이
  //   어긋나고, 분자까지 맞추면 할증이 달라진다. 결정세액을 바꾸는 처리는 사용자 결정 사항이다.
  const affectsFinalTax =
    heirs.some((h) => isForProfitCorporate(h) && (estateByHeir.get(h.id) ?? 0) > 0) ||
    heirs.some((h) => h.isGenerationSkipBeneficiary) ||
    priorGifts.some((g) => g.doneeId);
  const debtsByReceivedTotal =
    legalShares.shares.length > 0 || affectsFinalTax
      ? 0
      : fillUnassignedDebtsByReceived(
          debtMaps,
          new Map(heirs.map((h) => [h.id, (estateByHeir.get(h.id) ?? 0) + (presumedByHeir.get(h.id) ?? 0)])),
          debtItems,
          funeralDeduction,
          aggregateDebt,
        );

  const {
    amountByDonee,
    taxBaseByDonee,
    computedTaxByDonee,
    specialTaxBaseByDonee,
    corporateComputedTaxByDonee,
  } = sumPriorGiftsByDonee(priorGifts);
  // §28① 단서 전단 — 증여세 부과제척기간 만료 증여는 ⑥(직접·간접배부)·⑫a·⑩a·한도 분자(⑩b·⑫b — §28② 「가산한 증여재산의
  //   과세표준」)에는 그대로 두고 공제할 증여세(⑩c·⑫c의 Min 왼쪽)에서만 뺀다(요약 calcGiftTaxCredit과 같은 기준).
  //   특례 증여도 같다 — 조특법 §30의5⑩(§30의6⑤ 준용)은 §28②만 배제한다.
  const credit = sumPriorGiftsByDonee(filterCreditableGifts(priorGifts));
  /** 제척기간 만료로 공제에서 뺀 증여세 echo (있을 때만) */
  const timeBarredEcho = (id: string) => {
    const tax = (computedTaxByDonee.get(id) ?? 0) - (credit.computedTaxByDonee.get(id) ?? 0);
    return tax > 0 ? { priorGiftTimeBarredTax: tax } : {};
  };
  // 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율. ⑩b 분모 = 과세가액(§13 가산 증여 포함),
  //   ⑫b 분모 = 과세가액 − 상속인·수유자가 받지 않은 가산 증여(구 §3③ — 손자 등 비상속인 증여는 빠진다).
  const valueRatioEcho = (() => {
    if (!giftCreditValueRatio) return undefined;
    const payerGiftTotal = heirs
      .filter((h) => isPayer(h))
      .reduce((s, h) => s + (amountByDonee.get(h.id) ?? 0), 0);
    const allGiftTotal = priorGifts.reduce((s, g) => s + g.giftAmount, 0);
    const { taxableEstateValue } = giftCreditValueRatio;
    return { computedTax, taxableEstateValue, heirsEstateValue: taxableEstateValue - (allGiftTotal - payerGiftTotal) };
  })();
  /** 가산한 일반 증여(조특법 특례 제외 — 제척기간 만료분 포함)의 증여재산가액 — 구 §28② 후단 분자 */
  const creditGeneralValueOf = (id: string) =>
    priorGifts
      .filter((g) => g.doneeId === id && g.specialTreatmentType === undefined)
      .reduce((s, g) => s + g.giftAmount, 0);
  /** 상속인·수유자 외 자연인 ⑩b·⑩c — 한도 분자는 가산한 증여 전부, 증여세는 공제 대상(제척기간 만료 제외)만 */
  const nonHeirCreditOfAmounts = (gtb: number, giftValue: number, giftTax: number) => {
    const limit = valueRatioEcho
      ? valueRatioLimit(computedTax, giftValue, valueRatioEcho.taxableEstateValue)
      : taxBase > 0 && gtb > 0 ? safeMultiplyThenDivide(computedTax, gtb, taxBase) : 0;
    return { limit, credit: giftCreditExcludedByThreshold ? 0 : Math.min(giftTax, limit) };
  };
  const nonHeirCreditOf = (id: string) => {
    const giftValue = amountByDonee.get(id) ?? 0;
    return {
      ...nonHeirCreditOfAmounts(taxBaseByDonee.get(id) ?? 0, giftValue, credit.computedTaxByDonee.get(id) ?? 0),
      ...(valueRatioEcho ? { valueRatioGiftValue: giftValue } : {}),
    };
  };

  // 13-3: 직접배부 과세표준 = priorGiftTaxBase (이미 증여공제 후 값)
  // 13-4 & 13-5: 간접배부 분모·분자
  // 분모 = grossEstateWithGifts − Σ(상속인·수유자 외 자 사전증여 가산가액)
  // PDF 책 1864 산식: "(증여재산가액을 제외한 상속세 과세가액)"
  //   = 과세가액 − 가산 증여재산 가액 (모든 수증자)
  //   PDF: 8,775M − 760M − 1,500M − 700M = 5,815M
  const totalPriorGiftAmount = priorGifts.reduce(
    (s, g) => s + g.giftAmount,
    0,
  );
  const netEstateBase = grossEstateWithGifts - totalPriorGiftAmount;
  // 다목이 음수인 사람은 0으로 보고 넘는 금액은 나머지 사람에게 비율로 (사용자 결정 2026-12-25)
  const netShares = resolveNetShares({
    ids: heirs.filter((h) => isForProfitCorporate(h) || isPayer(h)).map((h) => h.id),
    received: [estateByHeir, presumedByHeir],
    deducted: [debtPrincipalByHeir, publicChargeByHeir, funeralByHeir, aggregateDebtByHeir, nonTaxableByHeir, notIncludedByHeir],
    netEstateBase,
  });
  const { indirectDenominator } = netShares;

  // 비상속인(상속인·수유자 외) 자연인 집계 (§3의2①·§28② 본문) — 영리법인과 평행 처리.
  //   후순위 other·인척(며느리 등 사전증여만)은 isInheritanceTaxPayer=false.
  //   영리법인과 동일하게 분모·분자·distributableTax에서 제외 + §28②본문 공제(⑩).
  const nonPayerNaturals = heirs.filter(
    (h) => !isForProfitCorporate(h) && !isPayer(h),
  );
  // 수증자를 고르지 않은 비상속인 행(카드 없음)도 같은 산식 — 상증령 §3①2호(inheritance-allocation-manual-non-heir.ts)
  const manualNonHeir = sumManualNonHeirGifts(priorGifts, nonHeirCreditOfAmounts);
  const nonPayerNaturalGiftTaxBase =
    nonPayerNaturals.reduce((s, h) => s + (taxBaseByDonee.get(h.id) ?? 0), 0) + (manualNonHeir?.giftTaxBase ?? 0);
  // §28② 본문 공제 합 = Σ Min(증여세 산출세액, floor(computedTax × giftTaxBase / taxBase))
  //   (§3의2① 영리법인 면제와 동일 산식 — inheritance-corporate-exemption.ts:102). §28① 단서는 nonHeirCreditOf.
  const nonPayerNaturalGiftCredit =
    nonPayerNaturals.reduce((s, h) => s + nonHeirCreditOf(h.id).credit, 0) + (manualNonHeir?.credit ?? 0);

  // 직접배부 합계 = Σ상속인·수유자 사전증여 과세표준 (유증받은 영리법인 포함 · 그 밖의 영리법인 + 비상속인 자연인 제외)
  // PDF 책 1864 ② 간접배부대상 = taxBase − 상속인 직접 − 비납세의무자 사전증여 과세표준
  let totalHeirDirectTaxBase = 0;
  for (const heir of heirs) {
    if (!isPayer(heir) && !corporateLegatees.has(heir.id)) continue; // 수유자 아닌 영리법인 + 비상속인 자연인 제외
    const heirGiftTaxBase = taxBaseByDonee.get(heir.id) ?? 0;
    totalHeirDirectTaxBase += heirGiftTaxBase;
  }
  // 과세표준 0원 — 상속공제가 과세가액 전부를 덮어 나눌 과세표준이 없다(§24 단서: 과세가액 5억 이하면 가산 증여재산을
  //   종합한도에서 빼지 않으므로 증여 과세표준이 과세표준보다 커질 수 있다). 이때 「과세표준 − 증여 과세표준」을 그대로 빼면
  //   상속인별 과세표준상당액이 음수로 나온다(2026-12-13 실측: 상속재산 1억·영리법인 증여 3억 → 분자 −300,000,000).
  //   배부할 과세표준·세액이 0이므로 분자·분모를 0으로 둔다. 과세표준이 양수인데 음수가 되는 경우(창업자금 특례 등)는
  //   사용자 결정(special-prior-gift-24-3-exclusion.anchor)대로 문언 계산 + 고지를 유지한다.
  const hasTaxBase = taxBase > 0;
  const indirectNumerator = hasTaxBase
    ? taxBase - totalHeirDirectTaxBase - corporateGiftTaxBase - nonPayerNaturalGiftTaxBase
    : 0;

  // 13-12: 배부대상 산출세액 = computedTax − 영리법인 사전증여 §28 공제 − 비상속인 자연인 §28②본문 공제 (할증 미포함).
  //   유증분 면제세액은 배부 뒤에 정해진다(STEP 13.2) — `corporateExemption`은 여기서는 §28 공제뿐이다.
  const distributableTax = computedTax - corporateExemption - nonPayerNaturalGiftCredit;

  // 13-8: 산출세액상당액 분모 = taxBase − 영리법인 − 비상속인 자연인 사전증여 과세표준
  const computedTaxShareDenominator = hasTaxBase
    ? taxBase - corporateGiftTaxBase - nonPayerNaturalGiftTaxBase
    : 0;
  // 과세표준 0원이면 ⑥ 직접배부(·과세표준상당액)도 0 — Σ상속인별 ⑥ = 과세표준 0(사용자 결정 2026-12-20).
  //   증여 과세표준 자체는 priorGiftTaxBase echo로 남긴다(⑩b·⑫b 카드 「증여재산 과세표준」).
  const directShareOf = (giftTaxBase: number) => (hasTaxBase ? giftTaxBase : 0);
  const zeroBaseGiftEcho = (giftTaxBase: number) =>
    !hasTaxBase && giftTaxBase > 0 ? { priorGiftTaxBase: giftTaxBase } : {};

  // 가목 음수 — 조특법 특례 증여가 있으면 문언 계산, 없으면 음수인 사람을 0으로 하고 넘는 금액을 비율로(사용자 결정 2026-12-26)
  const hasSpecialGift = priorGifts.some((g) => g.specialTreatmentType !== undefined);
  const redistributed =
    indirectNumerator < 0 && !hasSpecialGift && !keepNegativeShares
      ? redistributeNegativeTaxBaseShares({
          rows: heirs
            .filter((h) => isForProfitCorporate(h) || isPayer(h))
            .map((h) => ({
              id: h.id,
              corporate: isForProfitCorporate(h),
              direct: isForProfitCorporate(h) && !corporateLegatees.has(h.id) ? 0 : directShareOf(taxBaseByDonee.get(h.id) ?? 0),
            })),
          indirectNumerator,
          netShares,
          computedTaxShareDenominator,
          // 2001.1.1. 전 개시분은 ⑫b 한도 상한이 ⑪을 따라가 결정세액이 달라질 수 있어 직접배부를 줄이지 않는다
          keepDirectShares: giftCreditValueRatio !== undefined || params.legalRatioOnly === true,
        })
      : null;
  // 0 처리를 한 계산에만 §28② 후단 한도의 비율을 100%로 묶는다
  const capAtTaxBaseShare = redistributed !== null;

  // 상속인별 배부 계산 — Record (JSON-native, Map 직렬화 소실 방지)
  const perHeir: Record<string, HeirTaxBreakdown> = {};

  for (const heir of heirs) {
    const isCorporate = isForProfitCorporate(heir); // 영리법인만 면제 분기 — 비영리법인은 자연인(수유자) 과세
    const giftAmount = amountByDonee.get(heir.id) ?? 0;
    const giftTaxBase = taxBaseByDonee.get(heir.id) ?? 0;

    if (isCorporate) {
      // 영리법인: §3의2② — 사전증여분 echo + 유증분 배부(=면제세액). inheritance-allocation-corporate.ts
      // §28① 단서 전단 — 제척기간 만료 증여는 공제할 세액에서만 뺀다. 한도 분자·⑥ 직접배부·⑩a는 그대로
      //   (inheritance-corporate-exemption-step.ts와 같은 기준).
      const corporateBarredTax =
        (corporateComputedTaxByDonee.get(heir.id) ?? 0) - (credit.corporateComputedTaxByDonee.get(heir.id) ?? 0);
      perHeir[heir.id] = {
        ...buildCorporateRow({
          heirId: heir.id,
          categoryBreakdown: categoryBreakdownByHeir.get(heir.id) ?? emptyCategoryBreakdown(),
          giftAmount,
          giftTaxBase: directShareOf(giftTaxBase),
          // Phase B4 D-6: §3의2② 한도 echo (inheritance-corporate-exemption.ts와 동일 산식)
          priorGiftLimit:
            taxBase > 0 && giftTaxBase > 0
              ? safeMultiplyThenDivide(computedTax, giftTaxBase, taxBase)
              : 0,
          priorGiftComputedTax:
            corporateComputedTaxByDonee.get(heir.id) ??
            (heir.corporateGiftComputedTax || 0), // ⑩a — PriorGift 단일 진실
          directEstateAmount: estateByHeir.get(heir.id) ?? 0,
          presumedAmount: presumedByHeir.get(heir.id) ?? 0,
          debtPrincipalShare: debtPrincipalByHeir.get(heir.id) ?? 0,
          publicChargeShare: publicChargeByHeir.get(heir.id) ?? 0,
          funeralShare: funeralByHeir.get(heir.id) ?? 0,
          nonTaxableShare: nonTaxableByHeir.get(heir.id) ?? 0,
          notIncludedShare: notIncludedByHeir.get(heir.id) ?? 0,
          indirectNumerator,
          indirectDenominator,
          indirectOverride: redistributed?.indirectOf.get(heir.id),
          distributableTax,
          computedTaxShareDenominator,
          ...(indirectDenominator <= 0 && indirectNumerator < 0 ? { directTaxBaseTotal: totalHeirDirectTaxBase } : {}),
          ...(corporateLegatees.has(heir.id)
            ? {
                legateeCreditableGiftTax: giftCreditExcludedByThreshold
                  ? 0
                  : (credit.corporateComputedTaxByDonee.get(heir.id) ?? 0),
              }
            : {}),
        }),
        ...(corporateBarredTax > 0 ? { priorGiftTimeBarredTax: corporateBarredTax } : {}),
        ...zeroBaseGiftEcho(giftTaxBase),
      };
      continue;
    }

    // 비상속인 자연인 (후순위 other·인척 — 며느리 등 사전증여만): §3의2① 납부의무 없음.
    //   ⑪ 산출세액 배부·⑫ 증여세액공제 제외. ⑩ §28② 본문 증여세액공제 echo (영리법인 §3의2②와 평행).
    if (!isPayer(heir)) {
      const { limit, credit: nonHeirCredit, valueRatioGiftValue } = nonHeirCreditOf(heir.id);
      const giftTax = computedTaxByDonee.get(heir.id) ?? 0;
      perHeir[heir.id] = {
        heirId: heir.id,
        directEstateAmount: 0,
        priorGiftAmount: giftAmount,
        presumedAmount: 0,
        debtShare: 0,
        taxableValueShare: giftAmount, // 비상속인은 사전증여 가산분만
        directTaxBaseShare: directShareOf(giftTaxBase), // ⑥ 직접배부 표시 echo (분모는 위에서 제외)
        indirectTaxBaseShare: 0,
        taxBaseShare: directShareOf(giftTaxBase),
        computedTaxShare: 0, // ⑪ 배부 제외
        generationSkipSurcharge: 0,
        priorGiftCredit: 0, // ⑫ 제외
        preFilingCreditTax: 0,
        filingCredit: 0,
        finalTax: 0,
        categoryBreakdown: emptyCategoryBreakdown(),
        grossInheritance: 0,
        isTaxPayer: false,
        nonHeirGiftCreditLimit: limit, // ⑩b §28②본문 한도
        nonHeirGiftCredit: nonHeirCredit, // ⑩c = Min(증여세, 한도) — §28① 단서면 0
        ...(valueRatioGiftValue !== undefined ? { priorGiftCreditValueRatioGiftValue: valueRatioGiftValue } : {}),
        priorGiftComputedTax: giftTax, // ⑩a (제척기간 만료분 포함 — 서식 칸)
        ...timeBarredEcho(heir.id),
        ...zeroBaseGiftEcho(giftTaxBase),
      };
      continue;
    }

    // 13-2: 과세가액상당액 = 사전증여 + 다목(본래 + 추정 − 채무 분담 − 비과세 차감, 0 하한)
    const directEstateAmount = estateByHeir.get(heir.id) ?? 0;
    const presumedAmount = presumedByHeir.get(heir.id) ?? 0;
    // ㉡ 3분할 재구성 → debtShare(합) 불변
    const debtPrincipalShare = debtPrincipalByHeir.get(heir.id) ?? 0;
    const publicChargeShare = publicChargeByHeir.get(heir.id) ?? 0;
    const funeralShare = funeralByHeir.get(heir.id) ?? 0;
    const aggregateDebtShare = aggregateDebtByHeir.get(heir.id) ?? 0;
    const debtShare = debtPrincipalShare + publicChargeShare + funeralShare + aggregateDebtShare;
    // ㉠ 2분할 재구성 → exemptShare(합) 불변
    const nonTaxableShare = nonTaxableByHeir.get(heir.id) ?? 0;
    const notIncludedShare = notIncludedByHeir.get(heir.id) ?? 0;
    const exemptShare = nonTaxableShare + notIncludedShare;
    const taxableValueShare = giftAmount + netShares.shareOf(heir.id);

    // 13-3: 직접배부 = giftTaxBase (이미 공제 후) — 과세표준 0원이면 0
    const directTaxBaseShare = directShareOf(giftTaxBase);

    // 13-6: 간접배부 = floor(indirectNumerator × (taxableValueShare − giftAmount) / indirectDenominator)
    // BigInt — 2^53 초과 곱셈 정밀도 손실 방지
    const indirectBase = taxableValueShare - giftAmount;
    const indirectTaxBaseShare =
      redistributed?.indirectOf.get(heir.id) ??
      (indirectDenominator > 0
        ? bigIntRoundDiv(
            BigInt(indirectNumerator) * BigInt(indirectBase),
            BigInt(indirectDenominator),
          )
        : 0);

    // 13-7: 과세표준상당액 = 직접 + 간접
    const taxBaseShare = directTaxBaseShare + indirectTaxBaseShare;

    // 13-8: 산출세액상당액 — PDF 책 1867 안분 round 적용
    const computedTaxShare =
      computedTaxShareDenominator > 0
        ? bigIntRoundDiv(
            BigInt(distributableTax) * BigInt(taxBaseShare),
            BigInt(computedTaxShareDenominator),
          )
        : 0;

    // 13-9: 세대생략 할증 가산 (수유자만)
    // per-heir 경로: perHeirSurcharge[id] 개별값, 레거시: generationSkipSurcharge 전액
    const surchargeForHeir = perHeirSurcharge != null
      ? (perHeirSurcharge[heir.id] ?? 0)
      : (heir.isGenerationSkipBeneficiary ? generationSkipSurcharge : 0);

    // 13-10: 사전증여세액공제 (§28 안분 한도)
    //   한도 = round((상속인별 산출세액상당액 + 그 상속인 §27 할증) × 일반 증여 과세표준 / 과세표준상당액)
    //   §28② 후단 「각자가 납부할 상속세액」(§3의2①) = ⑪ + *4 — 할증은 그 세대생략 상속인·수유자에게만 귀속.
    //   공제 = Min(일반 증여세 산출세액, 한도) + 특례 증여세액
    //   조특법 §30의5⑩·§30의6⑤ 특례분은 「같은 조 제2항에도 불구하고」 §28② 후단 한도를 받지 않는다.
    //   그래서 한도 분자(가산한 증여재산의 과세표준)도 일반 증여분만 — 특례 과세표준을 넣으면 특례 몫의
    //   산출세액이 일반분 한도로 한 번 더 쓰인다. 분모(과세표준상당액, 상증령 §3①1호)와 직접배부는 특례 포함 그대로.
    //   §28① 단서: 제척기간 만료 증여는 증여세에서만 빼고(credit 집계 — 한도 분자에는 남긴다), 과세가액 5억원 이하면 ⑫c 전부 0.
    const giftTaxPaid = computedTaxByDonee.get(heir.id) ?? 0; // ⑫a echo — 제척기간 만료분 포함(서식 칸)
    const creditSpecialTax = credit.specialTaxByDonee.get(heir.id) ?? 0;
    const specialGiftTax = giftCreditExcludedByThreshold ? 0 : creditSpecialTax;
    const generalGiftTax = (credit.computedTaxByDonee.get(heir.id) ?? 0) - creditSpecialTax;
    const specialGiftTaxBase = specialTaxBaseByDonee.get(heir.id) ?? 0;
    const generalGiftTaxBase = giftTaxBase - specialGiftTaxBase;
    let priorGiftCredit = 0;
    let priorGiftCreditLimitForEcho = 0; // Phase B2 echo (⑫b) — 특례만 있으면 0
    // 2001.1.1. 전 상속개시분 — 구 §28② 후단 재산가액 비율(⑪과 무관 — 흡수자 재계산도 다시 내지 않는다)
    const generalGiftValue = valueRatioEcho ? creditGeneralValueOf(heir.id) : 0;
    if (valueRatioEcho) {
      if (!giftCreditExcludedByThreshold && generalGiftValue > 0) {
        priorGiftCreditLimitForEcho = heirValueRatioLimit(
          { ...valueRatioEcho, surcharge: surchargeForHeir, heirValue: taxableValueShare, payableTax: computedTaxShare + surchargeForHeir },
          generalGiftValue,
        );
        if (generalGiftTax > 0) priorGiftCredit = Math.min(generalGiftTax, priorGiftCreditLimitForEcho);
      }
    } else if (!giftCreditExcludedByThreshold && taxBaseShare > 0 && generalGiftTaxBase > 0) {
      // PDF 책 안분 round-half-up — ⑪은 반올림 전 유리수로 두고 한 번만 반올림(이중 반올림 1원 차이 방지)
      priorGiftCreditLimitForEcho = heirPriorGiftCreditLimit({
        distributableTax,
        computedTaxShareDenominator,
        taxBaseShare,
        surcharge: surchargeForHeir,
        giftTaxBase: generalGiftTaxBase,
        capAtTaxBaseShare,
        computedTaxShare,
      });
      if (generalGiftTax > 0) {
        priorGiftCredit = Math.min(generalGiftTax, priorGiftCreditLimitForEcho);
      }
    }
    priorGiftCredit += specialGiftTax;

    // 13-11: 차가감세액 = (산출세액상당액 + 할증) − 사전증여세액공제
    const preFilingCreditTax = computedTaxShare + surchargeForHeir - priorGiftCredit;

    // 13-12: 신고세액공제 중간값 = round(차가감 × §69 연도율). 최종 ⑭는 끝에서 allocateFilingCreditByLargestRemainder가
    //   총액(책 1867 = 총액 × 3% 반올림)을 최대잔여법으로 나눠 덮어쓴다(책 1859 표 ⑭ = 상속인별 배분).
    //   율은 상속개시일 연도별(filingRatePct). 3% 고정 시 2019년 이전 상속 과다과세.
    const filingCredit = isFiledOnTime
      ? bigIntRoundDiv(BigInt(preFilingCreditTax) * BigInt(filingRatePct), 100n)
      : 0;

    // 13-13: 자진납부세액
    const finalTax = preFilingCreditTax - filingCredit;

    // Phase B4 echo — heir 분기
    // *5 부담비율 = taxBaseShare / (taxBase − corporate 사전증여 과세표준) — 4자리 절사
    // PDF 책 표8 0.3169·0.4772·0.1596·0.0461 모두 절사(floor) — round-down
    const burdenRatio =
      computedTaxShareDenominator > 0
        ? Math.floor((taxBaseShare / computedTaxShareDenominator) * 10000) /
          10000
        : 0;

    perHeir[heir.id] = {
      heirId: heir.id,
      directEstateAmount,
      priorGiftAmount: giftAmount,
      presumedAmount,
      debtShare,
      excludedFromTaxation: exemptShare, // ㉠ 과세제외 per-heir (작업4 — 죽은 필드 활성화)
      // ㉠ 2행·㉡ 3행 분리 echo (합 필드 보존, 표시 전용)
      nonTaxableShare,
      notIncludedShare,
      debtPrincipalShare,
      publicChargeShare,
      funeralShare,
      ...(aggregateDebtShare > 0 ? { aggregateDebtShare } : {}),
      taxableValueShare,
      directTaxBaseShare,
      indirectTaxBaseShare,
      taxBaseShare,
      computedTaxShare,
      generationSkipSurcharge: surchargeForHeir,
      priorGiftCredit,
      ...(specialGiftTax > 0 ? { priorGiftSpecialCredit: specialGiftTax } : {}),
      ...(specialGiftTaxBase > 0 ? { priorGiftSpecialTaxBase: specialGiftTaxBase } : {}),
      preFilingCreditTax,
      filingCredit,
      finalTax,
      // Phase B2 echo — heir 분기
      priorGiftCreditLimit: priorGiftCreditLimitForEcho, // ⑫b
      priorGiftComputedTax: giftTaxPaid, // ⑫a
      ...(valueRatioEcho ? { priorGiftCreditValueRatioGiftValue: generalGiftValue } : {}),
      ...timeBarredEcho(heir.id),
      ...zeroBaseGiftEcho(giftTaxBase),
      burdenRatio, // *5
      isTaxPayer: true, // §3의2① 상속인·수유자 납부의무자
    };
  }

  // T10 (N4) 배부 총액 보존 + D-5 영리법인 유증 상한 — inheritance-allocation-corporate.ts
  //   §3의2① 납부의무자만 잔액 흡수 대상 (비상속인 사전증여자 등 isTaxPayer=false 제외 — 세액 오귀속 방지)
  const corporateBequestCut = balanceAllocationTotals({
    perHeir,
    payerIds: heirs
      .filter((h) => !isForProfitCorporate(h) && perHeir[h.id]?.isTaxPayer)
      .map((h) => h.id),
    corporateBequestIds: heirs
      .filter(
        (h) =>
          isForProfitCorporate(h) &&
          ((perHeir[h.id]?.indirectTaxBaseShare ?? 0) > 0 || (perHeir[h.id]?.corporateLegateeGiftTaxShare ?? 0) > 0),
      )
      .map((h) => h.id),
    indirectNumerator,
    indirectDenominator,
    distributableTax,
    computedTaxShareDenominator,
    directSharesScaled: redistributed?.directSharesScaled, legalRatioOnly: params.legalRatioOnly,
    isFiledOnTime,
    filingRatePct,
    // §28 공제 재계산 — 증여세는 공제 대상(제척기간 만료 제외) 집계, 한도 분자는 가산한 증여 전부(상속인별 루프와 같은 기준)
    computedTaxByDonee: credit.computedTaxByDonee,
    specialTaxByDonee: credit.specialTaxByDonee,
    specialTaxBaseByDonee,
    creditTaxBaseByDonee: taxBaseByDonee,
    giftCreditExcludedByThreshold,
    giftCreditValueRatio: valueRatioEcho !== undefined,
    capAtTaxBaseShare,
    // 2001.1.1. 전 상속개시분 — 흡수자 ⑪이 바뀌면 한도 상한(각자가 납부할 상속세액)도 바뀌므로 같은 헬퍼로 다시 낸다
    ...(valueRatioEcho
      ? {
          valueRatioLimitOf: (h: HeirTaxBreakdown) =>
            heirValueRatioLimit(
              {
                ...valueRatioEcho,
                surcharge: h.generationSkipSurcharge,
                heirValue: h.taxableValueShare,
                payableTax: h.computedTaxShare + h.generationSkipSurcharge,
              },
              h.priorGiftCreditValueRatioGiftValue ?? 0,
            ),
        }
      : {}),
  });

  // 13-11 보강: §29·§30 세액공제 납부비율 안분 + ⑬ 음수 재배부 (⑭·⑮ 재계산)
  const otherCreditTotal =
    foreignTaxCredit !== undefined || shortTermReinheritCredit !== undefined
      ? (foreignTaxCredit ?? 0) + (shortTermReinheritCredit ?? 0)
      : undefined;
  const otherCredit = allocateOtherCredits({
    perHeir,
    payerIds: heirs.filter((h) => perHeir[h.id]?.isTaxPayer).map((h) => h.id),
    totalCredit: otherCreditTotal ?? 0,
    isFiledOnTime,
    filingRatePct,
    specialNonRefundableCap: specialTreatmentNonRefundable,
    specialCredit: specialTreatmentCredit,
    creditCutByCap,
    undistributedTax: distributableTax - Object.values(perHeir).reduce((s, h) => s + h.computedTaxShare, 0),
  });

  // 13-11.5: 비율(령 §3①1호 나목·2호 분모)이 0 이하라 나누지 못하고 §29·§30을 빼고도 남은 산출세액 — 받은 순재산 비율
  const naturalPayerIds = heirs.filter((h) => perHeir[h.id]?.isTaxPayer).map((h) => h.id);
  const unrated = params.legalRatioOnly ? null : allocateUnratedTaxByReceived({
    perHeir,
    payerIds: naturalPayerIds,
    distributableTax,
    heldByCredits: otherCredit?.held ?? 0,
    computedTaxShareDenominator,
    indirectNumerator,
    indirectDenominator,
    netShareOf: netShares.shareOf,
    isFiledOnTime,
    filingRatePct,
  });

  const otherCreditLeft = (otherCredit?.unallocated ?? 0) - (unrated ? (otherCredit?.held ?? 0) : 0);
  if (!params.legalRatioOnly) balanceNegativeTax(perHeir, naturalPayerIds);

  // 13-12 보강: §69①1호 — §74 징수유예 상속인별 몫을 ⑭ 기준에서 뺀다(⑬·⑮ = ⑬ − ⑭ 정의는 그대로)
  const cultural = allocateCulturalDeferral({
    perHeir,
    payerIds: heirs.filter((h) => perHeir[h.id]?.isTaxPayer).map((h) => h.id),
    items: estateItems.filter((it) => culturalDeferral?.itemIds.includes(it.id)),
    valuatedAmountById,
    legalShares,
    deferredTax: culturalDeferral?.deferredTax ?? 0,
    surchargeShares: culturalDeferral?.surchargeShares,
    deductedByHeir: culturalDeferral?.deductedByHeir,
    isFiledOnTime,
    filingRatePct,
  });

  // 13-12 최종: §69① 총액(round-half-up(Σ(⑬ − 징수유예 몫) × 율))을 납세의무자에게 최대잔여법으로 배분 — Σ⑭ = 총액
  const filingPayerIds = heirs.filter((h) => perHeir[h.id]?.isTaxPayer).map((h) => h.id);
  allocateFilingCreditByLargestRemainder({ perHeir, payerIds: filingPayerIds, isFiledOnTime, filingRatePct });

  // Phase B4: categoryBreakdown · grossInheritance를 heir 분기에 후입력
  for (const heir of heirs) {
    if (isForProfitCorporate(heir)) continue; // 영리법인은 buildCorporateRow에서 입력 완료
    const bd = categoryBreakdownByHeir.get(heir.id);
    if (bd && perHeir[heir.id]) {
      perHeir[heir.id].categoryBreakdown = bd;
      perHeir[heir.id].grossInheritance =
        bd.financial + bd.realEstate + bd.stock + bd.other;
    }
  }

  const breakdown = buildAllocationBreakdown({
    taxBase,
    distributableTax,
    corporateExemption,
    nonPayerNaturalGiftCredit,
    totalHeirDirectTaxBase,
    corporateGiftTaxBase,
    nonPayerNaturalGiftTaxBase,
    indirectNumerator,
    netEstateBase,
    shortfallTotal: netShares.shortfallTotal,
    computedTaxShareDenominator,
  });

  // T3(a): 자산 단위 정합 가드 — 협의분할 합 ≠ 엔진 평가액(valuatedAmountById) 자산 echo.
  //   정상 흐름은 validateEstateItemAllocations가 선차단 → 비어 있음. 검증 우회 방어용.
  const allocationMismatch: AllocationMismatch[] = [];
  for (const item of estateItems) {
    if (!item.heirAllocations || item.heirAllocations.length === 0) continue;
    const expected = valuatedAmountById.get(item.id) ?? 0;
    if (expected === 0) continue;
    const actual = item.heirAllocations.reduce((s, a) => s + a.amount, 0);
    if (actual !== expected) {
      allocationMismatch.push({ assetId: item.id, expected, actual, delta: actual - expected });
    }
  }

  return {
    perHeir,
    distributableTax,
    nonPayerNaturalGiftCredit,
    ...(manualNonHeir ? { manualNonHeirGifts: manualNonHeir } : {}),
    indirectDistributionBase: netEstateBase,
    ...netShares.echo,
    indirectNumerator,
    ...(redistributed ? { clampedTaxBaseShareByHeir: redistributed.clamped } : {}),
    ...(redistributed?.directSharesScaled ? { directSharesScaled: true as const } : {}),
    ...(unrated ? { unratedTax: unrated } : {}),
    ...(indirectNumerator < 0 && hasSpecialGift && priorGifts.some((g) => g.specialTreatmentType === undefined)
      ? { negativeIndirectMixedSpecial: true as const }
      : {}),
    computedTaxShareDenominator,
    usedLegalShareFallback,
    ...(aggregateDebt > 0 && aggregateDebtByHeir.size > 0 ? { aggregateDebtTotal: aggregateDebt } : {}),
    ...(debtsByReceivedTotal > 0 ? { debtsByReceivedTotal } : {}),
    breakdown,
    // 반올림 ±N원으로 깎인 것은 알리지 않는다 — 배분되지 않은 차감액이 있을 때만
    ...(corporateBequestCut > 0 && netShares.undistributedDeduction > 0
      ? { corporateBequestOverflowCapped: corporateBequestCut }
      : {}),
    ...(otherCreditTotal !== undefined ? { otherCreditTotal } : {}),
    ...((otherCredit?.redistributed ?? 0) > 0 ? { otherCreditRedistributed: otherCredit!.redistributed } : {}),
    ...((otherCredit?.zeroShareCredit ?? 0) > 0 ? { otherCreditZeroShare: otherCredit!.zeroShareCredit } : {}),
    // 받은 재산 비율 배부를 했으면 held 몫은 이미 반영됐다(그만큼 덜 배부) — 「남아 배부하지 못함」이 아니다
    ...(otherCreditLeft > 0 ? { otherCreditUnallocated: otherCreditLeft } : {}),
    ...((otherCredit?.specialNonRefundable ?? 0) > 0
      ? { specialCreditNonRefundable: otherCredit!.specialNonRefundable }
      : {}),
    ...((otherCredit?.overflow ?? 0) > 0 ? { priorGiftOverflowTotal: otherCredit!.overflow } : {}),
    ...((otherCredit?.unlistedSpecial ?? 0) > 0 ? { unlistedSpecialCredit: otherCredit!.unlistedSpecial } : {}),
    ...(cultural ? { culturalDeferralTotal: cultural.total } : {}),
    ...((cultural?.redistributed ?? 0) > 0 ? { culturalDeferralRedistributed: cultural!.redistributed } : {}),
    ...((cultural?.unallocated ?? 0) > 0 ? { culturalDeferralUnallocated: cultural!.unallocated } : {}),
    ...(allocationMismatch.length > 0 ? { allocationMismatch } : {}),
    ...(giftCreditExcludedByThreshold ? { giftCreditExcludedByThreshold: true as const } : {}),
    ...(valueRatioEcho ? { giftCreditValueRatio: valueRatioEcho } : {}),
  };
}
