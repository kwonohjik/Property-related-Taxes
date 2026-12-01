/**
 * 결정 5(조회 기록 `${칸}LookupFill`)를 상속·증여 상가 §164⑥ 섹션의 두 공시지가 칸에도 — anchor.
 * 사용자 결정 2026-11-30.
 *
 * `CommercialInheritanceStdPriceSection`의 취득시(`cbLandPricePerSqmAtAcq`)·최초고시(`cbLandPricePerSqmAtFirst`) 칸은
 * `CommercialBuildingBlock`(환산 블록)과 **같은 store 필드**다. 2005.1.1. 전 증여 상가(1985.1.1. 이후 · 부담부증여 아님)는
 * 두 섹션이 한 화면에 함께 뜨고(`AssetSectionAcquisition`), 블록의 일괄 계산기는 그 칸의 조회 기록으로 공시지가 기준연도를
 * 정한다(`filledLandPriceYearOf`). §164⑥ 섹션 칸이 기록 없이 값만 바꾸면 기록이 칸 값과 어긋나 고정 경계로 떨어져,
 * 칸이 당해분(실제 공시일 ≤ 기준일)으로 채운 값에 전년도 라벨이 붙는다.
 *
 * 최초고시 칸의 기준일은 리터럴 2005-01-01(리뷰 G-12 · 이번에 바꾸지 않음)이고 일괄 계산기 최초고시 시점 고정 경계도
 * `COMMERCIAL_FIRST_DISCLOSURE_DATE`(2005-01-01)다 — 자동 조회 기록 연도가 그 고정 경계(2004)와 같은지 함께 본다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";

// base-ui Select 대역 — 항목을 버튼으로 펼친다(표시·선택 계약만 같다).
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<{ onValueChange?: (v: string) => void }>({});
  const Select = ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
    <Ctx.Provider value={{ onValueChange }}>{children}</Ctx.Provider>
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
    Select, SelectTrigger: Pass, SelectContent: Pass, SelectItem, SelectValue: Pass, SelectGroup: Pass,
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
vi.mock("@/components/calc/building-std-price/BuildingStdPriceModalButton", () => ({
  BuildingStdPriceModalButton: () => <span data-testid="bsp-stub" />,
}));

import { CommercialInheritanceStdPriceSection } from "@/components/calc/transfer/CommercialInheritanceStdPriceSection";
import { CommercialBuildingBlock } from "@/components/calc/transfer/CommercialBuildingBlock";
import { landPriceYearOf } from "@/lib/calc/building-std-batch-apply";
import { COMMERCIAL_FIRST_DISCLOSURE_DATE } from "@/lib/calc/commercial-cb-era";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string };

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

/** 2004년분 실제 공시일 4/30 — 증여일 2004-05-10은 고정 경계(5/31)로는 2003년분이지만 당해분이 이미 공시됐다 */
const ROWS: Record<string, Row> = {
  "2003": { price: 1000, year: "2003", announcedDate: "2003-05-31" },
  "2004": { price: 1100, year: "2004", announcedDate: "2004-04-30" },
  "2005": { price: 1300, year: "2005", announcedDate: "2005-05-31" },
};

/** 2005.1.1. 전 · 1985.1.1. 이후 증여 상가 — §164⑥ 섹션과 환산 블록이 함께 뜬다 */
const giftCb = (over: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "commercial_building",
    acquisitionCause: "gift",
    acquisitionDate: "2004-05-10",
    useEstimatedAcquisition: true,
    cbEra: "pre_disclosure",
    cbFirstDisclosureDate: "2005-01-01", // 이 자산의 최초고시일(G-12 (b)) — 최초고시시 공시지가 조회 기준일·일괄 계산기 첫 시점이 이 날짜를 따른다
    cbExclusiveArea: "36",
    cbSharedArea: "33.52",
    cbLandArea: "12.57",
    addressJibun: JIBUN,
    cbLandPricePerSqmAtAcq: "",
    cbLandPricePerSqmAtFirst: "",
    ...over,
  }) as AssetForm;

const lookupBtns = (root: HTMLElement) => within(root).getAllByRole("button", { name: "공시지가 조회" });

describe("(D5-7) §164⑥ 섹션 공시지가 칸 조회 → 값과 그 칸의 조회 기록을 한 patch로", () => {
  it("취득시 칸: 증여일 2004-05-10 · 2004년분 공시 4/30 → 2004년분 값 + 기록 연도 2004", async () => {
    stubFetch(ROWS);
    const onChange = vi.fn();
    render(<CommercialInheritanceStdPriceSection asset={giftCb()} onChange={onChange} transferDate="2025-07-01" />);
    fireEvent.click(lookupBtns(document.body)[0]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "cbLandPricePerSqmAtAcq" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "cbLandPricePerSqmAtAcq" in c[0])?.[0];
    expect(patch).toMatchObject({
      cbLandPricePerSqmAtAcq: "1100",
      cbLandPricePerSqmAtAcqLookupFill: { price: "1100", year: "2004", notice: "20040430" },
    });
  });

  it("최초고시 칸(기준일 2005-01-01 고정): 자동 조회 기록 연도 = 일괄 계산기 최초고시 고정 경계(2004)", async () => {
    stubFetch(ROWS);
    const onChange = vi.fn();
    render(<CommercialInheritanceStdPriceSection asset={giftCb()} onChange={onChange} transferDate="2025-07-01" />);
    fireEvent.click(lookupBtns(document.body)[1]);
    await waitFor(() => expect(onChange.mock.calls.some((c) => "cbLandPricePerSqmAtFirst" in c[0])).toBe(true));
    const patch = onChange.mock.calls.find((c) => "cbLandPricePerSqmAtFirst" in c[0])?.[0];
    // 2005-01-01 기준 자동 추천 2004년분 · 2005년분 공시(5/31)가 기준일 뒤라 당해분으로 바꾸지 않는다
    expect(patch).toMatchObject({
      cbLandPricePerSqmAtFirst: "1100",
      cbLandPricePerSqmAtFirstLookupFill: { price: "1100", year: "2004", probe: { year: "2005", notice: "20050531" } },
    });
    expect(Number(patch.cbLandPricePerSqmAtFirstLookupFill.year)).toBe(landPriceYearOf(COMMERCIAL_FIRST_DISCLOSURE_DATE));
  });
});

