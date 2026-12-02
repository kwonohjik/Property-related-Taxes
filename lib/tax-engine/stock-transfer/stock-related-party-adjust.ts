/**
 * 주식 양도세 — 특수관계인 등 고가양도·저가양수 가격 조정 **엔진 STEP 훅** (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §3.3 (PR-3)
 *
 * - 양도측: STEP 2(양도가액) 직후, `resolveAcquisitionBasis` **전**에 양도가액을 조정한다 — 법 §96③ 본문이 조정값을
 *   «양도 당시의 실지거래가액»으로 보므로 환산취득가 분자·개산공제 등 이후 모든 단계가 조정값을 쓴다(R-1).
 * - 취득측: STEP 3(취득가액) 직후, 실지거래가액 취득가액에 영 §163⑩ 가산분을 더한다.
 * - 증권거래세는 조정 전 거래대가 기준이다(증권거래세법은 실제 양도가액을 과세표준으로 한다) — `contractTransferPrice`를 돌려준다.
 *
 * 판정은 `evaluateStockRelatedPartyPrice` 하나(⑫ refine · ⑧ validate와 단일 소스)다. 범위 밖이면 TaxCalculationError로 막는다 —
 * 엔진 직접 호출에서도 조용히 조정하지 않는다. 입력에 상대방이 없으면(기본) 아무것도 바꾸지 않는다.
 * per_share 입력이어도 총액에서 증여재산가액을 뺀다 — 주당 단가로 자동 안분하지 않는다.
 */
import { evaluateStockRelatedPartyPrice } from "@/lib/calc/stock-related-party-price-scope";
import { stockRelatedPartyAcquisitionStructureIssue } from "@/lib/calc/stock-related-party-price-scope";
import { isRelatedPartyPriceRequested } from "@/lib/calc/related-party-price-scope";
import { isListedStockMarketType } from "./stock-related-party-acq-venue";
import { buildRelatedPartyWarnings } from "../related-party-price-notices";
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import type { AcquisitionBasisResult } from "./stock-acquisition-basis";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

export interface StockRelatedPartyResolved {
  /** 조정 후 양도가액 — 조정이 없으면 받은 값 그대로 */
  transferPrice: number;
  /** 조정 전 거래대가 — 증권거래세 기준 */
  contractTransferPrice: number;
  /** 취득가액에 더할 금액(조정 후 − 조정 전). 취득측 미적용이면 0 */
  acquisitionDelta: number;
  /** 결과 echo — 조정을 쓰지 않으면 undefined */
  echo?: NonNullable<StockTransferResult["relatedPartyPriceAdjustment"]>;
  /** 결과 `warnings`에 덧붙일 확인 필요 고지 */
  warnings: string[];
}

/** STEP 2 직후 호출 — 양도가액 조정과 취득측 가산분을 한 번에 평가한다. */
export function resolveStockRelatedParty(input: StockTransferInput, transferPrice: number): StockRelatedPartyResolved {
  const none: StockRelatedPartyResolved = { transferPrice, contractTransferPrice: transferPrice, acquisitionDelta: 0, warnings: [] };
  const body = input as unknown as Record<string, unknown>;
  if (!isRelatedPartyPriceRequested(body)) return none;

  const ev = evaluateStockRelatedPartyPrice(body);
  const first = ev.issues[0];
  if (first) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, first.message, { path: first.path });

  const adjustments = { ...(ev.sale ? { sale: ev.sale } : {}), ...(ev.purchase ? { purchase: ev.purchase } : {}) };
  // 상장주식 취득측은 범위 안(= 시간외대량매매·장외·2026.2.27. 전 취득한 다자간매매체결회사)이어야 여기까지 온다 — 그 장소를 결과에 남긴다
  // 특수관계법인(영 §163⑩2호)은 장소를 묻지 않는다 — 남은 값이 있어도 echo에 싣지 않는다
  const acqVenue = ev.purchase && isListedStockMarketType(input.marketType) && input.rpAcqCounterparty !== "related_corp" && (input.rpAcqVenue === "after_hours" || input.rpAcqVenue === "otc" || input.rpAcqVenue === "ats") ? input.rpAcqVenue : undefined;
  return {
    transferPrice: ev.sale ? ev.adjustedTransferPrice : transferPrice,
    contractTransferPrice: transferPrice,
    acquisitionDelta: ev.purchase ? ev.purchase.adjustedPrice - ev.purchase.contractPrice : 0,
    echo: { ...adjustments, ...(acqVenue ? { acqVenue } : {}) },
    warnings: buildRelatedPartyWarnings(adjustments),
  };
}

/** STEP 3 결과에 취득측 가산분을 더한다 — 가산이 없으면 받은 객체 그대로(같은 참조). */
export function addStockAcquisitionDelta(basis: AcquisitionBasisResult, delta: number): AcquisitionBasisResult {
  return delta === 0 ? basis : { ...basis, acquisitionPrice: basis.acquisitionPrice + delta };
}

/**
 * 비과세 조기 반환(K-OTC 중소·중견·벤처)은 STEP 2 전에 끝나 가격 조정을 평가하지 않는다 — 세액이 0이라 효과가 없지만
 * 입력을 조용히 버리지 않도록 알린다. 조정 입력이 없으면 undefined.
 */
export function stockRelatedPartyExemptNotice(input: StockTransferInput): string | undefined {
  return isRelatedPartyPriceRequested(input as unknown as Record<string, unknown>)
    ? "비과세 대상이라 특수관계인 가격 조정(소득세법 §96③·시행령 §163⑩)은 계산에 반영하지 않았습니다"
    : undefined;
}

/**
 * 이월과세 시나리오 B(`buildStockScenarioB`)가 `acquisitionCause`를 «purchase»로 되돌리기 **전**에 원래 입력으로 취득측
 * 구조 범위를 본다 — 되돌린 뒤에는 STEP 2.5 훅이 매매로 읽어 `acq_cause` 차단을 우회한다(이월과세·lot 입력은 취득측 조정 범위 밖).
 * 취득측 상대방이 없으면(기본) 아무것도 하지 않는다.
 */
export function assertStockRelatedPartyAcquisitionBeforeCarryoverReset(input: StockTransferInput): void {
  const cp = (input as { rpAcqCounterparty?: unknown }).rpAcqCounterparty;
  if (cp === undefined || cp === "none") return;
  const first = stockRelatedPartyAcquisitionStructureIssue(input as unknown as Record<string, unknown>);
  if (first) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, first.message, { path: "rpAcqCounterparty" });
}
