/**
 * 상속·증여 자산(EstateItem) Zod 스키마 — property-valuation-input.ts에서 분리 (800줄 정책, 2026-06-11)
 *
 * 자산 종류별 스키마 + estateItemSchema(discriminatedUnion). heirAllocationSchema·baseItemSchema는
 * estate-item-base-schema.ts(800줄 정책 분리, U-04 2026-11-28).
 * 외부 import 경로 보존: property-valuation-input.ts가 전량 re-export.
 */
import { z } from "zod";
import { baseItemSchema } from "./estate-item-base-schema";
import { refineVacancyPortion } from "./inheritance-gift-required-refines";
import { receivableIssue } from "@/lib/calc/estate-item-receivable-validate";
import { periodicIssue } from "@/lib/calc/estate-item-periodic-validate";
import { intangibleYearlyIncomesIssue } from "@/lib/tax-engine/property-valuation-special-rights";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { unlistedStockDataSchema } from "./property-valuation-input-unlisted-data";
import { unlistedStockValuationV2Schema } from "./unlisted-stock-valuation-v2.schema";
import { migrateListedPremiumReason } from "@/lib/tax-engine/types/stock-premium-exclusion.types";
import { isSmeReasonWithLargeSize } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { SME_REASON_LARGE_SIZE_MESSAGE } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { calcDividendDifferenceSection18_2 } from "@/lib/tax-engine/property-valuation/dividend-difference-section-63-2-3";
import { listedStockTradingRestrictionIssue } from "@/lib/tax-engine/property-valuation/listed-stock-trading-restriction";
import { resolveUnlistedDisplayMode } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { formalV2MarketFieldConflict } from "@/lib/tax-engine/valuation/unlisted-display-mode";
import { FORMAL_V2_MARKET_FIELD_MESSAGE } from "@/lib/tax-engine/valuation/unlisted-display-mode";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export { heirAllocationSchema } from "./estate-item-base-schema";

export const landItemSchema = baseItemSchema.extend({
  category: z.literal("real_estate_land"),
});

export const apartmentItemSchema = baseItemSchema.extend({
  category: z.literal("real_estate_apartment"),
});

export const buildingItemSchema = baseItemSchema.extend({
  category: z.literal("real_estate_building"),
});

/**
 * §63③ 최대주주 할증 item 수준 키 — 상장주식과 비상장 간편평가(V1)가 같은 키를 쓴다(U-26).
 * ⚠️ discriminatedUnion 각 자산 스키마에 선언하지 않으면 z.object가 침묵 strip → 엔진 미도달(⑫).
 */
const stockPremiumFields = {
  isMaxShareholder: z.boolean().optional(),
  companySize: z.enum(["small", "medium", "large"]).optional(),
  // §63③ 최대주주등 100분의 50 초과 보유 — 평가기준일 2000.1.1.~2019.12.31.에만 가산율이 갈린다(3-state, 기본값 없음)
  isMaxShareholderOver50: z.boolean().optional(),
  // §53⑧ 배제사유 — 공용 코드. 레거시(art53_8_*·smb_med)는 preprocess로 매핑(저장값 호환).
  premiumExclusionReason: z
    .preprocess(
      (v) => (typeof v === "string" ? migrateListedPremiumReason(v) : v),
      z.enum([
        "none",
        "continuous_loss_3y",
        "all_sold_within_6m",
        "calc_gift_profit",
        "subsidiary_other_max",
        "all_negative_op_income_3y",
        "liquidation_confirmed",
        "not_max_after_succession",
        "deemed_gift_nominee",
        "small_medium_enterprise",
      ]),
    )
    .optional(),
  // §53⑧2호 전부매각 보조입력 (⑫ Zod 입력객체)
  section53_8_2: z
    .object({
      allSharesSold: z.boolean(),
      meetsArticle49_1_1: z.boolean(),
      saleContractDate: z.union([z.string(), z.date()]),
      transferType: z.enum(["inheritance", "gift"]),
    })
    .optional(),
};

