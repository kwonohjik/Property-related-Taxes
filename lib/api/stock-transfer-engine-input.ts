/**
 * ⑭ 주식 양도세 — zod 통과 payload → 엔진 input 매핑 (**단일 진실**)
 *
 * ## 왜 route.ts 밖에 있는가
 *
 * ⑭ 매핑 누락은 TypeScript 가 잡지 못한다(`as` 캐스팅이라 키가 빠져도 컴파일된다).
 * 그래서 「폼 → body → zod → coerceDates → **⑭ 매핑** → 엔진」을 통째로 태우는 anchor 가
 * 필요한데, Next.js route handler 모듈은 vitest 에서 로드가 불안정하다.
 * 순수 함수로 분리해 두면 route 와 anchor 가 **같은 매핑**을 쓰면서도 안전하다.
 *
 * 🔑 이 파일을 우회해 `coerced` 를 엔진에 바로 넘기는 테스트는 ⑭ 를 **검증하지 않는다**
 *    (실측: `unpaidTax` 매핑을 지워도 그런 테스트는 전건 통과했다).
 */
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { toDate } from "./date-coerce";
import { toOptionalDate } from "./date-coerce";

function toExitTaxReentry(raw: unknown): StockTransferInput["exitTaxReentry"] {
  if (!raw) return undefined;
  const r = raw as { departureDate: unknown; reentryDate: unknown; departurePricePerShare: number; studyAbroad?: boolean };
  return {
    departureDate: toDate(r.departureDate, "exitTaxReentry.departureDate"),
    reentryDate: toDate(r.reentryDate, "exitTaxReentry.reentryDate"),
    departurePricePerShare: r.departurePricePerShare,
    ...(r.studyAbroad !== undefined ? { studyAbroad: r.studyAbroad } : {}),
  };
}

