/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — **범위 술어 + 평가 단일 소스** (부동산 양도세)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §3.2 · §4.2 (PR-2)
 *
 * 법령: 소득세법 §96③(양도가액 조정) · 소득세법 시행령 §163⑩(취득가액 가감) — 엔진은 `adjustRelatedPartyPrice` leaf가 한다.
 *
 * ## 이 파일이 하는 일
 * 1. **범위 술어** — v1은 「부동산 단건 일반 경로」(토지·건물·주택, 양도가액이 하나로 정해지는 구조)만 지원한다.
 *    양도가액을 파트별로 나누거나(다필지·겸용·토지/건물 분리·일괄·재개발·지분) 별도 평가하는 구조는 조정값을 어느 파트에
 *    넣을지 정하는 **자동 안분**이 되므로 막는다(자동 안분 fallback 금지). 취득측은 취득원인이 매매이고 실지거래가액 모드일 때만 연다.
 * 2. **평가** — 범위 안이면 leaf를 불러 조정 결과(echo)와 «범위 밖(unsupported)» 이유를 돌려준다.
 *
 * ## 단일 소스 — ⑫(Zod refine) · route 치환 · (PR-4) ⑧ validate가 모두 `evaluateRelatedPartyPrice` 하나를 쓴다
 * 술어가 갈리면 「UI는 통과, 서버는 차단」(또는 반대) 모순이 생긴다. 입력은 **API 본문(body) 모양**이다 —
 * ⑧은 ④(payload 변환) 결과를 같은 함수에 넣는다.
 *
 * ## 3중 패턴 — 상대방 미지정(undefined)은 `"none"`이다 (⑫·route·⑧ 모두 `?? "none"`)
 */
import { toDate } from "@/lib/api/date-coerce";
import {
  adjustRelatedPartyPrice,
  asksUnrelatedCorpDisposition,
  relatedPartyCounterpartyOf,
  type RelatedPartyCounterparty,
  type RelatedPartyFact,
  type RelatedPartyJustifiableReason,
  type RelatedPartyPriceAdjustment,
  type RelatedPartyUnsupportedCode,
} from "@/lib/tax-engine/related-party-price-adjustment";

/** API 본문의 신규 키 10개 — ⑫ 스키마·⑬ body spread·route 치환이 같은 목록을 쓴다(누락 시 침묵 strip). */
export const RELATED_PARTY_PRICE_BODY_KEYS = [
  "rpSaleCounterparty",
  "rpSaleMarketValue",
  "rpSaleJustifiableReason",
  "rpSaleCorpDisposition",
  "rpAcqCounterparty",
  "rpAcqMarketValue",
  "rpAcqJustifiableReason",
  "rpAcqGiftTaxed",
  "rpAcqCorpDisposition",
  "rpAcqCorpDispositionAmount",
] as const;

export type RelatedPartyBodyKey = (typeof RELATED_PARTY_PRICE_BODY_KEYS)[number];

type Body = Record<string, unknown>;

export type RelatedPartyStructureCode =
  | "asset_type"
  | "companion"
  | "parcels"
  | "burdened_gift"
  | "share"
  | "expropriation_auction"
  | "land_building_split"
  | "carryover_debt"
  | "special_valuation"
  | "acq_cause"
  | "acq_mode"
  | "acq_price_required"
  | "acq_partial_area";

