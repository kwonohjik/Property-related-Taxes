import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PresumedInheritanceInput } from "@/components/calc/inheritance/PresumedInheritanceInput";
import { PresumedInheritanceTable } from "@/components/calc/results/source-summary/PresumedInheritanceTable";
import { evaluatePresumedInheritance } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedCategory, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** §15 1년 이내분 확인 금액 칸 · 제외 이유 · 결과표 열 (계획서 inheritance-presumed-item-rows PR-1) */
const M = 1_000_000;
const DEATH = "2023-10-15";
const item = (category: PresumedCategory, y1: number, y2: number, verified: number, within1Y?: number): PresumedInheritanceItem => ({
  id: category, category, amountWithin1Y: y1 * M, amountWithin2Y: y2 * M, verifiedUseAmount: verified * M,
  ...(within1Y === undefined ? {} : { verifiedUseAmountWithin1Y: within1Y * M }),
});
afterEach(cleanup);

describe("결과표", () => {
  const renderTable = (items: PresumedInheritanceItem[]) =>
    render(<PresumedInheritanceTable presumedItems={items} resultItems={evaluatePresumedInheritance(items, DEATH).items} />);
  const cells = (testId: string) => within(screen.getByTestId(testId)).getAllByRole("cell").map((c) => c.textContent);

  it("교재 사례 4 — 미소명 금액·기간별 합계·제외 이유", () => {
    renderTable([item("real_estate", 180, 790, 300), item("deposit", 190, 0, 0), item("other_asset", 350, 0, 300)]);
    expect(cells("presumed-result-row-real_estate").slice(1)).toEqual([
      "180,000,000", "790,000,000", "970,000,000", "300,000,000", "30.9%", "670,000,000", "194,000,000", "476,000,000",
    ]);
    expect(cells("presumed-result-row-deposit").slice(1)).toEqual(["190,000,000", "0", "0", "-", "-", "-", "-", "0"]);
    expect(screen.queryByTestId("presumed-result-reason-real_estate")).toBeNull();
    expect(screen.getByTestId("presumed-result-reason-deposit").textContent).toContain("2억원에 못 미치고");
    expect(screen.getByTestId("presumed-result-reason-other_asset").textContent).toContain("기준금액 70,000,000원 이하라");
    expect(cells("presumed-result-total").slice(1)).toEqual([
      "720,000,000", "790,000,000", "1,320,000,000", "600,000,000", "", "720,000,000", "264,000,000", "476,000,000",
    ]);
  });

  it("1년만 발동 — 실제로 뺀 확인 금액만 표시하고 빠진 금액을 알린다", () => {
    renderTable([item("real_estate", 300, 100, 100, 0)]);
    expect(cells("presumed-result-row-real_estate").slice(1)).toEqual([
      "300,000,000", "100,000,000", "300,000,000", "0", "0.0%", "300,000,000", "60,000,000", "240,000,000",
    ]);
    expect(screen.getByTestId("presumed-result-reason-real_estate").textContent).toContain("100,000,000원은 빼지 않습니다");
  });
});

describe("편집 창", () => {
  function Harness({ initial }: { initial: PresumedInheritanceItem }) {
    const [items, setItems] = useState([initial]);
    return (
      <>
        <PresumedInheritanceInput items={items} heirs={[]} deathDate={DEATH} onChange={setItems} />
        <output data-testid="state">{JSON.stringify(items[0])}</output>
      </>
    );
  }
  const open = (initial: PresumedInheritanceItem) => {
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByTestId(`presumed-table-row-${initial.id}`));
    return screen.getByTestId("presumed-edit-dialog");
  };
  const state = () => JSON.parse(screen.getByTestId("state").textContent!) as PresumedInheritanceItem;

  it("비움 → 입력 필요 / 0 → 240 / 다시 지움 → 입력 필요 (0과 빈칸을 구분)", () => {
    const dialog = open(item("real_estate", 300, 100, 100));
    const input = screen.getByTestId("presumed-verified-within-1y") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(screen.getByTestId("presumed-item-issue").textContent).toContain("1년 이내분을 입력하세요");
    expect(dialog.textContent).not.toContain("추정상속재산 가산 =");

    fireEvent.change(input, { target: { value: "0" } });
    expect(state().verifiedUseAmountWithin1Y).toBe(0);
    expect(input.value).toBe("0");
    expect(dialog.textContent).toContain("추정상속재산 가산 = 240,000,000");
    expect(screen.queryByTestId("presumed-item-issue")).toBeNull();

    fireEvent.change(input, { target: { value: "" } });
    expect("verifiedUseAmountWithin1Y" in state()).toBe(false);
    expect(screen.getByTestId("presumed-item-issue")).toBeTruthy();
  });

  it("묻지 않는 조건이면 칸이 없고, 기존 입력칸 3개의 placeholder 순서를 지킨다", () => {
    const dialog = open(item("real_estate", 300, 250, 100));
    expect(screen.queryByTestId("presumed-verified-within-1y")).toBeNull();
    expect(within(dialog).getAllByPlaceholderText("0").map((e) => (e as HTMLInputElement).value)).toEqual([
      "300,000,000", "250,000,000", "100,000,000",
    ]);
  });

  it("미발동이면 이유를 보여 준다", () => {
    open(item("deposit", 190, 0, 0));
    expect(screen.getByTestId("presumed-reasons").textContent).toContain("5억원에 못 미쳐 추정하지 않습니다");
    expect(screen.getByTestId("presumed-reason-deposit").textContent).toContain("추정하지 않습니다");
  });
});
