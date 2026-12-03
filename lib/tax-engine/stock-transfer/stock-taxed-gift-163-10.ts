/**
 * 주식 양도세 — 과세받은 증여재산가액의 취득가액 가산·차감 (소득세법 시행령 §163⑩1호)
 *
 * 계획서: `docs/01-plan/features/stock-163-10-taxed-gift-addback.plan.md`
 *
 * 영 §163⑩1호: 「상속세 및 증여세법」 제3조의2제2항, 제33조부터 제39조까지 … 에 따라 상속세나 증여세를 과세받은 경우에는
 * 해당 상속재산가액이나 증여재산가액 … 또는 그 증ㆍ감액을 취득가액에 더하거나 뺀다. — KoreanLaw MCP 실독 2026-12-03.
 * §45의3~§45의5(증여의제이익)는 별도 칸 `stock-deemed-profit-45-3.ts`가 맡는다 — 이 칸에는 넣지 않는다.
 *
 * 과세 대상 주식수 중 양도한 주식에 해당하는 부분만 반영한다:
 *   반영액 = ±floor(과세받은 가액 × 양도 주식수 ÷ 과세 대상 주식수)
 *
 * v1 범위 — 국내 주식 · 매매(유상증자 포함)·증여 취득 · 실지거래가액(합계 또는 1주당) · 단건 취득 입력.
 * 그 밖은 막는다(조용히 무시하지 않는다). 최종 취득가액이 음수면 0으로 자르지 않고 막는다.
 *
 * 범위·값 판정은 `taxedGiftIssue` 하나다 — 엔진 · ⑫ refine · ⑧ validate가 같은 함수를 쓴다.
 *  - 사실 인자형: `taxedGiftScopeIssue` · `taxedGiftIssue`
 *  - ④ body(= 엔진 input과 같은 키) 입력형: `taxedGiftBodyScopeFacts` · `taxedGiftBodyContext` · `taxedGiftBodyIssue`
 */
import { safeMultiplyThenDivide } from "../tax-utils";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { evaluateStockRelatedPartyPrice } from "@/lib/calc/stock-related-party-price-scope";
import { actualAcquisitionTotal } from "./stock-actual-acquisition";
import { isPreDeemedPurchase } from "./stock-pre-deemed-acquisition";
import { isSection94_4Asset } from "./stock-deemed-acquisition-date";
import type { StockTransferInput } from "./types/stock-transfer.types";
import type { TaxedGiftAdjustmentDetail } from "./types/stock-taxed-gift-163-10.types";
import type { TaxedGiftDirection } from "./types/stock-taxed-gift-163-10.types";
import type { TaxedGiftProvision } from "./types/stock-taxed-gift-163-10.types";

export const TAXED_GIFT_PROVISIONS = ["s41_3_5", "s35", "other"] as const satisfies readonly TaxedGiftProvision[];
export const TAXED_GIFT_DIRECTIONS = ["add", "subtract"] as const satisfies readonly TaxedGiftDirection[];
/** 3중 패턴 default — ⑤④⑧⑫·엔진 공통 */
export const TAXED_GIFT_DEFAULT_DIRECTION: TaxedGiftDirection = "add";

const DOMESTIC_MARKETS: ReadonlySet<string> = new Set(["kospi", "kosdaq", "konex", "unlisted", "other_asset"]);
/** 매매(유상증자 포함)·증여 — 무상주(`bonus_taxed`·`bonus_untaxed`)·상속·합병분할은 v1 제외 */
const SUPPORTED_CAUSES: ReadonlySet<string> = new Set(["purchase", "rights_issue", "gift"]);

export type TaxedGiftScopeCode =
  | "market"
  | "family_business"
  | "carryover"
  | "cause"
  | "acq_mode"
  | "lots"
  | "pre_deemed"
  | "capital_adjustments"
  | "burdened_gift";

export type TaxedGiftIssueCode =
  | TaxedGiftScopeCode
  | "provision"
  | "amount"
  | "target_shares"
  | "shares_over_target"
  | "duplicate_s35"
  | "negative_acquisition";

const SUBJECT = "과세받은 증여재산가액 가산·차감(소득세법 시행령 §163⑩1호)";

