/**
 * @vitest-environment jsdom
 *
 * 집행기준 104-0-9 ⑤ — 「재개발/재건축 APT」 자산 종류(토지만 출자한 원조합원 완공APT)의 상가 출자 토글.
 * 판정·payload는 `__tests__/calc/crisis-origin-shop-redev-route.anchor.test.ts`.
 *
 * | # | 주장 |
 * |---|---|
 * | T-1 | 토글을 켜면 갈래가 올라가고, 끄면 갈래를 비운다 |
 * | T-2 | 인가일은 재개발 카드 값을 보여 줄 뿐 다시 묻지 않는다(입력 칸 없음) — 비어 있으면 안내가 바뀐다 |
 * | S-1 | Step4 — 토지 출자 원조합원 완공APT + 명부 행이 있으면 토글이 열리고 답이 첫 자산 카드에 저장된다 |
 * | S-2 | Step4 — 짝: 주택 출자 · 승계조합원 · 명부 없음이면 토글이 닫힌다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { RedevOriginalMemberShopToggle } from "@/components/calc/transfer/RedevOriginalMemberShopToggle";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { houseRow } from "../calc/_helpers/redev-one-house-route";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

vi.mock("@/components/ui/address-search", () => ({
  AddressSearch: () => null,
}));

afterEach(cleanup);

const NOTE = "redev-shop-approval-note";

describe("RedevOriginalMemberShopToggle", () => {
  it("T-1 켜면 갈래가 올라가고 끄면 비운다", () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<RedevOriginalMemberShopToggle asset={{ redevApprovalDate: "" }} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: "original_member_non_house" });
    rerender(<RedevOriginalMemberShopToggle asset={{ sellingHouseRebuildKind: "original_member_non_house", redevApprovalDate: "" }} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onUpdate).toHaveBeenLastCalledWith({ sellingHouseRebuildKind: undefined });
  });

  it("T-2 켜져 있을 때만 인가일 안내가 열리고, 인가일 입력 칸은 없다 · 비면 안내가 바뀐다", () => {
    const { rerender } = render(<RedevOriginalMemberShopToggle asset={{ redevApprovalDate: "2008-05-01" }} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId(NOTE)).toBeNull();
    rerender(<RedevOriginalMemberShopToggle asset={{ sellingHouseRebuildKind: "original_member_non_house", redevApprovalDate: "2008-05-01" }} onUpdate={vi.fn()} />);
    expect(screen.getByTestId(NOTE).textContent).toContain("2008-05-01");
    expect(screen.queryByTestId("selling-house-approval-date")).toBeNull();
    rerender(<RedevOriginalMemberShopToggle asset={{ sellingHouseRebuildKind: "original_member_non_house", redevApprovalDate: "" }} onUpdate={vi.fn()} />);
    expect(screen.getByTestId(NOTE).textContent).toContain("비어 있습니다");
  });
});

/** 중과 한시배제 종료 이후 양도 · 첫 자산 = 재개발/재건축 APT(완공) */
function redevForm(assetOver: Record<string, unknown> = {}, formOver: Partial<TransferFormData> = {}): TransferFormData {
  const base = createDefaultTransferFormData();
  return {
    ...base,
    transferDate: "2026-06-01",
    houses: [houseRow("o1", "2003-01-01")],
    householdHousingCount: "2",
    assets: [
      {
        ...base.assets[0],
        assetId: "a1",
        assetKind: "redevelopment_apt",
        redevSubject: "apt",
        redevIsSuccessorMember: "no",
        redevOriginalAssetType: "land",
        redevApprovalDate: "2008-05-01",
        redevCompletionDate: "2011-06-01",
        acquisitionDate: "2005-01-01",
        ...assetOver,
      },
    ],
    ...formOver,
  } as TransferFormData;
}

const TOGGLE_TITLE = "출자한 토지가 상가였습니다 (원조합원)";

describe("Step4 — 재개발/재건축 APT 자산 종류", () => {
  it("S-1 토지 출자 원조합원 완공APT + 명부 행 → 토글이 열리고 답이 첫 자산 카드에 저장된다", () => {
    const onChange = vi.fn();
    render(<Step4 form={redevForm()} onChange={onChange} />);
    expect(screen.queryAllByText(TOGGLE_TITLE)).toHaveLength(1);
    // 주택 갈래의 3지선다는 이 자산 종류에 없다(재개발 축이 따로 있다)
    expect(screen.queryByTestId("selling-house-origin-original_member_non_house")).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: new RegExp(TOGGLE_TITLE.replace(/[()]/g, "\\$&")) }));
    const patch = onChange.mock.calls.map((c) => c[0]).find((p: Partial<TransferFormData>) => p.assets) as Partial<TransferFormData>;
    expect((patch.assets?.[0] as unknown as { sellingHouseRebuildKind?: string }).sellingHouseRebuildKind).toBe("original_member_non_house");
  });

  it("S-2 짝 — 주택 출자 · 승계조합원 · 명부 없음이면 토글이 닫힌다", () => {
    render(<Step4 form={redevForm({ redevOriginalAssetType: "housing" })} onChange={() => {}} />);
    expect(screen.queryAllByText(TOGGLE_TITLE)).toHaveLength(0);
    cleanup();
    render(<Step4 form={redevForm({ redevIsSuccessorMember: "yes" })} onChange={() => {}} />);
    expect(screen.queryAllByText(TOGGLE_TITLE)).toHaveLength(0);
    cleanup();
    render(<Step4 form={redevForm({}, { houses: [], householdHousingCount: "1", householdNoOtherHousesConfirmed: true })} onChange={() => {}} />);
    expect(screen.queryAllByText(TOGGLE_TITLE)).toHaveLength(0);
  });
});
