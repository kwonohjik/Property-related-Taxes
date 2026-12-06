/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — **범위 술어 + 평가 단일 소스** (주식 양도세)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §3.3 · §4.2 · §7.3 (PR-3)
 *
 * 법령: 소득세법 §96③(양도가액 조정) · 소득세법 시행령 §163⑩(취득가액 가산) — 계산은 `adjustRelatedPartyPrice` leaf가 한다.
 *
 * ## 단일 소스 — ⑫(Zod refine) · 엔진 STEP 훅(`stock-related-party-adjust.ts`) · (PR-6) ⑧ validate가 이 함수 하나를 쓴다
 * 입력은 **API 본문(body) 모양**이다 — 날짜는 string 또는 Date(`toDate`), 엔진은 `StockTransferInput`을 그대로 넘긴다.
 * 부동산 `evaluateRelatedPartyPrice`와 같은 모양의 결과(`RelatedPartyPriceEvaluation`)를 돌려준다.
 *
 * ## v1 범위 (밖은 조용히 무시하지 않고 막는다 — 자동 안분 fallback 금지)
 * - 단건(`lotsMode` single)만 — 분할·다건 lot은 양도가액·취득가액을 lot별로 나누는 구조라 조정값을 어느 lot에 넣을지 정하는 안분이 된다.
 * - 양도측은 실지거래가액(`transferPriceMode === "actual"`) — 교환 양도는 거래대가가 하나의 가격이 아니다.
 * - 취득측은 취득원인이 매매이고 실지거래가액 모드일 때만 — 영 §163⑩은 «실지거래가액»(법 §97①1호 가목)에 더하는 규정이다.
 * - 상장주식의 증권시장 거래는 **거래 한 건마다 그 거래의 장소**로 막는다 — 상증법 시행령 §26①2호 가목이 증권시장에서 거래된
 *   상장주식을 §35 대상에서 빼고(영 §33②1호의 시간외시장 — 상증칙 §10의6: 시간외대량매매, 당일 종가 매매 제외 — 은 제외), 나목이 다자간매매체결회사 거래 일부를 뺀다.
 *   · 양도측: 양도 거래 장소(`isOnMarketTransaction`) — 시간외시장을 구분하지 못해(V-26) 장내 전체를 막는다. 장외(`false`)는 §35 대상이다.
 *     단 상대방이 특수관계법인(법 §96③1호 — 법인세법 §67 소득처분 시 같은 법 §52 시가로 대체, §35 무관)이면 장내 양도도 허용한다(사용자 결정 2026-12-02).
 *     법인세법 시행령 §89①은 정규장 거래가격(불특정다수 거래가격)이 시가일 수 있다는 뜻이지 1호를 배제하는 문언이 아니다.
 *   · 취득측: **취득 거래 장소(`rpAcqVenue`)** — 정규장(시간외 종가·단일가 포함)·시간외대량매매(당일 종가 제외)·다자간매매체결회사·장외로 구분해 입력받는다.
 *     정규장은 막고, 시간외대량매매·장외는 허용하며, 다자간매매체결회사는 2026.2.27. 이후 취득이면 나목의 매매가격 결정방법을 구분하지 못해 막고 그 전 취득은 허용한다. 미선택은 막는다(자동 채움 없음).
 *     단 상대방이 특수관계법인(영 §163⑩2호 — 법인세법 §67 소득처분 가산, §35 무관)이면 장소를 묻지 않고 정규장도 허용한다.
 *   양도 장소와 취득 장소는 서로 영향을 주지 않는다(코스피 주식을 장외로 취득해 장내에서 양도하면 취득측만 §35 대상).
 *
 * ## 3중 패턴 — 상대방 미지정(undefined)은 `"none"`이다 (⑫ · 엔진 · ⑧ 모두 `?? "none"`)
 */
import { toDate } from "@/lib/api/date-coerce";
import {
  UNSUPPORTED_PATH,
  isRelatedPartyPriceRequested,
  type RelatedPartyBodyKey,
  type RelatedPartyPriceEvaluation as RealEstateEvaluation,
} from "@/lib/calc/related-party-price-scope";
import { RELATED_PARTY_PRICE } from "@/lib/tax-engine/legal-codes/related-party-price";
import { isAtsClauseNaApplicable, isListedStockMarketType } from "@/lib/tax-engine/stock-transfer/stock-related-party-acq-venue";
import {
  adjustRelatedPartyPrice,
  relatedPartyCounterpartyOf,
  type RelatedPartyFact,
  type RelatedPartyJustifiableReason,
  type RelatedPartyUnsupportedCode,
} from "@/lib/tax-engine/related-party-price-adjustment";