/** 구조 차단 문구 — 코드별 한 줄(⑧ 안내·⑫ 400이 같은 문구). */
export const RELATED_PARTY_STRUCTURE_MESSAGES: Record<RelatedPartyStructureCode, string> = {
  asset_type:
    "특수관계인 가격 조정은 토지·건물·주택 단건만 지원합니다 — 이 자산 유형은 양도가액을 파트로 나누거나 별도로 평가하는 구조라 자동 조정하지 않습니다",
  companion: "함께 양도하는 자산이 있는 일괄양도는 양도가액을 안분하는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  parcels: "다필지 양도는 양도가액을 필지별로 안분하는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  burdened_gift: "부담부증여 양도는 채무 인수분만 양도로 보는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  share: "지분 양도는 물건 전체 양도가액과 지분 몫을 나누는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  expropriation_auction: "수용·공매 양도는 보상액·경락가액이 양도가액이라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  land_building_split:
    "토지·건물을 나누어 계산하는 구조(별개 취득·소유자 분리·구분 양도가액, 같은 날 취득 주택의 배율 초과 부수토지 분리 등)는 조정값을 어느 파트에 넣을지 정하는 안분이 필요해 자동 적용하지 않습니다",
  carryover_debt: "이월과세 중 당초 증여 때 인수한 채무 부분은 증여분·매입분으로 나누는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  special_valuation:
    "겸용주택·일반건물·상업용건물·재개발·의제취득일 전 매수·가업상속 등 별도 평가 구조는 특수관계인 가격 조정을 자동 적용하지 않습니다",
  acq_cause: "취득가액 가산(영 §163⑩)은 취득원인이 매매일 때만 지원합니다 — 상속·증여·이월과세·자기건설 취득은 자동 적용하지 않습니다",
  acq_mode:
    "취득가액 가산(영 §163⑩)은 실지거래가액으로 취득가액을 정할 때만 지원합니다 — 환산·감정·매매사례 취득가액은 자동 적용하지 않습니다",
  acq_price_required: "취득가액 가산은 실제 지급한 대가(취득가액)를 입력해야 판정할 수 있습니다",
  acq_partial_area:
    "일부 양도(면적 「일부 양도」)는 상증법 §35 증여재산가액을 그 취득 거래 전체로 계산한 뒤(상증법 §43②) 양도한 부분만 더해야 해 취득가액 가산(영 §163⑩1호)을 자동 적용하지 않습니다 — 거래 상대방을 «해당 없음»으로 바꾸고 양도분 취득가액은 직접 확인하세요",
};

export interface RelatedPartyStructureIssue {
  code: RelatedPartyStructureCode;
  message: string;
}

const present = (v: unknown): boolean => v !== undefined && v !== null;
const nonEmpty = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : present(v));
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

const counterpartyOf = relatedPartyCounterpartyOf;

const issue = (code: RelatedPartyStructureCode): RelatedPartyStructureIssue => ({ code, message: RELATED_PARTY_STRUCTURE_MESSAGES[code] });

/** 양쪽 공통 — 양도가액이 하나로 정해지는 단건 일반 경로인가. 아니면 첫 이유. */
export function relatedPartyCommonStructureIssue(b: Body): RelatedPartyStructureIssue | null {
  const type = b.propertyType;
  if (type !== "housing" && type !== "land" && type !== "building") return issue("asset_type");
  if (nonEmpty(b.companionAssets)) return issue("companion");
  if (nonEmpty(b.parcels)) return issue("parcels");
  if (b.transferType === "burdened_gift" || b.acquisitionCause === "burdened_gift") return issue("burdened_gift");
  if ((present(b.ownershipRatio) && b.ownershipRatio !== 1) || present(b.totalPropertyTransferPrice)) return issue("share");
  if (
    b.transferCause === "public_expropriation" ||
    b.isAuctionTransfer === true ||
    present(b.housingCompensationTotal) ||
    present(b.splitLandCompensationTotal)
  )
    return issue("expropriation_auction");
  if (
    present(b.landAcquisitionDate) ||
    b.isSeparateAcquisition === true ||
    (present(b.selfOwns) && b.selfOwns !== "both") ||
    present(b.landTransferPrice) ||
    present(b.buildingTransferPrice) ||
    b.saleSplitMode === "actual" ||
    b.saleSplitMode === "appraisal" ||
    present(b.carryoverGiftEvent) ||
    present(b.landCarryoverPart) ||
    present(b.buildingCarryoverPart)
  )
    return issue("land_building_split");
  const debt = (b.carryoverTaxation as { giftAssumedDebt?: unknown } | undefined)?.giftAssumedDebt;
  if (typeof debt === "number" && debt !== 0) return issue("carryover_debt");
  if (
    present(b.mixedUse) ||
    present(b.generalBuildingValuation) ||
    nonEmpty(b.generalBuildingShares) ||
    present(b.commercialBuildingValuation) ||
    present(b.redevelopment) ||
    present(b.preDeemedPurchase) ||
    present(b.familyBusinessInheritance)
  )
    return issue("special_valuation");
  return null;
}

