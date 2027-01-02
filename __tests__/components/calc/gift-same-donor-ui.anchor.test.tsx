/**
 * 상증법 §47② «이번 증여자와 같은 사람인가» — 화면 (⑤·⑦)
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §4.3
 */
import { afterEach } from "vitest";
import { describe } from "vitest";
import { expect } from "vitest";
import { it } from "vitest";
import { vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
// 서식의 개별 PDF 다운로드 버튼(next/dynamic → react-pdf web 전용)은 jsdom에서 throw
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { SimultaneousGiftCard } from "@/components/calc/gift/SimultaneousGiftCard";
import { formatGiftApiError } from "@/components/calc/gift/gift-api-error-format";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { Step0 } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const row = (donor: GiftDonorRelation, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2022-05-02",
  isHeir: false,
  giftAmount: 100_000_000,
  giftTaxPaid: 0,
  donor,
  giftTaxBase: 90_000_000,
  computedTax: 9_000_000,
  ...over,
});

function Harness({ current, initial, onGifts }: { current: GiftDonorRelation; initial: PriorGift[]; onGifts: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState(initial);
  return (
    <PriorGiftInput
      mode="gift"
      gifts={gifts}
      onChange={(next) => {
        setGifts(next);
        onGifts(next);
      }}
      currentDonor={current}
      currentGiftDate="2023-02-02"
    />
  );
}

const open = (current: GiftDonorRelation, initial: PriorGift) => {
  const onGifts = vi.fn<(g: PriorGift[]) => void>();
  render(<Harness current={current} initial={[initial]} onGifts={onGifts} />);
  const tableRow = screen.getByTestId("prior-gift-table-row-0");
  const tableText = () => tableRow.textContent ?? "";
  const before = tableText();
  fireEvent.click(tableRow);
  return { onGifts, tableText, before, last: () => onGifts.mock.calls.at(-1)![0][0] };
};

describe("[SDU-1] 질문 노출 — ⑧·⑫와 같은 술어", () => {
  it.each(["grandparent", "lineal_descendant", "sibling", "other_relative", "other"] as const)("%s ↔ 같은 관계: 질문 · 표에 「선택」 배지 · 기본값 없음", (donor) => {
    const { before } = open(donor, row(donor));
    expect(before).toContain("같은 사람 여부 선택");
    expect(screen.getByTestId("gift-prior-same-donor-yes")).not.toBeChecked();
    expect(screen.getByTestId("gift-prior-same-donor-no")).not.toBeChecked();
  });

  it.each([
    ["father", row("mother")],
    ["spouse", row("spouse")],
    ["father", row("sibling")],
    ["grandparent", row("grandparent", { specialTreatmentType: "startup" })],
    ["sibling", row("sibling", { donorDeceasedDate: "2022-12-01" })],
  ] as const)("묻지 않음: 금번 %s", (current, p) => {
    const { before } = open(current, p);
    expect(screen.queryByTestId("gift-prior-same-donor")).toBeNull();
    expect(before).not.toContain("같은 사람 여부 선택");
  });
});

describe("[SDU-2] 선택 · 지우기", () => {
  it("「다른 사람」 → 답 false · 배지 · 공제 입력 안내", () => {
    const { last, tableText } = open("other_relative", row("other_relative"));
    fireEvent.click(screen.getByTestId("gift-prior-same-donor-no"));
    expect(last().sameDonorAsCurrent).toBe(false);
    expect(tableText()).toContain("다른 사람 · 합산 제외");
    expect(screen.getByTestId("gift-prior-same-donor-excluded").textContent).toContain("10년 내 기사용 공제");
  });

  it("타인은 §53 공제가 없어 공제 입력 안내를 붙이지 않는다", () => {
    open("other", row("other", { sameDonorAsCurrent: false }));
    expect(screen.getByTestId("gift-prior-same-donor-excluded").textContent).not.toContain("10년 내 기사용 공제");
  });

  it("「같은 사람」 → 답 true · 배지 없음", () => {
    const { last, tableText } = open("sibling", row("sibling"));
    fireEvent.click(screen.getByTestId("gift-prior-same-donor-yes"));
    expect(last().sameDonorAsCurrent).toBe(true);
    expect(tableText()).not.toContain("같은 사람 여부 선택");
    expect(tableText()).not.toContain("합산 제외");
  });

  it("행의 증여자를 바꾸면 답을 지운다", () => {
    const { last } = open("sibling", row("sibling", { sameDonorAsCurrent: false }));
    fireEvent.change(screen.getByTestId("gift-prior-donor-select"), { target: { value: "other" } });
    expect(last().donor).toBe("other");
    expect(last().sameDonorAsCurrent).toBeUndefined();
  });

  it("이번 증여자를 바꾸면 모든 행의 답을 지운다", () => {
    const set = vi.fn();
    render(<Step0 form={{ ...INITIAL_FORM, donor: "sibling", priorGifts: [row("sibling", { sameDonorAsCurrent: false })] }} set={set} />);
    fireEvent.change(screen.getByTestId("gift-donor-select"), { target: { value: "other" } });
    expect(set.mock.calls[0][0].priorGifts[0].sameDonorAsCurrent).toBeUndefined();
  });

  it("동시증여 추가 건의 증여자를 바꾸면 그 건의 답을 지운다", () => {
    const onChange = vi.fn();
    const sub = { ...INITIAL_FORM, donor: "sibling", priorGifts: [row("sibling", { sameDonorAsCurrent: true })] } as GiftSubFormState;
    render(<SimultaneousGiftCard index={0} sub={sub} mainDonor="father" earlierSubs={[]} mainGiftDate="2023-02-02" donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]} onChange={onChange} onDelete={() => {}} />);
    fireEvent.click(screen.getByTestId("sim-card-0-donor-other"));
    expect(onChange.mock.calls[0][0].priorGifts[0].sameDonorAsCurrent).toBeUndefined();
  });
});

