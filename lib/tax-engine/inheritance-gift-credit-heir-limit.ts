/**
 * 상증법 §28② 후단 — 상속인·수유자가 받은 증여재산의 증여세액공제 상속인별 한도 (요약 경로).
 *
 * 법령(KoreanLaw MCP 2026-12-08 재확인):
 *   상증법 §28②(시행 2026.1.2.) 전단: 「…상속세산출세액에 상속재산 … 의 과세표준에 대하여 가산한 증여재산의
 *     과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」
 *   후단: 「이 경우 그 증여재산의 수증자가 상속인이거나 수유자이면 그 상속인이나 수유자 각자가 납부할 상속세액에
 *     그 상속인 또는 수유자가 받았거나 받을 상속재산에 대하여 대통령령으로 정하는 바에 따라 계산한 과세표준에
 *     대하여 가산한 증여재산의 과세표준이 차지하는 비율을 곱하여 계산한 금액을 한도로 각자가 납부할 상속세액에서
 *     공제한다.」
 *   상증령 §20의4: 「…"대통령령으로 정하는 바에 따라 계산한 과세표준"이란 제3조제1항제1호에 따른 상속인별
 *     상속세 과세표준 상당액을 말한다.」
 *
 * 그래서 상속인·수유자가 받은 증여는 전단(전체 합산) 한도가 아니라 상속인별 한도의 합으로 공제한다.
 * 상속인별 「각자가 납부할 상속세액」 = ⑪ 산출세액 배부 + 그 상속인의 §27 세대생략 할증 몫(*4).
 *   상증법 §3의2①은 상속인·수유자가 상속세 중 각자 몫을 납부할 의무를 정하고, §27 할증은 그 세대생략
 *   상속인·수유자에게만 귀속된다. 후단 「각자가 납부할 상속세액」은 전단의 §26 정의어 「상속세산출세액」과 다른
 *   용어다 — 할증을 넣는다(사용자 결정 2026-12-09). 결정 당시 근거로 적은 「전단도 산출세액 + 할증을 쓴다」는
 *   전제는 이후 정정(전단 = §26 산출세액, 할증 제외 — inheritance-gift-tax-credit.ts)으로 사라졌고 결정 자체는 유지한다.
 * ⑪·*4·「과세표준 상당액」은 상속인별 배부 엔진(inheritance-allocation.ts)이 만든 값을 쓰고, 한도 산식·반올림도
 * 배부표 ⑫b와 같은 함수(heirPriorGiftCreditLimit — ⑪을 반올림 전 유리수로 두고 한 번만 round-half-up)로 둔다.
 * 그래야 Σ⑬ = 요약 §69 기준이 되어 배부표와 결정세액이 맞는다.
 *
 * 2001.1.1. 전 상속개시분은 구 §28② 후단 재산가액 비율 — 배부 엔진이 basis.valueRatio를 채우고 한도는
 * heirValueRatioLimit(inheritance-gift-credit-value-ratio.ts — 배부 ⑫b·흡수자와 같은 함수)로 낸다.
 *
 * 한도 분자에는 조특법 특례(창업자금·가업승계) 과세표준을 넣지 않는다(호출부가 일반 증여만 넘긴다 —
 * 조특법 §30의5⑩ 「같은 조 제2항에도 불구하고」).
 *
 * Pure Engine.
 */

import { heirPriorGiftCreditLimit } from "./inheritance-allocation-corporate";
import type { HeirAllocationResult } from "./types/inheritance-allocation-result.types";
import type { PriorGift } from "./types/inheritance-gift.types";
import { heirValueRatioLimit } from "./inheritance-gift-credit-value-ratio";
import type { HeirValueRatioBasis } from "./inheritance-gift-credit-value-ratio";

/** 상속인·수유자별 §28② 후단 한도 기준값 (배부 엔진 산출) */
export interface HeirGiftCreditBasis {
  /** 배부대상 산출세액 — ⑪ = 이 값 × 과세표준 상당액 / computedTaxShareDenominator (반올림 전) */
  distributableTax: number;
  /** ⑪ 산출세액 배부 분모 */
  computedTaxShareDenominator: number;
  /** 그 상속인 §27 할증(*4) — 각자가 납부할 상속세액 = ⑪ + *4 */
  surcharge: number;
  /** ⑥ 과세표준 상당액(상증령 §3①1호) */
  taxBaseShare: number;
  /** 음수 과세표준 상당액을 0 처리한 배부 — 배부표 ⑫b와 같은 100% 상한(확정 ⑪ + 할증 이하) */
  capAtTaxBaseShare?: boolean;
  /** 가목이 음수가 아닌 배부 — 한도는 확정 ⑪ + 할증 이하(heirPriorGiftCreditLimit) */
  capAtTaxDue?: boolean;
  computedTaxShare?: number;
  /** 2001.1.1. 전 상속개시분 — 구 §28② 후단 재산가액 비율 기준값. 있으면 위 두 값 대신 이것으로 한도를 낸다 */
  valueRatio?: HeirValueRatioBasis;
}