/** 취득측 전용 — 취득원인이 매매이고 실지거래가액 모드이며 실제 대가가 있는가. */
export function relatedPartyAcquisitionStructureIssue(b: Body): RelatedPartyStructureIssue | null {
  const cause = b.acquisitionCause;
  if ((cause !== undefined && cause !== "purchase") || b.isSelfBuilt === true) return issue("acq_cause");
  const method = b.acquisitionMethod;
  if (b.useEstimatedAcquisition === true || (method !== undefined && method !== "actual")) return issue("acq_mode");
  // 일부 양도 — ④가 §35 경로 취득 상대방일 때만 싣는 사실(`rpAcqPartialArea`). 취득가액이 양도분이라 §35 기준금액(시가 30%·3억)이 거래 전체와 어긋난다
  if (b.rpAcqPartialArea === true) return issue("acq_partial_area");
  if (num(b.acquisitionPrice) <= 0) return issue("acq_price_required");
  return null;
}

/** 이 요청이 가격 조정을 쓰는가(양쪽 중 한 쪽이라도 상대방을 골랐는가). */
export function isRelatedPartyPriceRequested(b: Body): boolean {
  return counterpartyOf(b.rpSaleCounterparty) !== "none" || counterpartyOf(b.rpAcqCounterparty) !== "none";
}

export interface RelatedPartyScopeIssue {
  /** 본문 키(⑫ path · ⑧ 필드) */
  path: RelatedPartyBodyKey;
  message: string;
  /** 구조 차단이면 구조 코드, leaf의 범위 밖이면 leaf 코드 */
  code: RelatedPartyStructureCode | RelatedPartyUnsupportedCode;
}

export interface RelatedPartyPriceEvaluation {
  sale?: RelatedPartyPriceAdjustment;
  purchase?: RelatedPartyPriceAdjustment;
  /** 비어 있지 않으면 ⑧·⑫가 막는다 — route는 이 경우 치환하지 않고 400이다. */
  issues: RelatedPartyScopeIssue[];
  /** 조정 후 양도가액 — 조정이 없으면 본문 `transferPrice` 그대로 */
  adjustedTransferPrice: number;
  /** 조정 후 취득가액 — 조정이 없으면 본문 `acquisitionPrice` 그대로 */
  adjustedAcquisitionPrice: number;
}

/** leaf의 범위 밖 코드 → 그 이유를 고칠 입력 칸 */
export const UNSUPPORTED_PATH: Record<RelatedPartyUnsupportedCode, { sale: RelatedPartyBodyKey; purchase: RelatedPartyBodyKey }> = {
  before_effective_date: { sale: "rpSaleCounterparty", purchase: "rpAcqCounterparty" },
  market_value_required: { sale: "rpSaleMarketValue", purchase: "rpAcqMarketValue" },
  related_corp_not_above_market: { sale: "rpSaleCounterparty", purchase: "rpAcqCounterparty" },
  corp_disposition_required: { sale: "rpSaleCorpDisposition", purchase: "rpAcqCorpDisposition" },
  unrelated_corp_disposition_unsupported: { sale: "rpSaleCorpDisposition", purchase: "rpAcqCorpDisposition" },
  justifiable_reason_required: { sale: "rpSaleJustifiableReason", purchase: "rpAcqJustifiableReason" },
  gift_taxed_required: { sale: "rpAcqGiftTaxed", purchase: "rpAcqGiftTaxed" },
  corp_disposition_amount_required: { sale: "rpAcqCorpDispositionAmount", purchase: "rpAcqCorpDispositionAmount" },
};

function dateOrNull(v: unknown): Date | null {
  try {
    return toDate(v, "tradeDate");
  } catch {
    return null; // 날짜 자체의 오류는 기본 필드 검증이 따로 말한다
  }
}

