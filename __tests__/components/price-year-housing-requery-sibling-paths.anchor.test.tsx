/**
 * 공시가격 연도 — 주택 칸 당해분 재조회(결정 4) · 형제 경로가 칸이 실제로 채운 연도를 읽기(결정 5) anchor.
 * 사용자 결정 2026-11-30.
 *
 * 결정 4: 주택 칸(`StandardPriceInput` 주택류 · `HousingStdPriceLookupField`)도 자동 모드에서 앞 연도를 추천했는데
 *   당해분의 **실제** 공시일 ≤ 기준일이면 당해분으로 채운다(결정 2 토지 칸과 같은 판정 `currentYearNoticeDate`).
 *   경계는 결정 3(4/30 당일 = 당해). 추정 공시일(`announcedDateEstimated`)은 확인 불가라 바꾸지 않는다.
 *   수동 모드는 고른 연도 그대로(경고만). 두 주택 위젯은 같은 기준일에 같은 연도·값을 채운다.
 * 결정 5: 고정 경계로 연도를 다시 계산하던 형제 경로 5곳이 칸이 실제로 채운 연도를 단일 출처로 읽는다.
 *   채운 연도를 모르면(직접 입력·옛 이력) 종전 고정 경계 그대로.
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
// 일괄 계산기 — 시점 spec(공시지가 기준연도·prefill)만 본다.
vi.mock("@/components/calc/building-std-price/MultiPointBuildingStdPriceModal", () => ({
  MultiPointBuildingStdPriceModal: (props: { points: Array<{ key: string; landPriceYear?: number; landPricePerM2: string }> }) => (
    <div
      data-testid="mp-stub"
      data-points={JSON.stringify(props.points.map((p) => ({ key: p.key, y: p.landPriceYear ?? null, v: p.landPricePerM2 })))}
    />
  ),
}));
// 단일 계산기 — 취득시 위치지수 prefill만 본다.
vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: (props: { prefill?: { acqLandPricePerSqm?: string } }) => (
    <span data-testid="bsp-stub" data-acq-land={props.prefill?.acqLandPricePerSqm ?? ""} />
  ),
}));

import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { HousingStdPriceLookupField } from "@/components/calc/inputs/HousingStdPriceLookupField";
import { PointBlock } from "@/components/calc/transfer/ThreePointPointBlock";
import { ThreePointStandardPriceInput } from "@/components/calc/transfer/ThreePointStandardPriceInput";
import { LandBuildingSplitSection } from "@/components/calc/transfer/LandBuildingSplitSection";
import { CommercialBuildingBlock } from "@/components/calc/transfer/CommercialBuildingBlock";
import { BuildingSec164Card } from "@/components/calc/transfer/BuildingSec164Card";
import { HouseValuationSection } from "@/components/calc/transfer/inheritance/HouseValuationSection";
import { SameAdjustmentPeriodSection } from "@/components/calc/transfer/SameAdjustmentPeriodSection";
import { sharesAcqLandPriceYear } from "@/lib/calc/building-std-batch-apply";
import { landPriceFillPatch } from "@/lib/calc/building-std-batch-apply";
import { landPriceFillOf } from "@/lib/calc/building-std-batch-apply";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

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

describe("(D4-5) 늦은 응답 — 당해분 응답이 오기 전에 기준일이 바뀌면 두 주택 위젯 모두 채우지 않고 다시 조회를 안내한다", () => {
  it.each(WIDGETS)("%s — 2025-04-29 조회 중 2024-06-01로 바꾸면 2025년분을 채우지 않는다", async (w) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const years: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const year = new URL(url, "http://x").searchParams.get("year") ?? "";
      years.push(year);
      if (year === "2025") await gate; // 당해분 응답을 붙잡아 둔다
      const r = H_ROWS[year];
      return { ok: true, json: async () => ({ priceType: "apart_housing_price", message: `${r.year}년분`, ...r }) };
    }));
    const onValue = vi.fn();
    function Harness({ referenceDate }: { referenceDate: string }) {
      const [v, setV] = useState("");
      return w === "StandardPriceInput" ? (
        <StandardPriceInput propertyKind="house_apart" totalPrice={v} onTotalPriceChange={(x) => { onValue(x); setV(x); }} jibun={JIBUN} referenceDate={referenceDate} />
      ) : (
        <HousingStdPriceLookupField label="기준시가" value={v} onChange={(x) => { onValue(x); setV(x); }} jibun={JIBUN} referenceDate={referenceDate} testidPrefix="t" />
      );
    }
    const view = render(<Harness referenceDate="2025-04-29" />);
    fireEvent.click(w === "StandardPriceInput" ? screen.getByRole("button", { name: "공시가격 조회" }) : screen.getByTestId("t-lookup-btn"));
    await waitFor(() => expect(years).toEqual(["2024", "2025"]));
    view.rerender(<Harness referenceDate="2024-06-01" />);
    release();
    await waitFor(() => expect(screen.getByText(/조회하는 사이 기준일이 바뀌어 결과를 채우지 않았습니다/)).toBeTruthy());
    expect(onValue).not.toHaveBeenCalled();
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

// ── 결정 5 ───────────────────────────────────────────────────────────────

const L_ROWS: Record<string, Row> = {
  "2023": { price: 800, year: "2023", announcedDate: "2023-05-31" },
  "2024": { price: 1000, year: "2024", announcedDate: "2024-05-31" },
  "2025": { price: 1200, year: "2025", announcedDate: "2025-04-30" },
};

describe("(D5-1) ThreePointPointBlock — 자동 모드 당해분 재조회 · 채운 연도를 연도 칸(phdLandPriceYearAt*)에 남긴다", () => {
  function renderPoint(over: { selectedYear?: string; isManual?: boolean; referenceDate?: string } = {}) {
    const onYear = vi.fn();
    const onPrice = vi.fn();
    render(
      <PointBlock
        label="양도시"
        referenceDate={over.referenceDate ?? "2025-05-10"}
        selectedYear={over.selectedYear ?? ""}
        isManual={over.isManual ?? false}
        onYearChange={onYear}
        landPricePerSqm=""
        onLandPricePerSqmChange={onPrice}
        buildingStdPrice=""
        onBuildingStdPriceChange={() => {}}
        jibun={JIBUN}
        landOnly
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    return { onYear, onPrice };
  }

  it("기준일 2025-05-10: 2024 추천 → 2025년분(공시 4/30)으로 채우고 연도 2025(자동)를 남긴다", async () => {
    const years = stubFetch(L_ROWS, "land_price");
    const { onYear, onPrice } = renderPoint();
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(onPrice).toHaveBeenLastCalledWith("1200");
    expect(onYear).toHaveBeenLastCalledWith("2025", false);
  });

  it("당해분 공시일이 기준일 뒤면 앞 연도 그대로(종전) — 연도 칸 변경 없음", async () => {
    const years = stubFetch({ ...L_ROWS, "2025": { ...L_ROWS["2025"], announcedDate: "2025-05-30" } }, "land_price");
    const { onYear, onPrice } = renderPoint();
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(onPrice).toHaveBeenLastCalledWith("1000");
    expect(onYear).not.toHaveBeenCalled();
  });

  it("수동 모드(2023) — 고른 연도만 조회", async () => {
    const years = stubFetch(L_ROWS, "land_price");
    const { onYear, onPrice } = renderPoint({ selectedYear: "2023", isManual: true });
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2023"]);
    expect(onPrice).toHaveBeenLastCalledWith("800");
    expect(onYear).not.toHaveBeenCalled();
  });
});

describe("(D5-1b) ThreePointStandardPriceInput 취득시 공유 판정 — 토지 칸이 채운 연도로 비교(건물 취득일 미공시분을 위치지수로 넘기지 않는다)", () => {
  /** 연도·공시지가 칸을 부모가 들고 있는 제어 렌더 — PointBlock이 남긴 연도가 다음 렌더의 공유 판정에 들어간다 */
  function renderThreePoint(buildingDate: string, landDate?: string) {
    function Harness() {
      const [year, setYear] = useState({ y: "", manual: false });
      const [land, setLand] = useState("");
      return (
        <ThreePointStandardPriceInput
          enableBatchCalc
          jibun={JIBUN}
          acquisitionDate={buildingDate}
          acqLandReferenceDate={landDate}
          landPriceYearAtAcq={year.y}
          landPriceYearAtAcqIsManual={year.manual}
          onLandPriceYearAtAcqChange={(y, manual) => setYear({ y, manual })}
          landPricePerSqmAtAcq={land}
          onLandPricePerSqmAtAcqChange={setLand}
          buildingStdPriceAtAcq=""
          onBuildingStdPriceAtAcqChange={() => {}}
          firstDisclosureDate=""
          landPriceYearAtFirst=""
          landPriceYearAtFirstIsManual={false}
          onLandPriceYearAtFirstChange={() => {}}
          landPricePerSqmAtFirst=""
          onLandPricePerSqmAtFirstChange={() => {}}
          buildingStdPriceAtFirst=""
          onBuildingStdPriceAtFirstChange={() => {}}
          transferDate=""
          landPriceYearAtTransfer=""
          landPriceYearAtTransferIsManual={false}
          onLandPriceYearAtTransferChange={() => {}}
          landPricePerSqmAtTransfer=""
          onLandPricePerSqmAtTransferChange={() => {}}
          buildingStdPriceAtTransfer=""
          onBuildingStdPriceAtTransferChange={() => {}}
        />
      );
    }
    render(<Harness />);
    // ① 취득시 블록이 첫 번째 「공시지가 조회」
    fireEvent.click(screen.getAllByRole("button", { name: "공시지가 조회" })[0]);
  }
  const acqPoint = () =>
    (JSON.parse(screen.getByTestId("mp-stub").getAttribute("data-points")!) as Array<{ key: string; y: number | null; v: string }>)
      .find((p) => p.key === "acquisition");

  it("토지 2025-05-10이 2025년분(4/30 공시)을 채워도 건물 2025-04-20(2025년분 미공시) → 공유하지 않는다(건물 연도 2024 · 빈 값)", async () => {
    const years = stubFetch(L_ROWS, "land_price");
    renderThreePoint("2025-04-20", "2025-05-10");
    await waitFor(() => expect(acqPoint()?.v).not.toBe(undefined));
    await waitFor(() => expect(years).toEqual(["2024", "2025"]));
    // 토지 칸은 2025년분으로 채워졌다 — 그 값을 건물 취득일 위치지수로 넘기지 않는다
    await waitFor(() => expect(screen.getAllByDisplayValue("1,200").length).toBeGreaterThan(0));
    expect(acqPoint()).toEqual({ key: "acquisition", y: 2024, v: "" });
  });

  it("건물 2025-07-01(2025)이면 토지 칸이 채운 2025년분을 공유한다(종전 고정 경계 2024≠2025로는 불공유)", async () => {
    stubFetch(L_ROWS, "land_price");
    renderThreePoint("2025-07-01", "2025-05-10");
    await waitFor(() => expect(acqPoint()).toEqual({ key: "acquisition", y: 2025, v: "1200" }));
  });

  it("토지·건물 취득일이 같으면(2025-05-10) 채운 2025년분을 그대로 공유한다", async () => {
    stubFetch(L_ROWS, "land_price");
    renderThreePoint("2025-05-10");
    await waitFor(() => expect(acqPoint()).toEqual({ key: "acquisition", y: 2025, v: "1200" }));
  });

  it("건물 2025-05-20 — 공시일 기록이 없어 건물 쪽은 고정 경계 2024 → 불공유(조회 행으로 연다 · 남은 한계)", async () => {
    stubFetch(L_ROWS, "land_price");
    renderThreePoint("2025-05-20", "2025-05-10");
    await waitFor(() => expect(screen.getAllByDisplayValue("1,200").length).toBeGreaterThan(0));
    expect(acqPoint()).toEqual({ key: "acquisition", y: 2024, v: "" });
  });
});

