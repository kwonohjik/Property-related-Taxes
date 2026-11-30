/**
 * 공시가격 연도 경계·당해분 재조회 anchor (사용자 결정 2026-11-30 — 결정 2·3).
 *
 * 결정 3: 주택가격(개별·공동) 공시일 당일을 당해 연도 공시분으로 본다. 실제 공시일을 모를 때의 기본 경계는
 *   법정기한 4/30(부동산 가격공시에 관한 법률 시행령 §38①·§43① 「매년 4월 30일까지」) — 4/30 이상 = 당해.
 *   `recommendHousingPriceYear`(5/1부터 당해)와 `getDefaultPriceYear`(cutoff 0429)가 갈려 있었다.
 * 결정 2: `LandPriceLookupField`의 G-1 (나) 「당해분 재조회」를 `StandardPriceInput` 토지 칸에도 —
 *   자동 모드에서 앞 연도를 추천했는데 당해분의 실제 공시일 ≤ 기준일이면 당해분으로 채운다. 수동 모드는 경고만.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { getDefaultPriceYear } from "@/lib/hooks/useStandardPriceLookup";
import { recommendHousingPriceYear } from "@/lib/utils/land-price-year";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { NonPurchaseSplitInputsBlock } from "@/components/calc/transfer/NonPurchaseSplitInputsBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string };

/** 요청 연도별 응답 — NED 실측처럼 공시일은 대시 형식 */
function stubFetch(rows: Record<string, Row>) {
  const years: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    const q = new URL(url, "http://x").searchParams;
    const year = q.get("year") ?? "";
    years.push(year);
    const r = rows[year];
    if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return {
      ok: true,
      json: async () => ({ ...r, priceType: "land_price", message: `${r.year}년 개별공시지가 (원/㎡)` }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return years;
}

const ROWS_EARLY: Record<string, Row> = {
  "2023": { price: 800, year: "2023", announcedDate: "2023-04-28" },
  "2024": { price: 1000, year: "2024", announcedDate: "2024-04-30" },
  "2025": { price: 1200, year: "2025", announcedDate: "2025-04-30" },
};

function renderLand(referenceDate: string) {
  const onPrice = vi.fn();
  const onTotal = vi.fn();
  const onSuccess = vi.fn();
  const view = render(
    <StandardPriceInput
      propertyKind="land"
      totalPrice=""
      onTotalPriceChange={onTotal}
      pricePerSqm=""
      onPricePerSqmChange={onPrice}
      area="100"
      onAreaChange={() => {}}
      jibun="서울특별시 종로구 청진동 2"
      referenceDate={referenceDate}
      onLookupSuccess={onSuccess}
    />,
  );
  const select = view.container.querySelector("select") as HTMLSelectElement;
  return { onPrice, onTotal, onSuccess, select };
}

describe("(a) 결정 3 — 주택 경계 4/29·4/30·5/1, 두 함수 일치", () => {
  it.each([
    ["2025-04-29", 2024],
    ["2025-04-30", 2025],
    ["2025-05-01", 2025],
    ["2024-04-30", 2024],
    ["2024-04-29", 2023],
  ])("%s → %i년분", (d, y) => {
    expect(recommendHousingPriceYear(d)).toBe(y);
    expect(getDefaultPriceYear(d, "housing")).toBe(String(y));
  });
});

describe("(b) StandardPriceInput 토지 — 자동 모드 앞 연도 추천 + 당해분 공시일 ≤ 기준일 → 당해분", () => {
  it("기준일 2025-05-10: 2024 추천 → 2025년분(공시 2025.4.30.)으로 채운다", async () => {
    const years = stubFetch(ROWS_EARLY);
    const { onPrice, onTotal, onSuccess, select } = renderLand("2025-05-10");
    expect(select.value).toBe("2024");
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(onPrice).toHaveBeenLastCalledWith("1200");
    expect(onTotal).toHaveBeenLastCalledWith("120000");
    expect(onSuccess).toHaveBeenLastCalledWith({ year: "2025", price: 1200 });
    await waitFor(() => expect(select.value).toBe("2025"));
    expect(screen.getByText(/당해분을 채웠습니다/)).toBeTruthy();
    expect(screen.queryByText(/아직 고시 전/)).toBeNull();
  });
});

describe("(c) 수동 모드 — 다시 조회하지 않고 경고만", () => {
  it("2023 수동 선택: 2023년분만 요청·채움", async () => {
    const years = stubFetch(ROWS_EARLY);
    const { onPrice, select } = renderLand("2025-05-10");
    fireEvent.change(select, { target: { value: "2023" } });
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2023"]);
    expect(onPrice).toHaveBeenLastCalledWith("800");
    expect(select.value).toBe("2023");
  });

  it("2025 수동 선택 · 실제 공시일 2025-05-30 > 기준일 → 미고시 경고", async () => {
    stubFetch({ "2025": { price: 1200, year: "2025", announcedDate: "2025-05-30" } });
    const { onPrice, select } = renderLand("2025-05-10");
    fireEvent.change(select, { target: { value: "2025" } });
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(await screen.findByText(/아직 고시 전/)).toBeTruthy();
  });

  it("2025 수동 선택 · 실제 공시일 2025-04-30 ≤ 기준일 → 경고 없음(대시 형식 공시일을 실제 공시일로 읽는다)", async () => {
    stubFetch(ROWS_EARLY);
    const { onPrice, select } = renderLand("2025-05-10");
    fireEvent.change(select, { target: { value: "2025" } });
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(screen.getByText(/공시일 : 2025\.4\.30\./)).toBeTruthy();
    expect(screen.queryByText(/아직 고시 전/)).toBeNull();
  });
});

describe("(d) 당해분 공시일 > 기준일 → 앞 연도 유지", () => {
  it("기준일 2025-05-10 · 2025년분 공시일 2025-05-30 → 2024년분 그대로", async () => {
    const years = stubFetch({ ...ROWS_EARLY, "2025": { price: 1200, year: "2025", announcedDate: "2025-05-30" } });
    const { onPrice, onSuccess, select } = renderLand("2025-05-10");
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(onPrice).toHaveBeenLastCalledWith("1000");
    expect(onSuccess).toHaveBeenLastCalledWith({ year: "2024", price: 1000 });
    expect(select.value).toBe("2024");
    expect(screen.queryByText(/당해분을 채웠습니다/)).toBeNull();
  });

  it("당해분 응답 연도가 다르면(2025 요청 → 2024 응답) 바꾸지 않는다", async () => {
    stubFetch({ ...ROWS_EARLY, "2025": { price: 1000, year: "2024", announcedDate: "2024-04-30" } });
    const { onPrice, select } = renderLand("2025-05-10");
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onPrice).toHaveBeenCalled());
    expect(onPrice).toHaveBeenLastCalledWith("1000");
    expect(select.value).toBe("2024");
  });
});

