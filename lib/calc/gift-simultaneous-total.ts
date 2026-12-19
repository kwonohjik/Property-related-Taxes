/**
 * 동시증여 수증자 총 납부세액 합계(상증법 §4의2①) — 화면 합계 카드(GiftSimultaneousResultSections)와
 * 결과 PDF(gift-besshi-pages)·이력 드로어(HistoryDetailDrawer)가 같은 축으로 더하도록 한 곳에 둔다.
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

/**
 * 결과 PDF·이력 저장에 싣는 resultData — 건 0 결과 최상위 + 추가 건(`simultaneousResults`·`simultaneousResultLabels`).
 * 추가 건이 없으면 건 0 결과를 **그대로**(같은 참조·키 추가 없음) 돌려준다 — 단건 이력의 저장 모양·contentHash가 바뀌지 않는다.
 */
export function withGiftSimultaneousResults(
  result: GiftTaxResult,
  simultaneousResults: GiftTaxResult[] | undefined,
  simultaneousResultLabels: string[] | undefined,
): Record<string, unknown> {
  const base = result as unknown as Record<string, unknown>;
  if (!simultaneousResults || simultaneousResults.length === 0) return base;
  return { ...base, simultaneousResults, simultaneousResultLabels: simultaneousResultLabels ?? [] };
}

/**
 * 이력 resultData의 동시증여 추가 건 수와 수증자 총 납부세액 합계(화면 합계 카드와 같은 식).
 * 추가 건이 저장돼 있지 않으면(단건·이 키가 생기기 전 이력) undefined.
 */
export function storedGiftSimultaneousTotal(
  resultData: Record<string, unknown>,
): { count: number; total: number } | undefined {
  const extra = resultData.simultaneousResults;
  if (!Array.isArray(extra) || extra.length === 0) return undefined;
  const all = [resultData as unknown as GiftTaxResult, ...(extra as GiftTaxResult[])];
  return { count: extra.length, total: all.reduce((s, r) => s + giftCasePayable(r), 0) };
}

/** 합계 산식 안내 */
export function giftSimultaneousTotalNote(all: GiftTaxResult[]): string {
  return all.some((r) => r.totalPayableWithPenalty != null)
    ? "수증자 총 납부세액 합계 = 건별 총 납부세액(가산세가 있는 건은 결정세액 + 가산세)의 합"
    : "수증자 총 납부세액 합계 = 건 0 결정세액 + 건 1 결정세액 + … + 건 N 결정세액";
}
