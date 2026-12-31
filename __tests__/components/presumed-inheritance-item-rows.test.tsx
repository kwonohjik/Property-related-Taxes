import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PresumedInheritanceInput } from "@/components/calc/inheritance/PresumedInheritanceInput";
import { PresumedInheritanceTable } from "@/components/calc/results/source-summary/PresumedInheritanceTable";
import { evaluatePresumedInheritance } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedCategory, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** §15 재산별 명세 — 편집 창 행 입력과 결과표 재산별 행 (계획서 inheritance-presumed-item-rows PR-2) */
const M = 1_000_000;
const DEATH = "2023-10-15";
const blank = (category: PresumedCategory): PresumedInheritanceItem => ({ id: category, category, amountWithin1Y: 0, amountWithin2Y: 0, verifiedUseAmount: 0 });
afterEach(cleanup);

function Harness({ initial, deathDate }: { initial: PresumedInheritanceItem; deathDate?: string }) {
  const [items, setItems] = useState([initial]);
  return (
    <>
      <PresumedInheritanceInput items={items} heirs={[]} deathDate={deathDate} onChange={setItems} />
      <output data-testid="state">{JSON.stringify(items[0])}</output>
    </>
  );
}
const open = (initial: PresumedInheritanceItem, deathDate: string | undefined = DEATH) => {
  const ui = render(<Harness initial={initial} deathDate={deathDate} />);
  fireEvent.click(screen.getByTestId(`presumed-table-row-${initial.id}`));
  return ui;
};
const state = () => JSON.parse(screen.getByTestId("state").textContent!) as PresumedInheritanceItem;
const fillRow = (i: number, name: string, [y, m, d]: string[], amount: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${i + 1}번째 행 (재산명|채권자·종류)$`)), { target: { value: name } });
  const date = within(screen.getByTestId(`presumed-row-date-${i}`));
  fireEvent.change(date.getByLabelText("연도"), { target: { value: y } });
  fireEvent.change(date.getByLabelText("월"), { target: { value: m } });
  fireEvent.change(date.getByLabelText("일"), { target: { value: d } });
  fireEvent.change(screen.getByTestId(`presumed-row-amount-${i}`), { target: { value: amount } });
};

describe("편집 창 — 재산별 명세", () => {
  it("행을 넣으면 기간이 자동으로 나뉘고 합계에 더해진다. 모두 지우면 rows가 없어진다", () => {
    open({ ...blank("real_estate"), amountWithin1Y: 50 * M });
    const dialog = screen.getByTestId("presumed-edit-dialog");
    expect(within(dialog).getAllByPlaceholderText("0")).toHaveLength(3);
    fireEvent.click(screen.getByTestId("presumed-row-add"));
    expect(screen.getByTestId("presumed-row-period-0").textContent).toBe("날짜 입력 필요");
    expect(screen.getByTestId("presumed-item-issue").textContent).toContain("1번째 행의 받은 날을 입력하세요");
    fillRow(0, "갑토지", ["2022", "10", "15"], "250000000");
    fireEvent.click(screen.getByTestId("presumed-row-add"));
    fillRow(1, "상가 계약금", ["2021", "10", "14"], "40000000");
    expect(screen.getByTestId("presumed-row-period-0").textContent).toBe("1년 이내");
    expect(screen.getByTestId("presumed-row-period-1").textContent).toBe("2년보다 앞섬 — 제외");
    expect(screen.queryByTestId("presumed-item-issue")).toBeNull();
    expect(screen.getByTestId("presumed-period-totals").textContent).toContain("합계 금액 칸 50,000,000 + 명세 250,000,000 = 300,000,000");
    expect(dialog.textContent).toContain("추정상속재산 가산 = 240,000,000");
    // 명세 칸은 합계 칸 3개를 가리키는 placeholder "0"을 쓰지 않는다
    expect(within(dialog).getAllByPlaceholderText("0")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "2번째 행 지우기" }));
    fireEvent.click(screen.getByRole("button", { name: "1번째 행 지우기" }));
    expect("rows" in state()).toBe(false);
  });

  it("종류별 용어 — 채무는 부담한 날, 예금은 유가증권 명세", () => {
    open({ ...blank("financial_debt"), rows: [{ id: "r", name: "", receivedDate: "", amount: 0, verifiedUseAmount: 0 }] });
    expect(screen.getByTestId("presumed-rows").textContent).toContain("부담한 날");
    cleanup();
    open(blank("deposit"));
    expect(screen.getByTestId("presumed-edit-dialog").textContent).toContain("유가증권 처분 명세");
    expect(screen.getByTestId("presumed-edit-dialog").textContent).toContain("예금 인출은");
  });

  it("채권자 구분 — 채무에만 있고, 명세 줄과 합계 칸에 각각 저장된다", () => {
    open(blank("financial_debt"));
    expect(screen.queryByTestId("presumed-lump-lender")).toBeNull(); // 합계 칸이 비어 있으면 묻지 않는다
    fireEvent.click(screen.getByTestId("presumed-row-add"));
    fillRow(0, "은행", ["2023", "5", "1"], "300000000");
    const select = screen.getByLabelText("1번째 행 채권자 구분");
    fireEvent.change(select, { target: { value: "institution" } });
    expect(state().rows![0].lender).toBe("institution");
    fireEvent.change(select, { target: { value: "" } });
    expect("lender" in state().rows![0]).toBe(false);
    fireEvent.change(within(screen.getByTestId("presumed-edit-dialog")).getAllByPlaceholderText("0")[0], { target: { value: "100000000" } });
    fireEvent.change(screen.getByTestId("presumed-lump-lender"), { target: { value: "other" } });
    expect(state().lumpLender).toBe("other");
    expect(screen.queryByTestId("presumed-item-issue")).toBeNull(); // 고르지 않아도 계산을 막지 않는다
    cleanup();
    open({ ...blank("real_estate"), amountWithin1Y: 50 * M, rows: [{ id: "r", name: "", receivedDate: "", amount: 0, verifiedUseAmount: 0 }] });
    expect(screen.queryByLabelText("1번째 행 채권자 구분")).toBeNull();
    expect(screen.queryByTestId("presumed-lump-lender")).toBeNull();
  });

  it("상속개시일이 없으면 행을 더할 수 없고 이유를 적는다", () => {
    render(<Harness initial={blank("real_estate")} />);
    fireEvent.click(screen.getByTestId("presumed-table-row-real_estate"));
    expect((screen.getByTestId("presumed-row-add") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("presumed-edit-dialog").textContent).toContain("상속개시일을 먼저 입력하세요");
  });
});

describe("결과표 — 재산별 행", () => {
  const cells = (tr: HTMLElement) => within(tr).getAllByRole("cell").map((c) => c.textContent);

  it("재산별 행·합계 칸 행·종류 합계가 echo로 이어진다", () => {
    const items: PresumedInheritanceItem[] = [
      {
        ...blank("deposit"), amountWithin1Y: 150 * M, verifiedUseAmount: 10 * M,
        rows: [
          { id: "a", name: "주식", receivedDate: "2023-03-10", amount: 120 * M, verifiedUseAmount: 20 * M },
          { id: "b", name: "채권", receivedDate: "2022-03-10", amount: 30 * M, verifiedUseAmount: 0 },
          { id: "c", name: "옛 주식", receivedDate: "2020-03-10", amount: 90 * M, verifiedUseAmount: 90 * M },
        ],
      },
    ];
    render(<PresumedInheritanceTable presumedItems={items} resultItems={evaluatePresumedInheritance(items, DEATH).items} />);
    expect(screen.getAllByTestId("presumed-result-item-deposit").map((tr) => cells(tr).slice(0, 5))).toEqual([
      ["주식 · 2023-03-10", "120,000,000", "-", "", "20,000,000"],
      ["채권 · 2022-03-10", "-", "30,000,000", "", "0"],
      ["옛 주식 · 2020-03-10 · 2년보다 앞섬 — 제외 90,000,000", "-", "-", "", "-"],
    ]);
    expect(cells(screen.getByTestId("presumed-result-lump-deposit")).slice(1, 5)).toEqual(["150,000,000", "0", "", "10,000,000"]);
    // 270 − 30 = 240, 기준금액 54 → 186
    expect(cells(screen.getByTestId("presumed-result-row-deposit")).slice(1)).toEqual([
      "270,000,000", "30,000,000", "270,000,000", "30,000,000", "11.1%", "240,000,000", "54,000,000", "186,000,000",
    ]);
    expect(cells(screen.getByTestId("presumed-result-total")).slice(1, 3)).toEqual(["270,000,000", "30,000,000"]);
    expect(screen.getByTestId("presumed-result-reason-deposit").textContent).toContain("2년보다 앞서 받은 돈 1건 90,000,000원");
  });

  it("명세가 없으면 재산별 행을 만들지 않는다", () => {
    const items = [{ ...blank("real_estate"), amountWithin1Y: 300 * M }];
    render(<PresumedInheritanceTable presumedItems={items} resultItems={evaluatePresumedInheritance(items, DEATH).items} />);
    expect(screen.queryByTestId("presumed-result-item-real_estate")).toBeNull();
    expect(screen.queryByTestId("presumed-result-lump-real_estate")).toBeNull();
  });
});
