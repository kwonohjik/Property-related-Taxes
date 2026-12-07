/**
 * ⑧ 증여세 연부연납 입력 검증 — 화면 선택지(기간 상한)와 같은 술어 (상증법 §71②2호·§70② 단서)
 */
import { describe, it, expect } from "vitest";
import {
  giftInstallmentError,
  giftInstallmentFilingDeadline,
  giftInstallmentMaxYearsFor,
  type GiftInstallmentSlice,
} from "@/lib/calc/gift-installment";

const base: GiftInstallmentSlice = {
  giftDate: "2025-04-10",
  statutoryDeadline: "",
  specialTreatment: "",
  installmentEnabled: true,
  installmentYears: "5",
  installmentPermitDate: "",
  installmentFutureRate: "3.1",
  splitPaymentEnabled: false,
};

describe("신고기한·기간 상한", () => {
  it("GV-1 신고기한 = 증여일 말일 + 3개월, §68① 단서 기한이 있으면 그 기한", () => {
    expect(giftInstallmentFilingDeadline({ ...base, giftDate: "2025-03-10" })).toBe("2025-06-30");
    // 30일로 끝나는 달 — 말일 다음날부터 3개월 = 7/31 (민법 §157·§160①)
    expect(giftInstallmentFilingDeadline(base)).toBe("2025-07-31");
    expect(giftInstallmentFilingDeadline({ ...base, statutoryDeadline: "2025-09-30" })).toBe("2025-09-30");
  });

  it("GV-2 상한 — 일반 5년 · §30의6 특례 15년(신고기한 2024.1.1. 이후) · 그 전 특례 5년", () => {
    expect(giftInstallmentMaxYearsFor(base)).toBe(5);
    expect(giftInstallmentMaxYearsFor({ ...base, specialTreatment: "family_business" })).toBe(15);
    expect(giftInstallmentMaxYearsFor({ ...base, specialTreatment: "startup" })).toBe(5);
    expect(
      giftInstallmentMaxYearsFor({ ...base, giftDate: "2023-08-10", specialTreatment: "family_business" }),
    ).toBe(5);
  });
});

describe("giftInstallmentError", () => {
  it("GV-3 정상 입력 · 미신청은 통과", () => {
    expect(giftInstallmentError(base)).toBeNull();
    expect(giftInstallmentError({ ...base, installmentEnabled: false, installmentYears: "99" })).toBeNull();
  });

  it("GV-4 상한 초과 기간 차단 (특례 아님 6년 / 특례 15년 통과)", () => {
    expect(giftInstallmentError({ ...base, installmentYears: "6" })).toContain("1~5년");
    expect(
      giftInstallmentError({ ...base, specialTreatment: "family_business", installmentYears: "15" }),
    ).toBeNull();
  });

  it("GV-5 허가일 — 실제 날짜·증여일 이후", () => {
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-02-30" })).toContain("올바른 날짜");
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-04-10" })).toContain("증여일 이후");
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-09-30" })).toBeNull();
  });

  it("GV-6 분납과 동시 신청 차단 (§70② 단서)", () => {
    expect(giftInstallmentError({ ...base, splitPaymentEnabled: true })).toContain("동시에 신청할 수 없습니다");
  });

  it("GV-7 미래 가산율 음수·빈 값 차단", () => {
    expect(giftInstallmentError({ ...base, installmentFutureRate: "-1" })).toContain("가산율");
    expect(giftInstallmentError({ ...base, installmentFutureRate: "" })).toContain("가산율");
  });
});
