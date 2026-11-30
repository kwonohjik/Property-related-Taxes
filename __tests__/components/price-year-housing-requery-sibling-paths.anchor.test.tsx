/**
 * 공시가격 연도 — 주택 칸 당해분 재조회(결정 4) · 형제 경로가 칸이 실제로 채운 연도를 읽기(결정 5) anchor.
 * 사용자 결정 2026-11-30.
 *
 * 결정 4: 주택 칸(`StandardPriceInput` 주택류 · `HousingStdPriceLookupField`)도 자동 모드에서 앞 연도를 추천했는데
 *   당해분의 **실제** 공시일 ≤ 기준일이면 당해분으로 채운다(결정 2 토지 칸과 같은 판정 `currentYearNoticeDate`).
 *   경계는 결정 3(4/30 당일 = 당해). 추정 공시일(`announcedDateEstimated`)은 확인 불가라 바꾸지 않는다.
 *   수동 모드는 고른 연도 그대로(경고만). 두 주택 위젯은 같은 기준일에 같은 연도·값을 채운다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

// base-ui Select는 jsdom에서 항목 선택이 번거롭다 — 항목을 버튼으로 펼친 대역(표시·선택 계약만 같다).
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<{ onValueChange?: (v: string) => void }>({});
  const Select = ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
    <Ctx.Provider value={{ onValueChange }}>{children}</Ctx.Provider>
  );
  const SelectTrigger = ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div data-testid={rest["data-testid"] as string | undefined}>{children}</div>
  );
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const SelectItem = ({ value, children }: { value: string; children: ReactNode }) => {
    const { onValueChange } = useContext(Ctx);
    return (
      <button type="button" data-select-item={value} onClick={() => onValueChange?.(value)}>
        {children}
      </button>
    );
  };
  return {
    Select, SelectTrigger, SelectContent: Pass, SelectItem, SelectValue: Pass, SelectGroup: Pass,
    SelectLabel: Pass, SelectSeparator: () => null, SelectScrollUpButton: () => null, SelectScrollDownButton: () => null,
  };
});
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { HousingStdPriceLookupField } from "@/components/calc/inputs/HousingStdPriceLookupField";
import { SameAdjustmentPeriodSection } from "@/components/calc/transfer/SameAdjustmentPeriodSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string; announcedDateEstimated?: boolean; priceType?: string };

/** 요청 연도별 응답 — NED 실측처럼 공시일은 대시 형식. 요청 연도를 순서대로 남긴다. */
function stubFetch(rows: Record<string, Row>, priceType: string) {
  const years: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    years.push(year);
    const r = rows[year];
    if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType, message: `${r.year}년분`, ...r }) };
  }));
  return years;
}

const JIBUN = "서울특별시 종로구 청진동 2";

// ── 결정 4 ───────────────────────────────────────────────────────────────

/** 2025년분 실제 공시일 4/28 — 법정기한(4/30)보다 이른 해 */
const H_ROWS: Record<string, Row> = {
  "2023": { price: 400_000_000, year: "2023", announcedDate: "2023-04-28" },
  "2024": { price: 500_000_000, year: "2024", announcedDate: "2024-04-30" },
  "2025": { price: 600_000_000, year: "2025", announcedDate: "2025-04-28" },
};

type Widget = "StandardPriceInput" | "HousingStdPriceLookupField";

function renderHousing(w: Widget, referenceDate: string) {
  const onValue = vi.fn();
  if (w === "StandardPriceInput") {
    const v = render(
      <StandardPriceInput propertyKind="house_apart" totalPrice="" onTotalPriceChange={onValue} jibun={JIBUN} referenceDate={referenceDate} />,
    );
    const select = v.container.querySelector("select") as HTMLSelectElement;
    return {
      onValue,
      click: () => fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" })),
      shownYear: () => select.value,
      pick: (y: string) => fireEvent.change(select, { target: { value: y } }),
    };
  }
  // 실사용처럼 칸 값을 부모가 들고 있는 제어 컴포넌트로 — 조회 정보(연도 표시·경고)는 칸 값이 조회값 그대로일 때만 쓴다
  function Harness() {
    const [v, setV] = useState("");
    return (
      <HousingStdPriceLookupField
        label="기준시가"
        value={v}
        onChange={(x) => { onValue(x); setV(x); }}
        jibun={JIBUN}
        referenceDate={referenceDate}
        testidPrefix="t"
      />
    );
  }
  render(<Harness />);
  return {
    onValue,
    click: () => fireEvent.click(screen.getByTestId("t-lookup-btn")),
    shownYear: () => (screen.getByTestId("t-year-select").textContent ?? "").match(/(\d{4})년/)?.[1] ?? "",
    pick: (y: string) => fireEvent.click(document.querySelector(`[data-select-item="${y}"]`)!),
  };
}

const WIDGETS: Widget[] = ["StandardPriceInput", "HousingStdPriceLookupField"];

