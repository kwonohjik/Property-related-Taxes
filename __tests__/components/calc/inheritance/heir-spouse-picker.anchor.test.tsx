/**
 * 배우자 카드가 있으면 두 번째 「배우자」를 고를 수 없다 — 추가 picker와 편집 카드 「관계 변경」 둘 다.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HeirComposition } from "@/components/calc/HeirComposition";
import { HeirEditor } from "@/components/calc/HeirEditor";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { MULTIPLE_SPOUSE_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { SPOUSE_TAKEN_REASON } from "@/components/calc/inheritance/heir-relation-meta";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const H = (id: string, relation: Heir["relation"]): Heir => ({ id, name: id, relation, birthDate: "1975-03-03", gender: "male" });
const SPOUSE = H("배우자갑", "spouse");
const SPOUSE2 = H("배우자을", "spouse");
const CHILD = H("자녀", "child");

const spouseButton = () => screen.getByRole("button", { name: /배우자$/ });
const reason = () => screen.queryByTestId("heir-spouse-taken-reason");

const openPicker = (heirs: Heir[]) => {
  render(<HeirComposition heirs={heirs} onChange={() => {}} deathDate="2025-06-01" />);
  fireEvent.click(screen.getByRole("button", { name: "+ 상속인 추가" }));
  fireEvent.click(screen.getByRole("button", { name: /^👥\s*상속인$/ }));
};

const editor = (heir: Heir, heirs: Heir[]) => {
  const onUpdate = vi.fn();
  render(<HeirEditor heir={heir} index={0} allHeirs={heirs} deathDate="2025-06-01" onUpdate={onUpdate} onRemove={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "관계 변경" }));
  return onUpdate;
};
const inPicker = () => within(screen.getByTestId("heir-relation-picker-0"));

describe("추가 picker", () => {
  it("T9 상속인 0명 — 「배우자」 활성, 사유 없음", () => {
    openPicker([]);
    expect((spouseButton() as HTMLButtonElement).disabled).toBe(false);
    expect(reason()).toBeNull();
  });

  it("T10 배우자 1명 — 「배우자」 비활성 + 사유, 「자녀」 활성", () => {
    openPicker([SPOUSE]);
    expect((spouseButton() as HTMLButtonElement).disabled).toBe(true);
    expect(reason()!.textContent).toBe(SPOUSE_TAKEN_REASON);
    expect((screen.getByRole("button", { name: /자녀$/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("편집 카드 「관계 변경」", () => {
  it("T11 다른 배우자 카드가 있으면 비활성 — 눌러도 바뀌지 않는다", () => {
    const onUpdate = editor(CHILD, [CHILD, SPOUSE]);
    const button = inPicker().getByRole("button", { name: /배우자$/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(reason()!.textContent).toBe(SPOUSE_TAKEN_REASON);
    fireEvent.click(button);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("T12 유일한 배우자 카드 — 「배우자」는 활성(현재), 사유 없음", () => {
    editor(SPOUSE, [SPOUSE, CHILD]);
    const button = inPicker().getByRole("button", { name: /배우자/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain("현재");
    expect(reason()).toBeNull();
  });

  it("T13 옛 이력 [배우자, 배우자] — 수유자로 바꾸면 차단 문구가 사라진다", () => {
    const state: { heirs: Heir[] } = { heirs: [SPOUSE, SPOUSE2, CHILD] };
    function Harness() {
      const [heirs, setHeirs] = useState(state.heirs);
      return (
        <HeirEditor
          heir={heirs[1]}
          index={1}
          allHeirs={heirs}
          deathDate="2025-06-01"
          onUpdate={(next) => {
            state.heirs = heirs.map((h) => (h.id === next.id ? next : h));
            setHeirs(state.heirs);
          }}
          onRemove={() => {}}
        />
      );
    }
    render(<Harness />);
    const step = () => collectStepErrors(0, { ...INITIAL_FORM, deathDate: "2025-06-01", heirs: state.heirs });
    expect(step()).toContain(MULTIPLE_SPOUSE_MESSAGE);
    fireEvent.click(screen.getByRole("button", { name: "관계 변경" }));
    fireEvent.click(within(screen.getByTestId("heir-relation-picker-1")).getByRole("button", { name: /수유자$/ }));
    expect(state.heirs[1].relation).toBe("legatee");
    expect(step()).not.toContain(MULTIPLE_SPOUSE_MESSAGE);
  });
});
