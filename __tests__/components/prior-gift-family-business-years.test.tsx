/**
 * @vitest-environment jsdom
 *
 * 사전증여 가업승계 행 「부모 가업 영위기간」 칸 (2026-12-21) — 조특법 §30의6① 각 호(2023.1.1. 이후 증여분 영위기간별 한도).
 *   - 칸은 가업승계 + 그 행 증여일 2023.1.1. 이후에만(증여세·상속세 모드 공용 GiftRowSpecialTypeCard)
 *   - 완성된 햇수(정수)만 — 소수점 아래는 버린다(⑫ int) · 빈칸이면 undefined(한도 검사 10년 기준)
 *   - 특례 구분을 가업승계에서 바꾸면 같은 onChange에서 값을 비운다(GiftRowEditor handleSpecialTypeChange)
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { hasUserEditedFields } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const row = (over: Partial<PriorGift>): PriorGift => ({
  giftDate: "2023-06-01",
  isHeir: false,
  donor: "father",
  giftAmount: 30_000_000_000,
  giftTaxPaid: 0,
  specialTreatmentType: "family_business",
  ...over,
});

function renderGiftMode(gift: PriorGift, onUpdate: (g: PriorGift) => void = () => {}) {
  return render(
    <GiftRowEditor gift={gift} index={0} hideHeader showIsHeir={false} showGiftPhaseA onUpdate={onUpdate} onRemove={() => {}} />,
  );
}

const yearsInput = () => screen.queryByTestId("prior-gift-family-business-years-0") as HTMLInputElement | null;

describe("사전증여 가업승계 행 — 부모 가업 영위기간 칸", () => {
  it("2023.1.1. 이후 가업승계 행에만 보인다(안내에 영위기간별 한도·빈칸 10년)", () => {
    renderGiftMode(row({}));
    expect(yearsInput()).not.toBeNull();
    expect(document.body.textContent).toContain("10년 이상 300억원 / 20년 이상 400억원 / 30년 이상 600억원");
    expect(document.body.textContent).toContain("비워두면 10년(300억원 한도)으로 검사합니다");
    cleanup();
    renderGiftMode(row({ giftDate: "2022-12-31" }));
    expect(yearsInput()).toBeNull();
    cleanup();
    renderGiftMode(row({ specialTreatmentType: "startup" }));
    expect(yearsInput()).toBeNull();
  });

  it("입력은 완성된 햇수 — 25 → 25 · 25.7 → 25 · 빈칸 → undefined", () => {
    const onUpdate = vi.fn();
    renderGiftMode(row({}), onUpdate);
    fireEvent.change(yearsInput()!, { target: { value: "25" } });
    expect(onUpdate.mock.lastCall![0].familyBusinessYears).toBe(25);
    fireEvent.change(yearsInput()!, { target: { value: "25.7" } });
    expect(onUpdate.mock.lastCall![0].familyBusinessYears).toBe(25);
    cleanup();
    const onUpdate2 = vi.fn();
    renderGiftMode(row({ familyBusinessYears: 25 }), onUpdate2);
    expect(yearsInput()!.value).toBe("25");
    fireEvent.change(yearsInput()!, { target: { value: "" } });
    expect(onUpdate2.mock.lastCall![0].familyBusinessYears).toBeUndefined();
  });

  it("특례 구분을 일반 증여·창업자금으로 바꾸면 영위기간을 비운다", () => {
    const onUpdate = vi.fn();
    renderGiftMode(row({ familyBusinessYears: 30 }), onUpdate);
    fireEvent.click(screen.getByRole("radio", { name: /창업자금/ }));
    expect(onUpdate.mock.lastCall![0].specialTreatmentType).toBe("startup");
    expect(onUpdate.mock.lastCall![0].familyBusinessYears).toBeUndefined();
  });

  it("이력에서 옮긴 영위기간을 고치면 이력 링크가 풀린다(hasUserEditedFields)", () => {
    const prev = row({ familyBusinessYears: 25, sourceCalculationId: "h" });
    expect(hasUserEditedFields(prev, { ...prev, familyBusinessYears: 12 })).toBe(true);
    expect(hasUserEditedFields(prev, { ...prev, familyBusinessYears: undefined })).toBe(true);
    expect(hasUserEditedFields(prev, { ...prev })).toBe(false);
  });
});
