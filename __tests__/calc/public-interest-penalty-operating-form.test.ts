import { describe, it, expect } from "vitest";
import { INITIAL_OPERATING_FORM, getOperatingMissing, toOperatingInput, type OperatingForm } from "@/app/calc/public-interest-penalty/operating-income-form";

const y = (startDate: string, income = "100", used = "0") => ({ startDate, income, used });
const five: OperatingForm = {
  current: y("2025-01-01"),
  useFiveYear: true,
  prior: [y("2024-01-01"), y("2023-01-01"), y("2022-01-01"), y("2021-01-01")],
};

describe("§78⑨1호 운용소득 폼 — 검증·변환", () => {
  it("초기 상태는 세 칸 모두 미입력", () => {
    expect(getOperatingMissing(INITIAL_OPERATING_FORM)).toHaveLength(3);
  });

  it("0은 유효, 「-」 단독은 미입력", () => {
    expect(getOperatingMissing(five)).toEqual([]);
    expect(getOperatingMissing({ ...five, current: y("2025-01-01", "-") })).toEqual(["해당 사업연도: 운용소득을 입력하세요"]);
  });

  it("개시일 순서 역전·지원 범위 밖을 막는다", () => {
    const swapped = { ...five, prior: [five.prior[1], five.prior[0], five.prior[2], five.prior[3]] };
    expect(getOperatingMissing(swapped).some((m) => m.startsWith("2년 전: 개시일"))).toBe(true);
    expect(getOperatingMissing({ ...five, current: y("2006-01-01"), useFiveYear: true }).some((m) => m.includes("2007.1.1."))).toBe(true);
    expect(getOperatingMissing({ ...INITIAL_OPERATING_FORM, current: y("2000-12-31") })).toHaveLength(1);
  });

  it("화면 순서(1년 전 → 4년 전)를 엔진 순서(오래된 → 직전)로 뒤집는다", () => {
    const input = toOperatingInput(five);
    if (!input.fiveYearAverage.applies) throw new Error("applies");
    expect(input.fiveYearAverage.priorYears.map((x) => x.incomeYearStart)).toEqual(["2021-01-01", "2022-01-01", "2023-01-01", "2024-01-01"]);
  });

  it("토글을 끄면 직전 연도를 보내지 않고, 음수 운용소득은 부호를 유지한다", () => {
    const input = toOperatingInput({ ...five, useFiveYear: false, current: y("2025-01-01", "-100") });
    expect(input.fiveYearAverage).toEqual({ applies: false });
    expect(input.income).toBe(-100);
  });
});