/** AssetSectionAcquisition과 같은 배치 — 환산 블록 + §164⑥ 섹션이 한 자산을 공유 */
function renderBoth(init: AssetForm) {
  function Harness() {
    const [asset, setAsset] = useState(init);
    const onChange = (p: Partial<AssetForm>) => setAsset((a) => ({ ...a, ...p }));
    return (
      <>
        <div data-testid="cb-block">
          <CommercialBuildingBlock asset={asset} onChange={onChange} transferDate="2025-07-01" />
        </div>
        <div data-testid="cb-inh">
          <CommercialInheritanceStdPriceSection asset={asset} onChange={onChange} transferDate="2025-07-01" />
        </div>
      </>
    );
  }
  render(<Harness />);
}
const pointsOf = () =>
  JSON.parse(screen.getByTestId("mp-stub").getAttribute("data-points") ?? "[]") as Array<{ key: string; y: number | null; v: string }>;
const pointOf = (key: string) => pointsOf().find((p) => p.key === key);

describe("(D5-7) 증여 상가 — §164⑥ 섹션 칸으로 채워도 일괄 계산기가 그 칸이 채운 연도를 읽는다", () => {
  it("취득시: §164⑥ 섹션이 당해분(2004)으로 채우면 일괄 계산기 취득시 기준연도 2004(종전 고정 경계 2003)", async () => {
    stubFetch(ROWS);
    renderBoth(giftCb());
    expect(pointOf("acquisition")?.y).toBe(2003); // 채우기 전 — 고정 경계
    fireEvent.click(lookupBtns(screen.getByTestId("cb-inh"))[0]);
    await waitFor(() => expect(pointOf("acquisition")?.v).toBe("1100"));
    expect(pointOf("acquisition")?.y).toBe(2004);
  });

  it("블록 칸이 남긴 기록 뒤에 §164⑥ 섹션이 다른 연도로 다시 채우면 새 기록을 읽는다(옛 기록 연도 아님)", async () => {
    stubFetch(ROWS);
    renderBoth(giftCb({
      cbLandPricePerSqmAtAcq: "1000",
      cbLandPricePerSqmAtAcqLookupFill: { price: "1000", year: "2003", notice: "20030531" },
    } as Partial<AssetForm>));
    expect(pointOf("acquisition")?.y).toBe(2003);
    fireEvent.click(lookupBtns(screen.getByTestId("cb-inh"))[0]);
    await waitFor(() => expect(pointOf("acquisition")?.v).toBe("1100"));
    expect(pointOf("acquisition")?.y).toBe(2004);
  });

  it("최초고시: §164⑥ 섹션에서 2005년분을 직접 골라 채우면 일괄 계산기 최초고시 기준연도 2005(종전 고정 경계 2004)", async () => {
    stubFetch(ROWS);
    renderBoth(giftCb());
    expect(pointOf("firstDisclosure")?.y).toBe(landPriceYearOf(COMMERCIAL_FIRST_DISCLOSURE_DATE));
    const inh = screen.getByTestId("cb-inh");
    // 최초고시 칸(둘째 공시지가 칸)의 연도 목록에서 2005 선택
    const items = within(inh).getAllByRole("button").filter((b) => b.getAttribute("data-select-item") === "2005");
    fireEvent.click(items[items.length - 1]);
    fireEvent.click(lookupBtns(inh)[1]);
    await waitFor(() => expect(pointOf("firstDisclosure")?.v).toBe("1300"));
    expect(pointOf("firstDisclosure")?.y).toBe(2005);
  });

  it("최초고시 자동 조회: 기록 연도와 고정 경계가 같다(2004) — 어긋남 없음", async () => {
    stubFetch(ROWS);
    renderBoth(giftCb());
    fireEvent.click(lookupBtns(screen.getByTestId("cb-inh"))[1]);
    await waitFor(() => expect(pointOf("firstDisclosure")?.v).toBe("1100"));
    expect(pointOf("firstDisclosure")?.y).toBe(2004);
    expect(pointOf("firstDisclosure")?.y).toBe(landPriceYearOf(COMMERCIAL_FIRST_DISCLOSURE_DATE));
  });

  it("칸을 직접 고치면(기록과 다른 값) 종전 고정 경계", async () => {
    stubFetch(ROWS);
    renderBoth(giftCb({
      cbLandPricePerSqmAtAcq: "1500",
      cbLandPricePerSqmAtAcqLookupFill: { price: "1100", year: "2004", notice: "20040430" },
    } as Partial<AssetForm>));
    expect(pointOf("acquisition")?.y).toBe(2003);
  });
});
