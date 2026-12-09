/**
 * 증여로 보는 경우 — 역사 고시 이자율·환산율 (상증법 §37·§41의4)
 *
 * 율은 분수 {numer, denom}로 보관 → applyRateFraction 정수연산 (부동소수 0).
 * §41의4 적정이자율 = §37② 무상담보 동일 소스 (상증령 §27⑤ → §31의4①).
 * ⚠️ Do 단계 KoreanLaw·기재부고시 교차검증 대상: 2001~2010 구간 율, §37 시행규칙 환산율.
 */

import { applyRate } from "../tax-utils";

export interface RateFraction {
  numer: number;
  denom: number;
}

/**
 * 금전무상대출 적정이자율 §41의4① (= §37② 무상담보).
 * 동일율 연속 구간은 시작 고시일로 압축(from 이상 룩업이라 결과 동일).
 * PDF (6) 표: 2001·2002·2009 모두 9% → 2001-12-31 1행.
 */
export const FREE_LOAN_RATE_HISTORY: ReadonlyArray<{ from: string; rate: RateFraction }> = [
  { from: "1999-06-30", rate: { numer: 110, denom: 1000 } }, // 11%
  { from: "2001-12-31", rate: { numer: 90, denom: 1000 } }, // 9% (~2010-11-04)
  { from: "2010-11-05", rate: { numer: 85, denom: 1000 } }, // 8.5%
  // 4.6% 현행 — 상증칙 §10의5(법인세법 시행규칙 §43② 연동)는 기획재정부령 제557호(2016.3.21.)로 신설,
  //   부칙 §1·§2 「이 규칙 시행 이후 … 증여받는 경우부터」. 2016.3.7.은 법인세법 시행규칙 당좌대출이자율
  //   (4.6%) 시행일이라 상증 적용 시작일이 아니다(종전 교재 표 전사값).
  { from: "2016-03-21", rate: { numer: 46, denom: 1000 } },
];

/** 증여일(YYYY-MM-DD) 기준 적정이자율 룩업 — 해당일 이전 가장 최근 고시 */
export function resolveFreeLoanRate(giftDate: string): RateFraction {
  let resolved = FREE_LOAN_RATE_HISTORY[0].rate;
  for (const entry of FREE_LOAN_RATE_HISTORY) {
    if (giftDate >= entry.from) resolved = entry.rate;
  }
  return resolved;
}

// 전환사채등 §40 이자손실분 자동계산(증여의제)은 "적정할인율 현가계수"를 직접 input으로 받는다(0원 정확 재현).
// 전환사채등 **평가**(상증령 §58의2②1호가목)의 시점별 적정할인율은 아래 `CONVERTIBLE_BOND_DISCOUNT_RATE_HISTORY`.

/**
 * 장기채권 적정할인율 시점별 (상증칙 §18의2②1호 → 영 §58의2②1호가목 → 상증칙 §18의3) — 평가기준일 기준 lookup.
 *
 * KoreanLaw 검증(2026-06-27):
 *   - 현행 8% = 상증칙 §18의3 본문 "연간 100분의 8" ✅ 동결.
 *   - 과거 율(7.5/7.0/6.5%)은 §18의3 신설 전 국세청·기재부 고시 → **법제처 조문 미수록**(2010-01-01 §18의3 NOT_FOUND).
 *     교재 고시내역(§2001-14·§2002-23·§2002-28·§2009-29·§2010-20) 출처로 잠정 — 조세심판원·고시 원문 확인 후 동결 권장.
 */
export const RECEIVABLE_DISCOUNT_RATE_HISTORY: ReadonlyArray<{ from: string; rate: RateFraction }> = [
  { from: "2001-01-01", rate: { numer: 75, denom: 1000 } }, // 7.5% (국세청고시 §2001-14)
  { from: "2002-07-10", rate: { numer: 70, denom: 1000 } }, // 7.0% (§2002-23)
  { from: "2002-11-08", rate: { numer: 65, denom: 1000 } }, // 6.5% (§2002-28·39·2004-02·2009-29)
  { from: "2011-07-26", rate: { numer: 80, denom: 1000 } }, // 8.0% (기재부고시 §2010-20, 2016.3.21 §18의3 동일)
];