describe("[SDU-3] 결과 · 오류 문구", () => {
  it("결과 「사전증여 합산 내역」에 합산 제외 회차를 표시한다", () => {
    const priorGifts = [row("sibling", { sameDonorAsCurrent: false }), row("sibling", { giftDate: "2021-05-02", sameDonorAsCurrent: true })];
    const result = calcGiftTax(
      buildGiftTaxInput({
        ...INITIAL_FORM,
        giftDate: "2023-02-02",
        donor: "sibling",
        giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }],
        priorGifts,
      }),
    );
    render(<GiftTaxResultView result={result} onReset={() => {}} onBack={() => {}} priorGifts={priorGifts} giftDate="2023-02-02" mainDonor="sibling" />);
    expect(screen.getByTestId("gift-result-prior-different-donor-0").textContent).toBe("다른 사람 · 합산 제외");
    expect(screen.queryByTestId("gift-result-prior-different-donor-1")).toBeNull();
  });

  it("API 400 문구의 경로를 한국어로 보인다", () => {
    const text = formatGiftApiError({ issues: [{ path: ["priorGiftsWithin10Years", "0", "sameDonorAsCurrent"], message: "필요" }] });
    expect(text).toContain("사전증여 › 1번 › 이번 증여자와 같은 사람인지");
  });
});