export const listedStockItemSchema = baseItemSchema.extend({
  category: z.literal("listed_stock"),
  listedStockAvgPrice: z
    .number()
    .positive({ message: "전후 2개월 종가 평균가는 0보다 커야 합니다." }),
  listedStockShares: z
    .number()
    .int()
    .positive({ message: "보유 주식 수는 1 이상이어야 합니다." }),
  // H-6 ⑫ — EstateItem.listedStockCode 보존 (inheritance-asset-category.ts §63 분류 분기)
  listedStockCode: z.string().optional(),
  // §63②3호 (PR-L3): 상장법인 증자 신주(미상장) — discriminatedUnion strip 방지 (C-D)
  isCapitalIncreaseUnlistedShare: z.boolean().optional(),
  dividendBaseDateSameAsListed: z.boolean().optional(),
  // H-2 UI 선택 상태 단일 진실 — 라디오 value·패널 게이트 출처 (⑨⑩⑫ strip 방지)
  unlistedShareMode: z.enum(["none", "capital_increase", "merger"]).optional(),

  // ============================================================
  // 평가조서(갑·을) 재현 — 13 입력 + 1 캐시
  // Plan: docs/00-pm/listed-stock-besshi-form-replica.plan.md (PR-LS-01~)
  // ⑫ silent strip 방지 — discriminatedUnion strip 방지
  // ============================================================
  companyName: z.string().optional(),
  representative: z.string().optional(),
  companyAddress: z.string().optional(),
  stockClass: z.enum(["common", "preferred"]).optional(),
  listingDate: z.union([z.string(), z.date()]).optional(),
  capitalIncreaseDate: z.union([z.string(), z.date()]).optional(),
  mergerDate: z.union([z.string(), z.date()]).optional(),

  // §63③ 최대주주 할증 — 비상장 간편평가(V1)와 같은 item 수준 키 (U-26)
  ...stockPremiumFields,

  // §63②3호 미상장 신주 — 갑지 ⑪⑬
  priorDividendRate: z.number().nonnegative().optional(),
  faceValuePerShare: z.number().nonnegative().optional(),
  dividendBaseDate: z.union([z.string(), z.date()]).optional(),
  // 시행규칙 §18② 배당차액 일수 기산점 — ⚠️ 미선언 시 z.object가 침묵 strip(⑫)
  dividendFiscalYearStartDate: z.union([z.string(), z.date()]).optional(),

  // 자동조회 4그룹 캐시 — channel-fill 전용 (sourcing은 키움 응답)
  listedStockDailyGroupsInput: z
    .object({
      beforeM1: z.array(z.any()),
      beforeM2: z.array(z.any()),
      afterM1: z.array(z.any()),
      afterM2: z.array(z.any()),
      beforeSubtotal: z.number(),
      afterSubtotal: z.number(),
      tradingDays: z.number(),
      closingSum: z.number(),
      closingAverage: z.number(),
    })
    .optional(),

  // 상증령 §52의2 anchor 보정 echo (이미지 13)
  resolvedValuationAnchor: z.string().optional(),
  valuationAnchorShifted: z.boolean().optional(),
  valuationAnchorShiftReason: z.string().optional(),
  valuationPeriodStart: z.string().optional(),
  valuationPeriodEnd: z.string().optional(),

  // 상증령 §52의2③ 매매거래정지·관리종목 선언 — ⚠️ 미선언 시 z.object가 침묵 strip(⑫)
  listedStockTradingRestriction: z.boolean().optional(),
  listedStockTradingRestrictionKind: z.enum(["exchange_standard", "normal_trading_exception"]).optional(),
}).superRefine((item, ctx) => {
  // §63②3호 신주 — 배당차액 입력(액면·배당률·사업연도개시일·배당기산일) 누락·모순. ⑧ validateListedStockBesshi와 같은 술어
  if (item.isCapitalIncreaseUnlistedShare) {
    const diff = calcDividendDifferenceSection18_2(item);
    if (!diff.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [diff.field], message: diff.error });
  }
  // 상증령 §52의2③ — ⑧ listedStockPremiumError와 같은 술어(토글 OFF면 kind 무시)
  const restriction = listedStockTradingRestrictionIssue({ ...item, category: "listed_stock" });
  if (restriction) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [restriction.field], message: restriction.message });
  }
  // U-04 — 「9호 + 대기업」 차단 (⑧ validateListedStockBesshi와 같은 술어 — 증여·직접 API는 여기서 400)
  if (isSmeReasonWithLargeSize(item)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["premiumExclusionReason"],
      message: SME_REASON_LARGE_SIZE_MESSAGE,
    });
  }
});