type Body = Record<string, unknown>;

export type StockRelatedPartyStructureCode =
  | "lots"
  | "burdened_gift"
  | "listed_on_market"
  | "acq_venue_required"
  | "acq_listed_regular"
  | "acq_listed_ats"
  | "exchange"
  | "price_not_integer"
  | "acq_cause"
  | "acq_mode"
  | "acq_price_required"
  | "acq_whole_sold_required"
  | "acq_partial_sale";

/** 구조 차단 문구 — 코드별 한 줄(⑧ 안내·⑫ 400·엔진 throw가 같은 문구). */
export const STOCK_RELATED_PARTY_STRUCTURE_MESSAGES: Record<StockRelatedPartyStructureCode, string> = {
  lots: "분할·다건 매수·매도(lot) 입력은 양도가액·취득가액을 lot별로 나누는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  burdened_gift: "부담부증여 양도는 채무 인수분만 양도로 보는 구조라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  listed_on_market:
    `증권시장에서 양도한 상장주식은 ${RELATED_PARTY_PRICE.INH_DECREE26_1_2}에 따라 상증법 §35 대상이 아니므로 특수관계법인(${RELATED_PARTY_PRICE.SEC96_3_CLAUSE1}) 외의 상대방은 자동 적용하지 않습니다(시간외대량매매·다자간매매체결회사 거래는 대상일 수 있으나 양도 거래 장소는 구분하지 못합니다) — 확인이 필요합니다`,
  acq_venue_required:
    `상장주식은 취득 거래 장소(정규장·시간외대량매매·다자간매매체결회사·장외)를 선택하세요 — ${RELATED_PARTY_PRICE.INH_DECREE26_1_2}는 증권시장에서 거래된 상장주식(시간외대량매매 제외)을 상증법 §35 대상에서 뺍니다`,
  acq_listed_regular:
    `증권시장에서 취득한 상장주식(정규장 · 시간외 종가·단일가 매매 · 당일 종가 시간외대량매매)은 ${RELATED_PARTY_PRICE.INH_DECREE26_1_2} 가목에 따라 상증법 §35 대상이 아니라 취득가액 가산을 적용하지 않습니다 — 당일 종가가 아닌 시간외대량매매나 장외에서 취득했다면 취득 거래 장소를 바꾸세요`,
  acq_listed_ats:
    `2026.2.27. 이후 다자간매매체결회사를 통해 취득한 상장주식은 매매가격 결정방법에 따라 ${RELATED_PARTY_PRICE.INH_DECREE26_1_2} 나목으로 상증법 §35 대상에서 빠질 수 있으나 이 계산기에서 구분하지 못해 자동 적용하지 않습니다 — 확인이 필요합니다`,
  exchange: "교환 양도(부동산·채무면제·현금 합계)는 거래대가가 하나의 가격이 아니라 특수관계인 가격 조정을 자동 적용하지 않습니다",
  price_not_integer: "특수관계인 가격 조정은 거래대가가 원 단위 정수로 정해질 때만 지원합니다",
  acq_cause: "§35 저가양수·법인 소득처분의 자동 가산(영 §163⑩)은 취득원인이 매매일 때만 지원합니다 — 상속·증여·이월과세·합병분할·증자 취득은 자동 적용하지 않습니다",
  acq_whole_sold_required: "이 거래로 취득한 주식을 이번에 모두 양도하는지 선택하세요 — 상증법 §35 증여재산가액은 거래 전체로 계산합니다",
  acq_partial_sale:
    "이 거래로 취득한 주식 중 일부만 양도하면 상증법 §35 증여재산가액을 거래 전체로 계산한 뒤(상증법 §43②) 양도한 주식분만 더해야 해 자동 가산하지 않습니다 — 거래 상대방을 «해당 없음»으로 바꾸고, 과세받은 증여재산가액을 「과세받은 증여재산가액 (가산·차감, 소득세법 시행령 §163⑩1호)」 칸에 적용 조문 §35와 과세 대상 주식수로 입력하세요",
  acq_mode: "§35 저가양수·법인 소득처분의 자동 가산(영 §163⑩)은 실지거래가액으로 취득가액을 정할 때만 지원합니다 — 환산·매매사례 취득가액은 자동 적용하지 않습니다",
  acq_price_required: "취득가액 가산은 실제 지급한 대가(취득가액)를 입력해야 판정할 수 있습니다",
};

