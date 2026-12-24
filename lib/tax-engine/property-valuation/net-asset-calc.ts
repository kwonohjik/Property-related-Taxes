/**
 * Phase 3 모듈 — 순자산가액 계산 (별지 부표3 2~3쪽 4.순자산가액)
 *
 * 법령: 상증령 §55 ① + §17의2 1~4호 (KoreanLaw 검증 2026-05-22)
 *
 * §55①: "순자산가액은 평가기준일 현재 당해 법인의 자산을 법 §60~§66에 따라 평가한 가액에서
 *        부채를 차감한 가액으로 하며, 순자산가액이 0원 이하인 경우에는 0원으로 한다.
 *        이 경우 ... 평가한 가액이 장부가액보다 적은 경우에는 장부가액으로 한다."
 *
 * §55②: "재정경제부령이 정하는 무형고정자산·준비금·충당금등 ... 자산과 부채의 가액에서
 *        각각 차감하거나 가산한다." → §17의2 1~4호
 *
 * §55③: 영업권 가산 + 단서 1·2·3호 자동 배제 (별도 모듈 goodwill.ts에서 처리)
 *
 * 🔑 §55① 전단 0원 하한은 여기서 걸지 않는다 — §55③ 「제1항을 적용할 때 … 영업권평가액은 해당 법인의
 *    자산가액에 이를 합산한다」이므로 하한은 **영업권을 합산한 뒤**의 순자산가액(③)에 건다
 *    (사용자 결정 Q-1 2026-11-28 · 오케스트레이터 ③). 「다」는 사실(음수 가능) 그대로 돌려준다.
 *
 * 별지 부표3 2~3쪽 산식:
 *   자산총액 가 = ① + ② + ③ + ④ + ⑤ − ⑥ − ⑦
 *   부채총액 나 = ⑨ + ⑩ + ⑪ + ⑫ + ⑬ + ⑭ + ⑮ − ⑯ − ⑰ − ⑱  (2025.07.10 양식 ⑲소계 −⑱)
 *   영업권 포함 전 순자산가액 다 = 가 − 나
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 */

import { resolveCorpTaxReserved } from "./corp-tax-reserved";
import { withResolvedNetAssetAdjustments } from "./net-asset-adjustment-rows";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

export interface NetAssetCalcResult {
  /** 가. 자산총액 (별지 양식 ⑧ 소계) */
  totalAssets: number;
  /** 나. 부채총액 (별지 양식 ⑲ 소계) */
  totalLiabilities: number;
  /** 다. 영업권 포함 전 순자산가액 (가 − 나) — 0원 하한 «전» 사실값(음수 가능) */
  netAssetBeforeGoodwill: number;
}

/**
 * 순자산가액 산정 — §55① + §17의2
 *
 * @example PDF 사례 6 (p1546~1547)
 *   자산총액 ⑧ = 2,476,889,520 + 91,548,350 + 0 + 0 + 0 − 65,400,500 − 0 = 2,503,037,370
 *   부채총액 ⑲ = 1,833,780,000 + 32,627,890 + 0 + 3,262,780 + 0 + 445,785,000 + 0 − 0 − 301,770,000 + 0
 *               = 2,013,685,670
 *   영업권 포함 전 순자산가액 다 = 489,351,700원
 */
export function calcNetAssetTotal(
  raw: UnlistedNetAssetCalculation,
): NetAssetCalcResult {
  // ⑤·⑥·⑩~⑰ — 행 단위 입력 칸은 행 합
  const input = withResolvedNetAssetAdjustments(raw);
  // 자산총액 (가)
  // §17의2 1호 (자산 가산): ⑤ otherEarnedRights (지급받을 권리 확정 가액)
  // §17의2 2호 (자산 차감): ⑥ prepaidExpenses (선급비용 + 법인세령 §24①2호바목 무형자산)
  const totalAssets =
    input.bsTotalAssets +
    input.assetValuationDelta +
    resolveCorpTaxReserved(input).amount + // ③ — 행 단위 입력이면 「포함」 행 합(PR-0c)
    input.paidInCapitalIncrease +
    input.otherEarnedRights -
    input.prepaidExpenses -
    input.preGiftRetainedEarnings;

  // 부채총액 (나)
  // §17의2 3호 (부채 가산): ⑩~⑭ 법인세·농특세·지방세·배당금·퇴직급여추계
  // ⑮: 재무상태표 부채(⑨)에 없는 지급의무 확정액(§17의2 3호 나). ⑨에 이미 있는 비용 확정 충당금은 ⑰에서 빼지 않으면
  //    그대로 부채로 남는다(4호 단서 가 「그렇지 않다」 = 차감하지 않음) — ⑮에 또 넣으면 이중 계상이다.
  // §17의2 4호 본문 (부채 차감): ⑯ 제준비금 + ⑰ 제충당금
  // ⑱ deferredTaxAdjustment: 기타 (이연법인세대 등) — 차감 (2025.07.10 양식 ⑲소계 −⑱; §17의2 본칙 미명시·양식 단일근거)
  // 보험사업 단서 (§17의2 4호 나·다): ⑨에 들어 있지 않은 준비금만 받는 칸 — ⑨에 있으면 넣지 않는다(이중 계상)
  const totalLiabilities =
    input.bsTotalLiabilities +
    input.corporateTaxPayable +
    input.farmingSurtax +
    input.localIncomeTax +
    input.dividendPayable +
    input.retirementProvision +
    input.otherProvision -
    input.reserveExcluded -
    input.allowanceExcluded -
    input.deferredTaxAdjustment +
    (input.insuranceReservePolicy ?? 0) +
    (input.insuranceExtraordinaryReserve ?? 0) +
    (input.insuranceSurrenderReserve ?? 0);

  // 다. 영업권 포함 전 순자산가액 (사실값 — §55① 전단 하한은 영업권 합산 후 ③에서)
  const netAssetBeforeGoodwill = totalAssets - totalLiabilities;

  return {
    totalAssets,
    totalLiabilities,
    netAssetBeforeGoodwill,
  };
}

/**
 * 1주당 순자산가치 ④ (영업권 포함 후 순자산가액 ÷ 발행주식총수)
 *
 * @param netAssetTotalIncludingGoodwill 영업권 포함 후 순자산가액 (③)
 * @param totalShares 발행주식총수 (평가기준일 현재)
 * @returns ④ 1주당 순자산가액 = ③ / 발행주식총수
 *
 * @example PDF 사례 6: 489,351,700 / 50,000 = 9,787.034 → floor → 9,787원
 */
export function calcNetAssetPerShare(
  netAssetTotalIncludingGoodwill: number,
  totalShares: number,
): number {
  if (totalShares <= 0) return 0;
  return Math.floor(netAssetTotalIncludingGoodwill / totalShares);
}
