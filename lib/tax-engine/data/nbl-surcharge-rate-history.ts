/**
 * 비사업용 토지(「소득세법」 §104①8호 · 9호)의 2028.1.1. 개정 — 가산율 +10%p → +20%p와 장기보유 소득공제 배제(§95④3호)의 경계.
 *
 * 법률 부칙 §1 1호 · §11 — 2028.1.1. 이후 **양도분**부터다. 시드 · DB(`tax_rates`)의 가산율 값은 바꾸지 않고 여기의 양도일 표가 덮는다.
 * 지방세법 §103의3①8호 · 9호에는 +20%p가 없다 — 지방 가산율은 `local-surcharge-rate-history.ts`의 `LOCAL_NON_BUSINESS_ADDON_RATE` 그대로다.
 * 클라이언트 컴포넌트도 직접 import한다(서버 의존 없음).
 */
export const NBL_AMENDMENT_2028_FROM = "2028-01-01";

/** 2028.1.1. 이후 양도인가 — 응답 날짜는 문자열이다. 양도일을 모르면 false. */
export function isNbl2028Era(transferDate: Date | string | undefined): boolean {
  if (!transferDate) return false;
  return (typeof transferDate === "string" ? transferDate : transferDate.toISOString()).slice(0, 10) >= NBL_AMENDMENT_2028_FROM;
}

/** 비사업용 토지 국세 가산율 — 2028.1.1. 전 양도는 세율표 값(`tableRate`)을 그대로 쓴다. */
export function nblSurchargeRateFor(transferDate: Date | string, tableRate = 0.1): number {
  return isNbl2028Era(transferDate) ? 0.2 : tableRate;
}

/** 화면 · 산식의 가산율 표기. 양도일을 모르면 두 시기를 함께 적는다. */
export function nblSurchargeText(transferDate?: Date | string): string {
  if (!transferDate) return "+10%p(2028.1.1. 이후 양도는 +20%p)";
  return isNbl2028Era(transferDate) ? "+20%p" : "+10%p";
}

/**
 * 배율 초과 부수토지 파트의 장기보유 소득공제 배제(§95④3호) — 수용 의제 · 유예로 비사업용 토지로 보지 않는 초과분(`deemedBusiness`)은 배제하지 않는다.
 * 가산율 0은 조건이 아니다 — 위기취득(법률 제9270호 부칙 §14①)은 세율만 배제하고 비사업용 토지인 것은 같다.
 */
export function excludesExcessLandLthd(transferDate: Date | string, deemedBusiness: unknown): boolean {
  return isNbl2028Era(transferDate) && !deemedBusiness;
}
