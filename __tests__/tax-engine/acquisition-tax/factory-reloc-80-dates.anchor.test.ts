/**
 * 공장 지방 이전 감면 규칙 §8② 날짜 요건(D-8a · Q-5) 경계 anchor
 * 1호 취득 ≤ 이전지 사업 시작일 · 2호 조업 6개월(임차 2년) · 3호 철거·폐쇄 6개월(시운전 제외) · 4호 토지 착공/건축물 사업 시작 6개월(정당한 사유)
 * 취득일은 매매 잔금일 2026-12-15(`fr()` 기준 사업 시작 2027-01-10). 만료일은 초일 불산입(민법 §157·§160).
 */
import { describe, it, expect } from "vitest";
import { bought, fr } from "./business-fixtures";

const land = (x: object) => bought("land", 500_000_000, fr(x)).factoryRelocDetail;
const building = (x: object) => bought("building", 500_000_000, fr(x)).factoryRelocDetail;

describe("1호 — 취득 ≤ 이전지 사업 시작일", () => {
  it("같은 날은 충족(확인 필요 고지) · 하루 전 사업 시작은 불성립", () => {
    const same = building({ factoryRelocNewBusinessStartDate: "2026-12-15" });
    expect(same?.isEligible).toBe(true);
    expect(same?.warnings.join(" ")).toContain("같은 날");
    const late = building({ factoryRelocNewBusinessStartDate: "2026-12-14" });
    expect(late?.isEligible).toBe(false);
    expect(late?.ineligibleReasons.join(" ")).toContain("1호");
  });
});

describe("2호 — 대도시 공장 6개월(임차 2년) 이상 계속 조업", () => {
  it("조업 시작 2026-01-01 → 6개월 만료일 2026-07-01 — 중단일 당일 성립(두 해석 모두 충족 · 고지 없음) · 전날 불성립(초일 산입이면 충족 — 확인 필요 고지 · AF-10)", () => {
    const at = (stop: string) => land({ factoryRelocOldOperationStartDate: "2026-01-01", factoryRelocOldOperationStopDate: stop });
    expect(at("2026-07-01")?.isEligible).toBe(true);
    expect(at("2026-07-01")?.warnings.join(" ")).not.toContain("초일");
    expect(at("2026-06-30")?.isEligible).toBe(false);
    expect(at("2026-06-30")?.warnings.join(" ")).toContain("초일");
    expect(at("2026-07-02")?.isEligible).toBe(true);
  });
  it("임차 공장은 2년 — 시작 2024-01-01 → 만료일 2026-01-01", () => {
    const at = (stop: string) => land({ factoryRelocOldLeased: "yes", factoryRelocOldOperationStartDate: "2024-01-01", factoryRelocOldOperationStopDate: stop });
    expect(at("2026-01-01")?.isEligible).toBe(true);
    expect(at("2025-12-31")?.isEligible).toBe(false);
    // 자기 공장이면 같은 날짜가 6개월을 넘어 성립
    expect(land({ factoryRelocOldLeased: "no", factoryRelocOldOperationStartDate: "2024-01-01", factoryRelocOldOperationStopDate: "2025-12-31" })?.isEligible).toBe(true);
  });
  it("중단일이 시작일 전이면 불성립 · 임차 여부 미응답은 입력 필요", () => {
    expect(land({ factoryRelocOldOperationStartDate: "2026-01-01", factoryRelocOldOperationStopDate: "2025-12-31" })?.isEligible).toBe(false);
    expect(land({ factoryRelocOldLeased: "" })?.ineligibleReasons.join(" ")).toContain("입력 필요");
  });
});

