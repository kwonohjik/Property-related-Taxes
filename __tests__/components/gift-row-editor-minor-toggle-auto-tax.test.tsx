/**
 * @vitest-environment jsdom
 *
 * 상속세 사전증여 카드 — 「증여 당시 미성년이었음」 토글을 바꾸면 기납부 증여세 자동값을 다시 계산 (사용자 결정 2026-12-16, 한계 3).
 * 수정 전: 토글은 doneeWasMinorAtGift만 저장하고 세액은 성년 추정값 그대로였다(자동 행은 토글을 읽지도 않았다).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const base: PriorGift = {
  giftDate: "2018-03-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 30_000_000,
  giftTaxPaid: 0, // 성년 5천만 공제 → 0
  priorGiftTaxSource: "auto",
};

function renderInh(gift: PriorGift) {
  const onUpdate = vi.fn();
  render(
    <GiftRowEditor
      gift={gift}
      index={0}
      hideHeader
      showIsHeir
      showGiftPhaseA={false}
      siblings={[gift]}
      heirs={[{ id: "c1", name: "자녀", relation: "child" }]}
      onUpdate={onUpdate}
      onRemove={() => {}}
    />,
  );
  return onUpdate;
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift;
const toggle = () => screen.getByRole("switch", { name: /^증여 당시 미성년이었음/ });

describe("미성년 토글 → 기납부 증여세 자동값", () => {
  it("켜면 (3천만 − 미성년 2천만) × 10% = 1,000,000", () => {
    const onUpdate = renderInh(base);
    fireEvent.click(toggle());
    expect(last(onUpdate)).toMatchObject({ doneeWasMinorAtGift: true, giftTaxPaid: 1_000_000 });
  });

  it("끄면 성년 한도로 0", () => {
    const onUpdate = renderInh({ ...base, doneeWasMinorAtGift: true, giftTaxPaid: 1_000_000 });
    fireEvent.click(toggle());
    expect(last(onUpdate)).toMatchObject({ doneeWasMinorAtGift: undefined, giftTaxPaid: 0 });
  });

  it("직접 친 기납부 증여세는 그대로 둔다", () => {
    const onUpdate = renderInh({ ...base, giftTaxPaid: 7_000_000, priorGiftTaxSource: "manual" });
    fireEvent.click(toggle());
    expect(last(onUpdate)).toMatchObject({ doneeWasMinorAtGift: true, giftTaxPaid: 7_000_000 });
  });
});
