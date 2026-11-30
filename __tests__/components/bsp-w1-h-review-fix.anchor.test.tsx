/**
 * 건물 기준시가 리뷰(2026-11) 묶음 H — 독립 리뷰 지적 보정 anchor.
 *
 * R-1 (major): 다필지 행 지번 칸이 native 자유 입력이었다 — 공시가격 조회 주소는 `AddressSearch` 필수
 *      (components/calc/CLAUDE.md 「주소 검색 … 공시가격 조회에 필수」). 행 지번은 검색 결과의 지번을 저장한다.
 * R-2 (minor): 「다시 조회하세요」 경고가 조회 당시 칸 연도(baseYear)만 비교했다.
 *      (a) 당해분으로 채운 뒤 기준일이 6월로 가 자동 연도가 채운 연도와 같아져도 경고(오경고).
 *      (b) 앞 연도를 유지한 뒤 기준일이 당해 공시일 뒤로 가면 당해분이 적용되는데 경고 없음(누락).
 *      (c) 당해분으로 채운 동안 연도 칸이 앞 연도 「(자동)」으로 보였다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { LandParcelsSection } from "@/components/calc/building-std-price/LandParcelsSection";

// Radix Select는 jsdom에서 열 수 없다 — 옵션을 버튼으로 펼친 대역(bsp-w1-h-land-price-lookup과 같다).
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(v: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
      <Ctx.Provider value={(v) => onValueChange?.(v)}>{children}</Ctx.Provider>
    ),
    SelectTrigger: ({ children }: { children: ReactNode }) => <div data-testid="year-trigger">{children}</div>,
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectValue: () => null,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
      const on = React.useContext(Ctx);
      return (
        <button type="button" data-testid={`year-opt-${value}`} onClick={() => on(value)}>
          {children}
        </button>
      );
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const JIBUN = "서울특별시 종로구 청진동 1";
type Row = { price: number; year: string; announcedDate: string };
const Y2024: Row = { price: 2_900_000, year: "2024", announcedDate: "2024-04-30" };
const Y2025: Row = { price: 3_100_000, year: "2025", announcedDate: "2025-04-30" };

function stubLandApi(byYear: Record<string, Row | undefined>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const y = new URL(String(input), "http://x").searchParams.get("year") ?? "";
    const row = byYear[y];
    if (!row) return { ok: false, json: async () => ({ error: { message: "개별공시지가 없음" } }) };
    return { ok: true, json: async () => ({ priceType: "land_price", ...row }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const trigger = () => screen.getByTestId("year-trigger").textContent;
const warning = () => screen.queryByTestId("land-price-lookup-warning")?.textContent ?? null;

describe("[R-2] 조회 뒤 기준일 변경 — 지금 적용될 연도와 채운 연도를 비교", () => {
  it("(a)(c) 2025-05-15 당해분으로 채움 → 연도 칸 「2025년 (자동)」 · 기준일 6/10로 바꿔도 경고 없음", async () => {
    stubLandApi({ "2024": Y2024, "2025": Y2025 });
    const onChange = vi.fn();
    const props = { onPricePerSqmChange: onChange, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} pricePerSqm="" referenceDate="2025-05-15" />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("3100000"));
    rerender(<LandPriceLookupField {...props} pricePerSqm="3100000" referenceDate="2025-05-15" />);
    expect(trigger()).toBe("2025년 (자동)");
    expect(warning()).toBeNull();
    rerender(<LandPriceLookupField {...props} pricePerSqm="3100000" referenceDate="2025-06-10" />);
    expect(trigger()).toBe("2025년 (자동)");
    expect(warning()).toBeNull();
  });

  it("(b) 2025-04-20 앞 연도(2024) 유지 → 기준일 5/15(당해 공시일 4.30. 뒤)로 바꾸면 다시 조회 경고", async () => {
    stubLandApi({ "2024": Y2024, "2025": Y2025 });
    const onChange = vi.fn();
    const props = { onPricePerSqmChange: onChange, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} pricePerSqm="" referenceDate="2025-04-20" />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("2900000"));
    rerender(<LandPriceLookupField {...props} pricePerSqm="2900000" referenceDate="2025-04-20" />);
    expect(warning()).toBeNull();
    rerender(<LandPriceLookupField {...props} pricePerSqm="2900000" referenceDate="2025-05-15" />);
    expect(warning()).toContain("다시 조회하세요");
  });

  it("기준일만 같은 해 안에서 바꿔 자동 연도·적용 연도가 그대로면 경고 없음 (2024-12-01 → 2024-12-20)", async () => {
    stubLandApi({ "2024": Y2024 });
    const onChange = vi.fn();
    const props = { onPricePerSqmChange: onChange, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} pricePerSqm="" referenceDate="2024-12-01" />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("2900000"));
    rerender(<LandPriceLookupField {...props} pricePerSqm="2900000" referenceDate="2024-12-20" />);
    expect(warning()).toBeNull();
  });

  it("자동 연도가 바뀌면 경고 (2024-12-01 채움 → 2025-07-01)", async () => {
    stubLandApi({ "2024": Y2024 });
    const onChange = vi.fn();
    const props = { onPricePerSqmChange: onChange, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} pricePerSqm="" referenceDate="2024-12-01" />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("2900000"));
    rerender(<LandPriceLookupField {...props} pricePerSqm="2900000" referenceDate="2025-07-01" />);
    expect(warning()).toContain("다시 조회하세요");
  });
});

describe("[R-1] 다필지 행 지번 — AddressSearch로 고른 지번을 저장", () => {
  it("행마다 주소 검색 칸 · 검색 결과를 고르면 그 행 jibun에 결과의 지번이 저장된다", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const u = new URL(String(input), "http://x");
      if (u.pathname === "/api/address/search") {
        return {
          ok: true,
          json: async () => ({
            results: [
              { pnu: "1111013800100030000", title: "", road: "서울특별시 종로구 종로 3", jibun: "서울특별시 종로구 청진동 3", building: "", zipcode: "", lng: "", lat: "" },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({ error: { message: "x" } }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(
      <LandParcelsSection
        parcels={[
          { areaM2: "100", pricePerM2: "", jibun: "서울특별시 종로구 청진동 2" },
          { areaM2: "100", pricePerM2: "" },
        ]}
        onChange={onChange}
        jibun={JIBUN}
        referenceDate="2026-06-01"
      />,
    );
    const row0 = screen.getByTestId("bsp-land-parcel-jibun-0");
    const row1 = screen.getByTestId("bsp-land-parcel-jibun-1");
    // native 자유 입력이 아니라 주소 검색 위젯이다(검색 버튼 존재)
    expect(within(row0).getByRole("button", { name: "주소 검색" })).toBeTruthy();
    expect(within(row0).getByText("서울특별시 종로구 청진동 2")).toBeTruthy();

    const input = within(row1).getByPlaceholderText("도로명 또는 지번 주소 입력");
    fireEvent.change(input, { target: { value: "청진동 3" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(await within(row1).findByText("서울특별시 종로구 종로 3"));
    expect(onChange).toHaveBeenLastCalledWith([
      { areaM2: "100", pricePerM2: "", jibun: "서울특별시 종로구 청진동 2" },
      { areaM2: "100", pricePerM2: "", jibun: "서울특별시 종로구 청진동 3" },
    ]);
    // 세대(동·호) 조회는 나가지 않는다(disableUnits)
    expect(fetchMock.mock.calls.every((c) => String((c as unknown[])[0]).startsWith("/api/address/search"))).toBe(true);
  });
});
