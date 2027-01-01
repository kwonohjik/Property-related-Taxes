/**
 * 주식 양도소득세 — 공용 헬퍼 (보유기간·기본공제·절사·전자신고)
 *
 * 법령: §103① 기본공제 / §104② 보유기간 기산점 / 국고금 관리법 §47
 */

import { differenceInDays, differenceInMonths } from "../utc-date";
import { calculateHoldingPeriod } from "../tax-utils";
import { applyRate } from "../tax-utils";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";
import type { ClassificationResult } from "./stock-classification";
import { isKotcExclusionContext, judgeKotcExclusionMajor, isSection94_4Category } from "./stock-classification";
import {
  STOCK_BASIC_DEDUCTION,
  STOCK,
  STOCK_ELECTRONIC_FILING_CREDIT,
} from "@/lib/tax-engine/legal-codes/stock";
import { resolveThresholdFromDate } from "./stock-rate-tables";
import { isStockCarryoverEra, isWithinCarryoverPeriod } from "../data/carryover-scope-era";
import { isFacilityRight } from "./stock-facility-right";
import { isWithinFacilityCarryoverPeriod } from "./stock-facility-right-carryover";
import { resolveStockDeemedDate } from "./stock-deemed-acquisition-date";

// ============================================================
// 보유기간 계산 (§104②)
// ============================================================

export interface HoldingPeriodResult {
  /** 보유기간 기산점 (§104②에 의해 결정) */
  startDate: Date;
  /** 보유기간 개월수 */
  months: number;
  /** 보유기간 일수 */
  days: number;
  /** 단기보유 여부 (1년 미만) */
  isShortTerm: boolean;
  appliedRule: string;
}

/**
 * §104①11호가목 「1년 미만 보유」 — §104② 「취득일부터 양도일까지」(초일 산입, 부동산 §95④와 같은 문언).
 * 1년은 기산일 응당일의 전날 만료(민법 §160②·③)라 일수 `< 365`로 판정하면 응당일 전날 양도를
 * 단기로 오판하고 윤년 구간에서도 하루씩 어긋난다 ⇒ 부동산과 같은 `calculateHoldingPeriod`를 쓴다.
 */
export function isHeldUnderOneYear(startDate: Date, transferDate: Date): boolean {
  return calculateHoldingPeriod(startDate, transferDate).years < 1;
}

/**
 * 보유기간 기산점 결정 (§104②)
 * - 매매(purchase): 취득일
 * - 상속(inheritance): 피상속인 취득일 (§104②1)
 * - 증여(gift): 수증일 — §97의2① **미해당 선언**이므로 통산하지 않는다
 * - 이월과세(carryover_gift): 증여자 취득일 (§104②2) — **2025.1.1. 이후 증여분만**
 * - 합병·분할(merger_split): 종전 주식 취득일 (§104②3)
 *
 * ⚠️ 종전 주석은 「주식은 §97의2 미적용(토지·건물·시설물이용권 한정)」이었다.
 *    2024.12.31. 개정(법률 제20615호·시행 2025.1.1.)으로 **§94①3호 주식등이 §97의2①에
 *    포섭**되면서 낡았다. §104②2호는 「§97의2①에 **해당하는 자산**」이므로 함께 확장된다.
 */
