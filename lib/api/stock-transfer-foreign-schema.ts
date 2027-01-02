/**
 * ⑫ 해외주식(§94①3다목) 양도소득세 Zod 입력 스키마
 *
 * `stock-transfer-tax-schema.ts` 가 800줄 정책을 넘어 국내/국외 축으로 분리했다.
 * 국외전출세(`stock-transfer-exit-tax-schema.ts`)가 이미 별도 파일인 것과 같은 이음매다.
 * 기존 import 경로 호환을 위해 본체에서 **re-export** 한다.
 */
import { z } from "zod";
import { foreignCarryoverIssues } from "@/lib/calc/foreign-stock-carryover-required";
import { foreignStockFxIssues } from "@/lib/calc/foreign-stock-fx-limits";
import { foreignStockExpenseRateIssues } from "@/lib/calc/foreign-stock-fx-limits";
import { FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED } from "@/lib/calc/foreign-stock-fx-limits";
import { FOREIGN_STOCK_FTC_RATE_REQUIRED } from "@/lib/calc/foreign-stock-fx-limits";
import { foreignInstallmentJudgment } from "@/lib/calc/foreign-stock-installment-facts";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";
import {
  FOREIGN_STOCK_TRACK_START,
  isBeforeForeignStockTrack,
} from "@/lib/tax-engine/data/foreign-stock-track-era";
import { STOCK_MANUAL_FILING_WITHOUT_VIOLATION } from "./stock-filing-unit-refine";

// ============================================================
// ⑫ PR-4A 해외주식 양도소득세 Zod 입력 스키마 (14지점 ⑨⑫)
//
// 법령: §94①3다목 · §118②(§118의2~§118의4·§118의6 준용) · §103①2호 · §104①12호나목
// 주의: TypeScript는 이 스키마의 필드 누락을 감지하지 못함 (⑫ 점검 필수)
// ============================================================

/** ⑨ Zod enum: 해외주식 양도가액 입력 방식 */
export const foreignTransferPriceModeSchema = z.enum(["per_share", "total"]);

/** ⑨ Zod enum: 해외주식 취득가액 입력 방식 */
export const foreignAcquisitionModeSchema = z.enum(["actual", "market_price"]);

/** ⑨ Zod enum: 외국납부세액 처리 방법 (§118의6) */
export const foreignTaxMethodSchema = z.enum(["credit", "expense"]);

/**
 * ⑨ Zod enum: 취득원인 — 국외는 §97의2① 이월과세 선언 여부만 가른다(상속·합병 값 없음).
 * 미선언(undefined)은 `"purchase"`와 같다.
 */
export const foreignAcquisitionCauseSchema = z.enum(["purchase", "carryover_gift"]);

/** ⑨ Zod enum: 증여자 취득가액 산정 — 국외는 환산·매매사례가 없어 실가/시가 두 가지뿐(영 §178의3·§178의4) */
export const foreignDonorAcquisitionModeSchema = z.enum(["actual", "market_price"]);

/** ⑨ Zod enum: 증여자와의 관계(§97의2① 본문) — 국내 `donorRelationSchema`와 같은 값(순환 import 회피로 여기 정의) */
export const foreignDonorRelationSchema = z.enum(["spouse", "lineal", "other"]);

/**
 * ⑨ Zod enum: §178의5② 수령 방식
 * "single": 단일 양도일 기준환율 적용 (기존 동작)
 * "installments": 장기할부 시점별 환율 적용
 */
export const transferReceiptModeSchema = z.enum(["single", "installments"]);

/**
 * ⑫ 분할 수령 항목 Zod 정의 (TypeScript 미감지 — 배열 내부)
 *
 * route handler에서 receiptDate를 배열 map으로 개별 toDate() 변환 필수 · isDownPayment도 ⑭ map에 있어야 한다.
 * 평면 coerceDates로는 배열 내부 Date 미변환 — ⑭ 설계 R2-04 패턴.
 */
export const installmentReceiptSchema = z.object({
  /** 수령일 = 그 회차의 지급기일 (장기할부조건 판정 2호도 이 날짜에서 읽는다) */
  receiptDate: z.union([z.string(), z.date()]),
  /** 수령액 (외화) */
  amountForeign: z.number().positive(),
  /** 수령일 기준환율 (원/외화) — 장기할부조건이 아닐 때만 필수(superRefine) */
  exchangeRate: z.number().positive().optional(),
  /** 계약금 회차 — 소칙 §78③1호 «계약금을 제외한» */
  isDownPayment: z.boolean().optional(),
});

