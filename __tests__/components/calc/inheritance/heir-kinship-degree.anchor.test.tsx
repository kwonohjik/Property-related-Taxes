/**
 * 촌수 칸(`Heir.kinshipDegree`) — 직계존속·「기타」 상속인 카드에만. 값은 선택지 value로 본다.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HeirEditor, changeHeirRelation } from "@/components/calc/HeirEditor";
import { ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE } from "@/lib/tax-engine/deductions/renunciation-notices";
import { nonPayerAllocationIssues } from "@/lib/calc/inheritance-required-inputs";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { radioValues } from "../../_helpers/radio-values";
import { checkedRadioValue } from "../../_helpers/radio-values";

afterEach(cleanup);

const H = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1945-03-03",
  gender: "female",
  ...over,
});
const M = H("모", "lineal_ascendant", { kinshipDegree: 1 });
const G = H("조모", "lineal_ascendant");
const COUSIN = H("사촌", "other", { isHeir: true });

const editor = (heir: Heir, heirs: Heir[] = [heir]) => {
  cleanup();
  const onUpdate = vi.fn();
  const view = render(
    <HeirEditor heir={heir} index={0} allHeirs={heirs} deathDate="2025-06-01" onUpdate={onUpdate} onRemove={() => {}} />,
  );
  return { onUpdate, container: view.container };
};
const field = () => screen.queryByTestId("heir-degree-0");

describe("촌수 칸", () => {
  it("직계존속 — 1·2·3촌, 고르면 숫자로 저장", () => {
    const { onUpdate, container } = editor(G);
    expect(radioValues(container, "kinshipDegree")).toEqual(["1", "2", "3"]);
    expect(checkedRadioValue(container, "kinshipDegree")).toBeUndefined();
    fireEvent.click(container.querySelector('input[name^="kinshipDegree"][value="2"]')!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ kinshipDegree: 2 }));
  });

  it("「기타」 상속인 — 3·4촌, 저장값이 선택으로 보인다", () => {
    const { container } = editor({ ...COUSIN, kinshipDegree: 4 });
    expect(radioValues(container, "kinshipDegree")).toEqual(["3", "4"]);
    expect(checkedRadioValue(container, "kinshipDegree")).toBe("4");
  });

  it.each([
    ["며느리·사위(상속인 아님)", H("사위", "other", { isHeir: false })],
    ["대습상속인", H("대습", "other", { substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant" })],
    ["자녀", H("자녀", "child")],
    ["형제자매", H("형", "sibling")],
    ["배우자", H("처", "spouse")],
    ["수유자", H("남", "legatee")],
  ])("%s — 칸 없음", (_t, heir) => {
    editor(heir);
    expect(field()).toBeNull();
  });

  it("관계를 바꾸면 촌수를 지운다", () => {
    expect(changeHeirRelation(M, "other").kinshipDegree).toBeUndefined();
    expect(changeHeirRelation({ ...COUSIN, kinshipDegree: 3 }, "lineal_ascendant").kinshipDegree).toBeUndefined();
  });

  it("먼 촌수 카드는 후순위 안내에 §1000② 문구", () => {
    editor({ ...G, kinshipDegree: 2 }, [M, { ...G, kinshipDegree: 2 }]);
    expect(screen.getByTestId("heir-lower-rank-0").textContent).toContain("촌수가 가까운 사람이 선순위");
  });

  it("직계존속 포기로 배우자 단독이면 카드에도 「확인 필요」 고지", () => {
    const renounced = { ...M, isHeir: false };
    editor(renounced, [H("처", "spouse"), renounced, { ...G, kinshipDegree: 2 }]);
    expect(screen.getByText(ASCENDANT_RENOUNCE_SPOUSE_SOLE_NOTICE)).toBeTruthy();
  });
});

describe("먼 촌수에 배분했을 때의 안내", () => {
  const issueFor = (heirs: Heir[]) =>
    nonPayerAllocationIssues({
      heirs,
      estateItems: [{ id: "e", category: "cash", name: "예금", marketValue: 100, heirAllocations: [{ heirId: "조모", amount: 100 }] }],
    } as unknown as InheritanceTaxInput)[0]?.message;

  it("배우자가 있으면 「가까운 촌수가 모두 포기해도」 배우자 단독", () => {
    const message = issueFor([H("처", "spouse"), M, { ...G, kinshipDegree: 2 }]);
    expect(message).toContain("가까운 촌수의 직계존속이 모두 포기해도");
    expect(message).toContain("확인 필요");
  });
});