/** 상속인별 공제 1행 */
export interface HeirLimitedGiftCredit {
  doneeId: string;
  /** 이 상속인이 받은 일반 증여의 증여세 산출세액 합 */
  giftTax: number;
  /** 같은 증여의 과세표준 합 (한도 분자) */
  giftTaxBase: number;
  /** 같은 증여의 증여재산가액 합 (2001.1.1. 전 상속개시분 한도 분자) */
  giftValue: number;
  /** §28② 후단 한도 = round((⑪ + *4) × 증여 과세표준 / 과세표준 상당액) — ⑪은 반올림 전 유리수 · 2001.1.1. 전 개시분은 heirValueRatioLimit */
  limit: number;
  /** Min(증여세, 한도) */
  credit: number;
}

/**
 * 배부 결과에서 §3의2① 납부의무자(상속인·수유자 — 영리법인·상속인 외 자연인 제외)의 후단 한도 기준값을 모은다.
 */
export function heirGiftCreditBasisFrom(
  allocation: HeirAllocationResult,
): Map<string, HeirGiftCreditBasis> {
  const basis = new Map<string, HeirGiftCreditBasis>();
  const vr = allocation.giftCreditValueRatio;
  for (const p of Object.values(allocation.perHeir)) {
    if (p.isTaxPayer !== true) continue;
    basis.set(p.heirId, {
      distributableTax: allocation.distributableTax,
      computedTaxShareDenominator: allocation.computedTaxShareDenominator,
      surcharge: p.generationSkipSurcharge,
      taxBaseShare: p.taxBaseShare,
      capAtTaxBaseShare: allocation.clampedTaxBaseShareByHeir !== undefined,
      capAtTaxDue: allocation.indirectNumerator >= 0,
      // 비율 없이 배부한 몫(unratedTaxShare)은 한도에 넣지 않는다 — 배부표 조정이 결정세액을 바꾸지 않게
      computedTaxShare: p.computedTaxShare - (p.unratedTaxShare ?? 0),
      ...(vr
        ? {
            valueRatio: {
              computedTax: vr.computedTax,
              heirsEstateValue: vr.heirsEstateValue,
              surcharge: p.generationSkipSurcharge,
              heirValue: p.taxableValueShare,
              payableTax: p.computedTaxShare - (p.unratedTaxShare ?? 0) + p.generationSkipSurcharge,
            },
          }
        : {}),
    });
  }
  return basis;
}

/**
 * 상속인·수유자 수증 증여(호출부가 걸러 넘긴 일반 증여)를 수증자별로 묶어 §28② 후단 한도로 공제한다.
 * 입력 순서대로 처음 나온 수증자 순서를 유지한다.
 */
export function calcHeirLimitedGiftCredits(
  gifts: PriorGift[],
  basis: ReadonlyMap<string, HeirGiftCreditBasis>,
): HeirLimitedGiftCredit[] {
  const byDonee = new Map<string, { giftTax: number; giftTaxBase: number; giftValue: number }>();
  for (const g of gifts) {
    if (!g.doneeId || !basis.has(g.doneeId)) continue;
    const prev = byDonee.get(g.doneeId) ?? { giftTax: 0, giftTaxBase: 0, giftValue: 0 };
    byDonee.set(g.doneeId, {
      giftTax: prev.giftTax + g.giftTaxPaid,
      giftTaxBase: prev.giftTaxBase + (g.giftTaxBase ?? g.giftAmount),
      giftValue: prev.giftValue + g.giftAmount,
    });
  }
  return [...byDonee].map(([doneeId, { giftTax, giftTaxBase, giftValue }]) => {
    const b = basis.get(doneeId)!;
    const limit = b.valueRatio
      ? heirValueRatioLimit(b.valueRatio, giftValue)
      : heirPriorGiftCreditLimit({ ...b, giftTaxBase });
    return { doneeId, giftTax, giftTaxBase, giftValue, limit, credit: Math.min(giftTax, limit) };
  });
}
