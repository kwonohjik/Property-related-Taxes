/**
 * 동거하지 못한 사유(§23의2②)와 동거기간 — calcCohabitYears anchor
 *
 * 법령: 상증법 §23의2①1호·② · 상증령 §20의2② · 상증칙 §9의2 · 사전-2020-법령해석재산-0438(동거하지 못한 기간은 제외하여 10년을 계산)
 *       · 사전-2024-법규재산-0419(단절되면 합산하지 않는다) · 재산세과-248(재건축 전세 산입)
 * 계획서: docs/00-pm/inheritance-cohabit-deduction-fix.plan.md §2
 *
 * 2026-12-25 전에는 산입 연수와 제외 연수를 각각 버림한 뒤 뺐다 — 징집 365일이 0년으로 사라져 9년 동거가 충족됐다(N-12).
 * 국외 대학원과 365일 미만 요양은 동거한 기간으로 셌다(N-13).
 */
import { describe, it, expect } from "vitest";
import { calcCohabitYears } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { formatCohabitPeriod } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import type { CohabitReason } from "@/lib/tax-engine/types/inheritance-gift.types";

const reason = (type: CohabitReason["type"], startDate: string, endDate: string, needsOverOneYearTreatment?: boolean): CohabitReason => ({
  type, startDate, endDate, ...(needsOverOneYearTreatment === undefined ? {} : { needsOverOneYearTreatment }),
});
const calc = (start: string, death: string, reasons: CohabitReason[], birth?: string) => calcCohabitYears(start, death, birth, reasons, 0);
/** [제외 일수, 유효 동거기간, 충족] */
const brief = (r: ReturnType<typeof calcCohabitYears>) => [
  r.reasonExcludedDays,
  formatCohabitPeriod(r.effectiveYears, r.effectiveMonths),
  r.meetsRequirement,
];