export const unlistedStockItemSchema = baseItemSchema.extend({
  category: z.literal("unlisted_stock"),
  // legacy 입력 모드 (기존 호환). V2 입력 시 미사용 가능
  unlistedStockData: unlistedStockDataSchema.optional(),
  // V2 입력 모드 (별지 부표3 완전 재현)
  unlistedStockValuationV2: unlistedStockValuationV2Schema.optional(),
  /**
   * 간편(simple)/정식(formal) 평가 모드 명시 (선택).
   * ⚠️ 누락 시 z.object 침묵 strip → 서버 resolveUnlistedDisplayMode가 default 판정에 의존.
   *    V1+V2 객체 공존 시 라우팅 오판 위험 → 엔진 도달 위해 스키마 선언 (14지점 ⑫).
   */
  unlistedValuationMode: z.enum(["simple", "formal"]).optional(),
  // §63③ 최대주주 할증 — 간편평가(V1)에서만 엔진이 읽는다 (정식평가는 V2 안의 같은 키 · U-26)
  ...stockPremiumFields,
}).superRefine((item, ctx) => {
  // V1·V2 둘 중 하나는 필수
  if (!item.unlistedStockData && !item.unlistedStockValuationV2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["unlistedStockData"],
      message: "비상장주식은 legacy 입력 또는 V2 입력 중 하나는 필수입니다.",
    });
  }
  // 정식평가(V2) + 시가류 동시 입력 — 엔진은 V2만 본다(화면으로는 못 만드는 조합 · API 전용 차단)
  const mvConflict = formalV2MarketFieldConflict(item as unknown as EstateItem);
  if (mvConflict) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [mvConflict], message: FORMAL_V2_MARKET_FIELD_MESSAGE });
  }
  // U-26 — 간편평가 §63③ 할증 입력 (⑧ unlistedSimplePremiumError와 같은 술어·모드 판정)
  if (resolveUnlistedDisplayMode(item as unknown as EstateItem) === "simple") {
    // 기업 규모 필수·연혁 입력(1997 전·당시 없던 사유·50% 초과)은 평가기준일이 필요해 루트 refine(`refineStockPremiumEra`)이 본다
    if (isSmeReasonWithLargeSize(item)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["premiumExclusionReason"],
        message: SME_REASON_LARGE_SIZE_MESSAGE,
      });
    }
  }
});

export const cashItemSchema = baseItemSchema.extend({
  category: z.literal("cash"),
  marketValue: z.number().nonnegative({ message: "현금 금액은 0 이상이어야 합니다." }),
});

export const financialItemSchema = baseItemSchema.extend({
  category: z.literal("financial"),
  // 잔액평가 모드(balance): 잔액 직접 입력
  marketValue: z.number().nonnegative().optional(),
  // §63④ 정밀평가 공통 필드
  savingsValuationMode: z.enum(["balance", "auto", "manual"]).optional(),
  savingsPrincipal: z.number().nonnegative().optional(),
  // auto 전용
  savingsAnnualRate: z.number().min(0).max(100).optional(),
  savingsStartDate: z.union([z.string(), z.date()]).optional(),
  savingsWithholdingRate: z.number().min(0).max(100).optional(),
  savingsIncludeLocalTax: z.boolean().optional(),
  // 주입 필드 (injectSavingsAccrualIfAuto 또는 manual 직접 입력) — ⑫ silent strip 방지
  savingsAccruedInterest: z.number().nonnegative().optional(),
  savingsWithholdingTax: z.number().nonnegative().optional(),
  // 집합투자증권 (상증령 §58③) — 기준가격 × 좌수
  financialKind: z.enum(["deposit", "collective_investment"]).optional(),
  fundPriceBasis: z.enum(["base_price", "redemption_price", "prior_base_price"]).optional(),
  fundBasePrice: z.number().nonnegative().optional(),
  fundPriceUnitShares: z.union([z.literal(1), z.literal(1000)]).optional(),
  fundUnits: z.number().nonnegative().optional(),
}).superRefine((v, ctx) => {
  // 집합투자증권 — 기준가격·단위·좌수 필수(빠지면 평가액 0). ⑧ `validateFinancialSavingsFields`와 같은 조건.
  if (v.financialKind === "collective_investment") {
    if (!((v.fundBasePrice ?? 0) > 0))
      ctx.addIssue({ code: "custom", path: ["fundBasePrice"], message: "집합투자증권은 기준가격이 필요합니다" });
    if (v.fundPriceUnitShares == null)
      ctx.addIssue({ code: "custom", path: ["fundPriceUnitShares"], message: "기준가격이 1좌당인지 1,000좌당인지 선택하세요" });
    if (!((v.fundUnits ?? 0) > 0))
      ctx.addIssue({ code: "custom", path: ["fundUnits"], message: "집합투자증권은 보유 좌수가 필요합니다" });
    return; // §63④ 필드는 쓰지 않는다
  }
  // §63④ 정밀평가 — 예입원금·예입일(auto) 필수. ⑧ `validateFinancialSavingsFields`와 같은 조건.
  // 비우면 재산가액이 조용히 0(auto)·이자만(manual)이 됐다(2026-09-30).
  const mode = v.savingsValuationMode ?? "balance";
  if ((mode === "auto" || mode === "manual") && !((v.savingsPrincipal ?? 0) > 0))
    ctx.addIssue({ code: "custom", path: ["savingsPrincipal"], message: "§63④ 정밀평가는 예입원금이 필요합니다" });
  if (mode === "auto" && !v.savingsStartDate)
    ctx.addIssue({ code: "custom", path: ["savingsStartDate"], message: "§63④ 자동 계산은 예입일(최초 납입일)이 필요합니다" });
});