export const TAXED_GIFT_SCOPE_MESSAGES: Record<TaxedGiftScopeCode, string> = {
  market: `${SUBJECT}은 국내 주식 계산에서만 지원합니다 — 국외주식·국외전출세는 지원하지 않습니다`,
  family_business: `가업상속공제 자산(소득세법 §97의2④)에는 ${SUBJECT}을 지원하지 않습니다 — 의제 취득가액과 함께 적용하는 방법은 확인 필요`,
  carryover: `이월과세(소득세법 §97의2①) 취득에는 ${SUBJECT}을 지원하지 않습니다 — 증여자 취득가액에 수증자 과세분을 더하는지 확인 필요(이월과세 대상이 아니면 취득원인을 「증여」로 선택하세요)`,
  cause: `${SUBJECT}은 매매(유상증자 포함)·증여로 취득한 주식만 지원합니다 — 상속·합병분할·무상주 취득은 지원하지 않습니다`,
  acq_mode: `${SUBJECT}은 취득가액을 실지거래가액으로 계산할 때만 반영합니다 — 환산·매매사례·액면가액에는 적용하지 않습니다`,
  lots: `일자별 다건·분할 양도·이동평균 입력에서는 ${SUBJECT}을 지원하지 않습니다 — 취득가액을 합계 또는 1주당 단가로 입력하세요`,
  pre_deemed: `의제취득일 전에 매수한 주식은 ${SUBJECT}을 지원하지 않습니다 — 의제취득가액(소득세법 시행령 §176의2④)과 함께 적용하는 방법은 확인 필요`,
  capital_adjustments: `무상증자·무상감자(자본조정)를 함께 입력하면 과세 대상 주식수와 양도 주식수의 단위가 달라질 수 있어 ${SUBJECT}을 지원하지 않습니다`,
  burdened_gift: `부담부증여 양도에는 ${SUBJECT}을 지원하지 않습니다 — 채무 인수분 안분과의 적용 순서는 확인 필요`,
};

export const TAXED_GIFT_DUPLICATE_S35_MESSAGE =
  "상증법 §35 저가양수 증여재산가액은 특수관계인 가격 조정(취득측)에서 이미 취득가액에 더해졌습니다 — 같은 금액이 두 번 반영되지 않도록 이 칸에서는 다른 조문을 선택하거나 입력을 지우세요";

export const TAXED_GIFT_EXEMPT_NOTICE =
  "비과세 대상이라 과세받은 증여재산가액 가산·차감(소득세법 시행령 §163⑩1호)은 계산에 반영하지 않았습니다";

export type TaxedGiftIssuePath =
  | "taxedGiftAdjustment"
  | "taxedGiftAdjustment.provision"
  | "taxedGiftAdjustment.amount"
  | "taxedGiftAdjustment.targetShares";

export interface TaxedGiftIssue {
  code: TaxedGiftIssueCode;
  /** ⑫ issue path(「.」로 나눈다) · ⑧ 필드 */
  path: TaxedGiftIssuePath;
  message: string;
}

/** 범위 사실 — 카드를 띄울 수 있는 입력 구조인가 */
export interface TaxedGiftScopeFacts {
  marketType: string | undefined;
  acquisitionMode: string | undefined;
  acquisitionActualInputMode?: string;
  /** 알 수 있는 가장 구체적인 취득원인 — 폼 원인(유상·무상증자 포함) 또는 body `acquisitionCauseDetail ?? acquisitionCause` */
  acquisitionCause: string | undefined;
  /** 일자별 다건 취득·분할 양도·이동평균 등 lot 입력 */
  hasLots: boolean;
  /** `isPreDeemedPurchase` — 영 §176의2④ 재산정이 가감분을 버린다(PR #3902 리뷰 실측과 같은 경로) */
  isPreDeemedPurchase: boolean;
  isFamilyBusiness: boolean;
  hasCapitalAdjustments: boolean;
  isBurdenedGift: boolean;
}

export interface TaxedGiftContext {
  /** 본 가감 전 최종 취득가액(실가 + §163⑩ 자동 가산 + §45의3~§45의5 가산). 아직 정할 수 없으면 undefined(음수 판정 생략) */
  acquisitionBefore?: number;
  /** 특수관계인 가격 조정 취득측이 상증법 §35 증여재산가액을 이미 더했는가 */
  autoS35Applied: boolean;
}

