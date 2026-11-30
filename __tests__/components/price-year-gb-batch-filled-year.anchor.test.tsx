/**
 * 공시지가 연도 — 결정 5(칸이 실제로 채운 연도를 단일 출처로 읽기)를 일반건물 일괄 계산기에 적용한 anchor.
 * 사용자 결정 2026-11-30.
 *
 * (a) 일반건물 일괄 계산기 — `buildGeneralBuildingBatchPoints`·`buildGeneralBuildingExtensionBatchPoints`의 시점 spec
 *     `landPriceYear`와 취득 공유 판정(`sharesAcqLandPriceYear`), 배치 patch의 취득 공시지가 되돌려쓰기 게이트가
 *     gb 3칸(`gbAcqLandPricePerSqm`·`gbFirstDisclosureLandPricePerSqm`·`gbTransferLandPricePerSqm`)의 조회 기록
 *     (`${칸}LookupFill`)을 읽는다. 기록을 모르면(직접 입력·옛 이력) 종전 고정 경계 그대로.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

// 일괄 계산기 — 시점 spec(공시지가 기준연도·prefill)만 본다.
vi.mock("@/components/calc/building-std-price/MultiPointBuildingStdPriceModal", () => ({
  MultiPointBuildingStdPriceModal: (props: { points: Array<{ key: string; landPriceYear?: number; landPricePerM2: string }> }) => (
    <div
      data-testid="mp-stub"
      data-points={JSON.stringify(props.points.map((p) => ({ key: p.key, y: p.landPriceYear ?? null, v: p.landPricePerM2 })))}
    />
  ),
}));

import { GeneralBuildingBlock } from "@/components/calc/transfer/GeneralBuildingBlock";
import { GeneralBuildingAcquisitionCards } from "@/components/calc/transfer/GeneralBuildingAcquisitionCards";
import { buildGeneralBuildingBatchPoints } from "@/lib/calc/building-std-batch-apply";
import { buildGeneralBuildingExtensionBatchPoints } from "@/lib/calc/building-std-batch-apply";
import { buildGeneralBuildingBatchPatch } from "@/lib/calc/building-std-batch-apply";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { LandPriceFill } from "@/lib/utils/land-price-year";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string; zoneName?: string };

/** 요청 연도별 응답 — NED 실측처럼 공시일은 대시 형식. 요청 연도를 순서대로 남긴다. */
function stubFetch(rows: Record<string, Row>) {
  const years: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    years.push(year);
    const r = rows[year];
    if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType: "land_price", message: `${r.year}년분`, ...r }) };
  }));
  return years;
}

const JIBUN = "서울특별시 종로구 청진동 2";

const pts = (points: Array<{ key: string; landPriceYear?: number; landPricePerM2: string }>) =>
  Object.fromEntries(points.map((p) => [p.key, { y: p.landPriceYear ?? null, v: p.landPricePerM2 }]));

// ── (a) 일반건물 일괄 계산기 ─────────────────────────────────────────────

/** 양도 2025-05-10 · 2025년분 실제 공시일 4/30 → 양도시 칸이 당해분(2025)으로 채웠다 */
const FILL_T_2025: LandPriceFill = { price: "1200", year: "2025", notice: "20250430", probe: { year: "2025", notice: "20250430" } };

const gbBase = {
  acquisitionDate: "2010-06-01",
  landAcquisitionDate: "2010-06-01",
  gbAcqLandPricePerSqm: "300",
  gbTransferLandPricePerSqm: "1200",
};

describe("(A1) buildGeneralBuildingBatchPoints — 양도시 공시지가 기준연도 = 양도시 칸이 채운 연도", () => {
  it("채운 연도 2025(당해분 재조회)를 읽는다", () => {
    const p = pts(buildGeneralBuildingBatchPoints({ ...gbBase, gbTransferLandPricePerSqmLookupFill: FILL_T_2025 } as Parameters<typeof buildGeneralBuildingBatchPoints>[0], "2025-05-10"));
    expect(p.transfer).toEqual({ y: 2025, v: "1200" });
  });

  it("칸 값을 직접 고쳤으면(기록과 다름) 종전 고정 경계 2024", () => {
    const p = pts(buildGeneralBuildingBatchPoints(
      { ...gbBase, gbTransferLandPricePerSqm: "1300", gbTransferLandPricePerSqmLookupFill: FILL_T_2025 } as Parameters<typeof buildGeneralBuildingBatchPoints>[0],
      "2025-05-10",
    ));
    expect(p.transfer).toEqual({ y: 2024, v: "1300" });
  });

  it("기록이 없으면(옛 이력) 종전 고정 경계 2024", () => {
    const p = pts(buildGeneralBuildingBatchPoints(gbBase, "2025-05-10"));
    expect(p.transfer).toEqual({ y: 2024, v: "1200" });
  });
});