export const depositItemSchema = baseItemSchema.extend({
  category: z.literal("deposit"),
  leaseDeposit: z.number().positive({ message: "임대보증금은 0보다 커야 합니다." }),
});

export const otherItemSchema = baseItemSchema.extend({
  category: z.literal("other"),
});

/** 가상화폐(가상자산) (상증법 §65②·상증령 §60②) — 전·후 각 1개월 일평균가액의 평균액 × 수량 */
export const cryptoAssetItemSchema = baseItemSchema
  .extend({
    category: z.literal("crypto_asset"),
    cryptoValuationMode: z.enum(["direct", "timeseries"]).optional(),
    cryptoQuantity: z.number().nonnegative().optional(),
    cryptoUnitPrice: z.number().nonnegative().optional(),
    // ⑫ silent strip 방지 — number[] 배열 (Map 금지)
    cryptoDailyPrices: z.array(z.number().nonnegative()).optional(),
    cryptoIsListedProvider: z.boolean().optional(),
    cryptoUnitPriceComputed: z.number().nonnegative().optional(),
  })
  .superRefine((item, ctx) => {
    const mode = item.cryptoValuationMode ?? "direct";
    if (!item.cryptoQuantity || item.cryptoQuantity <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cryptoQuantity"],
        message: "보유 수량을 입력하세요.",
      });
    }
    if (mode === "direct") {
      if (!item.cryptoUnitPrice || item.cryptoUnitPrice <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cryptoUnitPrice"],
          message: "1코인당 평가단가를 입력하세요.",
        });
      }
    } else {
      // timeseries — 일평균가액 시계열 1건 이상 필수 (빈 배열 차단, 자동 안분 fallback 금지)
      if (!item.cryptoDailyPrices || item.cryptoDailyPrices.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cryptoDailyPrices"],
          message: "거래일별 일평균가액을 1건 이상 입력하세요.",
        });
      } else if (item.cryptoDailyPrices.some((p) => !(p > 0))) {
        // 0원·빈 행이 단순평균에 포함되면 평가단가 과소산정 → 차단
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cryptoDailyPrices"],
          message: "각 거래일의 일평균가액은 0보다 커야 합니다.",
        });
      }
    }
  });

/** 지상권 (상증법 §61③·상증령 §51·상증규 §16) — 토지가액×2% 연수입 10% 현가환산 */
export const superficiesItemSchema = baseItemSchema
  .extend({
    category: z.literal("superficies"),
    superficiesLandStandardPrice: z.number().positive({ message: "지상권 설정 토지의 개별공시지가를 입력하세요." }),
    superficiesLandArea: z.number().positive({ message: "지상권 설정 토지의 면적을 입력하세요." }),
    // 미약정이 기본(토글 OFF=undefined) — 엔진 !!superficiesAgreed로 false 처리
    superficiesAgreed: z.boolean().optional(),
    superficiesStructureType: z.enum(["solid_building", "other_building", "non_building", "unspecified"]),
    superficiesAgreedYears: z.number().positive().optional(),
    superficiesSetDate: z.union([z.string(), z.date()]),
    superficiesRemainingYearsOverride: z.number().int().positive().optional(),
    // 합성 잔존연수 (lib/calc buildInput/buildGiftTaxInput에서 주입) — ⑫ silent strip 방지
    superficiesRemainingYears: z.number().int().nonnegative().optional(),
  })
  .superRefine((item, ctx) => {
    // 약정 시 약정 존속기간 필수
    if (item.superficiesAgreed && !(item.superficiesAgreedYears && item.superficiesAgreedYears > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["superficiesAgreedYears"],
        message: "존속기간 약정 시 약정 존속기간(년)을 입력하세요.",
      });
    }
  });

