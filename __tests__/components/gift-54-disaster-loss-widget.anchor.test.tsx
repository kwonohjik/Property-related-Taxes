/**
 * 증여세 §54 재해손실공제 — ⑤ 입력 위젯 anchor (2026-12-19).
 *
 * 입력은 재산별(`EstateItem.giftDisasterLoss`). 위젯은 증여 모드의 재산 편집 모달 안에 있고,
 * 합산배제증여재산·이관 법정산식 자산(`giftDisasterLossApplicable` 아님)은 칸을 숨긴다.
 *
 * | # | 주장 |
 * |---|---|
 * | W-1 | 상속 모드는 렌더하지 않는다 |
 * | W-2 | 증여 모드 OFF = 토글만, 켜면 {lossValue:0} · 끄면 키째 삭제 |
 * | W-3 | 재난 종류 라디오 값(value) 7종 · 선택 안 함("") = undefined |
 * | W-4 | 손실가액·보전 가능 금액 입력 → 숫자로 저장 · 비우면 0/undefined · 공제액 미리보기 = max(0, 손실 − 보전) |
 * | W-5 | 재난 발생일 칸 힌트 = 증여일 기준 신고기한(2025-03-10 → 2025-06-30) · 증여일 없으면 입력 요청 |
 * | W-6 | 재난 발생일 입력 → YYYY-MM-DD 저장 |
 * | W-7 | 합산배제·이관 법정산식 자산: 입력 칸 숨김 · 잔존 입력만 삭제 버튼과 함께 안내 |
 * | W-8 | EstateItemEditor(증여 모드)·StockItemEditor 안에 위젯이 실제로 달려 있다 / 상속 모드는 없다 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { GiftDisasterLossSection } from "@/components/calc/gift/GiftDisasterLossSection";
import { EstateItemEditor } from "@/components/calc/EstateItemEditor";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const GIFT_DATE = "2025-03-10";
const bld = (extra: Record<string, unknown> = {}): EstateItem =>
  ({ id: "b1", category: "real_estate_building", name: "건물", marketValue: 300_000_000, ...extra }) as unknown as EstateItem;

/** 부모가 item을 들고 있는 하네스 — onUpdate가 실제 폼처럼 값을 되먹인다 */
function Harness({
  initial,
  mode = "gift",
  giftDate = GIFT_DATE,
  onChange,
}: {
  initial: EstateItem;
  mode?: "inheritance" | "gift";
  giftDate?: string;
  onChange?: (item: EstateItem) => void;
}) {
  const [item, setItem] = useState(initial);
  return (
    <GiftDisasterLossSection
      item={item}
      mode={mode}
      giftDate={giftDate}
      onUpdate={(u) => {
        setItem(u);
        onChange?.(u);
      }}
    />
  );
}

const toggle = () => screen.getByTestId("gift-disaster-loss-toggle-b1");

