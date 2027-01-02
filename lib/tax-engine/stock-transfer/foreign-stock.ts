/**
 * 국외주식 양도소득세 — 순수 엔진 (§94①3다목 트랙 + FS-09)
 *
 * 🔑 **트랙의 근거는 법 §118②(준용규정)** 이다:
 *   "다음 각 호의 소득에 대한 양도소득세액의 계산에 관하여는
 *    **제118조의2부터 제118조의4까지 및 제118조의6을 준용**한다.
 *    1. **제94조제1항제3호다목**에 따른 자산의 양도로 발생하는 소득"
 *
 * ⇒ 준용 O: §118의2(5년 요건) · §118의3(양도가액) · §118의4(필요경비·외화환산 위임) · §118의6(외국납부세액)
 * ⇒ 준용 X: **§118의5(세율)** · **§118의7(기본공제)** · §118의8(LTHD 배제 단서)
 *
 * 법령: 소득세법 §94①3다목 · §118② · §102①2호 · §103①2호 · §104①12호나목
 *       + 준용 §118의2~§118의4·§118의6
 * 시행령: §157의3(범위), §178의3(시가), §178의5(외화환산), §178의7(외국납부세액 범위)
 *
 * 계산 흐름:
 *   STEP 1: 납세의무 확인 (§118② → §118의2 — 5년 이상 거주자)
 *   STEP 2: 양도가액 원화 환산 (영 §178의5)
 *     FS-09: transferReceiptMode="installments" 시 장기할부조건 판정 → §178의5②(양도일 1회) / ①(수령일별)
 *     single: 단일 환율 적용
 *   STEP 3: 취득가액 원화 환산 (영 §178의5)
 *   STEP 4: 필요경비 원화 환산 (§118② → §118의4)
 *   STEP 5: 외국납부세액 필요경비 산입 처리 (foreignTaxMethod="expense" 시)
 *   STEP 6: 양도차익 (장기보유특별공제 없음 — §95②가 §94①1·2호 자산 전용)
 *   STEP 7: 기본공제 §103①2호 250만원 (국내주식 §94①3호 가·나목과 **같은 그룹**)
 *   STEP 8: 과세표준
 *   STEP 9: **§104①12호나목 20% 단일세율**
 *   STEP 10: 외국납부세액공제 §118② → §118의6 (credit 선택 시)
 *   STEP 11: 지방소득세 10원 미만 절사
 *   STEP 12: 최종 결과 조립
 *
 * 계획서: docs/02-design/features/foreign-stock-94-1-3-da-statute-track.plan.md
 */

import { stockLossOffsetNotice, LOSS_OFFSET_NOTICE_RULE } from "./loss-offset-notice";
import type {
  ForeignStockInput,
  ForeignStockResult,
  InstallmentReceipt,
  InstallmentReceiptDetail,
} from "./types/foreign-stock.types";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { toKrwUnlessZero } from "@/lib/tax-engine/fx-krw";
import { sumForeignExact } from "@/lib/tax-engine/fx-krw";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";
import { judgeLongTermInstallment } from "./foreign-stock-installment";
import { STOCK_FOREIGN_CARRYOVER } from "@/lib/tax-engine/legal-codes/stock-foreign-carryover";
import { computeForeignTaxCreditLimits } from "./foreign-tax-credit-limit";
import {
  computeStockFilingPenalty,
  computeStockLatePaymentPenalty,
  stockLatePaymentPeriodNotice,
} from "./stock-transfer-finalize";
import {
  applyStockManualPenalty,
  routeStockPenaltyNotices,
  STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE,
} from "./stock-filing-unit";
import {
  STOCK_FOREIGN,
  STOCK_FOREIGN_BASIC_DEDUCTION,
  STOCK_FOREIGN_RATE,
  STOCK_FOREIGN_SME_RATE,
  STOCK_FOREIGN_RESIDENT_MIN_YEARS,
} from "@/lib/tax-engine/legal-codes/stock";
import { calcStockLocalIncomeTax } from "./stock-transfer-helpers";

// ============================================================
// 내부 상수
// ============================================================

/** §103①2호 기본공제 250만원 (국내주식 §94①3호 가·나목과 같은 그룹) */
const BASIC_DEDUCTION_AMOUNT = STOCK_FOREIGN_BASIC_DEDUCTION;

