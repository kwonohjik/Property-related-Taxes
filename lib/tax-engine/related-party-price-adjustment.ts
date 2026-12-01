/**
 * 특수관계인 등과의 고가양도·저가양수 가격 조정 — 공용 leaf (부동산·주식 양도세 공유 단일 소스)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §3.1
 *
 * 법령(KoreanLaw MCP 실독 2026-12-01):
 *  - 소득세법 §96③ 본문 — 아래 각 호에 해당하면 「그 가액을 해당 자산의 양도 당시의 실지거래가액으로 본다」
 *      · 1호 특수관계법인에 양도 + 법인세법 §67 소득처분 금액 있음 → 법인세법 §52에 따른 시가
 *      · 2호 특수관계법인 외의 자에게 시가보다 높은 가격으로 양도 → 양도가액에서 가목(상증법 §35 증여재산가액)을 뺀 금액
 *  - 소득세법 시행령 §163⑩ — 취득가액 가감
 *      · 1호 상증법 §33~§39 등으로 증여세를 과세받은 경우 증여재산가액을 취득가액에 더한다
 *      · 2호 특수관계인으로부터 취득 + 법인세법 §67 소득처분 금액 → 그 금액을 취득가액에 더한다
 *
 * 설계 원칙
 *  - DB·부동산 엔진·주식 엔진에 의존하지 않는 순수 함수. `bargain-transfer.ts`(상증법 §35 판정)만 import 한다.
 *  - 증여재산가액은 `detectBargainTransfer`가 단일 소스다. 이 파일은 §35 임계·공제를 다시 계산하지 않는다.
 *  - 특수관계법인(`related_corp`)은 §35 경로로 보내지 않는다 — 1호는 «시가 대체»라 §35 증여재산가액과 무관하다.
 *  - 「모름」(3-state)은 조정하지 않는다. `BargainTransferInput.hasJustifiableReason`은 undefined를 «사유 없음 → 과세»로
 *    계산하므로, `unknown`이 그대로 넘어가지 않도록 이 래퍼가 호출 전에 끊는다.
 *  - 자동 안분·자동 채움 없음. 시가·소득처분금액 미입력은 `unsupported`로 돌려 ⑧(validation)이 막게 한다.
 *  - 2호 나목(2026.1.1. 이후 양도) — 상대방이 «특수관계 없는 법인»(`unrelated_corp`)이면 법인세법 §67 배당·기타소득 처분 여부를 받는다.
 *    없음 → 비특수관계 개인과 같은 경로. 있음 → v1 미지원(영 §161의3 처분금액 차감은 자동 반영하지 않음 — `unsupported`).
 *    모름 → 가목(§35②) 경로는 그대로 계산하고(법문: 각 목의 금액을 각각 «해당 목의 금액» 만큼 뺀다 — 가목 요건은 나목 처분과 별개)
 *    나목 차감은 반영하지 않으며 «확인 필요»를 덧붙인다. 2017.1.1.~2025.12.31. 양도는 나목이 없어 개인과 같은 경로(처분 질문 없음).
 *
 * 연혁 게이트 (양도측 · 취득측이 다르다 — 계획서 §1.7·V-1·V-2)
 *  - 양도측 2017.1.1. — §96③ 1호·2호가 «특수관계법인»/«특수관계법인 외의 자»로 갈린 것은 제14389호(2016.12.20.) 개정이다
 *    (부칙 제1조 시행 2017.1.1., 제2조② 시행 이후 양도하는 자산). 그 전(2016.1.1.~2016.12.31. 시행본)은 «법인세법 §52에 따른
 *    특수관계인»(개인 포함)과 «특수관계인 외의 자»로 갈려 개인 특수관계인(부친 등)이 1호 쪽 문언에 걸린다 → 이 구조로 계산하지 않는다.
 *  - 취득측 2016.1.1. — 영 §163⑩1호의 열거에 상증법 §33~§42가 들어 있고(2016.1.1. 시행본 실독) 상증법 §35 현행 구조(제13557호)가
 *    2016.1.1. 시행이다. 2016.1.1.~2016.2.4.에 시행 중이던 영 §26(2015.6.4. 시행본)의 ①②③⑤~⑦은 산식이 현행 엔진과 동치다.
 *  - 기준일은 양도일(양도측)·양수일=취득일(취득측)이다. 영 §26⑧(대금청산일) 일치 여부는 V-12.
 */

