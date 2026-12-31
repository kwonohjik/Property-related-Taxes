/**
 * 상속세 세액공제 · 상속·증여 가산세 입력 Zod 스키마 — `property-valuation-input.ts`에서 분리(800줄 정책).
 */
import { z } from "zod";
import { priorGiftSchema } from "./prior-gift-schema";
import { isLateFilingWithinDeadline } from "@/lib/tax-engine/late-filing-reduction";
import { lateFilingWithinDeadlineMessage } from "@/lib/tax-engine/late-filing-reduction";
import { underReportAmendmentIssue } from "@/lib/tax-engine/inheritance-gift-penalty";

// ============================================================
// 세액공제 입력 스키마
// ============================================================

export const inheritanceTaxCreditInputSchema = z.object({
  priorGifts: z.array(priorGiftSchema).optional(),
  foreignTaxPaid: z.number().nonnegative().optional(),
  // §29/상증령 §21① 한도식 분자 — 국외 상속재산 과세표준. ⑫ 동기화 지점.
  foreignInheritanceTaxBase: z.number().nonnegative().optional(),
  // §30 banding 자동 도출 — 1차 상속개시일 (2차=deathDate). ⑫ 동기화 지점.
  shortTermReinheritPriorDeathDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  // §30 재산별 구분 입력 — 집행 30-22-1②. 원소: name? + priorValue(1차 당시 가액). ⑫ 동기화 지점.
  shortTermReinheritAssets: z
    .array(z.object({ name: z.string().optional(), priorValue: z.number().int().nonnegative() }))
    .optional(),
  // §30 두 번째부터의 1차 상속(N-25). ⑫ 동기화 지점 — 누락 시 Zod strip으로 그 건의 공제가 말없이 사라진다.
  shortTermReinheritExtraPriors: z
    .array(
      z.object({
        priorDeathDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
        taxPaid: z.number().nonnegative().optional(),
        priorEstateValue: z.number().int().nonnegative().optional(),
        priorTaxEquivalent: z.number().int().nonnegative().optional(),
        priorTaxableValue: z.number().int().nonnegative().optional(),
        assets: z.array(z.object({ name: z.string().optional(), priorValue: z.number().int().nonnegative() })).optional(),
      }),
    )
    .optional(),
  // legacy: 수동 band(공제율 구간 정수) — priorDeathDate 부재 시 fallback
  shortTermReinheritYears: z.number().int().min(0).max(10).optional(),
  shortTermReinheritTaxPaid: z.number().nonnegative().optional(),
  // §30②1호 안분 입력 — optional. 미입력 시 엔진이 전부재상속(분수=1) fallback.
  // ⑫ 동기화 지점: 누락 시 Zod strip → 엔진 미도달 침묵 오류 차단.
  shortTermReinheritAssetValue: z.number().int().nonnegative().optional(),
  shortTermReinheritPriorEstateValue: z.number().int().nonnegative().optional(),
  // 구 §30③ 전의 상속세 상당액 (2차 상속개시 2003.1.1.~2019.12.31.). ⑫ 동기화 지점 — 누락 시 Zod strip.
  shortTermReinheritPriorTaxEquivalent: z.number().int().nonnegative().optional(),
  shortTermReinheritPriorTaxableValue: z.number().int().nonnegative().optional(),
  isFiledOnTime: z.boolean(),
  // §69 신고분 — 신고기한 내 신고한 과세표준(상증령 §65의2). 과소신고면 필수(required-refines). ⑫ 동기화 지점
  reportedTaxBase: z.number().int().nonnegative().optional(),
});

/**
 * 🔴 G-07 B1: 상속·증여 신고불성실가산세 입력 스키마 (국세기본법 §47의2·§47의3).
 *
 * · `on_time` — 과소신고 축(§47의3). `originalFiledTax`가 base 산정에 필요하다.
 * · `late` — 무신고(§47의2) + §48②2호 감면. 기한·신고일로 구간을 가른다.
 * · `none` — 무신고. 기한후신고가 아니므로 감면 없음.
 */
