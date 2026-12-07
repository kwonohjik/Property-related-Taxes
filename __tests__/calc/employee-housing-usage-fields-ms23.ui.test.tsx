/**
 * ⑤ 화면 — MHS2612-MS-23 사원용 주택 제공 상태 칸.
 * - 명부 행: 모든 화면. 10년 미만일 때만 열리고, 「제공 중」을 고르면 종료일을 지운다. 힌트는 엔진(④ 의제)과 같은 뜻이다.
 * - 양도 주택: `askEmployeeHousingUsage`(= 다주택 중과 판정 메뉴)일 때만 연다 — 계산기에서는 칸이 없다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { HouseEntrySpecialExclusionSection } from "@/components/calc/transfer/HouseEntrySpecialExclusionSection";
import { SellingHouseExclusionSection } from "@/components/calc/transfer/SellingHouseExclusionSection";
import type { HouseEntry, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeHouse } from "./one-house-rulings/harness";

afterEach(cleanup);

type Sel = NonNullable<TransferFormData["sellingHouseExclusion"]>;
const row = (over: Partial<HouseEntry> = {}) => makeHouse("h1", { region: "capital", acquisitionDate: "2018-01-01", officialPrice: "300000000", ...over });

describe("명부 행", () => {
  it("U1 10년 미만이면 칸이 열리고 「제공 중」을 고르면 종료일을 지운다 · 10년 이상이면 닫힌다", () => {
    let house = row({ isEmployeeHousing: true, freeProvisionYears: "3", employeeHousingEndDate: "2020-01-01" });
    const onUpdate = (p: Partial<HouseEntry>) => {
      house = { ...house, ...p };
    };
    const { rerender } = render(<HouseEntrySpecialExclusionSection house={house} onUpdate={onUpdate} />);
    expect(screen.getByText(/무상 제공을 그만둔 날/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("house-employee-in-use-h1"));
    expect(house.employeeHousingInUse).toBe(true);
    expect(house.employeeHousingEndDate).toBeUndefined();
    rerender(<HouseEntrySpecialExclusionSection house={house} onUpdate={onUpdate} />);
    expect(screen.queryByText(/무상 제공을 그만둔 날/)).toBeNull();
    rerender(<HouseEntrySpecialExclusionSection house={{ ...house, freeProvisionYears: "12" }} onUpdate={onUpdate} />);
    expect(screen.queryByTestId("employee-housing-usage-fields")).toBeNull();
  });
  it("U2 사원용을 끄면 새 두 칸도 비운다 · 힌트가 ④ 의제를 말한다", () => {
    let house = row({ isEmployeeHousing: true, freeProvisionYears: "3", employeeHousingInUse: true });
    const onUpdate = (p: Partial<HouseEntry>) => {
      house = { ...house, ...p };
    };
    render(<HouseEntrySpecialExclusionSection house={house} onUpdate={onUpdate} />);
    expect(screen.getByText(/10년 미만이면 양도일 현재 무상 제공 중일 때만/)).toBeTruthy();
    expect(screen.getByText(/소득세법 시행령 §167의3④/)).toBeTruthy();
    expect(screen.queryByText("10년 이상이어야 배제 적용")).toBeNull();
    fireEvent.click(document.querySelector('[data-slot="switch"][aria-label="사원용 주택"]')!);
    expect([house.isEmployeeHousing, house.employeeHousingInUse, house.employeeHousingEndDate]).toEqual([false, undefined, undefined]);
  });
});

describe("양도 주택", () => {
  const sel: Sel = { isEmployeeHousing: true, freeProvisionYears: "3" };
  it("U3 계산기(기본) — 제공 상태 칸 없음", () => {
    render(<SellingHouseExclusionSection value={sel} onChange={() => {}} />);
    expect(screen.queryByTestId("selling-employee-in-use")).toBeNull();
  });
  it("U4 판정 메뉴 — 칸과 ⑤ 안내가 열리고 data-field 앵커가 있다 · 10년 이상이면 닫힌다", () => {
    const { rerender } = render(<SellingHouseExclusionSection value={sel} onChange={() => {}} askEmployeeHousingUsage />);
    expect(screen.getByTestId("selling-employee-in-use")).toBeTruthy();
    expect(document.querySelector('[data-field="sellingHouseExclusion.employeeHousingEndDate"]')).not.toBeNull();
    expect(screen.getByText(/표 ⑤ · 양도 주택 바꾸기/)).toBeTruthy();
    rerender(<SellingHouseExclusionSection value={{ ...sel, freeProvisionYears: "12" }} onChange={() => {}} askEmployeeHousingUsage />);
    expect(screen.queryByTestId("selling-employee-in-use")).toBeNull();
  });
  it("U5 「제공 중」 선택 시 종료일을 지운다 · 사원용을 끄면 두 칸을 비운다", () => {
    let v: Sel = { ...sel, employeeHousingEndDate: "2020-01-01" };
    const onChange = (n: Sel | undefined) => {
      v = n ?? {};
    };
    render(<SellingHouseExclusionSection value={v} onChange={onChange} askEmployeeHousingUsage />);
    fireEvent.click(screen.getByTestId("selling-employee-in-use"));
    expect([v.employeeHousingInUse, v.employeeHousingEndDate]).toEqual([true, undefined]);
    fireEvent.click(document.querySelector('[data-slot="switch"][aria-label="사원용 주택"]')!);
    expect([v.isEmployeeHousing, v.employeeHousingInUse, v.employeeHousingEndDate]).toEqual([false, undefined, undefined]);
  });
});
