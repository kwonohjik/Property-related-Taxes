/**
 * 정기금·신탁수익 현가 공용 코어 — 상증칙 §19의2 이자율 3%(30/1000) 1/(1.03)ⁿ floor.
 *
 * 단일 진실: §33 신탁이익 증여(gift-deemed/trust-benefit.ts)·§61 신탁수익권 평가
 * (property-valuation-trust-benefit.ts)·§62 정기금 평가(property-valuation-periodic.ts) 공유.
 *
 * ⚠️ 루프 인덱싱(시작 0 vs 1)·20배 cap·연수 도출은 **각 호출처 책임** — 이 코어는 단항 PV만.
 *   신탁 수익권(§61): 평가기준일=첫수익시기 가정 n=0,1,2… (annuity-due)
 *   정기금(§62):     "평가기준일부터의 경과연수" n=1,2… (ordinary, 계수표 정합)
 */

import { lifeExpectancyFloor } from "./life-expectancy";
import { parseISO, differenceInYears } from "./utc-date";

/**
 * 1/(1.03)ⁿ floor 현재가치 — BigInt 거듭제곱 (103ⁿ > MAX_SAFE_INTEGER 정밀도 회피).
 * floor(R × 100ⁿ / 103ⁿ). BigInt 나눗셈은 0방향 절사 = 양수 floor.
 */
export function pvAt3pct(amount: number, n: number): number {
  const e = Math.max(0, Math.floor(n));
  if (amount <= 0) return Math.max(0, amount);
  return Number((BigInt(amount) * 100n ** BigInt(e)) / 103n ** BigInt(e));
}

/** 연 이자율 — numer/denom (예: 3% = 30/1000, 3.5% = 35/1000) */
export interface AnnualRate {
  numer: number;
  denom: number;
}

/**
 * 1/(1+r)ⁿ floor 현재가치 — floor(amount × denomⁿ / (denom+numer)ⁿ), BigInt.
 * 30/1000이면 pvAt3pct와 같은 값(100/103 = 1000/1030, 같은 유리수의 floor).
 */
export function pvAtRate(amount: number, n: number, rate: AnnualRate): number {
  const e = Math.max(0, Math.floor(n));
  if (amount <= 0) return Math.max(0, amount);
  const d = BigInt(rate.denom);
  return Number((BigInt(amount) * d ** BigInt(e)) / (d + BigInt(rate.numer)) ** BigInt(e));
}

/**
 * 신탁(§61·§33) 시기 경계 — 모두 「시행 이후 상속이 개시되거나 증여받는 분부터」(평가기준일 기준).
 * - 2017.3.10.: 상증칙 §19의2① §61 계산식 이자율 1,000분의 30 신설(부칙 <제605호> 제2조).
 *   그 전 시행본(2016.12.27.)에는 §61 계산식 이자율 규정이 없다.
 * §62 정기금 이자율 시기는 property-valuation-periodic.ts의 상수(PERIODIC_*)를 쓴다.
 */
export const TRUST_RATE_START = "2017-03-10";

/**
 * §61① 본문 단서·§62 본문 단서(철회·해지·취소 일시금) 적용 시작일 — 신탁·정기금·§33 공용 단일 상수.
 * 대통령령 <제29533호>(2019.2.12.) 부칙 제10조: 「제61조 및 제62조의 개정규정은 이 영 시행 이후 상속이 개시되거나
 * 증여받는 분을 평가하는 경우부터 적용」.
 */
export const SURRENDER_PROVISO_START = "2019-02-12";

const toUtcDate = (d: Date | string): Date => (d instanceof Date ? d : parseISO(d));

/** §61 계산식 이자율 — 2017.3.10. 전은 규정 없음(null). 평가기준일 미주입(직접 호출)은 현행 3%. */
export function trustRateAt(valuationDate?: Date | string): AnnualRate | null {
  if (valuationDate == null) return { numer: 30, denom: 1000 };
  return toUtcDate(valuationDate) >= toUtcDate(TRUST_RATE_START) ? { numer: 30, denom: 1000 } : null;
}

/** §61① 본문 단서(일시금 비교) 적용 여부 — 평가기준일 미주입(직접 호출)은 현행대로 적용 */
export function trustSurrenderInForce(valuationDate?: Date | string): boolean {
  return valuationDate == null || toUtcDate(valuationDate) >= toUtcDate(SURRENDER_PROVISO_START);
}

export type AnnuityKind = "finite" | "perpetual" | "lifetime";

export interface ResolveAnnuityYearsInput {
  kind: AnnuityKind;
  /** 사용자 직접 override (우선) */
  override?: number;
  /** [finite] 만기일 — 평가기준일과 차분해 연수 */
  maturityDate?: Date | string;
  valuationDate?: Date | string;
  /** [lifetime] 기대여명 */
  gender?: "male" | "female";
  age?: number;
}

/**
 * §61②·§62 연수 도출:
 *   perpetual → 20 (§62 2호) · lifetime → 기대여명 floor(§62 3호, 소수점 버림) · finite → 만기−평가기준일 floor.
 *   미입력은 0 (validate가 차단). override 최우선.
 *   기대여명은 평가기준일 현재 공표된 최신 생명표(life-expectancy) — 표가 없는 구간도 0(validate가 직접 입력 요구).
 *   ⚠️ §62 floor — §20③ 인적공제 올림(personal-deduction-calc)과 혼동 금지.
 */
export function resolveAnnuityYears(input: ResolveAnnuityYearsInput): number {
  if (input.override != null) return Math.max(0, Math.trunc(input.override));
  if (input.kind === "perpetual") return 20;
  if (input.kind === "lifetime") {
    if (input.gender && input.age != null) return lifeExpectancyFloor(input.gender, input.age, input.valuationDate) ?? 0;
    return 0;
  }
  // finite
  if (!input.maturityDate || !input.valuationDate) return 0;
  const m = input.maturityDate instanceof Date ? input.maturityDate : parseISO(input.maturityDate);
  const v = input.valuationDate instanceof Date ? input.valuationDate : parseISO(input.valuationDate);
  return Math.max(0, differenceInYears(m, v));
}