export function calcHoldingPeriod(input: StockTransferInput): HoldingPeriodResult {
  const { acquisitionCause, acquisitionDate, transferDate } = input;
  const { decedentAcquisitionDate, donorAcquisitionDate, preMergerAcquisitionDate } = input;

  let startDate: Date;
  let appliedRule: string;

  switch (acquisitionCause) {
    case "inheritance":
      // §104②1 — 피상속인 취득일 기산
      startDate = decedentAcquisitionDate ?? acquisitionDate;
      appliedRule = STOCK.SECTION_104_2_1_INHERITANCE_START;
      break;
    case "carryover_gift":
      // §104②2 — 증여자 취득일. **두 게이트를 모두 통과해야 한다.**
      //   ⓐ 증여일 ≥ 2025-01-01 (부칙 법률 제20615호 §8 — "시행 이후 **증여받는** 자산부터")
      //   ⓑ 양도일부터 소급 **1년** 이내 증여 (§97의2① 괄호 — 주식은 10년이 아니라 1년)
      // 게이트를 못 넘으면 §97의2①에 해당하지 않으므로 본문 원칙(수증일)으로 돌아간다.
      // 시설물이용권(§94①4호 나목)은 주식 게이트 대신 10년(2023.1.1. 전 증여 5년) 기간을 쓴다.
      if (
        donorAcquisitionDate &&
        (isFacilityRight(input)
          ? isWithinFacilityCarryoverPeriod(acquisitionDate, transferDate)
          : isStockCarryoverEra(acquisitionDate) &&
            isWithinCarryoverPeriod(acquisitionDate, transferDate, "stock"))
      ) {
        startDate = donorAcquisitionDate;
        appliedRule = STOCK.SECTION_104_2_2_GIFT_START;
      } else {
        startDate = acquisitionDate;
        appliedRule = "소득세법 §104② 본문 (§97의2① 요건 미충족 — 수증일 기산)";
      }
      break;
    case "gift":
      // 단순 증여 — 「증여」 선택 자체가 §97의2① 미해당 선언이다.
      // `donorAcquisitionDate`가 입력돼 있어도 기산에 쓰지 않는다(값의 존재 ≠ 선언).
      startDate = acquisitionDate;
      appliedRule = "소득세법 §104② 본문 (일반 증여 수증일)";
      break;
    case "merger_split":
      // §104②3 — 종전 주식 취득일
      startDate = preMergerAcquisitionDate ?? acquisitionDate;
      appliedRule = STOCK.SECTION_104_2_3_MERGER_START;
      break;
    case "purchase":
    default:
      startDate = acquisitionDate;
      appliedRule = "소득세법 §104② 본문";
      break;
  }

  const days = differenceInDays(transferDate, startDate);
  const months = differenceInMonths(transferDate, startDate);
  const isShortTerm = isHeldUnderOneYear(startDate, transferDate);

  return { startDate, months, days, isShortTerm, appliedRule };
}

// ============================================================
// 기본공제 (§103①)
// ============================================================

/**
 * 기본공제 계산 — §103① 그룹별
 *
 * 주식 그룹(2호): 같은 해 주식 양도에서 250만원 연간 1회
 * §94② 발동 시(기타자산 분류): 1호 그룹 → realEstateGroupBasicDeductionUsed로 잔여 계산
 */
export function calcBasicDeduction(
  transferIncome: number,
  basicDeductionGroup: "real_estate_and_other_asset" | "stock",
  realEstateGroupBasicDeductionUsed: number,
): number {
  if (transferIncome <= 0) return 0;

  if (basicDeductionGroup === "real_estate_and_other_asset") {
    // 1호 그룹 — 같은 해 부동산 양도에서 이미 사용한 공제 차감
    const remaining = Math.max(0, STOCK_BASIC_DEDUCTION - realEstateGroupBasicDeductionUsed);
    return Math.min(transferIncome, remaining);
  }

  // 2호 그룹 (주식) — 연간 250만원 한도
  return Math.min(transferIncome, STOCK_BASIC_DEDUCTION);
}

// ============================================================
// 절사 유틸 (국고금 관리법 §47)
// ============================================================

/**
 * 과세표준 1원 미만 절사 (§47②)
 */
export function floorTaxBase(amount: number): number {
  return Math.floor(amount);
}

/**
 * 본세·가산세 10원 미만 절사 (§47①)
 */
export function floorTen(amount: number): number {
  return Math.floor(amount / 10) * 10;
}

/**
 * 지방소득세 10원 미만 절사 (§47③ 지방자치단체 준용)
 */
export function floorLocalTax(amount: number): number {
  return Math.floor(amount / 10) * 10;
}

/**
 * 주식 양도소득 개인지방소득세 — 지방세법 §103의2 순서(산출세액 → 공제 → 결정세액) + 10원 미만 절사.
 *
 *   1. 지방 산출세액 = 과세표준 × §103의3 세율. 주식 지방세율(①11호·12호, ⑧)은 소득세율의 정확히 1/10이라
 *      floor(소득세 산출세액 × 10%)와 같다(floor(floor(x)/10) = floor(x/10)).
 *   2. 공제 = 소득세 세액공제액의 100분의 10(지방세특례제한법 §167의2① · 국외자산 외국납부 §97③).
 *      전자신고 세액공제(조특법 §104의8)는 §167의2① 괄호가 제외하므로 넘기지 않는다.
 *      공제액이 산출세액을 넘으면 그 초과는 없는 것으로 한다(지방세법 §103의4 단서).
 *   3. 10원 미만 절사.
 *
 * 종전 `floorTen((산출 − 공제) × 10%)`는 공제를 지방 세율 적용 «전»에 빼 끝수가 최대 10원 달랐다(RO2612 X-stock 5).
 * 공제액 10%의 원 미만 끝수는 법문에 규정이 없어 엔진 정수 규칙(세율 × 금액 직후 절사)을 따른다 — 확인 필요.
 */