import { RELATED_PARTY_PRICE } from "./legal-codes/transfer";
import { detectBargainTransfer } from "./bargain-transfer";
import { UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE } from "./related-party-price-notices";
import { isBefore } from "./utc-date";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type { CalculationStep } from "./types/inheritance-gift.types";

// ============================================================
// 상수 — 연혁 게이트 (단일 소스: ⑧·⑫·route가 같은 값을 쓴다)
// ============================================================

/** 양도측 지원 하한(양도일) — 제14389호(2016.12.20.) 개정 §96③ 시행일 */
export const RELATED_PARTY_SALE_EFFECTIVE_FROM = new Date("2017-01-01");
/** 취득측 지원 하한(취득일) — 상증법 §35 현행 구조(제13557호) 시행일 */
export const RELATED_PARTY_PURCHASE_EFFECTIVE_FROM = new Date("2016-01-01");
/** §96③2호 나목 시행일(양도일) — 제21221호(2025.12.23.) 부칙 제6조: 2026.1.1. 이후 양도분부터 */
export const RELATED_PARTY_SALE_CLAUSE2_NA_EFFECTIVE_FROM = new Date("2026-01-01");

// ============================================================
// 타입
// ============================================================

export type RelatedPartySide = "sale" | "purchase";
/**
 * 거래 상대방 — 해당 없음 / 특수관계법인 / 특수관계인(개인) / 특수관계 없는 개인 / 특수관계 없는 법인.
 * `unrelated` 값은 «특수관계 없는 개인»이다(저장 이력·sessionStorage 호환 — 값 유지, 라벨만 정정).
 */
export type RelatedPartyCounterparty = "none" | "related_corp" | "related_person" | "unrelated" | "unrelated_corp";

/** 유효한 상대방 값 전체 — ⑫ Zod enum·정규화·술어가 같은 목록을 쓴다 */
export const RELATED_PARTY_COUNTERPARTIES: readonly RelatedPartyCounterparty[] = [
  "none",
  "related_corp",
  "related_person",
  "unrelated",
  "unrelated_corp",
];

/** 알 수 없는 값·undefined는 `"none"`(3중 패턴 — ⑫·route·⑧·④·③ 모두 같은 fallback) */
export function relatedPartyCounterpartyOf(v: unknown): RelatedPartyCounterparty {
  return RELATED_PARTY_COUNTERPARTIES.includes(v as RelatedPartyCounterparty) ? (v as RelatedPartyCounterparty) : "none";
}

/** 특수관계 없는 상대방(개인·법인) — 상증법 §35② 비특수관계 경로를 쓴다 */
export function isUnrelatedCounterparty(cp: RelatedPartyCounterparty): boolean {
  return cp === "unrelated" || cp === "unrelated_corp";
}

/** 양도 상대방이 «특수관계 없는 법인»일 때 §96③2호 나목 처분 질문이 필요한 양도일인가(2026.1.1. 이후) */
export function asksUnrelatedCorpDisposition(counterparty: RelatedPartyCounterparty, saleDate: Date): boolean {
  return counterparty === "unrelated_corp" && !isBefore(saleDate, RELATED_PARTY_SALE_CLAUSE2_NA_EFFECTIVE_FROM);
}
/** 3-state — 모름은 조정하지 않고 확인 필요로 고지한다 */
export type RelatedPartyFact = "yes" | "no" | "unknown";
/** 거래관행상 정당한 사유(상증법 §35②) — 없음이어야 조정한다 */
export type RelatedPartyJustifiableReason = "none" | "exists" | "unknown";

export interface RelatedPartyPriceInput {
  side: RelatedPartySide;
  counterparty: RelatedPartyCounterparty;
  /** 실제 거래대가(원, 정수) */
  contractPrice: number;
  /** 시가(원, 정수) — 사용자 입력. 자동 채움 없음. 취득측 특수관계법인(영 §163⑩2호)만 선택 입력(계산에 쓰이지 않음) */
  marketValue: number;
  /** `unrelated`·`unrelated_corp` 한정 — 상증법 §35② 거래관행상 정당한 사유 */
  justifiableReason?: RelatedPartyJustifiableReason;
  /**
   * sale: `related_corp`(법 §96③1호) · `unrelated_corp` + 2026.1.1. 이후 양도(법 §96③2호 나목) 한정 — 법인세법 §67 처분 있음 여부.
   * purchase: `related_corp`(영 §163⑩2호) 한정.
   */
  corpDisposition?: RelatedPartyFact;
  /** `related_corp` + purchase 한정 — 법인세법 §67 소득처분 금액(영 §163⑩2호), 사실 입력 */
  corpDispositionAmount?: number;
  /** purchase + `related_person`·`unrelated` 한정 — 증여세를 과세받았는지(영 §163⑩1호) */
  giftTaxed?: RelatedPartyFact;
  /** 양도일(sale) 또는 취득일=양수일(purchase) — 연혁 게이트 기준 */
  tradeDate: Date;
}

