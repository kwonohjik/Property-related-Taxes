/**
 * 연부취득 화면 — 2년 판정은 연부 매매계약일 기준(비주택 포함) · 인용은 §6 제20호·§10 단서
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Step1 } from "@/components/calc/acquisition/Step1";
import { AcquisitionSidebar } from "@/components/calc/acquisition/AcquisitionSidebar";
import { InstallmentPaymentsSection } from "@/components/calc/acquisition/InstallmentPaymentsSection";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

afterEach(cleanup);

const rows = [
  { id: "1", label: "계약금", paymentDate: "2021-06-01", amount: "100,000,000" },
  { id: "2", label: "잔금", paymentDate: "2023-04-01", amount: "100,000,000" },
];
const form = (propertyType: FormState["propertyType"]): FormState => ({
  ...INITIAL_FORM, propertyType, acquisitionCause: "purchase", acquiredBy: "individual",
  isInstallmentAcquisition: true, installmentContractDate: "2021-03-01", installments: rows,
});

describe("Step1 연부 회차 — 매매계약일부터 2년", () => {
  it.each(["building", "housing"] as const)("%s: 계약 2021-03-01 → 2023-04-01이면 2년 미만 경고 없음", (pt) => {
    const text = render(<Step1 form={form(pt)} set={() => {}} isHousing={pt === "housing"} />).container.textContent ?? "";
    expect(text).not.toContain("2년 미만");
    expect(text).toContain("연부취득 요건 충족");
  });
});

describe("인용 문구", () => {
  it("2년 미만 경고는 §6 제20호 · 계약일(없으면 첫 회차) 기준", () => {
    const text = render(<InstallmentPaymentsSection installments={rows} onChange={() => {}} />).container.textContent ?? "";
    expect(text).toContain("지방세법 §6 제20호");
    expect(text).not.toContain("17호");
    expect(text).toContain("매매계약일(없으면 첫 회차)");
  });
  it("사이드바 취득 방식은 §10 단서", () => {
    const text = render(<AcquisitionSidebar form={form("building")} currentStep={1} onStepClick={() => {}} />).container.textContent ?? "";
    expect(text).toContain("연부취득 (지방세법 §10 단서)");
    expect(text).not.toContain("§10의3");
  });
});
