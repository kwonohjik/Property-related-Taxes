/**
 * 저가 거래의 시가 차액 — 부당행위계산(「지방세법 시행령」 §18의2)과 배우자·직계존비속 매매(§11의3)가 같이 쓴다.
 *
 * 2026.6.1. 이후 취득분은 지분을 취득한 경우 「전체 지분을 취득한 것으로 보아 계산한 차액」으로 3억원 기준을 본다
 * (§11의3 괄호 — 「이하 제18조의2에서 같다」). 비율 기준(5%·30%)은 지분율이 약분되어 달라지지 않는다.
 */
import { ACQUISITION_CONST, ACQUISITION_FAMILY_SALE_CONST as C } from "./legal-codes";

/** 지분율을 백만분율 정수로 — 소수 곱·나눗셈 오차로 경계가 1원 어긋나지 않게 */
const SHARE_SCALE = 1_000_000;

function shareParts(share: number | undefined, acquisitionDate: string | undefined): number | undefined {
  if (share === undefined || !(share > 0 && share < 1)) return undefined;
  if (acquisitionDate !== undefined && acquisitionDate.slice(0, 10) < C.SHARE_CONVERSION_FROM) return undefined;
  return Math.floor(share * SHARE_SCALE + 0.5);
}

export interface PriceGap {
  /** 취득한 지분 기준 차액(시가 − 대가) */
  gap: number;
  /** 3억원 기준과 견주는 차액 — 지분 환산이 적용되면 전체 지분 기준 */
  comparedGap: number;
  /** 지분 환산을 적용했는가 */
  shareConverted: boolean;
}

/** 시가와 대가의 차액 — 지분 취득이면 전체 지분 기준 차액을 함께 낸다 */
export function priceGap(marketValue: number, price: number, share?: number, acquisitionDate?: string): PriceGap {
  const gap = marketValue - price;
  const parts = shareParts(share, acquisitionDate);
  if (parts === undefined || gap <= 0) return { gap, comparedGap: gap, shareConverted: false };
  return { gap, comparedGap: Number((BigInt(Math.floor(gap)) * BigInt(SHARE_SCALE)) / BigInt(parts)), shareConverted: true };
}

/** 차액 설명 — 「차액 1억원(전체 지분으로 환산한 차액 2억원)」 */
export function priceGapText(g: PriceGap): string {
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  return g.shareConverted ? `차액 ${won(g.gap)}(전체 지분으로 환산한 차액 ${won(g.comparedGap)})` : `차액 ${won(g.gap)}`;
}

/** 부당행위계산(영 §18의2) — 시가보다 낮고 차액이 3억원 이상이거나 시가의 5% 이상 */
export function isRelatedPartyLowPrice(marketValue: number, price: number, share?: number, acquisitionDate?: string): boolean {
  const g = priceGap(marketValue, price, share, acquisitionDate);
  return g.gap > 0 && (g.comparedGap >= ACQUISITION_CONST.RELATED_PARTY_LOW_PRICE_GAP
    || g.gap * ACQUISITION_CONST.RELATED_PARTY_LOW_PRICE_RATIO_DIVISOR >= marketValue);
}
