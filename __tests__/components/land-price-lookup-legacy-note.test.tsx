/**
 * LPN-1 · LPN-2 — 개편 전 PNU로 조회된 개별공시지가의 화면 안내(LandPriceLookupField).
 *
 * 계획서: docs/02-design/features/pnu-legacy-code-price-lookup.plan.md §5.2 화면 · §8 P3
 * 응답 형식은 `standard-price` 라우트가 옛 PNU로 찾았을 때 싣는 `legacyPnu`·`legacyLdCodeNm`(SPL-1과 같은 값).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";

// Radix Select는 jsdom에서 열 수 없다 — 형제 테스트(bsp-w1-h-land-price-lookup)와 같은 대역.
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectContent: () => null,
  SelectItem: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stub(body: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => body })),
  );
}

function Harness() {
  const [v, setV] = useState("");
  return (
    <LandPriceLookupField
      pricePerSqm={v}
      onPricePerSqmChange={setV}
      referenceDate="1997-02-03"
      jibun="인천광역시 제물포구 내동 6-20"
    />
  );
}

const NAEDONG_1996 = {
  pnu: "2812514000100060020",
  priceType: "land_price",
  price: 614000,
  year: "1996",
  announcedDate: "1996-06-29",
  ldCodeNm: "인천광역시 중구 내동",
};

describe("LandPriceLookupField — 개편 전 행정구역 안내", () => {
  it("LPN-1 옛 PNU로 조회됐으면 「개편 전 행정구역(…)의 자료로 조회했습니다.」를 붙인다", async () => {
    stub({ ...NAEDONG_1996, legacyPnu: "2811013300100060020", legacyLdCodeNm: "인천광역시 중구 내동" });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() =>
      expect(screen.getByTestId("land-price-lookup-info").textContent).toContain(
        "개편 전 행정구역(인천광역시 중구 내동)의 자료로 조회했습니다.",
      ),
    );
    expect(screen.getByTestId("land-price-lookup-info").textContent).toContain("1996년분");
  });

  it("LPN-2 현행 PNU로 조회됐으면 안내가 없다", async () => {
    stub({ ...NAEDONG_1996, ldCodeNm: "인천광역시 제물포구 내동" });
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(screen.getByTestId("land-price-lookup-info").textContent).toContain("1996년분"));
    expect(screen.getByTestId("land-price-lookup-info").textContent).not.toContain("개편 전 행정구역");
  });
});
