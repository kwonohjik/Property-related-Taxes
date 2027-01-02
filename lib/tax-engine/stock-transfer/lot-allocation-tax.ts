/**
 * 주식 양도세 split 모드 sub-lot 세율 적용 헬퍼 (stock-transfer-tax.ts 800줄 정책 분리)
 *
 * - 단기·장기 소득금액은 행 순차익(`netLotGain`)의 군별 합 — 공통 필요경비는 행에 양도가액 비율로 나눠 뺐다(결정 Q-25)
 * - 기본공제는 먼저 매도한 자산부터(법 §103② · `lot-deduction-units.ts`)
 *   ① 정산(의제취득일 전 매수 lot — `settledGroupGains`)이 있으면 차익은 필요경비를 그룹별로 뺀 순이익
 * - 차손 sub-lot 은 영 §167의2① 순서로 통산 — 같은 세율 그룹 안에서 먼저, 남으면 다른 그룹에서 (`calcSplitModeTax`)
 * - 대주주+비SME: 단기 30% / 누진 (§104①11호 가목 1)·2))
 * - 비대주주: 단일 세율 (§104①11호 나목)
 */

import type { LotMatchingDetail, StockTransferResult } from "./types/stock-transfer.types";
import {
  STOCK,
  STOCK_SHORT_TERM_RATE,
} from "@/lib/tax-engine/legal-codes/stock";
import { applyStockTaxRate, type RateCalcResult } from "./stock-transfer-rate-calc";
import { settledGroupGains, type PreDeemedLotSettlement } from "./stock-pre-deemed-lot-clause1";
import { netLotGain, saleUnitsOf, shortDeductionBySaleOrder, splitIncomeByHolding } from "./lot-deduction-units";

const MIXED_RATE_NOTE = "1년 미만 보유분(30%)과 1년 이상 보유분의 세율이 달라 나눠 계산했습니다 — 로트별 매칭 상세 참조";

/** 단독 계산의 경고에서 혼합 세율 안내를 통산 뒤 결과(`mixedNote`)에 맞춘다 */
export function syncMixedRateNote(warnings: string[], mixedNote: string | undefined): string[] {
  if (mixedNote) return warnings.includes(mixedNote) ? warnings : [...warnings, mixedNote];
  return warnings.filter((w) => w !== MIXED_RATE_NOTE);
}

/** 단독 계산의 적용 규칙에서 「단기30%」를 통산 뒤 세액에 맞춘다 — 30%로 계산한 세액이 있을 때만 남긴다 */
export function syncShortTermRule(
  rules: StockTransferResult["appliedRules"],
  rate: Pick<RateCalcResult, "calculatedTax" | "appliedRate" | "mixedRateDetail">,
): StockTransferResult["appliedRules"] {
  const used = rate.calculatedTax > 0 && (!!rate.mixedRateDetail || rate.appliedRate === STOCK_SHORT_TERM_RATE);
  if (!used) return rules.filter((r) => r !== "단기30%");
  return rules.includes("단기30%") ? rules : [...rules, "단기30%"];
}

export interface SplitModeTaxResult {
  calculatedTax: number;
  isMixedRate: boolean;
  mixedNote?: string;
  /**
   * 세율이 하나로 확정되는 경로에서 **실제로 적용된** 세율·누진공제 echo.
   *
   * 🔴 2026-08-28 신설(리뷰 #28) — 종전에는 호출부가 `lotMatchingDetail.matched[]`의
   * 첫 sub-lot 세율을 echo 로 썼는데, 그 값은 sub-lot 안분 단계(`applySubLotRate`)에서
   * 나온 것이라 **실제 세액을 낸 세율과 다를 수 있었다**. 특히 기타자산(§55 8단계 누진)에서
   * 실측 0.2 vs 실제 0.4 로 갈렸고 누진공제는 아예 `undefined` 였다 —
   * 결과뷰 산식 카드의 「과세표준 × 세율 − 누진공제 = 산출세액」 항등식이 깨졌다.
   * 세액 자체는 정확했으므로 표시 전용 결함이다.
   *
   * 혼합 세율이면 하나로 말할 수 없으므로 `undefined`(호출부가 0으로 두고 `mixedRateDetail`을 싣는다).
   */
  appliedRate?: number;
  progressiveDeduction?: number;
  /**
   * 이 종목에서 **가목 2) 대주주 누진표를 탄 과세표준** — `RateCalcResult.majorProgressiveBase`와 같은 뜻.
   * 대주주 + 비중소기업이 단기·장기로 갈리면 **장기분만**이다(단기분은 가목 1) 30% 단일이라 3억 구간이 없다).
   * 다종목 합산이 3억 구간을 과세기간 합계에 1회 적용하는 데 쓴다.
   */
  majorProgressiveBase?: number;
  /** 장기(또는 단일) 몫에 적용한 대주주 연혁 단일세율 — `RateCalcResult.majorFlatRate` */
  majorFlatRate?: RateCalcResult["majorFlatRate"];
  mixedRateDetail?: RateCalcResult["mixedRateDetail"];
}

