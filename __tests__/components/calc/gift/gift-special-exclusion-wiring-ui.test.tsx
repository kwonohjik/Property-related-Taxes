/**
 * @vitest-environment jsdom
 *
 * ⑤ 조특법 §30의5⑭·§30의6⑦ 중복 적용 배제 — 화면 배선 회귀 방지 (RO2612 별건 1·2 리뷰 반영, 2026-12-10)
 *   - 동시증여 추가 건 카드(SimultaneousGiftCard)가 중첩 체크리스트에 모든 건 합집합(specialExclusionPriors)을 넘긴다(M7)
 *   - 체크리스트가 연부연납 섹션에 합집합을 넘긴다 — 배제로 특례가 서지 않으면 15년 아님(M6a)
 *   - 배제로 본 증여 가업승계 특례가 서지 않으면 §30의6② 1인 의제 안내(사전증여 가업승계 행 입력)를 그리지 않는다 — 따르면
 *     증여세 목록 전체를 같은 수증자로 보는 ⑧·⑫ 기록 행 공존 차단에 걸린다. 안내 문구에도 「본인 창업 특례 → 다른 자녀 행 넣지 말 것」
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftFormSpecialExclusionPriors } from "@/lib/calc/gift-special-treatment-facts";
import { priorSpecialExclusionMessage } from "@/lib/calc/special-treatment-exclusion-rule";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};
const EOK = 100_000_000;
const fbStock: EstateItem = {
  id: "s",
  category: "unlisted_stock",
  name: "s",
  marketValue: 30 * EOK,
  unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: 30 * EOK },
  corporateTotalAssets: 30 * EOK,
} as EstateItem;
const row = (type: "startup" | "family_business", giftDate: string, amount: number, paid: number): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: amount,
  giftTaxPaid: 0,
  donor: "father",
  specialTreatmentType: type,
  priorSpecialTaxPaid: paid,
});
const OWN_STARTUP = row("startup", "2018-06-01", 3 * EOK, 0);
const SIBLING_FB = row("family_business", "2021-06-01", 60 * EOK, 5 * EOK);
const fbForm = (priorGifts: PriorGift[], over: Partial<FormState> = {}): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: "2025-01-15",
    donor: "father",
    specialTreatment: "family_business",
    familyBusinessYears: "30",
    specialTreatmentDoneeAge: "30",
    specialTreatmentDonorAge: "65",
    giftItems: [fbStock],
    priorGifts,
    ...over,
  }) as FormState;

describe("§30의6② 1인 의제 안내 ↔ §30의5⑭ 배제 안내 정합", () => {
  it("본인 창업 특례 행이 있으면 배제 안내만 — 1인 의제 안내(사전증여 가업승계 행 입력)는 그리지 않는다", () => {
    render(<GiftCreditChecklist form={fbForm([OWN_STARTUP])} set={noop} />);
    expect(screen.getByTestId("gift-special-exclusion").textContent).toContain("조특법 §30의5⑭");
    expect(screen.queryByTestId("gift-special-fb-multi-donee")).toBeNull();
  });

  it("행이 없으면 1인 의제 안내 — 「본인이 앞서 창업자금 특례를 받았으면 … 다른 자녀의 가업승계 행을 넣지 마세요」(증여일 시행본 항)", () => {
    render(<GiftCreditChecklist form={fbForm([])} set={noop} />);
    const text = screen.getByTestId("gift-special-fb-multi-donee").textContent ?? "";
    expect(text).toContain(
      "이 수증자 본인이 앞서 창업자금 특례를 받았으면 가업승계 특례가 적용되지 않으므로(조특법 §30의5⑭) 다른 자녀의 가업승계 행을 넣지 마세요.",
    );
    cleanup();
    // 2023.1.1. 전 증여일은 §30의5⑬
    render(<GiftCreditChecklist form={fbForm([], { giftDate: "2021-06-01" })} set={noop} />);
    expect(screen.getByTestId("gift-special-fb-multi-donee").textContent).toContain("(조특법 §30의5⑬) 다른 자녀의 가업승계 행을 넣지 마세요.");
  });

  it("조합 anchor — 본인 창업 행 + 형제 가업 행을 함께 넣으면 ⑧ 기록 행 공존 차단(목록 전체 = 이번 수증자) · 형제 행을 빼면 특례 불성립 989,400,000", () => {
    // 2025 가업 30억 + [본인 창업 2018 3억, 형제 가업 2021 60억(기납부 5억)] — 증여세 목록은 모두 이번 수증자의 증여로 본다
    expect(validateStep(2, fbForm([OWN_STARTUP, SIBLING_FB]))).toBe(`사전증여 1: ${priorSpecialExclusionMessage("2025-01-15")}`);
    // 안내대로 형제 행을 넣지 않으면: 본인 창업 기록 → 가업 특례 불성립(일반 증여세) 30억 − 5천만 = 29.5억 × 40% − 1.6억
    //   = 1,020,000,000 → §69 3% 30,600,000 = 989,400,000 (사전 특례 행 §47② 미합산 전제 — 반대 방향 근거 확인 필요)
    const r = calcGiftTax(buildGiftTaxInput(fbForm([OWN_STARTUP])));
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.finalTax).toBe(989_400_000);
  });
});

describe("연부연납 섹션 — 체크리스트가 합집합을 넘긴다(M6a)", () => {
  it("본인 창업 행 + 가업승계 → 「1~5년(§71②2호나)」 · 행 없으면 「1~15년」", () => {
    render(<GiftCreditChecklist form={fbForm([OWN_STARTUP], { installmentEnabled: true })} set={noop} />);
    const section = screen.getByTestId("gift-installment-section").textContent ?? "";
    expect(section).toContain("1~5년(§71②2호나)");
    expect(section).not.toContain("1~15년");
    cleanup();
    render(<GiftCreditChecklist form={fbForm([], { installmentEnabled: true })} set={noop} />);
    expect(screen.getByTestId("gift-installment-section").textContent).toContain("1~15년");
  });
});

describe("SimultaneousGiftCard — 추가 건 중첩 체크리스트에 합집합 전달(M7)", () => {
  it("주 건 목록에만 창업 행 · 추가 건 가업승계 특례 → 추가 건 카드 안에 배제 안내", () => {
    const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
    const sub: GiftSubFormState = {
      ...base,
      donor: "grandparent",
      isSubstituteGift: true,
      specialTreatment: "family_business",
      familyBusinessYears: "30",
      specialTreatmentDoneeAge: "30",
      specialTreatmentDonorAge: "85",
      giftItems: [fbStock],
      priorGifts: [],
    };
    const main = { ...INITIAL_FORM, giftDate: "2025-01-15", donor: "father", priorGifts: [OWN_STARTUP], simultaneousGiftForms: [sub] } as FormState;
    render(
      <SimultaneousGiftCard
        index={0}
        sub={sub}
        mainDonor="father"
        earlierSubs={[]}
        mainGiftDate="2025-01-15"
        donee={main}
        onDoneeChange={noop}
        specialExclusionPriors={giftFormSpecialExclusionPriors(main)}
        onChange={noop}
        onDelete={noop}
      />,
    );
    fireEvent.click(screen.getByText("④ 공제·세액공제 설정"));
    expect(screen.getByTestId("gift-special-exclusion").textContent).toContain("조특법 §30의5⑭");
  });
});
