/**
 * 토지수용 등 대체취득 취득세 감면(지특법 §73) — 취득일 연혁 단일 소스
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §2)
 *
 * 화면(2018 이전 칸·부재부동산 안내)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 * 날짜는 `YYYY-MM-DD` 문자열 비교(경계 당일은 새 체계 — 부칙 「시행 이후 납세의무 성립분」, 납세의무 성립 = 취득일).
 *
 * | 취득일 | 바뀐 것 |
 * |---|---|
 * | ~2010.12.31. | 감면 판정 안 함(구 지방세법 §109 — 미조회) |
 * | 2011.1.1.~ | 영 §34①: 1호(입증 취득) 취득가격 − 보상금 / 2호 새 시가표준액 − 종전 수용 당시 시가표준액 |
 * | 2019.1.1.~ | 영 §34①2호가 취득세 과세표준 − 보상금으로 |
 * | 2021.1.1.~ | 부재부동산 농지 거리 20km → 30km |
 * | 2023.1.1.~ | 영 §34①1호 가~마목 직접 열거(2호 과세표준 근거 §10의2~§10의6) — 초과액 산식은 2019 이후와 같다 |
 */
import { ACQUISITION_REPLACEMENT_CONST as C } from "./legal-codes";

export type ReplacementEra = "before_2011" | "y2011_2018" | "y2019_2022" | "y2023_on";

export interface ReplacementRegime {
  era: ReplacementEra;
  /** 판정 범위(2011.1.1.~) 밖 */
  outOfRange: boolean;
  /** 2018.12.31. 이전 — 입증 취득 여부를 묻고 비입증이면 시가표준액 차이로 초과액 산정 */
  askPriceProven: boolean;
  /** 부재부동산 농지 거리(km) — hint용 */
  absenteeFarmKm: 20 | 30;
}

export function resolveReplacementEra(acquisitionDate: string): ReplacementRegime {
  const d = acquisitionDate.slice(0, 10);
  const era: ReplacementEra =
    d < C.FROM ? "before_2011" : d < C.PRICE_BASIS_FROM ? "y2011_2018" : d < C.LISTED_CLAUSES_FROM ? "y2019_2022" : "y2023_on";
  return {
    era,
    outOfRange: era === "before_2011",
    askPriceProven: era === "y2011_2018",
    absenteeFarmKm: d >= C.ABSENTEE_30KM_FROM ? 30 : 20,
  };
}
