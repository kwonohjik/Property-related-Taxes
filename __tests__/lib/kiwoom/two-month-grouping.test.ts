/**
 * Phase C anchor — splitTwoMonthSurroundingByMonthGroup
 *
 * 이미지 H사 사례(평가기준일 2022-07-06) 기준 4그룹 분할 정합 검증.
 */

import { describe, it, expect } from "vitest";
import { splitTwoMonthSurroundingByMonthGroup } from "@/lib/kiwoom/two-month-grouping";
import { buildTwoMonthSurroundingSlots } from "@/lib/kiwoom/calendar";
import { buildSurroundingSlotsFromAnchor } from "@/lib/kiwoom/calendar";

const VALUATION = "2022-07-06";

describe("splitTwoMonthSurroundingByMonthGroup — 기본 구조", () => {
  it("첫째 달 31행 · 둘째 달은 법정 기간 끝까지(7/6 → 이후 9/6까지 32행)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION);
    expect(g.beforeM1).toHaveLength(31);
    expect(g.beforeM2).toHaveLength(31);
    expect(g.afterM1).toHaveLength(31);
    expect(g.afterM2).toHaveLength(32);
  });

  it("beforeM1 NO 1 = D, afterM1 NO 1 = D (양쪽 평가기준일 표시)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION);
    expect(g.beforeM1[0].date).toBe(VALUATION);
    expect(g.afterM1[0].date).toBe(VALUATION);
  });

  it("beforeM1 NO 31 = D − 30일 (2022-06-06)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const g = splitTwoMonthSurroundingByMonthGroup(
      slots,
      slots.map(() => null),
      slots.map(() => ""),
      VALUATION,
    );
    expect(g.beforeM1[30].date).toBe("2022-06-06");
  });

  it("beforeM2 NO 1 = D − 31일 (2022-06-05), NO 31 = D − 61일 (2022-05-06)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const g = splitTwoMonthSurroundingByMonthGroup(
      slots,
      slots.map(() => null),
      slots.map(() => ""),
      VALUATION,
    );
    expect(g.beforeM2[0].date).toBe("2022-06-05");
    expect(g.beforeM2[30].date).toBe("2022-05-06");
  });

  it("afterM1 NO 31 = D + 30일 (2022-08-05)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const g = splitTwoMonthSurroundingByMonthGroup(
      slots,
      slots.map(() => null),
      slots.map(() => ""),
      VALUATION,
    );
    expect(g.afterM1[30].date).toBe("2022-08-05");
  });

  it("afterM2 NO 1 = D + 31일 (2022-08-06), NO 31 = D + 61일 (2022-09-05)", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const g = splitTwoMonthSurroundingByMonthGroup(
      slots,
      slots.map(() => null),
      slots.map(() => ""),
      VALUATION,
    );
    expect(g.afterM2[0].date).toBe("2022-08-06");
    expect(g.afterM2[30].date).toBe("2022-09-05");
  });
});

describe("D 양쪽 카운트 정책 — 평가기준일 종가가 좌·우 양쪽에서 카운트", () => {
  it("D에만 종가 8000 채움 → tradingDays=2 (beforeM1[0] + afterM1[0]), closingSum=16000", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings: (number | null)[] = slots.map((iso) => (iso === VALUATION ? 8000 : null));
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION);
    expect(g.tradingDays).toBe(2);
    expect(g.closingSum).toBe(16000);
    expect(g.closingAverage).toBe(8000);
    expect(g.beforeM1[0].closing).toBe(8000);
    expect(g.afterM1[0].closing).toBe(8000);
  });
});

// 교재 상장주식 평가조서(을) H사 일별 종가 원문 (평가기준일 2022-07-06 · 휴무일 6/1·6/6·8/15).
// 교재 인쇄값 「이후 소계 359,540 · 종가합계 710,030 · 평균 8,452」는 교재 오기다 — 이후 소계에서
// 평가기준일 종가 8,360이 빠졌는데 일수 84는 평가기준일을 양쪽에 센 숫자다. 표의 종가를 그대로
// 더하면 이후 소계 367,900, 평가기준일 양쪽 카운트(사용자 결정 2026-12-05) 평균 718,390 ÷ 84 = 8,552.
const H_CLOSES: Record<string, number> = {
  "2022-05-09": 9970, "2022-05-10": 9790, "2022-05-11": 10050, "2022-05-12": 10150, "2022-05-13": 10100,
  "2022-05-16": 10200, "2022-05-17": 10100, "2022-05-18": 9270, "2022-05-19": 9370, "2022-05-20": 9130,
  "2022-05-23": 8740, "2022-05-24": 8620, "2022-05-25": 8810, "2022-05-26": 8260, "2022-05-27": 8230,
  "2022-05-30": 8350, "2022-05-31": 8180, "2022-06-02": 8190, "2022-06-03": 8200,
  "2022-06-07": 8070, "2022-06-08": 7850, "2022-06-09": 7560, "2022-06-10": 7300,
  "2022-06-13": 7550, "2022-06-14": 7680, "2022-06-15": 7870, "2022-06-16": 8100, "2022-06-17": 8070,
  "2022-06-20": 8060, "2022-06-21": 8230, "2022-06-22": 8140, "2022-06-23": 8160, "2022-06-24": 8160,
  "2022-06-27": 8030, "2022-06-28": 8150, "2022-06-29": 8360, "2022-06-30": 8230, "2022-07-01": 8300,
  "2022-07-04": 8250, "2022-07-05": 8300, "2022-07-06": 8360,
  "2022-07-07": 8340, "2022-07-08": 8360, "2022-07-11": 8340, "2022-07-12": 8280, "2022-07-13": 8330,
  "2022-07-14": 8300, "2022-07-15": 8500, "2022-07-18": 8540, "2022-07-19": 8480, "2022-07-20": 8530,
  "2022-07-21": 8570, "2022-07-22": 8500, "2022-07-25": 8200, "2022-07-26": 8280, "2022-07-27": 8270,
  "2022-07-28": 8460, "2022-07-29": 8820, "2022-08-01": 8550, "2022-08-02": 8290, "2022-08-03": 8590,
  "2022-08-04": 8910, "2022-08-05": 8660, "2022-08-08": 8600, "2022-08-09": 8520, "2022-08-10": 8070,
  "2022-08-11": 8180, "2022-08-12": 8580, "2022-08-16": 8680, "2022-08-17": 8660, "2022-08-18": 8620,
  "2022-08-19": 8780, "2022-08-22": 8720, "2022-08-23": 9300, "2022-08-24": 8990, "2022-08-25": 8530,
  "2022-08-26": 8720, "2022-08-29": 8790, "2022-08-30": 8950, "2022-08-31": 8800, "2022-09-01": 8590,
  "2022-09-02": 8760, "2022-09-05": 8600,
};

