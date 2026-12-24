/**
 * @vitest-environment jsdom
 *
 * 상증령 §54④ 사유 여러 개 선택 — 칩·카드·별지 제1쪽 (docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.3)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CorporateInfoSection } from "@/components/calc/inheritance/unlisted-stock-v2/CorporateInfoSection";
import type { CorporateInfoSectionProps } from "@/components/calc/inheritance/unlisted-stock-v2/CorporateInfoSection";
import { Page1CoverSection } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page1CoverSection";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => cleanup());

function setup(patch: Partial<CorporateInfoSectionProps> = {}) {
  const onChange = vi.fn();
  render(
    <CorporateInfoSection
      corpName="x"
      businessStartDate={new Date("2000-01-01")}
      evaluationDate={new Date("2026-06-30")}
      faceValuePerShare={5_000}
      totalShares={10_000}
      ownedShares={5_000}
      isRealEstateHeavy={false}
      isMaxShareholder={false}
      companySize="large"
      isContinuousLossLastThreeYears={false}
      capitalChanges={[]}
      onCapitalChangesChange={() => {}}
      onChange={onChange}
      {...patch}
    />,
  );
  return onChange;
}
const card = (r: string) => within(screen.getByTestId(`net-asset-only-${r}`)).getByRole("switch");
const isOn = (el: HTMLElement) => el.getAttribute("aria-checked") === "true";
const chip = () => screen.getByText("순자산가치만 평가", { exact: true });

describe("§54④ 사유 선택", () => {
  it("칩을 켜면 사유를 미리 고르지 않는다(빈 배열)", () => {
    const onChange = setup();
    fireEvent.click(chip());
    expect(onChange).toHaveBeenCalledWith({ netAssetOnlyReasons: [], netAssetOnlyReason: undefined });
  });

  it("미선택이면 안내하고, 카드를 켜면 더한다", () => {
    const onChange = setup({ netAssetOnlyReasons: ["real_estate_80"] });
    expect(screen.queryByTestId("net-asset-only-required")).toBeNull();
    fireEvent.click(card("remaining_3y"));
    expect(onChange).toHaveBeenCalledWith({
      netAssetOnlyReasons: ["real_estate_80", "remaining_3y"],
      netAssetOnlyReason: undefined,
    });
    cleanup();
    setup({ netAssetOnlyReasons: [] });
    expect(screen.getByTestId("net-asset-only-required")).toBeTruthy();
  });

  it("저장된 단일 값도 카드에 켜져 보이고, 칩을 끄면 두 필드를 모두 지운다", () => {
    const onChange = setup({ netAssetOnlyReason: "remaining_3y" });
    expect(isOn(card("remaining_3y"))).toBe(true);
    fireEvent.click(chip());
    expect(onChange).toHaveBeenCalledWith({ netAssetOnlyReasons: undefined, netAssetOnlyReason: undefined });
  });

  it("사업개시일로 2호가 성립하면 켜진 채 잠기고, 미선택 안내를 띄우지 않는다", () => {
    setup({ businessStartDate: new Date("2024-01-01"), netAssetOnlyReasons: [] });
    expect(isOn(card("lt3y"))).toBe(true);
    expect(screen.getByTestId("net-asset-only-lt3y").textContent).toContain("사업개시일 기준으로 자동 해당");
    expect(screen.queryByTestId("net-asset-only-required")).toBeNull();
  });

  it("개발자용 문구가 화면에 없다", () => {
    setup({ netAssetOnlyReasons: [] });
    expect(document.body.textContent).not.toContain("KoreanLaw");
  });
});

it("별지 제1쪽 — 고른 사유마다 [v]", () => {
  const input = {
    corpName: "x", evaluationDate: new Date("2026-06-30"), faceValuePerShare: 5_000, totalShares: 10_000,
    ownedShares: 5_000, netAssetOnlyReasons: ["real_estate_80", "remaining_3y"],
  } as unknown as UnlistedStockValuationInput;
  render(<Page1CoverSection input={input} />);
  const checked = ["가", "나", "라", "마", "바"].filter((c) => screen.getByTestId(`p1-2-${c}`).textContent?.includes("[v]"));
  expect(checked).toEqual(["라", "바"]);
});
