/**
 * 주식 양도세 폼 normalize — sessionStorage 마이그레이션 호환 (③ 동기화 지점).
 *
 * [GAP-4] calc-wizard-stock-store.ts 800줄 정책 분리.
 * normalize/factory/lot sanitizer 함수를 본 파일에 격리하여 main store 모듈을 슬림화.
 *
 * 3중 패턴 source of truth:
 *   factory default = normalize 빈문자 처리 = UI 명시값
 */

import { isGiftLikeEstimationBlocked } from "@/lib/tax-engine/stock-transfer/gift-acquisition-163-9";
import { FORM_ACQUISITION_CAUSES } from "@/lib/calc/stock-acquisition-cause";
import { isBonusTaxedEstimationBlocked } from "@/lib/calc/stock-acquisition-cause";
import { isPreDeemedPurchaseForm } from "@/lib/calc/stock-transfer-section94-4-form";
import { isBookLostAtAcquisitionForm } from "@/lib/calc/stock-transfer-section94-4-form";
import { usesAcqMonthlyAvg } from "@/lib/calc/stock-acquisition-std-mode";
import {
  type AcquisitionStdMode,
  deriveAcquisitionStdMode,
  type StockTransferFormData,
  type AcquisitionLotForm,
  type TransferLotForm,
  type SpecificMatchingForm,
  createInitialStockFormData,
} from "./calc-wizard-stock-store";
import { normalizeExitTaxFormExtras, normalizeExitTaxHoldings } from "./calc-wizard-stock-normalize-exit";
import { normalizeStockRelatedPartyFields } from "./calc-wizard-stock-related-party";
import { normalizeStockFacilitySlice } from "./calc-wizard-stock-facility";
import { normalizeStockSplitAcqFields } from "./calc-wizard-stock-split-acq";
import { TAXED_GIFT_PROVISIONS } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { TAXED_GIFT_DIRECTIONS } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { TAXED_GIFT_DEFAULT_DIRECTION } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";

// ============================================================
// normalize — sessionStorage 마이그레이션 호환 (③ 동기화 지점)
// ============================================================

/** `acquisitionStdMode` 유효값 — enumField가 keyof를 요구해 별도로 둔다. */
const STD_MODES: readonly AcquisitionStdMode[] = [
  "monthly_avg",
  "halt_acquisition",
  "post_listing",
  "halt_transfer",
  "halt_transfer_only",
];

const NET_ASSET_ONLY_REASONS = [
  "liquidation_or_owner_death",
  "no_business_or_short_or_closed",
  "consecutive_loss_3y",
  "stock_holding_company",
  "remaining_term_under_3y",
  "",
] as const;

