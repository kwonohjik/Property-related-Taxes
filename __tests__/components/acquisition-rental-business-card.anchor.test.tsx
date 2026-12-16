/**
 * ⑤ Step5 민간임대사업자 카드 · ⑦ 결과 카드 — 노출 · 선택지 · 연혁 disabled (계획 §7)
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { RentalReductionDetailCard } from "@/components/calc/results/acquisition/RentalReductionDetailCard";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "200000000", balancePaymentDate: "2025-06-10", areaSqm: "50",
  isPrivateRentalReduction: true,
  ...over,
});

const step5 = (f: FormState) =>
  render(<Step5 form={f} set={() => {}} isHousing={f.propertyType === "housing"} isIndividual isGiftLike={false} />).container;

const radio = (c: HTMLElement, name: string, value: string) =>
  c.querySelector<HTMLInputElement>(`input[type="radio"][name="${name}"][value="${value}"]`);

describe("⑤ 카드 노출", () => {
  it("분양 오피스텔 → 카드 + 대상 구분(오피스텔·기숙사) + 최초 취득 확인", () => {
    const c = step5(form({}));
    expect(c.textContent).toContain("민간임대사업자 취득세 감면 신청");
    expect(radio(c, "rentalUnitKind", "officetel")).not.toBeNull();
    expect(radio(c, "rentalUnitKind", "dormitory")).not.toBeNull();
    expect(radio(c, "rentalUnitKind", "apartment")).toBeNull();
    expect(c.textContent).toContain("최초로 유상거래");
  });
  it("증여 선택 시 카드 미노출", () => {
    const c = step5(form({ acquisitionCause: "gift", contractDate: "2025-06-10" }));
    expect(c.textContent).not.toContain("민간임대사업자 취득세 감면 신청");
  });
  it("토글 OFF 면 안쪽 칸을 펼치지 않는다", () => {
    const c = step5(form({ isPrivateRentalReduction: false }));
    expect(c.textContent).toContain("민간임대사업자 취득세 감면 신청");
    expect(radio(c, "rentalRegistrationType", "long_general")).toBeNull();
  });
  it("2022.1.1. 이후 취득 — 단기 유형 disabled · 합산 칸 노출 · 2021 취득은 활성·합산 칸 없음", () => {
    const c = step5(form({}));
    expect(radio(c, "rentalRegistrationType", "short_term")?.disabled).toBe(true);
    expect(radio(c, "rentalRegistrationType", "long_general")?.disabled).toBe(false);
    expect(c.textContent).toContain("1년 이내 동일 소유자");
    cleanup();
    const old = step5(form({ balancePaymentDate: "2021-06-10" }));
    expect(radio(old, "rentalRegistrationType", "short_term")?.disabled).toBe(false);
    expect(old.textContent).not.toContain("1년 이내 동일 소유자");
  });
  it("연혁 — 2025 전 임대형기숙사 · 2012.4.27. 전 오피스텔 disabled", () => {
    const c = step5(form({ balancePaymentDate: "2024-06-10" }));
    expect(radio(c, "rentalUnitKind", "dormitory")?.disabled).toBe(true);
    expect(radio(c, "rentalUnitKind", "officetel")?.disabled).toBe(false);
    cleanup();
    const older = step5(form({ balancePaymentDate: "2012-03-01" }));
    expect(radio(older, "rentalUnitKind", "officetel")?.disabled).toBe(true);
  });
  it("분양 최초 취득 문구가 시점별로 다르다(2025~ / 그 전)", () => {
    expect(step5(form({})).textContent).toContain("실제 입주한 사실이 없는");
    cleanup();
    expect(step5(form({ balancePaymentDate: "2024-06-10" })).textContent).toContain("건축주로부터 최초로 분양받음");
  });
  it("주택 — 전용면적은 1단계 값을 읽기 전용으로 · 60~85㎡면 20호 토글 · 60㎡ 이하면 없음", () => {
    const h = form({ propertyType: "housing", rentalUnitKind: "other_multi_unit", areaSqm: "70" });
    const c = step5(h);
    expect(c.textContent).toContain("1단계(물건 상세)에서 변경");
    expect(c.textContent).toContain("장기임대주택 20호 이상");
    cleanup();
    expect(step5({ ...h, areaSqm: "55" }).textContent).not.toContain("장기임대주택 20호 이상");
  });
  it("토지 — 허가일 칸과 「건축할 공동주택 전용면적」 라벨", () => {
    const c = step5(form({ propertyType: "land", rentalUnitKind: "other_multi_unit" }));
    expect(c.textContent).toContain("사업계획승인(주택법 §15)");
    expect(c.textContent).toContain("건축할 공동주택 전용면적");
  });
  it("2015.7.24. 전 분양 — 주택거래신고지역 예/아니오 라디오", () => {
    const c = step5(form({ balancePaymentDate: "2014-06-10" }));
    expect(radio(c, "rentalInHousingTradeReportArea", "yes")).not.toBeNull();
    expect(radio(c, "rentalInHousingTradeReportArea", "no")).not.toBeNull();
  });
  it("추징 주의 안내가 카드 안에 있다", () => {
    expect(step5(form({})).textContent).toContain("추징 주의사항");
  });
});

describe("⑦ 결과 카드", () => {
  const run = (over: Partial<FormState>) =>
    calcAcquisitionTax(buildAcquisitionTaxBody(form({
      rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-20", rentalUnitKind: "officetel",
      rentalFirstFromBuilder: true, minTaxSameOwnerPriorTax: "0", ...over,
    })) as unknown as AcquisitionTaxInput);

  it("성립 — 경로·감면율·최소납부 판정·감면액", () => {
    const d = run({}).privateRentalDetail!;
    const { container } = render(<RentalReductionDetailCard detail={d} />);
    const t = container.textContent ?? "";
    expect(t).toContain("§31의3①②");
    expect(t).toContain("건축주로부터 최초 분양");
    expect(t).toContain("85%");
    expect(t).toContain("200만원 초과로 100분의 85 감면 적용");
    expect(t).toContain("6,800,000원");
    expect(t).toContain("추징 사유");
  });
  it("불성립 — 사유 표시", () => {
    const d = run({ rentalFirstFromBuilder: false }).privateRentalDetail!;
    const { container } = render(<RentalReductionDetailCard detail={d} />);
    expect(container.textContent).toContain("요건 미충족");
    expect(container.textContent).toContain("최초로 유상거래");
  });
});
