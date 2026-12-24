/**
 * @vitest-environment jsdom
 *
 * 순자산 ⑤~⑰ 행 단위 입력 화면 — 총액 이월·되돌리기·잠금·얽힌 칸 안내·별지 명세
 * docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2
 */
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NetAssetCalculationTable } from "@/components/calc/inheritance/unlisted-stock-v2/NetAssetCalculationTable";
import { Page2NetAssetTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page2NetAssetTable";
import type { NetAssetAdjustmentRow } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => cleanup());

let current: UnlistedNetAssetCalculation;
const raw = (patch: Partial<UnlistedNetAssetCalculation> = {}): UnlistedNetAssetCalculation => ({
  bsTotalAssets: 2_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
  otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 1_000_000_000,
  corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
  otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  ...patch,
});
function Harness({ initial }: { initial: UnlistedNetAssetCalculation }) {
  const [value, setValue] = useState(initial);
  return (
    <NetAssetCalculationTable
      netAssetValueRaw={value}
      onChange={(next) => {
        current = next;
        setValue(next);
      }}
    />
  );
}
function mount(initial: UnlistedNetAssetCalculation) {
  current = initial;
  render(<Harness initial={initial} />);
}
const total = (key: string) => screen.getByTestId(`net-asset-${key}`) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const adj = (patch: Partial<NetAssetAdjustmentRow>): NetAssetAdjustmentRow => ({
  rowId: "r1", cell: "allowanceExcluded", accountName: "퇴직급여충당금", amount: 300, ...patch,
});

describe("행으로 입력", () => {
  it("기존 총액이 첫 행으로 옮겨지고, 총액 칸은 행 합을 보여 주며 잠긴다", () => {
    mount(raw({ allowanceExcluded: 300_000_000 }));
    fireEvent.click(screen.getByTestId("adjust-start-allowanceExcluded"));
    expect(current.allowanceExcluded).toBe(0);
    expect(current.adjustmentRows).toMatchObject([{ cell: "allowanceExcluded", amount: 300_000_000 }]);
    type("⑰ 1번째 행 넣지 않는 금액", "100000000");
    expect(total("allowanceExcluded").value).toBe("200,000,000");
    expect(total("allowanceExcluded").disabled).toBe(true);
    expect(total("reserveExcluded").disabled).toBe(false);
    expect(screen.getByTestId("adjust-total-allowanceExcluded").textContent).toBe("200,000,000원");
  });

  it("마지막 행을 지워도 옛 총액이 되살아나지 않는다", () => {
    mount(raw({ allowanceExcluded: 300_000_000 }));
    fireEvent.click(screen.getByTestId("adjust-start-allowanceExcluded"));
    fireEvent.click(screen.getByLabelText("⑰ 1번째 행 삭제"));
    expect(current.adjustmentRows).toBeUndefined();
    expect(total("allowanceExcluded").value).toBe("");
  });

  it("총액으로 되돌리기 — 과목을 적었으면 확인 후 그 칸의 행만 지우고 합계를 옮긴다", () => {
    mount(raw({ adjustmentRows: [adj({ excludedAmount: 100 }), adj({ rowId: "r2", cell: "corporateTaxPayable", accountName: "법인세" })] }));
    fireEvent.click(screen.getByTestId("adjust-to-total-allowanceExcluded"));
    expect(current.adjustmentRows).toHaveLength(2);
    fireEvent.click(screen.getByText("지우고 총액으로 되돌리기"));
    expect(current.allowanceExcluded).toBe(200);
    expect(current.adjustmentRows?.map((r) => r.rowId)).toEqual(["r2"]);
  });

  it("넣지 않는 금액이 더 크면 오류를 보이고 되돌리기를 막는다", () => {
    mount(raw({ adjustmentRows: [adj({ excludedAmount: 301 })] }));
    expect(screen.getByTestId("adjust-error-allowanceExcluded").textContent).toContain("1번째 행: 칸에 넣지 않는 금액이 행의 금액보다 큽니다");
    expect((screen.getByTestId("adjust-to-total-allowanceExcluded") as HTMLButtonElement).disabled).toBe(true);
  });

  it("⑭는 넣지 않는 금액 칸이 없다 · ①·④·⑦·⑱에는 행 입력이 없다", () => {
    mount(raw({ adjustmentRows: [adj({ cell: "retirementProvision" })] }));
    expect(screen.queryByLabelText("⑭ 1번째 행 넣지 않는 금액")).toBeNull();
    for (const k of ["bsTotalAssets", "paidInCapitalIncrease", "preGiftRetainedEarnings", "deferredTaxAdjustment"])
      expect(screen.queryByTestId(`adjust-start-${k}`)).toBeNull();
  });
});

it("④에 음수(유상감자)를 넣을 수 있다", () => {
  mount(raw());
  fireEvent.change(total("paidInCapitalIncrease"), { target: { value: "-200000000" } });
  expect(current.paidInCapitalIncrease).toBe(-200_000_000);
});

describe("⑰ 안내", () => {
  const notices = () => screen.queryAllByTestId("net-asset-allowance-notice").map((n) => n.textContent);
  it("⑭만 있고 ⑰이 0이면 안내, ⑰을 넣으면 사라진다", () => {
    mount(raw({ retirementProvision: 100 }));
    expect(notices()).toHaveLength(1);
    fireEvent.change(total("allowanceExcluded"), { target: { value: "50" } });
    expect(notices()).toHaveLength(0);
  });
  it("② 채권 원본 행이 있고 ⑰ > 0이면 대손충당금 안내", () => {
    const evaluationDeltaRows = [
      { rowId: "d", category: "asset", accountName: "매출채권", evaluationAmount: 0, bookAmount: 0, calc: { kind: "receivable", principal: 100 } },
    ] as UnlistedNetAssetCalculation["evaluationDeltaRows"];
    mount(raw({ allowanceExcluded: 10, evaluationDeltaRows }));
    expect(notices()[0]).toContain("대손충당금은 ⑰에 넣지 않습니다");
  });
});

it("별지 제2쪽 — 칸 값 = 행 합, 참조열·부속 명세", () => {
  render(<Page2NetAssetTable raw={raw({ adjustmentRows: [adj({ excludedAmount: 100 })] })} netAssetTotal={0} goodwillFinal={0} />);
  expect(screen.getByTestId("p2-⑰").textContent).toContain("200");
  expect(screen.getByTestId("p2-⑰").textContent).toContain("아래 가감 항목 명세 참조");
  expect(screen.getByTestId("p2-⑯").textContent).not.toContain("명세 참조");
  expect(screen.getByTestId("p2-adjustment-total-allowanceExcluded").textContent).toBe("200");
  cleanup();
  render(<Page2NetAssetTable raw={raw()} netAssetTotal={0} goodwillFinal={0} />);
  expect(screen.queryByTestId("p2-adjustment-rows")).toBeNull();
});