describe("인정되는 사유 — 떨어져 산 날수만큼 뺀다", () => {
  it.each([
    // 2010~2012년 2년 + 2014~2024년 10년
    ["징집 731일", "2010-01-01", "2023-12-31", [reason("conscription", "2012-01-01", "2014-01-01")], [731, "11년 11개월", true]],
    ["근무 1,096일", "2011-01-01", "2022-01-01", [reason("work", "2015-01-01", "2018-01-01")], [1096, "8년", false]],
    ["국내 대학 1,461일", "2008-01-01", "2020-01-01", [reason("schooling", "2012-01-01", "2016-01-01")], [1461, "8년", false]],
    ["징집 366일 + 근무 731일", "2010-01-01", "2021-12-31", [reason("conscription", "2012-01-01", "2013-01-01"), reason("work", "2015-01-01", "2017-01-01")], [1097, "8년 11개월", false]],
    ["소집은 징집과 같다(사용자 결정)", "2010-01-01", "2023-12-31", [reason("mobilization", "2012-01-01", "2014-01-01")], [731, "11년 11개월", true]],
  ] as const)("%s", (_t, start, death, reasons, expected) => {
    expect(brief(calc(start, death, [...reasons]))).toEqual(expected);
  });

  it("N-12: 총 10년 중 징집 365일 → 실제 동거 9년이라 충족이 아니다", () => {
    expect(brief(calc("2016-06-01", "2026-06-01", [reason("conscription", "2018-03-01", "2019-03-01")]))).toEqual([365, "9년", false]);
    expect(brief(calc("2013-01-01", "2022-12-31", [reason("conscription", "2022-01-01", "2023-01-01")]))).toEqual([365, "9년", false]);
  });

  it("10년 경계 — 정확히 11년 중 1년을 빼면 충족, 하루 모자라면 미달", () => {
    const absent = [reason("conscription", "2018-03-01", "2019-03-01")];
    expect(calc("2015-06-02", "2026-05-31", absent).meetsRequirement).toBe(true); // 상속개시일까지 함께 산 날 3,652일 = 소급 10년
    expect(calc("2015-06-03", "2026-05-31", absent).meetsRequirement).toBe(false);
  });

  // 함께 산 날수를 더해 상속개시일에서 거꾸로 센다(사용자 결정 2027-01-01) — 만 연수로 나뉘어도 윤일 때문에 하루 모자랄 수 있다
  it.each([
    ["2년 + 8년(3,652일 · 소급 10년 3,653일)", "2010-01-01", "2012-01-01", "2013-01-01", "2020-12-31", "9년 11개월", false],
    ["3년 + 7년(3,652일 · 소급 10년 3,653일)", "2009-01-01", "2012-01-01", "2014-01-01", "2020-12-31", "9년 11개월", false],
    ["1년 + 9년 — 3,652일", "2012-01-01", "2013-01-01", "2014-01-01", "2022-12-30", "10년", true],
    ["1년 + 9년에서 하루 모자람", "2012-01-01", "2013-01-01", "2014-01-01", "2022-12-29", "9년 11개월", false],
    ["1년 + 9년", "2012-01-01", "2013-01-01", "2014-01-01", "2022-12-31", "10년", true],
  ])("앞뒤 동거기간의 날수를 더한다 — %s", (_t, start, from, to, death, period, met) => {
    const r = calc(start, death, [reason("conscription", from, to)]);
    expect(brief(r).slice(1)).toEqual([period, met]);
  });

  it.each([
    // 함께 산 날 3,651일 / 3,652일 (소급 10년 3,652일)
    ["하루 모자람", "2010-06-15", [["2018-03-12", "2019-04-19"], ["2020-05-11", "2021-06-15"]], "2022-08-24", false],
    ["다음 날 충족", "2010-06-15", [["2018-03-12", "2019-04-19"], ["2020-05-11", "2021-06-15"]], "2022-08-25", true],
    // 1년 192일 + 6년 152일 + 2년 22일 = 9년 366일
    ["충족", "2010-06-15", [["2011-12-24", "2012-02-29"], ["2018-07-30", "2020-09-02"]], "2022-09-23", true],
  ] as const)("떨어져 산 구간이 둘이어도 날수를 더한다 — %s", (_t, start, absences, death, met) => {
    expect(calc(start, death, absences.map(([from, to]) => reason("conscription", from, to))).meetsRequirement).toBe(met);
  });

  it("함께 산 날을 하루씩 센 값과 맞다 — 10년(3,652~3,653일)에서 사흘 넘게 벗어난 판정이 없다", () => {
    const DAY = 86_400_000;
    const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
    const starts = ["2008-02-29", "2010-01-01", "2011-07-31"].map(Date.parse);
    let met = 0;
    let unmet = 0;
    for (const start of starts)
      for (const lead of [59, 366, 1200])
        for (const away of [1, 365, 731])
          for (const gap of [40, 800])
            for (const total of [3640, 3650, 3652, 3654, 3660, 3700]) {
              const a = start + lead * DAY;
              const b = a + away * DAY;
              const c = b + gap * DAY;
              const d = c + 200 * DAY;
              const r = calc(iso(start), iso(d + (total - lead - gap) * DAY), [
                reason("work", iso(c), iso(d)),
                reason("conscription", iso(a), iso(b)),
              ]);
              expect(r.reasonExcludedDays).toBe(away + 200);
              if (total >= 3656) expect(r.meetsRequirement).toBe(true);
              if (total <= 3649) expect(r.meetsRequirement).toBe(false);
              if (r.meetsRequirement) met++;
              else unmet++;
            }
    expect([met > 50, unmet > 50]).toEqual([true, true]);
  });

  it("겹치는 기간은 한 번만 뺀다 — 한 기간을 두 행으로 나눠도 같다", () => {
    const overlapped = [reason("conscription", "2020-01-01", "2022-01-01"), reason("work", "2021-01-01", "2023-01-01")];
    expect(brief(calc("2010-01-01", "2025-01-01", overlapped))).toEqual([1096, "12년", true]);
    const one = calc("2015-04-10", "2026-04-10", [reason("medical", "2019-01-01", "2020-03-01", true)]);
    const two = calc("2015-04-10", "2026-04-10", [reason("medical", "2019-08-01", "2020-03-01", true), reason("medical", "2019-01-01", "2019-08-01", true)]);
    expect(brief(one)).toEqual([425, "9년 10개월", false]);
    expect(brief(two)).toEqual(brief(one));
  });

  it("동거 시작 전 기간은 세지 않는다", () => {
    const r = calc("2015-01-01", "2025-01-01", [reason("work", "2012-01-01", "2014-01-01")]);
    expect(brief(r)).toEqual([0, "10년", true]);
    expect(r.reasonBreakdown[0].clampedDays).toBe(0);
  });

  it("미성년 기간과 겹치는 날은 한 번만 뺀다 — 성년일(2019-01-01) 뒤 731일만", () => {
    const r = calc("2010-01-01", "2025-01-01", [reason("conscription", "2017-01-01", "2021-01-01")], "2000-01-01");
    expect([r.rawYears, r.minorYearsDeducted]).toEqual([6, 9]);
    expect(brief(r)).toEqual([731, "4년", false]);
  });

  it("날짜를 아직 넣지 않은 행은 계산에 넣지 않는다 (입력 중 미리보기)", () => {
    expect(brief(calc("2010-01-01", "2024-01-01", [reason("overseas_grad", "", "")]))).toEqual([0, "14년", true]);
    expect(brief(calc("2010-01-01", "2024-01-01", [reason("conscription", "2012-01-01", "")]))).toEqual([0, "14년", true]);
    expect(brief(calc("2010-01-01", "2024-01-01", [reason("conscription", "", "2014-01-01")]))).toEqual([0, "14년", true]);
  });
});