export function buildEngineInput(coerced: Record<string, unknown>): StockTransferInput {
  return {
    // ⑭ 크로스 §102② 통산 후 양도소득금액 — 누락 시 통산이 세액에 **반영되지 않는다**
    //    (엔진은 자기 산출값을 그대로 쓰고 아무도 실패하지 않는다). anchor W-5.
    crossLossOffsetIncome: coerced.crossLossOffsetIncome as number | undefined,
    marketType: coerced.marketType as StockTransferInput["marketType"],
    // ⑭ 회원권 — 누락하면 기타자산 주식(라목)으로 조용히 계산된다
    otherAssetKind: coerced.otherAssetKind as StockTransferInput["otherAssetKind"],
    facilityStdPriceAtAcquisition: coerced.facilityStdPriceAtAcquisition as number | undefined,
    facilityStdPriceAtTransfer: coerced.facilityStdPriceAtTransfer as number | undefined,
    facilityEstimateBasis: coerced.facilityEstimateBasis as StockTransferInput["facilityEstimateBasis"],
    facilityStdPriceSource: coerced.facilityStdPriceSource as StockTransferInput["facilityStdPriceSource"],
    isMajorShareholder: coerced.isMajorShareholder as boolean,
    selfShareRatio: coerced.selfShareRatio as number,
    selfMarketCap: coerced.selfMarketCap as number,
    isLargestShareholderGroup: coerced.isLargestShareholderGroup as boolean,
    combinedShareRatio: coerced.combinedShareRatio as number,
    combinedMarketCap: coerced.combinedMarketCap as number,
    priorYearEndDate: coerced.priorYearEndDate as Date,
    isQualifyingBlockShareholder: coerced.isQualifyingBlockShareholder as boolean,
    isHeavyRealEstateForRate: coerced.isHeavyRealEstateForRate as boolean,
    isHeavyRealEstateForValuation: coerced.isHeavyRealEstateForValuation as boolean,
    isSmallMediumEnterprise: coerced.isSmallMediumEnterprise as boolean,
    isMidsizeEnterprise: coerced.isMidsizeEnterprise as boolean,
    isVentureCompany: coerced.isVentureCompany as boolean,
    isKOTCTrading: coerced.isKOTCTrading as boolean,
    isOnMarketTransaction: coerced.isOnMarketTransaction as boolean,
    isComprehensiveShareExchange: coerced.isComprehensiveShareExchange as boolean,
    // F-15·F-16 (2026-05-19) §157 2013.2.15.~ — 대차/사모펀드 자동 가산
    lentSharesCount: coerced.lentSharesCount as number,
    pefIndirectSharesCount: coerced.pefIndirectSharesCount as number,
    // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override
    judgmentDateOverride: coerced.judgmentDateOverride as Date | undefined,
    judgmentBasis: coerced.judgmentBasis as "merger" | "split" | "split_new_entity" | "incorporation" | undefined,
    acquisitionDate: coerced.acquisitionDate as Date,
    transferDate: coerced.transferDate as Date,
    shareCount: coerced.shareCount as number,
    totalIssuedShares: coerced.totalIssuedShares as number,
    acquisitionCause: coerced.acquisitionCause as StockTransferInput["acquisitionCause"],
    decedentAcquisitionDate: coerced.decedentAcquisitionDate as Date | undefined,
    donorAcquisitionDate: coerced.donorAcquisitionDate as Date | undefined,
    preMergerAcquisitionDate: coerced.preMergerAcquisitionDate as Date | undefined,

    /**
     * §97의2① 이월과세 **본체(필요경비)**.
     *
     * ⚠️ **이 매핑을 빠뜨리면 zod를 통과한 값이 여기서 조용히 사라진다** — 명시 매핑이라
     *    TypeScript가 잡지 못하고(모두 optional), 폼·API·zod가 다 맞아도 **세액이 안 움직인다**
     *    (메모리 `feedback_explicit_prop_mapping_strip` ★★★).
     *    실제로 Phase 6 E2E가 이 누락을 잡아냈다 — anchor는 엔진을 직접 부르므로 못 잡는다.
     */
    donorRelation: coerced.donorRelation as StockTransferInput["donorRelation"],
    donorDeceased: coerced.donorDeceased as boolean | undefined,
    donorAcquisitionPrice: coerced.donorAcquisitionPrice as number | undefined,
    donorAcquisitionStdPrice: coerced.donorAcquisitionStdPrice as number | undefined,
    donorAcquisitionMethod: coerced.donorAcquisitionMethod as StockTransferInput["donorAcquisitionMethod"],
    donorAcquisitionMarketSamplePrice: coerced.donorAcquisitionMarketSamplePrice as number | undefined,
    donorAcquisitionMarketSampleDate: coerced.donorAcquisitionMarketSampleDate as Date | undefined,
    donorCapitalExpenditure: coerced.donorCapitalExpenditure as number | undefined,
    giftTaxAmount: coerced.giftTaxAmount as number | undefined,
    transferredAssetValue: coerced.transferredAssetValue as number | undefined,
    giftTaxableValue: coerced.giftTaxableValue as number | undefined,
    // ⑭ 가업상속공제 §97의2④ — 날짜 필드는 없다(상속개시일 = acquisitionDate). 빠지면 Zod 통과 후 엔진에 도달하지 않는다.
    //    lot 축(`acquisitionLots[].familyBusinessInheritance`)은 아래 `acquisitionLots` 통째 전달로 도달한다.
    familyBusinessInheritance: coerced.familyBusinessInheritance as StockTransferInput["familyBusinessInheritance"],
    cumulativeTransferRatio: coerced.cumulativeTransferRatio as number | undefined,
    blockShareholderRealEstateRatio: coerced.blockShareholderRealEstateRatio as number | undefined,
    blockShareholderOwnershipRatio: coerced.blockShareholderOwnershipRatio as number | undefined,
    // 🔴 **Date 변환 필수** — JSON 경유 후 string 이 도달하면 `Date < string` 이 silent false 가
    //    되어 영 §158② 3년 창이 **항상 통과**한다(계획서 검토 F-13).
    aggregationFirstTransferDate: toOptionalDate(coerced.aggregationFirstTransferDate),
    priorMajorShareholderTax: coerced.priorMajorShareholderTax as number | undefined,
    // 영 §158② 기신고분 합산 축 — 전부 number 라 Date 변환은 필요 없다.
    priorTransferPrice: coerced.priorTransferPrice as number | undefined,
    priorAcquisitionPrice: coerced.priorAcquisitionPrice as number | undefined,
    priorExpenses: coerced.priorExpenses as number | undefined,
    priorShareCount: coerced.priorShareCount as number | undefined,
    priorAggregationSourceCount: coerced.priorAggregationSourceCount as number | undefined,
    nblRatioOfCorpAssets: coerced.nblRatioOfCorpAssets as number | undefined,
    crossClause8TaxBase: coerced.crossClause8TaxBase as number | undefined,
    // ⑭ 특수관계인 등 고가양도·저가양수 가격 조정(법 §96③·영 §163⑩) — 10키. 빠뜨리면 Zod를 통과해도 엔진에 도달하지 않아
    //    조정이 **조용히 사라진다**(TypeScript 미감지). 키 목록 단일 소스 = `RELATED_PARTY_PRICE_BODY_KEYS` — anchor가 전수 대조한다.
    rpSaleCounterparty: coerced.rpSaleCounterparty as StockTransferInput["rpSaleCounterparty"],
    rpSaleMarketValue: coerced.rpSaleMarketValue as number | undefined,
    rpSaleJustifiableReason: coerced.rpSaleJustifiableReason as StockTransferInput["rpSaleJustifiableReason"],
    rpSaleCorpDisposition: coerced.rpSaleCorpDisposition as StockTransferInput["rpSaleCorpDisposition"],
    rpAcqCounterparty: coerced.rpAcqCounterparty as StockTransferInput["rpAcqCounterparty"],
    rpAcqVenue: coerced.rpAcqVenue as StockTransferInput["rpAcqVenue"],
    rpAcqWholeSold: coerced.rpAcqWholeSold as StockTransferInput["rpAcqWholeSold"],
    rpAcqMarketValue: coerced.rpAcqMarketValue as number | undefined,
    rpAcqJustifiableReason: coerced.rpAcqJustifiableReason as StockTransferInput["rpAcqJustifiableReason"],
    rpAcqGiftTaxed: coerced.rpAcqGiftTaxed as StockTransferInput["rpAcqGiftTaxed"],
    rpAcqCorpDisposition: coerced.rpAcqCorpDisposition as StockTransferInput["rpAcqCorpDisposition"],
    rpAcqCorpDispositionAmount: coerced.rpAcqCorpDispositionAmount as number | undefined,
    transferPriceMode: coerced.transferPriceMode as StockTransferInput["transferPriceMode"],
    transferActualInputMode: coerced.transferActualInputMode as StockTransferInput["transferActualInputMode"],
    perShareTransferPrice: coerced.perShareTransferPrice as number | undefined,
    transferTotalPrice: coerced.transferTotalPrice as number | undefined,
    exchangePropertyValue: coerced.exchangePropertyValue as number | undefined,
    exchangeDebtRelief: coerced.exchangeDebtRelief as number | undefined,
    exchangeCash: coerced.exchangeCash as number | undefined,
    acquisitionMode: coerced.acquisitionMode as StockTransferInput["acquisitionMode"],
    perShareAcquisitionPrice: coerced.perShareAcquisitionPrice as number | undefined,
    // ⑭ 취득가액 실가 입력 방식 + 합계. 누락 시 total 모드가 **조용히 1주당 단가로** 떨어진다
    //    (엔진은 자기 기본값으로 돌고 아무도 실패하지 않는다). anchor AT-W3.
    acquisitionActualInputMode:
      coerced.acquisitionActualInputMode as StockTransferInput["acquisitionActualInputMode"],
    acquisitionTotalPrice: coerced.acquisitionTotalPrice as number | undefined,
    // ⑭ §163⑩1호 증여의제이익 가산 — 누락 시 가산 없이 조용히 계산된다
    deemedProfit453: coerced.deemedProfit453 as number | undefined,
    deemedProfit453HeldShares: coerced.deemedProfit453HeldShares as number | undefined,
    // ⑭ §163⑩1호 과세받은 증여재산가액 가산·차감 — 객체 통째(Date 없음). 누락 시 가감 없이 조용히 계산된다
    taxedGiftAdjustment: coerced.taxedGiftAdjustment as StockTransferInput["taxedGiftAdjustment"],
    // ⑭ §163①5호 분할 취득 1주당 취득원가 — 객체 통째(Date 없음). 누락 시 입력이 엔진에 닿지 않고 1주당 단가로 조용히 계산된다. lot 축은 `acquisitionLots` 통째 전달로 도달한다
    splitAcquisition: coerced.splitAcquisition as StockTransferInput["splitAcquisition"],
    // ⑭ §118의17⑤ — 중첩 객체라 `coerceDates`가 날짜를 바꾸지 않는다. 여기서 Date로 바꾼다
    exitTaxReentry: toExitTaxReentry(coerced.exitTaxReentry),
    transferDatePriceAvg1Month: coerced.transferDatePriceAvg1Month as number | undefined,
    acquisitionDatePriceAvg1Month: coerced.acquisitionDatePriceAvg1Month as number | undefined,
    transferStdInputMode: coerced.transferStdInputMode as "direct" | "daily" | undefined,
    listingStdInputMode: coerced.listingStdInputMode as "direct" | "daily" | undefined,
    listingDate: coerced.listingDate as Date | undefined,
    listingDatePriceAvg1Month: coerced.listingDatePriceAvg1Month as number | undefined,
    acquiredBeforeListing: coerced.acquiredBeforeListing as boolean,
    postListingDetail: coerced.postListingDetail as import("@/lib/tax-engine/stock-transfer/types/stock-transfer.types").PostListingDetailInput | undefined,
    tradingHaltAtTransfer: coerced.tradingHaltAtTransfer as boolean,
    tradingHaltTransferOnly: coerced.tradingHaltTransferOnly as boolean | undefined,
    tradingHaltAtAcquisition: coerced.tradingHaltAtAcquisition as boolean | undefined,
    transferYearNetIncomePerShare: coerced.transferYearNetIncomePerShare as number | undefined,
    transferYearNetAssetPerShare: coerced.transferYearNetAssetPerShare as number | undefined,
    listingYearNetIncomePerShare: coerced.listingYearNetIncomePerShare as number | undefined,
    listingYearNetAssetPerShare: coerced.listingYearNetAssetPerShare as number | undefined,
    acquisitionYearNetIncomePerShare: coerced.acquisitionYearNetIncomePerShare as number | undefined,
    acquisitionYearNetAssetPerShare: coerced.acquisitionYearNetAssetPerShare as number | undefined,
    // 소칙 §81④ 1호 월할 가산 (전전사업연도 평가 + 직전사업연도 월수)
    prePriorYearNetIncomePerShare: coerced.prePriorYearNetIncomePerShare as number | undefined,
    prePriorYearNetAssetPerShare: coerced.prePriorYearNetAssetPerShare as number | undefined,
    priorBizYearMonths: coerced.priorBizYearMonths as number | undefined,
    // [B-4 §165⑨ 본체] 명시 매핑 필수 (⑭ silent strip 방지)
    unlistedSameBizYearToggle: coerced.unlistedSameBizYearToggle as boolean | undefined,
    bookLost: coerced.bookLost as boolean,
    faceValuePerShare: coerced.faceValuePerShare as number | undefined,
    // [사례 49] 취득시 장부분실 액면가 + 양도시 §165④ 보충 평가
    acqFaceValueOnly: coerced.acqFaceValueOnly as boolean | undefined,
    acqFaceValuePerShare: coerced.acqFaceValuePerShare as number | undefined,
    netAssetOnlyReason: coerced.netAssetOnlyReason as StockTransferInput["netAssetOnlyReason"],
    acquisitionNetAssetOnlyReason: coerced.acquisitionNetAssetOnlyReason as StockTransferInput["acquisitionNetAssetOnlyReason"],
    listingNetAssetOnlyReason: coerced.listingNetAssetOnlyReason as StockTransferInput["listingNetAssetOnlyReason"],
    expenseMode: coerced.expenseMode as StockTransferInput["expenseMode"],
    actualExpenses: coerced.actualExpenses as number | undefined,
    filingType: coerced.filingType as StockTransferInput["filingType"],
    filingDate: coerced.filingDate as Date,
    isElectronicFiling: coerced.isElectronicFiling as boolean,
    filingViolation: coerced.filingViolation as StockTransferInput["filingViolation"],
    isFraudulent: coerced.isFraudulent as boolean,
    isInternationalTransaction: coerced.isInternationalTransaction as boolean,
    lateFilingNotified: coerced.lateFilingNotified as boolean | undefined,
    // 가산세 상세 — 국세기본법 §47조의3①「과소신고납부세액등」 차감 · §47조의4 납부지연
    originalFiledTax: coerced.originalFiledTax as number | undefined,
    priorPaidTax: coerced.priorPaidTax as number | undefined,
    interestSurcharge: coerced.interestSurcharge as number | undefined,
    fraudulentPortion: coerced.fraudulentPortion as number | undefined,
    unpaidTax: coerced.unpaidTax as number | undefined,
    paymentDeadline: coerced.paymentDeadline as Date | undefined,
    actualPaymentDate: coerced.actualPaymentDate as Date | undefined,
    // 가산세 직접 입력 (⑭ — TypeScript 미감지)
    manualFilingPenalty: coerced.manualFilingPenalty as number | undefined,
    manualLatePaymentPenalty: coerced.manualLatePaymentPenalty as number | undefined,
    // 의제취득일 전 매수 (영 §176의2④ — Z-1)
    preDeemedActualPricePerShare: coerced.preDeemedActualPricePerShare as number | undefined,
    preDeemedPpiRatio: coerced.preDeemedPpiRatio as number | undefined,
    // 분할·다건 lot ① 비교 방식 (⑭ — TypeScript 미감지)
    preDeemedLotClause1: coerced.preDeemedLotClause1 as StockTransferInput["preDeemedLotClause1"],
    // R-1' 매매사례가액
    acquisitionMarketSamplePrice: coerced.acquisitionMarketSamplePrice as number | undefined,
    acquisitionMarketSampleDate: coerced.acquisitionMarketSampleDate as Date | undefined,
    // R-2 자본조정
    capitalAdjustments: coerced.capitalAdjustments as StockTransferInput["capitalAdjustments"],
    realEstateGroupBasicDeductionUsed: coerced.realEstateGroupBasicDeductionUsed as number,

    // ── split 모드 (분할 매수·분할 양도 + lots-only 모드 합성) ──
    // ⑭ 동기화 지점 — TypeScript 미감지
    acquisitionLots: coerced.acquisitionLots as StockTransferInput["acquisitionLots"],
    transferLots: coerced.transferLots as StockTransferInput["transferLots"],
    costAllocationMethod: coerced.costAllocationMethod as StockTransferInput["costAllocationMethod"],
    specificMatchings: coerced.specificMatchings as StockTransferInput["specificMatchings"],

    // [부담부증여 전용 ⑭] 증여재산 평가액 C — §159 개산공제 base 안분 분모 (분자 B = transferPrice)
    // TypeScript 미감지 — grep 자가점검 대상 (⑭ 동기화 지점)
    burdenedGiftValuationAmount: coerced.burdenedGiftValuationAmount as number | undefined,
  };
}