export function normalizeStockFormData(raw: unknown): StockTransferFormData {
  const d = (raw ?? {}) as Record<string, unknown>;
  const defaults = createInitialStockFormData();

  // boolean 필드 (3중 패턴 — undefined → 명시 default)
  const boolField = (key: keyof StockTransferFormData, def: boolean): boolean => {
    const v = d[key];
    if (typeof v === "boolean") return v;
    return def;
  };

  // 문자열 필드 (undefined → "")
  const strField = (key: keyof StockTransferFormData): string => {
    const v = d[key];
    if (typeof v === "string") return v;
    return "";
  };

  // enum 필드 (잘못된 값 → default)
  const enumField = <T extends string>(
    key: keyof StockTransferFormData,
    valid: readonly T[],
    def: T
  ): T => {
    const v = d[key];
    if (typeof v === "string" && (valid as readonly string[]).includes(v)) return v as T;
    return def;
  };

  /*
    ③ 산정 방식 — 저장된 폼이 **구 boolean 3개**일 수 있다(세션 복원·이력 재진입).
    `acquisitionStdMode`가 이미 있으면 그것을 쓰고, 없으면 구 boolean에서 역산한다.
    역산 순서는 엔진 if-체인을 따른다 — `deriveAcquisitionStdMode` 주석 참조.
  */
  const acquisitionStdMode: AcquisitionStdMode =
    typeof d.acquisitionStdMode === "string" &&
    STD_MODES.includes(d.acquisitionStdMode as AcquisitionStdMode)
      ? (d.acquisitionStdMode as AcquisitionStdMode)
      : deriveAcquisitionStdMode(d);

  /*
    `transferStdInputMode`는 **더 이상 축 전용이 아니다**.

    종전에는 이 축의 라디오·32셀 표가 「취득 후 상장」 ToggleCard children 안에만 있어,
    축 밖에서 `daily`가 남으면 되돌릴 UI가 없었다(F-10 dead-end). S3에서 «양도 당시
    기준시가» 블록을 4갈래 **위에 항상** 두었으므로 어느 모드에서도 되돌릴 수 있다.
    ⇒ 게이팅을 제거한다.
  */
  const transferStdInputMode = enumField(
    "transferStdInputMode",
    ["direct", "daily"],
    defaults.transferStdInputMode,
  );
  /*
    `acquisitionStdInputMode`는 「취득일 이전 1개월 종가평균」을 쓰는 방식 **전용**이다 —
    라디오가 그 카드(`usesAcqMonthlyAvg`) 안에만 있어,
    다른 방식에서 daily가 남으면 되돌릴 UI가 없다(F-10 dead-end와 같은 형태).
  */
  const acquisitionStdInputMode =
    usesAcqMonthlyAvg(acquisitionStdMode)
      ? enumField("acquisitionStdInputMode", ["direct", "daily"], defaults.acquisitionStdInputMode)
      : "direct";
  /*
    `listingStdInputMode`는 여전히 §165⑤ 전용이다 — 라디오가 그 방식의 전용 입력
    (`PostListingValuationCard`) 안에만 있다. 다른 모드에서 daily가 남으면 되돌릴 UI가 없다.
  */
  const listingStdInputMode =
    acquisitionStdMode === "post_listing"
      ? enumField("listingStdInputMode", ["direct", "daily"], defaults.listingStdInputMode)
      : "direct";

  /**
   * 영 §163⑨ 복원 마이그레이션 — 증여·상속받은 주식은 증여일·상속개시일 평가액이 실지거래가액이라
   * 수증자 측 추계 모드(환산·매매사례)를 쓸 수 없다(국심2007중1761). ⑧·⑫가 **같은 술어**로 막으므로
   * 저장된 폼이 그 조합이면 여기서 실가로 되돌린다 — 그대로 두면 Step 2 라디오가 disabled라
   * 사용자가 벗어날 수 없다(부동산 형제 `calc-wizard-asset-migrate.ts`의 같은 규약).
   *
   * 이월과세는 종전(Phase 3)에 수증자 모드가 **증여자 측 방식**을 겸했다 — 그 의미를 잃지 않도록
   * `donorAcquisitionMethod`가 저장돼 있지 않으면 종전 모드를 그쪽으로 옮긴다.
   */
  const normCause = enumField("acquisitionCause", FORM_ACQUISITION_CAUSES, defaults.acquisitionCause);
  const storedAcqMode = enumField("acquisitionMode", ["actual", "sale_case", "estimated"], defaults.acquisitionMode);
  // 환산 예외 신호(장부분실) — ⑧·⑫·엔진 B·⑤와 같은 판정(영 §163⑨ · 법 §99①4 후단)
  const bookLostAtAcquisition = isBookLostAtAcquisitionForm({
    marketType: enumField("marketType", ["kospi", "kosdaq", "konex", "unlisted", "other_asset", "foreign_stock", "exit_tax", ""], ""),
    acqFaceValueOnly: boolField("acqFaceValueOnly", false),
    acqFaceValuePerShare: strField("acqFaceValuePerShare"),
    acquisitionStdMode,
  });
  const giftEstimationBlocked = isGiftLikeEstimationBlocked(normCause, storedAcqMode, bookLostAtAcquisition);
  const storedDonorMethod = enumField<"" | StockTransferFormData["donorAcquisitionMethod"]>(
    "donorAcquisitionMethod",
    ["actual", "sale_case", "estimated", ""],
    "",
  );
  const donorAcquisitionMethod: StockTransferFormData["donorAcquisitionMethod"] =
    storedDonorMethod !== ""
      ? storedDonorMethod
      : giftEstimationBlocked && normCause === "carryover_gift" && storedAcqMode !== "actual"
        ? storedAcqMode
        : defaults.donorAcquisitionMethod;
  const acquisitionMode: StockTransferFormData["acquisitionMode"] = giftEstimationBlocked ? "actual" : storedAcqMode;

  const out: StockTransferFormData = {
    ...defaults, // foreign-stock 등 신규 필드 누락 시 default fallback (typecheck 가드)
    securityName: strField("securityName"),
    securityCode: strField("securityCode"),
    brokerage: strField("brokerage"),
    accountNumberMasked: strField("accountNumberMasked"),
    kiwoomTradingHalt: boolField("kiwoomTradingHalt", false),
    kiwoomLastFetchedAt: strField("kiwoomLastFetchedAt"),
    securityMetaFetchedAt: strField("securityMetaFetchedAt"),

    marketType: enumField("marketType", ["kospi", "kosdaq", "konex", "unlisted", "other_asset", "foreign_stock", "exit_tax", ""], ""),
    isMajorShareholder: boolField("isMajorShareholder", false),
    selfShareRatio: strField("selfShareRatio"),
    selfMarketCap: strField("selfMarketCap"),
    isLargestShareholderGroup: boolField("isLargestShareholderGroup", defaults.isLargestShareholderGroup),
    combinedShareRatio: strField("combinedShareRatio"),
    combinedMarketCap: strField("combinedMarketCap"),
    priorYearEndDate: strField("priorYearEndDate"),
    selfShareRatioMode: enumField("selfShareRatioMode", ["direct", "shares"], defaults.selfShareRatioMode),
    selfOwnedShares: strField("selfOwnedShares"),
    combinedShareRatioMode: enumField("combinedShareRatioMode", ["direct", "shares"], defaults.combinedShareRatioMode),
    combinedOwnedShares: strField("combinedOwnedShares"),
    isQualifyingBlockShareholder: boolField("isQualifyingBlockShareholder", false),
    isHeavyRealEstateForRate: boolField("isHeavyRealEstateForRate", false),
    isHeavyRealEstateForValuation: boolField("isHeavyRealEstateForValuation", false),
    isSmallMediumEnterprise: boolField("isSmallMediumEnterprise", false),
    isMidsizeEnterprise: boolField("isMidsizeEnterprise", false),
    isVentureCompany: boolField("isVentureCompany", defaults.isVentureCompany),
    isKOTCTrading: boolField("isKOTCTrading", defaults.isKOTCTrading),
    // 마이그레이션: undefined → true (기존 sessionStorage 호환 — silent 비과세 동작 유지)
    isOnMarketTransaction: boolField("isOnMarketTransaction", defaults.isOnMarketTransaction),
    // 옛 저장 자료에는 칸이 없다 → false(종전과 같은 과세)
    isComprehensiveShareExchange: boolField("isComprehensiveShareExchange", false),
    // F-15·F-16 (2026-05-19) 자동 가산 — undefined → "0" 마이그레이션
    lentSharesCount: strField("lentSharesCount") || defaults.lentSharesCount,
    pefIndirectSharesCount: strField("pefIndirectSharesCount") || defaults.pefIndirectSharesCount,
    // F-09/F-10/F-14/F-23 (2026-05-19) 판정 기준일 override
    judgmentDateOverride: strField("judgmentDateOverride"),
    judgmentBasis: enumField(
      "judgmentBasis",
      ["default", "merger", "split", "split_new_entity", "incorporation"],
      defaults.judgmentBasis,
    ),
    acquisitionDate: strField("acquisitionDate"),
    transferDate: strField("transferDate"),
    shareCount: strField("shareCount"),
    totalIssuedShares: strField("totalIssuedShares"),
    acquisitionCause: enumField("acquisitionCause", FORM_ACQUISITION_CAUSES, defaults.acquisitionCause),
    decedentAcquisitionDate: strField("decedentAcquisitionDate"),
    donorAcquisitionDate: strField("donorAcquisitionDate"),
    // §97의2① 이월과세 본체(필요경비)
    donorRelation: enumField("donorRelation", ["spouse", "lineal", "other", ""], defaults.donorRelation),
    donorDeceased: boolField("donorDeceased", defaults.donorDeceased),
    donorAcquisitionPrice: strField("donorAcquisitionPrice"),
    donorAcquisitionMethod,
    donorAcquisitionStdPrice: strField("donorAcquisitionStdPrice"),
    donorAcquisitionMarketSamplePrice: strField("donorAcquisitionMarketSamplePrice"),
    donorAcquisitionMarketSampleDate: strField("donorAcquisitionMarketSampleDate"),
    donorCapitalExpenditure: strField("donorCapitalExpenditure"),
    giftTaxAmount: strField("giftTaxAmount"),
    transferredAssetValue: strField("transferredAssetValue"),
    giftTaxableValue: strField("giftTaxableValue"),
    preMergerAcquisitionDate: strField("preMergerAcquisitionDate"),
    // §97의2④ 가업상속 — 구 이력엔 없다(false·빈 문자열). `||` 기본값이 아니라 필드별 정규화 하나로 닫는다.
    familyBusinessInheritance: boolField("familyBusinessInheritance", false),
    fbDecedentPerSharePrice: strField("fbDecedentPerSharePrice"),
    fbDecedentCapitalExpenditure: strField("fbDecedentCapitalExpenditure"),
    fbDeductionAmount: strField("fbDeductionAmount"),
    fbBusinessEstateValue: strField("fbBusinessEstateValue"),
    fbCorpTotalAssets: strField("fbCorpTotalAssets"),
    fbCorpNonBusinessAssets: strField("fbCorpNonBusinessAssets"),
    blockShareholderRealEstateRatio: strField("blockShareholderRealEstateRatio"),
    blockShareholderOwnershipRatio: strField("blockShareholderOwnershipRatio"),
    aggregationFirstTransferDate: strField("aggregationFirstTransferDate"),
    blockShareholderCrossingDate: strField("blockShareholderCrossingDate"),
    priorMajorShareholderTax: strField("priorMajorShareholderTax"),
    // Phase C 출처 메타 — 배열이라 `strField` 를 쓸 수 없다. 형태가 아니면 빈 배열로 떨어뜨린다
    // (레거시 sessionStorage 에는 이 키가 아예 없다).
    blockShareholderSourceIds: Array.isArray(
      d.blockShareholderSourceIds,
    )
      ? (d.blockShareholderSourceIds as unknown[]).filter(
          (v): v is string => typeof v === "string",
        )
      : [],
    // 영 §158② 기신고분 합산 축 — 레거시 sessionStorage 에는 없다(빈 문자열로 떨어진다).
    priorTransferPrice: strField("priorTransferPrice"),
    priorAcquisitionPrice: strField("priorAcquisitionPrice"),
    priorExpenses: strField("priorExpenses"),
    priorShareCount: strField("priorShareCount"),
    cumulativeTransferRatio: strField("cumulativeTransferRatio"),
    nblRatioOfCorpAssets: strField("nblRatioOfCorpAssets"),
    transferPriceMode: enumField("transferPriceMode", ["actual", "exchange"], defaults.transferPriceMode),
    transferActualInputMode: enumField("transferActualInputMode", ["per_share", "total"], defaults.transferActualInputMode),
    transferTotalPrice: strField("transferTotalPrice"),
    perShareTransferPrice: strField("perShareTransferPrice"),
    exchangePropertyValue: strField("exchangePropertyValue"),
    exchangeDebtRelief: strField("exchangeDebtRelief"),
    exchangeCash: strField("exchangeCash"),
    // "face_value"는 목록에서 빠졌다 — stale sessionStorage 가 그 값을 들고 있으면
    // enumField 가 default("actual")로 떨어뜨린다(모르는 키를 통과시키지 않는다).
    acquisitionMode,
    // 🔴 **구 이력 보호** — 신규 폼 default 는 "total"(합계 직접 입력)이지만, 이 키가 «없는»
    //    record 는 모드 축이 생기기 전에 1주당 단가로 저장된 것이다. 그대로 default 를 먹이면
    //    저장해 둔 단가가 빈 「취득가액 합계」로 뒤바뀐다(=취득가액 0). ⇒ 단가만 들고 있으면 남긴다.
    //    저장된 모드가 «있으면» 그것이 우선이라 이 규칙은 그때 개입하지 않는다.
    acquisitionActualInputMode: enumField(
      "acquisitionActualInputMode",
      ["per_share", "lots", "total"],
      d.acquisitionActualInputMode === undefined &&
        typeof d.perShareAcquisitionPrice === "string" &&
        d.perShareAcquisitionPrice !== ""
        ? "per_share"
        : defaults.acquisitionActualInputMode,
    ),
    acquisitionTotalPrice: strField("acquisitionTotalPrice"),
    perShareAcquisitionPrice: strField("perShareAcquisitionPrice"),
    // §45의3~§45의5 증여의제이익 취득가액 가산 (영 §163⑩1호) — 구 이력에는 키가 없다 → 꺼짐
    deemedProfit453On: boolField("deemedProfit453On", false),
    deemedProfit453: strField("deemedProfit453"),
    deemedProfit453HeldShares: strField("deemedProfit453HeldShares"),
    // 국외전출세를 납부한 주식의 취득가액 (§118의17⑤) — 구 이력에는 키가 없다 → 꺼짐
    exitTaxReentryOn: boolField("exitTaxReentryOn", false),
    exitTaxReentryDepartureDate: strField("exitTaxReentryDepartureDate"),
    exitTaxReentryEntryDate: strField("exitTaxReentryEntryDate"),
    exitTaxReentryPricePerShare: strField("exitTaxReentryPricePerShare"),
    exitTaxReentryStudyAbroad: enumField("exitTaxReentryStudyAbroad", ["", "yes", "no"], ""),
    // 과세받은 증여재산가액 가산·차감 (영 §163⑩1호) — 구 이력에는 키가 없다 → 꺼짐
    taxedGiftOn: boolField("taxedGiftOn", false),
    taxedGiftProvision: enumField("taxedGiftProvision", ["", ...TAXED_GIFT_PROVISIONS], ""),
    taxedGiftDirection: enumField("taxedGiftDirection", TAXED_GIFT_DIRECTIONS, TAXED_GIFT_DEFAULT_DIRECTION),
    taxedGiftAmount: strField("taxedGiftAmount"),
    taxedGiftTargetShares: strField("taxedGiftTargetShares"),
    // 의제취득일 전 매수 (영 §176의2④ — Z-1)
    preDeemedActualPricePerShare: strField("preDeemedActualPricePerShare"),
    preDeemedPpiRatio: strField("preDeemedPpiRatio"),
    // 분할·다건 lot ① 비교 방식 — 미지값은 «none»(② 만). 값은 보존하고 ④ 가 해당할 때만 싣는다(stale 가드)
    preDeemedLotClause1Mode:
      d.preDeemedLotClause1Mode === "estimated" || d.preDeemedLotClause1Mode === "sale_case"
        ? d.preDeemedLotClause1Mode
        : defaults.preDeemedLotClause1Mode,
    // R-1' 매매사례가액
    acquisitionMarketSamplePrice: strField("acquisitionMarketSamplePrice"),
    acquisitionMarketSampleDate: strField("acquisitionMarketSampleDate"),
    // R-2 자본조정
    capitalAdjustments: Array.isArray(d.capitalAdjustments)
      ? (d.capitalAdjustments as unknown[]).map((row) => {
          const r = (row ?? {}) as Record<string, unknown>;
          const typeStr = typeof r.type === "string" ? r.type : "bonus_capital_reserve";
          const allowedTypes = ["bonus_capital_reserve", "bonus_retained_earnings", "reduction_proportional", "reduction_capital_return"] as const;
          const safeType = (allowedTypes as readonly string[]).includes(typeStr)
            ? (typeStr as typeof allowedTypes[number])
            : "bonus_capital_reserve";
          return {
            type: safeType,
            eventDate: typeof r.eventDate === "string" ? r.eventDate : "",
            ratio: typeof r.ratio === "string" ? r.ratio : "",
            notes: typeof r.notes === "string" ? r.notes : "",
          };
        })
      : [],
    transferDatePriceAvg1Month: strField("transferDatePriceAvg1Month"),
    acquisitionDatePriceAvg1Month: strField("acquisitionDatePriceAvg1Month"),
    transferStdInputMode,
    transferPriceDates: Array.isArray(d.transferPriceDates) ? (d.transferPriceDates as string[]) : [],
    transferPriceClosing: Array.isArray(d.transferPriceClosing) ? (d.transferPriceClosing as string[]) : [],
    acquisitionStdInputMode,
    acquisitionPriceDates: Array.isArray(d.acquisitionPriceDates) ? (d.acquisitionPriceDates as string[]) : [],
    acquisitionPriceClosing: Array.isArray(d.acquisitionPriceClosing)
      ? (d.acquisitionPriceClosing as string[])
      : [],
    listingDate: strField("listingDate"),
    listingDatePriceAvg1Month: strField("listingDatePriceAvg1Month"),
    listingStdInputMode,
    acquisitionStdMode,
    transferYearNetIncomePerShare: strField("transferYearNetIncomePerShare"),
    transferYearNetAssetPerShare: strField("transferYearNetAssetPerShare"),
    listingYearNetIncomePerShare: strField("listingYearNetIncomePerShare"),
    listingYearNetAssetPerShare: strField("listingYearNetAssetPerShare"),
    acquisitionYearNetIncomePerShare: strField("acquisitionYearNetIncomePerShare"),
    acquisitionYearNetAssetPerShare: strField("acquisitionYearNetAssetPerShare"),
    // 간이 «순액 입력» 원천값 — 결과 4필드로 mirror되므로 여기서는 보존만 한다
    simpleValueInputMode: enumField(
      "simpleValueInputMode",
      ["direct", "amounts"],
      defaults.simpleValueInputMode,
    ),
    listingYearNetIncomeAmount: strField("listingYearNetIncomeAmount"),
    listingYearShareCount: strField("listingYearShareCount"),
    listingYearNetAssetAmount: strField("listingYearNetAssetAmount"),
    listingYearGoodwill: strField("listingYearGoodwill"),
    acquisitionYearNetIncomeAmount: strField("acquisitionYearNetIncomeAmount"),
    acquisitionYearShareCount: strField("acquisitionYearShareCount"),
    acquisitionYearNetAssetAmount: strField("acquisitionYearNetAssetAmount"),
    acquisitionYearGoodwill: strField("acquisitionYearGoodwill"),
    // §81④ 1호 — 전전연도 평가는 "" 정상(optional), 월수는 default "12" 보존 (legacy 폼 fallback)
    prePriorYearNetIncomePerShare: strField("prePriorYearNetIncomePerShare"),
    prePriorYearNetAssetPerShare: strField("prePriorYearNetAssetPerShare"),
    priorBizYearMonths: strField("priorBizYearMonths") || defaults.priorBizYearMonths,
    netAssetOnlyReason: enumField("netAssetOnlyReason", NET_ASSET_ONLY_REASONS, ""),
    // 종전 레코드는 사유 칸이 하나였고 **양측**에 걸렸다 — 취득 사유 키가 없으면 그 값을 이어받는다(계획서 §14).
    // 키가 있으면 빈 값도 사용자가 고른 «없음»이다.
    // 단, 취득 후 상장(§165⑤) 레코드는 이어받지 않는다(U-14 리뷰 M-1): 종전 엔진의 §165⑤ 경로는 이 사유를 읽지
    //   않았으므로, 이어받으면 이력 「다시 계산」의 분자가 순자산 단독으로 바뀌어 과거 세액이 달라진다.
    acquisitionNetAssetOnlyReason:
      "acquisitionNetAssetOnlyReason" in d
        ? enumField("acquisitionNetAssetOnlyReason", NET_ASSET_ONLY_REASONS, "")
        : acquisitionStdMode === "post_listing"
          ? ""
          : enumField("netAssetOnlyReason", NET_ASSET_ONLY_REASONS, ""),
    // 취득 후 상장 분모(상장일 현재) 사유 — 신설 키라 종전 레코드는 «없음»(U-14)
    listingNetAssetOnlyReason: enumField("listingNetAssetOnlyReason", NET_ASSET_ONLY_REASONS, ""),
    expenseMode: enumField("expenseMode", ["actual", "estimated"], "actual"),
    actualExpenses: strField("actualExpenses"),
    filingType: enumField("filingType", ["preliminary", "final", "revised"], defaults.filingType),
    filingDate: strField("filingDate"),
    isElectronicFiling: boolField("isElectronicFiling", defaults.isElectronicFiling),
    filingViolation: enumField("filingViolation", ["none", "under_report", "non_report"], defaults.filingViolation),
    isFraudulent: boolField("isFraudulent", defaults.isFraudulent),
    isInternationalTransaction: boolField("isInternationalTransaction", defaults.isInternationalTransaction),
    lateFilingNotified: boolField("lateFilingNotified", defaults.lateFilingNotified),
    // §111③ 확정신고 기납부세액 — 구 세션에는 없던 필드라 default 로 채운다
    preliminaryPaidTax: strField("preliminaryPaidTax") || defaults.preliminaryPaidTax,
    preliminaryPaidLocalTax:
      strField("preliminaryPaidLocalTax") || defaults.preliminaryPaidLocalTax,
    // 가산세 상세 — 구 세션에는 없던 필드라 default 로 채운다(신규 필드 stale sessionStorage 가드)
    originalFiledTax: strField("originalFiledTax") || defaults.originalFiledTax,
    priorPaidTax: strField("priorPaidTax") || defaults.priorPaidTax,
    interestSurcharge: strField("interestSurcharge") || defaults.interestSurcharge,
    fraudulentPortion: strField("fraudulentPortion"),
    unpaidTax: strField("unpaidTax") || defaults.unpaidTax,
    paymentDeadline: strField("paymentDeadline"),
    actualPaymentDate: strField("actualPaymentDate"),
    // 가산세 직접 입력 — 금액에 `|| "0"`을 쓰지 않는다(빈값 ≠ 0)
    filingPenaltyManual: boolField("filingPenaltyManual", false),
    filingPenaltyManualAmount: strField("filingPenaltyManualAmount"),
    latePaymentPenaltyManual: boolField("latePaymentPenaltyManual", false),
    latePaymentPenaltyManualAmount: strField("latePaymentPenaltyManualAmount"),
    realEstateGroupBasicDeductionUsed: strField("realEstateGroupBasicDeductionUsed") || defaults.realEstateGroupBasicDeductionUsed,
    crossClause8TaxBase: strField("crossClause8TaxBase"),

    // ── 분할 매수·분할 양도 (Plan v2.2) ──
    lotsMode: enumField("lotsMode", ["single", "split"], defaults.lotsMode),
    costAllocationMethod: enumField(
      "costAllocationMethod",
      ["specific", "fifo", "moving_avg"],
      defaults.costAllocationMethod,
    ),
    acquisitionLots: normalizeAcquisitionLots(d.acquisitionLots),
    transferLots: normalizeTransferLots(d.transferLots),
    specificMatchings: normalizeSpecificMatchings(d.specificMatchings),

    // ── 취득 후 상장 환산 PDF 사례 재현 (80 신규 필드 — Phase D~G) ──
    // ⚠️ 여기만 `defaults`를 따르지 않는다. 신규 폼의 초기 선택은 "full"이지만,
    //    **값이 없다 = 이 필드가 생기기 전에 저장된 폼**이고 그때의 흐름은 simple(결과값 4필드)였다.
    //    defaults를 따르면 옛 이력을 복원할 때 결산서가 빈 채로 "full"이 되어 validate가 차단한다.
    //    「신규 폼의 기본 선택」과 「값 부재의 해석」은 다른 문제다.
    //    anchor: post-listing-detail-mode-default.anchor.test.ts DM-3
    unlistedDetailMode: enumField("unlistedDetailMode", ["simple", "listing_only", "full"], "simple"),
    monthlyAccrualToggle: boolField("monthlyAccrualToggle", defaults.monthlyAccrualToggle),
    unlistedSameBizYearToggle: boolField("unlistedSameBizYearToggle", defaults.unlistedSameBizYearToggle),
    listingPriceDates: Array.isArray(d.listingPriceDates) ? (d.listingPriceDates as string[]) : [],
    listingPriceClosing: Array.isArray(d.listingPriceClosing) ? (d.listingPriceClosing as string[]) : [],
    listingPriceBasisDate: strField("listingPriceBasisDate"),
    listingPriceHasIncrease: boolField("listingPriceHasIncrease", defaults.listingPriceHasIncrease),
    listingPriceIncreaseDate: strField("listingPriceIncreaseDate"),
    // 순손익 — 상장연도 (18 필드)
    niAddRow1Listing: strField("niAddRow1Listing"), niAddRow2Listing: strField("niAddRow2Listing"),
    niAddRow3Listing: strField("niAddRow3Listing"), niAddRow4Listing: strField("niAddRow4Listing"),
    niSubRow5Listing: strField("niSubRow5Listing"), niSubRow6Listing: strField("niSubRow6Listing"),
    niSubRow7Listing: strField("niSubRow7Listing"), niSubRow8Listing: strField("niSubRow8Listing"),
    niSubRow9Listing: strField("niSubRow9Listing"), niSubRow10Listing: strField("niSubRow10Listing"),
    niSubRow11Listing: strField("niSubRow11Listing"), niSubRow12Listing: strField("niSubRow12Listing"),
    niSubRow13Listing: strField("niSubRow13Listing"), niSubRow14Listing: strField("niSubRow14Listing"),
    niSubRow15Listing: strField("niSubRow15Listing"), niSubRow16Listing: strField("niSubRow16Listing"),
    niShareCountListing: strField("niShareCountListing"),
    niDiscountRateListing: strField("niDiscountRateListing") || defaults.niDiscountRateListing,
    // 계산서 열 헤더의 사업연도 — 표시 전용(엔진·API 미경유). stale sessionStorage 호환.
    fiscalYearListing: strField("fiscalYearListing"),
    fiscalYearAcq: strField("fiscalYearAcq"),
    fiscalYearEUTransfer: strField("fiscalYearEUTransfer"),
    fiscalYearEUAcq: strField("fiscalYearEUAcq"),
    // 순손익 — 취득연도 (18 필드)
    niAddRow1Acq: strField("niAddRow1Acq"), niAddRow2Acq: strField("niAddRow2Acq"),
    niAddRow3Acq: strField("niAddRow3Acq"), niAddRow4Acq: strField("niAddRow4Acq"),
    niSubRow5Acq: strField("niSubRow5Acq"), niSubRow6Acq: strField("niSubRow6Acq"),
    niSubRow7Acq: strField("niSubRow7Acq"), niSubRow8Acq: strField("niSubRow8Acq"),
    niSubRow9Acq: strField("niSubRow9Acq"), niSubRow10Acq: strField("niSubRow10Acq"),
    niSubRow11Acq: strField("niSubRow11Acq"), niSubRow12Acq: strField("niSubRow12Acq"),
    niSubRow13Acq: strField("niSubRow13Acq"), niSubRow14Acq: strField("niSubRow14Acq"),
    niSubRow15Acq: strField("niSubRow15Acq"), niSubRow16Acq: strField("niSubRow16Acq"),
    niShareCountAcq: strField("niShareCountAcq"),
    niDiscountRateAcq: strField("niDiscountRateAcq") || defaults.niDiscountRateAcq,
    // 순자산 — 상장연도 (19 필드)
    naAssetTotalRow1Listing: strField("naAssetTotalRow1Listing"),
    naAssetAddRow2Listing: strField("naAssetAddRow2Listing"), naAssetAddRow3Listing: strField("naAssetAddRow3Listing"),
    naAssetAddRow4Listing: strField("naAssetAddRow4Listing"), naAssetAddRow5Listing: strField("naAssetAddRow5Listing"),
    naAssetSubRow6Listing: strField("naAssetSubRow6Listing"), naAssetSubRow7Listing: strField("naAssetSubRow7Listing"),
    naLiabTotalRow8Listing: strField("naLiabTotalRow8Listing"),
    naLiabAddRow9Listing: strField("naLiabAddRow9Listing"), naLiabAddRow10Listing: strField("naLiabAddRow10Listing"),
    naLiabAddRow11Listing: strField("naLiabAddRow11Listing"), naLiabAddRow12Listing: strField("naLiabAddRow12Listing"),
    naLiabAddRow13Listing: strField("naLiabAddRow13Listing"), naLiabAddRow14Listing: strField("naLiabAddRow14Listing"),
    naLiabSubRow15Listing: strField("naLiabSubRow15Listing"), naLiabSubRow16Listing: strField("naLiabSubRow16Listing"),
    naLiabSubRow17Listing: strField("naLiabSubRow17Listing"),
    naGoodwillRow19Listing: strField("naGoodwillRow19Listing"),
    naShareCountListing: strField("naShareCountListing"),
    // 순자산 — 취득연도 (19 필드)
    naAssetTotalRow1Acq: strField("naAssetTotalRow1Acq"),
    naAssetAddRow2Acq: strField("naAssetAddRow2Acq"), naAssetAddRow3Acq: strField("naAssetAddRow3Acq"),
    naAssetAddRow4Acq: strField("naAssetAddRow4Acq"), naAssetAddRow5Acq: strField("naAssetAddRow5Acq"),
    naAssetSubRow6Acq: strField("naAssetSubRow6Acq"), naAssetSubRow7Acq: strField("naAssetSubRow7Acq"),
    naLiabTotalRow8Acq: strField("naLiabTotalRow8Acq"),
    naLiabAddRow9Acq: strField("naLiabAddRow9Acq"), naLiabAddRow10Acq: strField("naLiabAddRow10Acq"),
    naLiabAddRow11Acq: strField("naLiabAddRow11Acq"), naLiabAddRow12Acq: strField("naLiabAddRow12Acq"),
    naLiabAddRow13Acq: strField("naLiabAddRow13Acq"), naLiabAddRow14Acq: strField("naLiabAddRow14Acq"),
    naLiabSubRow15Acq: strField("naLiabSubRow15Acq"), naLiabSubRow16Acq: strField("naLiabSubRow16Acq"),
    naLiabSubRow17Acq: strField("naLiabSubRow17Acq"),
    naGoodwillRow19Acq: strField("naGoodwillRow19Acq"),
    naShareCountAcq: strField("naShareCountAcq"),

    // ── [사례 49] 취득시 장부분실 액면가 (2 필드) ──
    acqFaceValueOnly: boolField("acqFaceValueOnly", defaults.acqFaceValueOnly),
    acqFaceValuePerShare: strField("acqFaceValuePerShare"),

    // ── 비상장 §165④ 보충적 평가 — 행-수준 직접계산 모드 (74 신규 필드 + 1 enum) ──
    unlistedValuationMode: enumField("unlistedValuationMode", ["simple", "full"], defaults.unlistedValuationMode),
    // NI — 양도연도 (EUTransfer) 18 필드
    niAddRow1EUTransfer: strField("niAddRow1EUTransfer"), niAddRow2EUTransfer: strField("niAddRow2EUTransfer"),
    niAddRow3EUTransfer: strField("niAddRow3EUTransfer"), niAddRow4EUTransfer: strField("niAddRow4EUTransfer"),
    niSubRow5EUTransfer: strField("niSubRow5EUTransfer"), niSubRow6EUTransfer: strField("niSubRow6EUTransfer"),
    niSubRow7EUTransfer: strField("niSubRow7EUTransfer"), niSubRow8EUTransfer: strField("niSubRow8EUTransfer"),
    niSubRow9EUTransfer: strField("niSubRow9EUTransfer"), niSubRow10EUTransfer: strField("niSubRow10EUTransfer"),
    niSubRow11EUTransfer: strField("niSubRow11EUTransfer"), niSubRow12EUTransfer: strField("niSubRow12EUTransfer"),
    niSubRow13EUTransfer: strField("niSubRow13EUTransfer"), niSubRow14EUTransfer: strField("niSubRow14EUTransfer"),
    niSubRow15EUTransfer: strField("niSubRow15EUTransfer"), niSubRow16EUTransfer: strField("niSubRow16EUTransfer"),
    niShareCountEUTransfer: strField("niShareCountEUTransfer"),
    niDiscountRateEUTransfer: strField("niDiscountRateEUTransfer") || defaults.niDiscountRateEUTransfer,
    // NI — 취득연도 (EUAcq) 18 필드
    niAddRow1EUAcq: strField("niAddRow1EUAcq"), niAddRow2EUAcq: strField("niAddRow2EUAcq"),
    niAddRow3EUAcq: strField("niAddRow3EUAcq"), niAddRow4EUAcq: strField("niAddRow4EUAcq"),
    niSubRow5EUAcq: strField("niSubRow5EUAcq"), niSubRow6EUAcq: strField("niSubRow6EUAcq"),
    niSubRow7EUAcq: strField("niSubRow7EUAcq"), niSubRow8EUAcq: strField("niSubRow8EUAcq"),
    niSubRow9EUAcq: strField("niSubRow9EUAcq"), niSubRow10EUAcq: strField("niSubRow10EUAcq"),
    niSubRow11EUAcq: strField("niSubRow11EUAcq"), niSubRow12EUAcq: strField("niSubRow12EUAcq"),
    niSubRow13EUAcq: strField("niSubRow13EUAcq"), niSubRow14EUAcq: strField("niSubRow14EUAcq"),
    niSubRow15EUAcq: strField("niSubRow15EUAcq"), niSubRow16EUAcq: strField("niSubRow16EUAcq"),
    niShareCountEUAcq: strField("niShareCountEUAcq"),
    niDiscountRateEUAcq: strField("niDiscountRateEUAcq") || defaults.niDiscountRateEUAcq,
    // NA — 양도연도 (EUTransfer) 19 필드
    naAssetTotalRow1EUTransfer: strField("naAssetTotalRow1EUTransfer"),
    naAssetAddRow2EUTransfer: strField("naAssetAddRow2EUTransfer"), naAssetAddRow3EUTransfer: strField("naAssetAddRow3EUTransfer"),
    naAssetAddRow4EUTransfer: strField("naAssetAddRow4EUTransfer"), naAssetAddRow5EUTransfer: strField("naAssetAddRow5EUTransfer"),
    naAssetSubRow6EUTransfer: strField("naAssetSubRow6EUTransfer"), naAssetSubRow7EUTransfer: strField("naAssetSubRow7EUTransfer"),
    naLiabTotalRow8EUTransfer: strField("naLiabTotalRow8EUTransfer"),
    naLiabAddRow9EUTransfer: strField("naLiabAddRow9EUTransfer"), naLiabAddRow10EUTransfer: strField("naLiabAddRow10EUTransfer"),
    naLiabAddRow11EUTransfer: strField("naLiabAddRow11EUTransfer"), naLiabAddRow12EUTransfer: strField("naLiabAddRow12EUTransfer"),
    naLiabAddRow13EUTransfer: strField("naLiabAddRow13EUTransfer"), naLiabAddRow14EUTransfer: strField("naLiabAddRow14EUTransfer"),
    naLiabSubRow15EUTransfer: strField("naLiabSubRow15EUTransfer"), naLiabSubRow16EUTransfer: strField("naLiabSubRow16EUTransfer"),
    naLiabSubRow17EUTransfer: strField("naLiabSubRow17EUTransfer"),
    naGoodwillRow19EUTransfer: strField("naGoodwillRow19EUTransfer"),
    naShareCountEUTransfer: strField("naShareCountEUTransfer"),
    // NA — 취득연도 (EUAcq) 19 필드
    naAssetTotalRow1EUAcq: strField("naAssetTotalRow1EUAcq"),
    naAssetAddRow2EUAcq: strField("naAssetAddRow2EUAcq"), naAssetAddRow3EUAcq: strField("naAssetAddRow3EUAcq"),
    naAssetAddRow4EUAcq: strField("naAssetAddRow4EUAcq"), naAssetAddRow5EUAcq: strField("naAssetAddRow5EUAcq"),
    naAssetSubRow6EUAcq: strField("naAssetSubRow6EUAcq"), naAssetSubRow7EUAcq: strField("naAssetSubRow7EUAcq"),
    naLiabTotalRow8EUAcq: strField("naLiabTotalRow8EUAcq"),
    naLiabAddRow9EUAcq: strField("naLiabAddRow9EUAcq"), naLiabAddRow10EUAcq: strField("naLiabAddRow10EUAcq"),
    naLiabAddRow11EUAcq: strField("naLiabAddRow11EUAcq"), naLiabAddRow12EUAcq: strField("naLiabAddRow12EUAcq"),
    naLiabAddRow13EUAcq: strField("naLiabAddRow13EUAcq"), naLiabAddRow14EUAcq: strField("naLiabAddRow14EUAcq"),
    naLiabSubRow15EUAcq: strField("naLiabSubRow15EUAcq"), naLiabSubRow16EUAcq: strField("naLiabSubRow16EUAcq"),
    naLiabSubRow17EUAcq: strField("naLiabSubRow17EUAcq"),
    naGoodwillRow19EUAcq: strField("naGoodwillRow19EUAcq"),
    naShareCountEUAcq: strField("naShareCountEUAcq"),

    // ── PR-4B 국외전출세 전용 필드 (③ 동기화 지점 — sessionStorage 마이그레이션 호환) ──
    etYearsResidentLast10: strField("etYearsResidentLast10"),
    etDepartureDate: strField("etDepartureDate"),
    etIsMajorShareholder: boolField("etIsMajorShareholder", defaults.etIsMajorShareholder),
    etHoldings: normalizeExitTaxHoldings(d.etHoldings),
    etDeferralRequested: boolField("etDeferralRequested", defaults.etDeferralRequested),
    // other_10yr는 옛 저장값 — 빼면 조용히 5년(none)이 된다
    etDeferralReason: enumField("etDeferralReason", ["none", "study_abroad", "other_10yr"], defaults.etDeferralReason),
    etActualTransferDate: strField("etActualTransferDate"),
    etActualTransferPricePerShare: strField("etActualTransferPricePerShare"),
    // 켜짐 여부 필드 도입 전 저장분 — 값이 있으면 켜져 있던 것으로 복원 (원화 또는 외화+환율)
    etHasForeignTax: boolField("etHasForeignTax", !!strField("etForeignTaxPaid") || (!!strField("etForeignTaxPaidForeign") && !!strField("etForeignTaxExchangeRate"))),
    etForeignTaxPaid: strField("etForeignTaxPaid"),
    etForeignTaxPaidForeign: strField("etForeignTaxPaidForeign"),
    etForeignTaxCurrencyCode:
      strField("etForeignTaxCurrencyCode") || defaults.etForeignTaxCurrencyCode,
    etForeignTaxExchangeRate: strField("etForeignTaxExchangeRate"),
    etForeignTaxExclusionReason: enumField("etForeignTaxExclusionReason", ["none", "credit_allowed", "step_up"], defaults.etForeignTaxExclusionReason),
    etDomesticSourceTaxWithheld: strField("etDomesticSourceTaxWithheld"),
    etHasFiledHoldingsReport: boolField("etHasFiledHoldingsReport", defaults.etHasFiledHoldingsReport),
    etTotalFaceValue: strField("etTotalFaceValue"),
    etReenteredWithin5Years: boolField("etReenteredWithin5Years", defaults.etReenteredWithin5Years),
    etDeferralInterestDays: strField("etDeferralInterestDays"),
    etDeferralInterestDailyRate: strField("etDeferralInterestDailyRate"),
    // 2027.1.1. 이후 출국분 — 외국인근로자(영 §178의8②2·3호) · 기본공제 배분(§118의10④)
    ...normalizeExitTaxFormExtras(d, defaults),

    // ── PR-4A 해외주식 전용 필드 (③ 동기화 지점 — sessionStorage 마이그레이션 호환) ──
    yearsResidentInKorea: strField("yearsResidentInKorea"),
    isListedForeignCorp: boolField("isListedForeignCorp", defaults.isListedForeignCorp),
    fgCountryCode: ((): string => {
      const v = d.fgCountryCode;
      return typeof v === "string" && v.length > 0 ? v : defaults.fgCountryCode;
    })(),
    fgTransferPriceMode: enumField("fgTransferPriceMode", ["per_share", "total"], defaults.fgTransferPriceMode),
    perShareTransferPriceForeign: strField("perShareTransferPriceForeign"),
    totalTransferPriceForeign: strField("totalTransferPriceForeign"),
    transferCurrencyCode: ((): string => {
      const v = d.transferCurrencyCode;
      return typeof v === "string" && v.length > 0 ? v : defaults.transferCurrencyCode;
    })(),
    transferExchangeRate: strField("transferExchangeRate"),
    acquisitionModeFS: enumField("acquisitionModeFS", ["actual", "market_price"], defaults.acquisitionModeFS),
    perShareAcquisitionPriceForeign: strField("perShareAcquisitionPriceForeign"),
    acquisitionCurrencyCode: ((): string => {
      const v = d.acquisitionCurrencyCode;
      return typeof v === "string" && v.length > 0 ? v : defaults.acquisitionCurrencyCode;
    })(),
    acquisitionExchangeRate: strField("acquisitionExchangeRate"),
    capitalExpenditureForeign: strField("capitalExpenditureForeign"),
    capitalExpenditureExchangeRate: strField("capitalExpenditureExchangeRate"),
    transferCostForeign: strField("transferCostForeign"),
    transferCostExchangeRate: strField("transferCostExchangeRate"),
    hasForeignTax: boolField("hasForeignTax", defaults.hasForeignTax),
    foreignTaxPaidForeign: strField("foreignTaxPaidForeign"),
    foreignTaxCurrencyCode: ((): string => {
      const v = d.foreignTaxCurrencyCode;
      return typeof v === "string" && v.length > 0 ? v : defaults.foreignTaxCurrencyCode;
    })(),
    foreignTaxExchangeRate: strField("foreignTaxExchangeRate"),
    foreignTaxMethod: enumField("foreignTaxMethod", ["credit", "expense"], defaults.foreignTaxMethod),

    // ── §97의2① 국외주식 이월과세 (③ — 구형 저장본은 새 키가 없다 → 빈 값/기본값) ──
    donorAcquisitionModeFS: enumField("donorAcquisitionModeFS", ["actual", "market_price"], defaults.donorAcquisitionModeFS),
    donorPerShareAcquisitionPriceForeign: strField("donorPerShareAcquisitionPriceForeign"),
    donorAcquisitionCurrencyCode: ((): string => {
      const v = d.donorAcquisitionCurrencyCode;
      return typeof v === "string" && v.length > 0 ? v : defaults.donorAcquisitionCurrencyCode;
    })(),
    donorAcquisitionExchangeRate: strField("donorAcquisitionExchangeRate"),
    donorCapitalExpenditureForeign: strField("donorCapitalExpenditureForeign"),
    donorCapitalExpenditureExchangeRate: strField("donorCapitalExpenditureExchangeRate"),

    // ── FS-09 분할 수령 normalize (③ 동기화 지점 — 장기할부조건 판정은 엔진 leaf) ──
    fsTransferReceiptMode: enumField(
      "fsTransferReceiptMode",
      ["single", "installments"],
      defaults.fsTransferReceiptMode,
    ),
    fsTransferInstallmentReceipts: normalizeFsInstallmentReceipts(d.fsTransferInstallmentReceipts),

    // ── 특수관계인 등 고가양도·저가양수 가격 조정 (③ — 구형 저장본은 새 키가 없다 → 기본값) ──
    ...normalizeStockRelatedPartyFields(d),
    // ── 분할로 취득한 주식의 1주당 취득원가(영 §163①5호) — 구형 저장본은 키가 없다 → 꺼짐 ──
    ...normalizeStockSplitAcqFields(d),
    ...normalizeStockFacilitySlice(d),
  };
  // 과세 무상주도 같은 규약 — 취득가액이 법정(액면가액)이라 추계 모드는 Step 2 라디오가 막는다.
  // 단 의제취득일 전 취득은 영 §176의2④ ①·② 비교라 추계 모드를 보존한다 — 판정에 시장·취득일·분할 여부가
  // 모두 필요해 정규화가 끝난 폼으로 판정한다(⑤·⑧과 같은 `isPreDeemedPurchaseForm`).
  if (isBonusTaxedEstimationBlocked(out.acquisitionCause, out.acquisitionMode, isPreDeemedPurchaseForm(out))) {
    return { ...out, acquisitionMode: "actual" };
  }
  return out;
}