/** §118② → §118의2 납세의무 요건 — 5년 이상 거주자 */
const MIN_RESIDENT_YEARS = STOCK_FOREIGN_RESIDENT_MIN_YEARS;

// ============================================================
// FS-09: 분할 수령 환산 — 장기할부조건 판정 후 영 §178의5② / ①
// ============================================================

/**
 * 분할 수령 양도가액 원화 환산
 *
 * 소칙 §78③ 장기할부조건(`judgeLongTermInstallment`)이면 영 §178의5② — «동호의 규정에 의한 양도일 … 을 양도가액 …을
 * 수령 … 한 날로 본다» → 수령액 **합계**(정확 십진 합)를 **양도일 환율 1회**로 환산한다.
 * 아니면 영 §178의5① — 각 수령액을 **그 수령일** 기준환율로 환산(행별 floor) 후 합산.
 *
 * 환율이 없으면 공용 환산 leaf가 «환율 미입력 불가»로 던진다 — ⑧⑫가 같은 판정으로 먼저 막는다.
 */
function calcInstallmentTransferPrice(
  receipts: InstallmentReceipt[],
  transferDate: Date,
  transferExchangeRate: number | undefined,
): { totalKrw: number; detail: InstallmentReceiptDetail } {
  const judgment = judgeLongTermInstallment({ transferDate, receipts });
  const longTermInstallment = {
    isLongTerm: judgment.isLongTerm,
    installmentCount: judgment.installmentCount,
    countMet: judgment.countMet,
    finalDueDate: judgment.finalDueDate,
    oneYearPeriodEnd: judgment.oneYearPeriodEnd,
    periodMet: judgment.periodMet,
  };

  if (judgment.isLongTerm) {
    const totalForeign = sumForeignExact(
      receipts.map((r) => r.amountForeign),
      "transferInstallmentReceipts",
    );
    const totalKrw = toKrwUnlessZero(totalForeign, transferExchangeRate, "transferPrice");
    return {
      totalKrw,
      detail: {
        mode: "installments",
        longTermInstallment,
        totalForeign,
        appliedExchangeRate: transferExchangeRate,
        receipts: receipts.map((r) => ({
          receiptDate: r.receiptDate,
          amountForeign: r.amountForeign,
          isDownPayment: r.isDownPayment === true ? true : undefined,
        })),
        totalKrw,
      },
    };
  }

  const receiptItems: InstallmentReceiptDetail["receipts"] = receipts.map((r, i) => ({
    receiptDate: r.receiptDate,
    amountForeign: r.amountForeign,
    exchangeRate: r.exchangeRate,
    amountKrw: toKrwUnlessZero(r.amountForeign, r.exchangeRate, `transferInstallmentReceipts[${i}]`),
    isDownPayment: r.isDownPayment === true ? true : undefined,
  }));
  const totalKrw = receiptItems.reduce((sum, item) => sum + (item.amountKrw ?? 0), 0);
  return { totalKrw, detail: { mode: "installments", longTermInstallment, receipts: receiptItems, totalKrw } };
}

// ============================================================
// 메인 계산 함수
// ============================================================

/**
 * 해외주식 양도소득세 계산 (§94①3호다목 · §118②이 준용하는 §118의2~§118의4·§118의6)
 *
 * @param input ForeignStockInput — Date는 route handler에서 coerceDates 완료된 상태
 * @returns ForeignStockResult
 */