/** 조정 근거 조문 */
export type RelatedPartyBasis = "96_3_1" | "96_3_2_ga" | "163_10_1" | "163_10_2";

/** 조정하지 않은 사유 */
export type RelatedPartyNotAppliedCode =
  | "counterparty_none"
  | "justifiable_reason_exists"
  | "justifiable_reason_unknown"
  | "corp_disposition_none"
  | "corp_disposition_unknown"
  | "gift_not_taxed"
  | "gift_taxed_unknown"
  | "below_threshold"
  | "not_above_market"
  | "not_below_market";

/** 지원 범위 밖 — ⑧ validation이 막고 이유를 안내한다 */
export type RelatedPartyUnsupportedCode =
  | "before_effective_date"
  | "market_value_required"
  | "related_corp_not_above_market"
  | "corp_disposition_amount_required"
  | "corp_disposition_required"
  | "unrelated_corp_disposition_unsupported"
  | "justifiable_reason_required"
  | "gift_taxed_required";

export interface RelatedPartyPriceAdjustment {
  side: RelatedPartySide;
  counterparty: RelatedPartyCounterparty;
  contractPrice: number;
  marketValue: number;
  /** applied: 조정함 / not_applied: 조정하지 않음(요건 미충족·모름 등) / unsupported: 범위 밖(⑧ 차단) */
  status: "applied" | "not_applied" | "unsupported";
  applied: boolean;
  /** 조정 후 양도가액(sale) 또는 취득가액(purchase). 미적용·범위 밖이면 contractPrice 그대로 */
  adjustedPrice: number;
  /** 증여재산가액(상증법 §35). §35 경로를 타지 않았거나 0이면 0 */
  giftAmount: number;
  /** 대가와 시가의 차액(§35 경로를 탔을 때만, 방향 적용 후) */
  priceDifference: number;
  /** 차액에서 증여재산가액을 뺀 공제분(조정한 경우만) */
  deduction: number;
  /** ⑩2호 가산 금액 또는 §96③1호의 시가 대체로 줄어든 금액(related_corp) — 그 밖에는 0 */
  disposalAdjustment: number;
  basis: RelatedPartyBasis | null;
  notAppliedCode?: RelatedPartyNotAppliedCode;
  unsupportedCode?: RelatedPartyUnsupportedCode;
  /** 화면·결과용 한국어 한 줄 사유(미적용·범위 밖) */
  message?: string;
  /** 모름(3-state) 때문에 조정하지 않았다 — 「확인 필요」 고지 대상 */
  needsConfirmation: boolean;
  /** 특수관계 + 반대 방향 거래(저가양도·고가양수) — 법 §101① 영역이라 자동 반영하지 않음(확인 필요 고지) */
  reverseDirectionNotice: boolean;
  breakdown: CalculationStep[];
  appliedLaws: string[];
}

// ============================================================
// 입력 검증 (프로그래밍 오류 — 사용자 미입력은 unsupported로 돌린다)
// ============================================================

function assertAmount(name: string, value: number | undefined, allowUndefined = false): void {
  if (value === undefined && allowUndefined) return;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `${name}은(는) 0 이상의 정수(원)여야 합니다`,
      { name, value },
    );
  }
}

function assertDate(value: Date): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_DATE, "거래일이 유효하지 않습니다");
  }
}

// ============================================================
// 결과 생성 헬퍼
// ============================================================

function base(input: RelatedPartyPriceInput): RelatedPartyPriceAdjustment {
  return {
    side: input.side,
    counterparty: input.counterparty,
    contractPrice: input.contractPrice,
    marketValue: input.marketValue,
    status: "not_applied",
    applied: false,
    adjustedPrice: input.contractPrice,
    giftAmount: 0,
    priceDifference: 0,
    deduction: 0,
    disposalAdjustment: 0,
    basis: null,
    needsConfirmation: false,
    reverseDirectionNotice: false,
    breakdown: [],
    appliedLaws: [],
  };
}

