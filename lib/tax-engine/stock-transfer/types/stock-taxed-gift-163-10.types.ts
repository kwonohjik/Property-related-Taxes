/**
 * 주식 양도세 — 과세받은 증여재산가액의 취득가액 가산·차감 (소득세법 시행령 §163⑩1호) 타입
 *
 * 계산·범위 판정: `../stock-taxed-gift-163-10.ts`. §45의3~§45의5 증여의제이익은 별도 칸(`deemedProfit453`)이라 여기에 없다.
 */

/** 적용 조문 — 상증법 §41의3·§41의5 상장이익 / §35 저가양수(직접 입력) / 그 밖의 §163⑩1호 열거 조문 */
export type TaxedGiftProvision = "s41_3_5" | "s35" | "other";

/** 가산·차감 — 영 §163⑩1호 「또는 그 증ㆍ감액을 취득가액에 더하거나 뺀다」 */
export type TaxedGiftDirection = "add" | "subtract";

export interface TaxedGiftAdjustmentInput {
  provision: TaxedGiftProvision;
  /** 미지정 = 가산(⑤④⑧⑫·엔진 같은 기본값) */
  direction: TaxedGiftDirection;
  /** 과세받은 증여재산가액(또는 그 증·감액) 총액 — 원, 0보다 큰 정수 */
  amount: number;
  /** 그 과세 대상 주식수 — 양도분 안분의 분모. 양도 주식수로 자동 채우지 않는다 */
  targetShares: number;
}

/** [echo] 입력이 있을 때만. 금액은 모두 당회차분(§158② 기신고 합산 전) */
export interface TaxedGiftAdjustmentDetail extends TaxedGiftAdjustmentInput {
  soldShares: number;
  /** 취득가액에 반영한 금액(부호 포함) = ±floor(amount × soldShares ÷ targetShares) */
  signedDelta: number;
  /** 본 가감 전 취득가액 — 실지거래가액 + §163⑩ 자동 가산(§35·2호) + §45의3~§45의5 증여의제이익 가산 */
  acquisitionBefore: number;
  /** acquisitionBefore + signedDelta (0 이상) */
  acquisitionAfter: number;
}
