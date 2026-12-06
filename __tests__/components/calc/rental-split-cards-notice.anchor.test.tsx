/**
 * 상증령 §50⑧1호 안내 — PropertyValuationForm → EstateItemEditor → EstateBodyRealEstate 배관 anchor.
 * 판정 자체는 `__tests__/calc/rental-split-cards.anchor.test.ts`.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PropertyValuationForm } from "@/components/calc/PropertyValuationForm";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const PNU = "1168010100100010000";
const land: EstateItem = {
  id: "L",
  category: "real_estate_land",
  name: "상가 토지",
  standardPrice: 300_000_000,
  estateAddress: { pnu: PNU },
};
const building: EstateItem = {
  id: "B",
  category: "real_estate_building",
  name: "상가 건물",
  standardPrice: 100_000_000,
  monthlyRent: 3_000_000,
  leaseDeposit: 200_000_000,
  estateAddress: { pnu: PNU },
};

function openEditModal(id: string) {
  fireEvent.click(screen.getByTestId(`estate-table-row-${id}`));
}

describe("§50⑧1호 같은 소재지 토지·건물 카드 안내", () => {
  // 상대 카드는 이름이 아니라 카테고리로 부른다 — 화면에서 주소를 고르면 두 카드 이름이 같은 주소가 된다(브라우저 확인 2026-12-06).
  it.each(["inheritance", "gift"] as const)("%s — 임대료가 없는 토지 카드를 열어도 상대 「상업용 건물」 카드를 안내한다", (mode) => {
    render(<PropertyValuationForm items={[land, building]} onChange={() => {}} mode={mode} valuationDate="2024-06-01" />);
    openEditModal("L");
    const notice = screen.getByTestId("rental-split-cards-notice");
    expect(notice.textContent).toContain("같은 소재지의 상업용 건물 카드가 따로 있습니다");
    expect(notice.textContent).not.toContain("상가 건물");
    expect(notice.textContent).toContain("상증령 §50⑧1호");
  });

  it("임대료가 있는 건물 카드에서도 상대 「토지」 카드를 안내한다", () => {
    render(<PropertyValuationForm items={[land, building]} onChange={() => {}} mode="inheritance" valuationDate="2024-06-01" />);
    openEditModal("B");
    expect(screen.getByTestId("rental-split-cards-notice").textContent).toContain("같은 소재지의 토지 카드가 따로 있습니다");
  });

  it("같은 소재지 토지 카드가 둘이어도 라벨은 한 번만", () => {
    const land2 = { ...land, id: "L2", name: "상가 토지 2" };
    render(<PropertyValuationForm items={[land, land2, building]} onChange={() => {}} mode="inheritance" valuationDate="2024-06-01" />);
    openEditModal("B");
    expect(screen.getByTestId("rental-split-cards-notice").textContent).toContain("같은 소재지의 토지 카드가 따로 있습니다");
  });

  it("소재지가 다르면 안내하지 않는다", () => {
    const other = { ...building, estateAddress: { pnu: "1168010100100020000" } };
    render(<PropertyValuationForm items={[land, other]} onChange={() => {}} mode="inheritance" valuationDate="2024-06-01" />);
    openEditModal("L");
    expect(screen.queryByTestId("rental-split-cards-notice")).toBeNull();
  });
});