// ============================================================
// FS-09 §178의5② 분할 수령 배열 normalizer (③ 동기화 지점)
// ============================================================

function normalizeFsInstallmentReceipts(
  raw: unknown,
): Array<{ receiptDate: string; amountForeign: string; exchangeRate: string; isDownPayment: boolean }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r): { receiptDate: string; amountForeign: string; exchangeRate: string; isDownPayment: boolean } | null => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      return {
        receiptDate: typeof o.receiptDate === "string" ? o.receiptDate : "",
        amountForeign: typeof o.amountForeign === "string" ? o.amountForeign : "",
        exchangeRate: typeof o.exchangeRate === "string" ? o.exchangeRate : "",
        // 이 필드 전(2026-11-29) 저장 폼에는 없다 → 계약금 아님(장기할부 판정 1호의 «계약금 제외» 대상 없음)
        isDownPayment: o.isDownPayment === true,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

// ============================================================
// 분할 lot 배열 sanitizer (③ 동기화 지점)
// ============================================================

function normalizeAcquisitionLots(raw: unknown): AcquisitionLotForm[] {
  if (!Array.isArray(raw)) return [];
  // 유상증자·무상증자 포함 — 빠지면 복원 때 조용히 「매매」로 바뀐다(단건과 같은 목록)
  const validCauses = FORM_ACQUISITION_CAUSES;
  return raw
    .map((r): AcquisitionLotForm | null => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      const idVal = typeof o.id === "string" ? o.id : null;
      if (!idVal) return null;
      const cause = typeof o.acquisitionCause === "string" && (validCauses as readonly string[]).includes(o.acquisitionCause)
        ? (o.acquisitionCause as AcquisitionLotForm["acquisitionCause"])
        : "purchase";
      return {
        id: idVal,
        acquisitionDate: typeof o.acquisitionDate === "string" ? o.acquisitionDate : "",
        shareCount: typeof o.shareCount === "string" ? o.shareCount : "",
        perShareAcquisitionPrice: typeof o.perShareAcquisitionPrice === "string" ? o.perShareAcquisitionPrice : "",
        acquisitionCause: cause,
        decedentAcquisitionDate: typeof o.decedentAcquisitionDate === "string" ? o.decedentAcquisitionDate : undefined,
        // 이월과세 lot — §104②2 증여자 취득일 (2025.1.1.~ 증여분)
        donorAcquisitionDate: typeof o.donorAcquisitionDate === "string" ? o.donorAcquisitionDate : undefined,
        // §97의2①1호 — 증여자 취득 당시 1주당 실지거래가액 + 관계 요건
        donorAcquisitionPrice: typeof o.donorAcquisitionPrice === "string" ? o.donorAcquisitionPrice : undefined,
        // §97의2①2호·3호 — 증여자 자본적지출 · 증여세 산출세액 · 증여세 과세가액
        donorCapitalExpenditure:
          typeof o.donorCapitalExpenditure === "string" ? o.donorCapitalExpenditure : undefined,
        donorGiftTaxAmount: typeof o.donorGiftTaxAmount === "string" ? o.donorGiftTaxAmount : undefined,
        donorGiftTaxableValue:
          typeof o.donorGiftTaxableValue === "string" ? o.donorGiftTaxableValue : undefined,
        donorRelation:
          o.donorRelation === "spouse" || o.donorRelation === "lineal" || o.donorRelation === "other"
            ? o.donorRelation
            : undefined,
        donorDeceased: typeof o.donorDeceased === "boolean" ? o.donorDeceased : undefined,
        preMergerAcquisitionDate: typeof o.preMergerAcquisitionDate === "string" ? o.preMergerAcquisitionDate : undefined,
        // §97의2④ 가업상속 — 구 이력에는 없던 필드라 factory(`createEmptyAcquisitionLot`)와 같은 기본값으로 채운다
        familyBusinessInheritance: o.familyBusinessInheritance === true,
        fbDecedentPerSharePrice: typeof o.fbDecedentPerSharePrice === "string" ? o.fbDecedentPerSharePrice : "",
        fbDecedentCapitalExpenditure: typeof o.fbDecedentCapitalExpenditure === "string" ? o.fbDecedentCapitalExpenditure : "",
        fbDeductionAmount: typeof o.fbDeductionAmount === "string" ? o.fbDeductionAmount : "",
        fbBusinessEstateValue: typeof o.fbBusinessEstateValue === "string" ? o.fbBusinessEstateValue : "",
        fbCorpTotalAssets: typeof o.fbCorpTotalAssets === "string" ? o.fbCorpTotalAssets : "",
        fbCorpNonBusinessAssets: typeof o.fbCorpNonBusinessAssets === "string" ? o.fbCorpNonBusinessAssets : "",
        // 분할 취득원가(영 §163①5호) — 구 이력에는 없던 필드라 factory와 같은 기본값(꺼짐)으로 채운다
        ...normalizeStockSplitAcqFields(o),
      };
    })
    .filter((l): l is AcquisitionLotForm => l !== null);
}