describe("(D5-6) 조회 기록은 칸마다 평면 키 — 같은 자산의 두 칸 조회가 겹쳐도 먼저 끝난 칸의 기록이 남는다", () => {
  it("클릭 시점 렌더의 자산으로 만든 두 patch를 차례로 얕은 병합해도 두 칸 기록이 모두 남는다", () => {
    const clicked = { ...makeDefaultAsset(1) } as AssetForm; // 두 칸을 연달아 누른 시점의 렌더 — 기록 없음
    const fA = { price: "1100", year: "2004", notice: "20040430" };
    const fB = { price: "1200", year: "2025", notice: "20250430" };
    const pA = landPriceFillPatch("cbLandPricePerSqmAtAcq", "1100", fA);
    const pB = landPriceFillPatch("cbLandPricePerSqmAtTransfer", "1200", fB);
    let latest = { ...clicked, ...pA }; // A 먼저 끝남
    latest = { ...latest, ...pB }; // B 늦게 끝남 — 얕은 병합(Step·CompanionAssetsSection updateAsset과 같다)
    expect(landPriceFillOf(latest, "cbLandPricePerSqmAtAcq")).toEqual(fA);
    expect(landPriceFillOf(latest, "cbLandPricePerSqmAtTransfer")).toEqual(fB);
    expect(latest.cbLandPricePerSqmAtAcq).toBe("1100");
  });
});

