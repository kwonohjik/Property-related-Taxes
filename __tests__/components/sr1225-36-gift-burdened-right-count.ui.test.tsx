/**
 * @vitest-environment jsdom
 *
 * SR1225-36(결정 Q-19) ⑤ — 증여세 마법사 부담부증여 주택 카드에 「세대의 조합원입주권·분양권 수」 칸이 있고, 입력이
 * `burdenedGiftTransferTax.householdRightCount`에 들어간다. 빈칸은 없음(undefined)이다. 렌더 진입점은 마법사가 쓰는 `EstateBodyRealEstate`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { EstateBodyRealEstate } from "@/components/calc/inheritance/estate-card/variants/EstateBodyRealEstate";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

afterEach(cleanup);

const start = {
  id: "apt-1",
  category: "real_estate_apartment",
  name: "테스트 아파트",
  standardPrice: 300_000_000,
  leaseDeposit: 100_000_000,
  mortgageAmount: 50_000_000,
  assumedDebtForGift: 150_000_000,
  burdenedGiftTransferTax: {
    acquisitionDate: new Date("2018-03-01"),
    standardPriceAtAcquisition: 150_000_000,
    isOneHousehold: true,
    householdHousingCount: 1,
    residencePeriodMonths: 0,
  },
} as unknown as EstateItem;

let latest: EstateItem | undefined;
function Harness({ initial = start }: { initial?: EstateItem }) {
  const [it, setIt] = useState(initial);
  return (
    <EstateBodyRealEstate
      item={it}
      onUpdate={(next) => {
        latest = next;
        setIt(next);
      }}
      valuationDate="2026-07-01"
      mode="gift"
      showCollateralDeductToggle={false}
    />
  );
}

describe("SR1225-36 권리 수 칸", () => {
  it("칸이 보이고 입력값이 정수로 저장되며, 비우면 없음이다", () => {
    render(<Harness />);
    const input = screen.getByTestId("bg-transfer-right-count") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(screen.getByText(/분양권은 2021\.1\.1\. 이후 취득한 것만 셉니다/)).toBeTruthy();
    fireEvent.change(input, { target: { value: "2" } });
    expect(latest!.burdenedGiftTransferTax!.householdRightCount).toBe(2);
    fireEvent.change(input, { target: { value: "" } });
    expect(latest!.burdenedGiftTransferTax!.householdRightCount).toBeUndefined();
  });

  it("건물의 「주택 여부」를 끄면 권리 수도 지운다(주택 전용 값)", () => {
    render(
      <Harness
        initial={
          {
            ...start,
            category: "real_estate_building",
            burdenedGiftTransferTax: {
              ...start.burdenedGiftTransferTax!,
              isHousing: true,
              householdRightCount: 1,
            },
          } as EstateItem
        }
      />,
    );
    fireEvent.click(screen.getByTestId("bg-transfer-is-housing").querySelector("input, [role=switch]") ?? screen.getByTestId("bg-transfer-is-housing"));
    expect(latest!.burdenedGiftTransferTax!.isHousing).toBeUndefined();
    expect(latest!.burdenedGiftTransferTax!.householdRightCount).toBeUndefined();
  });
});