function normalizeTransferLots(raw: unknown): TransferLotForm[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r): TransferLotForm | null => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      const idVal = typeof o.id === "string" ? o.id : null;
      if (!idVal) return null;
      return {
        id: idVal,
        transferDate: typeof o.transferDate === "string" ? o.transferDate : "",
        shareCount: typeof o.shareCount === "string" ? o.shareCount : "",
        perShareTransferPrice: typeof o.perShareTransferPrice === "string" ? o.perShareTransferPrice : "",
        ...(typeof o.transferStdPricePerShare === "string" ? { transferStdPricePerShare: o.transferStdPricePerShare } : {}),
      };
    })
    .filter((l): l is TransferLotForm => l !== null);
}

function normalizeSpecificMatchings(raw: unknown): SpecificMatchingForm[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r): SpecificMatchingForm | null => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      const tId = typeof o.transferLotId === "string" ? o.transferLotId : null;
      const aId = typeof o.acquisitionLotId === "string" ? o.acquisitionLotId : null;
      if (!tId || !aId) return null;
      return {
        transferLotId: tId,
        acquisitionLotId: aId,
        shareCount: typeof o.shareCount === "string" ? o.shareCount : "",
      };
    })
    .filter((m): m is SpecificMatchingForm => m !== null);
}
