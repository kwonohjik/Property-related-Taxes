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
    render(<SimultaneousGiftCard index={0} sub={sub} mainDonor="father" mainGiftDate="2023-02-02" onChange={onChange} onDelete={() => {}} />);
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
