/**
 * ⑤ 증여세 과세특례 연령 요건 입력(조특법 §30의5①·§30의6①) — RO2612 확인 필요 4 단계 3
 *
 * - 수증자 주민등록번호 있음 → 증여일 현재 만 나이 자동 표시(숫자 칸 없음) / 없음 → 숫자 칸
 * - 「혼인한 거주자」 토글: 2008.1.1. 전 창업자금 + 수증자 30세 미만(또는 나이 미상)만
 * - 사전증여 행: 2008.1.1. 전 창업자금 행에만 그 시행본 요건 안내 1줄(입력 칸 없음)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { INITIAL_FORM, type FormState } from "@/components/calc/gift-tax-form-shared";
import { priorSpecialTreatmentAgeNotice } from "@/lib/calc/special-treatment-era-rule";

afterEach(cleanup);

function renderChecklist(overrides: Partial<FormState>) {
  const form: FormState = {
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    specialTreatment: "startup",
    ...overrides,
  };
  const set = vi.fn();
  return { form, set, ...render(<GiftCreditChecklist form={form} set={set} />) };
}

describe("⑤ 특례 연령 입력 — 수증자 나이 출처(주민등록번호 우선)", () => {
  it("주민등록번호 있음 → 자동 만 나이 표시, 수증자 숫자 칸 없음 (1995-01-16생 · 2025-01-15 → 29세)", () => {
    renderChecklist({ doneeResidentNumber: "950116-1" });
    expect(screen.getByTestId("gift-special-donee-age-auto").textContent).toContain("29세");
    expect(screen.queryByTestId("gift-special-donee-age")).toBeNull();
    expect(screen.getByTestId("gift-special-donor-age")).toBeTruthy();
  });

  it("주민등록번호 없음 → 수증자·증여자 숫자 칸, 입력은 set으로 올라간다", () => {
    const { set } = renderChecklist({ doneeResidentNumber: "" });
    expect(screen.queryByTestId("gift-special-donee-age-auto")).toBeNull();
    fireEvent.change(screen.getByTestId("gift-special-donee-age"), { target: { value: "31" } });
    expect(set).toHaveBeenCalledWith({ specialTreatmentDoneeAge: "31" });
    fireEvent.change(screen.getByTestId("gift-special-donor-age"), { target: { value: "66" } });
    expect(set).toHaveBeenCalledWith({ specialTreatmentDonorAge: "66" });
  });

  it("옛 이력(키 없음 — undefined)도 빈 칸으로 그린다", () => {
    renderChecklist({ specialTreatmentDoneeAge: undefined, specialTreatmentDonorAge: undefined, specialTreatmentDoneeMarried: undefined });
    expect((screen.getByTestId("gift-special-donee-age") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("gift-special-donor-age") as HTMLInputElement).value).toBe("");
  });

  it("특례 미선택·신설 전 증여일이면 연령 칸 없음", () => {
    renderChecklist({ specialTreatment: "", exemptionItems: [] });
    expect(screen.queryByTestId("gift-special-age-fields")).toBeNull();
    cleanup();
    renderChecklist({ specialTreatment: "family_business", giftDate: "2007-06-01" });
    expect(screen.queryByTestId("gift-special-age-fields")).toBeNull();
  });
});

describe("⑤ 「혼인한 거주자」 토글 노출 조건 (구 조특법 §30의5① 2006~2007 시행본)", () => {
  it("2007 창업 + 나이 미상 → 노출", () => {
    renderChecklist({ giftDate: "2007-06-01" });
    expect(screen.getByTestId("gift-special-donee-married")).toBeTruthy();
    expect(screen.getByTestId("gift-special-age-fields").textContent).toContain("구 조특법 §30의5①");
  });

  it("2007 창업 + 17세(30세 미만) → 노출 — 18세 하한 없음(「30세 이상이거나 혼인한 거주자」)", () => {
    renderChecklist({ giftDate: "2007-06-01", specialTreatmentDoneeAge: "17" });
    expect(screen.getByTestId("gift-special-donee-married")).toBeTruthy();
  });

  it("2007 창업 + 30세 → 미노출", () => {
    renderChecklist({ giftDate: "2007-06-01", specialTreatmentDoneeAge: "30" });
    expect(screen.queryByTestId("gift-special-donee-married")).toBeNull();
  });

  it("2007 창업 + 주민등록번호로 25세 → 노출(자동 나이로 판정)", () => {
    renderChecklist({ giftDate: "2007-06-01", doneeResidentNumber: "820101-1", specialTreatmentDoneeAge: "40" });
    expect(screen.getByTestId("gift-special-donee-age-auto").textContent).toContain("25세");
    expect(screen.getByTestId("gift-special-donee-married")).toBeTruthy();
  });

  it("2008.1.1. 창업·2025 가업 → 미노출", () => {
    renderChecklist({ giftDate: "2008-01-01", specialTreatmentDoneeAge: "25" });
    expect(screen.queryByTestId("gift-special-donee-married")).toBeNull();
    cleanup();
    renderChecklist({ specialTreatment: "family_business", specialTreatmentDoneeAge: "17" });
    expect(screen.queryByTestId("gift-special-donee-married")).toBeNull();
  });
});

describe("⑤ 사전증여 특례 행 — 2008.1.1. 전 창업 행에만 연령 요건 안내", () => {
  it("2007 창업 행 → 안내, 2008 창업·가업·일반·신설 전 → 없음", () => {
    expect(priorSpecialTreatmentAgeNotice({ giftDate: "2007-06-01", specialTreatmentType: "startup" })).toContain(
      "수증자 만 30세 이상이거나 혼인한 거주자, 부모 만 65세 이상",
    );
    expect(priorSpecialTreatmentAgeNotice({ giftDate: "2008-01-01", specialTreatmentType: "startup" })).toBeNull();
    expect(priorSpecialTreatmentAgeNotice({ giftDate: "2012-01-01", specialTreatmentType: "family_business" })).toBeNull();
    expect(priorSpecialTreatmentAgeNotice({ giftDate: "2007-06-01" })).toBeNull();
    expect(priorSpecialTreatmentAgeNotice({ giftDate: "2005-06-01", specialTreatmentType: "startup" })).toBeNull();
  });
});
