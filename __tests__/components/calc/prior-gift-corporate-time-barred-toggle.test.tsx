/**
 * 사전증여 행 — 「증여세 부과제척기간 만료」 토글은 영리법인 행에도 보인다(사용자 결정 2026-12-13, 집행기준 28-0-2 ②).
 * 종전에는 영리법인 행에서 숨겼다(「영리법인은 증여세 비과세라 §28 대상 아님」). 증여 모드(showGiftPhaseA)는 계속 숨긴다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const TITLE = "증여세 부과제척기간 만료 (증여세액공제 제외)";
const corp = {
  ...makeEmptyGift(),
  beneficiaryType: "corporate",
  doneeId: "msa",
  giftAmount: 300_000_000,
  corporateGiftComputedTax: 40_000_000,
} as PriorGift;

function mount(gift: PriorGift, onUpdate = vi.fn(), mode: "inheritance" | "gift" = "inheritance") {
  render(
    <GiftRowEditor
      gift={gift}
      index={0}
      hideHeader
      showIsHeir={mode === "inheritance"}
      showGiftPhaseA={mode === "gift"}
      nomineeAggregation={undefined}
      onUpdate={onUpdate}
      onRemove={() => {}}
    />,
  );
  return onUpdate;
}

describe("영리법인 행 — 제척기간 만료 토글", () => {
  it("상속 모드 영리법인 행에 토글이 있다", () => {
    mount(corp);
    expect(screen.getByText(TITLE)).toBeTruthy();
  });

  it("켜면 giftTaxTimeBarred=true를 올린다", () => {
    const onUpdate = mount(corp);
    fireEvent.click(screen.getByLabelText(TITLE));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ giftTaxTimeBarred: true }));
  });

  it("증여 모드(showGiftPhaseA)는 계속 숨긴다", () => {
    mount(corp, vi.fn(), "gift");
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});
