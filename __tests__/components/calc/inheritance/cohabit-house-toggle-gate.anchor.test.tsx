/**
 * Anchor — 주택 카드 「동거주택 공제 대상 (§23의2)」 토글 활성 조건 (2026-12-18)
 *
 * 동거주택 지분이 없으면 ⑧·⑫가 계산을 막는다(cohabitShareIssue). 그래서 토글 활성 조건이 엔진 판정과 어긋나면
 * 적격 상속인이 공제 경로를 잃거나, 남은 지정을 풀 수 없어 1단계에 갇힌다.
 *
 *   TG-1 대습 손자녀(relation "other" · substituteRole "descendant") 동거 선언 → 토글 활성
 *        (종전 술어는 relation === "child"만 봐서 비활성 — 엔진 isCohabitDeductionEligibleRelation은 적격)
 *   TG-2 2022.1.1. 이후 상속 · 대습상속인이 된 직계비속의 배우자 동거 선언 → 토글 활성
 *   TG-3 동거 상속인 없음 + 주택 지정 OFF → 토글 비활성(켤 수 없음)
 *   TG-4 동거 상속인 없음 + 주택 지정 ON(동거 선언을 해제한 뒤 남은 지정) → 토글 활성(끌 수 있음)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { EstateItemEditor } from "@/components/calc/EstateItemEditor";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const house = (over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "h1",
    category: "real_estate_apartment",
    name: "동거주택",
    marketValue: 500_000_000,
    mortgageAmount: 1, // 담보·임대 섹션 초기 ON — 동거주택 토글이 그 안에 있다
    ...over,
  }) as EstateItem;

function cohabitSwitch(item: EstateItem, heirs: Heir[], valuationDate = "2024-03-01") {
  render(
    <EstateItemEditor
      item={item}
      index={0}
      onUpdate={vi.fn()}
      onRemove={vi.fn()}
      mode="inheritance"
      heirs={heirs}
      valuationDate={valuationDate}
    />,
  );
  return screen.getByRole("switch", { name: /동거주택 공제 대상/ });
}

const isDisabled = (el: HTMLElement) =>
  el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled");

describe("주택 카드 §23의2 동거주택 토글 활성 조건", () => {
  it("TG-1 대습 손자녀 동거 선언 → 활성", () => {
    const grandchild: Heir = {
      id: "g1",
      name: "손자",
      relation: "other",
      substituteGroupId: "grp",
      substituteRole: "descendant",
      substituteForRelation: "child",
      isCohabitant: true,
    } as Heir;
    expect(isDisabled(cohabitSwitch(house(), [grandchild]))).toBe(false);
  });

  it("TG-2 2022 이후 상속 · 대습상속인 배우자 동거 선언 → 활성", () => {
    const daughterInLaw: Heir = {
      id: "d1",
      name: "며느리",
      relation: "other",
      isSubstituteInheritance: true,
      isCohabitant: true,
    } as Heir;
    expect(isDisabled(cohabitSwitch(house(), [daughterInLaw], "2024-03-01"))).toBe(false);
  });

  it("TG-3 동거 상속인 없음 + 지정 OFF → 비활성", () => {
    const son: Heir = { id: "s1", name: "아들", relation: "child" } as Heir;
    expect(isDisabled(cohabitSwitch(house(), [son]))).toBe(true);
  });

  it("TG-4 동거 상속인 없음 + 지정 ON → 활성(남은 지정을 끌 수 있다)", () => {
    const son: Heir = { id: "s1", name: "아들", relation: "child" } as Heir;
    expect(isDisabled(cohabitSwitch(house({ isCohabitantHouse: true }), [son]))).toBe(false);
  });
});