/** 평가기준일(YYYY-MM-DD) 기준 장기채권 적정할인율 룩업 — 해당일 이전 가장 최근 고시 */
export function resolveReceivableDiscountRate(valuationDate: string): RateFraction {
  return lookupRate(RECEIVABLE_DISCOUNT_RATE_HISTORY, valuationDate);
}

/**
 * 전환사채등 적정할인율 시점별 (상증령 §58의2②1호가목 → 상증칙 §18의3 「연간 100분의 8」) — 평가기준일 기준.
 *
 * 장기채권 표(`RECEIVABLE_DISCOUNT_RATE_HISTORY`)와 **8% 시작일만 다르다**: 전환사채등은 **2010.11.5.**부터 8%
 * (교재 전환사채 계산사례 이자율표 「6.5%(2002.11.8.~2010.11.4.) · 8%(2010.11.5.~)」). 종전에는 장기채권 표를 공유해
 * 2010.11.5.~2011.7.25. 평가분이 6.5%로 계산됐다(사용자 결정 2026-12-03: 전용 표로 분리).
 * ⚠️ 확인 필요: 고시 원문 시행일(§18의3 신설 전 고시 — 법제처 미수록). 2010.11.4. 이전 율·구간은 장기채권 표와 같게 둔다.
 */
export const CONVERTIBLE_BOND_DISCOUNT_RATE_HISTORY: ReadonlyArray<{ from: string; rate: RateFraction }> = [
  ...RECEIVABLE_DISCOUNT_RATE_HISTORY.filter((e) => e.from < "2010-11-05"),
  { from: "2010-11-05", rate: { numer: 80, denom: 1000 } }, // 8.0%
];

/** 평가기준일(YYYY-MM-DD) 기준 전환사채등 적정할인율 룩업 */
export function resolveConvertibleBondDiscountRate(valuationDate: string): RateFraction {
  return lookupRate(CONVERTIBLE_BOND_DISCOUNT_RATE_HISTORY, valuationDate);
}

function lookupRate(history: ReadonlyArray<{ from: string; rate: RateFraction }>, date: string): RateFraction {
  let resolved = history[0].rate;
  for (const entry of history) {
    if (date >= entry.from) resolved = entry.rate;
  }
  return resolved;
}

/** 부동산무상사용 §37① — 환산율 2% (시행규칙 위임) */
export const FREE_USE_ANNUAL_RATE: RateFraction = { numer: 2, denom: 100 };
/** 부동산무상사용 §37① — 할인율 10%: 현가 1/1.1^n = 10^n / 11^n (정수경로) */
export const FREE_USE_DISCOUNT = { base: 11, unit: 10 } as const;
/** 부동산무상사용 환산 기간 5년 */
export const FREE_USE_YEARS = 5;

/** §37① 무상사용 과세 기준금액 (1억) */
export const FREE_USE_THRESHOLD = 100_000_000;
/** §37② 무상담보 / §41의4 무상대출 과세 기준금액 (1천만) */
export const FREE_LOAN_THRESHOLD = 10_000_000;

/** §79②1호 경정청구 분모 — 무상사용 5년 = 60개월 (시행령§27③후단·§81⑤) */
export const RECT_MONTHS_FREE_USE = 60;
/** §79②1호 경정청구 분모 — 담보이용 1년 = 12개월 (시행령§27⑤후단·§81⑤가 "부동산무상사용기간"에 §27⑤후단 포함) */
export const RECT_MONTHS_COLLATERAL = 12;

// ─────────────────────────────────────────────────────────────
// §41의2 소득세 상당액 율표 (시행규칙 §10의3①)
// anchor: 교재 img26(현행 7구간) · img29(구법 6구간) · 757쪽(2016·2017)
// 누진공제식: base + floor((금액 − threshold) × rate)
// 오름차순 정렬 (feedback_progressive_bracket_sort_enforcement)
// ─────────────────────────────────────────────────────────────

