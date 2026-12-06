/**
 * 자기주식 보유 법인의 별지 부표3 제1쪽 표시 — 화면(`Page1CoverSection.tsx`)·PDF 공용 단일 출처.
 *
 * 서식의 「④는 ③을 ①로 나눈 값」이 자기주식 평가에서는 그대로 성립하지 않아, 읽는 사람이 검산할 수 있게 한다.
 *   - 소각·감자: ① 칸을 발행주식총수 − 자기주식으로 표시 → ④는 ③을 ①로 나눈 값
 *   - 일시보유: 서식 숫자는 그대로 두고 ④(80% 재계산이면 ⑥까지)의 산식을 각주로 적는다
 * 표시 전용 — 값은 전부 엔진 결과를 읽는다.
 */

import { section54_1FloorPercentLabel } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import type {
  UnlistedStockValuationInput,
  UnlistedStockValuationResult,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { fmt } from "./BesshiSharedAtoms";

/** ① 발행주식총수 칸 — 소각·감자 목적 자기주식은 차감 후 주식수 */
export function resolveIssuedSharesDisplay(
  input: UnlistedStockValuationInput,
  result?: UnlistedStockValuationResult,
): number {
  const t = result?.treasuryStockApplied;
  return t?.purpose === "cancellation" ? t.effectiveTotalShares : input.totalShares;
}

/** 제1쪽 3번 표 아래 각주 — 자기주식이 없으면 빈 배열 */
export function buildTreasuryFormNotes(
  input: UnlistedStockValuationInput,
  result: UnlistedStockValuationResult,
): string[] {
  const t = result.treasuryStockApplied;
  if (!t) return [];
  const total = fmt(input.totalShares);
  const shares = fmt(t.shares);
  if (t.purpose === "cancellation") {
    return [
      `① 발행주식총수 ${fmt(t.effectiveTotalShares)}주 = 발행주식총수 ${total}주 − 소각·감자 목적 자기주식 ${shares}주`,
    ];
  }
  const notes = [
    `④ ${fmt(result.netAssetPerShare)}원 = (③ ${fmt(result.netAssetTotal)}원 + 일시보유 자기주식 ${shares}주 × 1주당 재평가액 ${fmt(t.revaluationPerShare ?? 0)}원)을 ① ${total}주로 나눈 값 (원 미만 버림)`,
  ];
  // §63② 공모가격 등이 ⑥을 갈음하면 재계산 각주는 ⑥을 설명하지 않는다
  if (t.floor80SelfReferentialApplied && result.finalPerShareValue === t.selfReferentialValue) {
    const pct = section54_1FloorPercentLabel(result.netAssetFloorRate);
    notes.push(
      `⑥ ${fmt(result.finalPerShareValue)}원 = 재계산한 순자산가치 ${fmt(t.floor80NetAssetValue ?? 0)}원의 ${pct} — 재계산한 순자산가치는 ③ ${fmt(result.netAssetTotal)}원을 (① ${total}주 − 자기주식 ${shares}주 × ${pct})로 나눈 값, 원 미만 버림 (재재산-616)`,
    );
  }
  return notes;
}