/**
 * split(lot) 모드의 세율 적용 결과를 **정상 경로와 같은 모양**(`RateCalcResult`)으로 돌려준다.
 *
 * 단건 엔진(`stock-transfer-tax.ts`)과 다종목 집계 엔진(`stock-transfer-aggregate.ts`)이
 * **같은 코드**를 쓰게 하는 것이 이 함수의 목적이다.
 *
 * 🔴 2026-08-28 신설(리뷰 #5) — 종전에는 집계 엔진이 `applyStockTaxRate`를 직접 불러
 * split 축을 통째로 버렸다. lot 단기·장기가 섞인 종목이 폼 전역 취득일 하나로 판정돼,
 * **종목을 하나 더 신고했다는 이유만으로 세액이 달라졌다**
 * (실측: 단건 204,312,500 vs 다종목 184,375,000 — 19,937,500 과소).
 */
export function resolveSplitRateResult(
  taxBase: number,
  lotDetail: LotMatchingDetail,
  taxCategory: StockTransferResult["taxCategory"],
  isSME: boolean,
  opts: {
    /** 이 계산의 양도일 — 세율표를 고른다(다목 분할은 50% 도달일이라 첫 매도일과 해가 다를 수 있다) */
    transferDate: Date;
    /** ① 정산(의제취득일 전 매수 lot) — 있으면 단기·장기 안분을 그룹 순이익으로 한다(`settledGroupGains`) */
    clause1Settlement?: LotClause1Settlement;
    /** 다종목 통산에 참여한 혼합 종목의 통산 후 군별 소득금액 */
    partsAfterOffset?: { short: number; long: number };
    /** 이 종목의 기본공제액 — `taxBase`에서 이미 빠진 금액 */
    basicDeduction?: number;
    /** 그중 단기분에서 뺀 금액 — 다종목은 종목 사이 매도 순서로 정해 넘긴다. 없으면 이 종목의 매도 순서 */
    shortDeduction?: number;
    /** 비과세 종목의 가상 산출세액을 낸다 — 단일 양도와 같은 echo(`applyStockTaxRate`의 `treatExemptAsTaxable`) */
    isExempt?: boolean;
  },
): { rate: RateCalcResult; mixedNote?: string } {
  const { clause1Settlement, partsAfterOffset } = opts;
  const groupGains = partsAfterOffset
    ? { shortGain: partsAfterOffset.short, totalGain: partsAfterOffset.short + partsAfterOffset.long }
    : clause1Settlement
      ? settledGroupGains(lotDetail, clause1Settlement)
      : undefined;
  const splitTax = calcSplitModeTax(taxBase, lotDetail, taxCategory, isSME, groupGains, {
    total: opts.basicDeduction ?? 0,
    short: opts.shortDeduction,
  }, opts.isExempt, opts.transferDate);
  return {
    rate: {
      // 혼합이면 0 — 세율은 `mixedRateDetail`이 단기분·장기분으로 나눠 싣는다.
      appliedRate: splitTax.isMixedRate ? 0 : (splitTax.appliedRate ?? 0),
      calculatedTax: splitTax.calculatedTax,
      progressiveDeduction: splitTax.progressiveDeduction,
      appliedRuleRef: splitTax.majorFlatRate?.basis ?? STOCK.SECTION_104_1_11_GA_2_PROGRESSIVE,
      isShortTermRate: lotDetail.matched.some((m) => m.isShortTerm),
      majorProgressiveBase: splitTax.majorProgressiveBase,
      ...(splitTax.majorFlatRate ? { majorFlatRate: splitTax.majorFlatRate } : {}),
      mixedRateDetail: splitTax.mixedRateDetail,
    },
    mixedNote: splitTax.mixedNote,
  };
}

type LotClause1Settlement = Pick<
  PreDeemedLotSettlement,
  "clause1SideActual" | "estimatedDeduction" | "swapApplied" | "swapRemovedAcquisition" | "expenses"
>;

