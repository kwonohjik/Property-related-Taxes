/**
 * 상속인별 산출세액 배부 (상증법 §3·§28, 집행기준 19-17-1, 재재산 46014-247, 2000.8.26.)
 *
 * 상속재산을 협의분할로 여러 상속인·수유자·영리법인이 나눠 받는 경우 산출세액을
 * 상속인별로 안분하여 납부 세액을 계산.
 *
 * 산출 순서 (Design §5 STEP 13):
 *   13-2: 상속인별 과세가액상당액 = 직접분배 (본래·간주·추정·사전증여) − 채무·공과·장례비 분담
 *   13-3: 직접배부 과세표준 = max(0, 상속인별 사전증여 과세표준 − 증여공제)
 *   13-4: 간접배부 분모 = grossEstateWithGifts − Σ(상속인·수유자 외 자가 받은 사전증여 가산가액)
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

import { INH } from "./legal-codes";
import {
  computeLegalShares,
  distributeByLegalShares,
} from "./inheritance-legal-share";
import { emptyCategoryBreakdown } from "./inheritance-asset-category";
import { isForProfitCorporate, isInheritanceTaxPayer } from "./inheritance-gift-common";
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
// 800줄 정책 분리 — 기존 import 경로(inheritance-allocation) 유지용 re-export
export {
  aggregateEstateByHeir,
  aggregatePriorGiftByDonee,
  calcHeirTaxBaseShare,
  type HeirTaxBaseShareInput,
} from "./inheritance-allocation-aggregate";
import {
  resolveAllocationsByHeir,
  computeExemptByHeir,
  computeDebtByHeirWithFuneralCap,
  aggregateCategoryBreakdownByHeir,
} from "./inheritance-allocation-deductions";
import type {
  Heir,
  PriorGift,
  HeirAllocation,
  HeirAllocationResult,
  AllocationMismatch,
  HeirTaxBreakdown,
  CalculationStep,
  EstateItem,
  PresumedInheritanceItem,
  DebtItem,
  ExemptionCheckedItem,
} from "./types/inheritance-gift.types";

// ────────────────────────────────────────────────────
// 통합 배부 입력
// ────────────────────────────────────────────────────

export interface HeirAllocationParams {
  heirs: Heir[];
  estateItems: EstateItem[];
  presumedItems: PresumedInheritanceItem[];
  debtItems: DebtItem[];
  /** 엔진 총 장례비 공제(§9② floor·한도·비거주자 §14② 반영). 장례비 인별 안분 단일진실(Σ==이 값). */
  funeralDeduction: number;
  /**
   * 공과금·채무 합산 입력액(debtItems 없음·거주자 — STEP 3 legacy debts). 법정상속분(민법 §1009)으로 배분한다.
   * 미전달·0이면 배분하지 않는다(debtItems 경로·비거주자).
   */
  aggregateDebt?: number;
  priorGifts: PriorGift[];
  /** 추정상속재산 항목별 가산액 — items가 PresumedInheritanceItemResult 매핑된 결과 (id→addedAmount) */
  presumedAddedById: Map<string, number>;
  /** estateItem id → 평가액(valuatedAmount). 협의분할 미입력 자산의 법정상속분 배분 기준 */
  valuatedAmountById: Map<string, number>;
  /** 상속세 과세표준 */
  taxBase: number;
  /** 산출세액 (할증 전) */
  computedTax: number;
  /** 세대생략 할증세액 (해당 수유자에게 직접 가산) */
  generationSkipSurcharge: number;
  /**
   * §27 per-heir 할증세액 Map (heirId → 개별 할증액).
   * STEP 9 per-heir 경로 시 존재 — undefined면 레거시 단일 fallback 사용.
   */
  perHeirSurcharge?: Record<string, number>;
  /** 영리법인 면제세액 */
  corporateExemption: number;
  /** 영리법인 사전증여 과세표준 (분모 보정용) */
  corporateGiftTaxBase: number;
  /** grossEstateWithGifts — 간접배부 분모 산정에 사용 */
  grossEstateWithGifts: number;
  /** §69 신고세액공제 적용 여부 (기한 내 신고) */
  isFiledOnTime: boolean;
  /**
   * §69 신고세액공제율 (상속개시일 연도별 — 2016이전 0.1·2017 0.07·2018 0.05·2019~ 0.03).
   * resolveFilingCreditRate(deathDate) 결과. 미전달 시 배부표가 3% 고정되어 요약(연도율)을
   * reconcile로 덮어써 2019년 이전 상속 과다과세.
   */
  filingCreditRate: number;
  /** 비과세 항목 (협의분할 분배 소스). 작업4 — 미입력 시 빈 배열로 무영향 */
  exemptionItems?: ExemptionCheckedItem[];
  /** ruleId → 인정 비과세액(itemResults[].exemptAmount). per-heir 차감 target. 작업4 */
  recognizedExemptByRuleId?: Map<string, number>;
  /**
   * §29 외국납부세액공제 실제 공제액 (요약 경로 — §29 한도·잔액 클램프 후 creditResult.foreignTaxCredit).
   * §30과 합해 납세의무자 ⑬에서 납부비율로 안분해 뺀다. 미전달 시 안분하지 않는다(종전 동작).
   */
  foreignTaxCredit?: number;
  /** §30 단기재상속세액공제 실제 공제액 (§30③ 클램프 후 creditResult.shortTermReinheritCredit) */
  shortTermReinheritCredit?: number;
  /** 요약 경로에서 공제하지 않은 특례 증여세(creditResult.specialTreatmentNonRefundable) — 비환급 고지 금액의 상한 */
  specialTreatmentNonRefundable?: number;
  /**
   * §74 징수유예액(요약 경로)과 그 대상 자산 id — §69①1호로 신고세액공제 기준에서 뺄 상속인별 몫을 정한다
   * (inheritance-allocation-cultural-deferral.ts). 미전달·0이면 종전 동작.
   * surchargeShares = 세대생략 할증 중 문화유산 몫(서면4팀-1746) — 그 세대생략 상속인에게 직접 귀속.
   */
  culturalDeferral?: {
    deferredTax: number;
    itemIds: string[];
    surchargeShares?: { heirId: string; share: number }[];
  };
  /**
   * §28① 단서 후단 — 상속세 과세가액 5억원 이하(2016.1.1. 이후 개시분)라 증여세액공제를 하지 않는다
   * (isGiftCreditExcludedByEstateThreshold — 요약 calcGiftTaxCredit과 같은 판정). true면 ⑩c·⑫c 모두 0.
   */
  giftCreditExcludedByThreshold: boolean;
  /**
   * 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율 한도의 기준 상속세 과세가액(§13 가산 증여 포함).
   * 주면 ⑩b = floor(산출세액 × 가산 증여재산가액 / 과세가액), ⑫b = heirValueRatioLimit(inheritance-gift-credit-value-ratio.ts).
   * 미전달 = 현행 과세표준 비율.
   */
  giftCreditValueRatio?: { taxableEstateValue: number };
}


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
    culturalDeferral,
    giftCreditExcludedByThreshold,
    giftCreditValueRatio,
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
  const { debtPrincipalByHeir, publicChargeByHeir, funeralByHeir, aggregateDebtByHeir } =
    computeDebtByHeirWithFuneralCap(debtItems, legalShares, funeralDeduction, aggregateDebt);

  // 추정상속재산 분배 — heirAllocations 입력 항목은 개별 비율 안분, 미입력 항목은 법정상속분.
  // ★ 미입력 항목이 여럿이면 added를 합산한 뒤 **1회만** distributeByLegalShares 적용.
  //   (항목별로 floor 안분하면 매 항목 잔액 흡수자(최다분자 상속인)가 +오차를 누적해
  //    350M → 배우자 150,000,004 / 자녀 99,999,998 같은 오차 발생. 합산 1회 안분으로 차단.)
  const presumedByHeir = new Map<string, number>();
  let unallocatedPresumedTotal = 0; // 미입력(법정상속분 fallback) 항목 added 합산
  for (const pi of presumedItems) {
    const added = presumedAddedById.get(pi.id) ?? 0;
    if (added === 0) continue;
    const totalAlloc =
      pi.heirAllocations?.reduce((s, a) => s + a.amount, 0) ?? 0;
    if (pi.heirAllocations && pi.heirAllocations.length > 0 && totalAlloc > 0) {
      // 협의분할 입력 — 개별 비율 안분 (사용자 명시 분배. 통상 added == totalAlloc)
      // L-2 수정: 마지막 항목에 잔액 흡수 (feedback_floor_residual_absorption)
      //   added != totalAlloc 시 각 항목 독립 floor → Σshare < added 최대 (n-1)원.
      //   마지막 alloc에서 앞 항목 floor 합을 뺀 잔액을 배분하여 Σ == added 보장.
      //   통상 케이스(added == totalAlloc)에선 마지막 항목도 동일 floor 값 → 결과 불변.
      //   곱이 2^53을 넘으면 double 곱이 반올림돼 통상 케이스에서도 1원이 옮겨 갔다 → BigInt 경로(2026-12-14).
      let allocatedSum = 0;
      const allocs = pi.heirAllocations;
      for (let ai = 0; ai < allocs.length; ai++) {
        const alloc = allocs[ai];
        const isLast = ai === allocs.length - 1;
        const share = isLast
          ? added - allocatedSum  // 잔액 흡수 — Σ == added 보장
          : safeMultiplyThenDivide(added, alloc.amount, totalAlloc);
        allocatedSum += share;
        presumedByHeir.set(
          alloc.heirId,
          (presumedByHeir.get(alloc.heirId) ?? 0) + share,
        );
      }
    } else {
      // 미입력(또는 빈 협의분할) — 합산 후 일괄 안분 대상에 누적
      unallocatedPresumedTotal += added;
    }
  }
  if (unallocatedPresumedTotal > 0) {
    const dist = distributeByLegalShares(unallocatedPresumedTotal, legalShares);
    for (const [heirId, amt] of dist) {
      presumedByHeir.set(heirId, (presumedByHeir.get(heirId) ?? 0) + amt);
    }
  }

  const {
    amountByDonee,
    taxBaseByDonee,
    computedTaxByDonee,
    specialTaxBaseByDonee,
    corporateComputedTaxByDonee,
  } = sumPriorGiftsByDonee(priorGifts);
  // §28① 단서 전단 — 증여세 부과제척기간 만료 증여는 ⑥(직접·간접배부)·⑫a·⑩a에는 그대로 두고
  //   §28 공제 집계(⑩b·⑩c·⑫b 분자·⑫c)에서만 뺀다(요약 calcGiftTaxCredit의 creditableGifts와 같은 기준).
  //   특례 증여도 같다 — 조특법 §30의5⑩(§30의6⑤ 준용)은 §28②만 배제한다.
  const credit = sumPriorGiftsByDonee(filterCreditableGifts(priorGifts));
  /** 제척기간 만료로 공제에서 뺀 증여세·한도 분자 과세표준 echo (있을 때만) */
  const timeBarredEcho = (id: string, taxBaseCut: number) => {
    const tax = (computedTaxByDonee.get(id) ?? 0) - (credit.computedTaxByDonee.get(id) ?? 0);
    return tax > 0 || taxBaseCut > 0
      ? { priorGiftTimeBarredTax: tax, priorGiftTimeBarredTaxBase: taxBaseCut }
      : {};
  };
  // 2001.1.1. 전 상속개시분 — 구 §28② 재산가액 비율. ⑩b 분모 = 과세가액(§13 가산 증여 포함),
  //   ⑫b 분모 = 과세가액 − 상속인·수유자가 받지 않은 가산 증여(구 §3③ — 손자 등 비상속인 증여는 빠진다).
  const valueRatioEcho = (() => {
    if (!giftCreditValueRatio) return undefined;
    const payerGiftTotal = heirs
      .filter((h) => !isForProfitCorporate(h) && isInheritanceTaxPayer(h, legalShares))
      .reduce((s, h) => s + (amountByDonee.get(h.id) ?? 0), 0);
    const allGiftTotal = priorGifts.reduce((s, g) => s + g.giftAmount, 0);
    const { taxableEstateValue } = giftCreditValueRatio;
    return { computedTax, taxableEstateValue, heirsEstateValue: taxableEstateValue - (allGiftTotal - payerGiftTotal) };
  })();
  /** 공제 대상 일반 증여(제척기간 만료·조특법 특례 제외)의 증여재산가액 — 구 §28② 후단 분자 */
  const creditGeneralValueOf = (id: string) =>
    filterCreditableGifts(priorGifts)
      .filter((g) => g.doneeId === id && g.specialTreatmentType === undefined)
      .reduce((s, g) => s + g.giftAmount, 0);
  /** 상속인·수유자 외 자연인 ⑩b·⑩c — 한도 분자·증여세 모두 공제 대상(제척기간 만료 제외) 증여만 */
  const nonHeirCreditOfAmounts = (gtb: number, giftValue: number, giftTax: number) => {
    const limit = valueRatioEcho
      ? valueRatioLimit(computedTax, giftValue, valueRatioEcho.taxableEstateValue)
      : taxBase > 0 && gtb > 0 ? safeMultiplyThenDivide(computedTax, gtb, taxBase) : 0;
    return { limit, credit: giftCreditExcludedByThreshold ? 0 : Math.min(giftTax, limit) };
  };
  const nonHeirCreditOf = (id: string) => {
    const giftValue = credit.amountByDonee.get(id) ?? 0;
    return {
      ...nonHeirCreditOfAmounts(credit.taxBaseByDonee.get(id) ?? 0, giftValue, credit.computedTaxByDonee.get(id) ?? 0),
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
  const indirectDenominator = grossEstateWithGifts - totalPriorGiftAmount;

  // 비상속인(상속인·수유자 외) 자연인 집계 (§3의2①·§28② 본문) — 영리법인과 평행 처리.
  //   후순위 other·인척(며느리 등 사전증여만)은 isInheritanceTaxPayer=false.
  //   영리법인과 동일하게 분모·분자·distributableTax에서 제외 + §28②본문 공제(⑩).
  const nonPayerNaturals = heirs.filter(
    (h) => !isForProfitCorporate(h) && !isInheritanceTaxPayer(h, legalShares),
  );
  // 수증자를 고르지 않은 비상속인 행(카드 없음)도 같은 산식 — 상증령 §3①2호(inheritance-allocation-manual-non-heir.ts)
  const manualNonHeir = sumManualNonHeirGifts(priorGifts, filterCreditableGifts(priorGifts), nonHeirCreditOfAmounts);
  const nonPayerNaturalGiftTaxBase =
    nonPayerNaturals.reduce((s, h) => s + (taxBaseByDonee.get(h.id) ?? 0), 0) + (manualNonHeir?.giftTaxBase ?? 0);
  // §28② 본문 공제 합 = Σ Min(증여세 산출세액, floor(computedTax × giftTaxBase / taxBase))
  //   (§3의2② 영리법인 면제와 동일 산식 — inheritance-corporate-exemption.ts:102). §28① 단서는 nonHeirCreditOf.
  const nonPayerNaturalGiftCredit =
    nonPayerNaturals.reduce((s, h) => s + nonHeirCreditOf(h.id).credit, 0) + (manualNonHeir?.credit ?? 0);

  // 직접배부 합계 = Σ상속인 사전증여 과세표준 (영리법인 + 비상속인 자연인 제외)
  // PDF 책 1864 ② 간접배부대상 = taxBase − 상속인 직접 − 비납세의무자 사전증여 과세표준
  let totalHeirDirectTaxBase = 0;
  for (const heir of heirs) {
    if (!isInheritanceTaxPayer(heir, legalShares)) continue; // 영리법인 + 비상속인 자연인 제외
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

  // 13-12: 배부대상 산출세액 = computedTax − 영리법인 면제 − 비상속인 자연인 §28②본문 공제 (할증 미포함)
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

  // 상속인별 배부 계산 — Record (JSON-native, Map 직렬화 소실 방지)
  const perHeir: Record<string, HeirTaxBreakdown> = {};

  for (const heir of heirs) {
    const isCorporate = isForProfitCorporate(heir); // 영리법인만 면제 분기 — 비영리법인은 자연인(수유자) 과세
    const giftAmount = amountByDonee.get(heir.id) ?? 0;
    const giftTaxBase = taxBaseByDonee.get(heir.id) ?? 0;

    if (isCorporate) {
      // 영리법인: §3의2② — 사전증여분 echo + 유증분 배부(=면제세액). inheritance-allocation-corporate.ts
      // §28① 단서 전단 — 제척기간 만료 증여는 한도 분자에서 뺀다(inheritance-corporate-exemption-step.ts와 같은 기준). ⑥ 직접배부·⑩a는 그대로.
      const corporateCreditTaxBase = credit.taxBaseByDonee.get(heir.id) ?? 0;
      const corporateBarredTax =
        (corporateComputedTaxByDonee.get(heir.id) ?? 0) - (credit.corporateComputedTaxByDonee.get(heir.id) ?? 0);
      const corporateBarredTaxBase = giftTaxBase - corporateCreditTaxBase;
      perHeir[heir.id] = {
        ...buildCorporateRow({
          heirId: heir.id,
          categoryBreakdown: categoryBreakdownByHeir.get(heir.id) ?? emptyCategoryBreakdown(),
          giftAmount,
          giftTaxBase: directShareOf(giftTaxBase),
          // Phase B4 D-6: §3의2② 한도 echo (inheritance-corporate-exemption.ts와 동일 산식)
          priorGiftLimit:
            taxBase > 0 && corporateCreditTaxBase > 0
              ? safeMultiplyThenDivide(computedTax, corporateCreditTaxBase, taxBase)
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
          distributableTax,
          computedTaxShareDenominator,
        }),
        ...(corporateBarredTax > 0 || corporateBarredTaxBase > 0
          ? { priorGiftTimeBarredTax: corporateBarredTax, priorGiftTimeBarredTaxBase: corporateBarredTaxBase }
          : {}),
        ...zeroBaseGiftEcho(giftTaxBase),
      };
      continue;
    }

    // 비상속인 자연인 (후순위 other·인척 — 며느리 등 사전증여만): §3의2① 납부의무 없음.
    //   ⑪ 산출세액 배부·⑫ 증여세액공제 제외. ⑩ §28② 본문 증여세액공제 echo (영리법인 §3의2②와 평행).
    if (!isInheritanceTaxPayer(heir, legalShares)) {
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
        ...timeBarredEcho(heir.id, giftTaxBase - (credit.taxBaseByDonee.get(heir.id) ?? 0)),
        ...zeroBaseGiftEcho(giftTaxBase),
      };
      continue;
    }

    // 13-2: 과세가액상당액 = 본래 + 추정 + 사전증여 − 채무 분담 − 비과세 차감(작업4)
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
    // 후보②(anchor A1): 별도 항 차감 + 음수 가드. exemptShare는 인정 비과세액의 상속인별 안분.
    const taxableValueShare = Math.max(
      0,
      directEstateAmount + presumedAmount + giftAmount - debtShare - exemptShare,
    );

    // 13-3: 직접배부 = giftTaxBase (이미 공제 후) — 과세표준 0원이면 0
    const directTaxBaseShare = directShareOf(giftTaxBase);

    // 13-6: 간접배부 = floor(indirectNumerator × (taxableValueShare − giftAmount) / indirectDenominator)
    // BigInt — 2^53 초과 곱셈 정밀도 손실 방지
    const indirectBase = taxableValueShare - giftAmount;
    const indirectTaxBaseShare =
      indirectDenominator > 0
        ? bigIntRoundDiv(
            BigInt(indirectNumerator) * BigInt(indirectBase),
            BigInt(indirectDenominator),
          )
        : 0;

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
    //   §28① 단서: 제척기간 만료 증여는 증여세·한도 분자에서 빼고(credit 집계), 과세가액 5억원 이하면 ⑫c 전부 0.
    const giftTaxPaid = computedTaxByDonee.get(heir.id) ?? 0; // ⑫a echo — 제척기간 만료분 포함(서식 칸)
    const creditSpecialTax = credit.specialTaxByDonee.get(heir.id) ?? 0;
    const specialGiftTax = giftCreditExcludedByThreshold ? 0 : creditSpecialTax;
    const generalGiftTax = (credit.computedTaxByDonee.get(heir.id) ?? 0) - creditSpecialTax;
    const specialGiftTaxBase = specialTaxBaseByDonee.get(heir.id) ?? 0;
    const generalGiftTaxBase =
      (credit.taxBaseByDonee.get(heir.id) ?? 0) - (credit.specialTaxBaseByDonee.get(heir.id) ?? 0);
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
      ...timeBarredEcho(heir.id, giftTaxBase - specialGiftTaxBase - generalGiftTaxBase),
      ...zeroBaseGiftEcho(giftTaxBase),
      burdenRatio, // *5
      isTaxPayer: true, // §3의2① 상속인·수유자 납부의무자
    };
  }

  // T10 (N4) 배부 총액 보존 + D-5 영리법인 유증 상한 — inheritance-allocation-corporate.ts
  //   §3의2① 납부의무자만 잔액 흡수 대상 (비상속인 사전증여자 등 isTaxPayer=false 제외 — 세액 오귀속 방지)
  const corporateBequestOverflowCapped = balanceAllocationTotals({
    perHeir,
    payerIds: heirs
      .filter((h) => !isForProfitCorporate(h) && perHeir[h.id]?.isTaxPayer)
      .map((h) => h.id),
    corporateBequestIds: heirs
      .filter((h) => isForProfitCorporate(h) && (perHeir[h.id]?.indirectTaxBaseShare ?? 0) > 0)
      .map((h) => h.id),
    indirectNumerator,
    indirectDenominator,
    distributableTax,
    computedTaxShareDenominator,
    isFiledOnTime,
    filingRatePct,
    // §28 공제 재계산은 공제 대상(제척기간 만료 제외) 집계로 — 상속인별 루프와 같은 기준
    computedTaxByDonee: credit.computedTaxByDonee,
    specialTaxByDonee: credit.specialTaxByDonee,
    specialTaxBaseByDonee: credit.specialTaxBaseByDonee,
    creditTaxBaseByDonee: credit.taxBaseByDonee,
    giftCreditExcludedByThreshold,
    giftCreditValueRatio: valueRatioEcho !== undefined,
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
  });

  // 13-12 보강: §69①1호 — §74 징수유예 상속인별 몫을 ⑭ 기준에서 뺀다(⑬·⑮ = ⑬ − ⑭ 정의는 그대로)
  const cultural = allocateCulturalDeferral({
    perHeir,
    payerIds: heirs.filter((h) => perHeir[h.id]?.isTaxPayer).map((h) => h.id),
    items: estateItems.filter((it) => culturalDeferral?.itemIds.includes(it.id)),
    valuatedAmountById,
    legalShares,
    deferredTax: culturalDeferral?.deferredTax ?? 0,
    surchargeShares: culturalDeferral?.surchargeShares,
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

  const breakdown: CalculationStep[] = [
    {
      label: "배부대상 산출세액 (산출세액 − 영리법인 면제, 할증 미포함)",
      amount: distributableTax,
      lawRef: INH.TAXPAYER,
    },
    {
      label: "간접배부 분자 (과세표준 − 상속인 직접배부 과세표준 합계 − 영리법인 사전증여 과세표준)",
      amount: indirectNumerator,
      lawRef: INH.TAXPAYER,
    },
    {
      label: "간접배부 분모 (상속세 과세가액 − 사전증여재산가액 합계)",
      amount: indirectDenominator,
      lawRef: INH.TAXPAYER,
    },
    {
      label: "산출세액상당액 분모 (과세표준 − 영리법인 사전증여 과세표준)",
      amount: computedTaxShareDenominator,
      lawRef: INH.TAXPAYER,
    },
  ];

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
    indirectDistributionBase: indirectDenominator,
    indirectNumerator,
    computedTaxShareDenominator,
    usedLegalShareFallback,
    // 법정상속인이 없으면(영리법인·수유자만) 배분되지 않으므로 echo하지 않는다 — 배부표 행·고지가 사실과 맞게
    ...(aggregateDebt > 0 && legalShares.shares.length > 0 ? { aggregateDebtTotal: aggregateDebt } : {}),
    breakdown,
    ...(corporateBequestOverflowCapped > 0 ? { corporateBequestOverflowCapped } : {}),
    ...(otherCreditTotal !== undefined ? { otherCreditTotal } : {}),
    ...((otherCredit?.redistributed ?? 0) > 0 ? { otherCreditRedistributed: otherCredit!.redistributed } : {}),
    ...((otherCredit?.unallocated ?? 0) > 0 ? { otherCreditUnallocated: otherCredit!.unallocated } : {}),
    ...((otherCredit?.specialNonRefundable ?? 0) > 0
      ? { specialCreditNonRefundable: otherCredit!.specialNonRefundable }
      : {}),
    ...((otherCredit?.overflow ?? 0) > 0 ? { priorGiftOverflowTotal: otherCredit!.overflow } : {}),
    ...(cultural ? { culturalDeferralTotal: cultural.total } : {}),
    ...((cultural?.redistributed ?? 0) > 0 ? { culturalDeferralRedistributed: cultural!.redistributed } : {}),
    ...((cultural?.unallocated ?? 0) > 0 ? { culturalDeferralUnallocated: cultural!.unallocated } : {}),
    ...(allocationMismatch.length > 0 ? { allocationMismatch } : {}),
    ...(giftCreditExcludedByThreshold ? { giftCreditExcludedByThreshold: true as const } : {}),
    ...(valueRatioEcho ? { giftCreditValueRatio: valueRatioEcho } : {}),
  };
}