const filingPenaltyObjectSchema = z.object({
  filingStatus: z.enum(["on_time", "late", "none"]),
  statutoryDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  actualFilingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  priorAssessmentNotified: z.boolean().optional(),
  isUnderReported: z.boolean().optional(),
  originalFiledTax: z.number().int().nonnegative().optional(),
  underReportExclusion: z
    .enum([
      "ownership_dispute",
      "deduction_error",
      "supplementary_valuation",
      "corporate_adjustment",
    ])
    .optional(),
  /** §47의3④ — 적용제외 사유에 해당하는 과소신고 납부세액 */
  underReportExclusionAmount: z.number().int().nonnegative().optional(),
  /** §48②1호 — 수정신고 감면 */
  amendedFilingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  /**
   * 🔴 G-07 B2 — 부정행위 축. **이 층은 TypeScript 가 못 잡는다**: 키가 없으면 ④가
   * 실어 보내도 Zod 가 조용히 stripping 하고 엔진은 일반율(20%/10%)로 계산한다.
   */
  penaltyReason: z.enum(["normal", "fraudulent", "offshore_fraud"]).optional(),
  fraudulentPortion: z.number().int().nonnegative().optional(),
  /** §47의3④1호 **라목 단서** — 법인세 경정이 부정행위에 기인했는가 */
  corporateAdjustmentByFraud: z.boolean().optional(),
  /**
   * 🔴 G-07 B3 — 납부지연가산세 축(「국세기본법」 §47의4). ⑫에 키가 없으면 ④가 실어 보내도
   * Zod 가 조용히 strip 하고 가산세가 0이 된다(TypeScript 미감지).
   */
  unpaidTax: z.number().int().nonnegative().optional(),
  paymentDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  actualPaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  /** §47의4③6호 — 기한 내 신고·납부 후 평가 경정 */
  paidOnTimeThenRevalued: z.boolean().optional(),
});

function refineFilingPenalty(fp: z.infer<typeof filingPenaltyObjectSchema>, ctx: z.RefinementCtx): void {
  // 가산세 산정 필수 입력 (2026-09-30 Zod↔엔진 필수 점검) — ⑧ `inheritance-validate.ts`·
  // `gift-tax-form-validate.ts`·`inheritance-gift-filing-penalty-input.ts`와 같은 조건.
  // 비우면 감면율 0(가산세 전액)·base = 결정세액 전액·납부지연가산세 0으로 조용히 바뀌었다.
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (fp.filingStatus === "late") {
    if (!fp.actualFilingDate) issue("actualFilingDate", "기한후신고일이 필요합니다 (국세기본법 §48②2호 감면 구간 판정)");
    if (!fp.statutoryDeadline) issue("statutoryDeadline", "법정신고기한이 필요합니다 (국세기본법 §48②2호 감면 구간 판정)");
    // 연장된 법정신고기한(국세기본법 §5①) 이내면 기한 후 신고가 아니다 — ⑧과 같은 술어
    if (fp.statutoryDeadline && isLateFilingWithinDeadline(fp.statutoryDeadline, fp.actualFilingDate))
      issue("actualFilingDate", lateFilingWithinDeadlineMessage(fp.statutoryDeadline));
  }
  if (fp.filingStatus === "on_time" && fp.isUnderReported === true && fp.originalFiledTax === undefined)
    issue("originalFiledTax", "당초 신고세액이 필요합니다 (국세기본법 §47의3① 과소신고한 납부세액 산정)");
  // 수정신고일·적용제외 금액 — ⑧과 같은 술어
  const amendment = underReportAmendmentIssue(fp);
  if (amendment) issue(amendment.path, amendment.message);
  if ((fp.unpaidTax ?? 0) > 0 && !fp.paymentDeadline)
    issue("paymentDeadline", "법정납부기한이 필요합니다 (국세기본법 §47의4①1호 산정기간의 기산점)");
}

export const inheritanceGiftFilingPenaltySchema = filingPenaltyObjectSchema.superRefine(refineFilingPenalty);

/** 증여 ⑫ — 수정신고일·적용제외 금액은 상속 화면에만 둔 칸이라 받지 않는다(종전처럼 버린다) */
export const giftFilingPenaltySchema = filingPenaltyObjectSchema
  .omit({ underReportExclusionAmount: true, amendedFilingDate: true })
  .superRefine(refineFilingPenalty);