/** 무체재산권 (상증법 §64·상증령 §59⑤·상증규 §19) — 정기금 10% 현가환산·20년 한도 */
export const intangibleIpItemSchema = baseItemSchema
  .extend({
    category: z.literal("intangible_ip"),
    intangibleIpType: z.enum(["patent", "utility_model", "trademark", "design", "copyright"]),
    intangibleIncomeMode: z.enum(["fixed", "fixed_yearly", "avg3y", "appraisal"]),
    intangibleAnnualIncome: z.number().positive().optional(),
    // fixed_yearly: 연도별 수입금액(인덱스=n-1, null=미입력). 선언을 빼면 Zod가 조용히 제거한다(⑫ strip)
    intangibleYearlyIncomes: z.array(z.number().nullable()).max(20).optional(),
    intangiblePrior3yIncomeTotal: z.number().positive().optional(),
    intangiblePrior3yYears: z.number().int().min(1).max(3).optional(),
    intangibleAppraisedValue: z.number().positive().optional(),
    intangibleOriginDate: z.union([z.string(), z.date()]).optional(),
    intangibleAuthorDeathDate: z.union([z.string(), z.date()]).optional(),
    intangibleAcquisitionCost: z.number().positive().optional(),
    intangibleRemainingYearsOverride: z.number().int().positive().max(20).optional(),
    // 합성 잔존연수 (lib/calc inject) — ⑫ silent strip 방지
    intangibleRemainingYears: z.number().int().nonnegative().max(20).optional(),
  })
  .superRefine((item, ctx) => {
    // 수입모드별 필수 필드
    if (item.intangibleIncomeMode === "fixed" && !(item.intangibleAnnualIncome && item.intangibleAnnualIncome > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangibleAnnualIncome"], message: "미래 각 연도 수입금액을 입력하세요." });
    }
    if (item.intangibleIncomeMode === "fixed_yearly") {
      // 길이 = 잔존연수(lib/calc inject 합성값) — ⑧과 같은 엔진 코어 판정
      const yearlyIssue = intangibleYearlyIncomesIssue(item.intangibleYearlyIncomes, item.intangibleRemainingYears ?? 0);
      if (yearlyIssue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangibleYearlyIncomes"], message: yearlyIssue });
    }
    if (item.intangibleIncomeMode === "avg3y") {
      if (!(item.intangiblePrior3yIncomeTotal && item.intangiblePrior3yIncomeTotal > 0))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangiblePrior3yIncomeTotal"], message: "직전 3년 수입금액 합계를 입력하세요." });
      if (!(item.intangiblePrior3yYears && item.intangiblePrior3yYears >= 1))
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangiblePrior3yYears"], message: "직전 수입금액의 실제 연수(1~3)를 입력하세요." });
    }
    if (item.intangibleIncomeMode === "appraisal" && !(item.intangibleAppraisedValue && item.intangibleAppraisedValue > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangibleAppraisedValue"], message: "감정가액을 입력하세요." });
    }
    // 권리종류별 기산일 필수 (appraisal 모드·override 시 면제 — 존속기간 무관)
    if (item.intangibleIncomeMode !== "appraisal" && item.intangibleRemainingYearsOverride == null) {
      if (item.intangibleIpType === "copyright") {
        if (!item.intangibleAuthorDeathDate)
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangibleAuthorDeathDate"], message: "저작자 사망일을 입력하세요." });
      } else if (!item.intangibleOriginDate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["intangibleOriginDate"], message: "출원일(또는 설정등록일)을 입력하세요." });
      }
    }
  });

/** 채권 (대여금·외상매출금·받을어음·정리채권) — 상증령 §58②·상증칙 §18의2② */
export const receivableItemSchema = baseItemSchema
  .extend({
    category: z.literal("receivable"),
    receivableKind: z.enum(["loan", "trade", "note", "reorg", "other"]).optional(),
    receivableMode: z.enum(["simple", "discounted"]).optional(),
    receivablePrincipal: z.number().nonnegative().optional(),
    receivableAccruedInterest: z.number().nonnegative().optional(),
    receivableUncollectible: z.number().nonnegative().optional(),
    receivableUncollectibleReason: z.string().optional(),
    // ⑫ silent strip 방지 — discounted 현가할인 스케줄·할인율·평가기준일 주입
    receivableSchedule: z
      .array(
        z.object({
          recoverDate: z.union([z.string(), z.date()]),
          amount: z.number().nonnegative(),
        }),
      )
      .optional(),
    receivableDiscountRateOverride: z
      .object({ numer: z.number(), denom: z.number() })
      .optional(),
    receivableTermUndetermined: z.boolean().optional(),
    receivableValuationDate: z.union([z.string(), z.date()]).optional(),
  })
  .superRefine((item, ctx) => {
    // 시기(2001.1.1.·2004.1.1.)·입회금 5년 간주 — ⑧과 같은 leaf
    const vd = item.receivableValuationDate;
    const issue = receivableIssue(
      item as EstateItem,
      vd instanceof Date ? vd.toISOString() : vd,
    );
    if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [issue.field], message: issue.message });
    if (item.receivableMode === "discounted" && item.receivableTermUndetermined !== true) {
      const rows = item.receivableSchedule ?? [];
      if (rows.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["receivableSchedule"],
          message: "연도별 회수 스케줄을 1건 이상 입력하세요.",
        });
      }
      rows.forEach((r, i) => {
        if (!(r.amount > 0)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["receivableSchedule", i, "amount"], message: "회수금액을 입력하세요." });
        }
        if (!r.recoverDate) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["receivableSchedule", i, "recoverDate"], message: "회수일을 입력하세요." });
        }
      });
    } else if (item.receivableMode !== "discounted") {
      if (!((item.receivablePrincipal ?? 0) > 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["receivablePrincipal"],
          message: "원본(원금) 가액을 입력하세요.",
        });
      }
      if ((item.receivableUncollectible ?? 0) > (item.receivablePrincipal ?? 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["receivableUncollectible"],
          message: "회수불가능 차감액이 원본을 초과할 수 없습니다.",
        });
      }
    }
  });

