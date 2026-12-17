/**
 * 취득일 칸이 비었을 때 §73·§74 화면의 판정일 = 엔진 `acquisition-timing.ts` 의 오늘(UTC 날짜)
 * KST 00~09시(UTC 전날)에 로컬 날짜를 쓰면 화면·엔진이 하루 어긋난다 — 가짜 타이머 + TZ=Asia/Seoul 로 재현
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { replacementFieldFlags } from "@/lib/calc/acquisition-replacement-fields";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";

const form: FormState = {
  ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  balancePaymentDate: "", registrationDate: "", contractDate: "",
};

describe("빈 취득일 — 화면과 엔진이 같은 날(UTC)을 쓴다", () => {
  const prevTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "Asia/Seoul";
    // 2025-06-09 16:00Z = KST 2025-06-10 01:00
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-09T16:00:00Z"));
  });
  afterAll(() => {
    vi.useRealTimers();
    if (prevTz === undefined) delete process.env.TZ; else process.env.TZ = prevTz;
  });
  it("전제 — 이 시각에 로컬 날짜는 06-10, UTC 날짜는 06-09", () => {
    expect(new Date().getDate()).toBe(10);
    expect(new Date().toISOString().slice(0, 10)).toBe("2025-06-09");
  });
  it("엔진 취득일(날짜 칸 전부 빔) = 2025-06-09", () => {
    expect(determineAcquisitionTiming({ acquisitionCause: "purchase" }).acquisitionDate).toBe("2025-06-09");
  });
  it("§73 화면 판정일 = 엔진", () => {
    expect(replacementFieldFlags(form).acquisitionDate).toBe("2025-06-09");
  });
  it("§74 화면 판정일 = 엔진", () => {
    expect(urbanRedevFieldFlags(form).acquisitionDate).toBe("2025-06-09");
  });
});