export interface ExcessDividendRateBracket {
  /** 구간 상한 (null = 초과 없음) */
  max: number | null;
  /** 구간 기저 세액 (원) */
  base: number;
  /** 초과분 적용세율 (소수: 0.14, 0.24, ...) */
  rate: number;
  /** 구간 하한 초과액 기준점 (원) */
  threshold: number;
}

/**
 * 2016년 (4구간) — 기획재정부령 제557호(2016.3.21.)
 * anchor: 교재 757쪽 ㉰
 */
export const EXCESS_DIVIDEND_RATE_TABLE_4BRACKET: readonly ExcessDividendRateBracket[] = [
  { max: 52_200_000,    base: 0,           rate: 0.14, threshold: 0           },
  { max: 88_000_000,    base: 7_310_000,   rate: 0.24, threshold: 52_200_000  },
  { max: 150_000_000,   base: 15_900_000,  rate: 0.35, threshold: 88_000_000  },
  { max: null,          base: 37_600_000,  rate: 0.38, threshold: 150_000_000 },
];

/**
 * 2017년 (5구간) — 제605호(2017.3.10.), 부칙 §3: 2017.1.1. 이후 증여받는 경우에도 적용
 * anchor: 교재 757쪽 ㉯
 */
export const EXCESS_DIVIDEND_RATE_TABLE_5BRACKET: readonly ExcessDividendRateBracket[] = [
  { max: 52_200_000,    base: 0,           rate: 0.14, threshold: 0           },
  { max: 88_000_000,    base: 7_310_000,   rate: 0.24, threshold: 52_200_000  },
  { max: 150_000_000,   base: 15_900_000,  rate: 0.35, threshold: 88_000_000  },
  { max: 500_000_000,   base: 37_600_000,  rate: 0.38, threshold: 150_000_000 },
  { max: null,          base: 170_600_000, rate: 0.40, threshold: 500_000_000 },
];

/**
 * 2018.1.1 ~ 2021.3.15 (6구간) — 제658호(2018.3.19.), 부칙 §2: 2018.1.1. 이후 증여받는 경우에도 적용
 * anchor: 교재 img29
 */
export const EXCESS_DIVIDEND_RATE_TABLE_6BRACKET: readonly ExcessDividendRateBracket[] = [
  { max: 52_200_000,    base: 0,           rate: 0.14, threshold: 0           },
  { max: 88_000_000,    base: 7_310_000,   rate: 0.24, threshold: 52_200_000  },
  { max: 150_000_000,   base: 15_900_000,  rate: 0.35, threshold: 88_000_000  },
  { max: 300_000_000,   base: 37_600_000,  rate: 0.38, threshold: 150_000_000 },
  { max: 500_000_000,   base: 94_600_000,  rate: 0.40, threshold: 300_000_000 },
  { max: null,          base: 174_600_000, rate: 0.42, threshold: 500_000_000 },
];

/**
 * 2021.3.16 ~ 2024.3.21 (7구간, 10억 초과 45%) — 제832호(2021.3.16.), 부칙에 소급 적용례 없음
 */
export const EXCESS_DIVIDEND_RATE_TABLE_7BRACKET_2021: readonly ExcessDividendRateBracket[] = [
  { max: 52_200_000,    base: 0,           rate: 0.14, threshold: 0           },
  { max: 88_000_000,    base: 7_310_000,   rate: 0.24, threshold: 52_200_000  },
  { max: 150_000_000,   base: 15_900_000,  rate: 0.35, threshold: 88_000_000  },
  { max: 300_000_000,   base: 37_600_000,  rate: 0.38, threshold: 150_000_000 },
  { max: 500_000_000,   base: 94_600_000,  rate: 0.40, threshold: 300_000_000 },
  { max: 1_000_000_000, base: 174_600_000, rate: 0.42, threshold: 500_000_000 },
  { max: null,          base: 384_600_000, rate: 0.45, threshold: 1_000_000_000 },
];

/**
 * 2024.3.22 ~ 현행 (7구간)
 * anchor: 교재 img26
 */