describe("(A2) buildGeneralBuildingBatchPoints — 최초공시 공시지가 기준연도 = 최초공시 칸이 채운 연도", () => {
  const fd = { gbHasFirstDisclosure: true, gbFirstDisclosureDate: "2006-05-10", gbFirstDisclosureLandPricePerSqm: "700" };
  it("채운 연도 2006을 읽는다", () => {
    const p = pts(buildGeneralBuildingBatchPoints(
      { ...gbBase, ...fd, gbFirstDisclosureLandPricePerSqmLookupFill: { price: "700", year: "2006", notice: "20060428" } } as Parameters<typeof buildGeneralBuildingBatchPoints>[0],
      "2025-08-01",
    ));
    expect(p.firstDisclosure).toEqual({ y: 2006, v: "700" });
  });
  it("기록이 없으면 종전 고정 경계 2005", () => {
    const p = pts(buildGeneralBuildingBatchPoints({ ...gbBase, ...fd }, "2025-08-01"));
    expect(p.firstDisclosure).toEqual({ y: 2005, v: "700" });
  });
});

describe("(A3) 취득시 — 공유 판정·기준연도가 취득시 토지 칸의 조회 기록을 읽는다", () => {
  /** 토지 2022-03-01 취득 → 칸은 2021년분(2022년분 공시일 4/29 > 3/1). 건물 2022-05-20 취득 → 그날은 2022년분이 공시돼 있다. */
  const separate = {
    ...gbBase,
    acquisitionDate: "2022-05-20",
    landAcquisitionDate: "2022-03-01",
    gbAcqLandPricePerSqm: "1000",
    gbAcqLandPricePerSqmLookupFill: { price: "1000", year: "2021", notice: "20210531", probe: { year: "2022", notice: "20220429" } },
  } as Parameters<typeof buildGeneralBuildingBatchPoints>[0];

  it("칸 연도(2021) ≠ 건물 취득일 적용 연도(2022) → 취득 prefill을 비우고 2022년분 조회로 연다", () => {
    const p = pts(buildGeneralBuildingBatchPoints(separate, "2025-08-01"));
    expect(p.acquisition).toEqual({ y: 2022, v: "" });
  });

  it("같은 자산의 배치 patch는 건물 시점 공시지가를 토지 칸(gbAcqLandPricePerSqm)에 되돌려쓰지 않는다", () => {
    const patch = buildGeneralBuildingBatchPatch(
      { acquisition: { housing: 40_000_000 }, landPrices: { acquisition: "1100" } },
      separate as Parameters<typeof buildGeneralBuildingBatchPatch>[1],
    );
    expect(patch.gbAcqLandPricePerSqm).toBeUndefined();
  });

  /** 같은 날(2022-05-10) 취득 · 칸이 당해분(2022년분 공시일 4/28)으로 채웠다 */
  const sameDay = {
    ...gbBase,
    acquisitionDate: "2022-05-10",
    landAcquisitionDate: "2022-05-10",
    gbAcqLandPricePerSqm: "1000",
    gbAcqLandPricePerSqmLookupFill: { price: "1000", year: "2022", notice: "20220428", probe: { year: "2022", notice: "20220428" } },
  } as Parameters<typeof buildGeneralBuildingBatchPoints>[0];

  it("칸이 채운 연도(2022)로 prefill의 기준연도를 단다(종전 고정 경계 2021)", () => {
    const p = pts(buildGeneralBuildingBatchPoints(sameDay, "2025-08-01"));
    expect(p.acquisition).toEqual({ y: 2022, v: "1000" });
  });

  it("기록이 없으면 종전 그대로(2021 · 같은 기준연도라 prefill)", () => {
    const { gbAcqLandPricePerSqmLookupFill: _omit, ...noFill } = sameDay as AssetForm;
    void _omit;
    const p = pts(buildGeneralBuildingBatchPoints(noFill, "2025-08-01"));
    expect(p.acquisition).toEqual({ y: 2021, v: "1000" });
    const patch = buildGeneralBuildingBatchPatch({ landPrices: { acquisition: "1100" } }, noFill);
    expect(patch.gbAcqLandPricePerSqm).toBe("1100");
  });
});

describe("(A4) buildGeneralBuildingExtensionBatchPoints — 양도시 기준연도 = 양도시 칸이 채운 연도", () => {
  it("채운 연도 2025 · 증축시(칸 없음)는 종전 고정 경계", () => {
    const p = pts(buildGeneralBuildingExtensionBatchPoints(
      { gbExtensionDate: "2015-03-01", gbTransferLandPricePerSqm: "1200", gbTransferLandPricePerSqmLookupFill: FILL_T_2025 } as Parameters<typeof buildGeneralBuildingExtensionBatchPoints>[0],
      "2025-05-10",
    ));
    expect(p.transfer).toEqual({ y: 2025, v: "1200" });
    expect(p.acquisition.y).toBe(2014);
  });
});