const FILL_2025 = { price: "1200", year: "2025", notice: "20250430" };

describe("(D5-2) sharesAcqLandPriceYear — 토지 칸이 채운 연도(+확인된 공시일)로 판정", () => {
  const a = (land: string, bldg: string) => ({ acquisitionDate: bldg, landAcquisitionDate: land });
  it("토지 2025-05-10 당해분(2025) 채움 · 건물 2025-06-10(2025) → 공유(종전 고정 경계는 2024≠2025로 불공유)", () => {
    expect(sharesAcqLandPriceYear(a("2025-05-10", "2025-06-10"), FILL_2025)).toBe(true);
  });
  it("토지 2025-05-10 당해분 채움 · 건물 2025-05-20 — 2025년분 공시(4/30)가 건물 취득일 전이라 2025 → 공유", () => {
    expect(sharesAcqLandPriceYear(a("2025-05-10", "2025-05-20"), FILL_2025)).toBe(true);
  });
  it("토지 2025-05-10 앞 연도(2024) 채움 · 당해분 공시 5/28 확인 · 건물 2025-05-30 → 건물은 2025 → 불공유", () => {
    const fill = { price: "1000", year: "2024", notice: "20240531", probe: { year: "2025", notice: "20250528" } };
    expect(sharesAcqLandPriceYear(a("2025-05-10", "2025-05-30"), fill)).toBe(false);
  });
  it("채운 연도를 모르면 종전 고정 경계(2024 vs 2025 → 불공유 · 2024 vs 2024 → 공유)", () => {
    expect(sharesAcqLandPriceYear(a("2025-05-10", "2025-06-10"))).toBe(false);
    expect(sharesAcqLandPriceYear(a("2025-05-10", "2025-05-20"))).toBe(true);
  });
});

