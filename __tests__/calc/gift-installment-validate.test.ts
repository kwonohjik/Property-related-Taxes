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
  // 가업승계를 고른 사례에서 특례 요건(연령 §30의6①·영위 10년)을 갖춘 사실 — §71②2호가 15년은 적격일 때만
  startupInvestmentCompleted: false,
  familyBusinessYears: "",
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  // 증여자 요건(조특법 §30의6① — 부모) 충족 (RO2612 별건 2)
  donor: "father",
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
    expect(giftInstallmentMaxYearsFor(base, [])).toBe(5);
    expect(giftInstallmentMaxYearsFor({ ...base, specialTreatment: "family_business" }, [])).toBe(15);
    expect(giftInstallmentMaxYearsFor({ ...base, specialTreatment: "startup" }, [])).toBe(5);
    expect(
      giftInstallmentMaxYearsFor({ ...base, giftDate: "2023-08-10", specialTreatment: "family_business" }, []),
    ).toBe(5);
  });
});

describe("§71②2호가 15년 — 「§30의6에 따른 과세특례를 적용받은 증여재산」(적격일 때만, RO2612 확인 필요 4)", () => {
  const FB = { ...base, specialTreatment: "family_business" };
  it("GV-2a 연령 미충족(수증자 17세)·미입력·영위 10년 미만 → 일반 증여세 폴백이라 5년", () => {
    expect(giftInstallmentMaxYearsFor(FB, [])).toBe(15);
    expect(giftInstallmentMaxYearsFor({ ...FB, specialTreatmentDoneeAge: "17" }, [])).toBe(5);
    expect(giftInstallmentMaxYearsFor({ ...FB, specialTreatmentDonorAge: "59" }, [])).toBe(5);
    expect(giftInstallmentMaxYearsFor({ ...FB, specialTreatmentDoneeAge: "", specialTreatmentDonorAge: "" }, [])).toBe(5);
    expect(giftInstallmentMaxYearsFor({ ...FB, familyBusinessYears: "5" }, [])).toBe(5);
    expect(giftInstallmentError({ ...FB, specialTreatmentDoneeAge: "17", installmentYears: "15" }, [])).toContain("1~5년");
  });

  it("GV-2b 수증자 나이는 주민등록번호(증여일 기준 만 나이)가 우선 — 직접 입력 30세여도 주민번호로 17세면 5년", () => {
    // 2008-01-01생(3 = 2000년대 남) → 2025-04-10 만 17세
    expect(giftInstallmentMaxYearsFor({ ...FB, doneeResidentNumber: "080101-3" }, [])).toBe(5);
    // 1990-01-01생 → 만 35세
    expect(giftInstallmentMaxYearsFor({ ...FB, doneeResidentNumber: "900101-1", specialTreatmentDoneeAge: "" }, [])).toBe(15);
  });
});

describe("giftInstallmentError", () => {
  it("GV-3 정상 입력 · 미신청은 통과", () => {
    expect(giftInstallmentError(base, [])).toBeNull();
    expect(giftInstallmentError({ ...base, installmentEnabled: false, installmentYears: "99" }, [])).toBeNull();
  });

  it("GV-4 상한 초과 기간 차단 (특례 아님 6년 / 특례 15년 통과)", () => {
    expect(giftInstallmentError({ ...base, installmentYears: "6" }, [])).toContain("1~5년");
    expect(
      giftInstallmentError({ ...base, specialTreatment: "family_business", installmentYears: "15" }, []),
    ).toBeNull();
  });

  it("GV-5 허가일 — 실제 날짜·증여일 이후", () => {
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-02-30" }, [])).toContain("올바른 날짜");
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-04-10" }, [])).toContain("증여일 이후");
    expect(giftInstallmentError({ ...base, installmentPermitDate: "2025-09-30" }, [])).toBeNull();
  });

  it("GV-6 분납과 동시 신청 차단 (§70② 단서)", () => {
    expect(giftInstallmentError({ ...base, splitPaymentEnabled: true }, [])).toContain("동시에 신청할 수 없습니다");
  });

  it("GV-7 미래 가산율 음수·빈 값 차단", () => {
    expect(giftInstallmentError({ ...base, installmentFutureRate: "-1" }, [])).toContain("가산율");
    expect(giftInstallmentError({ ...base, installmentFutureRate: "" }, [])).toContain("가산율");
  });
});