export const EXCESS_DIVIDEND_RATE_TABLE_7BRACKET: readonly ExcessDividendRateBracket[] = [
  { max: 57_600_000,    base: 0,           rate: 0.14, threshold: 0           },
  { max: 88_000_000,    base: 8_060_000,   rate: 0.24, threshold: 57_600_000  },
  { max: 150_000_000,   base: 15_360_000,  rate: 0.35, threshold: 88_000_000  },
  { max: 300_000_000,   base: 37_060_000,  rate: 0.38, threshold: 150_000_000 },
  { max: 500_000_000,   base: 94_060_000,  rate: 0.40, threshold: 300_000_000 },
  { max: 1_000_000_000, base: 174_060_000, rate: 0.42, threshold: 500_000_000 },
  { max: null,          base: 384_060_000, rate: 0.45, threshold: 1_000_000_000 },
];

/**
 * 율표 적용: base + floor((amount - threshold) × rate)
 * anchor A1: applyExcessDividendRateTable(200_000_000, TABLE_7BRACKET) = 56_060_000
 * anchor A2: applyExcessDividendRateTable(200_000_000, TABLE_6BRACKET) = 56_600_000
 */
export function applyExcessDividendRateTable(
  amount: number,
  table: readonly ExcessDividendRateBracket[],
): number {
  // 오름차순 정렬 전제 — 첫 번째 매칭 구간 선택
  const bracket = table.find((b) => b.max === null || amount <= b.max) ?? table[table.length - 1];
  const excess = amount - bracket.threshold;
  const excessTax = applyRate(excess, bracket.rate);
  return bracket.base + excessTax;
}

export type ExcessDividendRateTableSet =
  | "4bracket_2016"
  | "5bracket_2017"
  | "6bracket_2018"
  | "7bracket_2021"
  | "7bracket_2024";

/** 적용 시작일(증여일) 내림차순 */
const EXCESS_DIVIDEND_RATE_TABLE_HISTORY: readonly {
  from: string;
  set: ExcessDividendRateTableSet;
  table: readonly ExcessDividendRateBracket[];
}[] = [
  { from: "2024-03-22", set: "7bracket_2024", table: EXCESS_DIVIDEND_RATE_TABLE_7BRACKET },
  { from: "2021-03-16", set: "7bracket_2021", table: EXCESS_DIVIDEND_RATE_TABLE_7BRACKET_2021 },
  { from: "2018-01-01", set: "6bracket_2018", table: EXCESS_DIVIDEND_RATE_TABLE_6BRACKET },
  { from: "2017-01-01", set: "5bracket_2017", table: EXCESS_DIVIDEND_RATE_TABLE_5BRACKET },
  { from: "", set: "4bracket_2016", table: EXCESS_DIVIDEND_RATE_TABLE_4BRACKET },
];

/** 증여일 기준 율표와 구분값 */
export function resolveExcessDividendRateTableEntry(dividendDate: Date) {
  const date = dividendDate.toISOString().slice(0, 10);
  const last = EXCESS_DIVIDEND_RATE_TABLE_HISTORY[EXCESS_DIVIDEND_RATE_TABLE_HISTORY.length - 1];
  return EXCESS_DIVIDEND_RATE_TABLE_HISTORY.find((e) => date >= e.from) ?? last;
}

/** 증여일 기준 율표 선택 */
export function resolveExcessDividendRateTable(
  dividendDate: Date,
): readonly ExcessDividendRateBracket[] {
  return resolveExcessDividendRateTableEntry(dividendDate).table;
}

/**
 * 2016.1.1.(§41의2 시행) ~ 2016.3.20. — 율표를 정한 제557호 부칙 §2는 시행(2016.3.21.) 이후 증여분부터다.
 * 이 기간에도 2016년 율표를 적용하되(교재 757쪽: 2016.1.1.~12.31.) 확인 필요를 고지한다.
 */
export function isBeforeExcessDividendRateRule(dividendDate: Date): boolean {
  const date = dividendDate.toISOString().slice(0, 10);
  return date >= "2016-01-01" && date < "2016-03-21";
}

// ─────────────────────────────────────────────────────────────
// §55 종합소득세 누진세율 역사 (종합과세 실제소득세 Max 계산용)
// ─────────────────────────────────────────────────────────────

export interface ComprehensiveIncomeTaxBrackets {
  /** 적용 기준연도 이상 (from 연도, 4자리) */
  fromYear: number;
  brackets: readonly { max: number | null; rate: number; deduction: number }[];
}