describe("주택 StandardPriceInput — 재조회 범위 밖(토지만), 기본 경계는 결정 3", () => {
  it("개별주택 기준일 2025-04-29 → 2024 기본 · 요청 1회", async () => {
    const years = stubFetch({ "2024": { price: 300_000_000, year: "2024", announcedDate: "2024-04-30" } });
    const onTotal = vi.fn();
    const { container } = render(
      <StandardPriceInput propertyKind="house_individual" totalPrice="" onTotalPriceChange={onTotal} jibun="서울 어딘가 1" referenceDate="2025-04-29" />,
    );
    expect((container.querySelector("select") as HTMLSelectElement).value).toBe("2024");
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onTotal).toHaveBeenCalled());
    expect(years).toEqual(["2024"]);
  });
});

describe("(e) 호출부 실제 렌더 — NonPurchaseSplitInputsBlock(건물 → 토지 단가 칸)이 공용 지점을 경유", () => {
  it("상속 · 건물만 소유 · 상속개시일 2025-05-10 → 취득시 기준시가 칸이 2025년분으로 채워진다", async () => {
    const years = stubFetch(ROWS_EARLY);
    const onChange = vi.fn();
    const asset = {
      ...makeDefaultAsset(1),
      assetKind: "building",
      acquisitionCause: "inheritance",
      acquisitionDate: "2025-05-10",
      addressJibun: "서울특별시 종로구 청진동 2",
      selfOwns: "building_only",
      acquisitionArea: "100",
    } as AssetForm;
    render(<NonPurchaseSplitInputsBlock asset={asset} onChange={onChange} transferDate="2026-06-30" />);
    const btn = screen.getByRole("button", { name: "공시가격 조회" });
    fireEvent.click(btn);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ standardPricePerSqmAtAcq: "1200" }));
    expect(years).toEqual(["2024", "2025"]);
    expect(onChange).toHaveBeenCalledWith({ standardPriceAtAcq: "120000" });
  });
});
