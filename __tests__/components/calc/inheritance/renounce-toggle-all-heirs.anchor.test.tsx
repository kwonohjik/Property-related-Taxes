/**
 * A4 — 손자녀·4촌·대습상속인 카드의 「상속포기」 칸(`Heir.renounced`)과 안내, 관계를 바꿀 때의 정리.
 * 종전에는 칸이 없어 카드를 남기고 배분을 옮기게 했고, 같은 순위 전원 포기는 계산할 수 없었다.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HeirEditor, changeHeirRelation } from "@/components/calc/HeirEditor";
import { GiftRowManualDoneeBlock } from "@/components/calc/prior-gift/GiftRowManualDoneeBlock";
import { clearSubstitutePatch, toSubstituteHeir } from "@/lib/calc/substitute-group-id";
import { SUBSTITUTE_PARTIAL_RENOUNCE_NOTICE } from "@/lib/tax-engine/deductions/renunciation-notices";
import { SUBSTITUTE_RENOUNCE_SKIP_SURCHARGE_NOTICE as SKIP } from "@/lib/tax-engine/deductions/renunciation-notices";
import { SUBSTITUTE_RENOUNCE_SPOUSE_SOLE_NOTICE } from "@/lib/tax-engine/deductions/renunciation-notices";
import { renunciationNotices } from "@/lib/tax-engine/deductions/renunciation-notices";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const H = (id: string, relation: Heir["relation"], over: Partial<Heir> = {}): Heir => ({
  id,
  name: id,
  relation,
  birthDate: "1975-03-03",
  gender: "male",
  ...over,
});
const CHILD = H("자녀", "child");
const OUT_CHILD = H("자녀", "child", { isHeir: false });
const GRAND = H("손자", "legatee", { birthDate: "2001-01-01", isGenerationSkipBeneficiary: true });
const COUSIN = H("사촌", "other", { isHeir: true });
const sub = (id: string, over: Partial<Heir> = {}) =>
  H(id, "other", { isHeir: false, substituteGroupId: "g", substituteForRelation: "child", substituteRole: "descendant", ...over });

const editor = (heir: Heir, heirs: Heir[]) => {
  cleanup();
  const onUpdate = vi.fn();
  render(<HeirEditor heir={heir} index={0} allHeirs={heirs} deathDate="2025-03-04" onUpdate={onUpdate} onRemove={() => {}} />);
  return onUpdate;
};
const toggle = () => screen.queryByRole("switch", { name: /^상속포기/ });

describe("「상속포기」 칸", () => {
  it.each([
    ["손자녀(상속인)", GRAND, [OUT_CHILD, GRAND], { renounced: true }],
    ["4촌", COUSIN, [COUSIN], { renounced: true, isHeir: true }],
    ["대습상속인", sub("대습"), [CHILD, sub("대습")], { renounced: true, isHeir: false }],
  ])("%s — 칸이 있고 renounced로 저장한다", (_t, heir, heirs, saved) => {
    const onUpdate = editor(heir, heirs);
    fireEvent.click(toggle()!);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining(saved));
  });

  it.each([
    ["상속인이 아닌 손자녀(자녀가 상속)", GRAND, [CHILD, GRAND]],
    ["상속인이 아닌 수유자", H("남", "legatee"), [CHILD]],
    ["비상속인 기타(며느리·사위)", H("사위", "other", { isHeir: false }), [CHILD]],
  ])("%s — 칸 없음", (_t, heir, heirs) => {
    editor(heir, [...heirs.filter((h) => h.id !== heir.id), heir]);
    expect(toggle()).toBeNull();
  });

  it("대습 그룹 일부 포기 카드에는 「확인 필요」를 적는다", () => {
    const b1 = sub("b1", { renounced: true });
    editor(b1, [CHILD, b1, sub("b2")]);
    expect(screen.getByTestId("heir-substitute-renounce-notice-0").textContent).toBe(SUBSTITUTE_PARTIAL_RENOUNCE_NOTICE + SKIP);
  });
});

describe("고지", () => {
  const spouse = H("처", "spouse", { gender: "female" });
  it.each([
    ["일부 포기", [CHILD, sub("b1", { renounced: true }), sub("b2")], [SUBSTITUTE_PARTIAL_RENOUNCE_NOTICE, SKIP]],
    ["그룹 전원 포기 · 자녀 남음", [spouse, CHILD, sub("b1", { renounced: true })], [SKIP]],
    ["형제자매를 갈음한 대습(조카) 포기 — §27 안내 없음", [spouse, sub("n1", { renounced: true, substituteForRelation: "sibling" })], []],
    ["자녀·대습 전원 포기 → 배우자 단독", [spouse, OUT_CHILD, sub("b1", { renounced: true })], [SUBSTITUTE_RENOUNCE_SPOUSE_SOLE_NOTICE, SKIP]],
    ["포기 없음", [spouse, CHILD, sub("b1")], []],
  ])("%s", (_t, heirs, expected) => {
    expect(renunciationNotices(heirs)).toEqual(expected);
  });
});

describe("관계를 바꾸면 포기 표시를 남기지 않는다", () => {
  it.each([
    ["관계 변경", () => changeHeirRelation(sub("x", { renounced: true }), "child")],
    ["대습으로 바꾸기", () => toSubstituteHeir({ ...GRAND, renounced: true })],
    ["대습 끄기", () => ({ ...sub("x", { renounced: true }), ...clearSubstitutePatch(sub("x", { renounced: true })) })],
  ])("%s", (_t, run) => {
    expect(run().renounced).toBeUndefined();
  });
});

it("수증자를 안 고른 「상속인에게 증여」 행 — 「상속포기」를 켜고 고르라고 한다", () => {
  const gift = { giftDate: "2020-01-01", isHeir: true, giftAmount: 100_000_000, giftTaxPaid: 0 } as PriorGift;
  render(
    <GiftRowManualDoneeBlock
      gift={gift} index={0} list={[gift]} heirs={[COUSIN]} deathDate="2025-03-04"
      onNameChange={() => {}} onIsHeirChange={() => {}} onRelationChange={() => {}}
    />,
  );
  const text = screen.getByTestId("gift-manual-heir-without-donee-block").textContent!;
  expect(text).toContain("손자녀·4촌·대습상속인 포함");
  expect(text).not.toContain("칸이 없습니다");
});
