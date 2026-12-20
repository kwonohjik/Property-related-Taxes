/**
 * 1990.8.30. 전 취득 토지 등급 고르기 — 계획서 pre1990-land-grade-lookup.plan.md §3·§6 P1
 * 고정 자료: VWorld ned/data/ladgrdList 실측 원문(2026-12-20) — __tests__/fixtures/vworld-ladgrd/
 */
import { describe, expect, it } from "vitest";
import hogeun from "../fixtures/vworld-ladgrd/hogeun-628-2.json";
import naedong from "../fixtures/vworld-ladgrd/naedong-6-20.json";
import yeoksam from "../fixtures/vworld-ladgrd/yeoksam-737.json";
import {
  normalizeGradeHistory,
  pickPre1990Grades,
  type LandGradeRecord,
  type PickedGrade,
} from "@/lib/address/pre1990-land-grade-pick";

interface RawRow { ladGradChangeDe: string; ladGrad: string; ladGradSeCode: string }
function rows(raw: unknown): LandGradeRecord[] {
  const list = (raw as { ladgrdVOList: { ladgrdVOList: RawRow[] } }).ladgrdVOList.ladgrdVOList;
  return list
    .filter((r) => r.ladGradSeCode === "1")
    .map((r) => ({ changeDate: r.ladGradChangeDe, grade: Number(r.ladGrad) }));
}
const grade = (p: PickedGrade) => (p.ok ? p.grade : p.reason);

describe("pickPre1990Grades — 실측 필지", () => {
  it("🔴 호근동 628-2, 취득 1988-12-03 → 현재 135 · 직전 130 · 취득시 130 (토지대장 일치)", () => {
    const r = pickPre1990Grades(rows(hogeun), "1988-12-03");
    expect([grade(r.current), grade(r.prev), grade(r.atAcq)]).toEqual([135, 130, 130]);
    expect(r.acqBaseDate).toBe("1988-12-03");
  });

  it("호근동 628-2, 취득 1980 → 의제취득일 1985-01-01 기준 → 취득시 112", () => {
    const r = pickPre1990Grades(rows(hogeun), "1980-05-10");
    expect(r.acqBaseDate).toBe("1985-01-01");
    expect(grade(r.atAcq)).toBe(112);
  });

  it("역삼동 737 — 1989-08-01 수시조정은 1989년 안이라 직전=240 · 현재=251", () => {
    const r = pickPre1990Grades(rows(yeoksam), "1986-03-02");
    expect([grade(r.current), grade(r.prev), grade(r.atAcq)]).toEqual([251, 240, 224]);
  });

  it("내동 6-20 — 26행(13행 × 2 중복·무순서) → 13행 정렬", () => {
    const r = pickPre1990Grades(rows(naedong), "1987-03-01");
    expect(rows(naedong)).toHaveLength(26);
    expect(r.history).toHaveLength(13);
    expect(r.history.map((h) => h.changeDate)).toEqual([...r.history.map((h) => h.changeDate)].sort());
    expect([grade(r.current), grade(r.prev), grade(r.atAcq)]).toEqual([198, 192, 186]);
  });
});

describe("pickPre1990Grades — 규칙 경계", () => {
  const base: LandGradeRecord[] = [
    { changeDate: "1984-07-01", grade: 100 },
    { changeDate: "1989-01-01", grade: 110 },
    { changeDate: "1990-01-01", grade: 120 },
  ];

  it("🔴 1990.3.1. 수시조정 → 직전 = 2.28. 유효 등급(1990-01-01분 120) · 현재 = 125 (칙 §80⑦ 단서)", () => {
    const r = pickPre1990Grades([...base, { changeDate: "1990-03-01", grade: 125 }], "1988-01-01");
    expect([grade(r.current), grade(r.prev)]).toEqual([125, 120]);
  });

  it("1990년 변동 없음 → 직전 = 현재", () => {
    const r = pickPre1990Grades(base.slice(0, 2), "1988-01-01");
    expect([grade(r.current), grade(r.prev)]).toEqual([110, 110]);
  });

  it("1990-08-30 이후 변동은 ①·②에 쓰지 않는다", () => {
    const r = pickPre1990Grades([...base, { changeDate: "1990-09-01", grade: 130 }], "1988-01-01");
    expect([grade(r.current), grade(r.prev)]).toEqual([120, 110]);
  });

  it("🔴 1990-08-30자 변동 → ①은 그날 바뀐 등급 · ②는 8.29.까지만 보므로 영향 없음(V-2 · 재산01254-1176 · 칙 §80⑦)", () => {
    const r = pickPre1990Grades([...base, { changeDate: "1990-08-30", grade: 130 }], "1988-01-01");
    expect([grade(r.current), grade(r.prev)]).toEqual([130, 110]);
  });

  it("🔴 취득일 당일 변동 → ③은 그날 바뀐 등급(V-1 · 적용시행일부터 적용)", () => {
    const r = pickPre1990Grades(base, "1989-01-01");
    expect(grade(r.atAcq)).toBe(110);
    expect(grade(pickPre1990Grades(base, "1988-12-31").atAcq)).toBe(100);
  });

  it("🔴 의제취득일(1985-01-01) 당일 변동 → ③은 그날 바뀐 등급", () => {
    const r = pickPre1990Grades([...base, { changeDate: "1985-01-01", grade: 105 }], "1980-05-01");
    expect(grade(r.atAcq)).toBe(105);
  });

  it("🔴 1984.7.1. 전 구등급뿐 → old_grade_only (구등급 값도 1~365 안이라 날짜로만 거른다)", () => {
    const r = pickPre1990Grades([{ changeDate: "1982-08-06", grade: 70 }], "1986-01-01");
    expect(grade(r.atAcq)).toBe("old_grade_only");
    expect(grade(r.current)).toBe("old_grade_only");
  });

  it("해당 시점 이전 이력 없음 → no_record", () => {
    const r = pickPre1990Grades([{ changeDate: "1991-01-01", grade: 144 }], "1986-01-01");
    expect([grade(r.current), grade(r.prev), grade(r.atAcq)]).toEqual(["no_record", "no_record", "no_record"]);
  });

  it("같은 날 서로 다른 등급 → conflicting_records", () => {
    const r = pickPre1990Grades([...base, { changeDate: "1989-01-01", grade: 111 }], "1988-01-01");
    expect(grade(r.prev)).toBe("conflicting_records");
  });

  it("1~365 밖 → out_of_range", () => {
    const r = pickPre1990Grades([{ changeDate: "1985-07-01", grade: 400 }], "1986-01-01");
    expect(grade(r.atAcq)).toBe("out_of_range");
  });
});

describe("normalizeGradeHistory", () => {
  it("(날짜, 등급) 같은 행만 합친다", () => {
    expect(
      normalizeGradeHistory([
        { changeDate: "1990-01-01", grade: 5 },
        { changeDate: "1985-07-01", grade: 3 },
        { changeDate: "1990-01-01", grade: 5 },
      ]),
    ).toEqual([
      { changeDate: "1985-07-01", grade: 3 },
      { changeDate: "1990-01-01", grade: 5 },
    ]);
  });
});