function notApplied(
  input: RelatedPartyPriceInput,
  code: RelatedPartyNotAppliedCode,
  message: string,
  extra: Partial<RelatedPartyPriceAdjustment> = {},
): RelatedPartyPriceAdjustment {
  return { ...base(input), ...extra, status: "not_applied", notAppliedCode: code, message };
}

function unsupported(
  input: RelatedPartyPriceInput,
  code: RelatedPartyUnsupportedCode,
  message: string,
): RelatedPartyPriceAdjustment {
  return { ...base(input), status: "unsupported", unsupportedCode: code, message };
}

const SALE_LABEL = "양도가액";
const PURCHASE_LABEL = "취득가액";

// ============================================================
// 핵심 함수
// ============================================================

export function adjustRelatedPartyPrice(input: RelatedPartyPriceInput): RelatedPartyPriceAdjustment {
  assertAmount("contractPrice", input.contractPrice);
  assertAmount("marketValue", input.marketValue);
  assertAmount("corpDispositionAmount", input.corpDispositionAmount, true);
  assertDate(input.tradeDate);

  const { side, counterparty } = input;

  if (counterparty === "none") {
    return notApplied(input, "counterparty_none", "거래 상대방이 해당 없음 — 조정 없음");
  }

  // 연혁 게이트 — 상대방을 고른 거래만 막는다(해당 없음은 구 거래도 그대로 계산)
  const from = side === "sale" ? RELATED_PARTY_SALE_EFFECTIVE_FROM : RELATED_PARTY_PURCHASE_EFFECTIVE_FROM;
  if (isBefore(input.tradeDate, from)) {
    return unsupported(
      input,
      "before_effective_date",
      side === "sale"
        ? "2017.1.1. 전 양도분은 소득세법 §96③ 구 규정(특수관계인 구분)이라 이 계산을 지원하지 않음"
        : "2016.1.1. 전 취득분은 상증법 §35 구 규정이라 이 계산을 지원하지 않음",
    );
  }

  // 시가 미입력 — 자동 채움 없음. 취득측 특수관계법인(영 §163⑩2호)은 처분금액만 더하므로 시가를 쓰지 않는다(선택 입력).
  const marketValueUsed = !(side === "purchase" && counterparty === "related_corp");
  if (marketValueUsed && input.marketValue <= 0) {
    return unsupported(input, "market_value_required", "시가를 입력해야 조정 여부를 판정할 수 있음");
  }

  return side === "sale" ? adjustSale(input) : adjustPurchase(input);
}

// ── 양도측 ────────────────────────────────────────────────────


function adjustSale(input: RelatedPartyPriceInput): RelatedPartyPriceAdjustment {
  // 특수관계 없는 법인 + 2026.1.1. 이후 양도 — §96③2호 나목(영 §161의3) 처분 여부.
  // 법문이 「시가보다 높은 가격으로 양도한 경우로서 …」라 대가가 시가 이하이면 가목·나목 모두 성립하지 않는다 — 처분 질문·차단·확인 필요를 붙이지 않는다.
  if (asksUnrelatedCorpDisposition(input.counterparty, input.tradeDate) && input.contractPrice > input.marketValue) {
    if (input.corpDisposition === undefined) {
      return unsupported(input, "corp_disposition_required", "법인세법상 배당·기타소득 처분 여부를 선택해야 함");
    }
    if (input.corpDisposition === "yes") {
      return unsupported(
        input,
        "unrelated_corp_disposition_unsupported",
        `${RELATED_PARTY_PRICE.DECREE161_3} 처분금액 차감은 자동 반영하지 않음 — 법인세법상 배당·기타소득으로 처분된 금액이 있으면 이 계산을 지원하지 않음`,
      );
    }
    const r = adjustSaleCore(input);
    if (input.corpDisposition !== "unknown" || r.status === "unsupported") return r;
    return {
      ...r,
      needsConfirmation: true,
      message: r.message ? `${r.message}; ${UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE}` : UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE,
    };
  }
  return adjustSaleCore(input);
}

