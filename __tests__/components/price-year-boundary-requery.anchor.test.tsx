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
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { getDefaultPriceYear } from "@/lib/hooks/useStandardPriceLookup";
import { recommendHousingPriceYear } from "@/lib/utils/land-price-year";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { NonPurchaseSplitInputsBlock } from "@/components/calc/transfer/NonPurchaseSplitInputsBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { BurdenedGiftTransferSection } from "@/components/calc/inheritance/estate-card/variants/BurdenedGiftTransferSection";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { SameAdjustmentPeriodSection } from "@/components/calc/transfer/SameAdjustmentPeriodSection";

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

// 결정 4(2026-11-30)로 주택 칸도 자동 모드 당해분 재조회 대상이 됐다 — 종전 단언 「요청 1회(2024만)」는 「주택은 재조회 범위 밖」
// 잠정 범위를 고정한 값이었다. 기본 경계(결정 3)와 「당해분을 확인하지 못하면 앞 연도 값 그대로」는 그대로 고정한다.
// 재조회 경계·parity는 price-year-housing-requery-sibling-paths.anchor.test.tsx (D4-*).
describe("주택 StandardPriceInput — 기본 경계는 결정 3 · 당해분 미확인이면 앞 연도 값 그대로(결정 4)", () => {
  it("개별주택 기준일 2025-04-29 → 2024 기본 · 2025년분 없음 → 2024년분 채움", async () => {
    const years = stubFetch({ "2024": { price: 300_000_000, year: "2024", announcedDate: "2024-04-30" } });
    const onTotal = vi.fn();
    const { container } = render(
      <StandardPriceInput propertyKind="house_individual" totalPrice="" onTotalPriceChange={onTotal} jibun="서울 어딘가 1" referenceDate="2025-04-29" />,
    );
    expect((container.querySelector("select") as HTMLSelectElement).value).toBe("2024");
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(onTotal).toHaveBeenCalled());
    expect(years).toEqual(["2024", "2025"]);
    expect(onTotal).toHaveBeenLastCalledWith("300000000");
    expect((container.querySelector("select") as HTMLSelectElement).value).toBe("2024");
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
    // 건물은 토지 공시지가 칸(`LandPriceLookupField`) — 버튼 「공시지가 조회」. 계획서 building-std-land-only-other-paths PR-2.
    //   양도시 축 A 토지 칸에도 같은 버튼이 있다 — DOM 순서상 첫 번째가 취득시 칸이다(아래 패치 키 `standardPricePerSqmAtAcq`가 그 증거).
    const btn = screen.getAllByRole("button", { name: "공시지가 조회" })[0];
    fireEvent.click(btn);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ standardPricePerSqmAtAcq: "1200" }));
    expect(years).toEqual(["2024", "2025"]);
    // 종전에는 이 블록이 총액 칸에 토지분(1,200 × 100 = 120,000)을 직접 썼다 — 건물분이 빠진 총액이라 엔진의 「총액 − 토지분」 건물분이 0이었다(P4).
    //   이제 총액은 자산 패치 시점(`withBuildingStdTotals`)이 토지분 + 건물분으로 쓴다 — 이 블록은 총액을 쓰지 않는다.
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ standardPriceAtAcq: expect.anything() }));
  });
});

describe("(f) BurdenedGiftTransferSection — 양도시(증여시) 토지 칸도 증여일 기준(리뷰 보정 1)", () => {
  it("증여일 2025-05-10 → 기본 2024 · 조회하면 2025년분(공시 2025.4.30.)으로 채운다", async () => {
    const years = stubFetch(ROWS_EARLY);
    const item = {
      id: "land-1",
      category: "real_estate_land",
      name: "테스트 토지",
      standardPrice: 0,
      areaSqm: 100,
      assumedDebtForGift: 10_000,
      burdenedGiftTransferTax: {
        acquisitionDate: new Date("2010-03-01"),
        standardPriceAtAcquisition: 50_000,
      },
    } as unknown as EstateItem;
    render(
      <BurdenedGiftTransferSection
        item={item}
        onChange={() => {}}
        hasOtherBurdenedGiftTransfer={false}
        jibun="서울특별시 종로구 청진동 2"
        transferDate="2025-05-10"
      />,
    );
    const box = within(screen.getByTestId("bg-transfer-transfer-stdprice-land"));
    const select = screen.getByTestId("bg-transfer-transfer-stdprice-land").querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("2024");
    fireEvent.click(box.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(select.value).toBe("2025"));
    expect(years).toEqual(["2024", "2025"]);
    expect(box.getByText(/당해분을 채웠습니다/)).toBeTruthy();
  });
});

