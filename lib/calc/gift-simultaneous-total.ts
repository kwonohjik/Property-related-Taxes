/**
 * 동시증여 수증자 총 납부세액 합계(상증법 §4의2①) — 화면 합계 카드(GiftSimultaneousResultSections)와
 * 결과 PDF(gift-besshi-pages)가 같은 축으로 더하도록 한 곳에 둔다.
 *
 * 건별 총 납부세액 = 결과 헤드라인 정본(`resolveHeadlineTax` — 가산세가 있으면 결정세액 + 가산세, RO2612 A1).
 */
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveHeadlineTax } from "@/lib/calc/result-headline-tax";

/** 건별 총 납부세액 */
export function giftCasePayable(r: GiftTaxResult): number {
  const h = resolveHeadlineTax("gift", r as unknown as Record<string, unknown>);
  return h?.kind === "amount" ? h.amount : r.finalTax;
}

/** 행 라벨 — 가산세가 붙은 건은 「결정세액 + 가산세」로 적는다 */
export function giftCasePayableLabel(r: GiftTaxResult, prefix: string): string {
  return r.totalPayableWithPenalty != null ? `${prefix} 총 납부세액 (결정세액 + 가산세)` : `${prefix} 결정세액`;
}

/** 합계 산식 안내 */
export function giftSimultaneousTotalNote(all: GiftTaxResult[]): string {
  return all.some((r) => r.totalPayableWithPenalty != null)
    ? "수증자 총 납부세액 합계 = 건별 총 납부세액(가산세가 있는 건은 결정세액 + 가산세)의 합"
    : "수증자 총 납부세액 합계 = 건 0 결정세액 + 건 1 결정세액 + … + 건 N 결정세액";
}