describe("(D5-2) LandBuildingSplitSection 토지 카드 기록 · AcqBuildingStdField·:401 안내가 그 연도를 읽는다", () => {
  const noop = () => {};
  function renderSplit(init: Partial<AssetForm>, onAssetChange: (p: Partial<AssetForm>) => void = noop) {
    const asset: AssetForm = {
      ...makeDefaultAsset(1),
      assetKind: "building",
      acquisitionCause: "purchase",
      acquisitionDate: "2025-06-10",
      landAcquisitionDate: "2025-05-10",
      hasSeperateLandAcquisitionDate: true,
      addressJibun: JIBUN,
      landAcqMode: "actual",
      buildingAcqMode: "estimated",
      standardPricePerSqmAtAcq: "1200",
      acquisitionArea: "200",
      ...init,
    } as AssetForm;
    render(
      <LandBuildingSplitSection
        selfOwns="both"
        landAcqMode="actual"
        onLandAcqModeChange={noop}
        buildingAcqMode="estimated"
        onBuildingAcqModeChange={noop}
        landAcquisitionPrice="300000000"
        onLandAcquisitionPriceChange={noop}
        buildingAcquisitionPrice=""
        onBuildingAcquisitionPriceChange={noop}
        landSalesCaseValue=""
        onLandSalesCaseValueChange={noop}
        buildingSalesCaseValue=""
        onBuildingSalesCaseValueChange={noop}
        landDirectExpenses=""
        onLandDirectExpensesChange={noop}
        buildingDirectExpenses=""
        onBuildingDirectExpensesChange={noop}
        isSeparateAcq
        acqStdPriceRequired
        acqStdRequiredLand={false}
        acqStdRequiredBuilding
        isPhdBothEstimated={false}
        saleStdInLandPart={false}
        saleStdInBuildingPart={false}
        asset={asset}
        onAssetChange={onAssetChange}
        transferDate="2026-03-06"
      />,
    );
  }

  it("토지 카드가 당해분(2025)을 채우면 값과 채운 연도를 한 patch로 남긴다", async () => {
    stubFetch(L_ROWS, "land_price");
    const onAssetChange = vi.fn();
    renderSplit({ standardPricePerSqmAtAcq: "" }, onAssetChange);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onAssetChange).toHaveBeenCalled());
    const patch = onAssetChange.mock.calls.find((c) => "standardPricePerSqmAtAcq" in c[0])?.[0];
    expect(patch).toMatchObject({
      standardPricePerSqmAtAcq: "1200",
      standardPricePerSqmAtAcqLookupFill: { price: "1200", year: "2025", notice: "20250430" },
    });
  });

  it("채운 연도 2025 = 건물 취득일 연도 2025 → 건물 계산기에 위치지수 공시지가를 넘기고 안내도 「위치지수·부속토지」", () => {
    renderSplit({ standardPricePerSqmAtAcqLookupFill: FILL_2025 } as Partial<AssetForm>);
    expect(screen.getByTestId("bsp-stub").getAttribute("data-acq-land")).toBe("1200");
    expect(screen.getByTestId("split-land-std-calc-unused-note").textContent).toContain("위치지수·부속토지");
  });

  it("칸 값을 직접 고쳤으면(기록과 다름) 채운 연도를 모른다 — 종전 고정 경계(2024≠2025) 그대로", () => {
    renderSplit({ standardPricePerSqmAtAcq: "1300", standardPricePerSqmAtAcqLookupFill: FILL_2025 } as Partial<AssetForm>);
    expect(screen.getByTestId("bsp-stub").getAttribute("data-acq-land")).toBe("");
    expect(screen.getByTestId("split-land-std-calc-unused-note").textContent).toContain("기준연도가 달라");
  });
});