export interface TaxedGiftFacts extends TaxedGiftScopeFacts, TaxedGiftContext {
  /** 미선택("" · undefined)은 오류 */
  provision?: string;
  direction?: string;
  amount?: number;
  targetShares?: number;
  /** 양도 주식수 */
  shareCount: number;
}

const scope = (code: TaxedGiftScopeCode): TaxedGiftIssue => ({
  code,
  path: "taxedGiftAdjustment",
  message: TAXED_GIFT_SCOPE_MESSAGES[code],
});

/** 범위 판정 — 범위 안이면 null */
export function taxedGiftScopeIssue(f: TaxedGiftScopeFacts): TaxedGiftIssue | null {
  if (!f.marketType || !DOMESTIC_MARKETS.has(f.marketType)) return scope("market");
  if (f.isFamilyBusiness) return scope("family_business");
  if (f.acquisitionCause === "carryover_gift") return scope("carryover");
  if (!f.acquisitionCause || !SUPPORTED_CAUSES.has(f.acquisitionCause)) return scope("cause");
  if (f.acquisitionMode !== "actual") return scope("acq_mode");
  if (f.hasLots || f.acquisitionActualInputMode === "lots") return scope("lots");
  if (f.isPreDeemedPurchase) return scope("pre_deemed");
  if (f.hasCapitalAdjustments) return scope("capital_adjustments");
  if (f.isBurdenedGift) return scope("burdened_gift");
  return null;
}

/** 취득가액에 반영할 금액(부호 포함) — 원 미만 절사 후 부호. 인자는 검증을 통과한 값이어야 한다 */
export function calcTaxedGiftSignedDelta(
  amount: number,
  direction: TaxedGiftDirection,
  soldShares: number,
  targetShares: number,
): number {
  const share = safeMultiplyThenDivide(amount, soldShares, targetShares);
  return direction === "subtract" && share > 0 ? -share : share;
}

const isPosInt = (v: number | undefined): v is number => v !== undefined && Number.isSafeInteger(v) && v > 0;

/** 범위 + 값 판정. 문제 없으면 null */
export function taxedGiftIssue(f: TaxedGiftFacts): TaxedGiftIssue | null {
  const outOfScope = taxedGiftScopeIssue(f);
  if (outOfScope) return outOfScope;
  if (!(TAXED_GIFT_PROVISIONS as readonly string[]).includes(f.provision ?? ""))
    return { code: "provision", path: "taxedGiftAdjustment.provision", message: "과세받은 증여재산가액의 적용 조문을 선택하세요" };
  if (!isPosInt(f.amount))
    return { code: "amount", path: "taxedGiftAdjustment.amount", message: "과세받은 증여재산가액(원)을 0보다 크게 입력하세요" };
  if (!isPosInt(f.targetShares))
    return { code: "target_shares", path: "taxedGiftAdjustment.targetShares", message: "그 증여세 과세 대상 주식수를 입력하세요" };
  if (f.shareCount > f.targetShares)
    return {
      code: "shares_over_target",
      path: "taxedGiftAdjustment.targetShares",
      message: "양도 주식수가 과세 대상 주식수보다 많습니다 — 과세 대상이 아닌 주식분은 이 칸으로 계산할 수 없습니다(확인 필요)",
    };
  if (f.provision === "s35" && f.autoS35Applied)
    return { code: "duplicate_s35", path: "taxedGiftAdjustment.provision", message: TAXED_GIFT_DUPLICATE_S35_MESSAGE };
  if (f.acquisitionBefore !== undefined) {
    const direction: TaxedGiftDirection = f.direction === "subtract" ? "subtract" : TAXED_GIFT_DEFAULT_DIRECTION;
    const delta = calcTaxedGiftSignedDelta(f.amount, direction, f.shareCount, f.targetShares);
    if (f.acquisitionBefore + delta < 0)
      return {
        code: "negative_acquisition",
        path: "taxedGiftAdjustment.amount",
        message: `차감하면 취득가액이 0보다 작습니다 — 차감 전 취득가액 ${f.acquisitionBefore.toLocaleString("ko-KR")}, 차감액 ${(-delta).toLocaleString("ko-KR")}`,
      };
  }
  return null;
}