function adjustSaleCore(input: RelatedPartyPriceInput): RelatedPartyPriceAdjustment {
  const { counterparty, contractPrice, marketValue } = input;

  if (counterparty === "related_corp") {
    // 법 §96③1호 — 시가 대체. §35를 호출하지 않는다.
    if (contractPrice <= marketValue) {
      return unsupported(
        input,
        "related_corp_not_above_market",
        "특수관계법인에 시가 이하로 양도한 거래는 법 §96③1호(고가양도)에 해당하지 않음 — 법 §101① 영역이라 자동 계산하지 않음",
      );
    }
    if (input.corpDisposition === undefined) {
      return unsupported(input, "corp_disposition_required", "법인세법 §67 소득처분 금액 유무를 선택해야 함");
    }
    if (input.corpDisposition === "no") {
      return notApplied(input, "corp_disposition_none", "소득처분 금액 없음 — 조정 없음");
    }
    if (input.corpDisposition === "unknown") {
      return notApplied(input, "corp_disposition_unknown", "소득처분 금액 유무를 모름 — 조정하지 않음, 확인 필요", {
        needsConfirmation: true,
      });
    }
    const reduced = contractPrice - marketValue;
    return {
      ...base(input),
      status: "applied",
      applied: true,
      adjustedPrice: marketValue,
      disposalAdjustment: reduced,
      basis: "96_3_1",
      breakdown: [
        { label: "거래대가", amount: contractPrice },
        { label: "법인세법 §52에 따른 시가", amount: marketValue, lawRef: RELATED_PARTY_PRICE.SEC96_3_CLAUSE1 },
        { label: `조정 후 ${SALE_LABEL} (시가로 대체)`, amount: marketValue, lawRef: RELATED_PARTY_PRICE.SEC96_3_CLAUSE1 },
      ],
      appliedLaws: [RELATED_PARTY_PRICE.SEC96_3, RELATED_PARTY_PRICE.SEC96_3_CLAUSE1],
    };
  }

  // related_person · unrelated — 법 §96③2호 가목 + 상증법 §35
  if (isUnrelatedCounterparty(counterparty)) {
    if (input.justifiableReason === undefined) {
      return unsupported(input, "justifiable_reason_required", "거래관행상 정당한 사유 유무를 선택해야 함");
    }
    if (input.justifiableReason === "exists") {
      return notApplied(input, "justifiable_reason_exists", "거래관행상 정당한 사유 있음(상증법 §35②) — 조정 없음");
    }
    if (input.justifiableReason === "unknown") {
      return notApplied(input, "justifiable_reason_unknown", "정당한 사유 유무를 모름 — 조정하지 않음, 확인 필요", {
        needsConfirmation: true,
      });
    }
  }

  if (contractPrice <= marketValue) {
    return notApplied(input, "not_above_market", "대가가 시가 이하라 고가양도에 해당하지 않음 — 조정 없음", {
      reverseDirectionNotice: counterparty === "related_person" && contractPrice < marketValue,
    });
  }

  return applyBargain(input, "sale", "96_3_2_ga", SALE_LABEL);
}

// ── 취득측 ────────────────────────────────────────────────────

