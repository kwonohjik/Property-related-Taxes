/**
 * 상속인별 배부 — 수증자를 고르지 않은 비상속인 사전증여 행(수동 행, 「상속인에게 증여」 끔) 집계 (사용자 결정 2026-12-17).
 *
 * 법령(KoreanLaw MCP 현행 본문 2026-12-17): 상증령 §3①2호 — 상속인별 비율의 분모는 「상속세과세표준에서 법 제13조제1항제2호의
 *   규정에 의하여 가산한 증여재산가액중 수유자가 아닌 자에게 증여한 재산에 대한 과세표준을 차감한 가액」.
 *   그 증여의 §28 공제(§28② 본문 한도)는 상속인·수유자가 아닌 사람 몫이라 상속인이 나눌 산출세액에서 뺀다.
 *
 * 배부 엔진은 이 처리를 1단계 카드(비납부 자연인 nonPayerNaturals)에만 했다 — 수증자를 고르지 않은 행은 카드가 없어
 *   ① 간접배부 분자·산출세액 배부 분모에 그 과세표준이 남아 상속인에게 나뉘었고 ② 그 §28 공제가 배부대상 산출세액에서 빠지지 않았다.
 *   요약 §28(inheritance-gift-tax-credit.ts)은 그 공제를 넣으므로 배부표 Σ⑮가 결정세액보다 컸다
 *   (2026-12-17 실측: 며느리 1억·증여세 2천만 → +19,400,000원, 증여세 0이면 경고 없이 상속인별 ⑮만 어긋남).
 * 이제 같은 수증자(이름 키 `priorGiftDoneeKey` — 이름이 없으면 그 행 하나)끼리 묶어 카드와 같은 산식으로 공제를 낸다.
 *
 * 대상: 수증자 미선택 · 영리법인 아님 · 조특법 특례 아님(`isManualGeneralPriorGift`) · 「상속인에게 증여」 끔.
 *   켠 행은 받은 상속인을 정할 수 없어 ⑧·⑫·단계 오류가 막는다(lib/calc/prior-gift-manual-row-rule.ts).
 *
 * Pure Engine.
 */

import { isManualGeneralPriorGift } from "./inheritance-prior-gift-donee-key";
import { priorGiftDoneeKey } from "./inheritance-prior-gift-donee-key";
import type { PriorGift } from "./types/inheritance-gift.types";
import type { ManualNonHeirGiftAllocation } from "./types/inheritance-allocation-result.types";

/** 수증자를 고르지 않은 비상속인 일반 행 */
export function isManualNonHeirGift(
  g: Pick<PriorGift, "doneeId" | "beneficiaryType" | "specialTreatmentType" | "isHeir">,
): boolean {
  return isManualGeneralPriorGift(g) && !g.isHeir;
}

/** 비납부 카드와 같은 §28② 본문 공제 — 묶음의 공제 대상 과세표준·증여재산가액·증여세를 받아 한도·공제를 낸다 */
type CreditOf = (giftTaxBase: number, giftValue: number, giftTax: number) => { limit: number; credit: number };

/**
 * 수동 비상속인 행 집계. 없으면 undefined.
 * @param priorGifts 배부 엔진 입력(§13 합산 기간 안) — ⑥·⑩a는 제척기간 만료분도 그대로 센다
 * @param creditableGifts 같은 목록에서 제척기간 만료분을 뺀 것 — ⑩b·⑩c 집계
 */
export function sumManualNonHeirGifts(
  priorGifts: readonly PriorGift[],
  creditableGifts: readonly PriorGift[],
  creditOf: CreditOf,
): ManualNonHeirGiftAllocation | undefined {
  const rows = priorGifts.filter(isManualNonHeirGift);
  if (rows.length === 0) return undefined;
  const groups = new Map<string, { giftTaxBase: number; giftValue: number; giftTax: number }>();
  creditableGifts.forEach((g, i) => {
    if (!isManualNonHeirGift(g)) return;
    const key = priorGiftDoneeKey(g) ?? `__row_${i}__`;
    const prev = groups.get(key) ?? { giftTaxBase: 0, giftValue: 0, giftTax: 0 };
    groups.set(key, {
      giftTaxBase: prev.giftTaxBase + (g.giftTaxBase ?? g.giftAmount),
      giftValue: prev.giftValue + g.giftAmount,
      giftTax: prev.giftTax + g.giftTaxPaid,
    });
  });
  let creditLimit = 0;
  let credit = 0;
  for (const grp of groups.values()) {
    const c = creditOf(grp.giftTaxBase, grp.giftValue, grp.giftTax);
    creditLimit += c.limit;
    credit += c.credit;
  }
  const barred = rows.filter((g) => g.giftTaxTimeBarred === true);
  const timeBarredTax = barred.reduce((s, g) => s + g.giftTaxPaid, 0);
  const timeBarredTaxBase = barred.reduce((s, g) => s + (g.giftTaxBase ?? g.giftAmount), 0);
  return {
    count: rows.length,
    giftAmount: rows.reduce((s, g) => s + g.giftAmount, 0),
    giftTaxBase: rows.reduce((s, g) => s + (g.giftTaxBase ?? g.giftAmount), 0),
    giftTax: rows.reduce((s, g) => s + g.giftTaxPaid, 0),
    creditLimit,
    credit,
    ...(timeBarredTax > 0 || timeBarredTaxBase > 0 ? { timeBarredTax, timeBarredTaxBase } : {}),
  };
}