const pointsOf = () =>
  JSON.parse(screen.getByTestId("mp-stub").getAttribute("data-points") ?? "[]") as Array<{ key: string; y: number | null; v: string }>;
const yearOf = (key: string) => pointsOf().find((p) => p.key === key)?.y;

describe("(D5-3) CommercialBuildingBlock — 일괄 계산기 공시지가 기준연도 = 아래 공시지가 칸이 채운 연도", () => {
  const cbAsset = (over: Partial<AssetForm> = {}) =>
    ({
      ...makeDefaultAsset(1),
      assetKind: "commercial_building",
      acquisitionCause: "purchase",
      useEstimatedAcquisition: true,
      acquisitionDate: "2004-05-10", // 일괄 계산기는 최초고시(2005) 전 취득(pre_disclosure)에서만 뜬다
      cbEra: "pre_disclosure",
      cbExclusiveArea: "36",
      cbSharedArea: "33.52",
      cbLandArea: "12.57",
      addressJibun: JIBUN,
      cbLandPricePerSqmAtAcq: "1100",
      cbLandPricePerSqmAtTransfer: "1200",
      ...over,
    }) as AssetForm;

  it("취득·양도 칸이 당해분으로 채웠으면 그 연도(2004·2025)", () => {
    render(
      <CommercialBuildingBlock
        asset={cbAsset({
          cbLandPricePerSqmAtAcqLookupFill: { price: "1100", year: "2004", notice: "20040430" },
          cbLandPricePerSqmAtTransferLookupFill: FILL_2025,
        } as Partial<AssetForm>)}
        onChange={() => {}}
        transferDate="2025-05-10"
      />,
    );
    expect(yearOf("acquisition")).toBe(2004);
    expect(yearOf("transfer")).toBe(2025);
  });

  it("채운 연도를 모르면 종전 고정 경계(2003·2024)", () => {
    render(<CommercialBuildingBlock asset={cbAsset()} onChange={() => {}} transferDate="2025-05-10" />);
    expect(yearOf("acquisition")).toBe(2003);
    expect(yearOf("transfer")).toBe(2024);
  });

  it("양도시 공시지가 칸 조회 → 값과 채운 연도를 한 patch로 남긴다", async () => {
    stubFetch(L_ROWS, "land_price");
    const onChange = vi.fn();
    render(<CommercialBuildingBlock asset={cbAsset({ cbLandPricePerSqmAtTransfer: "" })} onChange={onChange} transferDate="2025-05-10" />);
    const btns = screen.getAllByRole("button", { name: "공시지가 조회" });
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "cbLandPricePerSqmAtTransfer" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "cbLandPricePerSqmAtTransfer" in c[0])?.[0];
    expect(patch).toMatchObject({
      cbLandPricePerSqmAtTransfer: "1200",
      cbLandPricePerSqmAtTransferLookupFill: { year: "2025" },
    });
  });
});

