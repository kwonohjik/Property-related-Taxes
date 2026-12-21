/**
 * @vitest-environment jsdom
 *
 * 사전증여 창업자금 행 「10명 이상 신규 고용」 토글 (2026-12-22) — 조특법 §30의5① 괄호(2016.1.1. 이후 증여분 고용 인원별 한도).
 *   - 토글은 창업자금 + 그 행 증여일 2016.1.1. 이후에만(증여세·상속세 모드 공용 GiftRowSpecialTypeCard)
 *   - 켜면 true · 끄면 undefined(한도 검사는 낮은 한도)
 *   - 특례 구분을 창업자금에서 바꾸면 같은 onChange에서 값을 비운다(GiftRowEditor handleSpecialTypeChange)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { hasUserEditedFields } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const row = (over: Partial<PriorGift>): PriorGift => ({
  giftDate: "2023-06-01",
  isHeir: false,
  donor: "father",
  giftAmount: 6_000_000_000,
  giftTaxPaid: 0,
  specialTreatmentType: "startup",
  ...over,
});

function renderGiftMode(gift: PriorGift, onUpdate: (g: PriorGift) => void = () => {}) {
  return render(
    <GiftRowEditor gift={gift} index={0} hideHeader showIsHeir={false} showGiftPhaseA onUpdate={onUpdate} onRemove={() => {}} />,
  );
}

const card = () => screen.queryByTestId("prior-gift-startup-new-hires-0");
const toggle = () => within(card()!).getByRole("switch");

describe("사전증여 창업자금 행 — 10명 이상 신규 고용 토글", () => {
  it("2016.1.1. 이후 창업자금 행에만 보인다(안내에 그 증여일 두 한도)", () => {
    renderGiftMode(row({}));
    expect(card()).not.toBeNull();
    expect(card()!.textContent).toContain("10명 이상 신규 고용 시 100억원, 그 외 50억원");
    expect(card()!.textContent).toContain("꺼져 있으면 50억원 한도로 검사합니다");
    cleanup();
    renderGiftMode(row({ giftDate: "2016-01-01" }));
    expect(card()!.textContent).toContain("10명 이상 신규 고용 시 50억원, 그 외 30억원");
    cleanup();
    renderGiftMode(row({ giftDate: "2015-12-31" }));
    expect(card()).toBeNull();
    cleanup();
    renderGiftMode(row({ specialTreatmentType: "family_business" }));
    expect(card()).toBeNull();
  });

  it("켜면 true · 끄면 undefined", () => {
    const onUpdate = vi.fn();
    renderGiftMode(row({}), onUpdate);
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle());
    expect(onUpdate.mock.lastCall![0].startupNewHiresAtLeast10).toBe(true);
    cleanup();
    const onUpdate2 = vi.fn();
    renderGiftMode(row({ startupNewHiresAtLeast10: true }), onUpdate2);
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle());
    expect(onUpdate2.mock.lastCall![0].startupNewHiresAtLeast10).toBeUndefined();
  });

  it("특례 구분을 일반 증여·가업승계로 바꾸면 고용 표시를 비운다", () => {
    const onUpdate = vi.fn();
    renderGiftMode(row({ startupNewHiresAtLeast10: true }), onUpdate);
    fireEvent.click(screen.getByRole("radio", { name: /가업승계/ }));
    expect(onUpdate.mock.lastCall![0].specialTreatmentType).toBe("family_business");
    expect(onUpdate.mock.lastCall![0].startupNewHiresAtLeast10).toBeUndefined();
  });

  it("이력에서 옮긴 고용 표시를 바꾸면 이력 링크가 풀린다(hasUserEditedFields)", () => {
    const prev = row({ startupNewHiresAtLeast10: true, sourceCalculationId: "h" });
    expect(hasUserEditedFields(prev, { ...prev, startupNewHiresAtLeast10: undefined })).toBe(true);
    expect(hasUserEditedFields(prev, { ...prev })).toBe(false);
  });
});
