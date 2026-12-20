/**
 * 1990.8.30. 전 취득 토지 — 토지등급 이력에서 §164④ 세 칸(현재·직전·취득시)을 고른다.
 *
 * 계획서: docs/02-design/features/pre1990-land-grade-lookup.plan.md §3·§5.1
 *
 * - ① 1990.8.30. 현재: 변동일 ≤ 1990-08-30 인 마지막 등급(영 §164④ 「1990년 8월 30일 현재」).
 * - ② 직전: 1989.12.31. 현재 등급. 1990.1.1.~8.29.에 수시조정이 있었으면 그 최종 수시조정일 전일 등급
 *   (칙 §80⑦). 「D의 전일 등급」 = 변동일 < D 인 마지막 등급이므로 날짜 계산이 필요 없다.
 * - ③ 취득시: 기준일 = max(취득일, 1985-01-01)(부칙 법률 제4803호 §8 의제). 변동일 ≤ 기준일 인 마지막 등급.
 * - ①·③ 기준일 **당일** 변동분은 새 등급을 쓴다(계획서 V-1·V-2) — 수정 등급은 「적용시행일부터」 적용하고
 *   (국세청 재산01254-1176, 1988.4.25.), 「취득시기 현재의 토지대장에 등재된 토지등급」에 의한다(재일46014-2348, 1993.8.5.).
 *
 * 자동으로 채우지 않는 경우(`ok: false`):
 * - 고른 행이 1984.7.1. 전 구등급(등급표가 다르다 — 「지방세법 시행규칙」 부칙 <제414호, 1984.5.12.> §2:
 *   별표 1 토지등급표 개정규정은 1984.7.1.부터 시행 · 그 전 표는 평당 가격)
 * - 같은 날짜에 서로 다른 등급이 둘 이상(원자료 충돌)
 * - 1~365 밖 · 해당 시점 이전 이력 없음
 */
import { DEEMED_ACQUISITION_DATE } from "@/lib/calc/transfer-163-9-base-date";
import { LAND_GRADE_MAX, LAND_GRADE_MIN } from "@/lib/tax-engine/data/land-grade-values";

export interface LandGradeRecord {
  /** 등급 변동일 YYYY-MM-DD */
  changeDate: string;
  grade: number;
}

export type PickFailReason =
  | "no_record"
  | "old_grade_only"
  | "out_of_range"
  | "conflicting_records";

export type PickedGrade =
  | { ok: true; grade: number; from: LandGradeRecord }
  | { ok: false; reason: PickFailReason; from?: LandGradeRecord };

export interface Pre1990GradePick {
  current: PickedGrade;
  prev: PickedGrade;
  atAcq: PickedGrade;
  /** ③ 기준일 — 의제 적용 뒤 */
  acqBaseDate: string;
  /** 정렬·중복 제거된 이력 (화면 표용) */
  history: LandGradeRecord[];
}

/** 1990.8.30. 개별공시지가 최초 고시일 */
export const FIRST_LAND_PRICE_DATE = "1990-08-30";
/** 신등급표 시행일 — 이 날 전 행은 구등급(「지방세법 시행규칙」 부칙 <제414호> §2) */
export const NEW_GRADE_START_DATE = "1984-07-01";
const PREV_BASE_DATE = "1990-01-01";
const PREV_ADJ_LAST_DATE = "1990-08-29";

/** (날짜, 등급) 중복 제거 + 날짜 오름차순. VWorld는 같은 행을 두 번씩, 순서 없이 줄 때가 있다(2026-12-20 실측). */
export function normalizeGradeHistory(records: LandGradeRecord[]): LandGradeRecord[] {
  const seen = new Set<string>();
  const out: LandGradeRecord[] = [];
  for (const r of records) {
    const key = `${r.changeDate}|${r.grade}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ changeDate: r.changeDate, grade: r.grade });
  }
  return out.sort((a, b) => (a.changeDate < b.changeDate ? -1 : a.changeDate > b.changeDate ? 1 : a.grade - b.grade));
}

/** 마지막 변동일이 조건을 만족하는 행 묶음(같은 날짜 여러 행 가능)을 골라 판정한다. */
function pickLast(history: LandGradeRecord[], match: (d: string) => boolean): PickedGrade {
  const hits = history.filter((r) => match(r.changeDate));
  if (hits.length === 0) return { ok: false, reason: "no_record" };
  const lastDate = hits[hits.length - 1].changeDate;
  const sameDay = hits.filter((r) => r.changeDate === lastDate);
  const from = sameDay[sameDay.length - 1];
  if (sameDay.length > 1) return { ok: false, reason: "conflicting_records", from };
  if (from.changeDate < NEW_GRADE_START_DATE) return { ok: false, reason: "old_grade_only", from };
  if (from.grade < LAND_GRADE_MIN || from.grade > LAND_GRADE_MAX || !Number.isInteger(from.grade)) {
    return { ok: false, reason: "out_of_range", from };
  }
  return { ok: true, grade: from.grade, from };
}

/**
 * 토지이동 이력(VWorld `getLandMoveAttr`)의 분할·합병 — 등급 이력이 취득 당시 필지의 것이 아닐 수 있는 사건.
 * `split_from` = 이 필지가 분할로 생김(분할 전 이력 없음) · `merged` = 다른 필지를 합병(남은 필지 이력만). 계획서 §12.
 */
export interface ParcelChangeEvent {
  date: string;
  kind: "split_from" | "merged";
  /** VWorld 사유 원문(예: 「604번에서 분할」 · 「608 번과 합병」) */
  reason: string;
}

/** ③ 기준일(`acqBaseDate`) **뒤**에 일어난 분할·합병만 — 그 전이면 기준일의 필지가 지금 필지다. */
export function parcelChangesAfter(events: ParcelChangeEvent[], acqBaseDate: string): ParcelChangeEvent[] {
  return events.filter((e) => e.date > acqBaseDate);
}

export function pickPre1990Grades(records: LandGradeRecord[], acquisitionDate: string): Pre1990GradePick {
  const history = normalizeGradeHistory(records);
  const acqBaseDate = acquisitionDate < DEEMED_ACQUISITION_DATE ? DEEMED_ACQUISITION_DATE : acquisitionDate;

  // ② 칙 §80⑦ — 1990.1.1.~8.29. 마지막 변동일(없으면 1990.1.1.)의 전일 등급
  const adjInRange = history.filter((r) => r.changeDate >= PREV_BASE_DATE && r.changeDate <= PREV_ADJ_LAST_DATE);
  const prevCutoff = adjInRange.length > 0 ? adjInRange[adjInRange.length - 1].changeDate : PREV_BASE_DATE;

  return {
    current: pickLast(history, (d) => d <= FIRST_LAND_PRICE_DATE),
    prev: pickLast(history, (d) => d < prevCutoff),
    atAcq: pickLast(history, (d) => d <= acqBaseDate),
    acqBaseDate,
    history,
  };
}
