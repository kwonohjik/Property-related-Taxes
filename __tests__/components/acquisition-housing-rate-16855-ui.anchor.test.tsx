/**
 * PR-3 화면 anchor — ⑤ 「공동주택 분양계약」 칸 노출 조건 · ⑥ 사이드바 추정 세율 연혁
 * (계획: docs/00-pm/acquisition-pre-17473-era.plan.md PR-3)
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SaleContractTransitionBlock } from "@/components/calc/acquisition/SaleContractTransitionBlock";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: "800,000,000",
  isRegulatedArea: false,
  houseCountAfter: "1",
  ...over,
});

const blockText = (f: FormState) => {
  const { container } = render(<SaleContractTransitionBlock form={f} set={() => {}} />);
  return container.textContent ?? "";
};

describe("⑤ 공동주택 분양계약 칸", () => {
  it("매매계약일 2019-12-01 → 보인다", () => {
    expect(blockText(form({ saleContractDate: "2019-12-01" }))).toContain("법률 제16855호 제14조");
  });
  it("매매계약일 2020-01-01 · 비어 있음 → 안 보인다", () => {
    expect(blockText(form({ saleContractDate: "2020-01-01" }))).not.toContain("법률 제16855호 제14조");
    expect(blockText(form({ saleContractDate: "" }))).not.toContain("법률 제16855호 제14조");
  });
});

describe("⑥ 사이드바 추정 — §11①8호 연혁", () => {
  it("8억 잔금 2019-06-01 → 2%", () => {
    const s = computeAcquisitionSummary(form({ balancePaymentDate: "2019-06-01" }));
    expect(s.estimatedBaseRate).toContain("2%");
    expect(s.estimatedBaseRate).not.toContain("선형보간");
  });
  it("부담부증여 8억 · 계약일 2019-06-01 → 2%(리뷰 F-1 회귀)", () => {
    const s = computeAcquisitionSummary(
      form({ acquisitionCause: "burdened_gift", reportedPrice: "", marketValue: "800,000,000", encumbrance: "200,000,000", contractDate: "2019-06-01" })
    );
    expect(s.estimatedBaseRate).toContain("2%");
    expect(s.estimatedBaseRate).not.toContain("선형보간");
  });
  it("8억 잔금 2021-06-01 → 선형보간", () => {
    expect(computeAcquisitionSummary(form({ balancePaymentDate: "2021-06-01" })).estimatedBaseRate).toContain("선형보간");
  });
  it("부칙 제14조 — 계약 2019-12-01 · 분양 ON · 잔금 2022-06-01 → 2%", () => {
    const s = computeAcquisitionSummary(
      form({ saleContractDate: "2019-12-01", isApartmentPresaleContract: true, balancePaymentDate: "2022-06-01" })
    );
    expect(s.estimatedBaseRate).toContain("2%");
  });
});
