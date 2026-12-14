/**
 * @vitest-environment jsdom
 *
 * 상속세 사전증여 카드 — §53의2 혼인·출산 공제를 입력하면 기납부 증여세 자동값을 다시 계산 (2026-12-14 사전증여 리뷰 확정 3번).
 * 수정 전: 블록이 marriageBirthDeduction만 바꾸고 세액은 §53만 뺀 값(20,000,000) 그대로였다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const base: PriorGift = {
  giftDate: "2024-06-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 200_000_000,
  giftTaxPaid: 20_000_000, // (2억 − 5천만) → 1억×10% + 5천만×20%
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
      heirs={[]}
      onUpdate={onUpdate}
      onRemove={() => {}}
    />,
  );
  return onUpdate;
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift;
const mbInput = () => {
  const label = screen.getByText("§53의2 적용액 (혼인·출산 합산 최대 1억)", { selector: "label" });
  return label.parentElement!.querySelector("input") as HTMLInputElement;
};

describe("§53의2 입력 → 기납부 증여세 자동값", () => {
  it("혼인 공제 1억 → (2억 − 5천만 − 1억) × 10% = 5,000,000", () => {
    const onUpdate = renderInh(base);
    fireEvent.change(mbInput(), { target: { value: "100000000" } });
    expect(last(onUpdate)).toMatchObject({ marriageBirthDeduction: 100_000_000, giftTaxPaid: 5_000_000 });
  });

  it("직접 친 기납부 증여세는 그대로 둔다", () => {
    const onUpdate = renderInh({ ...base, giftTaxPaid: 7_000_000, priorGiftTaxSource: "manual" });
    fireEvent.change(mbInput(), { target: { value: "100000000" } });
    expect(last(onUpdate)).toMatchObject({ marriageBirthDeduction: 100_000_000, giftTaxPaid: 7_000_000 });
  });
});