export const convertibleBondItemSchema = baseItemSchema
  .extend({
    category: z.literal("convertible_bond"),
    // ⑫ silent strip 방지 — cb* 전필드 등재
    cbSecurityType: z
      .enum(["convertible_bond", "bond_with_warrant", "warrant_certificate", "preemptive_right"])
      .optional(),
    cbTradedOnExchange: z.boolean().optional(),
    cbExchange2mAvg: z.number().nonnegative().optional(),
    cbExchangeLatestPrice: z.number().nonnegative().optional(),
    cbHasTradeRecord: z.boolean().optional(),
    cbExchangeSubMode: z.enum(["purchase", "disposal"]).optional(),
    cbPurchasePrice: z.number().nonnegative().optional(),
    cbAccruedInterestToBase: z.number().nonnegative().optional(),
    cbDisposalExpected: z.number().nonnegative().optional(),
    cbExpertAppraisalUsed: z.boolean().optional(),
    cbExpertAppraisals: z.array(z.number().nonnegative()).optional(),
    cbConvertible: z.boolean().optional(),
    cbPrincipal: z.number().nonnegative().optional(),
    cbHasRedemptionPremium: z.boolean().optional(),
    cbRedemptionPremium: z.number().nonnegative().optional(),
    cbCouponRate: z.number().nonnegative().optional(),
    cbIssueRate: z.number().nonnegative().optional(),
    cbMaturityYears: z.number().nonnegative().optional(),
    cbInterestBaseDate: z.union([z.string(), z.date()]).optional(),
    cbAccruedInterestOverride: z.number().nonnegative().optional(),
    cbConvertibleShareValue: z.number().nonnegative().optional(),
    cbDividendDifferenceOverride: z.number().nonnegative().optional(),
    cbFaceValuePerShare: z.number().nonnegative().optional(),
    cbPriorDividendRate: z.number().nonnegative().optional(),
    cbShareCount: z.number().nonnegative().optional(),
    cbDividendBaseDate: z.union([z.string(), z.date()]).optional(),
    cbSubscriptionPrice: z.number().nonnegative().optional(),
    cbExRightsPriorPrice: z.number().nonnegative().optional(),
    cbExRightsPostPrice: z.number().nonnegative().optional(),
    cbValuationDate: z.union([z.string(), z.date()]).optional(),
  })
  .superRefine((item, ctx) => {
    const need = (cond: boolean, path: string, message: string) => {
      if (!cond) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    };
    // 거래소 거래 + 신주인수권증서 — UI가 노출하는 칸은 「전체 거래일 종가평균」 하나뿐인데
    // 종전에는 «거래소 분기가 이 종류를 제외»하고, 이어지는 비거래소 분기도 isPreemptive면
    // 원금·만기년수를 건너뛰고 cbConvertible(이 조합에서 렌더 안 됨 → false)만 봐서
    // **필수 검증이 하나도 실행되지 않았다**. 비워둔 채 계산하면 엔진이 `?? 0`으로 받아
    // 그 자산 평가액이 0원이 되고, 카드에 미리보기가 없어 알아챌 수도 없다. (IG-044)
    // §58의2② 단서 — 둘 이상의 자가 평가한 금액의 평균액. 거래소 거래 전환사채등(①)이 아니면 산식 칸 대신 이것만 요구
    const isTradedBond = item.cbTradedOnExchange && item.cbSecurityType !== "preemptive_right";
    if (item.cbExpertAppraisalUsed && !isTradedBond) {
      const list = item.cbExpertAppraisals ?? [];
      need(
        list.length >= 2 && list.every((a) => a > 0),
        "cbExpertAppraisals",
        "둘 이상의 자가 평가한 금액을 모두 입력하세요(빈 칸은 삭제).",
      );
      return;
    }
    if (item.cbTradedOnExchange && item.cbSecurityType === "preemptive_right") {
      need(
        (item.cbExchange2mAvg ?? 0) > 0,
        "cbExchange2mAvg",
        "전체 거래일 종가평균을 입력하세요.",
      );
      return;
    }
    if (item.cbTradedOnExchange && item.cbSecurityType !== "preemptive_right") {
      // A. 거래소
      if (item.cbHasTradeRecord) {
        need((item.cbExchange2mAvg ?? 0) > 0, "cbExchange2mAvg", "2개월 종가평균을 입력하세요.");
        need((item.cbExchangeLatestPrice ?? 0) > 0, "cbExchangeLatestPrice", "최근일 최종시세를 입력하세요.");
      } else if (item.cbExchangeSubMode === "disposal") {
        need((item.cbDisposalExpected ?? 0) > 0, "cbDisposalExpected", "처분예상금액을 입력하세요.");
      } else {
        need((item.cbPurchasePrice ?? 0) > 0, "cbPurchasePrice", "매입가액을 입력하세요.");
      }
      return;
    }
    // B. 비거래소
    const isWarrantCert = item.cbSecurityType === "warrant_certificate";
    const isPreemptive = item.cbSecurityType === "preemptive_right";
    if (!isPreemptive) {
      need((item.cbPrincipal ?? 0) > 0, "cbPrincipal", "원금(액면총액)을 입력하세요.");
      // 표시 액면이자율: 0%(무이표) 유효 → 미입력=0 취급, 별도 차단 없음
      need((item.cbMaturityYears ?? 0) > 0, "cbMaturityYears", "만기년수를 입력하세요.");
      if (item.cbHasRedemptionPremium) {
        need((item.cbRedemptionPremium ?? 0) > 0, "cbRedemptionPremium", "상환할증금을 입력하세요.");
        need((item.cbIssueRate ?? 0) > 0, "cbIssueRate", "유효이자율(R)을 입력하세요.");
      }
    }
    // 전환 토글과 그 하위 2칸은 UI에서 `{!traded && …}` 블록 안에만 있다
    // (EstateBodyConvertibleBond). 위 조기반환은 `cbSecurityType !== "preemptive_right"`
    // 조건이 붙어 있어, 신주인수권증서 + 거래소 ON이면 여기까지 내려와 «화면에 없는 칸»을
    // 요구했다. 엔진은 그 조합에서 종가평균만 쓰고 cbConvertible을 아예 읽지 않는다
    // (property-valuation-convertible-bond.ts 라목1) — 차단만이 문제였다. (IG-119)
    if (item.cbConvertible && !item.cbTradedOnExchange) {
      if (isPreemptive) {
        need((item.cbExRightsPriorPrice ?? 0) > 0, "cbExRightsPriorPrice", "권리락 전 주식가액을 입력하세요.");
        need((item.cbSubscriptionPrice ?? 0) > 0, "cbSubscriptionPrice", "신주인수가액을 입력하세요.");
      } else {
        need((item.cbConvertibleShareValue ?? 0) > 0, "cbConvertibleShareValue", "전환·인수가능 주식가액을 입력하세요.");
        if (isWarrantCert || item.cbSecurityType === "bond_with_warrant") {
          need((item.cbSubscriptionPrice ?? 0) > 0, "cbSubscriptionPrice", "신주인수가액을 입력하세요.");
        }
      }
    }
  });

