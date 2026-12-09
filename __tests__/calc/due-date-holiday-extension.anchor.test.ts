/**
 * 상속·증여 기한 표시와 연부연납 15년 판정 — 국세기본법 §5① 연장 (2026-12-08)
 *
 * - 분납 2개월은 연장 전 납부기한부터 센다(국세청 재일01254-2072, 1990.10.26.) — `FilingDueDates` 값은 그대로.
 *   화면·별지9호에 보이는 날짜만 토요일·일요일·공휴일이면 늘어난 날로 보인다(`displayDueDate`).
 * - §71②2호 15년(법률 제19932호 부칙 제5조 「2024.1.1. 이후 신고기한 내에 연부연납을 신청하는 경우부터」):
 *   달력상 신고기한 2023-12-31(일)이면 2024-01-02에 신청할 수 있어 15년이다.
 */
import { describe, expect, it } from "vitest";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { giftInstallmentMaxYearsFor } from "@/lib/calc/gift-installment";
import { giftInstallmentError } from "@/lib/calc/gift-installment";

describe("displayDueDate — §5① 연장 표시", () => {
  it("DD-1 증여일 2024-12-10 → 분납기한 달력 2025-05-31(토) · 표시 2025-06-02", () => {
    const d = getGiftFilingDueDates("2024-12-10")!;
    expect(d.filing).toBe("2025-03-31");
    expect(d.installment).toBe("2025-05-31"); // 기산은 연장 전 기한 — 값은 바꾸지 않는다
    expect(displayDueDate(d.installment)).toBe(
      "2025-06-02 (2025-05-31이 토요일·일요일·공휴일이라 다음 날, 국세기본법 §5①)",
    );
    expect(displayDueDate(d.filing)).toBe("2025-03-31"); // 월요일 — 그대로
  });

  it("DD-2 국세청 안내 예시 — 신고기한 2021-07-31(토) → 2021-08-02", () => {
    expect(displayDueDate("2021-07-31").startsWith("2021-08-02 ")).toBe(true);
  });
});

describe("증여세 연부연납 15년 — 신청할 수 있는 마지막 날로 판정", () => {
  const base = {
    giftDate: "2023-09-15",
    specialTreatment: "family_business",
    // §71②2호가 15년은 특례 적격(연령 §30의6①·영위 10년)일 때만 — 요건을 갖춘 사례
    startupInvestmentCompleted: false,
    familyBusinessYears: "",
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "65",
    // 증여자 요건(조특법 §30의6① — 부모) 충족 (RO2612 별건 2)
    donor: "father" as const,
    installmentEnabled: true,
    installmentYears: "10",
    installmentPermitDate: "",
    installmentFutureRate: "3.1",
    splitPaymentEnabled: false,
  };

  it("DI-1 증여일 2023-09-15(신고기한 2023-12-31 일) → 15년 · 10년 입력 통과", () => {
    expect(giftInstallmentMaxYearsFor(base, [])).toBe(15);
    expect(giftInstallmentError(base, [])).toBeNull();
  });

  it("DI-2 증여일 2023-08-20(신고기한 2023-11-30 목) → 5년 · 10년 입력 차단", () => {
    const s = { ...base, giftDate: "2023-08-20" };
    expect(giftInstallmentMaxYearsFor(s, [])).toBe(5);
    expect(giftInstallmentError(s, [])).toContain("1~5년");
  });

  it("DI-3 특례 아님 → 신고기한과 무관하게 5년", () => {
    expect(giftInstallmentMaxYearsFor({ ...base, specialTreatment: "none" }, [])).toBe(5);
  });
});
