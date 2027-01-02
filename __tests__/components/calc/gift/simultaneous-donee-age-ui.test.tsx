/**
 * 동시증여 추가 건 카드의 수증자 나이 — 입력은 한 곳, 값은 첫 번째 건 폼 하나
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const sub = (donor: GiftDonorRelation | undefined): GiftSubFormState => ({ ...INITIAL_FORM, donor });

function setup(donor: GiftDonorRelation, subs: (GiftDonorRelation | undefined)[], over: Partial<FormState> = {}) {
  const patches: Partial<FormState>[] = [];
  function Harness() {
    const [form, setForm] = useState<FormState>({
      ...INITIAL_FORM,
      giftDate: "2025-03-10",
      donor,
      simultaneousGiftForms: subs.map(sub),
      ...over,
    });
    return (
      <GiftCreditChecklist
        form={form}
        set={(p) => {
          patches.push(p);
          setForm((prev) => ({ ...prev, ...p }));
        }}
      />
    );
  }
  render(<Harness />);
  return patches;
}
const text = (i: number) => screen.queryByTestId(`sim-card-${i}-donee-age`)?.textContent;
const field = (i: number) => screen.queryByTestId(`sim-card-${i}-donee-age-field`);

describe("첫 번째 건의 증여자가 부·모·조부모 — 판정 결과만 표시", () => {
  it.each([
    [{}, "성년"],
    [{ isMinorDonee: true }, "미성년자"],
    [{ doneeResidentNumber: "150101-3" }, "미성년자"],
    [{ doneeResidentNumber: "900101-1", isMinorDonee: true }, "성년"],
  ] as const)("%o → %s", (over, label) => {
    setup("father", ["grandparent"], over);
    expect(text(0)).toMatch(new RegExp(`^수증자 ${label} — .*1단계에서 바꿉니다`));
    expect(field(0)).toBeNull();
  });

  it("추가 건이 직계존속이 아니거나 증여자를 고르기 전이면 표시하지 않는다", () => {
    setup("father", ["sibling", undefined]);
    for (const i of [0, 1]) {
      expect(text(i)).toBeUndefined();
      expect(field(i)).toBeNull();
    }
  });
});

describe("첫 번째 건의 증여자가 형제 — 1단계에 칸이 없어 추가 건에 입력칸을 연다", () => {
  const minorSwitch = () => screen.getByRole("switch", { name: /^수증자 미성년자/ });

  it("부·모·조부모인 첫 추가 건 하나에만 열고, 다른 건은 그 건을 가리킨다", () => {
    setup("sibling", ["spouse", "father", "grandparent"]);
    expect(field(0)).toBeNull();
    expect(field(1)).not.toBeNull();
    expect(field(2)).toBeNull();
    expect(text(2)).toMatch(/^수증자 성년 — .*동시증여 추가 건 2에서 바꿉니다/);
  });

  it("입력은 첫 번째 건 폼에 저장되고 모든 건에 바로 반영된다 — 추가 건에는 쓰지 않는다", () => {
    const patches = setup("sibling", ["father", "grandparent"]);
    fireEvent.click(minorSwitch());
    expect(patches).toEqual([{ isMinorDonee: true }]);
    expect(minorSwitch()).toHaveAttribute("aria-checked", "true");
    expect(text(1)).toMatch(/^수증자 미성년자/);
  });

  it("주민등록번호로 판정되면 그 결과를 쓴다", () => {
    const patches = setup("sibling", ["father", "grandparent"]);
    fireEvent.change(screen.getByTestId("donee-resident-number"), { target: { value: "150101-3" } });
    expect(patches).toEqual([{ doneeResidentNumber: "150101-3" }]);
    expect(screen.getByTestId("donee-minor-auto-badge")).toHaveTextContent("미성년자");
    expect(text(1)).toMatch(/^수증자 미성년자/);
  });
});

describe("추가 건의 사전증여 편집기 — 첫 번째 건의 수증자로 판정한다", () => {
  it.each([
    [true, true],
    [false, false],
  ])("첫 번째 건 미성년 %s → 앞 행 자동 판정 %s", (isMinorDonee, decided) => {
    const prior = { giftDate: "2022-05-02", isHeir: false, giftAmount: 100_000_000, giftTaxPaid: 0, donor: "grandparent" as const };
    setup("father", [], { isMinorDonee, simultaneousGiftForms: [{ ...sub("grandparent"), priorGifts: [prior] }] });
    fireEvent.click(screen.getByText(/③ 비과세·사전증여/));
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    expect(screen.queryByTestId("gift-prior-donee-age-decided") !== null).toBe(decided);
    expect(screen.queryByTestId("gift-prior-donee-minor-toggle") !== null).toBe(!decided);
  });
});