describe("(D4-1) 주택 자동 모드 — 4/27·4/28·4/29·4/30·5/1 경계 × 실제 공시일 이른 해(4/28) 당해분 재조회 · 두 위젯 parity", () => {
  it.each(
    WIDGETS.flatMap((w) => [
      [w, "2025-04-27", ["2024", "2025"], "500000000", "2024"], // 공시 4/28 > 기준일 → 앞 연도 그대로
      [w, "2025-04-28", ["2024", "2025"], "600000000", "2025"], // 공시일 당일 = 당해분
      [w, "2025-04-29", ["2024", "2025"], "600000000", "2025"], // 경계(4/30) 전이지만 이미 공시 → 당해분
      [w, "2025-04-30", ["2025"], "600000000", "2025"], // 결정 3 — 4/30 당일 = 당해(재조회 불필요)
      [w, "2025-05-01", ["2025"], "600000000", "2025"],
    ] as const),
  )("%s 기준일 %s → 요청 %j · 채움 %s · 연도 칸 %s", async (w, ref, reqs, value, shown) => {
    const years = stubFetch(H_ROWS, "apart_housing_price");
    const h = renderHousing(w, ref);
    h.click();
    await waitFor(() => expect(h.onValue).toHaveBeenCalled());
    expect(years).toEqual(reqs);
    expect(h.onValue).toHaveBeenLastCalledWith(value);
    await waitFor(() => expect(h.shownYear()).toBe(shown));
  });
});

describe("(D4-2) 추정 공시일(개별주택 pblntfDe 없음)이면 확인 불가 — 당해분으로 바꾸지 않는다", () => {
  it.each(WIDGETS)("%s — 2025년분 공시일 추정 → 2024년분 그대로", async (w) => {
    const years = stubFetch(
      { ...H_ROWS, "2025": { ...H_ROWS["2025"], announcedDateEstimated: true } },
      "indvd_housing_price",
    );
    const h = renderHousing(w, "2025-04-29");
    h.click();
    await waitFor(() => expect(h.onValue).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(h.onValue).toHaveBeenLastCalledWith("500000000");
    expect(h.shownYear()).toBe("2024");
  });
});

describe("(D4-3) 수동 모드 — 고른 연도만 조회(재조회 없음) · 기준일 뒤 공시면 경고만", () => {
  it.each(WIDGETS)("%s — 기준일 2025-04-29에 2023을 고르면 2023년분만", async (w) => {
    const years = stubFetch(H_ROWS, "apart_housing_price");
    const h = renderHousing(w, "2025-04-29");
    h.pick("2023");
    h.click();
    await waitFor(() => expect(h.onValue).toHaveBeenCalled());
    expect(years).toEqual(["2023"]);
    expect(h.onValue).toHaveBeenLastCalledWith("400000000");
    expect(h.shownYear()).toBe("2023");
  });

  it.each(WIDGETS)("%s — 기준일 2025-04-27에 2025를 고르면 2025년분만 채우고 미고시 경고", async (w) => {
    const years = stubFetch(H_ROWS, "apart_housing_price");
    const h = renderHousing(w, "2025-04-27");
    h.pick("2025");
    h.click();
    await waitFor(() => expect(h.onValue).toHaveBeenCalled());
    expect(years).toEqual(["2025"]);
    expect(h.onValue).toHaveBeenLastCalledWith("600000000");
    expect(screen.getByText(/아직 고시 전|기준일 현재 공시되지 않은/)).toBeTruthy();
  });
});

describe("(D4-4) §164⑧ 직전 고시분 자동 조회(주택) — 취득시 주택 칸과 같은 연도(당해분 실제 공시일 ≤ 취득일이면 한 해 함께 옮김)", () => {
  // 조정월수 파생은 YYYYMMDD 공시일을 읽는다(deriveAdjustmentMonths)
  const COMPACT: Record<string, Row> = {
    "2023": { price: 400_000_000, year: "2023", announcedDate: "20230428" },
    "2024": { price: 500_000_000, year: "2024", announcedDate: "20240430" },
    "2025": { price: 600_000_000, year: "2025", announcedDate: "20250428" },
  };
  function renderSap() {
    const onChange = vi.fn();
    render(
      <SameAdjustmentPeriodSection
        asset={{ ...makeDefaultAsset(1), sapEnabled: true, acquisitionDate: "2025-04-29" }}
        onChange={onChange}
        transferDate="2025-12-01"
        jibun={JIBUN}
        assetKind="housing"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "직전 고시분 조회" }));
    return onChange;
  }

  it("취득일 2025-04-29 · 2025년분 공시 4/28 → 취득당시 2025 · 전기 2024(취득시 칸과 같은 2025)", async () => {
    const years = stubFetch(COMPACT, "apart_housing_price");
    const onChange = renderSap();
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect([...years].sort()).toEqual(["2024", "2025"]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ sapPriorStdPrice: "500000000" }));
  });

  it("2025년분 공시일 추정(개별주택) → 고정 경계 그대로(취득당시 2024 · 전기 2023)", async () => {
    const years = stubFetch({ ...COMPACT, "2025": { ...COMPACT["2025"], announcedDateEstimated: true } }, "indvd_housing_price");
    const onChange = renderSap();
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(years[0]).toBe("2025");
    expect(years.slice(1).sort()).toEqual(["2023", "2024"]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ sapPriorStdPrice: "400000000" }));
  });
});