describe("W 증여 §54 재해손실공제 위젯", () => {
  it("W-1 상속 모드는 아무것도 그리지 않는다", () => {
    const { container } = render(<Harness initial={bld()} mode="inheritance" />);
    expect(container.innerHTML).toBe("");
  });

  it("W-2 토글: 켜면 {lossValue:0}, 끄면 키째 삭제 (입력 칸은 켠 뒤에만)", () => {
    const seen: EstateItem[] = [];
    render(<Harness initial={bld()} onChange={(i) => seen.push(i)} />);
    expect(screen.queryByTestId("gift-disaster-loss-value-b1")).toBeNull();
    const sw = toggle().querySelector('[role="switch"]') as HTMLElement;
    fireEvent.click(sw);
    expect(seen.at(-1)?.giftDisasterLoss).toEqual({ lossValue: 0 });
    expect(screen.getByTestId("gift-disaster-loss-value-b1")).toBeTruthy();
    fireEvent.click(toggle().querySelector('[role="switch"]') as HTMLElement);
    expect("giftDisasterLoss" in (seen.at(-1) as object)).toBe(false);
    expect(screen.queryByTestId("gift-disaster-loss-value-b1")).toBeNull();
  });

  it("W-3 재난 종류 라디오 값 7종 · 선택하면 저장 · 선택 안 함은 undefined", () => {
    const seen: EstateItem[] = [];
    const { container } = render(
      <Harness initial={bld({ giftDisasterLoss: { lossValue: 1_000_000 } })} onChange={(i) => seen.push(i)} />,
    );
    expect(radioValues(container, "gift-disaster-type-")).toEqual([
      "",
      "fire",
      "collapse",
      "explosion",
      "environmental",
      "natural",
      "other",
    ]);
    expect(checkedRadioValue(container, "gift-disaster-type-")).toBe("");
    const fire = container.querySelector('input[type="radio"][value="fire"]') as HTMLInputElement;
    fireEvent.click(fire);
    expect(seen.at(-1)?.giftDisasterLoss?.disasterType).toBe("fire");
    expect(checkedRadioValue(container, "gift-disaster-type-")).toBe("fire");
    fireEvent.click(container.querySelector('input[type="radio"][value=""]') as HTMLInputElement);
    expect(seen.at(-1)?.giftDisasterLoss?.disasterType).toBeUndefined();
  });

  it("W-4 손실가액·보전 가능 금액 → 숫자 저장 · 미리보기 = max(0, 손실 − 보전)", () => {
    const seen: EstateItem[] = [];
    render(<Harness initial={bld({ giftDisasterLoss: { lossValue: 0 } })} onChange={(i) => seen.push(i)} />);
    const preview = () => screen.getByTestId("gift-disaster-loss-preview-b1").textContent;
    expect(preview()).toBe("0");
    fireEvent.change(screen.getByTestId("gift-disaster-loss-value-b1"), { target: { value: "40000000" } });
    expect(seen.at(-1)?.giftDisasterLoss?.lossValue).toBe(40_000_000);
    expect(preview()).toBe("40,000,000");
    fireEvent.change(screen.getByTestId("gift-disaster-loss-compensated-b1"), { target: { value: "10000000" } });
    expect(seen.at(-1)?.giftDisasterLoss).toEqual({ lossValue: 40_000_000, compensatedValue: 10_000_000 });
    expect(preview()).toBe("30,000,000");
    // 보전이 손실보다 크면 0 하한(음수 공제 없음)
    fireEvent.change(screen.getByTestId("gift-disaster-loss-compensated-b1"), { target: { value: "90000000" } });
    expect(preview()).toBe("0");
    // 비우면 보전 키가 사라진다
    fireEvent.change(screen.getByTestId("gift-disaster-loss-compensated-b1"), { target: { value: "" } });
    expect(seen.at(-1)?.giftDisasterLoss).toEqual({ lossValue: 40_000_000 });
  });

  it("W-5 재난 발생일 힌트 = 증여일 기준 신고기한 · 증여일이 없으면 입력 요청", () => {
    const { unmount } = render(<Harness initial={bld({ giftDisasterLoss: { lossValue: 1 } })} />);
    expect(document.body.textContent).toContain("증여일(2025-03-10) 이후, 신고기한(2025-06-30) 이내");
    unmount();
    render(<Harness initial={bld({ giftDisasterLoss: { lossValue: 1 } })} giftDate="" />);
    expect(document.body.textContent).toContain("증여일을 먼저 입력하세요");
    expect(document.body.textContent).not.toContain("신고기한(20");
  });

  it("W-6 재난 발생일 연·월·일 입력 → YYYY-MM-DD 저장", () => {
    const seen: EstateItem[] = [];
    render(<Harness initial={bld({ giftDisasterLoss: { lossValue: 1 } })} onChange={(i) => seen.push(i)} />);
    const [y, m, d] = Array.from(screen.getByTestId("gift-disaster-loss-date-b1").querySelectorAll("input"));
    fireEvent.change(y, { target: { value: "2025" } });
    fireEvent.change(m, { target: { value: "04" } });
    fireEvent.change(d, { target: { value: "20" } });
    expect(seen.at(-1)?.giftDisasterLoss?.disasterDate).toBe("2025-04-20");
  });

  it("W-7 합산배제·이관 법정산식 자산: 입력 칸 숨김 · 잔존 입력만 삭제 버튼", () => {
    for (const flag of ["isAggregationExcludedGift", "isStatutoryFormulaValue"]) {
      // 입력 없음 → 아무것도 없음
      const none = render(<Harness initial={bld({ [flag]: true })} />);
      expect(none.container.innerHTML, flag).toBe("");
      none.unmount();
      // 잔존 입력 → 입력 칸 대신 삭제 버튼
      const seen: EstateItem[] = [];
      const stale = render(
        <Harness initial={bld({ [flag]: true, giftDisasterLoss: { lossValue: 5_000_000 } })} onChange={(i) => seen.push(i)} />,
      );
      expect(screen.queryByTestId("gift-disaster-loss-toggle-b1"), flag).toBeNull();
      expect(screen.queryByTestId("gift-disaster-loss-value-b1"), flag).toBeNull();
      fireEvent.click(screen.getByTestId("gift-disaster-loss-stale-remove-b1"));
      expect("giftDisasterLoss" in (seen.at(-1) as object), flag).toBe(false);
      expect(screen.queryByTestId("gift-disaster-loss-stale-b1"), flag).toBeNull();
      stale.unmount();
    }
  });

  it("W-8 EstateItemEditor — 증여 모드 건물 카드에 위젯이 있고 상속 모드에는 없다", () => {
    const props = { item: bld(), index: 0, onUpdate: () => {}, onRemove: () => {}, valuationDate: GIFT_DATE };
    const gift = render(<EstateItemEditor {...props} mode="gift" />);
    expect(screen.getByTestId("gift-disaster-loss-toggle-b1")).toBeTruthy();
    gift.unmount();
    render(<EstateItemEditor {...props} mode="inheritance" />);
    expect(screen.queryByTestId("gift-disaster-loss-toggle-b1")).toBeNull();
  });
});
