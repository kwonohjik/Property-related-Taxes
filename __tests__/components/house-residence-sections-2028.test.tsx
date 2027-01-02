/** PR-12 ⑤ — 2028+ 함께 양도 주택 카드마다 거주 입력과 「거주한 적 없음」 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HouseResidenceSections } from "@/components/calc/transfer/HouseResidenceSections";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

const form = (transferDate: string): TransferFormData =>
  ({
    ...createDefaultTransferFormData(),
    transferDate,
    assets: [1, 2].map((n) => ({ ...makeDefaultAsset(n), assetKind: "housing" })),
  }) as TransferFormData;

describe("HouseResidenceSections", () => {
  it("2028.1.1.부터 주택 카드마다 띄우고, 2027년에는 없다", () => {
    const { rerender } = render(<HouseResidenceSections form={form("2028-01-01")} coveredAssetId={undefined} onChange={() => {}} />);
    expect(screen.getByTestId("house-residence-0")).toBeTruthy();
    expect(screen.getByTestId("house-residence-1")).toBeTruthy();
    rerender(<HouseResidenceSections form={form("2027-12-31")} coveredAssetId={undefined} onChange={() => {}} />);
    expect(screen.queryByTestId("house-residence-1")).toBeNull();
  });

  it("「거주한 적 없음」을 켜면 그 카드의 거주 입력을 비운다", () => {
    const onChange = vi.fn();
    const f = form("2029-06-01");
    render(<HouseResidenceSections form={f} coveredAssetId={f.assets[0].assetId} onChange={onChange} />);
    expect(screen.queryByTestId("house-residence-0")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: /거주한 적 없음/ }));
    expect(onChange.mock.calls[0][0].assets[1]).toMatchObject({ noResidenceDeclared: true, residencePeriods: [], residencePeriodMonthsAsset: "0" });
  });
});