/** 단건 route에서만 쓰는 키(다종목 합산·국외주식·국외전출세 요청에서는 거부) — 문구 */
export const STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE =
  "특수관계인 가격 조정(소득세법 §96③·시행령 §163⑩)은 국내 주식 단건 계산에서만 지원합니다 — 다종목 합산·국외주식·국외전출세는 지원하지 않습니다";

/** 이 파일이 더하는 본문 키 — 취득 거래 장소(상장주식 취득측 한정). 부동산과 공유하는 `RELATED_PARTY_PRICE_BODY_KEYS`에는 없다 */
export type StockRelatedPartyBodyKey = RelatedPartyBodyKey | "rpAcqVenue" | "rpAcqWholeSold";

export interface StockRelatedPartyScopeIssue {
  /** 본문 키(⑫ path · ⑧ 필드) */
  path: StockRelatedPartyBodyKey;
  message: string;
  /** 구조 차단이면 구조 코드, leaf의 범위 밖이면 leaf 코드 */
  code: StockRelatedPartyStructureCode | RelatedPartyUnsupportedCode;
}

/** 부동산 평가 결과와 같은 모양 — issue 코드만 주식 구조 코드를 쓴다 */
export type RelatedPartyPriceEvaluation = Omit<RealEstateEvaluation, "issues"> & { issues: StockRelatedPartyScopeIssue[] };

export interface StockRelatedPartyStructureIssue {
  code: StockRelatedPartyStructureCode;
  message: string;
}

const present = (v: unknown): boolean => v !== undefined && v !== null;
const nonEmpty = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : present(v));
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

const counterpartyOf = relatedPartyCounterpartyOf;

const issue = (code: StockRelatedPartyStructureCode): StockRelatedPartyStructureIssue => ({
  code,
  message: STOCK_RELATED_PARTY_STRUCTURE_MESSAGES[code],
});

/**
 * 조정 전 양도가액 — 엔진 STEP 2 실가 분기와 **같은 식**이다(`transferActualInputMode ?? "per_share"`).
 * 교환 양도는 이 함수의 대상이 아니다(구조 차단).
 */
export function stockContractTransferPrice(b: Body): number {
  return b.transferActualInputMode === "total" ? num(b.transferTotalPrice) : num(b.perShareTransferPrice) * num(b.shareCount);
}

/**
 * 조정 전 실지거래가액 취득가액 — 엔진 `actualAcquisitionTotal`과 **같은 식**이다
 * (`acquisitionActualInputMode === "total"`이면 합계 직접, 아니면 1주당 × 주식수).
 */
export function stockContractAcquisitionPrice(b: Body): number {
  return b.acquisitionActualInputMode === "total" ? num(b.acquisitionTotalPrice) : num(b.perShareAcquisitionPrice) * num(b.shareCount);
}

/** 양쪽 공통 — 단건인가. 아니면 첫 이유. 상장 거래 장소는 양도·취득이 각자 판정한다(양도 `listed_on_market` · 취득 `rpAcqVenue`). */
export function stockRelatedPartyCommonStructureIssue(b: Body): StockRelatedPartyStructureIssue | null {
  if (
    nonEmpty(b.acquisitionLots) ||
    nonEmpty(b.transferLots) ||
    nonEmpty(b.specificMatchings) ||
    present(b.costAllocationMethod) ||
    b.acquisitionActualInputMode === "lots"
  )
    return issue("lots");
  if (present(b.burdenedGiftValuationAmount)) return issue("burdened_gift");
  return null;
}

/**
 * 양도측 전용 — 상장주식을 증권시장(양도 거래 장소 장내)에서 양도했다면 상대방이 특수관계법인(법 §96③1호)일 때만 통과하고,
 * 실지거래가액 양도이며 정수인가. 상대방을 고르지 않았으면(`none`) 장내 판정은 걸지 않는다(폼이 «구조 차단 안내»로 섹션을 접지 않도록 —
 * 평가는 상대방을 고른 쪽만 부른다).
 */
export function stockRelatedPartySaleStructureIssue(b: Body): StockRelatedPartyStructureIssue | null {
  const saleCp = counterpartyOf(b.rpSaleCounterparty);
  if (isListedStockMarketType(b.marketType) && b.isOnMarketTransaction !== false && saleCp !== "none" && saleCp !== "related_corp") return issue("listed_on_market");
  if (b.transferPriceMode === "exchange") return issue("exchange");
  if (!Number.isSafeInteger(stockContractTransferPrice(b))) return issue("price_not_integer");
  return null;
}