export const COMPREHENSIVE_INCOME_TAX_BRACKETS_HISTORY: readonly ComprehensiveIncomeTaxBrackets[] = [
  {
    fromYear: 2014, // ~2016: 5구간 (1.5억 초과 38%)
    brackets: [
      { max: 12_000_000,    rate: 0.06, deduction: 0          },
      { max: 46_000_000,    rate: 0.15, deduction: 1_080_000  },
      { max: 88_000_000,    rate: 0.24, deduction: 5_220_000  },
      { max: 150_000_000,   rate: 0.35, deduction: 14_900_000 },
      { max: null,          rate: 0.38, deduction: 19_400_000 },
    ],
  },
  {
    fromYear: 2017, // 6구간 (5억 초과 40%)
    brackets: [
      { max: 12_000_000,    rate: 0.06, deduction: 0          },
      { max: 46_000_000,    rate: 0.15, deduction: 1_080_000  },
      { max: 88_000_000,    rate: 0.24, deduction: 5_220_000  },
      { max: 150_000_000,   rate: 0.35, deduction: 14_900_000 },
      { max: 500_000_000,   rate: 0.38, deduction: 19_400_000 },
      { max: null,          rate: 0.40, deduction: 29_400_000 },
    ],
  },
  {
    fromYear: 2018, // ~2020: 7구간 (3억 초과 40% · 5억 초과 42%)
    brackets: [
      { max: 12_000_000,    rate: 0.06, deduction: 0          },
      { max: 46_000_000,    rate: 0.15, deduction: 1_080_000  },
      { max: 88_000_000,    rate: 0.24, deduction: 5_220_000  },
      { max: 150_000_000,   rate: 0.35, deduction: 14_900_000 },
      { max: 300_000_000,   rate: 0.38, deduction: 19_400_000 },
      { max: 500_000_000,   rate: 0.40, deduction: 25_400_000 },
      { max: null,          rate: 0.42, deduction: 35_400_000 },
    ],
  },
  {
    fromYear: 2021, // ~2022: 8구간 (10억 초과 45%)
    brackets: [
      { max: 12_000_000,    rate: 0.06, deduction: 0          },
      { max: 46_000_000,    rate: 0.15, deduction: 1_080_000  },
      { max: 88_000_000,    rate: 0.24, deduction: 5_220_000  },
      { max: 150_000_000,   rate: 0.35, deduction: 14_900_000 },
      { max: 300_000_000,   rate: 0.38, deduction: 19_400_000 },
      { max: 500_000_000,   rate: 0.40, deduction: 25_400_000 },
      { max: 1_000_000_000, rate: 0.42, deduction: 35_400_000 },
      { max: null,          rate: 0.45, deduction: 65_400_000 },
    ],
  },
  {
    fromYear: 2023, // ~현행: 8구간 (하위 구간 1,400만·5,000만)
    brackets: [
      { max: 14_000_000,    rate: 0.06, deduction: 0          },
      { max: 50_000_000,    rate: 0.15, deduction: 1_260_000  },
      { max: 88_000_000,    rate: 0.24, deduction: 5_760_000  },
      { max: 150_000_000,   rate: 0.35, deduction: 15_440_000 },
      { max: 300_000_000,   rate: 0.38, deduction: 19_940_000 },
      { max: 500_000_000,   rate: 0.40, deduction: 25_940_000 },
      { max: 1_000_000_000, rate: 0.42, deduction: 35_940_000 },
      { max: null,          rate: 0.45, deduction: 65_940_000 },
    ],
  },
];

/** 소득세 과세연도 기준 §55 세율표 선택 */
export function resolveComprehensiveIncomeTaxBrackets(
  incomeTaxYear: number,
): readonly { max: number | null; rate: number; deduction: number }[] {
  let resolved = COMPREHENSIVE_INCOME_TAX_BRACKETS_HISTORY[0].brackets;
  for (const entry of COMPREHENSIVE_INCOME_TAX_BRACKETS_HISTORY) {
    if (incomeTaxYear >= entry.fromYear) resolved = entry.brackets;
  }
  return resolved;
}
