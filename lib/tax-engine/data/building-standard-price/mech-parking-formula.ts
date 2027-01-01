/**
 * D9. 기계식주차전용빌딩 특수산식 (연도 → {단가, 내용연수})
 *
 * 출처: 국세청 「건물 기준시가 계산방법」 고시 — 부록 「연도별 용도지수표」 각 연도 구분 IV(기계식주차전용빌딩) 비고 행.
 * PDF 실측(2026-06-10).
 *
 * ★ 일반 산식과 완전히 다른 특수산식: `기준시가 = 단가 × 경과연수별잔가율(내용연수 그룹) × 주차대수`.
 *   구조·용도·위치지수·연면적·조정율 모두 미적용. 잔가율 그룹은 내용연수로 결정(`durableYearsToResidualGroup`).
 *
 * ⚠️ **연도 가변**(실측 확정): 2025~2027년 = 6,000,000원·내용연수 30년 / 2008~2012년 = 5,000,000원·20년 /
 *   **2001~2007년 = 4,500,000원·20년**. 2013년부터 단가 상승(5.5백만→5.75백만→6백만), 2016년부터 내용연수 30년.
 *   2001~2007년 단가는 국세청 「2021 건물기준시가 계산방법 해설서」·「건물 기준시가 계산방법 해설(2023)」
 *   연도별 절 구분 Ⅳ 행으로 대조했다(2026-11-30). 종전 5,000,000원은 사설 교재 부록 전사값이었다.
 *   미확정 연도는 undefined 반환 → 호출부에서 검증 오류 처리(silent fallback 금지).
 */

export interface MechParkingFormula {
  /** 기준 단가(원) */
  unitPrice: number;
  /** 내용연수(년) — 잔가율 그룹 결정용 */
  durableYears: 20 | 30;
}

/**
 * 연도 → 기계식주차 특수산식 파라미터.
 * ⚠️ 확정 연도만 등재. 중간 연도(2003~2024)는 용도지수 전사(D3) 후 보강.
 */
export const MECH_PARKING_FORMULA: Readonly<Record<number, MechParkingFormula>> = Object.freeze({
  2001: { unitPrice: 4_500_000, durableYears: 20 },
  2002: { unitPrice: 4_500_000, durableYears: 20 },
  2003: { unitPrice: 4_500_000, durableYears: 20 }, // (23) 2003·2004 공통표 IV #41 실측
  2004: { unitPrice: 4_500_000, durableYears: 20 },
  2005: { unitPrice: 4_500_000, durableYears: 20 }, // (22) IV #44 실측
  2006: { unitPrice: 4_500_000, durableYears: 20 }, // (21) IV #44 실측
  2007: { unitPrice: 4_500_000, durableYears: 20 }, // (20) IV #44 실측
  2008: { unitPrice: 5_000_000, durableYears: 20 }, // (19) IV #45 실측
  2009: { unitPrice: 5_000_000, durableYears: 20 }, // (18) IV #45 실측
  2010: { unitPrice: 5_000_000, durableYears: 20 },
  2011: { unitPrice: 5_000_000, durableYears: 20 }, // 고시 제2010-38호 6쪽 IV #47 실측
  2012: { unitPrice: 5_000_000, durableYears: 20 },
  2013: { unitPrice: 5_500_000, durableYears: 20 },
  2014: { unitPrice: 5_750_000, durableYears: 20 },
  2015: { unitPrice: 6_000_000, durableYears: 20 }, // ★ 단가 6백만이나 내용연수 20년(2016부터 30년)
  2016: { unitPrice: 6_000_000, durableYears: 30 },
  2017: { unitPrice: 6_000_000, durableYears: 30 },
  2018: { unitPrice: 6_000_000, durableYears: 30 },
  2019: { unitPrice: 6_000_000, durableYears: 30 },
  2020: { unitPrice: 6_000_000, durableYears: 30 },
  2021: { unitPrice: 6_000_000, durableYears: 30 },
  2022: { unitPrice: 6_000_000, durableYears: 30 },
  2023: { unitPrice: 6_000_000, durableYears: 30 },
  2024: { unitPrice: 6_000_000, durableYears: 30 },
  2025: { unitPrice: 6_000_000, durableYears: 30 },
  2026: { unitPrice: 6_000_000, durableYears: 30 },
  2027: { unitPrice: 6_000_000, durableYears: 30 }, // 고시 제2026-40호 제8조 IV #61
});

/** 연도 → 기계식주차 산식 파라미터. 2000 이전 = 2001년값. 미확정/범위 밖이면 undefined */
export function resolveMechParkingFormula(year: number): MechParkingFormula | undefined {
  if (year < 2001) return MECH_PARKING_FORMULA[2001];
  return MECH_PARKING_FORMULA[year];
}
