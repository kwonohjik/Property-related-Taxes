/**
 * 성별·연령별 기대여명 조회 — 평가기준일 현재 공표된 최신 통계청 생명표(data/life-tables.ts).
 *
 * 소비처: 상증법 §20①4호 장애인공제(personal-deduction-calc — 시기별 버림/올림은 그쪽 책임) ·
 *        상증령 §62 3호 종신정기금 / §61② 준용 신탁 수익시기(valuation-annuity-core) · §33 신탁이익 증여(gift-deemed).
 *
 * 표가 없는 구간(null):
 *   - 2016.12.2.(2015년 표 공표) 전 — KOSIS가 1970~2014년 표를 소급 수정해 당시 공표값이 없다.
 *   - LIFE_TABLE_NEXT_POSSIBLE(다음 표 공표 가능일) 이후 — 그 뒤 공표된 표가 데이터에 없다.
 *   이 구간은 계산하지 않고 기대여명(연수) 직접 입력을 요구한다(⑧·⑫ 차단, 사용자 결정 2026-12-07).
 * 평가기준일 미입력(엔진 직접 호출) — 데이터상 최신 표.
 */
import { LIFE_TABLES, LIFE_TABLE_NEXT_POSSIBLE, type LifeTableData } from "./data/life-tables";

export { LIFE_TABLE_NEXT_POSSIBLE };
export type { LifeTableData };

/** 데이터의 첫 표(2015년) 공표일 */
export const LIFE_TABLE_FIRST_PUBLISHED = LIFE_TABLES[0].publishedOn;

/** 어느 해 표를 쓰는지 정한 해석례를 확보하지 못했음을 알리는 문구(결과·입력 화면 공용) */
export const LIFE_TABLE_BASIS_NOTICE =
  "확인 필요: 기대여명은 평가기준일(상속개시일·증여일) 현재 공표된 최신 통계청 생명표로 적용했습니다. 어느 해 생명표를 쓰는지 정한 국세청 해석은 확인하지 못했습니다.";

type DateLike = Date | string | null | undefined;

function toISODate(d: DateLike): string | undefined {
  if (!d) return undefined;
  return (d instanceof Date ? d.toISOString() : d).slice(0, 10);
}

/** 평가기준일 현재 공표된 최신 생명표. 표가 없는 구간은 null, 날짜 없음은 데이터상 최신 */
export function resolveLifeTable(valuationDate?: DateLike): LifeTableData | null {
  const date = toISODate(valuationDate);
  if (!date) return LIFE_TABLES[LIFE_TABLES.length - 1];
  if (date < LIFE_TABLE_FIRST_PUBLISHED || date >= LIFE_TABLE_NEXT_POSSIBLE) return null;
  let found: LifeTableData | null = null;
  for (const t of LIFE_TABLES) if (t.publishedOn <= date) found = t;
  return found;
}

/** 표가 없는 구간이면 그 이유(직접 입력 요구 문구에 붙인다), 아니면 null */
export function lifeTableGapReason(valuationDate?: DateLike): string | null {
  const date = toISODate(valuationDate);
  if (!date) return null;
  if (date < LIFE_TABLE_FIRST_PUBLISHED) {
    return "평가기준일이 2016.12.2. 전이면 당시 공표된 생명표 값을 구할 수 없습니다(통계청이 2016.12.2.에 1970~2014년 생명표를 소급 수정)";
  }
  if (date >= LIFE_TABLE_NEXT_POSSIBLE) {
    const last = LIFE_TABLES[LIFE_TABLES.length - 1];
    return `평가기준일 현재 ${last.year + 1}년 생명표가 공표됐을 수 있으나 이 계산기에 아직 없습니다`;
  }
  return null;
}

/** 성별·연령별 기대여명 raw(소수 1자리). 나이는 만 나이 floor, 0~100(100 = 100세 이상). 표 없음 → null */
export function lifeExpectancyRaw(gender: "male" | "female", age: number, valuationDate?: DateLike): number | null {
  const table = resolveLifeTable(valuationDate);
  if (!table) return null;
  const a = Math.max(0, Math.min(100, Math.floor(age)));
  return (gender === "male" ? table.male : table.female)[a];
}

/** 상증령 §62 3호 「기대여명의 연수(소수점 이하는 버린다)」 — 표 없음 → null */
export function lifeExpectancyFloor(gender: "male" | "female", age: number, valuationDate?: DateLike): number | null {
  const raw = lifeExpectancyRaw(gender, age, valuationDate);
  return raw == null ? null : Math.floor(raw);
}