/**
 * 양도측에서 법인세법 §67 처분 유무를 묻는가 — 특수관계법인(법 §96③1호) 또는 특수관계 없는 법인 + 2026.1.1. 이후 양도(§96③2호 나목).
 * ⑤ 노출의 단일 소스다(leaf의 `asksUnrelatedCorpDisposition`과 같은 날짜 술어). 양도일이 읽히지 않으면 묻지 않는다.
 */
export function relatedPartySaleAsksDisposition(counterparty: RelatedPartyCounterparty, saleDate: unknown): boolean {
  if (counterparty === "related_corp") return true;
  const date = dateOrNull(saleDate);
  return date !== null && asksUnrelatedCorpDisposition(counterparty, date);
}

/**
 * 가격 조정 평가 — 구조 범위 → leaf 순서. 어느 쪽이든 «범위 밖»이면 issues에 담고 그 쪽 조정은 하지 않는다.
 * 상대방이 `none`이면 그 쪽은 평가하지 않는다(echo도 없다).
 */
export function evaluateRelatedPartyPrice(b: Body): RelatedPartyPriceEvaluation {
  const transferPrice = num(b.transferPrice);
  const acquisitionPrice = num(b.acquisitionPrice);
  const out: RelatedPartyPriceEvaluation = {
    issues: [],
    adjustedTransferPrice: transferPrice,
    adjustedAcquisitionPrice: acquisitionPrice,
  };

  const saleCp = counterpartyOf(b.rpSaleCounterparty);
  const acqCp = counterpartyOf(b.rpAcqCounterparty);
  if (saleCp === "none" && acqCp === "none") return out;

  const common = relatedPartyCommonStructureIssue(b);

  if (saleCp !== "none") {
    const tradeDate = dateOrNull(b.transferDate);
    if (common) out.issues.push({ path: "rpSaleCounterparty", ...common });
    else if (tradeDate) {
      const r = adjustRelatedPartyPrice({
        side: "sale",
        counterparty: saleCp,
        contractPrice: transferPrice,
        marketValue: num(b.rpSaleMarketValue),
        justifiableReason: b.rpSaleJustifiableReason as RelatedPartyJustifiableReason | undefined,
        corpDisposition: b.rpSaleCorpDisposition as RelatedPartyFact | undefined,
        tradeDate,
      });
      if (r.status === "unsupported" && r.unsupportedCode)
        out.issues.push({ path: UNSUPPORTED_PATH[r.unsupportedCode].sale, code: r.unsupportedCode, message: r.message ?? "" });
      else {
        out.sale = r;
        out.adjustedTransferPrice = r.adjustedPrice;
      }
    }
  }

  if (acqCp !== "none") {
    const tradeDate = dateOrNull(b.acquisitionDate);
    const structure = common ?? relatedPartyAcquisitionStructureIssue(b);
    if (structure) out.issues.push({ path: "rpAcqCounterparty", ...structure });
    else if (tradeDate) {
      const r = adjustRelatedPartyPrice({
        side: "purchase",
        counterparty: acqCp,
        contractPrice: acquisitionPrice,
        marketValue: num(b.rpAcqMarketValue),
        justifiableReason: b.rpAcqJustifiableReason as RelatedPartyJustifiableReason | undefined,
        corpDisposition: b.rpAcqCorpDisposition as RelatedPartyFact | undefined,
        corpDispositionAmount: typeof b.rpAcqCorpDispositionAmount === "number" ? b.rpAcqCorpDispositionAmount : undefined,
        giftTaxed: b.rpAcqGiftTaxed as RelatedPartyFact | undefined,
        tradeDate,
      });
      if (r.status === "unsupported" && r.unsupportedCode)
        out.issues.push({ path: UNSUPPORTED_PATH[r.unsupportedCode].purchase, code: r.unsupportedCode, message: r.message ?? "" });
      else {
        out.purchase = r;
        out.adjustedAcquisitionPrice = r.adjustedPrice;
      }
    }
  }

  return out;
}

/** 다건 합산에서 이 키들이 값을 가지면 거부하는 문구(⑫ `MULTI_REJECT_RULES`). */
export const MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE =
  "다건 합산은 특수관계인 가격 조정(소득세법 §96③·시행령 §163⑩)을 지원하지 않습니다";
