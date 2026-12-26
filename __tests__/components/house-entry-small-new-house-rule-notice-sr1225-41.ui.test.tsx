/**
 * @vitest-environment jsdom
 *
 * SR1225-41 (결정 Q-21 (다)) — 명부 행 12호 가·나목(소형 신축 · 준공 후 미분양)에 「소득세법 시행규칙」 §82①·② 요건 안내.
 * 준공일이나 「준공후미분양」을 적은 행에만 보인다. 양도 주택 칸(`selling-small-new-house-rule-notice`)과 같은 상수를 쓰고, 요건을 묻는 칸은 만들지 않는다.
 * 1세대1주택 판정 메뉴(`hideSurchargeInputs`)는 중과 칸이 없어 안내도 없다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { HouseEntryBasicInfoSection } from "@/components/calc/transfer/HouseEntryBasicInfoSection";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const row = (over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id: "s", region: "non_capital", acquisitionDate: "2024-06-01", officialPrice: "200000000",
    isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false, ...over,
  }) as HouseEntry;
const notice = () => screen.queryByTestId("house-small-new-house-rule-notice-s");

describe("SR1225-41 명부 행 §82 요건 안내", () => {
  it("준공일을 적은 행 — 시행규칙 §82①·② 요건 안내", () => {
    render(<HouseEntryBasicInfoSection house={row({ completionDate: "2024-03-01" })} onUpdate={vi.fn()} />);
    expect(notice()?.textContent).toContain("소득세법 시행규칙 §82①·②의 요건");
    expect(notice()?.textContent).toContain("최초 매매계약");
  });

  it("준공후미분양 표시 행 — 같은 안내", () => {
    render(<HouseEntryBasicInfoSection house={row({ isUnsoldNewHouse: true })} onUpdate={vi.fn()} />);
    expect(notice()?.textContent).toContain("준공 후 미분양주택 확인");
  });

  it("둘 다 없는 행 · 1주택 판정 메뉴 — 안내 없음", () => {
    const { rerender } = render(<HouseEntryBasicInfoSection house={row()} onUpdate={vi.fn()} />);
    expect(notice()).toBeNull();
    rerender(<HouseEntryBasicInfoSection house={row({ completionDate: "2024-03-01" })} onUpdate={vi.fn()} hideSurchargeInputs />);
    expect(notice()).toBeNull();
  });
});