/** 취득측 전용 ① — 취득원인이 매매이고 실지거래가액 모드인가(정적 구조). */
export function stockRelatedPartyAcquisitionStaticIssue(b: Body): StockRelatedPartyStructureIssue | null {
  const cause = b.acquisitionCause;
  // `acquisitionCauseDetail`(증자 취득 등 폼 전용 값)은 ④가 매매로 매핑해 보내도 상대방과의 거래가 아니다 — 값이 오면 막는다
  if ((cause !== undefined && cause !== "purchase") || present(b.acquisitionCauseDetail)) return issue("acq_cause");
  if (b.acquisitionMode !== undefined && b.acquisitionMode !== "actual") return issue("acq_mode");
  return null;
}

/**
 * 취득측 전용 ② — 상장주식 **취득 거래 장소**(`rpAcqVenue`). 비상장·기타자산은 묻지 않는다(값이 와도 무시 — inert).
 * 미선택 → `acq_venue_required` · 정규장 → `acq_listed_regular` · 다자간매매체결회사 → `acq_listed_ats`(나목이 생긴 2026.2.27. 이후 취득만 — 그 전 취득은 장외와 같이 통과) · 시간외대량매매·장외 → 통과.
 * 모르는 값은 «미선택»과 같이 막는다(⑫ Zod enum이 먼저 거른다).
 *
 * 상대방이 **특수관계법인(`related_corp`)**이면 장소를 묻지 않고 값이 와도 무시한다(사용자 결정 2026-12-02) — 영 §163⑩2호는
 * 법인세법 §67에 따라 상여·배당 등으로 처분된 금액을 취득가액에 더하는 규정이라 상증법 §35를 거치지 않는다. 상증령 §26①2호는
 * 「법 제35조제1항에서 …재산」의 범위(§35 전용)이고, 법인세법 시행령 §88에는 증권시장 거래를 뺀다는 규정이 없다(④는 주권상장법인 주식에
 * 3억원·5% 요건을 적용하지 않는다는 뜻이다). 가산액은 소득처분 사실 입력이라 정규장·장외 구분이 계산에 쓰이지 않는다.
 */
export function stockRelatedPartyAcquisitionVenueIssue(b: Body): StockRelatedPartyStructureIssue | null {
  if (!isListedStockMarketType(b.marketType)) return null;
  if (counterpartyOf(b.rpAcqCounterparty) === "related_corp") return null;
  const v = b.rpAcqVenue;
  if (v === "regular") return issue("acq_listed_regular");
  if (v === "ats") return isAtsClauseNaApplicable(dateOrNull(b.acquisitionDate)) ? issue("acq_listed_ats") : null;
  if (v === "after_hours" || v === "otc") return null;
  return issue("acq_venue_required");
}

/**
 * 취득측 전용 ③ — 그 거래로 취득한 주식을 이번에 **모두** 양도하는가(`rpAcqWholeSold`). 상증법 §35 경로(특수관계인·특수관계 없는 개인·법인)만 묻는다.
 * §35 증여재산가액은 거래 전체 단위(상증법 §43② — 1년 내 같은 거래 합산)로 계산하므로, 일부만 양도하면 양도분의 대가·시가로 계산한 값이
 * 기준금액(시가 30%·3억)에서 어긋난다. 「아니오」는 막고 수동 칸(영 §163⑩1호 · 과세 대상 주식수 안분)으로 보낸다 — 자동 안분 fallback 금지.
 * 특수관계법인(영 §163⑩2호 — 소득처분 금액 사실 입력)은 묻지 않는다(값이 와도 무시). 미선택은 막는다(자동 채움 없음).
 */
export function stockRelatedPartyAcquisitionWholeSoldIssue(b: Body): StockRelatedPartyStructureIssue | null {
  const cp = counterpartyOf(b.rpAcqCounterparty);
  if (cp === "none" || cp === "related_corp") return null;
  if (b.rpAcqWholeSold === "yes") return null;
  return issue(b.rpAcqWholeSold === "no" ? "acq_partial_sale" : "acq_whole_sold_required");
}

/** 취득측 전용 ④ — 실제 대가(취득가액)가 정수로 있는가. 입력 미완료일 때의 일시적 차단이다. */
export function stockRelatedPartyAcquisitionPriceIssue(b: Body): StockRelatedPartyStructureIssue | null {
  const price = stockContractAcquisitionPrice(b);
  if (!Number.isSafeInteger(price)) return issue("price_not_integer");
  if (price <= 0) return issue("acq_price_required");
  return null;
}