describe("3호 — 사업 시작일부터 6개월(시운전 제외) 안 철거·폐쇄", () => {
  it("사업 시작 2027-01-10 → 기한 2027-07-10 — 당일 성립(경계 고지) · 다음날 불성립", () => {
    expect(land({ factoryRelocOldClosedDate: "2027-07-10" })?.isEligible).toBe(true);
    expect(land({ factoryRelocOldClosedDate: "2027-07-10" })?.warnings.join(" ")).toContain("경계");
    expect(land({ factoryRelocOldClosedDate: "2027-07-11" })?.isEligible).toBe(false);
  });
  it("시운전 20일이면 시작일을 20일 늦춰 기한 2027-07-30", () => {
    expect(land({ factoryRelocTrialRunDays: 20, factoryRelocOldClosedDate: "2027-07-30" })?.isEligible).toBe(true);
    expect(land({ factoryRelocTrialRunDays: 20, factoryRelocOldClosedDate: "2027-07-31" })?.isEligible).toBe(false);
    expect(land({ factoryRelocTrialRunDays: 0, factoryRelocOldClosedDate: "2027-07-30" })?.isEligible).toBe(false);
  });
  it("시운전 일수는 0 이상 정수 · 미입력은 0일", () => {
    expect(land({ factoryRelocTrialRunDays: -1 })?.isEligible).toBe(false);
    expect(land({ factoryRelocTrialRunDays: 1.5 })?.isEligible).toBe(false);
    expect(land({ factoryRelocTrialRunDays: undefined })?.isEligible).toBe(true);
  });
});

describe("4호 — 토지는 취득일부터 6개월 안 착공 · 건축물은 6개월 안 사업 시작 · 정당한 사유", () => {
  it("토지 취득 2026-12-15 → 기한 2027-06-15 — 착공 당일 성립 · 다음날 불성립", () => {
    expect(land({ factoryRelocConstructionStartDate: "2027-06-15" })?.isEligible).toBe(true);
    const late = land({ factoryRelocConstructionStartDate: "2027-06-16" });
    expect(late?.isEligible).toBe(false);
    expect(late?.ineligibleReasons.join(" ")).toContain("4호");
  });
  it("토지는 착공일 미입력 → 입력 필요 · 정당한 사유가 있으면 기한 면제 + 확인 필요 고지", () => {
    expect(land({ factoryRelocConstructionStartDate: undefined })?.ineligibleReasons.join(" ")).toContain("입력 필요");
    const cause = land({ factoryRelocConstructionStartDate: undefined, factoryRelocJustCause: true });
    expect(cause?.isEligible).toBe(true);
    expect(cause?.warnings.join(" ")).toContain("정당한 사유");
    expect(land({ factoryRelocConstructionStartDate: "2028-01-01", factoryRelocJustCause: true })?.isEligible).toBe(true);
  });
  it("건축물은 사업 시작일이 취득일부터 6개월 안 — 2027-06-15 성립 · 2027-06-16 불성립(착공일 불필요)", () => {
    const okRes = building({ factoryRelocNewBusinessStartDate: "2027-06-15", factoryRelocConstructionStartDate: undefined });
    expect(okRes?.isEligible).toBe(true);
    expect(building({ factoryRelocNewBusinessStartDate: "2027-06-16", factoryRelocOldClosedDate: "2027-09-01" })?.isEligible).toBe(false);
    expect(building({ factoryRelocNewBusinessStartDate: "2027-06-16", factoryRelocOldClosedDate: "2027-09-01", factoryRelocJustCause: true })?.isEligible).toBe(true);
  });
});

describe("날짜 입력 검증", () => {
  it("필수 날짜 미입력 · 달력에 없는 날짜는 불성립", () => {
    for (const k of ["factoryRelocOldOperationStartDate", "factoryRelocOldOperationStopDate", "factoryRelocNewBusinessStartDate", "factoryRelocOldClosedDate"]) {
      expect(land({ [k]: undefined })?.isEligible).toBe(false);
      expect(land({ [k]: "2026-02-30" })?.isEligible).toBe(false);
    }
  });
  it("예정일(취득일 뒤)로 판정하면 예정일 기준 고지", () => {
    expect(land({})?.warnings.join(" ")).toContain("예정일 기준");
  });
});