/** 2005.4.30. 전 상속 주택 건물 + 토지 매매 — building-sec164-card.d2-4b 시드 */
const sec164Asset = (over: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1),
    addressJibun: JIBUN,
    assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2003-05-01", inheritanceStartDate: "2003-05-01", inheritanceDate: "2003-05-01",
    decedentAcquisitionDate: "1990-01-01", landCauseHost: "inheritance", landAcquisitionCause: "purchase", landAcquisitionDate: "2020-01-10",
    hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual",
    inheritanceAssetKind: "house_individual", acquisitionArea: "200", transferArea: "200",
    inhHouseValLandPricePerSqmAtFirst: "1000",
    ...over,
  }) as AssetForm;

describe("(D5-4) BuildingSec164Card — 최초공시 시점 공시지가 기준연도 = 최초공시 공시지가 칸이 채운 연도", () => {
  it("채운 연도(2005)를 읽는다 · 취득시는 prefill이 없어 종전 그대로(2002)", () => {
    render(
      <BuildingSec164Card
        asset={sec164Asset({ inhHouseValLandPricePerSqmAtFirstLookupFill: { price: "1000", year: "2005", notice: "20050428" } } as Partial<AssetForm>)}
        onChange={() => {}}
      />,
    );
    expect(yearOf("firstDisclosure")).toBe(2005);
    expect(yearOf("acquisition")).toBe(2002);
  });

  it("채운 연도를 모르면 종전 고정 경계(2004)", () => {
    render(<BuildingSec164Card asset={sec164Asset()} onChange={() => {}} />);
    expect(yearOf("firstDisclosure")).toBe(2004);
  });

  it("최초공시 공시지가 칸 조회 → 값과 채운 연도를 한 patch로 남긴다", async () => {
    stubFetch({ "2004": { price: 900, year: "2004", announcedDate: "2004-05-31" }, "2005": { price: 1000, year: "2005", announcedDate: "2005-04-28" } }, "land_price");
    const onChange = vi.fn();
    render(<BuildingSec164Card asset={sec164Asset({ inhHouseValLandPricePerSqmAtFirst: "" })} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await waitFor(() => expect(onChange.mock.calls.some((c) => "inhHouseValLandPricePerSqmAtFirst" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "inhHouseValLandPricePerSqmAtFirst" in c[0])?.[0];
    expect(patch).toMatchObject({
      inhHouseValLandPricePerSqmAtFirst: "1000",
      inhHouseValLandPricePerSqmAtFirstLookupFill: { year: "2005", notice: "20050428" },
    });
  });
});

describe("(D5-5) HouseValuationSection — 3시점 공시지가 기준연도 = 각 시점 공시지가 칸이 채운 연도", () => {
  const hvAsset = (over: Partial<AssetForm> = {}) =>
    ({
      ...makeDefaultAsset(1),
      addressJibun: JIBUN,
      assetKind: "housing",
      acquisitionCause: "inheritance",
      acquisitionDate: "2003-05-10",
      inheritanceStartDate: "2003-05-10",
      inheritanceAssetKind: "house_individual",
      inhHouseValLandPricePerSqmAtInheritance: "700",
      inhHouseValLandPricePerSqmAtFirst: "1000",
      inhHouseValLandPricePerSqmAtTransfer: "1200",
      ...over,
    }) as AssetForm;

  it("세 칸이 당해분으로 채웠으면 그 연도(2003·2005·2025)", () => {
    render(
      <HouseValuationSection
        asset={hvAsset({
          inhHouseValLandPricePerSqmAtInheritanceLookupFill: { price: "700", year: "2003", notice: "20030430" },
          inhHouseValLandPricePerSqmAtFirstLookupFill: { price: "1000", year: "2005", notice: "20050428" },
          inhHouseValLandPricePerSqmAtTransferLookupFill: FILL_2025,
        } as Partial<AssetForm>)}
        transferDate="2025-05-10"
        onChange={() => {}}
      />,
    );
    expect(yearOf("acquisition")).toBe(2003);
    expect(yearOf("firstDisclosure")).toBe(2005);
    expect(yearOf("transfer")).toBe(2025);
  });

  it("채운 연도를 모르면 종전 고정 경계(2002·2004·2024)", () => {
    render(<HouseValuationSection asset={hvAsset()} transferDate="2025-05-10" onChange={() => {}} />);
    expect(yearOf("acquisition")).toBe(2002);
    expect(yearOf("firstDisclosure")).toBe(2004);
    expect(yearOf("transfer")).toBe(2024);
  });

  it("양도시 공시지가 칸 조회 → 값과 채운 연도를 한 patch로 남긴다", async () => {
    stubFetch(L_ROWS, "land_price");
    const onChange = vi.fn();
    render(<HouseValuationSection asset={hvAsset({ inhHouseValLandPricePerSqmAtTransfer: "" })} transferDate="2025-05-10" onChange={onChange} />);
    // 양도시 칸이 화면 첫 번째 공시지가 조회 칸이다(HouseValuationSection 렌더 순서)
    fireEvent.click(screen.getAllByRole("button", { name: "공시지가 조회" })[0]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "inhHouseValLandPricePerSqmAtTransfer" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "inhHouseValLandPricePerSqmAtTransfer" in c[0])?.[0];
    expect(patch).toMatchObject({
      inhHouseValLandPricePerSqmAtTransfer: "1200",
      inhHouseValLandPricePerSqmAtTransferLookupFill: { year: "2025" },
    });
  });
});
