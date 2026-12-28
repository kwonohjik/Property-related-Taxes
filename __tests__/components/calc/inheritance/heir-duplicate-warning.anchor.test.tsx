/**
 * ㊸ — 대습상속 카드와 같은 사람으로 보이는 카드는 막지 않고 1단계 화면에 경고를 띄운다.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HeirComposition } from "@/components/calc/HeirComposition";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CHILD: Heir = { id: "a", relation: "child", name: "갑", birthDate: "2001-01-01", gender: "male" };
const SUB: Heir = {
  id: "b",
  relation: "other",
  name: "갑",
  birthDate: "2001-01-01",
  gender: "male",
  substituteGroupId: "g",
  substituteForRelation: "child",
  substituteRole: "descendant",
};

const show = (heirs: Heir[]) => render(<HeirComposition heirs={heirs} onChange={() => {}} deathDate="2025-03-04" />);

describe("상속인 구성 — 대습 카드 겹침 경고", () => {
  it("대습 카드와 생년월일·성명이 같으면 경고", () => {
    show([CHILD, SUB]);
    expect(screen.getByTestId("heir-duplicate-warning").textContent).toContain("확인 필요");
  });

  it.each([
    ["성명이 다름", [CHILD, { ...SUB, name: "을" }]],
    ["대습 카드가 아닌 중복(차단 대상)", [CHILD, { ...CHILD, id: "c" }]],
  ])("%s — 경고 카드 없음", (_t, heirs) => {
    show(heirs as Heir[]);
    expect(screen.queryByTestId("heir-duplicate-warning")).toBeNull();
  });
});
