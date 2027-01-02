/**
 * 영농상속공제 사후관리 추징 입력 스키마 — property-valuation-input.ts 800줄 정책 분리 (2026-06-07)
 *
 * F-7: §18의3④⑥ + 시행령 §16⑥⑦⑧
 * 외부 import 경로 보존: property-valuation-input.ts에서 re-export.
 */
import { z } from "zod";

import { farmingDisposalValuesError } from "@/lib/tax-engine/deductions/farming-disposal-ratio";
import { needsFarmingDisposalValues } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtDateError } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { FARMING_STOCK_GROUND_REQUIRED } from "@/lib/tax-engine/deductions/farming-post-mgmt";

export const farmingPostMgmtInputSchema = z.object({
  violation: z.enum([
    "asset_disposed",
    "farming_ceased",
    "tax_fraud_conviction",
    "accounting_fraud",
  ]),
  violationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
  /** 조세포탈·회계부정 행위일 — §18의3⑥ 트랙 필수 (superRefine) */
  actDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식").optional(),
  /** §18의3④ 5년 사후관리기간 기산 (상속개시일) */
  inheritanceStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
  filingDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"),
  /** 당초 상속세 신고 내용 — §24 한도 다시 계산 */
  originalReturn: z.object({
    taxableEstateValue: z.number().nonnegative(),
    rawTotalDeduction: z.number().nonnegative(),
    deductionLimit: z.number().nonnegative(),
    appraisalFee: z.number().nonnegative(),
  }),
  interestRate: z.number().min(0).max(1, "이자율은 소수(0~1) 형식 — 예: 0.029"),
  /** §16⑥ 정당사유 — violation ∈ {asset_disposed, farming_ceased}에만 적용 */
  justifiedReason: z
    .enum([
      "heir_death",
      "overseas_relocation",
      "expropriation",
      "government_transfer",
      "land_exchange",
      "corporate_stock_disposal",
      "other_similar",
    ])
    .optional(),
  /** 5년에서 뺄 기간 (통칙 18의3-16…1①) — 날짜 앞뒤는 `farmingPostMgmtDateError` */
  excludedPeriods: z
    .array(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식"), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식") }))
    .optional(),
  maintainsMajorShareholder: z.boolean().optional(),
  /** §16⑥6호 가·나목 — 처분 + 법인주식 사유이면 필수 (superRefine) */
  corporateStockDisposalGround: z
    .enum([
      "payment_in_kind",
      "reorg_share_transfer",
      "third_party_dilution",
      "heir_death_succession",
      "state_donation_share",
      "listing_dilution",
      "uniform_capital_decrease",
      "court_decision",
      "not_applicable",
    ])
    .optional(),
  disposalGroundProvisoMet: z.boolean().optional(),
  /** 처분한 영농상속재산 가액·영농상속받은 재산가액(상속개시일 현재) — `needsFarmingDisposalValues`이면 필수 (superRefine) */
  disposedFarmingAssetValue: z.number().int().positive().optional(),
  totalFarmingAssetValue: z.number().int().positive().optional(),
}).superRefine((v, ctx) => {
  const dateError = farmingPostMgmtDateError(v);
  if (dateError) ctx.addIssue({ code: "custom", message: dateError });
  if (v.violation === "asset_disposed" && v.justifiedReason === "corporate_stock_disposal" && !v.corporateStockDisposalGround) {
    ctx.addIssue({ code: "custom", path: ["corporateStockDisposalGround"], message: FARMING_STOCK_GROUND_REQUIRED });
  }
  if (needsFarmingDisposalValues(v, v.originalReturn.deductionLimit === 0)) {
    const error = farmingDisposalValuesError(v.disposedFarmingAssetValue, v.totalFarmingAssetValue);
    if (error) ctx.addIssue({ code: "custom", path: ["disposedFarmingAssetValue"], message: error });
  }
  if ((v.violation === "tax_fraud_conviction" || v.violation === "accounting_fraud") && !v.actDate) {
    ctx.addIssue({ code: "custom", path: ["actDate"], message: "조세포탈·회계부정 행위일을 입력하세요." });
  }
});

export type FarmingPostMgmtInputSchema = z.infer<typeof farmingPostMgmtInputSchema>;
