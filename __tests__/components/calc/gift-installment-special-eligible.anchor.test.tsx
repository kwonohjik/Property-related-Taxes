/**
 * 결과 화면 연부연납 안내 — 상증법 §71②2호가 15년은 「조특법 제30조의6에 따른 과세특례를 적용받은 증여재산」만
 * (RO2612 확인 필요 4). 가업승계를 골랐어도 연령 요건(§30의6①)·영위 10년을 못 갖춰 일반 증여세로 폴백했으면 5년.
 * 엔진 echo `specialTreatmentEligible`로 가른다(선택값 echo `specialTreatmentType`만 보던 종전에는 폴백에도 15년).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import type { GiftTaxInput, GiftTaxCreditInput, EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const stock = {
  id: "s",
  category: "unlisted_stock",
  name: "가업주식",
  marketValue: 3_000_000_000,
  corporateTotalAssets: 3_000_000_000,
} as EstateItem;

const run = (credit: Partial<GiftTaxCreditInput>) =>
  calcGiftTax({
    giftDate: "2025-01-15",
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [stock],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: { isFiledOnTime: true, specialTreatment: "family_business", familyBusinessYears: 15, ...credit },
  } as GiftTaxInput);

const guide = (r: ReturnType<typeof run>) => {
  render(
    <GiftTaxResultView
      result={JSON.parse(JSON.stringify(r))}
      onReset={() => {}}
      onBack={() => {}}
      giftDate="2025-01-15"
    />,
  );
  return screen.getByTestId("installment-schedule-guide").textContent ?? "";
};

describe("§71②2호가 15년 — 특례 적격 echo 기준", () => {
  it("연령 요건 충족(수증자 30세·부모 65세) → 특례 2억 · 「가업승계 과세특례 15년」", () => {
    const r = run({ specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 });
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.finalTax).toBe(200_000_000); // (30억 − 10억) × 10%
    expect(guide(r)).toContain("가업승계 과세특례 15년");
  });

  it("수증자 17세(연령 미충족) → 일반 증여세 폴백 · 5년", () => {
    const r = run({ specialTreatmentDoneeAge: 17, specialTreatmentDonorAge: 65 });
    expect(r.specialTreatmentEligible).toBe(false);
    const text = guide(r);
    expect(text).toContain("(5년)");
    expect(text).not.toContain("15년");
  });

  it("영위 5년(종전부터 있던 미적격 폴백) → 5년", () => {
    const r = run({ specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 5 });
    expect(r.specialTreatmentEligible).toBe(false);
    expect(guide(r)).not.toContain("15년");
  });
});