/** 신탁수익권 (상증법 §65①·상증령 §61) */
export const trustBenefitItemSchema = baseItemSchema
  .extend({
    category: z.literal("trust_benefit"),
    trustBeneficiaryType: z.enum(["same", "diff_principal", "diff_income"]).optional(),
    trustAssets: z
      .array(z.object({ kind: z.string(), label: z.string().optional(), value: z.number().nonnegative() }))
      .optional(),
    trustYieldRateNumer: z.number().optional(),
    trustYieldRateDenom: z.number().optional(),
    trustWithholdingRateNumer: z.number().optional(),
    trustWithholdingRateDenom: z.number().optional(),
    trustIncomeMaturityDate: z.union([z.string(), z.date()]).optional(),
    trustFirstIncomeDate: z.union([z.string(), z.date()]).optional(),
    trustAnnuityType: z.enum(["finite", "perpetual", "lifetime"]).optional(),
    trustBeneficiaryGender: z.enum(["male", "female"]).optional(),
    trustBeneficiaryAge: z.number().optional(),
    trustRemainingYearsOverride: z.number().optional(),
    trustSurrenderValue: z.number().nonnegative().optional(),
    // ⑫ silent strip 방지 — 합성 주입 잔존연수
    trustRemainingYears: z.number().optional(),
    trustFirstIncomeYears: z.number().optional(),
    trustValuationDate: z.union([z.string(), z.date()]).optional(),
  })
  .superRefine((item, ctx) => {
    const principal = (item.trustAssets ?? []).reduce((s, a) => s + (a.value ?? 0), 0);
    if (!(principal > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["trustAssets"], message: "신탁재산 구성을 1건 이상 입력하세요." });
    }
    // 수익권 PV 분기(원본권·수익권) — 미입력=0 침묵 평가 차단(자동 fallback 금지 정책). ⑧과 같은 술어
    const sched = trustScheduleIssue(item as unknown as EstateItem);
    if (sched) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [sched.field], message: sched.message });
    if (item.trustBeneficiaryType === "diff_principal" || item.trustBeneficiaryType === "diff_income") {
      if (item.trustYieldRateNumer != null && !(item.trustYieldRateNumer > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["trustYieldRateNumer"], message: "연수익률을 입력하세요(확정 선택 시). 미확정은 토글 OFF." });
      }
    }
  });

