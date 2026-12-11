/**
 * 연도별 생명표 — 평가기준일 현재 공표된 최신 표 선택 · §20①4호 끝수 시기 · 표 없는 구간 anchor.
 *
 * 데이터: KOSIS 완전생명표 2015~2025(2015~2024=lifetable.de 사본, 2025=KOSIS 화면 2026.12.9. 갱신본) — 나이마다 e(x) = T(x)/l(x) 자체 검증 후 수록(data/life-tables.ts).
 * 공표일: 통계청 보도·KOSIS 갱신일. 적용 기준(공표된 최신 표)은 사용자 결정 2026-12-07(해석례 미확보 — 확인 필요 안내).
 * §20①4호 끝수: 2016.12.31.까지 버림(2015.3.19.본 4호·2016.1.1.본 2호 괄호 「이하 이 항에서 같다」), 2017.1.1.부터 올림(§20③,
 *   법률 제14388호 부칙 제2조) — KoreanLaw 본문 확인 2026-12-07.
 */
import { describe, it, expect } from "vitest";
import {
  LIFE_TABLE_FIRST_PUBLISHED,
  LIFE_TABLE_NEXT_POSSIBLE,
  lifeExpectancyFloor,
  lifeTableGapReason,
  resolveLifeTable,
} from "@/lib/tax-engine/life-expectancy";
import { LIFE_TABLES } from "@/lib/tax-engine/data/life-tables";
import {
  calcDisabledDeduction,
  disabledLifeExpectancyYears,
  getLifeExpectancyByGender,
} from "@/lib/tax-engine/deductions/personal-deduction-calc";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("데이터 무결성", () => {
  it("2015~2025 11개 표 · 공표일 오름차순 · 0~100세 101칸", () => {
    expect(LIFE_TABLES.map((t) => t.year)).toEqual([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
    for (let i = 1; i < LIFE_TABLES.length; i++) expect(LIFE_TABLES[i].publishedOn > LIFE_TABLES[i - 1].publishedOn).toBe(true);
    for (const t of LIFE_TABLES) {
      expect(t.male).toHaveLength(101);
      expect(t.female).toHaveLength(101);
      // 나이가 들수록 기대여명은 줄어든다(같을 수는 있음) · 0세는 여자가 길다
      for (let a = 1; a <= 100; a++) {
        expect(t.male[a]).toBeLessThanOrEqual(t.male[a - 1]);
        expect(t.female[a]).toBeLessThanOrEqual(t.female[a - 1]);
      }
      expect(t.female[0]).toBeGreaterThan(t.male[0]);
    }
  });

  it("0세 기대여명 = 공표 보도값 (2016년 남 79.3·여 85.4 / 2024년 남 80.8·여 86.6 / 2025년 남 81.2·여 86.9)", () => {
    const by = (y: number) => LIFE_TABLES.find((t) => t.year === y)!;
    expect([by(2016).male[0], by(2016).female[0]]).toEqual([79.3, 85.4]);
    expect([by(2024).male[0], by(2024).female[0]]).toEqual([80.8, 86.6]);
    expect([by(2025).male[0], by(2025).female[0]]).toEqual([81.2, 86.9]);
  });

  it("2025년 표 = KOSIS 화면 대표값 (60세 남 24.0·여 28.6 보도값 · 40세 · 100세 이상)", () => {
    const t = LIFE_TABLES.find((x) => x.year === 2025)!;
    expect(t.publishedOn).toBe("2026-12-09");
    expect([t.male[60], t.female[60]]).toEqual([24.0, 28.6]);
    expect([t.male[40], t.female[40], t.male[100], t.female[100]]).toEqual([42.2, 47.6, 1.9, 2.3]);
  });

  it("2023년 표 = 종전 데이터(교재 p.333~334) 대표값", () => {
    const t = LIFE_TABLES.find((x) => x.year === 2023)!;
    expect([t.male[40], t.female[40], t.male[60], t.female[100]]).toEqual([41.6, 47.2, 23.4, 2.3]);
  });
});

describe("평가기준일 → 공표된 최신 표", () => {
  it.each([
    ["2016-12-02", 2015],
    ["2017-12-04", 2015],
    ["2017-12-05", 2016],
    ["2018-12-03", 2017],
    ["2022-12-05", 2020],
    ["2022-12-06", 2021],
    ["2025-12-02", 2023],
    ["2025-12-03", 2024],
    ["2026-11-30", 2024],
    ["2026-12-08", 2024],
    ["2026-12-09", 2025],
    ["2027-11-30", 2025],
  ])("%s → %d년 표", (date, year) => {
    expect(resolveLifeTable(date)?.year).toBe(year);
  });

  it("표 없는 구간 — 2016.12.1. 이전 · 다음 표 공표 가능일(2027.12.1.) 이후 → null + 사유", () => {
    expect(LIFE_TABLE_FIRST_PUBLISHED).toBe("2016-12-02");
    expect(LIFE_TABLE_NEXT_POSSIBLE).toBe("2027-12-01");
    expect(resolveLifeTable("2016-12-01")).toBeNull();
    expect(resolveLifeTable("2027-12-01")).toBeNull();
    expect(lifeTableGapReason("2016-12-01")).toMatch(/2016\.12\.2\. 전/);
    expect(lifeTableGapReason("2027-12-01")).toMatch(/2026년 생명표/);
    expect(lifeTableGapReason("2027-11-30")).toBeNull();
    expect(lifeExpectancyFloor("male", 60, "2016-12-01")).toBeNull();
  });

  it("평가기준일 없음(엔진 직접 호출) → 데이터상 최신(2025년)", () => {
    expect(resolveLifeTable(undefined)?.year).toBe(2025);
  });

  it("§62 3호 버림 — 2025.6.1. 남 60세 23.4 → 23 · 2023.12.1. 22.8 → 22", () => {
    expect(lifeExpectancyFloor("male", 60, "2025-06-01")).toBe(23);
    expect(lifeExpectancyFloor("male", 60, "2023-12-01")).toBe(22);
  });
});

describe("§20①4호 장애인공제 — 끝수 시기·표 선택", () => {
  it("끝수: 2016.12.31.까지 버림(1년 미만은 1년) · 2017.1.1.부터 올림", () => {
    expect(disabledLifeExpectancyYears(40.1, "2016-12-31")).toBe(40);
    expect(disabledLifeExpectancyYears(0.4, "2016-12-31")).toBe(1);
    expect(disabledLifeExpectancyYears(40.1, "2017-01-01")).toBe(41);
    expect(disabledLifeExpectancyYears(40.0, "2017-01-01")).toBe(40);
  });

  it("2016.12.31. 상속 — 2015년 표 남 40세 40.1 → 버림 40 / 2017.1.1. 상속 — 같은 표, 올림 41", () => {
    expect(getLifeExpectancyByGender("male", 40, "2016-12-31")).toBe(40);
    expect(getLifeExpectancyByGender("male", 40, "2017-01-01")).toBe(41);
  });

  const heir = (over: Partial<Heir>): Heir =>
    ({ id: "h", relation: "child", name: "장애 자녀", birthDate: "1984-01-01", isDisabled: true, gender: "male", ...over }) as Heir;

  it("2024.6.1. 상속 남 40세 — 2022년 표(2023.12.1. 공표) 40.9 → 41년 × 1천만 · 라벨에 표 연도", () => {
    const r = calcDisabledDeduction([heir({})], "2024-06-01");
    expect(r.perHeir[0].lifeExpectancy).toBe(41);
    expect(r.totalDeduction).toBe(410_000_000);
    expect(r.breakdown[0].label).toMatch(/41년\(2022년 생명표\)/);
  });

  it("표 없는 구간(2016.6.1.) — 직접 입력 없으면 엔진도 막고, 입력하면 그 값에 버림 적용", () => {
    expect(() => calcDisabledDeduction([heir({ birthDate: "1976-01-01" })], "2016-06-01")).toThrow(/직접 입력/);
    const r = calcDisabledDeduction([heir({ birthDate: "1976-01-01", lifeExpectancyOverride: 40.7 })], "2016-06-01");
    expect(r.perHeir[0].lifeExpectancy).toBe(40); // 2016.12.31.까지 버림
    expect(r.totalDeduction).toBe(400_000_000); // 2016년 단가 1천만(§20 2016.1.1. 개정)
    expect(r.breakdown[0].label).toMatch(/40년\(직접 입력\)/);
  });
});
