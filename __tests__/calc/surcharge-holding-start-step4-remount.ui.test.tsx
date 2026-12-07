/**
 * @vitest-environment jsdom
 *
 * MHS2612-MS-16·MS-24 (P-03-b 보완) — 원조합원 블록의 기존주택 취득일이 `surchargeSuspended`를 뒤집어도
 * 「④ 주택수…」 섹션이 언마운트되지 않는다(입력 중 월·일이 지워지고 포커스를 잃던 결함).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { houseRow } from "./_helpers/redev-one-house-route";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

function initial(): TransferFormData {
  const base = createDefaultTransferFormData();
  Object.assign(base.assets[0], {
    assetKind: "housing",
    acquisitionDate: "2024-01-15",
    sellingHouseRebuildKind: "original_member_house",
    sellingHouseExistingAcquisitionDate: "2010-05-01",
  });
  return { ...base, transferDate: "2025-03-04", isOneHousehold: true, houses: [houseRow("b1", "2005-01-01"), houseRow("c1", "2006-01-01")] } as TransferFormData;
}

function Harness() {
  const [f, setF] = useState(initial);
  return <Step4 form={f} onChange={(d) => setF((p) => ({ ...p, ...d }))} />;
}

describe("Step4 — 원조합원 블록 날짜 입력 중 한시배제 분기 전환", () => {
  it("연도 칸을 한 글자 지워 창 안(true) → 창 밖(false)으로 뒤집혀도 같은 입력 요소·월·일 값이 남는다", () => {
    render(<Harness />);
    const root = screen.getByTestId("selling-house-existing-acquisition-date");
    const inputs = () => Array.from(root.querySelectorAll("input")) as HTMLInputElement[];
    expect(screen.getByText("④ 주택수 판정 (비과세)")).toBeTruthy();
    const year0 = inputs()[0];
    fireEvent.change(year0, { target: { value: "201" } });
    expect(screen.queryByText("④ 주택수 판정 (비과세)")).toBeNull();
    expect(screen.getByText("④ 주택수·중과 판정")).toBeTruthy();
    const root2 = screen.getByTestId("selling-house-existing-acquisition-date");
    expect(root2).toBe(root);
    expect(inputs().map((i) => i.value)).toEqual(["201", "5", "1"]);
  });
});
