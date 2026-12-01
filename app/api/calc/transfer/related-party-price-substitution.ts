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
import { RELATED_PARTY_PRICE } from "@/lib/tax-engine/legal-codes/related-party-price";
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

export const RELATED_PARTY_SALE_GIFT_TAX_NOTICE = `양도자가 증여재산가액으로 과세받는지는 별도로 확인이 필요합니다 — 이 계산은 ${RELATED_PARTY_PRICE.SEC96_3_CLAUSE2_GA}에 따라 증여재산가액을 양도가액에서 뺀 것입니다`;
export const RELATED_PARTY_REVERSE_DIRECTION_NOTICE =
  "특수관계인과의 저가양도·고가양수는 소득세법 §101①(부당행위계산) 영역이라 이 계산에 자동 반영하지 않았습니다 — 확인이 필요합니다";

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

  const warnings: string[] = [];
  for (const [label, r] of [["양도측", ev.sale], ["취득측", ev.purchase]] as const) {
    if (!r) continue;
    if (r.needsConfirmation && r.message) warnings.push(`[${label}] ${r.message}`);
    if (r.reverseDirectionNotice) warnings.push(RELATED_PARTY_REVERSE_DIRECTION_NOTICE);
  }
  if (ev.sale?.basis === "96_3_2_ga") warnings.push(RELATED_PARTY_SALE_GIFT_TAX_NOTICE);

  return {
    data: substituted,
    echo: { ...(ev.sale ? { sale: ev.sale } : {}), ...(ev.purchase ? { purchase: ev.purchase } : {}) },
    warnings,
  };
}
