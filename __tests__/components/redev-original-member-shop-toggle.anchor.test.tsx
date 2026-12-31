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
 * | T-3 | 본문대로 「주택재건축사업 · 상가」만 묻는다 — 재개발사업이거나 상가가 아닌 토지면 켜지 말라고 안내한다 |
 * | S-1 | Step4 — 토지 출자 원조합원 완공APT + 명부 행이 있으면 토글이 열리고 답이 첫 자산 카드에 저장된다 |
 * | S-2 | Step4 — 짝: 주택 출자 · 승계조합원 · 명부 없음이면 토글이 닫힌다 |
 * | S-3 | SR1225-10 — 명부가 비어도 §155⑳ 카드의 임대 호가 있으면 토글이 열린다 |
 * | S-4 | SR1225-10 — 주택 갈래의 취득 경위 질문도 같다. 중과를 판정하지 않는 1주택 판정 메뉴는 명부 행이 있을 때만 연다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { RedevOriginalMemberShopToggle } from "@/components/calc/transfer/RedevOriginalMemberShopToggle";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { HousesListSection } from "@/app/calc/transfer-tax/steps/step4-sections/HousesListSection";
import { card } from "../api/_helpers/sr1225-card-only-forms";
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

const TOGGLE_TITLE = "재건축으로 출자한 토지가 상가였습니다 (원조합원)";

describe("RedevOriginalMemberShopToggle — 집행기준 본문 범위", () => {
  it("T-3 제목·설명이 「주택재건축사업」 「상가」를 말하고, 재개발·토지는 켜지 말라고 안내한다", () => {
    const { container } = render(<RedevOriginalMemberShopToggle asset={{ redevApprovalDate: "" }} onUpdate={vi.fn()} />);
    const text = container.textContent ?? "";
    expect(screen.getByRole("switch", { name: /재건축으로 출자한 토지가 상가였습니다/ })).toBeTruthy();
    expect(text).toContain("주택재건축사업");
    expect(text).toContain("상가");
    expect(text).toContain("재개발사업");
    expect(text).toContain("켜지 마세요");
  });
});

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

  const NO_ROSTER = { houses: [], householdHousingCount: "1", householdNoOtherHousesConfirmed: true };
  it("S-3 명부 없음 + 카드 임대 1호 → 토글이 열린다", () => {
    render(<Step4 form={redevForm(card(), NO_ROSTER)} onChange={() => {}} />);
    expect(screen.queryAllByText(TOGGLE_TITLE)).toHaveLength(1);
  });

  it("S-4 주택 — 카드 임대 1호면 취득 경위 질문이 열리고, 카드가 없거나 1주택 판정 메뉴면 닫힌다", () => {
    const housing = (over: Record<string, unknown>) => redevForm({ assetKind: "housing", acquisitionDate: "2010-06-01", ...over }, NO_ROSTER);
    const question = () => screen.queryByTestId("selling-house-origin-original_member_non_house");
    render(<Step4 form={housing(card())} onChange={() => {}} />);
    expect(question()).not.toBeNull();
    cleanup();
    render(<Step4 form={housing({})} onChange={() => {}} />);
    expect(question()).toBeNull();
    cleanup();
    render(<HousesListSection form={housing(card())} onChange={() => {}} judgmentMenu hideSurchargeInputs />);
    expect(screen.queryByTestId("selling-house-origin")).toBeNull();
    expect(screen.queryByTestId("selling-house-origin-general")).toBeNull();
  });
});
