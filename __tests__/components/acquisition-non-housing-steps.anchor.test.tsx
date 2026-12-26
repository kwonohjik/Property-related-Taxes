/**
 * 취득세 — 주택이 아닌 물건에는 주택용 단계·칸·안내·빈 출력 항목을 보이지 않는다.
 * 3단계에 남는 것: 임대사업자 분양 감면의 수도권(§31의3②) · 배우자·직계 부담부증여의 관계(§7⑪).
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionSidebar } from "@/components/calc/acquisition/AcquisitionSidebar";
import { Step3 } from "@/components/calc/acquisition/Step3";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const form = (o: Partial<FormState>): FormState => ({ ...INITIAL_FORM, propertyType: "vessel", acquisitionCause: "purchase", ...o });

const sidebar = (o: Partial<FormState>) =>
  render(<AcquisitionSidebar form={form(o)} currentStep={0} onStepClick={() => {}} />).container.textContent ?? "";

const step3 = (o: Partial<FormState>) => {
  const f = form(o);
  return render(
    <Step3 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual isCorporation={false}
      isGiftLike={["gift", "burdened_gift", "donation"].includes(f.acquisitionCause)} />,
  ).container.textContent ?? "";
};

const resultText = (o: Partial<AcquisitionTaxInput>) => {
  const result = calcAcquisitionTax({
    propertyType: "vessel", nonRealtyKind: "vessel_other", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 600_000_000, balancePaymentDate: "2026-07-01", ...o,
  });
  return render(<AcquisitionTaxResultView result={result} />).container.textContent ?? "";
};

describe("단계 표시", () => {
  it("선박 매매 — 「주택 현황」·「중과 분기」가 없다", () => {
    const t = sidebar({});
    for (const s of ["주택 현황", "중과 분기", "지역·관계"]) expect(t).not.toContain(s);
    for (const s of ["취득 정보", "물건 상세", "법인·특수", "감면 확인"]) expect(t).toContain(s);
  });
  it.each([
    ["건축물 매매", { propertyType: "building" }],
    ["선박 부담부증여", { acquisitionCause: "burdened_gift" }],
  ] as [string, Partial<FormState>][])("%s — 물을 것이 있으면 「지역·관계」", (_, o) => {
    const t = sidebar(o);
    expect(t).toContain("지역·관계");
    expect(t).not.toContain("주택 현황");
  });
  it("주택은 그대로", () => {
    const t = sidebar({ propertyType: "housing" });
    for (const s of ["주택 현황", "중과 분기"]) expect(t).toContain(s);
  });
});

describe("3단계 칸", () => {
  it("건축물 매매 — 수도권만", () => {
    const t = step3({ propertyType: "building" });
    expect(t).toContain("수도권 소재");
    for (const s of ["조정대상지역", "1억 / 비수도권", "다주택", "수증자 관점"]) expect(t).not.toContain(s);
  });
  it("선박 부담부증여 — 증여자 관계만", () => {
    const t = step3({ acquisitionCause: "burdened_gift" });
    expect(t).toContain("수증자 관점 — 증여자의 신분");
    for (const s of ["조정대상지역", "수도권 소재", "중과 배제", "1세대 1주택", "가목"]) expect(t).not.toContain(s);
  });
});

describe("결과 화면", () => {
  it("선박 — 내용 없는 「감면·배제 가능성」 출력 항목이 없다", () => {
    expect(resultText({})).not.toContain("감면·배제 가능성");
  });
  it("고급선박 증여 — 주택 중과 단서를 확인하라고 안내하지 않는다", () => {
    expect(resultText({ acquisitionCause: "gift", isLuxuryProperty: true, luxuryType: "luxury_vessel" })).not.toContain("무상취득 중과 배제 단서");
  });
  it("주택 6억~9억 — 선형보간이 있으면 출력 항목이 남는다", () => {
    expect(resultText({ propertyType: "housing", nonRealtyKind: undefined, reportedPrice: 700_000_000, areaSqm: 84, houseCountAfter: 1 }))
      .toContain("감면·배제 가능성");
  });
});