describe("인정되지 않는 사유 — 단절, 끝난 날부터 다시 센다 (N-13)", () => {
  it("국외 대학원 5년 → 돌아온 2023-01-01부터 3년 5개월", () => {
    const r = calc("2014-06-01", "2026-06-01", [reason("overseas_grad", "2018-01-01", "2023-01-01")]);
    expect(r.restartDate).toBe("2023-01-01");
    expect(r.reasonBreakdown[0]).toMatchObject({ effect: "not_recognized", clampedDays: 1826 });
    expect(brief(r)).toEqual([0, "3년 5개월", false]);
  });

  it("돌아온 뒤 10년이 넘으면 충족 — 단절이면 무조건 0이 아니다", () => {
    const r = calc("2001-01-01", "2026-04-10", [reason("overseas_grad", "2012-08-01", "2015-07-31")]);
    expect(brief(r)).toEqual([0, "10년 8개월", true]);
  });

  it("단절 전의 인정 사유는 빼지 않고, 단절 뒤의 것만 뺀다", () => {
    const r = calc("2005-01-01", "2026-05-31", [
      reason("conscription", "2006-01-01", "2008-01-01"),
      reason("overseas_grad", "2012-01-01", "2013-01-01"),
      reason("work", "2015-01-01", "2021-01-01"),
    ]);
    expect(r.restartDate).toBe("2013-01-01");
    expect(brief(r)).toEqual([2192, "7년 4개월", false]); // 달력으로는 10년 전 단절이지만 근무 기간을 빼면 구간 안이다
  });

  it("상속개시일까지 떨어져 살았으면 0년", () => {
    const r = calc("2000-01-01", "2026-06-01", [reason("overseas_grad", "2025-01-01", "2027-01-01")]);
    expect(brief(r)).toEqual([0, "0년", false]);
  });

  it("동거 시작 전의 국외 취학은 단절이 아니다", () => {
    const r = calc("2010-01-01", "2024-01-01", [reason("overseas_grad", "2007-01-01", "2009-01-01")]);
    expect(r.restartDate).toBeUndefined();
    expect(r.meetsRequirement).toBe(true);
  });
});

describe("요양 — 1년 이상 치료·요양이 필요한 질병인가 (칙 §9의2 3호)", () => {
  // 8개월 × 3회 = 731일. 떨어져 산 한 번이 1년 미만이어도 질병이 요건을 갖추면 그 날수만 뺀다
  const spells = (q?: boolean) => [
    reason("medical", "2016-01-01", "2016-09-01", q),
    reason("medical", "2018-01-01", "2018-09-01", q),
    reason("medical", "2020-01-01", "2020-09-01", q),
  ];
  it("예 → 떨어져 산 날수만 뺀다", () => {
    expect(brief(calc("2014-08-01", "2026-05-31", spells(true)))).toEqual([731, "9년 10개월", false]);
    expect(brief(calc("2014-01-01", "2026-05-31", spells(true)))).toEqual([731, "10년 4개월", true]);
  });
  it("아니오 → 단절. 답하지 않았어도 인정하지 않는다(⑧이 답을 요구한다)", () => {
    for (const q of [false, undefined]) {
      const r = calc("2014-01-01", "2026-06-01", spells(q));
      expect(r.restartDate).toBe("2020-09-01");
      expect(r.meetsRequirement).toBe(false);
    }
  });
});