function splitWith(closes: Record<string, number>, valuation: string) {
  const slots = buildSurroundingSlotsFromAnchor(valuation);
  return splitTwoMonthSurroundingByMonthGroup(
    slots,
    slots.map((iso) => closes[iso] ?? null),
    slots.map((iso) => (closes[iso] ? "" : "비거래")),
    valuation,
  );
}

describe("교재 H사 일별 종가 anchor — 교재 8,452는 오기, 정답 8,552", () => {
  it("이전 소계 350,490 · 이후 소계 367,900 · 일수 84 · 합계 718,390 · 평균 8,552", () => {
    const g = splitWith(H_CLOSES, VALUATION);
    expect(g.beforeSubtotal).toBe(350_490);
    expect(g.afterSubtotal).toBe(367_900);
    expect(g.tradingDays).toBe(84);
    expect(g.closingSum).toBe(718_390);
    expect(g.closingAverage).toBe(8_552);
  });
});

describe("기간 마지막 날 누락 회귀 — 2개월이 62일이면 을지 둘째 달이 32행", () => {
  it("D=2022-07-06: 법정 기간 끝 9/6(화) 종가가 평균에 들어간다", () => {
    const g = splitWith({ ...H_CLOSES, "2022-09-06": 9000 }, VALUATION);
    expect(g.afterM2.at(-1)?.date).toBe("2022-09-06");
    expect(g.afterM2.at(-1)?.closing).toBe(9000);
    expect(g.tradingDays).toBe(85);
    expect(g.afterSubtotal).toBe(367_900 + 9000);
  });

  it("D=2022-09-06: 법정 기간 첫날 7/6(수) 종가가 평균에 들어간다", () => {
    const g = splitWith({ "2022-07-06": 5000, "2022-09-06": 7000 }, "2022-09-06");
    expect(g.beforeM2.at(-1)?.date).toBe("2022-07-06");
    expect(g.beforeM2.at(-1)?.closing).toBe(5000);
    expect(g.tradingDays).toBe(3); // 7/6 + D 양쪽
    expect(g.closingSum).toBe(5000 + 7000 * 2);
  });
});

describe("§52의2② startOverrideDate — partial 구간", () => {
  it("startOverrideDate 이전 beforeM1·beforeM2 행은 '기간외' 라벨", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => 1000 as number | null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION, {
      startOverrideDate: "2022-06-15",
    });
    // 2022-06-15 이전 행은 기간외
    const m1OutOfRange = g.beforeM1.filter((r) => r.date < "2022-06-15");
    expect(m1OutOfRange.every((r) => r.label === "기간외")).toBe(true);
    expect(m1OutOfRange.every((r) => r.closing === null)).toBe(true);
  });

  it("afterM1·afterM2 는 startOverrideDate 영향 없음", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => 1000 as number | null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION, {
      startOverrideDate: "2022-06-15",
    });
    expect(g.afterM1.every((r) => r.label !== "기간외")).toBe(true);
  });

  // H-39: §52의2②2·3호 — 이후 사유 전일까지 (endOverrideDate)
  it("endOverrideDate 이후 afterM1·afterM2 행은 '기간외' 라벨", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => 1000 as number | null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION, {
      endOverrideDate: "2022-07-25",
    });
    // 2022-07-25 이후 after 행은 기간외 (전일까지 산입)
    const afterOutOfRange = [...g.afterM1, ...g.afterM2].filter((r) => r.date > "2022-07-25");
    expect(afterOutOfRange.length).toBeGreaterThan(0);
    expect(afterOutOfRange.every((r) => r.label === "기간외")).toBe(true);
    expect(afterOutOfRange.every((r) => r.closing === null)).toBe(true);
  });

  it("beforeM1·beforeM2 는 endOverrideDate 영향 없음", () => {
    const slots = buildTwoMonthSurroundingSlots(VALUATION);
    const closings = slots.map(() => 1000 as number | null);
    const labels = slots.map(() => "");
    const g = splitTwoMonthSurroundingByMonthGroup(slots, closings, labels, VALUATION, {
      endOverrideDate: "2022-07-25",
    });
    expect(g.beforeM1.every((r) => r.label !== "기간외")).toBe(true);
    expect(g.beforeM2.every((r) => r.label !== "기간외")).toBe(true);
  });
});