export function calculateForeignStockTax(input: ForeignStockInput): ForeignStockResult {
  const warnings: string[] = [];
  const appliedRules: string[] = [];

  // ──────────────────────────────────────────────────────────
  // STEP 1: 납세의무 확인 (§118의2 — 거주 기간 5년 이상)
  // ──────────────────────────────────────────────────────────
  if (input.yearsResidentInKorea < MIN_RESIDENT_YEARS) {
    return {
      taxCategory: "not_liable",
      isLiable: false,
      ineligibleReason: `국내 거주기간 ${input.yearsResidentInKorea}년 — §118의2 납세의무 미충족 (5년 이상 거주자만 과세)`,
      transferPriceKrw: 0,
      acquisitionPriceKrw: 0,
      necessaryExpensesKrw: 0,
      transferGain: 0,
      basicDeduction: 0,
      taxBase: 0,
      appliedRate: 0,
      progressiveDeduction: 0,
      incomeTax: 0,
      localIncomeTax: 0,
      finalTax: 0,
      finalLocalTax: 0,
      totalTax: 0,
      transferExchangeRate: input.transferExchangeRate,
      acquisitionExchangeRate: input.acquisitionExchangeRate,
      // 납세의무 미충족이라 환산 자체가 없다 — 그래도 **입력된 축을 그대로** 싣는다
      // (조기반환 분기가 하류 단계를 건너뛰어 필드가 비는 것을 막는다).
      // 환산하지 않았으므로 «적용 환율»도 없다 — 양도일 환율로 대신 채우지 않는다(Q-2: 필요경비 환율 대체 폐지).
      capitalExpenditureExchangeRateApplied: undefined,
      transferCostExchangeRateApplied: undefined,
      shareCount: input.shareCount,
      transferReceiptDetail: undefined,
      warnings: [
        "§118의2 납세의무 미충족 — 거주기간 5년 미만",
        ...(input.manualFilingPenalty !== undefined || input.manualLatePaymentPenalty !== undefined
          ? [STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE]
          : []),
      ],
      appliedRules: [STOCK_FOREIGN.SECTION_118_2_RESIDENT_REQUIREMENT],
    };
  }

  appliedRules.push(STOCK_FOREIGN.SECTION_118_2_RESIDENT_REQUIREMENT);

  // ──────────────────────────────────────────────────────────
  // STEP 2: 양도가액 원화 환산 (§178의5)
  //
  // FS-09 분기:
  //   "installments" → 장기할부조건 판정 후 §178의5②(양도일 환율 1회) / ①(수령일별) (calcInstallmentTransferPrice)
  //   "single" (또는 미설정) → §178의5① 단일 양도일 기준환율 적용 (기존 동작 유지)
  // ──────────────────────────────────────────────────────────
  let transferPriceKrw: number;
  let transferPriceForeign: number | undefined;
  let transferReceiptDetail: InstallmentReceiptDetail | undefined;

  const receiptMode = input.transferReceiptMode ?? "single";

  if (receiptMode === "installments") {
    // 분할 수령 — 장기할부조건(소칙 §78③)이면 영 §178의5②(양도일 환율 1회), 아니면 ①(수령일별)
    const receipts = input.transferInstallmentReceipts ?? [];

    // 검증: 배열 최소 2건 (1건은 single 모드와 동일 → 경고)
    if (receipts.length < 2) {
      warnings.push(
        `분할 수령: 수령 건수(${receipts.length}건)가 2건 미만입니다. ` +
        "단일 수령 방식 사용을 권장합니다.",
      );
    }

    const { totalKrw, detail } = calcInstallmentTransferPrice(receipts, input.transferDate, input.transferExchangeRate);
    transferPriceKrw = totalKrw;
    transferReceiptDetail = detail;
    appliedRules.push(STOCK_FOREIGN.SECTION_178_5_FX_RATE);
    if (detail.longTermInstallment?.isLongTerm) {
      appliedRules.push(
        `${TRANSFER_FOREIGN_RE.DECREE_178_5_2_INSTALLMENT} (장기할부조건 — ${STOCK_FOREIGN.RULE_78_3_LONG_TERM_INSTALLMENT} · ` +
          `${STOCK_FOREIGN.DECREE_162_1_3_LONG_TERM_INSTALLMENT}: 양도일 기준환율 1회)`,
      );
    } else {
      appliedRules.push(
        `${TRANSFER_FOREIGN_RE.DECREE_178_5_FX_BASE_RATE} (분할 수령 — 장기할부조건 아님(${STOCK_FOREIGN.RULE_78_3_LONG_TERM_INSTALLMENT}): 수령일별 기준환율)`,
      );
    }
  } else {
    // §178의5① 단일 양도일 기준환율 (기존 동작 — 회귀 없음)
    if (input.transferPriceMode === "total") {
      // 총액 직접 입력 → 환산
      const totalForeign = input.totalTransferPriceForeign ?? 0;
      transferPriceKrw = toKrwUnlessZero(totalForeign, input.transferExchangeRate, "transferPrice");
      transferPriceForeign = totalForeign;
    } else {
      // 1주당 단가 × 주식수 → 환산
      const perShare = input.perShareTransferPriceForeign ?? 0;
      transferPriceKrw = toKrwUnlessZero(perShare, input.transferExchangeRate, "transferPrice", input.shareCount);
      transferPriceForeign = perShare * input.shareCount;
    }
    appliedRules.push(STOCK_FOREIGN.SECTION_178_5_FX_RATE);
  }

  // ──────────────────────────────────────────────────────────
  // STEP 3: 취득가액 원화 환산 (§178의5 — 취득일 기준환율)
  // ──────────────────────────────────────────────────────────
  let acquisitionPriceKrw: number;
  if (input.acquisitionMode === "actual") {
    const perShareAcq = input.perShareAcquisitionPriceForeign ?? 0;
    acquisitionPriceKrw = toKrwUnlessZero(perShareAcq, input.acquisitionExchangeRate, "acquisitionPrice", input.shareCount);
  } else {
    // market_price: §178의3 시가 산정 — v1에서는 사용자 직접 입력값으로 수신
    // (perShareAcquisitionPriceForeign에 §178의3 적용 시가를 입력)
    const perShareMkt = input.perShareAcquisitionPriceForeign ?? 0;
    acquisitionPriceKrw = toKrwUnlessZero(perShareMkt, input.acquisitionExchangeRate, "acquisitionPrice", input.shareCount);
    warnings.push("§178의3 시가 산정: 사용자 입력값 사용. 외국정부 평가가액 → 상증법§63 준용 시가 순위 적용 확인 필요");
    appliedRules.push(STOCK_FOREIGN.SECTION_178_3_MARKET_PRICE);
  }

  // ──────────────────────────────────────────────────────────
  // STEP 4: 필요경비 원화 환산 — **지출일 기준환율** (영 §178의5①)
  // ──────────────────────────────────────────────────────────
  // 「양도가액 및 **필요경비**를 **수령하거나 지출한 날** 현재 「외국환거래법」에 의한
  //  기준환율 또는 재정환율에 의하여 계산한다」 (KoreanLaw MCP 검증 — 현행 MST 286211)
  //
  // 🔑 종전에는 둘 다 **양도일 환율**로 환산했다(주석이 「근사치」라고 인정하고 있었다).
  //   양도가액은 양도일·취득가액은 취득일 환율을 각각 받는데 **필요경비만 전용 축이 없었고**,
  //   UI 에도 입력 칸이 없어 사용자가 어떤 환율이 곱해지는지 알 수 없었다(제보).
  //
  // ⚠️ 자본적지출과 양도비는 **지출 시점이 다르다**(전자는 보유 중, 후자는 양도 무렵).
  //   하나로 묶으면 한쪽이 조용히 틀리므로 **각각** 받는다.
  // 🔑 **양도일 환율로 대신하지 않는다**(사용자 결정 Q-2, 2026-11-28 — 계획서 foreign-stock-fx-fixes §2).
  //   종전에는 미입력이면 양도일 환율로 떨어졌는데(anchor FX-3), 영 §178의5①은 «지출한 날» 환율이고
  //   양도일 환율로 대신할 근거 조문이 없다. 금액 > 0인데 환율이 없으면 leaf가 «환율 미입력 불가»로 던지고,
  //   ⑧ 3단계·⑫ Zod가 그 전에 같은 조건(`foreignStockExpenseRateIssues`)으로 막는다. 금액 0이면 환율을 보지 않는다.
  // ⚠️ **항목별로 floor** 한다. 합산 후 floor 하면 1원이 달라진다(anchor FX-4).
  const capitalExpKrw = toKrwUnlessZero(input.capitalExpenditureForeign, input.capitalExpenditureExchangeRate, "capitalExpenditure");
  const transferCostKrw = toKrwUnlessZero(input.transferCostForeign, input.transferCostExchangeRate, "transferCost");
  /** 실제로 환산에 쓴 환율 echo — 금액 0이면 환산하지 않았으므로 없다(남아 있는 환율 칸 값을 «적용»으로 보이지 않는다) */
  const capExRateApplied = input.capitalExpenditureForeign > 0 ? input.capitalExpenditureExchangeRate : undefined;
  const costRateApplied = input.transferCostForeign > 0 ? input.transferCostExchangeRate : undefined;

  // ──────────────────────────────────────────────────────────
  // STEP 5: 외국납부세액 처리 (§118의6)
  // ──────────────────────────────────────────────────────────
  let foreignTaxPaidKrw = 0;
  let foreignTaxExpenseApplied: number | undefined;

  if (input.hasForeignTax && input.foreignTaxPaidForeign != null) {
    // 납부일 환율만 쓴다(Q-2-1) — 양도일 환율 대체는 ⑧⑫가 이미 막아 앱에서 닿지 않던 죽은 경로였다.
    foreignTaxPaidKrw = toKrwUnlessZero(input.foreignTaxPaidForeign, input.foreignTaxExchangeRate, "foreignTax");
    appliedRules.push(STOCK_FOREIGN.SECTION_178_7_FOREIGN_TAX_SCOPE);
  }

  // 필요경비 산입 선택 시 — 취득가액 계산에 앞서 필요경비에 포함
  let extraExpenseFromForeignTax = 0;
  if (input.foreignTaxMethod === "expense" && foreignTaxPaidKrw > 0) {
    extraExpenseFromForeignTax = foreignTaxPaidKrw;
    foreignTaxExpenseApplied = foreignTaxPaidKrw;
    appliedRules.push(STOCK_FOREIGN.SECTION_118_6_EXPENSE_METHOD);
  }

  // §97의2①2호·3호 — 이월과세 A에서만 값이 있다(`foreign-stock-carryover.ts`). 미선언 경로는 둘 다 0이라 불변이다.
  //   · 증여자 자본적지출: 증여자 지출일 환율로 이미 환산된 원화액
  //   · 증여세 상당액: 안분·한도 반영 후 필요경비 확정 뒤 가산
  const carryoverDonorCapexKrw = input.carryoverDonorCapexKrw ?? 0;
  const carryoverGiftTaxKrw = input.carryoverGiftTaxExpense ?? 0;
  const necessaryExpensesKrw =
    capitalExpKrw + transferCostKrw + extraExpenseFromForeignTax + carryoverDonorCapexKrw + carryoverGiftTaxKrw;

  // ──────────────────────────────────────────────────────────
  // STEP 6: 양도차익 — 장기보유특별공제 없음
  //
  // ⚠️ 근거가 §118의8 단서가 **아니다**. §118의8은 §118②의 준용 목록에 없다.
  //    §95②의 장기보유특별공제 대상이 §94①1호·2호 자산이라 주식에는 애초에 붙지 않는다.
  //    (금액은 종전과 같고 근거만 정정 — 계획서 §5.3)
  // ──────────────────────────────────────────────────────────
  const transferGain = transferPriceKrw - acquisitionPriceKrw - necessaryExpensesKrw;
  appliedRules.push(STOCK_FOREIGN.SECTION_95_2_NO_LTHD);

  if (transferGain < 0) {
    // §102①2호 — 국외주식(§94①3다목)은 국내주식(가·나목)과 **같은 호**다. 문구·근거는 leaf 단일 소스.
    warnings.push(stockLossOffsetNotice(transferGain));
    appliedRules.push(LOSS_OFFSET_NOTICE_RULE);
  }

  // ──────────────────────────────────────────────────────────
  // STEP 7: 기본공제 §103①2호 250만원
  //
  // ⚠️ §118의7(별도 그룹)이 **아니다** — §118②의 준용 목록에 없다.
  //    §103①2호가 「§94①3호에 따른 소득」을 한 그룹으로 묶으므로 국내 상장·비상장 주식과
  //    **같은 그룹**에서 연 1회다.
  //
  // 🔑 현재 이 앱은 국내주식과 국외주식을 **한 계산에 담을 수 없다**
  //    (`marketType`이 폼-전역이고 다종목 `items` 경로에 국외주식이 없다).
  //    따라서 단독 계산에서는 250만원 전액이 맞다. 그룹 배분은 다종목 입력이 생길 때
  //    `stock-transfer-aggregate.ts`가 맡는다 — 계획서 D-2·D-3.
  // ──────────────────────────────────────────────────────────
  // 손실 시 기본공제 0 처리
  const basicDeduction = transferGain > 0
    ? Math.min(BASIC_DEDUCTION_AMOUNT, transferGain)
    : 0;
  appliedRules.push(STOCK_FOREIGN.SECTION_103_1_2_BASIC_DEDUCTION);

  // ──────────────────────────────────────────────────────────
  // STEP 8: 과세표준
  // ──────────────────────────────────────────────────────────
  const taxBase = Math.max(0, transferGain - basicDeduction);

  // ──────────────────────────────────────────────────────────
  // STEP 9: §104①12호나목 — 20% 단일세율
  //
  // ⚠️ §118의5(§55① 6~45% 누진)는 §118②의 준용 목록에 **없다**.
  // ⚠️ 보유기간 구분 없음 — §104①11호가목1)의 「1년 미만 30%」는 가·나목 전용.
  // ⚠️ 가목 「중소기업의 주식등 10%」는 외국법인에 중소기업 규정을 적용하지 않아 도달 불가
  //    (계획서 §4 Q-1).
  // ──────────────────────────────────────────────────────────
  //
  // 🔑 `applyRate`(= floor(x × 0.2))를 그대로 쓴다 — 2026-08-12 실측으로 **1원 오차 0건**.
  //    0~20억 5배수 전수 + 1~300만 1단위 전수를 `applyRateFraction(x, 2, 10)`과 대조해 확인했다.
  //    0.70이 `applyFairMarketRatio`를 필요로 했던 것과 방향이 반대다 — 0.7의 double은 실제보다
  //    **작아서** floor가 1원 깎였지만, 0.2의 double은 실제보다 **커서** 깎이지 않는다.
  //
  // §104①12호는 **가목(중소기업 10%)·나목(그 밖 20%)** 두 갈래다. 종전에는 나목만 두고
  // 「외국법인에는 중소기업기본법을 적용하지 않아 가목은 도달 불가」라고 봤는데,
  // 영 §157의3 **2호**가 「내국법인이 발행한 주식등으로서 해외 증권시장에 상장된 것」을
  // 국외주식에 포함시키므로 **내국 중소기업의 해외상장 주식**이 가목에 닿는다.
  const isSme = input.isSmallMediumEnterprise === true;
  const applicableRate = isSme ? STOCK_FOREIGN_SME_RATE : STOCK_FOREIGN_RATE;
  const rate = taxBase > 0 ? applicableRate : 0;
  const progressiveDeduction = 0; // §104①12호에 누진공제 없음
  const incomeTax = applyRate(taxBase, applicableRate);
  appliedRules.push(
    isSme
      ? STOCK_FOREIGN.SECTION_104_1_12_SME_TAX_RATE
      : STOCK_FOREIGN.SECTION_104_1_12_TAX_RATE,
  );

  // ──────────────────────────────────────────────────────────
  // STEP 10: 외국납부세액공제 §118의6 (credit 선택 시)
  //
  // 한도 = A × B / C (§118의6①1호)
  //   A: 「제118조의5에 따라 계산한 해당 과세기간의 국외자산에 대한 양도소득 산출세액」
  //   B: 해당 국외자산 양도소득금액   C: 해당 과세기간의 국외자산에 대한 양도소득금액
  //
  // 🔑 **A = §104①12호로 계산한 산출세액**이다(= 바로 위 `incomeTax`). A가 지시하는
  //    §118의5를 문언 그대로 §55① 누진으로 읽지 않는 이유(2026-08-12 DRF·서식 실측):
  //      ① §118②의 준용 열거가 §118의2~§118의4·§118의6뿐 ⇒ §55① 적용 근거가 없다.
  //      ② §118의5①의 「국외자산」은 §118의2가 정하는데 그 **3호·4호가 삭제**되어
  //         국외주식은 §118의5의 적용대상 자체가 아니다.
  //      ③ 영 §178의7(§118의6② 위임)은 A를 재정의하지 않는다.
  //      ④ 별지 제84호서식 부표 1 세율표가 국외주식 산출세액을 10%·20%로 계산하고,
  //         §55① 비교(⑩란 가·나)는 「§94①1호·2호 및 4호 자산」 전용이다.
  //    계획서 §4 Q-3 종결 · anchor F 시리즈(`foreign-stock-94-1-3-da-track.anchor.test.ts`).
  //
  // 🔑 **이 엔진은 국외자산을 하나만 본다** ⇒ B = C(비율 1) ⇒ 한도 = A.
  //    산식은 `computeForeignTaxCreditLimits`(무의존 leaf)에 **단일 소스**로 두고 여기서는
  //    1건짜리 배열로 호출한다 — 다종목 aggregate 경로와 산식이 갈라지면
  //    [[feedback_ui_engine_dual_truth_avoidance]]가 된다.
  //    다종목 안분은 C를 알 수 있는 aggregate 레벨이 맡는다(계획서 §6.2).
  // ──────────────────────────────────────────────────────────
  let foreignTaxCreditLimit: number | undefined;
  let foreignTaxCreditApplied: number | undefined;

  if (input.foreignTaxMethod === "credit" && input.hasForeignTax && foreignTaxPaidKrw > 0) {
    const [row] = computeForeignTaxCreditLimits([
      {
        // B — 단건이라 통산 대상이 없다. 양도차익 = 양도소득금액(LTHD 미적용 §95②)
        incomeAfterOffset: Math.max(0, transferGain),
        incomeTax,
        foreignTaxPaidKrw,
      },
    ]);
    foreignTaxCreditLimit = row.limit;
    foreignTaxCreditApplied = row.applied;
    appliedRules.push(STOCK_FOREIGN.SECTION_118_6_CREDIT_METHOD);
  }

  // ──────────────────────────────────────────────────────────
  // STEP 11: 지방소득세 §103의3 (10원 미만 절사)
  // ──────────────────────────────────────────────────────────
  // 지방소득세 — 지방세법 §103의2 순서: 지방 산출세액(산출세액 × 10%) − 외국납부세액공제의 10%(지특법 §97③·§167의2①) → 10원 미만 절사
  const taxAfterCredit = incomeTax - (foreignTaxCreditApplied ?? 0);
  const localIncomeTax = calcStockLocalIncomeTax(incomeTax, foreignTaxCreditApplied ?? 0);

  // ──────────────────────────────────────────────────────────
  // STEP 11.5: 가산세 (국세기본법 §47조의2·§47조의3·§47조의4)
  //
  // 🔑 국외주식 양도도 **같은 양도소득세 신고**다 — 다만 근거는 **§118의8이 아니다**.
  //    §118의2의 「국외자산」에서 **3호·4호가 삭제**돼 국외주식(§94①3호다목)은 §118의8의
  //    적용대상이 아니다. 국외주식 양도소득은 그냥 §94① 양도소득이라 **§110①(확정신고)이
  //    직접** 걸리고, 가산세는 국세기본법 §47조의2~§47조의4가 「과세표준신고」 단위로 직접
  //    걸린다. §118②은 「양도소득세**액의 계산**」만 대체할 뿐 신고·납부 축은 건드리지 않는다.
  //    ⚠️ §105①은 본문 괄호에서 **다목을 제외**한다 ⇒ 국외주식에 **예정신고 의무는 없다**.
  //    종전에는 신고축이 타입에 없어 국외 신고의 가산세가 통째로 빠져 있었다.
  //
  // base 는 「과소신고납부세액등」이라 **외국납부세액공제를 반영한 뒤**의 금액이다
  // (국내 finalize 가 전자신고 세액공제·외국납부세액공제를 뺀 뒤 세율을 곱하는 것과 같은 구조).
  // ──────────────────────────────────────────────────────────
  const filingAxis = {
    filingViolation: input.filingViolation ?? "none",
    isFraudulent: input.isFraudulent ?? false,
    isInternationalTransaction: input.isInternationalTransaction ?? false,
    originalFiledTax: input.originalFiledTax,
    priorPaidTax: input.priorPaidTax,
    interestSurcharge: input.interestSurcharge,
    fraudulentPortion: input.fraudulentPortion,
    filingDate: input.filingDate,
    lateFilingNotified: input.lateFilingNotified,
    unpaidTax: input.unpaidTax,
    paymentDeadline: input.paymentDeadline,
    actualPaymentDate: input.actualPaymentDate,
    manualFilingPenalty: input.manualFilingPenalty,
    manualLatePaymentPenalty: input.manualLatePaymentPenalty,
  };
  const filing = computeStockFilingPenalty(taxAfterCredit, filingAxis, [input]);
  // 직접 입력(Q-12)은 자동 계산을 끝까지 한 뒤 덮는다
  const applied = applyStockManualPenalty(filingAxis, {
    filing: filing.penalty,
    late: computeStockLatePaymentPenalty(input),
    penaltyBase: filing.penaltyBase,
    ruleRef: filing.ruleRef,
    lateFilingEcho: filing.lateFilingEcho,
  });
  const latePaymentPenalty = applied.late;
  const penaltyNotices = routeStockPenaltyNotices(applied.manualPenalty, {
    periodNotice: stockLatePaymentPeriodNotice(input),
  });
  if (penaltyNotices.periodNotice) warnings.push(penaltyNotices.periodNotice);

  // §97의2① 이월과세 — 채택 결과 고지 (선언한 종목에서만). 세율·보유기간은 바뀌지 않는다(§104②가 12호 미열거).
  if (input.carryoverOutcome === "applied") {
    appliedRules.push(
      STOCK_FOREIGN_CARRYOVER.SCOPE_STOCK_3HO_ONE_YEAR,
      STOCK_FOREIGN_CARRYOVER.HOLDING_PERIOD_NOT_12HO,
      STOCK_FOREIGN_CARRYOVER.DECREE_178_4_NECESSARY,
    );
    warnings.push(
      "§97의2① 이월과세 적용 — 취득가액을 증여자 취득 당시 금액(증여자 취득일 기준환율로 환산)으로 승계합니다. " +
        "국외주식은 §104②가 12호를 열거하지 않아 세율·보유기간은 바뀌지 않습니다.",
    );
    if (carryoverGiftTaxKrw > 0) {
      warnings.push(
        "증여세 상당액의 한도(영 §163의2② 후단 「법 제97조제1항 및 제2항의 금액」)는 국외주식에서 §118의4 금액으로 읽어 적용했습니다(해석례 미확인).",
      );
    }
  } else if (input.carryoverOutcome === "excluded") {
    warnings.push(
      "§97의2② — 이월과세를 적용하지 않습니다(적용 시 결정세액이 더 적거나 요건 미충족). 취득가액은 증여 당시 평가액입니다.",
    );
  }

  // ──────────────────────────────────────────────────────────
  // STEP 12: 최종 납부세액
  // ──────────────────────────────────────────────────────────
  const finalTax = taxAfterCredit + applied.filing + latePaymentPenalty;
  const finalLocalTax = localIncomeTax;
  const totalTax = finalTax + finalLocalTax;

  return {
    taxCategory: "foreign_stock",
    isLiable: true,

    transferPriceKrw,
    acquisitionPriceKrw,
    necessaryExpensesKrw,
    capitalExpenditureExchangeRateApplied: capExRateApplied,
    transferCostExchangeRateApplied: costRateApplied,
    transferGain,

    basicDeduction,
    taxBase,

    appliedRate: rate,
    progressiveDeduction,
    incomeTax,
    localIncomeTax,

    foreignTaxCreditLimit,
    foreignTaxCreditApplied,
    foreignTaxPaidKrw: foreignTaxPaidKrw > 0 ? foreignTaxPaidKrw : undefined,
    foreignTaxExpenseApplied,

    underReportPenalty: applied.filing,
    latePaymentPenalty,
    ...(applied.penaltyBase !== undefined ? { penaltyBase: applied.penaltyBase } : {}),
    ...applied.lateFilingEcho,
    ...(penaltyNotices.manualPenalty ? { manualPenalty: penaltyNotices.manualPenalty } : {}),

    finalTax,
    finalLocalTax,
    totalTax,

    // 산식 echo
    transferExchangeRate: input.transferExchangeRate,
    acquisitionExchangeRate: input.acquisitionExchangeRate,
    foreignTaxExchangeRate: input.foreignTaxExchangeRate,
    shareCount: input.shareCount,
    // 환산 전 외화 금액 echo (표시용). 두 취득 모드 모두 1주당 외화 × 주식 수다(STEP 3).
    transferPriceForeign,
    acquisitionPriceForeign: (input.perShareAcquisitionPriceForeign ?? 0) * input.shareCount,
    transferCurrencyCode: input.transferCurrencyCode,
    acquisitionCurrencyCode: input.acquisitionCurrencyCode,

    // §97의2① 이월과세 echo — 선언한 종목에서만 실린다
    ...(input.carryoverOutcome
      ? {
          carryoverOutcome: input.carryoverOutcome,
          carryoverComparison: input.carryoverComparison,
          carryoverComparisonFigures: input.carryoverComparisonFigures,
          carryoverFilingUnitCount: input.carryoverFilingUnitCount,
          carryoverDonorAcquisitionPriceKrw: input.carryoverDonorAcquisitionKrw,
          carryoverGiftDateAcquisitionPriceKrw: input.carryoverGiftDateAcquisitionKrw,
          carryoverDonorCapexKrw,
          carryoverGiftTaxIncluded: carryoverGiftTaxKrw,
          carryoverDonorExchangeRate: input.donorAcquisitionExchangeRate,
          carryoverDonorAcquisitionCurrencyCode: input.donorAcquisitionCurrencyCode,
          carryoverDonorAcquisitionDate: input.donorAcquisitionDate,
        }
      : {}),

    // FS-09 §178의5② 분할 수령 detail (installments 모드 시만 정의)
    transferReceiptDetail,

    warnings,
    appliedRules,
  };
}
