/**
 * 건물 기준시가 리뷰(2026-11) 묶음 H — LandPriceLookupField · LandParcelsSection anchor.
 *
 * G-0: 5/31 기준일 「(자동)」 = 당해 연도.
 * G-1 (나): 조회 응답의 연도·공시일을 칸 아래 표시. 응답 연도 ≠ 요청 연도 / 공시일 > 기준일이면 경고.
 *           자동 모드에서 앞 연도 추천인데 당해분 공시일 ≤ 기준일이면 당해분으로 다시 조회해 채운다.
 *           수동 모드는 경고만.
 * G-2: 「↻ 자동」(또는 추천 연도 직접 선택) 뒤 기준일이 바뀌면 자동 연도가 새 추천을 따른다.
 * G-3: 다필지 부속토지 행마다 지번 칸 — 그 행 지번으로 조회한다(대표 지번으로 나가지 않는다).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { LandParcelsSection } from "@/components/calc/building-std-price/LandParcelsSection";

// Radix Select는 jsdom에서 열 수 없다 — 옵션을 버튼으로 펼친 대역.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(v: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
      <Ctx.Provider value={(v) => onValueChange?.(v)}>{children}</Ctx.Provider>
    ),
    SelectTrigger: ({ children }: { children: ReactNode }) => <div data-testid="year-trigger">{children}</div>,
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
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
/** 요청 연도 → 응답. 실측 형식(pblntfDe "YYYY-MM-DD", 2026-11-30 NED 실호출 태평로1가 31) */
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
const requestedYears = (m: ReturnType<typeof vi.fn>) =>
  m.mock.calls.map((c) => new URL(String((c as unknown[])[0]), "http://x").searchParams.get("year"));

const trigger = () => screen.getByTestId("year-trigger").textContent;
const lookupBtn = () => screen.getAllByRole("button", { name: "공시지가 조회" });

describe("[G-0] 5/31 기준일", () => {
  it("2026-05-31 → 「2026년 (자동)」", () => {
    render(<LandPriceLookupField pricePerSqm="" onPricePerSqmChange={() => {}} referenceDate="2026-05-31" jibun={JIBUN} />);
    expect(trigger()).toBe("2026년 (자동)");
  });
});

describe("[G-1] 조회 응답 연도·공시일", () => {
  const Y2024: Row = { price: 2_900_000, year: "2024", announcedDate: "2024-04-30" };
  const Y2025: Row = { price: 3_100_000, year: "2025", announcedDate: "2025-04-30" };

  it("자동: 기준일 2025-05-15(추천 2024)인데 2025년분이 4.30. 공시 → 2025년분으로 채우고 표시", async () => {
    const fetchMock = stubLandApi({ "2024": Y2024, "2025": Y2025 });
    const onChange = vi.fn();
    const { rerender } = render(
      <LandPriceLookupField pricePerSqm="" onPricePerSqmChange={onChange} referenceDate="2025-05-15" jibun={JIBUN} />,
    );
    expect(trigger()).toBe("2024년 (자동)");
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith("3100000");
    expect(requestedYears(fetchMock)).toContain("2025");
    rerender(
      <LandPriceLookupField pricePerSqm="3100000" onPricePerSqmChange={onChange} referenceDate="2025-05-15" jibun={JIBUN} />,
    );
    expect(screen.getByTestId("land-price-lookup-info").textContent).toContain("2025년분 · 공시일 2025.4.30.");
  });

  it("자동: 기준일 2025-04-20 — 2025년분 공시일(4.30.)이 기준일 뒤라 2024년분 유지", async () => {
    stubLandApi({ "2024": Y2024, "2025": Y2025 });
    const onChange = vi.fn();
    const { rerender } = render(
      <LandPriceLookupField pricePerSqm="" onPricePerSqmChange={onChange} referenceDate="2025-04-20" jibun={JIBUN} />,
    );
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(onChange).toHaveBeenLastCalledWith("2900000");
    rerender(
      <LandPriceLookupField pricePerSqm="2900000" onPricePerSqmChange={onChange} referenceDate="2025-04-20" jibun={JIBUN} />,
    );
    expect(screen.getByTestId("land-price-lookup-info").textContent).toContain("2024년분 · 공시일 2024.4.30.");
    expect(screen.queryByTestId("land-price-lookup-warning")).toBeNull();
  });

  it("수동: 기준일 2025-04-20에 2025 선택 → 2025년분을 채우되 공시일 > 기준일 경고 (재조회 없음)", async () => {
    const fetchMock = stubLandApi({ "2024": Y2024, "2025": Y2025 });
    const onChange = vi.fn();
    const { rerender } = render(
      <LandPriceLookupField pricePerSqm="" onPricePerSqmChange={onChange} referenceDate="2025-04-20" jibun={JIBUN} />,
    );
    fireEvent.click(screen.getByTestId("year-opt-2025"));
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith("3100000");
    expect(requestedYears(fetchMock)).toEqual(["2025"]);
    rerender(
      <LandPriceLookupField pricePerSqm="3100000" onPricePerSqmChange={onChange} referenceDate="2025-04-20" jibun={JIBUN} />,
    );
    expect(screen.getByTestId("land-price-lookup-warning").textContent).toMatch(/공시일.*기준일/);
  });

  it("응답 연도 ≠ 요청 연도 → 경고", async () => {
    stubLandApi({ "2024": { price: 3_300_000, year: "2026", announcedDate: "2026-04-30" } });
    const onChange = vi.fn();
    const { rerender } = render(
      <LandPriceLookupField pricePerSqm="" onPricePerSqmChange={onChange} referenceDate="2024-12-01" jibun={JIBUN} />,
    );
    // 2024-12-01 → 추천 2024(당해) — 재조회 대상 아님
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    rerender(
      <LandPriceLookupField pricePerSqm="3300000" onPricePerSqmChange={onChange} referenceDate="2024-12-01" jibun={JIBUN} />,
    );
    expect(screen.getByTestId("land-price-lookup-warning").textContent).toContain("2024년분을 요청했으나 2026년분");
  });

  it("값을 직접 고치면 조회 정보 표시가 사라진다", async () => {
    stubLandApi({ "2024": Y2024 });
    const onChange = vi.fn();
    const { rerender } = render(
      <LandPriceLookupField pricePerSqm="" onPricePerSqmChange={onChange} referenceDate="2024-12-01" jibun={JIBUN} />,
    );
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    rerender(<LandPriceLookupField pricePerSqm="2900000" onPricePerSqmChange={onChange} referenceDate="2024-12-01" jibun={JIBUN} />);
    expect(screen.getByTestId("land-price-lookup-info")).toBeTruthy();
    rerender(<LandPriceLookupField pricePerSqm="2950000" onPricePerSqmChange={onChange} referenceDate="2024-12-01" jibun={JIBUN} />);
    expect(screen.queryByTestId("land-price-lookup-info")).toBeNull();
  });
});

