/**
 * @vitest-environment jsdom
 *
 * ⑤ 사전증여 특례 행 관계 — GiftRowEditor 안내(RO2612 별건 2 · 결정 가). 차단은 ⑧·⑫가 같은 헬퍼로 한다
 * (`lib/calc/special-treatment-relation-rule.ts`). 화면은 값을 바꾸지 않고 미리 알린다.
 *   - 상속 모드: 수증자(상속인)가 자녀·대습 손자녀·세대생략 수유자가 아니면 amber 경고, 손자녀면 요건 안내 1줄.
 *   - 증여 모드: 행의 증여자가 부·모·조부모가 아니면 amber 경고.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { PRIOR_SPECIAL_RELATION_MESSAGE } from "@/lib/calc/special-treatment-relation-rule";
import { PRIOR_SPECIAL_GRANDCHILD_NOTE } from "@/lib/calc/special-treatment-relation-rule";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};

const HEIRS = [
  { id: "child", relation: "child" },
  { id: "sibling", relation: "sibling" },
  { id: "subDesc", relation: "other", substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant" },
  { id: "genSkip", relation: "legatee", isGenerationSkipBeneficiary: true },
] as Heir[];

const base: PriorGift = { giftDate: "2015-06-01", isHeir: true, giftAmount: 300_000_000, giftTaxPaid: 0, specialTreatmentType: "startup" };

const inhRow = (doneeId: string, over: Partial<PriorGift> = {}) =>
  render(
    <GiftRowEditor
      gift={{ ...base, doneeId, ...over }}
      index={0}
      hideHeader
      showIsHeir
      showGiftPhaseA={false}
      showSpecialType
      onUpdate={noop}
      onRemove={noop}
      heirs={HEIRS}
    />,
  );

const giftRow = (donor: GiftDonorRelation) =>
  render(
    <GiftRowEditor
      gift={{ ...base, isHeir: false, donor }}
      index={0}
      hideHeader
      showIsHeir={false}
      showGiftPhaseA
      onUpdate={noop}
      onRemove={noop}
    />,
  );

describe("상속 모드 — 수증자 관계", () => {
  it("형제자매 수증자: 경고(⑧·⑫ 차단 문구) · 손자녀 안내 없음", () => {
    inhRow("sibling");
    expect(screen.getByTestId("prior-gift-special-relation").textContent).toContain(PRIOR_SPECIAL_RELATION_MESSAGE);
    expect(screen.queryByTestId("prior-gift-special-grandchild")).toBeNull();
  });
  it.each(["subDesc", "genSkip"])("손자녀(%s): 요건 안내 1줄 · 경고 없음", (id) => {
    inhRow(id);
    expect(screen.getByTestId("prior-gift-special-grandchild").textContent).toBe(PRIOR_SPECIAL_GRANDCHILD_NOTE);
    expect(screen.queryByTestId("prior-gift-special-relation")).toBeNull();
  });
  it("자녀·일반 증여 행: 아무것도 없음", () => {
    inhRow("child");
    expect(screen.queryByTestId("prior-gift-special-relation")).toBeNull();
    expect(screen.queryByTestId("prior-gift-special-grandchild")).toBeNull();
    cleanup();
    inhRow("sibling", { specialTreatmentType: undefined });
    expect(screen.queryByTestId("prior-gift-special-relation")).toBeNull();
  });
});

describe("증여 모드 — 행의 증여자", () => {
  it.each(["sibling", "spouse"] as GiftDonorRelation[])("%s: 경고", (donor) => {
    giftRow(donor);
    expect(screen.getByTestId("prior-gift-special-relation").textContent).toContain(PRIOR_SPECIAL_RELATION_MESSAGE);
  });
  it.each(["father", "mother", "grandparent"] as GiftDonorRelation[])("%s: 경고 없음", (donor) => {
    giftRow(donor);
    expect(screen.queryByTestId("prior-gift-special-relation")).toBeNull();
    expect(screen.queryByTestId("prior-gift-special-grandchild")).toBeNull();
  });
});