/** 특수관계인 가격 조정 취득측이 «§35 증여재산가액»을 더했는가 — 특수관계법인(영 §163⑩2호 소득처분)은 §35가 아니다 */
export function isAutoSection35Applied(purchase: { applied: boolean } | undefined, acqCounterparty: unknown): boolean {
  return purchase?.applied === true && acqCounterparty !== "related_corp";
}

type Body = Record<string, unknown>;
const nonEmpty = (v: unknown): boolean => Array.isArray(v) && v.length > 0;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** ④ body(날짜 string) 또는 엔진 input(날짜 Date)에서 범위 사실을 읽는다. 의제취득일 판정만 호출부가 준다 */
function scopeFactsOf(b: Body, preDeemed: boolean): TaxedGiftScopeFacts {
  const lots = Array.isArray(b.acquisitionLots) ? (b.acquisitionLots as Body[]) : [];
  return {
    marketType: str(b.marketType),
    acquisitionMode: str(b.acquisitionMode),
    acquisitionActualInputMode: str(b.acquisitionActualInputMode),
    acquisitionCause: str(b.acquisitionCauseDetail) ?? str(b.acquisitionCause),
    hasLots:
      lots.length > 0 || nonEmpty(b.transferLots) || nonEmpty(b.specificMatchings) || b.costAllocationMethod !== undefined,
    isPreDeemedPurchase: preDeemed,
    isFamilyBusiness: b.familyBusinessInheritance !== undefined || lots.some((l) => l.familyBusinessInheritance !== undefined),
    hasCapitalAdjustments: nonEmpty(b.capitalAdjustments),
    isBurdenedGift: b.burdenedGiftValuationAmount !== undefined,
  };
}

/** ⑤④⑧⑫ — ④ body에서 범위 사실 */
export function taxedGiftBodyScopeFacts(b: Body): TaxedGiftScopeFacts {
  const is94_4 = isSection94_4Asset({
    marketType: str(b.marketType),
    isHeavyRealEstateForRate: b.isHeavyRealEstateForRate as boolean | undefined,
    isQualifyingBlockShareholder: b.isQualifyingBlockShareholder as boolean | undefined,
    blockShareholderRealEstateRatio: b.blockShareholderRealEstateRatio as number | undefined,
    blockShareholderOwnershipRatio: b.blockShareholderOwnershipRatio as number | undefined,
    cumulativeTransferRatio: b.cumulativeTransferRatio as number | undefined,
    aggregationFirstTransferDate: toOptionalDate(b.aggregationFirstTransferDate),
    transferDate: toOptionalDate(b.transferDate),
  });
  const preDeemed = isPreDeemedPurchase({
    marketType: str(b.marketType),
    acquisitionCause: str(b.acquisitionCause),
    acquisitionDate: b.acquisitionDate as string | Date | undefined,
    is94_4,
    isSplitOrLots: nonEmpty(b.acquisitionLots) || nonEmpty(b.transferLots),
  });
  return scopeFactsOf(b, preDeemed);
}

/** ⑤⑧⑫ — ④ body에서 «본 가감 전 취득가액»과 §35 자동 가산 여부. 특수관계인 가격 조정이 범위 밖이면 취득가액은 정하지 않는다 */
export function taxedGiftBodyContext(b: Body): TaxedGiftContext {
  const rp = evaluateStockRelatedPartyPrice(b);
  const autoS35Applied = isAutoSection35Applied(rp.purchase, b.rpAcqCounterparty);
  if (rp.issues.length > 0) return { autoS35Applied };
  const rpDelta = rp.purchase ? rp.purchase.adjustedPrice - rp.purchase.contractPrice : 0;
  const held = num(b.deemedProfit453HeldShares);
  const deemed453 = held > 0 ? safeMultiplyThenDivide(num(b.deemedProfit453), num(b.shareCount), held) : 0;
  return {
    acquisitionBefore: actualAcquisitionTotal(b as unknown as StockTransferInput) + rpDelta + deemed453,
    autoS35Applied,
  };
}

