/**
 * ⑭ 특수관계인 등 고가양도·저가양수 가격 조정 — route **단일 치환 지점** (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §3.2 (PR-2)
 *
 * Zod 통과 직후 한 번만 `transferPrice`·`acquisitionPrice`를 조정값으로 바꾸고, 원본은 echo에 싣는다.
 * 엔진 STEP 안에서 바꾸지 않는 이유 — route가 `data.transferPrice`를 읽는 곳이 여럿이다
 * (`route.ts` 일반건물·겸용 분기 · `engine-input.ts` §163⑨ 입력·총양도가액 주입). 엔진 안에서 바꾸면 원본값이 남아 표시와 계산이 어긋난다.
 * 조정값은 법 §96③ 본문(「그 가액을 해당 자산의 양도 당시의 실지거래가액으로 본다」)대로 **이후 모든 단계**(12억 판정 · 환산 분자 ·
 * 이월과세 A/B 재귀)가 쓴다 — 치환이 한 지점이라 모두 같은 값을 읽는다.
 *
 * 치환 뒤에는 조정 입력(`rp*` 10키)을 지운다 — 엔진 입력(`buildTransferEngineInput`)에 닿지 않으므로 재귀 호출이 다시 조정하지 못한다
 * (이중 조정 차단 · `carryoverTaxation`을 재귀에서 비우는 관례와 같다).
 *
 * 범위(v1): 부동산 단건 일반 경로. 범위 밖은 ⑫ refine이 400으로 막고, 여기서도 같은 `evaluateRelatedPartyPrice`가 던진다(이중 방어).
 */
import {
  evaluateRelatedPartyPrice,
  isRelatedPartyPriceRequested,
  RELATED_PARTY_PRICE_BODY_KEYS,
} from "@/lib/calc/related-party-price-scope";
import { RELATED_PARTY_REVERSE_DIRECTION_NOTICE } from "@/lib/tax-engine/related-party-price-notices";
import { RELATED_PARTY_SALE_GIFT_TAX_NOTICE } from "@/lib/tax-engine/related-party-price-notices";
import { buildRelatedPartyWarnings } from "@/lib/tax-engine/related-party-price-notices";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";

type PriceBody = { transferPrice: number; acquisitionPrice: number };

export interface RelatedPartyPriceSubstitution<T extends PriceBody> {
  /** 치환된 입력 — 조정을 쓰지 않으면 받은 객체 그대로(같은 참조) */
  data: T;
  /** 결과 echo — 조정을 쓰지 않으면 undefined */
  echo?: NonNullable<TransferTaxResult["relatedPartyPriceAdjustment"]>;
  /** 결과 `warnings`에 덧붙일 확인 필요 고지 */
  warnings: string[];
}

// 고지 문구 단일 소스는 `lib/tax-engine/related-party-price-notices.ts`(주식 엔진과 공용) — 기존 import 경로 유지를 위해 재수출한다
export { RELATED_PARTY_REVERSE_DIRECTION_NOTICE, RELATED_PARTY_SALE_GIFT_TAX_NOTICE };

export function substituteRelatedPartyPrice<T extends PriceBody>(data: T): RelatedPartyPriceSubstitution<T> {
  const body = data as unknown as Record<string, unknown>;
  if (!isRelatedPartyPriceRequested(body)) return { data, warnings: [] };

  const ev = evaluateRelatedPartyPrice(body);
  const first = ev.issues[0];
  if (first) {
    throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, first.message, { path: first.path });
  }

  const cleared = Object.fromEntries(RELATED_PARTY_PRICE_BODY_KEYS.map((k) => [k, undefined]));
  const substituted = {
    ...data,
    ...cleared,
    transferPrice: ev.adjustedTransferPrice,
    acquisitionPrice: ev.adjustedAcquisitionPrice,
  } as T;

  const echo = { ...(ev.sale ? { sale: ev.sale } : {}), ...(ev.purchase ? { purchase: ev.purchase } : {}) };
  return {
    data: substituted,
    echo,
    warnings: buildRelatedPartyWarnings(echo),
  };
}
