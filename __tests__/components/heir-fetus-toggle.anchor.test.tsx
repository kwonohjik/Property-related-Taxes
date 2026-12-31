/**
 * @vitest-environment jsdom
 *
 * 태아 칸(상증법 §20①1호·2호) — ⑤ 상속인·동거가족 카드와 목록·수증자 선택, ⑦ 결과 화면 (사용자 결정 14번=a+가).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HeirEditor, changeHeirRelation } from "@/components/calc/HeirEditor";
import { HeirTableView } from "@/components/calc/HeirTableView";
import { CohabitantDependentSection } from "@/components/calc/inheritance/CohabitantDependentSection";
import { GiftRowDoneeSelect } from "@/components/calc/prior-gift/GiftRowDoneeSelect";
import { DeductionBreakdownSection } from "@/components/calc/results/deduction-breakdown/DeductionBreakdownSection";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { CohabitantDependent, Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2025-06-01";
const KID: Heir = { id: "k", relation: "child", name: "장남", birthDate: "1990-01-01" };
const FETUS: Heir = { id: "f", relation: "child", name: "셋째", isFetus: true };

function renderEditor(initial: Heir, deathDate = DEATH) {
  const state: { heir: Heir } = { heir: initial };
  function Host() {
    const [heir, setHeir] = useState(initial);
    const update = (h: Heir) => {
      state.heir = h;
      setHeir(h);
    };
    return <HeirEditor heir={heir} index={0} deathDate={deathDate} allHeirs={[heir]} onUpdate={update} onRemove={() => {}} />;
  }
  render(<Host />);
  const toggle = () => fireEvent.click(within(screen.getByTestId(`heir-fetus-${initial.id}`)).getByRole("switch"));
  return { state, toggle };
}

describe("⑤ 상속인 카드", () => {
  it("켜면 생년월일·장애인 칸이 사라지고 값이 비워진다", () => {
    const { state, toggle } = renderEditor({ ...KID, gender: "male", isDisabled: true, isMinorOverride: false });
    expect(screen.getByText("(미성년자 여부 판별용)")).toBeTruthy();
    toggle();
    expect(state.heir).toMatchObject({ isFetus: true });
    expect([state.heir.birthDate, state.heir.gender, state.heir.isDisabled, state.heir.isMinorOverride]).toEqual([
      undefined, undefined, undefined, undefined,
    ]);
    expect(screen.queryByText("(미성년자 여부 판별용)")).toBeNull();
    expect(screen.queryByText("장애인")).toBeNull();
    expect(screen.getByText("(출생신고를 한 경우 입력)")).toBeTruthy();
    expect(screen.getByText(/임신 사실 확인 서류/)).toBeTruthy();
    expect(screen.queryByTestId("fetus-pre2023-notice")).toBeNull();
    toggle();
    expect(state.heir.isFetus).toBeUndefined();
  });

  it("토글 라벨에 「월」「일」이 없다 — 날짜 칸 라벨과 겹치지 않는다", () => {
    for (const heir of [FETUS, { id: "g", relation: "legatee", isFetus: true } as Heir]) {
      renderEditor(heir);
      const label = screen.getByTestId(`heir-fetus-${heir.id}`).querySelector("label")!;
      expect(label.textContent).not.toMatch(/[월일]/);
      expect(label.querySelectorAll("button:not([role=switch])")).toHaveLength(0);
      cleanup();
    }
  });

  it("2023.1.1. 전 상속은 확인 필요 안내", () => {
    renderEditor(FETUS, "2022-06-01");
    expect(screen.getByTestId("fetus-pre2023-notice").textContent).toMatch(/확인 필요/);
    expect(screen.queryByText(/임신 사실 확인 서류/)).toBeNull();
  });

  it("배우자에는 칸이 없고, 관계를 배우자로 바꾸면 해제된다", () => {
    render(<HeirEditor heir={{ id: "s", relation: "spouse" }} index={0} deathDate={DEATH} allHeirs={[]} onUpdate={() => {}} onRemove={() => {}} />);
    expect(screen.queryByTestId("heir-fetus-s")).toBeNull();
    for (const r of ["spouse", "lineal_ascendant", "corporate"] as const) expect(changeHeirRelation(FETUS, r).isFetus).toBeUndefined();
    expect(changeHeirRelation(FETUS, "sibling").isFetus).toBe(true);
  });

  it("태아가 아닌데 상속개시일 뒤 생년월일이면 칸 아래 경고", () => {
    renderEditor({ ...KID, birthDate: "2025-06-02" });
    expect(screen.getByTestId("birthdate-issue").textContent).toMatch(/상속개시일보다 뒤입니다/);
  });

  it("태아 수유자가 주민번호를 넣어도 미성년 수동 변경 칸이 없다 — 엔진은 태아를 미성년으로 본다", () => {
    const { state } = renderEditor({ id: "g", relation: "legatee", isFetus: true, isGenerationSkipBeneficiary: true });
    fireEvent.change(screen.getByPlaceholderText("앞 6자리-뒤 7자리"), { target: { value: "251001-3123456" } });
    expect(state.heir.birthDate).toBe("2025-10-01");
    expect(screen.queryByText("미성년 판정 수동 변경")).toBeNull();
    expect(screen.queryByText("미성년자로 처리")).toBeNull();
  });

  it("대습상속 배우자에는 칸이 없고, 역할을 배우자로 바꾸면 해제된다", () => {
    const sub: Heir = {
      id: "w", relation: "other", substituteGroupId: "g1", substituteForRelation: "child", substituteRole: "descendant",
      isFetus: true,
    };
    const { state } = renderEditor(sub);
    fireEvent.click(screen.getByRole("radio", { name: /피대습자의 배우자/ }));
    expect([state.heir.substituteRole, state.heir.isFetus]).toEqual(["spouse", undefined]);
    expect(screen.queryByTestId("heir-fetus-w")).toBeNull();
  });

  it("목록: 생년월일 칸 「태아」 (「미입력」 아님)", () => {
    render(<HeirTableView heirs={[FETUS]} selectedHeirId={null} onSelect={() => {}} deathDate={DEATH} />);
    expect(screen.getAllByText("태아")).toHaveLength(2);
    expect(screen.queryByText("미입력")).toBeNull();
  });

  it("사전증여 수증자 목록에서 태아 제외 — 이미 고른 값은 남긴다", () => {
    const options = () => [...screen.getByTestId("gift-donee-select").querySelectorAll("option")].map((o) => o.value);
    const gift = { giftDate: "2024-01-01", giftAmount: 1, giftTaxPaid: 0 } as PriorGift;
    render(<GiftRowDoneeSelect gift={gift} heirs={[KID, FETUS]} onSelect={() => {}} />);
    expect(options()).toEqual(["", "k"]);
    cleanup();
    render(<GiftRowDoneeSelect gift={{ ...gift, doneeId: "f" }} heirs={[KID, FETUS]} onSelect={() => {}} />);
    expect(options()).toEqual(["", "k", "f"]);
  });

  it("1단계 진행도 같은 술어로 막는다", () => {
    const errs = collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs: [{ ...KID, birthDate: "2052-01-01" }] });
    expect(errs.some((e) => e.includes("상속개시일보다 뒤입니다"))).toBe(true);
    expect(collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs: [KID, FETUS] })).toEqual([]);
  });
});

describe("⑤ 동거가족", () => {
  it("태아를 켜면 생년월일·장애인 칸이 사라지고, 직계존속으로 바꾸면 해제", () => {
    const state: { deps: CohabitantDependent[] | undefined } = { deps: undefined };
    function Host() {
      const [deps, setDeps] = useState<CohabitantDependent[] | undefined>(undefined);
      const update = (next: CohabitantDependent[] | undefined) => {
        state.deps = next;
        setDeps(next);
      };
      return <CohabitantDependentSection value={deps} onChange={update} deathDate={DEATH} />;
    }
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "+ 동거가족 추가" }));
    const id = state.deps![0].id;
    fireEvent.click(within(screen.getByTestId(`cohabitant-fetus-${id}`)).getByRole("switch"));
    expect(state.deps![0].isFetus).toBe(true);
    const editor = within(screen.getByTestId("cohabitant-editor-0"));
    expect(editor.queryByText(/생년월일을 입력해야/)).toBeNull();
    expect(editor.queryByText("장애인")).toBeNull();
    fireEvent.click(editor.getByRole("radio", { name: /직계존속/ }));
    expect(state.deps![0].isFetus).toBeUndefined();
    expect(screen.queryByTestId(`cohabitant-fetus-${id}`)).toBeNull();
  });
});

describe("⑦ 결과 화면", () => {
  const result = (deathDate: string, heirs: Heir[], dependents?: CohabitantDependent[]) =>
    calcInheritanceTax({
      decedentType: "resident", deathDate, heirs, funeralExpense: 0, debts: 0, preGiftsWithin10Years: [],
      presumedItems: [], debtItems: [], exemptions: [], funeralIncludesBongan: false,
      estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
      deductionInput: { heirs, cohabitantDependents: dependents },
      creditInput: { isFiledOnTime: true, priorGifts: [] },
    } as InheritanceTaxInput);

  it("항목별 — 「(태아): 19년」, 2022년 상속은 확인 필요", () => {
    const r = result("2022-06-01", [KID, { ...KID, id: "k2" }, FETUS]);
    expect(r.deductionDetail.chosenMethod).toBe("itemized");
    const { container } = render(<DeductionBreakdownSection result={r} deathDate="2022-06-01" />);
    expect(container.textContent).toContain("셋째 (태아): 19년 × 1,000만원");
    expect(screen.getByTestId("result-fetus-pre2023-notice")).toBeTruthy();
  });

  it("일괄공제를 고른 때도 확인 필요가 보인다 / 2025년 상속은 없다", () => {
    const dep: CohabitantDependent[] = [{ id: "d", relation: "sibling", isFetus: true }];
    const r = result("2022-06-01", [KID], dep);
    expect(r.deductionDetail.chosenMethod).toBe("lump_sum");
    render(<DeductionBreakdownSection result={r} deathDate="2022-06-01" />);
    expect(screen.getByTestId("result-fetus-pre2023-notice").textContent).toMatch(/확인 필요/);
    cleanup();
    render(<DeductionBreakdownSection result={result(DEATH, [KID], dep)} deathDate={DEATH} />);
    expect(screen.queryByTestId("result-fetus-pre2023-notice")).toBeNull();
  });
});