describe("[G-2] 「↻ 자동」은 추천 연도를 고정하지 않는다", () => {
  it("2022 선택 → ↻ 자동 → 기준일 2024-07-10으로 변경 → 「2024년 (자동)」 · 조회 year=2024", async () => {
    const fetchMock = stubLandApi({ "2024": { price: 1_000_000, year: "2024", announcedDate: "2024-04-30" } });
    const props = { pricePerSqm: "", onPricePerSqmChange: () => {}, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} referenceDate="2024-03-10" />);
    expect(trigger()).toBe("2023년 (자동)");
    fireEvent.click(screen.getByTestId("year-opt-2022"));
    expect(trigger()).toBe("2022년");
    fireEvent.click(screen.getByText("↻ 자동"));
    expect(trigger()).toBe("2023년 (자동)");
    rerender(<LandPriceLookupField {...props} referenceDate="2024-07-10" />);
    expect(trigger()).toBe("2024년 (자동)");
    fireEvent.click(lookupBtn()[0]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(requestedYears(fetchMock)[0]).toBe("2024");
  });

  it("드롭다운에서 추천 연도를 직접 골라도 자동 상태 — 기준일 변경을 따른다", () => {
    const props = { pricePerSqm: "", onPricePerSqmChange: () => {}, jibun: JIBUN };
    const { rerender } = render(<LandPriceLookupField {...props} referenceDate="2024-03-10" />);
    fireEvent.click(screen.getByTestId("year-opt-2023"));
    rerender(<LandPriceLookupField {...props} referenceDate="2024-07-10" />);
    expect(trigger()).toBe("2024년 (자동)");
  });
});

describe("[G-3] 다필지 부속토지 — 행 지번으로 조회", () => {
  it("행마다 지번 칸이 있고, 조회는 그 행 지번으로 나간다 · 지번 없는 행은 조회 불가", async () => {
    const fetchMock = stubLandApi({ "2026": { price: 2_600_000, year: "2026", announcedDate: "2026-04-30" } });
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
    const inputs = screen.getAllByTestId(/^bsp-land-parcel-jibun-/);
    expect(inputs).toHaveLength(2);
    expect((inputs[0] as HTMLInputElement).value).toBe("서울특별시 종로구 청진동 2");

    const btns = lookupBtn();
    expect(btns[1]).toHaveProperty("disabled", true);
    fireEvent.click(btns[0]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://x");
    expect(url.searchParams.get("jibun")).toBe("서울특별시 종로구 청진동 2");

    fireEvent.change(inputs[1], { target: { value: "서울특별시 종로구 청진동 3" } });
    expect(onChange).toHaveBeenLastCalledWith([
      { areaM2: "100", pricePerM2: "", jibun: "서울특별시 종로구 청진동 2" },
      { areaM2: "100", pricePerM2: "", jibun: "서울특별시 종로구 청진동 3" },
    ]);
  });
});