describe("(g) 조회 중 기준일 변경 — 늦게 온 응답이 새 기준일의 연도를 덮지 않는다(리뷰 보정 2)", () => {
  it("기준일 2025-05-10에서 조회 → 응답 전에 2024-03-01로 변경 → 연도 2023 유지·채우지 않음·다시 조회 안내", async () => {
    const pending: Array<() => void> = [];
    const years: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const y = new URL(url, "http://x").searchParams.get("year") ?? "";
      years.push(y);
      const r = ROWS_EARLY[y];
      return new Promise((resolve) => {
        pending.push(() => resolve({
          ok: true,
          json: async () => ({ ...r, priceType: "land_price", message: `${r.year}년 개별공시지가 (원/㎡)` }),
        }));
      });
    }));
    const onPrice = vi.fn();
    const onSuccess = vi.fn();
    const props = {
      propertyKind: "land" as const,
      totalPrice: "",
      onTotalPriceChange: () => {},
      pricePerSqm: "",
      onPricePerSqmChange: onPrice,
      area: "100",
      onAreaChange: () => {},
      jibun: "서울특별시 종로구 청진동 2",
      onLookupSuccess: onSuccess,
    };
    const view = render(<StandardPriceInput {...props} referenceDate="2025-05-10" />);
    const select = view.container.querySelector("select") as HTMLSelectElement;
    fireEvent.click(screen.getByRole("button", { name: "공시가격 조회" }));
    await waitFor(() => expect(pending.length).toBe(1));
    view.rerender(<StandardPriceInput {...props} referenceDate="2024-03-01" />);
    await waitFor(() => expect(select.value).toBe("2023"));
    pending.shift()!();
    await waitFor(() => expect(pending.length).toBe(1));
    pending.shift()!();
    expect(await screen.findByText(/다시 조회하세요/)).toBeTruthy();
    expect(years).toEqual(["2024", "2025"]);
    expect(select.value).toBe("2023");
    expect(onPrice).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.queryByText(/당해분을 채웠습니다/)).toBeNull();
  });
});

describe("(h) §164⑧ 직전 고시분 조회(토지) — 취득시 칸과 같은 취득당시 연도(리뷰 보정 3)", () => {
  function stubCompact(rows: Record<string, Row>) {
    const years: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const y = new URL(url, "http://x").searchParams.get("year") ?? "";
      years.push(y);
      const r = rows[y];
      if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
      return { ok: true, json: async () => ({ ...r, priceType: "land_price" }) };
    }));
    return years;
  }
  function renderSap(acquisitionDate: string) {
    const onChange = vi.fn();
    render(
      <SameAdjustmentPeriodSection
        asset={{ ...makeDefaultAsset(1), sapEnabled: true, acquisitionDate }}
        onChange={onChange}
        transferDate="2025-12-01"
        jibun="서울특별시 종로구 청진동 2"
        assetKind="land"
        landAreaSqm={100}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "직전 고시분 조회" }));
    return onChange;
  }
  // 조정월수 파생은 YYYYMMDD 공시일을 읽는다(deriveAdjustmentMonths)
  const COMPACT: Record<string, Row> = {
    "2023": { price: 800, year: "2023", announcedDate: "20230428" },
    "2024": { price: 1000, year: "2024", announcedDate: "20240430" },
    "2025": { price: 1200, year: "2025", announcedDate: "20250430" },
  };

  it("취득일 2025-05-10 · 2025년분 공시 2025.4.30. → 취득당시 2025 · 전기 2024", async () => {
    const years = stubCompact(COMPACT);
    const onChange = renderSap("2025-05-10");
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect([...years].sort()).toEqual(["2024", "2025"]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ sapPriorStdPrice: "100000", sapAdjustMonths: "12" }));
  });

  it("2025년분 공시일 2025-05-30 > 취득일 → 고정 경계 그대로(취득당시 2024 · 전기 2023)", async () => {
    const years = stubCompact({ ...COMPACT, "2025": { price: 1200, year: "2025", announcedDate: "20250530" } });
    const onChange = renderSap("2025-05-10");
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(years[0]).toBe("2025");
    expect(years.slice(1).sort()).toEqual(["2023", "2024"]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ sapPriorStdPrice: "80000" }));
  });
});