/**
 * ⑫ 해외주식 Zod 입력 객체 정의 (PR-4A + FS-09)
 *
 * ForeignStockInput 타입과 1:1 매핑.
 * TypeScript 미감지 — 신규 필드 추가 시 반드시 여기도 추가.
 */
export const foreignStockInputSchema = z.object({
  /** 도메인 식별자 — 반드시 "foreign_stock" */
  marketType: z.literal("foreign_stock"),

  // ── 납세의무 요건 §118의2 ──
  yearsResidentInKorea: z.number().int().min(0),

  // ── 자산 분류 §157의3 ──
  isListedForeignCorp: z.boolean(),
  /** §104①12호가목 중소기업 10% — 영 §157의3 2호(내국법인 해외상장) 전용. 미입력=나목 20%. */
  isSmallMediumEnterprise: z.boolean().optional(),
  stockName: z.string().min(1),
  /** 선택지의 「기타」는 `OTHER`(5글자) */
  countryCode: z.string().min(2).max(5),

  // ── 양도 정보 ──
  shareCount: z.number().int().positive(),
  transferDate: z.union([z.string(), z.date()]),
  transferPriceMode: foreignTransferPriceModeSchema,
  perShareTransferPriceForeign: z.number().min(0).optional(),
  totalTransferPriceForeign: z.number().min(0).optional(),
  transferCurrencyCode: z.string().min(1),
  // 단일 수령만 필수(superRefine) — 분할 수령은 양도가액을 수령일별 환율로 환산하고 화면도 이 칸을 숨긴다(계획서 F-1).
  transferExchangeRate: z.number().positive().optional(),

  // ── FS-09 분할 수령 ──
  /** 수령 방식: "single"(기본) | "installments"(장기할부) */
  transferReceiptMode: transferReceiptModeSchema.optional().default("single"),
  /** 분할 수령 배열 (transferReceiptMode="installments" 시 필수, ≥2건, 최대 120) */
  transferInstallmentReceipts: z.array(installmentReceiptSchema).max(120).optional(),

  // ── 취득 정보 ──
  acquisitionDate: z.union([z.string(), z.date()]),
  acquisitionMode: foreignAcquisitionModeSchema,
  perShareAcquisitionPriceForeign: z.number().min(0).optional(),
  acquisitionCurrencyCode: z.string().min(1),
  acquisitionExchangeRate: z.number().positive(),

  // ── 필요경비 §118의4 ──
  capitalExpenditureForeign: z.number().min(0),
  // 영 §178의5① 지출일 환율 — 금액 > 0이면 필수(superRefine `foreignStockExpenseRateIssues`, Q-2). **positive** 라야 한다:
  // 0 이 통과하면 엔진 leaf가 던져 400이 나지만 ⑧과 메시지가 갈린다.
  capitalExpenditureExchangeRate: z.number().positive().optional(),
  transferCostForeign: z.number().min(0),
  transferCostExchangeRate: z.number().positive().optional(),

  // ── 외국납부세액 §118의6 ──
  hasForeignTax: z.boolean(),
  foreignTaxPaidForeign: z.number().min(0).optional(),
  foreignTaxCurrencyCode: z.string().optional(),
  foreignTaxExchangeRate: z.number().positive().optional(),
  foreignTaxMethod: foreignTaxMethodSchema,

  // ── §97의2① 이월과세 (⑫ — 미등록 키는 Zod가 조용히 strip한다. 엔진 내부 전용 `carryover*`는 일부러 넣지 않는다) ──
  acquisitionCause: foreignAcquisitionCauseSchema.optional(),
  donorRelation: foreignDonorRelationSchema.optional(),
  donorDeceased: z.boolean().optional(),
  donorAcquisitionDate: z.union([z.string(), z.date()]).optional(),
  donorAcquisitionMode: foreignDonorAcquisitionModeSchema.optional(),
  donorPerShareAcquisitionPriceForeign: z.number().min(0).optional(),
  donorAcquisitionCurrencyCode: z.string().optional(),
  // positive — 0이 통과하면 증여자 취득가액이 0원으로 죽는다
  donorAcquisitionExchangeRate: z.number().positive().optional(),
  donorCapitalExpenditureForeign: z.number().min(0).optional(),
  donorCapitalExpenditureExchangeRate: z.number().positive().optional(),
  giftTaxAmount: z.number().int().min(0).optional(),
  transferredAssetValue: z.number().int().min(0).optional(),
  giftTaxableValue: z.number().int().min(0).optional(),

  // ── 기타 ──
  isElectronicFiling: z.boolean(),

  // ── 신고축(가산세) — 국외주식도 같은 양도소득세 신고다(§110① **직접** 적용 · §118의8 아님) ──
  // 전부 optional: 미선언 = 정상신고(가산세 0).
  filingViolation: z.enum(["none", "under_report", "non_report"]).optional(),
  isFraudulent: z.boolean().optional(),
  isInternationalTransaction: z.boolean().optional(),
  /** 실제 신고일 — 무신고(기한 후 신고)면 필수(아래 superRefine) */
  filingDate: z.union([z.string(), z.date()]).optional(),
  lateFilingNotified: z.boolean().optional(),
  originalFiledTax: z.number().min(0).optional(),
  priorPaidTax: z.number().min(0).optional(),
  interestSurcharge: z.number().min(0).optional(),
  fraudulentPortion: z.number().min(0).optional(),
  unpaidTax: z.number().min(0).optional(),
  paymentDeadline: z.union([z.string(), z.date()]).optional(),
  actualPaymentDate: z.union([z.string(), z.date()]).optional(),
  // 가산세 직접 입력(Q-12) — 값이 있으면 자동 금액 대신 쓴다(0도 값). 빠지면 조용히 strip
  manualFilingPenalty: z.number({ error: "신고불성실가산세 직접 입력 금액을 적으세요 (0원이면 0)." }).int().min(0).optional(),
  manualLatePaymentPenalty: z.number({ error: "납부지연가산세 직접 입력 금액을 적으세요 (0원이면 0)." }).int().min(0).optional(),
}).superRefine((d, ctx) => {
  // 납세의무 요건 — 5년 미만은 not_liable 처리이므로 차단하지 않음 (엔진 내부 처리)

  const receiptMode = d.transferReceiptMode ?? "single";
  const longTerm =
    receiptMode === "installments" && foreignInstallmentJudgment(d.transferDate, d.transferInstallmentReceipts)?.isLongTerm === true;

  if (receiptMode === "installments") {
    // FS-09: 분할 수령 모드 — transferInstallmentReceipts 필수 + ≥2건
    const receipts = d.transferInstallmentReceipts;
    if (!receipts || receipts.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferInstallmentReceipts"],
        message: "분할 수령: 수령 내역을 1행 이상 입력하세요",
      });
    } else if (receipts.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferInstallmentReceipts"],
        message: "분할 수령: 수령 건수는 2건 이상이어야 합니다 (1건은 single 모드 사용)",
      });
    }
    // 분할 수령 모드에서는 양도가액 필수 검증 생략 (합계 = 배열 합산)

    // 장기할부조건(소칙 §78③) 판정 — ⑧ `validateStep2Foreign`·화면과 같은 함수. 판정 불가는 «아님»과 같게 다룬다.
    //   장기할부: 양도일 환율 1회(영 §178의5②) 필수 · 행별 환율 불요 / 아님: 행별 환율(①) 필수
    if (longTerm) {
      if (d.transferExchangeRate === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["transferExchangeRate"], message: FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED });
      }
    } else {
      (receipts ?? []).forEach((r, i) => {
        if (r.exchangeRate === undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["transferInstallmentReceipts", i, "exchangeRate"],
            message: `${i + 1}번째 수령: 수령일 기준환율을 입력하세요 — 장기할부조건이 아니라 수령일별로 환산합니다 (${TRANSFER_FOREIGN_RE.DECREE_178_5_FX_BASE_RATE})`,
          });
        }
      });
    }
  } else {
    // single 모드 — 양도일 기준환율 필수 (⑧ `validateStep2Foreign`과 같은 조건)
    if (d.transferExchangeRate === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferExchangeRate"],
        message: "양도일 기준환율을 입력하세요 (소득세법 시행령 §178의5①)",
      });
    }
    // single 모드 — 기존 양도가액 필수성 검증
    if (d.transferPriceMode === "per_share" && (d.perShareTransferPriceForeign == null || d.perShareTransferPriceForeign < 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["perShareTransferPriceForeign"],
        message: "1주당 양도가액 (외화)을 입력하세요",
      });
    }
    if (d.transferPriceMode === "total" && (d.totalTransferPriceForeign == null || d.totalTransferPriceForeign <= 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["totalTransferPriceForeign"],
        message: "총 양도가액 (외화)을 입력하세요",
      });
    }
  }

  // 취득가액 필수성 검증 — 실가·시가 **두 모드 모두**. 엔진은 시가 모드도 이 칸을 1주당 시가로 읽는다
  // (`foreign-stock.ts` STEP 3). 2026-09-30 B21: 종전엔 실가만 요구해 시가 모드에서 비우면 200 +
  // 취득가액 0(2,700,000 → 5,100,000)이었고, 화면은 시가 모드에서 이 칸을 아예 렌더하지 않았다.
  if (d.perShareAcquisitionPriceForeign == null || d.perShareAcquisitionPriceForeign < 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["perShareAcquisitionPriceForeign"],
      message: "1주당 취득가액 (외화)을 입력하세요",
    });
  }

  // 외국납부세액 필수성 검증
  if (d.hasForeignTax && (d.foreignTaxPaidForeign == null || d.foreignTaxPaidForeign < 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["foreignTaxPaidForeign"],
      message: "외국에서 납부한 세액 (외화)을 입력하세요",
    });
  }

  // 외국납부세액 원화 환산 — 납부한 때의 기준환율(소득세법 시행규칙 §60②). 비우면 엔진이 양도일 환율로 대신 썼다
  // (⑧ `stock-transfer-tax-validate-foreign.ts`는 요구한다 — 2026-09-30).
  if (d.hasForeignTax && !((d.foreignTaxExchangeRate ?? 0) > 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["foreignTaxExchangeRate"],
      message: FOREIGN_STOCK_FTC_RATE_REQUIRED,
    });
  }

  // 신고불성실가산세 직접 입력은 신고 위반 선언이 전제 — 조용히 버리지 않는다
  if ((d.filingViolation ?? "none") === "none" && d.manualFilingPenalty !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["manualFilingPenalty"],
      message: STOCK_MANUAL_FILING_WITHOUT_VIOLATION,
    });
  }

  // 기한 후 신고 감면(§48②2호)은 신고일로 정해진다
  if (d.filingViolation === "non_report" && !d.filingDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["filingDate"], message: "신고일을 입력하세요" });
  }

  // 납부지연가산세 — 법정납부기한이 경과일수 기산점(국세기본법 §47의4①1호). 비우면 엔진이 0.
  // 납부지연가산세를 직접 입력하면 자동 계산이 필요 없어 기한을 요구하지 않는다
  if ((d.unpaidTax ?? 0) > 0 && !d.paymentDeadline && d.manualLatePaymentPenalty === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["paymentDeadline"],
      message: "납부지연가산세를 계산하려면 법정납부기한이 필요합니다 (국세기본법 §47의4①1호)",
    });
  }

  // ⑩ 외화액·환율 입력 한도(소수 4자리·외화액 1e11·환율 1e7·환산 원화 안전 정수) — 엔진 환산 leaf(`fx-krw.ts`)와
  //    **같은 판정**(⑧ `stock-transfer-tax-validate-foreign.ts`와 단일 소스 `foreign-stock-fx-limits.ts`).
  //    ⑫가 놓치면 엔진이 던진 오류가 route에서 500이 된다. 쌍 구성은 엔진 환산 호출과 1:1이다.
  for (const issue of foreignStockFxIssues({ ...d, longTermInstallment: longTerm })) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path, message: issue.message });
  }
  // ⑩ 필요경비 지출일 환율 — 금액 > 0이면 필수(양도일 환율 대체 폐지 · Q-2). ⑧ 3단계와 같은 leaf.
  for (const issue of foreignStockExpenseRateIssues(d)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path, message: issue.message });
  }

  // ⑩ §97의2① 이월과세 필수 입력·날짜 순서 — ⑧과 **같은 술어**(`foreignCarryoverIssues`)를 쓴다.
  //    비우면 증여자 취득가액이 0원이거나 수증자 환율로 환산돼 세액이 조용히 틀린다.
  for (const issue of foreignCarryoverIssues(d)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [issue.field], message: issue.message });
  }

  // ⑫ §94①3호다목 트랙 개시일 이전 양도 차단 (계획서 §6.5)
  //
  // 🔑 클라이언트 ⑧(`stock-transfer-tax-validate-foreign.ts`)과 **같은 술어**를 쓴다.
  //    ⑧만 막으면 API 직접 호출로 뚫려 「차단 중」이 거짓말이 된다.
  // ⚠️ 취득일에는 걸지 않는다 — 2020년 이전 취득 후 2020년 이후 양도는 정상 케이스다.
  if (isBeforeForeignStockTrack(d.transferDate)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["transferDate"],
      message:
        `${FOREIGN_STOCK_TRACK_START} 이전 양도는 지원하지 않습니다 ` +
        "(구 §118의2 3호 트랙 — 법률 제16834호 부칙 §1·§2②)",
    });
  }
});