function adjustPurchase(input: RelatedPartyPriceInput): RelatedPartyPriceAdjustment {
  const { counterparty, contractPrice, marketValue } = input;

  if (counterparty === "related_corp") {
    // 영 §163⑩2호 — 소득처분 금액 가산. 증여세(⑩1호)가 아니라 법인세법 §67 소득처분 사실이다.
    if (input.corpDisposition === undefined) {
      return unsupported(input, "corp_disposition_required", "법인세법 §67 소득처분 금액 유무를 선택해야 함");
    }
    if (input.corpDisposition === "no") {
      return notApplied(input, "corp_disposition_none", "소득처분 금액 없음 — 조정 없음");
    }
    if (input.corpDisposition === "unknown") {
      return notApplied(input, "corp_disposition_unknown", "소득처분 금액 유무를 모름 — 조정하지 않음, 확인 필요", {
        needsConfirmation: true,
      });
    }
    const amount = input.corpDispositionAmount ?? 0;
    if (amount <= 0) {
      return unsupported(input, "corp_disposition_amount_required", "소득처분 금액을 입력해야 함");
    }
    return {
      ...base(input),
      status: "applied",
      applied: true,
      adjustedPrice: contractPrice + amount,
      disposalAdjustment: amount,
      basis: "163_10_2",
      breakdown: [
        { label: "거래대가", amount: contractPrice },
        { label: "법인세법 §67 소득처분 금액", amount, lawRef: RELATED_PARTY_PRICE.DECREE163_10_CLAUSE2 },
        { label: `조정 후 ${PURCHASE_LABEL}`, amount: contractPrice + amount, lawRef: RELATED_PARTY_PRICE.DECREE163_10_CLAUSE2 },
      ],
      appliedLaws: [RELATED_PARTY_PRICE.DECREE163_10, RELATED_PARTY_PRICE.DECREE163_10_CLAUSE2],
    };
  }

  // related_person · unrelated — 영 §163⑩1호 + 상증법 §35
  if (isUnrelatedCounterparty(counterparty)) {
    if (input.justifiableReason === undefined) {
      return unsupported(input, "justifiable_reason_required", "거래관행상 정당한 사유 유무를 선택해야 함");
    }
    if (input.justifiableReason === "exists") {
      return notApplied(input, "justifiable_reason_exists", "거래관행상 정당한 사유 있음(상증법 §35②) — 조정 없음");
    }
    if (input.justifiableReason === "unknown") {
      return notApplied(input, "justifiable_reason_unknown", "정당한 사유 유무를 모름 — 조정하지 않음, 확인 필요", {
        needsConfirmation: true,
      });
    }
  }

  if (input.giftTaxed === undefined) {
    return unsupported(input, "gift_taxed_required", "증여세를 과세받았는지 선택해야 함");
  }
  if (input.giftTaxed === "no") {
    return notApplied(input, "gift_not_taxed", "증여세를 과세받지 않음(영 §163⑩1호 요건 미충족) — 조정 없음");
  }
  if (input.giftTaxed === "unknown") {
    return notApplied(input, "gift_taxed_unknown", "증여세 과세 여부를 모름 — 조정하지 않음, 확인 필요", {
      needsConfirmation: true,
    });
  }

  if (contractPrice >= marketValue) {
    return notApplied(input, "not_below_market", "대가가 시가 이상이라 저가양수에 해당하지 않음 — 조정 없음", {
      reverseDirectionNotice: counterparty === "related_person" && contractPrice > marketValue,
    });
  }

  return applyBargain(input, "purchase", "163_10_1", PURCHASE_LABEL);
}

// ── 공통: 상증법 §35 증여재산가액 (단일 소스 detectBargainTransfer) ──

function applyBargain(
  input: RelatedPartyPriceInput,
  transactionType: RelatedPartySide,
  basis: "96_3_2_ga" | "163_10_1",
  label: string,
): RelatedPartyPriceAdjustment {
  const bt = detectBargainTransfer({
    transactionPrice: input.contractPrice,
    marketValue: input.marketValue,
    isRelatedParty: input.counterparty === "related_person",
    transactionType,
    // 「모름」·「있음」은 위에서 이미 끊었다 — 여기 도달한 비특수관계인은 정당한 사유 «없음»으로 확정된 경우뿐이다.
    hasJustifiableReason: false,
  });

  const lawRef = basis === "96_3_2_ga" ? RELATED_PARTY_PRICE.SEC96_3_CLAUSE2 : RELATED_PARTY_PRICE.DECREE163_10_CLAUSE1;
  const laws =
    basis === "96_3_2_ga"
      ? [RELATED_PARTY_PRICE.SEC96_3, RELATED_PARTY_PRICE.SEC96_3_CLAUSE2]
      : [RELATED_PARTY_PRICE.DECREE163_10, RELATED_PARTY_PRICE.DECREE163_10_CLAUSE1];

  if (!bt.isSubjectToGiftTax) {
    // 증여재산가액 0 — 조정 없음. §35 판정 breakdown을 그대로 보여 준다.
    return {
      ...base(input),
      priceDifference: bt.priceDifference,
      notAppliedCode: "below_threshold",
      message: `상증법 §35 요건 미충족(${bt.exclusionReason ?? "증여재산가액 0"}) — 조정 없음`,
      breakdown: bt.breakdown,
      appliedLaws: bt.appliedLaws,
    };
  }

  const gift = bt.deemedGiftAmount;
  const adjusted = transactionType === "sale" ? input.contractPrice - gift : input.contractPrice + gift;
  return {
    ...base(input),
    status: "applied",
    applied: true,
    adjustedPrice: adjusted,
    giftAmount: gift,
    priceDifference: bt.priceDifference,
    deduction: bt.priceDifference - gift,
    basis,
    breakdown: [
      ...bt.breakdown,
      {
        label: `조정 후 ${label} (거래대가 ${transactionType === "sale" ? "−" : "+"} 증여재산가액)`,
        amount: adjusted,
        lawRef,
      },
    ],
    appliedLaws: [...laws, ...bt.appliedLaws],
  };
}
