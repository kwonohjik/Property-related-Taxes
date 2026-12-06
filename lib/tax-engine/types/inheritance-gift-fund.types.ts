/**
 * 집합투자증권(펀드·ETF 등) 평가 보충 필드 mixin — 금융재산(category "financial") 전용.
 *
 * EstateItemFundFields 는 EstateItem 인터페이스가 다중 상속으로 흡수.
 * 법령: 상증령 §58③ — 「자본시장과 금융투자업에 관한 법률」에 따른 집합투자증권은
 *   평가기준일 현재의 거래소 기준가격 또는 집합투자업자·투자회사가 산정·공고한 기준가격.
 *   단서: 평가기준일 현재 기준가격이 없으면 평가기준일 현재의 환매가격 또는
 *   평가기준일 전 가장 가까운 날의 기준가격.
 *
 * 예금 §63④(원금 + 미수이자 − 원천징수세액)와 달리 기준가격에서 원천징수세액 상당액을
 * 빼지 않는다(서일46014-10330, 2003.3.18.). 그래서 종류를 나눠 §63④ 정밀평가 경로를 닫는다.
 */

/** 금융재산 종류 — undefined → "deposit" (화면·API·검증 3중 fallback) */
export type FinancialKind = "deposit" | "collective_investment";

/**
 * 집합투자증권 평가에 쓴 가격 (상증령 §58③ 본문·단서 순서).
 * undefined → "base_price" (화면·API·검증 3중 fallback). 평가액 산식에는 영향 없음 — 근거 표시용.
 */
export type FundPriceBasis = "base_price" | "redemption_price" | "prior_base_price";

/** 집합투자증권 평가 옵션 필드 mixin (EstateItem의 다중 상속 대상) */
export interface EstateItemFundFields {
  /** 금융재산 종류. "collective_investment"이면 §58③으로 평가하고 §63④ 필드는 쓰지 않는다. */
  financialKind?: FinancialKind;
  /** 평가에 쓴 가격의 종류 (§58③ 본문 기준가격 / 단서 환매가격 / 단서 직전 기준가격). */
  fundPriceBasis?: FundPriceBasis;
  /** 기준가격(또는 환매가격) — 원, 소수 허용. 외화 표시면 원화로 환산한 금액. */
  fundBasePrice?: number;
  /**
   * 기준가격이 몇 좌(주)당 가격인지 — 1 또는 1,000. **기본값 없음**(잘못 고르면 평가액이 1,000배 달라진다).
   * 집합투자증권 평가에서 미입력은 검증 오류로 막는다.
   */
  fundPriceUnitShares?: 1 | 1000;
  /** 보유 좌수(주수) — 소수 허용. */
  fundUnits?: number;
}