/** ⑫(· ⑧) — body에 `taxedGiftAdjustment`가 있으면 범위·값 판정. 키가 없으면 null */
export function taxedGiftBodyIssue(b: Body): TaxedGiftIssue | null {
  const adj = b.taxedGiftAdjustment as Body | undefined;
  if (adj === undefined || adj === null) return null;
  return taxedGiftIssue({
    ...taxedGiftBodyScopeFacts(b),
    ...taxedGiftBodyContext(b),
    provision: str(adj.provision),
    direction: str(adj.direction),
    amount: adj.amount as number | undefined,
    targetShares: adj.targetShares as number | undefined,
    shareCount: num(b.shareCount),
  });
}

/** STEP 3 직전 호출 — 취득가액에 더할 금액(차감이면 음수). 입력이 없으면 0. 범위·값 위반은 throw */
export function resolveTaxedGiftAdjustment(
  input: StockTransferInput,
  ctx: { isPreDeemedPurchase: boolean; acquisitionBefore: number; autoS35Applied: boolean },
): { delta: number; echo?: TaxedGiftAdjustmentDetail } {
  const adj = input.taxedGiftAdjustment;
  if (adj === undefined) return { delta: 0 };
  const direction = adj.direction ?? TAXED_GIFT_DEFAULT_DIRECTION;
  const issue = taxedGiftIssue({
    ...scopeFactsOf(input as unknown as Body, ctx.isPreDeemedPurchase),
    acquisitionBefore: ctx.acquisitionBefore,
    autoS35Applied: ctx.autoS35Applied,
    provision: adj.provision,
    direction,
    amount: adj.amount,
    targetShares: adj.targetShares,
    shareCount: input.shareCount,
  });
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, issue.message, { path: issue.path });
  const signedDelta = calcTaxedGiftSignedDelta(adj.amount, direction, input.shareCount, adj.targetShares);
  return {
    delta: signedDelta,
    echo: {
      provision: adj.provision,
      direction,
      amount: adj.amount,
      targetShares: adj.targetShares,
      soldShares: input.shareCount,
      signedDelta,
      acquisitionBefore: ctx.acquisitionBefore,
      acquisitionAfter: ctx.acquisitionBefore + signedDelta,
    },
  };
}

/**
 * 이월과세 시나리오 B(`buildStockScenarioB`)가 `acquisitionCause`를 «purchase»로 되돌리기 **전**에 원래 입력으로 막는다 —
 * 되돌린 뒤에는 매매로 읽혀 `carryover` 차단을 우회한다. 입력이 없으면 아무것도 하지 않는다.
 */
export function assertTaxedGiftBeforeCarryoverReset(input: StockTransferInput): void {
  if (input.taxedGiftAdjustment === undefined) return;
  // 의제취득일 판정은 «purchase» 전용이라 되돌리기 전 원인에서는 묻지 않는다
  const issue = taxedGiftScopeIssue(scopeFactsOf(input as unknown as Body, false));
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, issue.message, { path: issue.path });
}

/** 비과세 조기 반환(K-OTC 중소·중견·벤처)은 STEP 3 전에 끝난다 — 입력을 조용히 버리지 않도록 알린다 */
export function stockTaxedGiftExemptNotice(input: StockTransferInput): string | undefined {
  return input.taxedGiftAdjustment !== undefined ? TAXED_GIFT_EXEMPT_NOTICE : undefined;
}

/**
 * 국외주식·국외전출세 요청(단건 · 다종목의 해당 종목)에 `taxedGiftAdjustment`가 실렸는지 — 그 갈래 스키마는 모르는 키를
 * 조용히 지우므로(strip) route가 먼저 본다.
 */
export function taxedGiftOutsideDomesticIssue(body: unknown): { path: (string | number)[]; message: string } | null {
  if (typeof body !== "object" || body === null) return null;
  const outside = (v: unknown): boolean => {
    if (typeof v !== "object" || v === null) return false;
    const b = v as Body;
    return (
      (b.marketType === "foreign_stock" || b.marketType === "exit_tax") &&
      b.taxedGiftAdjustment !== undefined &&
      b.taxedGiftAdjustment !== null
    );
  };
  const items = (body as Body).items;
  if (Array.isArray(items)) {
    const i = items.findIndex(outside);
    return i < 0 ? null : { path: ["items", i, "taxedGiftAdjustment"], message: TAXED_GIFT_SCOPE_MESSAGES.market };
  }
  return outside(body) ? { path: ["taxedGiftAdjustment"], message: TAXED_GIFT_SCOPE_MESSAGES.market } : null;
}