/** 정기금받을권리 (상증법 §65①·상증령 §62) */
export const periodicPaymentItemSchema = baseItemSchema
  .extend({
    category: z.literal("periodic_payment"),
    periodicAnnuityType: z.enum(["finite", "perpetual", "lifetime"]).optional(),
    periodicAnnualAmount: z.number().nonnegative().optional(),
    periodicMaturityDate: z.union([z.string(), z.date()]).optional(),
    periodicBeneficiaryGender: z.enum(["male", "female"]).optional(),
    periodicBeneficiaryAge: z.number().optional(),
    periodicRemainingYearsOverride: z.number().optional(),
    periodicSurrenderValue: z.number().nonnegative().optional(),
    periodicRemainingYears: z.number().optional(),
    // ⑫ silent strip 방지 — 매월 수령(재산-313)·평가기준일 주입(이자율·일시금 단서·종신 연수 시기 판정)
    periodicPaymentFrequency: z.enum(["annual", "monthly"]).optional(),
    periodicValuationDate: z.union([z.string(), z.date()]).optional(),
  })
  .superRefine((item, ctx) => {
    // 시기(2004.1.1.·2011.1.1.)·필수 입력(미입력=0 침묵 평가 차단) — ⑧과 같은 leaf
    const vd = item.periodicValuationDate;
    const issue = periodicIssue(item as EstateItem, vd instanceof Date ? vd.toISOString() : vd);
    if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [issue.field], message: issue.message });
  });

/** 자산 항목 discriminatedUnion 스키마 */
export const estateItemSchema = z
  .discriminatedUnion("category", [
    landItemSchema,
    apartmentItemSchema,
    buildingItemSchema,
    listedStockItemSchema,
    unlistedStockItemSchema,
    cashItemSchema,
    financialItemSchema,
    depositItemSchema,
    superficiesItemSchema,
    intangibleIpItemSchema,
    receivableItemSchema,
    convertibleBondItemSchema,
    trustBenefitItemSchema,
    periodicPaymentItemSchema,
    cryptoAssetItemSchema,
    otherItemSchema,
  ])
  // v4.1.1 Phase 5 D11/디자인 §5 — 카테고리별 좌표 입력 정책 (영농 §16②1호나)
  .superRefine((item, ctx) => {
    // §61⑤ 미임대(공실) 부분 — ⑧ `validateVacancyPortion`과 같은 leaf (비우면 미임대분 0)
    refineVacancyPortion(item, ctx);
    // 무관 카테고리 + 좌표 입력 → 차단
    const COORD_INCOMPATIBLE = ["listed_stock", "unlisted_stock", "cash", "financial", "deposit", "superficies", "intangible_ip", "receivable", "convertible_bond", "trust_benefit", "periodic_payment", "crypto_asset", "other"];
    if (COORD_INCOMPATIBLE.includes(item.category)) {
      if (item.estateLatLng !== undefined || item.estateSigunguCode !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["estateLatLng"],
          message: `${item.category} 카테고리는 §16②1호나 거주지 OR 대상이 아니므로 좌표·시·군·구 코드 입력 불가`,
        });
      }
      if (item.fishingAnchorLatLng !== undefined || item.fishingAnchorSigunguCode !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fishingAnchorLatLng"],
          message: `${item.category} 카테고리는 어선·어업권 분기 대상이 아니므로 선적지 좌표·코드 입력 불가`,
        });
      }
    }
    // fishing_* (fishing_vessel·fishing_right) — fishingAnchor 사용. estateLatLng/estateSigunguCode 차단
    const isFishing = item.farmingCategory === "fishing_vessel" || item.farmingCategory === "fishing_right";
    if (isFishing && (item.estateLatLng !== undefined || item.estateSigunguCode !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["estateLatLng"],
        message: "어선·어업권은 estateLatLng/estateSigunguCode 대신 fishingAnchorLatLng/fishingAnchorSigunguCode를 사용",
      });
    }
    // 농지·초지·산림지가 아닌 카테고리에 fishingAnchor 입력 → 차단
    const isLandBased = item.farmingCategory === "farmland" || item.farmingCategory === "pasture" || item.farmingCategory === "forest_land";
    if (isLandBased && (item.fishingAnchorLatLng !== undefined || item.fishingAnchorSigunguCode !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fishingAnchorLatLng"],
        message: "농지·초지·산림지는 estateLatLng/estateSigunguCode를 사용 — fishingAnchor 차단",
      });
    }
  });

export type EstateItemInput = z.infer<typeof estateItemSchema>;