/** 세율이 보유기간으로 갈리는가 — §104①11호 가목 1)의 30%는 「중소기업 외의 법인」 대주주만 */
export function isShortTermRateSplit(taxCategory: StockTransferResult["taxCategory"], isSME: boolean): boolean {
  return !isSME && (taxCategory === "listed_major" || taxCategory === "unlisted_major");
}

/** 매수 건 매칭의 단기·전체 차익 — 매수 건에 딸린 필요경비와 행에 나눈 공통 필요경비를 뺀 값(`netLotGain`). ① 정산이 있으면 나머지 필요경비까지 그룹별로 뺀 순이익 */
export function holdingGroupGains(
  lotDetail: LotMatchingDetail,
  clause1Settlement?: LotClause1Settlement,
): { shortGain: number; totalGain: number } {
  const settled = clause1Settlement && settledGroupGains(lotDetail, clause1Settlement);
  if (settled) return settled;
  const sum = (rows: LotMatchingDetail["matched"]) => rows.reduce((s, m) => s + netLotGain(m), 0);
  return { shortGain: sum(lotDetail.matched.filter((m) => m.isShortTerm)), totalGain: sum(lotDetail.matched) };
}

export function calcSplitModeTax(
  taxBase: number,
  lotDetail: LotMatchingDetail,
  taxCategory: StockTransferResult["taxCategory"],
  isSME: boolean,
  /** 안분 비율 override — ① 정산이 있으면 필요경비를 그룹별로 뺀 순이익(없으면 `holdingGroupGains`) */
  groupGains?: { shortGain: number; totalGain: number },
  /** `taxBase`에서 이미 뺀 기본공제 — 단기분에서 뺀 금액(`short`)이 없으면 매도 순서로 정한다 */
  basic: { total: number; short?: number } = { total: 0 },
  /** 비과세 분류를 과세 세율로 본다 — 비과세는 대주주가 아니라 아래 단일 세율 갈래만 탄다 */
  treatExemptAsTaxable = false,
  /** 세율표를 고를 양도일 — 없으면 첫 매도일 */
  rateDate?: Date,
): SplitModeTaxResult {
  const { shortGain: shortNet, totalGain } = groupGains ?? holdingGroupGains(lotDetail);
  if (taxBase <= 0 || totalGain <= 0) {
    return { calculatedTax: 0, isMixedRate: false };
  }
  // 다목이 아닌 분할은 한 과세기간 안이라 어느 매도일로 골라도 세율표가 같다(`stock-split-sale-period-gate`).
  // 다목은 50% 도달일이 양도시기라(영 §162①10호) 호출부가 그 날을 넘긴다.
  const transferDate = rateDate ?? lotDetail.matched[0].saleDate;

  // §104①11호 가목 1) 단기 30%는 "**중소기업 외**의 법인의 주식등"에만 적용된다.
  //   ⇒ 단기/장기 구분이 세율을 가르는 경우는 **대주주 + 비중소기업**뿐이다.
  //   중소기업 대주주는 단기 lot이 있어도 전액 가목 2)로 간다.
  if (!isShortTermRateSplit(taxCategory, isSME)) {
    // 세율이 lot에 따라 갈리지 않는다 → **정상(단건) 경로와 완전히 동일**해야 한다.
    //
    // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 종전에는 이 분기가 "비대주주 단일세율"로
    // 하드코딩돼 있어 두 갈래가 조용히 틀렸다.
    //   · **중소기업 대주주**(listed_major/unlisted_major + isSME)가 나목 20%로 떨어졌다.
    //     → 가목 2) 누진(3억 이하 20% / 초과 25%)이 맞다. 과세표준 5억: 100,000,000 → 110,000,000.
    //   · **기타자산**(other_asset_*)이 20% 단일로 계산됐다. → §55 8단계 누진이 맞다.
    //     과세표준 5천만: 10,000,000 → 6,240,000 (과대), 10억: 384,060,000 (과소).
    // 재구현 대신 정본 `applyStockTaxRate`에 위임해 드리프트 자체를 없앤다
    // (memory `feedback_ui_engine_dual_truth_avoidance`).
    const single = applyStockTaxRate(taxBase, taxCategory, isSME, false, transferDate, treatExemptAsTaxable);
    return {
      calculatedTax: single.calculatedTax,
      isMixedRate: false,
      // 위임한 그 계산의 세율·누진공제를 그대로 echo 한다 — 표시 산식이 세액과 어긋나면 안 된다.
      appliedRate: single.appliedRate,
      progressiveDeduction: single.progressiveDeduction,
      majorProgressiveBase: single.majorProgressiveBase,
      majorFlatRate: single.majorFlatRate,
    };
  }

  // 대주주 + 비중소기업 — 단기(가목 1, 30%)와 장기(가목 2, 누진)를 **그룹으로 묶어** 각각 계산한다.
  //
  // sub-lot마다 누진을 따로 적용하면 3억 구간이 lot 수만큼 반복돼 세액이 과소해진다
  // (실측: 장기 2 lot·과세표준 4.5억에서 per-lot 90,000,000 vs 집계 97,500,000).
  // 근거는 소득세법 §104① 본문 「**해당 과세기간의 양도소득과세표준**에 다음 각 호의 세율을 적용」(§102①2호:
  // 주식은 하나의 소득)이다 — sub-lot 단위가 아니라 과세표준 합계에 한 번이다. 같은 이유로 **종목 사이**도
  // 합산 1회다(`stock-transfer-aggregate-major-bracket.ts`, 별지 제84호서식 작성방법 4번).
  // ⚠️ §104⑤2호 단서는 근거가 **아니다** — §104⑤는 「제94조제1항제1호ㆍ제2호 및 제4호」 자산만 열거해 주식(§94①3호)은
  // 대상이 아니다(종전 주석의 인용 오귀속, 계획서 `stock-major-shareholder-bracket-unit.plan.md` V-4).
  // 전량 장기이면 장기 그룹 = 전체라 단건 경로와 정확히 일치한다.
  //
  // 차손 sub-lot 은 영 §167의2①대로 통산한다 — 1호 같은 세율 그룹 안에서 먼저, 2호 남은 차손은 다른 그룹 이익에서.
  // 그룹이 단기·장기 둘뿐이라 2호 안분 대상도 하나다 ⇒ 단기 몫 = 단기 그룹 순이익을 [0, 전체 순이익]으로 자른 값.
  //   · 단기 그룹이 순차손이면 0 (장기 이익에서 공제됨) · 장기 그룹이 순차손이면 전체 순이익 (단기 이익에서 공제됨)
  // 종전에는 양(+)인 단기 sub-lot 만 더해 단기 몫이 과세표준을 넘을 수 있었다
  // (장기 −80,000,000·단기 +100,000,000 → 과세표준 17,500,000 에 세액 26,250,000 — 전액 30% 여도 5,250,000).
  const income = taxBase + basic.total;
  const split = splitIncomeByHolding(income, Math.min(shortNet, totalGain), totalGain);
  // 종목 안 통산 뒤의 몫 — 한 군이 순차손이면 이익 군만 남는다
  const shortIncome = Math.max(0, Math.min(split.short, income));
  const shortDeducted =
    basic.short ??
    shortDeductionBySaleOrder(
      saleUnitsOf(lotDetail.matched, { short: shortIncome, long: income - shortIncome }),
      basic.total,
    );
  // 장기분은 잔액 — Σ = taxBase 불변식 (memory `feedback_floor_residual_absorption`).
  const shortBase = Math.max(0, Math.min(taxBase, shortIncome - shortDeducted));
  const longBase = taxBase - shortBase;

  const shortResult = shortBase > 0 ? applyStockTaxRate(shortBase, taxCategory, isSME, true, transferDate) : undefined;
  const shortTax = shortResult?.calculatedTax ?? 0;
  const longResult = longBase > 0 ? applyStockTaxRate(longBase, taxCategory, isSME, false, transferDate) : undefined;
  const longTax = longResult?.calculatedTax ?? 0;

  const isMixedRate = shortBase > 0 && longBase > 0;

  // 한쪽 그룹만 남은 경우는 세율이 하나로 확정된다 → 그 계산의 세율·누진공제를 echo 한다.
  // (혼합이면 하나로 말할 수 없으므로 undefined 를 남긴다.)
  const soleGroup = isMixedRate ? undefined : (shortResult ?? longResult);

  return {
    calculatedTax: shortTax + longTax,
    isMixedRate,
    mixedNote: isMixedRate ? MIXED_RATE_NOTE : undefined,
    appliedRate: soleGroup?.appliedRate,
    progressiveDeduction: soleGroup?.progressiveDeduction,
    majorProgressiveBase: longResult?.majorProgressiveBase,
    majorFlatRate: longResult?.majorFlatRate,
    ...(shortResult && longResult
      ? {
          mixedRateDetail: {
            short: { taxBase: shortBase, rate: shortResult.appliedRate, tax: shortTax },
            long: {
              taxBase: longBase,
              rate: longResult.appliedRate,
              progressiveDeduction: longResult.progressiveDeduction ?? 0,
              tax: longTax,
            },
          },
        }
      : {}),
  };
}