export function calcStockLocalIncomeTax(calculatedTax: number, taxCredit = 0): number {
  const localCalculated = applyRate(Math.max(0, calculatedTax), 0.1);
  const localCredit = applyRate(Math.max(0, taxCredit), 0.1);
  return floorLocalTax(Math.max(0, localCalculated - localCredit));
}

// ============================================================
// 전자신고 세액공제 (조특법 §104의8① — 「§52의2」가 아니다)
// ============================================================

export function calcElectronicFilingCredit(
  isElectronicFiling: boolean,
  calculatedTax: number,
  /** 공제 대상 신고인가 — 예정신고 + 2021-02-17 이후 양도(`isElectronicFilingCreditApplicable`, 조특령 §104의5①). 필수 인자다. */
  applicable: boolean,
): number {
  if (!isElectronicFiling || !applicable) return 0;
  // 공제액은 산출세액 한도
  return Math.min(STOCK_ELECTRONIC_FILING_CREDIT, calculatedTax);
}

// ============================================================
// appliedThreshold 결과 필드 조립 (§157 임계 echo)
// ============================================================

/**
 * §157/§167의8 대주주 판정 임계 echo 필드 조립
 *
 * - 상장 3시장(kospi/kosdaq/konex): §157 임계 echo
 * - 비상장(unlisted): §167의8①2호 임계 echo (F-5 확장)
 * - 기타자산(other_asset)은 undefined 반환 (§94①4 별도 트랙)
 * - classification.appliedThreshold가 없으면 undefined 반환
 * - 정상 경로(과세)·비과세 조기 반환 경로 모두 동일하게 사용
 */
export function buildAppliedThreshold(
  input: StockTransferInput,
  classification: ClassificationResult,
): StockTransferResult["appliedThreshold"] {
  // 기타자산은 §94①4 별도 트랙 → echo 없음
  if (input.marketType === "other_asset") {
    return undefined;
  }
  const t = classification.appliedThreshold;
  if (!t) return undefined;

  // marketType이 kospi/kosdaq/konex/unlisted임이 위의 guard로 보장됨
  const marketType = input.marketType as "kospi" | "kosdaq" | "konex" | "unlisted";

  return {
    shareRatio: t.shareRatio,
    // 시총 기준이 없는 시기는 임계표가 Infinity다 — 결과에는 null(「기준 없음」)로 싣는다(JSON·finiteJson 안전).
    marketCap: Number.isFinite(t.marketCap) ? t.marketCap : null,
    marketType,
    priorYearEndDate: input.priorYearEndDate.toISOString().slice(0, 10),
    // 🔑 임계 수치와 **같은 날짜**(양도일)로 조회한다 — 두 값이 다른 날짜에서 나오면
    //    「임계 50억인데 fromDate 2020-04-01(그 행의 시총은 10억)」 모순이 화면에 나간다.
    fromDate: resolveThresholdFromDate(marketType, input.transferDate, {
      isVentureCompany: input.isVentureCompany,
      isKOTCTrading: input.isKOTCTrading,
    }),
    ...(t.aggregatedWithoutToggle ? { aggregatedWithoutToggle: true } : {}),
    // Phase B (2026-05-19) — 비상장 벤처기업 임계 분기 전파
    isVentureRule: t.isVentureRule,
    ruleSource: t.ruleSource,
    // F-15·F-16 (2026-05-19) — 대차·사모펀드 자동 가산 적용 echo
    shareAugmentationApplied: classification.shareAugmentationApplied,
    augmentedShares: classification.augmentedShares,
    // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 사유 echo
    judgmentBasis: classification.judgmentBasis,
    // F-24 (2026-05-19) — 본인 미보유 강제 합산 echo
    forcedCombinedJudgment: classification.forcedCombinedJudgment,
    // §157③ K-OTC 과세 제외 판정 echo — 4호(기타자산) 소득에는 나목 단서가 닿지 않아 싣지 않는다
    ...(isKotcExclusionContext(input) && !isSection94_4Category(classification.taxCategory)
      ? { kotcExclusion: judgeKotcExclusionMajor(input) }
      : {}),
  };
}

