/**
 * 「소득세법」 §95②·③ 2028.1.1. · 2029.1.1. 시행 공제율 표 (법률 제22151호 · 2028·2029 시행본 원문 대조 2027-01-02). 정적 상수(정수 %).
 *
 * | 표 | 대상 | 2028 | 2029~ |
 * |---|---|---|---|
 * | t1 | 주택 | 보유 연 1%(15%)와 거주 연 2%(30%) 중 **높은 것** | 거주 연 2%(30%) |
 * | t2 | 1세대1주택 | 보유 연 2%(20%) **+** 거주 연 6%(60%) | 거주 연 8%(80%) |
 * | t3 | 주택이 아닌 토지·건물 | 보유 연 2%(30%) | 같음 |
 *
 * 모든 표는 보유 3년 이상, 거주기간 열은 거주 2년 이상부터다.
 */
export type Lthd2028Era = "2028" | "2029";
export type LthdTableId = "t1" | "t2" | "t3";

/** 연당 % · 한도 % — `undefined`인 열은 그 시기에 없다. */
type Column = { perYearPct: number; capPct: number };

export const LTHD_2028_TABLES: Record<Lthd2028Era, Record<LthdTableId, { holding?: Column; residence?: Column }>> = {
  "2028": {
    t1: { holding: { perYearPct: 1, capPct: 15 }, residence: { perYearPct: 2, capPct: 30 } },
    t2: { holding: { perYearPct: 2, capPct: 20 }, residence: { perYearPct: 6, capPct: 60 } },
    t3: { holding: { perYearPct: 2, capPct: 30 } },
  },
  "2029": {
    t1: { residence: { perYearPct: 2, capPct: 30 } },
    t2: { residence: { perYearPct: 8, capPct: 80 } },
    t3: { holding: { perYearPct: 2, capPct: 30 } },
  },
};

/** 2028 개정 표 시기 — 그 전 양도는 undefined(종전 연혁 leaf를 쓴다). */
export function lthd2028EraOf(transferDate: Date): Lthd2028Era | undefined {
  const day = transferDate.toISOString().slice(0, 10);
  if (day >= "2029-01-01") return "2029";
  return day >= "2028-01-01" ? "2028" : undefined;
}