/** 취득측 정적 구조 + 대가 — 거래 장소(`rpAcqVenue`)는 따로 판정한다(칸이 달라 오류가 가리키는 곳이 다르다). */
export function stockRelatedPartyAcquisitionStructureIssue(b: Body): StockRelatedPartyStructureIssue | null {
  return stockRelatedPartyAcquisitionStaticIssue(b) ?? stockRelatedPartyAcquisitionPriceIssue(b);
}

function dateOrNull(v: unknown): Date | null {
  try {
    return toDate(v, "tradeDate");
  } catch {
    return null; // 날짜 자체의 오류는 기본 필드 검증이 따로 말한다
  }
}

/**
 * 가격 조정 평가 — 구조 범위 → leaf 순서. 어느 쪽이든 «범위 밖»이면 issues에 담고 그 쪽 조정은 하지 않는다.
 * 상대방이 `none`이면 그 쪽은 평가하지 않는다(echo도 없다).
 */
export function evaluateStockRelatedPartyPrice(b: Body): RelatedPartyPriceEvaluation {
  const out: RelatedPartyPriceEvaluation = {
    issues: [],
    adjustedTransferPrice: stockContractTransferPrice(b),
    adjustedAcquisitionPrice: stockContractAcquisitionPrice(b),
  };

  const saleCp = counterpartyOf(b.rpSaleCounterparty);
  const acqCp = counterpartyOf(b.rpAcqCounterparty);
  if (saleCp === "none" && acqCp === "none") return out;

  const common = stockRelatedPartyCommonStructureIssue(b);

  if (saleCp !== "none") {
    const tradeDate = dateOrNull(b.transferDate);
    const structure = common ?? stockRelatedPartySaleStructureIssue(b);
    if (structure) out.issues.push({ path: "rpSaleCounterparty", ...structure });
    else if (tradeDate) {
      const r = adjustRelatedPartyPrice({
        side: "sale",
        counterparty: saleCp,
        contractPrice: out.adjustedTransferPrice,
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
    // 순서: 단건 → 취득원인·모드(정적) → 취득 거래 장소 → 전량 양도 여부 → 대가. 장소·전량 오류는 그 칸(`rpAcqVenue`·`rpAcqWholeSold`)을 가리킨다.
    const staticIssue = common ?? stockRelatedPartyAcquisitionStaticIssue(b);
    const venue = staticIssue ? null : stockRelatedPartyAcquisitionVenueIssue(b);
    const whole = staticIssue || venue ? null : stockRelatedPartyAcquisitionWholeSoldIssue(b);
    const structure = staticIssue ?? venue ?? whole ?? stockRelatedPartyAcquisitionPriceIssue(b);
    if (structure) out.issues.push({ path: venue ? "rpAcqVenue" : whole ? "rpAcqWholeSold" : "rpAcqCounterparty", ...structure });
    else if (tradeDate) {
      const r = adjustRelatedPartyPrice({
        side: "purchase",
        counterparty: acqCp,
        contractPrice: out.adjustedAcquisitionPrice,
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

/** 상대방을 고른 쪽의 키 — 양도측이 우선 */
const relatedPartyRequestedKey = (b: Body): "rpSaleCounterparty" | "rpAcqCounterparty" =>
  counterpartyOf(b.rpSaleCounterparty) !== "none" ? "rpSaleCounterparty" : "rpAcqCounterparty";

/**
 * 단건 route 밖의 요청(다종목 합산 `items[]` · 국외주식 · 국외전출세)에 조정 입력이 실렸는지 — 실렸으면 거부 문구.
 * 이 갈래의 스키마는 모르는 키를 조용히 지우므로(strip) route가 먼저 본다. 상대방을 고른 값만 거부 — `none`·미전송은 통과.
 */
export function relatedPartyOutsideSingleIssue(body: unknown): { path: (string | number)[]; message: string } | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Body;
  if (Array.isArray(b.items)) {
    for (let i = 0; i < b.items.length; i++) {
      const item = b.items[i];
      if (typeof item === "object" && item !== null && isRelatedPartyPriceRequested(item as Body)) {
        return { path: ["items", i, relatedPartyRequestedKey(item as Body)], message: STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE };
      }
    }
    return null;
  }
  if ((b.marketType === "foreign_stock" || b.marketType === "exit_tax") && isRelatedPartyPriceRequested(b)) {
    return { path: [relatedPartyRequestedKey(b)], message: STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE };
  }
  return null;
}