describe("재건축 기간 전세 — 동거기간에 넣는다 (재산세과-248)", () => {
  it("차감도 단절도 없다", () => {
    const r = calc("2010-01-01", "2021-01-01", [reason("reconstruction_lease", "2016-01-01", "2018-01-01")]);
    expect(brief(r)).toEqual([0, "11년", true]);
    expect(r.hasReconstructionLeaseNote).toBe(true);
    expect(r.reasonBreakdown[0]).toMatchObject({ effect: "included", clampedDays: 731 });
  });
});

describe("사유별 입력을 쓰지 않은 경우", () => {
  it("옛 수동 연수(cohabitExcludedYears)는 연 단위로 뺀다", () => {
    const r = calcCohabitYears("2010-01-01", "2025-01-01", undefined, undefined, 3);
    expect([r.rawYears, r.effectiveYears, r.reasonExcludedYears, r.usedLegacyFallback]).toEqual([15, 12, 3, true]);
    const short = calcCohabitYears("2012-01-01", "2023-01-01", undefined, undefined, 2);
    expect([short.effectiveYears, short.meetsRequirement, short.usedLegacyFallback]).toEqual([9, false, true]);
    // 소수 연수는 개월로 뺀다 — 12년 5개월 − 1년 6개월. 종전에는 「10.5년」으로 적었다
    const half = calcCohabitYears("2014-01-01", "2026-06-01", undefined, undefined, 1.5);
    expect(formatCohabitPeriod(half.effectiveYears, half.effectiveMonths)).toBe("10년 11개월");
  });
  it("빈 배열·수동 연수 0 → 정확히 10년째 되는 날 충족", () => {
    const r = calc("2015-01-01", "2024-12-31", []);
    expect([r.effectiveYears, r.meetsRequirement, r.usedLegacyFallback]).toEqual([10, true, false]);
    expect(calc("2015-01-02", "2024-12-31", []).meetsRequirement).toBe(false);
    expect(calcCohabitYears("2010-01-01", "2023-01-01", undefined, undefined, 0).usedLegacyFallback).toBe(false);
  });
});

/** 나뉜 동거 구간은 날수를 더해 마지막으로 함께 산 날에서 거꾸로 센다(사용자 결정 2027-01-01) */
describe("동거기간 — 날수 합산과 상속개시일까지 이어진 사유", () => {
  const draft = (start: string, end: string): CohabitReason => ({ type: "conscription", startDate: start, endDate: end });

  it("만 연수(2년 + 8년)로 나뉘어도 합계 날수가 10년에 하루 모자라면 미충족", () => {
    const r = calc("2005-01-01", "2016-05-14", [draft("2007-01-01", "2008-05-15")], "1960-01-01");
    expect([r.effectiveYears, r.effectiveMonths, r.meetsRequirement]).toEqual([9, 11, false]);
  });

  it("월 단위로는 9년 11개월이어도 합계 날수가 10년이면 충족", () => {
    const r = calc("2008-01-13", "2019-02-27", [draft("2013-10-13", "2014-11-29")], "1960-01-01");
    expect([r.effectiveYears, r.effectiveMonths, r.meetsRequirement]).toEqual([10, 0, true]);
  });

  it("사유가 상속개시일까지 이어지면 사유가 시작된 날까지만 센다 — 부재 길이에 좌우되지 않는다", () => {
    const short = calc("2014-03-03", "2025-04-06", [draft("2024-03-02", "2025-04-06")]);
    expect([short.effectiveYears, short.effectiveMonths, short.meetsRequirement]).toEqual([9, 11, false]);
    expect(calc("2014-03-03", "2025-04-06", [draft("2024-03-03", "2025-04-06")]).meetsRequirement).toBe(true);
    const twoRows = [draft("2024-03-02", "2024-12-01"), draft("2024-12-01", "2025-04-06")];
    expect(calc("2014-03-03", "2025-04-06", twoRows).meetsRequirement).toBe(false);
  });
});