// ============================================================
// 의제취득일 (영 §162⑦ — 주식 3호 1986.1.1. · 기타자산 4호 1985.1.1.)
// ============================================================

/**
 * 의제취득일 처리 — 보유기간 기산점(상속은 피상속인 취득일 등 `calcHoldingPeriod`가 고른 날)에 적용.
 * 4호 여부는 호출부가 **분류 결과**로 넘긴다(`isSection94_4Category`). 날짜 비교는 단일 소스 leaf.
 */
export function applyDeemedAcquisitionDate(
  date: Date,
  is94_4: boolean,
): {
  effectiveDate: Date;
  isDeemedApplied: boolean;
} {
  return resolveStockDeemedDate(date, is94_4);
}

// ============================================================
// 기신고분 합산·split 모드 판정 헬퍼 (오케스트레이터 `stock-transfer-tax.ts`에서 이동 · 800줄 정책)
// ============================================================

/**
 * 영 §158②·§168② 기신고분 합산액을 입력에서 꺼낸다.
 *
 * - `applicable` 이 false 면 **undefined** — `①4다` 가 아닌데 합산하면 조문 근거가 없다.
 * - 네 값이 전부 0이면 **undefined** — 결과 echo 가 「합산 없음」을 0원 행으로 만들지 않는다
 *   (`clause168_2Credit` 와 같은 규약).
 * - 음수·소수는 방어적으로 잘라낸다. 금액은 원(정수)이다.
 *
 * `sourceCount` 는 사용자가 모달에서 고른 건수다. 값이 없으면(수동 입력 경로) 0으로 둔다 —
 * **0이어도 합산은 유효하다**. 건수는 표시 전용이지 합산 여부를 가르는 축이 아니다.
 */
export function buildPriorAggregation(
  input: StockTransferInput,
  applicable: boolean,
): NonNullable<StockTransferResult["priorAggregation"]> | undefined {
  if (!applicable) return undefined;
  const clamp = (v: number | undefined) => Math.max(0, Math.floor(v ?? 0));
  const transferPrice = clamp(input.priorTransferPrice);
  const acquisitionPrice = clamp(input.priorAcquisitionPrice);
  const expenses = clamp(input.priorExpenses);
  const shareCount = clamp(input.priorShareCount);
  if (transferPrice + acquisitionPrice + expenses + shareCount === 0) return undefined;
  return {
    transferPrice,
    acquisitionPrice,
    expenses,
    shareCount,
    sourceCount: clamp(input.priorAggregationSourceCount),
  };
}

/**
 * 영 §168② — 「법 §104①1호를 적용할 때 법 §94①4**다목**에 따른 주식등의 양도소득산출세액에
 * 대주주로서 납부하였거나 납부할 세액이 포함되어 있는 경우에는 이를 **차감하여 계산한 금액을
 * 양도소득산출세액으로 한다**」(2024.12.31. 신설).
 *
 * 단건 STEP 9와 다종목 기타자산 패치(`processOtherAssetItem`)가 **같은 함수**를 쓴다 — 한쪽에만
 * 있으면 다종목에서 차감이 조용히 사라진다(RO2612 view-stock-02 실례).
 *
 * - `applicable` 술어는 호출자가 분류 결과(`appliedSection94 === "①4다" && !isExempt`)로 정한다.
 * - 차감액은 사용자 입력이라 10의 배수가 아닐 수 있어 `floorTen`을 다시 건다(국고금 관리법 §47①).
 */
export function applyClause168_2(
  grossCalculatedTax: number,
  applicable: boolean,
  priorMajorShareholderTax: number | undefined,
): { deducted: number; calculatedTax: number } {
  const deducted = applicable
    ? Math.min(grossCalculatedTax, Math.max(0, priorMajorShareholderTax ?? 0))
    : 0;
  return { deducted, calculatedTax: floorTen(grossCalculatedTax - deducted) };
}

/** 분할 모드 판정에 읽는 필드만 — 엔진 input과 Zod 파싱 결과(⑩ refine)가 같은 함수를 쓰게 한다 */
export type SplitModeFields = {
  acquisitionLots?: readonly unknown[];
  transferLots?: readonly unknown[];
  costAllocationMethod?: unknown;
};

export function isSplitMode(input: SplitModeFields): boolean {
  return !!(
    input.acquisitionLots &&
    input.acquisitionLots.length > 0 &&
    input.transferLots &&
    input.transferLots.length > 0 &&
    input.costAllocationMethod
  );
}
