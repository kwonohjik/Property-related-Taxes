/**
 * @vitest-environment jsdom
 *
 * ⑤ 조특법 §30의5①·§30의6① 특례 증여자 요건 (RO2612 별건 2)
 *   - 특례 선택 아래 amber 안내 한 줄 — 엔진 경고와 같은 헬퍼 문구(막지 않는다, 값은 그대로)
 *   - §57① 단서 토글 — 주 건과 동시증여 추가 건 모두(추가 건은 종전에 토글이 없어 켤 수 없었다)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { Step0 } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { specialTreatmentDonorNotice } from "@/lib/calc/gift-special-treatment-facts";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};
const TOGGLE = /§57① 단서 — 증여자의 최근친 직계비속 사망/;

const checklist = (donor: GiftDonorRelation, isSubstituteGift = false) => {
  const form = { ...INITIAL_FORM, giftDate: "2025-01-15", donor, isSubstituteGift, specialTreatment: "startup" } as FormState;
  render(<GiftCreditChecklist form={form} set={noop} />);
  return form;
};

describe("GiftCreditChecklist — 특례 증여자 요건 안내", () => {
  it.each(["spouse", "sibling", "other", "lineal_descendant"] as const)("%s: 미충족 안내 한 줄 (엔진 경고와 같은 문구)", (donor) => {
    const form = checklist(donor);
    const p = screen.getByTestId("gift-special-donor-requirement");
    expect(p.textContent).toContain("증여자 요건 미충족");
    expect(p.textContent).toContain(specialTreatmentDonorNotice(form)!);
  });
  it("조부모 + 단서 OFF: 확인 필요 안내", () => {
    checklist("grandparent", false);
    expect(screen.getByTestId("gift-special-donor-requirement").textContent).toContain("증여자 요건 확인 필요");
  });
  it.each([
    ["father", false],
    ["mother", false],
    ["grandparent", true],
  ] as const)("%s (단서 %s): 안내 없음", (donor, sub) => {
    checklist(donor, sub);
    expect(screen.queryByTestId("gift-special-donor-requirement")).toBeNull();
  });
  it("특례 미선택: 안내 없음", () => {
    render(<GiftCreditChecklist form={{ ...INITIAL_FORM, giftDate: "2025-01-15", donor: "spouse" } as FormState} set={noop} />);
    expect(screen.queryByTestId("gift-special-donor-requirement")).toBeNull();
  });
});

describe("§57① 단서 토글 — 주 건 · 동시증여 추가 건", () => {
  it("주 건 조부모: 토글 설명에 「증여자 자신의 자녀(수증자의 아버지나 어머니)」와 특례 판정 용도", () => {
    render(<Step0 form={{ ...INITIAL_FORM, donor: "grandparent" }} set={noop} />);
    const toggle = screen.getByText(TOGGLE).closest("div")!.parentElement!;
    expect(toggle.textContent).toContain("증여자(조부모) 자신의 자녀(수증자의 아버지나 어머니)가 증여 전에 사망");
    expect(toggle.textContent).toContain("조특법 §30의5① 괄호");
    // 2023.12.31. 이전 가업승계 증여는 §30의6① 자체 괄호 — 엔진 경고(donorLaw)와 같은 증여일 구분
    expect(toggle.textContent).toContain("2023.12.31. 이전 가업승계 증여는 조특법 §30의6① 괄호");
  });

  it("추가 건 조부모: 토글이 보이고 켜면 isSubstituteGift: true", () => {
    const onChange = vi.fn();
    const sub = { ...INITIAL_FORM, donor: "grandparent", isSubstituteGift: false } as GiftSubFormState;
    render(<SimultaneousGiftCard index={0} sub={sub} mainDonor="father" earlierSubs={[]} mainGiftDate="2025-01-15" donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]} onChange={onChange} onDelete={noop} />);
    fireEvent.click(screen.getByRole("switch", { name: TOGGLE }));
    expect(onChange).toHaveBeenCalledWith({ isSubstituteGift: true });
  });

  it("추가 건 조부모가 아니면 토글 없음", () => {
    const sub = { ...INITIAL_FORM, donor: "sibling" } as GiftSubFormState;
    render(<SimultaneousGiftCard index={0} sub={sub} mainDonor="father" earlierSubs={[]} mainGiftDate="2025-01-15" donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]} onChange={noop} onDelete={noop} />);
    expect(screen.queryByText(TOGGLE)).toBeNull();
  });
});
