/**
 * 저가 거래의 시가 차액 — 부당행위계산(「지방세법 시행령」 §18의2)과 배우자·직계존비속 매매(§11의3)가 같이 쓴다.
 *
 * 2026.6.1. 이후 취득분은 지분을 취득한 경우 「전체 지분을 취득한 것으로 보아 계산한 차액」으로 3억원 기준을 본다
 * (§11의3 괄호 — 「이하 제18조의2에서 같다」). 비율 기준(5%·30%)은 지분율이 약분되어 달라지지 않는다.
 *
 * 같은 괄호는 주택의 부속토지만 취득한 경우 「전체 주택을 취득한 것으로 보아 계산한 차액」으로 보게 한다. 계산 방법은 정하고 있지 않아
 * 지분 취득 주택의 전체 가액을 구하는 산식(「지방세법」 §11①8호 후단 — 전체 주택 시가표준액 ÷ 취득분 시가표준액)과 같은 비율로 환산한다.
 */
import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_FAMILY_SALE as L, ACQUISITION_FAMILY_SALE_CONST as C } from "./legal-codes";

/** 지분율을 백만분율 정수로 — 소수 곱·나눗셈 오차로 경계가 1원 어긋나지 않게 */
const SHARE_SCALE = 1_000_000;

/** 전체 지분·전체 주택 환산을 하는 취득일인가 — 취득일을 모르면 현행 */
export function convertsToWhole(acquisitionDate: string | undefined): boolean {
  return acquisitionDate === undefined || acquisitionDate.slice(0, 10) >= C.SHARE_CONVERSION_FROM;
}

function shareParts(share: number | undefined): number | undefined {
  if (share === undefined || !(share > 0 && share < 1)) return undefined;
  return Math.floor(share * SHARE_SCALE + 0.5);
}

/** 주택의 부속토지만 취득 — 환산에 쓰는 두 시가표준액 */
export interface HouseLandBasis {
  /** 전체 주택의 시가표준액 */
  whole: number;
  /** 취득한 부속토지의 시가표준액 */
  part: number;
}

type HouseLandInput = { propertyType: string; isHouseLandOnly?: boolean; standardValue?: number; wholeHouseStandardValue?: number };

/** 주택의 부속토지만 취득했다고 입력했고 두 시가표준액이 모두 있을 때만 환산 기준을 낸다 */
export function houseLandBasis(p: HouseLandInput): HouseLandBasis | undefined {
  if (!p.isHouseLandOnly || !["housing", "land"].includes(p.propertyType) || houseLandOnlyIssue(p)) return undefined;
  return { whole: Math.floor(p.wholeHouseStandardValue!), part: Math.floor(p.standardValue!) };
}

/** 부속토지만 취득 입력의 누락·모순 — ⑧⑫ 공용 술어 */
export function houseLandOnlyIssue(p: Omit<HouseLandInput, "propertyType">): string | null {
  if (!p.isHouseLandOnly) return null;
  const part = p.standardValue ?? 0;
  const whole = p.wholeHouseStandardValue ?? 0;
  if (!(part >= 1) || !(whole >= 1)) return "주택의 부속토지만 취득한 경우에는 부속토지의 시가표준액과 전체 주택의 시가표준액을 모두 입력하세요 — 시가와의 차액을 전체 주택으로 환산해 판정합니다.";
  if (whole < part) return "전체 주택의 시가표준액이 부속토지의 시가표준액보다 작습니다 — 두 금액을 확인하세요.";
  return null;
}

/** 전체 주택 환산을 적용했을 때의 고지 — 환산 산식은 이 규정에 없다 */
export const HOUSE_LAND_CONVERSION_NOTICE =
  `주택의 부속토지만 취득 — 차액 3억원 기준은 전체 주택을 취득한 것으로 보아 계산합니다(${L.LOW_PRICE_TYPE}). 환산 방법은 정해져 있지 않아 지분 취득 주택의 산식(${ACQUISITION.HOUSING_SHARE_RATE_BASIS})과 같이 전체 주택 시가표준액을 부속토지 시가표준액으로 나눈 값을 곱했습니다. 직접 답한 해석례를 찾지 못해 확인 필요입니다.`;

export interface PriceGap {
  /** 취득한 지분 기준 차액(시가 − 대가) */
  gap: number;
  /** 3억원 기준과 견주는 차액 — 환산이 적용되면 전체 지분·전체 주택 기준 */
  comparedGap: number;
  /** 지분 환산을 적용했는가 */
  shareConverted: boolean;
  /** 주택의 부속토지만 취득하여 전체 주택으로 환산했는가 */
  houseLandConverted: boolean;
}

/**
 * 시가와 대가의 차액 — 지분 취득이면 전체 지분, 주택의 부속토지만 취득했으면 전체 주택 기준 차액을 함께 낸다.
 * 부속토지의 지분만 취득한 경우도 두 시가표준액의 비율에 지분율이 이미 들어 있어 부속토지 환산 하나만 한다.
 */
export function priceGap(marketValue: number, price: number, share?: number, acquisitionDate?: string, houseLand?: HouseLandBasis): PriceGap {
  const gap = marketValue - price;
  const none: PriceGap = { gap, comparedGap: gap, shareConverted: false, houseLandConverted: false };
  if (gap <= 0 || !convertsToWhole(acquisitionDate)) return none;
  const scaled = (num: number, den: number) => Number((BigInt(Math.floor(gap)) * BigInt(num)) / BigInt(den));
  if (houseLand) return { ...none, comparedGap: scaled(houseLand.whole, houseLand.part), houseLandConverted: true };
  const parts = shareParts(share);
  return parts === undefined ? none : { ...none, comparedGap: scaled(SHARE_SCALE, parts), shareConverted: true };
}

/** 차액 설명 — 「차액 1억원(전체 지분으로 환산한 차액 2억원)」 */
export function priceGapText(g: PriceGap): string {
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  if (g.houseLandConverted) return `차액 ${won(g.gap)}(전체 주택으로 환산한 차액 ${won(g.comparedGap)})`;
  return g.shareConverted ? `차액 ${won(g.gap)}(전체 지분으로 환산한 차액 ${won(g.comparedGap)})` : `차액 ${won(g.gap)}`;
}

/** 부당행위계산(영 §18의2) — 시가보다 낮고 차액이 3억원 이상이거나 시가의 5% 이상 */
export function isRelatedPartyLowPrice(marketValue: number, price: number, share?: number, acquisitionDate?: string, houseLand?: HouseLandBasis): boolean {
  const g = priceGap(marketValue, price, share, acquisitionDate, houseLand);
  return g.gap > 0 && (g.comparedGap >= ACQUISITION_CONST.RELATED_PARTY_LOW_PRICE_GAP
    || g.gap * ACQUISITION_CONST.RELATED_PARTY_LOW_PRICE_RATIO_DIVISOR >= marketValue);
}
