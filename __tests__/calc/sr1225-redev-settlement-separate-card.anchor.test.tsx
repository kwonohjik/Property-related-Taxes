/** SR1225-33 ⑤ — 「청산금분을 빼고 신축주택분만 계산」 토글은 같은 해 · 다른 날의 청산금 동시신고에서만 보이고, 켜고 끄면 답을 바꾼다. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RedevelopmentBlock } from "@/components/calc/transfer/RedevelopmentBlock";
import { RedevSettlementSeparateCard } from "@/components/calc/transfer/RedevSettlementSeparateCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const TITLE = /청산금분을 빼고 신축주택분만 계산/;
const base = {
  ...makeDefaultAsset(1),
  assetKind: "redevelopment_apt",
  redevSubject: "apt",
  redevIsSuccessorMember: "no",
  redevSettlementDirection: "receive",
  redevReceiveOnlyMode: "no",
  redevSettlementSaleDate: "2026-03-02",
} as AssetForm;
const view = (over: Partial<AssetForm> = {}, transferDate = "2026-07-01") => {
  const onChange = vi.fn();
  render(<RedevSettlementSeparateCard asset={{ ...base, ...over }} onChange={onChange} transferDate={transferDate} />);
  return onChange;
};

describe("SR1225-33 따로 계산 토글", () => {
  it("켜면 yes, 끄면 빈 값", () => {
    const on = view();
    fireEvent.click(screen.getByRole("switch", { name: TITLE }));
    expect(on).toHaveBeenCalledWith({ redevSettlementSeparate: "yes" });
    cleanup();
    const off = view({ redevSettlementSeparate: "yes" });
    fireEvent.click(screen.getByRole("switch", { name: TITLE }));
    expect(off).toHaveBeenCalledWith({ redevSettlementSeparate: "" });
  });

  it("토지만 출자했으면 같은 날에도 보인다(SR1225-34)", () => {
    view({ redevOriginalAssetType: "land" }, "2026-03-02");
    expect(screen.queryByText(TITLE)).not.toBeNull();
  });

  it.each([
    ["다른 해", {}, "2027-01-05"],
    ["같은 날", {}, "2026-03-02"],
    ["단독신고", { redevReceiveOnlyMode: "yes" }, "2026-07-01"],
    ["청산금 납부", { redevSettlementDirection: "pay" }, "2026-07-01"],
    ["승계조합원", { redevIsSuccessorMember: "yes" }, "2026-07-01"],
  ] as const)("%s — 보이지 않는다", (_l, over, transferDate) => {
    view(over as Partial<AssetForm>, transferDate);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("재개발 블록이 양도일을 넘겨 토글을 그린다", () => {
    render(<RedevelopmentBlock asset={base} onChange={() => {}} isOneHouseSingle={false} transferDate="2026-07-01" />);
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
    cleanup();
    render(<RedevelopmentBlock asset={base} onChange={() => {}} isOneHouseSingle={false} transferDate="2027-01-05" />);
    expect(screen.queryAllByText(TITLE)).toHaveLength(0);
  });
});
