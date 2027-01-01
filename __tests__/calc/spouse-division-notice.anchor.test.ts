/** 배우자상속재산분할기한 안내 날짜(§19②) — 말일 휴일 연장과 기산점 확인 필요 */
import { describe, it, expect } from "vitest";
import { spouseDivisionNotice } from "@/lib/calc/inheritance-gift-filing-deadline";

describe("spouseDivisionNotice", () => {
  it("말일이 토요일이면 다음 날, 신고기한 연장과 결과가 같으면 기산점 안내 없음", () => {
    expect(spouseDivisionNotice("2026-10-31")).toMatchObject({
      deadline: "2027-08-02",
      calendarDeadline: "2027-07-31",
      extendedFiling: "2026-11-02",
      laterDeadline: undefined,
    });
  });

  it("연장된 신고기한에서 세면 날짜가 다르면 함께 알린다", () => {
    expect(spouseDivisionNotice("2027-02-28")).toMatchObject({
      deadline: "2027-11-30",
      extendedFiling: "2027-03-02",
      laterDeadline: "2027-12-02",
    });
  });

  it("평일이면 덧붙이는 것이 없고, 신고기한이 없으면 안내도 없다", () => {
    const d = spouseDivisionNotice("2025-09-30")!;
    expect([d.deadline, d.calendarDeadline, d.extendedFiling, d.laterDeadline]).toEqual(["2026-06-30", undefined, undefined, undefined]);
    expect(spouseDivisionNotice(undefined)).toBeUndefined();
  });
});