describe("[SDU-4] 동시증여 «다른 사람» 질문", () => {
  const sim = (donor: GiftDonorRelation, mainDonor: GiftDonorRelation, different?: boolean) => {
    const onChange = vi.fn();
    const sub = { ...INITIAL_FORM, donor, isDifferentDonorFromEarlier: different } as GiftSubFormState;
    render(<SimultaneousGiftCard index={0} sub={sub} mainDonor={mainDonor} earlierSubs={[]} mainGiftDate="2023-02-02" donee={INITIAL_FORM} onDoneeChange={() => {}} specialExclusionPriors={[]} onChange={onChange} onDelete={() => {}} />);
    return onChange;
  };

  it("같은 관계: 질문 · 기본값 없음 · 차단 안내 없음 → 「다른 사람」", () => {
    const onChange = sim("sibling", "sibling");
    expect(screen.getByTestId("sim-card-0-same-donor-different")).not.toBeChecked();
    expect(screen.getByTestId("sim-card-0-same-donor-same")).not.toBeChecked();
    expect(screen.queryByTestId("sim-card-0-same-donor-blocked")).toBeNull();
    fireEvent.click(screen.getByTestId("sim-card-0-same-donor-different"));
    expect(onChange).toHaveBeenCalledWith({ isDifferentDonorFromEarlier: true });
  });

  it("「같은 사람」이면 한 건 입력 안내", () => {
    sim("grandparent", "grandparent", false);
    expect(screen.getByTestId("sim-card-0-same-donor-blocked").textContent).toContain("동일인 그룹");
  });

  it("부·모는 묻지 않고 차단", () => {
    sim("mother", "father");
    expect(screen.queryByTestId("sim-card-0-same-donor")).toBeNull();
    expect(screen.getByTestId("sim-card-0-same-donor-blocked").textContent).toContain("현재 신고 건의 부");
  });

  it("다른 관계는 질문도 안내도 없다", () => {
    sim("sibling", "father");
    expect(screen.queryByTestId("sim-card-0-same-donor")).toBeNull();
    expect(screen.queryByTestId("sim-card-0-same-donor-blocked")).toBeNull();
  });

  it("앞 건 삭제 · 앞 건 증여자 변경 · 이번 증여자 변경은 답을 지운다", () => {
    const card = (donor: GiftDonorRelation) => ({ ...INITIAL_FORM, donor, isDifferentDonorFromEarlier: true }) as GiftSubFormState;
    const set = vi.fn();
    const form = { ...INITIAL_FORM, donor: "sibling" as const, simultaneousGiftForms: [card("sibling"), card("sibling")] };
    render(<GiftCreditChecklist form={form} set={set} />);
    const flags = () => set.mock.calls.at(-1)![0].simultaneousGiftForms.map((s: GiftSubFormState) => s.isDifferentDonorFromEarlier);
    fireEvent.click(screen.getByTestId("sim-card-0-donor-other"));
    expect(flags()).toEqual([undefined, undefined]);
    fireEvent.click(screen.getAllByRole("button", { name: "삭제" })[0]);
    expect(flags()).toEqual([undefined]);
    cleanup();
    render(<Step0 form={form} set={set} />);
    fireEvent.change(screen.getByTestId("gift-donor-select"), { target: { value: "other" } });
    expect(flags()).toEqual([undefined, undefined]);
  });
});

describe("[SDU-5] 사망일 입력 — 질문이 사라지면 낡은 답을 남기지 않는다", () => {
  const typeDeathDate = (year: string, month: string, day: string) => {
    fireEvent.change(screen.getAllByLabelText("연도").at(-1)!, { target: { value: year } });
    fireEvent.change(screen.getAllByLabelText("월").at(-1)!, { target: { value: month } });
    fireEvent.change(screen.getAllByLabelText("일").at(-1)!, { target: { value: day } });
  };

  it("형제 · 증여일 전 사망일 → 답 지움", () => {
    const { last } = open("sibling", row("sibling", { sameDonorAsCurrent: false, donorDeceasedDate: "" }));
    typeDeathDate("2022", "12", "01");
    expect(last().donorDeceasedDate).toBe("2022-12-01");
    expect(last().sameDonorAsCurrent).toBeUndefined();
    expect(screen.queryByTestId("gift-prior-same-donor")).toBeNull();
  });

  it("조부모는 배우자가 남아 있을 수 있어 답을 유지", () => {
    const { last } = open("grandparent", row("grandparent", { sameDonorAsCurrent: false, donorDeceasedDate: "" }));
    typeDeathDate("2022", "12", "01");
    expect(last().donorDeceasedDate).toBe("2022-12-01");
    expect(last().sameDonorAsCurrent).toBe(false);
  });

  it("결과 배지는 목록 표와 같은 술어 — 답이 필요 없는 행에는 붙이지 않는다", () => {
    const priorGifts = [row("sibling", { sameDonorAsCurrent: false, donorDeceasedDate: "2022-12-01" })];
    const result = calcGiftTax(
      buildGiftTaxInput({
        ...INITIAL_FORM,
        giftDate: "2023-02-02",
        donor: "sibling",
        giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }],
        priorGifts,
      }),
    );
    render(<GiftTaxResultView result={result} onReset={() => {}} onBack={() => {}} priorGifts={priorGifts} giftDate="2023-02-02" mainDonor="sibling" />);
    expect(screen.queryByTestId("gift-result-prior-different-donor-0")).toBeNull();
  });
});