describe("(A5) GeneralBuildingBlock — gb 칸 조회 → 값과 조회 기록을 한 patch로", () => {
  const gbAsset = (over: Partial<AssetForm> = {}) =>
    ({
      ...makeDefaultAsset(1),
      assetKind: "general_building",
      acquisitionCause: "purchase",
      useEstimatedAcquisition: true,
      acquisitionDate: "2010-06-01",
      landAcquisitionDate: "2010-06-01",
      gbLandArea: "200",
      gbBuildingArea: "300",
      addressJibun: JIBUN,
      ...over,
    }) as AssetForm;

  it("양도시 칸 — 당해분(2025)으로 채우고 gbTransferLandPricePerSqmLookupFill을 남긴다", async () => {
    stubFetch({
      "2024": { price: 1100, year: "2024", announcedDate: "2024-05-31" },
      "2025": { price: 1200, year: "2025", announcedDate: "2025-04-30" },
    });
    const onChange = vi.fn();
    render(<GeneralBuildingBlock asset={gbAsset()} onChange={onChange} transferDate="2025-05-10" />);
    const btns = screen.getAllByRole("button", { name: "공시지가 조회" });
    fireEvent.click(btns[btns.length - 1]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "gbTransferLandPricePerSqm" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "gbTransferLandPricePerSqm" in c[0])?.[0];
    expect(patch).toMatchObject({
      gbTransferLandPricePerSqm: "1200",
      gbTransferLandPricePerSqmLookupFill: { price: "1200", year: "2025", notice: "20250430" },
    });
  });

  it("취득시 칸 — gbAcqLandPricePerSqmLookupFill을 남긴다", async () => {
    stubFetch({ "2010": { price: 300, year: "2010", announcedDate: "2010-05-31" } });
    const onChange = vi.fn();
    render(<GeneralBuildingBlock asset={gbAsset()} onChange={onChange} transferDate="2025-05-10" />);
    fireEvent.click(screen.getAllByRole("button", { name: "공시지가 조회" })[0]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "gbAcqLandPricePerSqm" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "gbAcqLandPricePerSqm" in c[0])?.[0];
    expect(patch).toMatchObject({ gbAcqLandPricePerSqm: "300", gbAcqLandPricePerSqmLookupFill: { year: "2010", notice: "20100531" } });
  });

  it("일괄 계산기 시점 spec이 렌더 경로에서도 채운 연도를 읽는다", () => {
    render(
      <GeneralBuildingBlock
        asset={gbAsset({ gbTransferLandPricePerSqm: "1200", gbTransferLandPricePerSqmLookupFill: FILL_T_2025 } as Partial<AssetForm>)}
        onChange={() => {}}
        transferDate="2025-05-10"
      />,
    );
    const p = JSON.parse(screen.getByTestId("mp-stub").getAttribute("data-points") ?? "[]") as Array<{ key: string; y: number }>;
    expect(p.find((x) => x.key === "transfer")?.y).toBe(2025);
  });
});

describe("(A6) GeneralBuildingAcquisitionCards — 1990.8.30. 전 상속 토지 카드의 취득시 칸도 조회 기록을 남긴다", () => {
  it("gbAcqLandPricePerSqm 칸 조회 → { gbAcqLandPricePerSqm, gbAcqLandPricePerSqmLookupFill }을 한 patch로", async () => {
    stubFetch({ "1987": { price: 50, year: "1987", announcedDate: "1987-05-30" } });
    const onChange = vi.fn();
    const asset = {
      ...makeDefaultAsset(1),
      assetKind: "general_building",
      acquisitionCause: "inheritance",
      gbBuildingAcquisitionCause: "inheritance",
      hasSeperateLandAcquisitionDate: false,
      landAcquisitionDate: "1988-05-01",
      acquisitionDate: "1988-05-01",
      landAcqMode: "actual",
      buildingAcqMode: "actual",
      gbLandArea: "200",
      addressJibun: JIBUN,
    } as AssetForm;
    const { container } = render(<GeneralBuildingAcquisitionCards asset={asset} onChange={onChange} transferDate="2025-08-01" />);
    // 이 카드의 취득시 칸(data-field) — 같은 LandPriceLookupField 묶음 안의 조회 버튼을 누른다
    const cell = container.querySelector('[data-field="gbAcqLandPricePerSqm"]');
    expect(cell).not.toBeNull();
    let box: HTMLElement | null = cell as HTMLElement;
    let btn: HTMLElement | undefined;
    while (box && !btn) {
      box = box.parentElement;
      btn = box ? Array.from(box.querySelectorAll("button")).find((b) => b.textContent === "공시지가 조회") : undefined;
    }
    fireEvent.click(btn!);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "gbAcqLandPricePerSqm" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "gbAcqLandPricePerSqm" in c[0])?.[0];
    expect(patch).toMatchObject({
      gbAcqLandPricePerSqm: "50",
      gbAcqLandPricePerSqmLookupFill: { price: "50", year: "1987", notice: "19870530" },
    });
  });
});
