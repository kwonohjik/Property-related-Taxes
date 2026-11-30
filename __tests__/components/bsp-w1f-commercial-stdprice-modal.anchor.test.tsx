/**
 * @vitest-environment jsdom
 *
 * anchor (건물 기준시가 리뷰 2026-11 묶음 F) — 상가·오피스텔 호별 고시가 조회 모달.
 *
 *  G-13  시점마다 고시 면적이 다를 때 설계(C-12/A-12 · ui §7)의 amber 경고가 없었고, 목록의
 *        전용·공유 열은 적용 출처(양도시 우선)와 다른 시점(첫 non-null)의 면적을 보였다.
 *  G-14  기준일 연도의 고시분이 자료에 없으면 직전 고시분을 아무 안내 없이 채웠다
 *        (자료 미갱신 — 2027년 고시가 났는데 2026년 단가가 들어간다).
 *  G-16  다시 열면 조회가 끝나기 전까지 이전 조회의 목록·선택·시점이 남아 「적용」이 활성이었다.
 *  G-17  선택 복원이 위치 키만 봐서 소재지(PNU)를 바꾼 뒤 다른 건물의 같은 층·호가 미리 선택됐다.
 *
 * 리뷰: docs/00-pm/building-std-price-review-2026-11.plan.md G-13 · G-14 · G-16 · G-17
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, act } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { CommercialStdPriceLookupModal } from "@/components/calc/transfer/CommercialStdPriceLookupModal";
import { useCommercialStdPriceSnapshotStore } from "@/lib/stores/commercial-stdprice-snapshot-store";
import { TONE } from "@/components/calc/shared/tones";

beforeEach(() => {
  useCommercialStdPriceSnapshotStore.setState({ selections: {} });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const PNU_A = "1111010700100800000";
const PNU_B = "1111010700100900000";

function asset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(),
    assetId: "a1",
    assetKind: "commercial_building",
    useEstimatedAcquisition: true,
    acquisitionDate: "2013-05-10",
    addressPnu: PNU_A,
    addressJibun: "서울특별시 종로구 적선동 80",
    ...over,
  } as AssetForm;
}

function unit(prices: Record<string, { price: number; ea: number; sa: number } | null>) {
  return {
    key: "|4|1|101",
    buildingName: "프로브빌딩",
    dong: "",
    floorClass: "지상" as const,
    floor: "1",
    ho: "101",
    kind: "상가" as const,
    prices,
  };
}

function body(u: ReturnType<typeof unit>, availableDates: string[]) {
  return {
    success: true,
    dateStatus: Object.fromEntries(Object.keys(u.prices).map((d) => [d, "ok"])),
    units: [u],
    availableDates,
  };
}

function mockFetch(b: unknown) {
  const fn = vi.fn().mockResolvedValue({ json: async () => b } as Response);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

async function openAndWait() {
  await click(screen.getByTestId("cb-stdprice-lookup-open"));
  await waitFor(() => expect(screen.getByRole("radiogroup")).toBeTruthy());
}

const ROW = "cb-stdprice-unit-4__1__101";

describe("G-13 — 시점별 고시 면적이 다르면 경고하고, 목록 면적은 적용될 시점 값이다", () => {
  const U = unit({
    "2013-01-01": { price: 2_000_000, ea: 366.1, sa: 10 },
    "2021-01-01": { price: 3_000_000, ea: 733.72, sa: 20 },
  });

  it("목록 행은 적용될 양도시 면적(733.72·20)을 보여 준다", async () => {
    mockFetch(body(U, ["2013-01-01", "2021-01-01"]));
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />);
    await openAndWait();
    const row = screen.getByTestId(ROW).textContent ?? "";
    expect(row).toContain("733.72");
    expect(row).not.toContain("366.1");
  });

  it("호를 고르면 시점별 전용·공유 면적을 나열한 amber 경고가 뜨고, 적용값은 양도시 면적이다(자동 보정 없음)", async () => {
    mockFetch(body(U, ["2013-01-01", "2021-01-01"]));
    const onChange = vi.fn();
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={onChange} transferDate="2021-06-01" variant="estimated" />);
    await openAndWait();
    await click(screen.getByTestId(ROW));
    const warn = screen.getByTestId("cb-stdprice-area-mismatch").textContent ?? "";
    expect(warn).toContain("366.1");
    expect(warn).toContain("733.72");
    expect(warn).toContain("10");
    expect(warn).toContain("20");
    // 리뷰 보정 — 경고는 인라인 톤 박스가 아니라 `<ToneCard tone="amber">`로 감싼다(UI 규칙: 톤 단일 소스).
    const warnEl = screen.getByTestId("cb-stdprice-area-mismatch");
    expect(warnEl.className).not.toContain("bg-amber-50");
    expect(warnEl.parentElement?.className ?? "").toContain(TONE.amber.card);
    await click(screen.getByTestId("cb-stdprice-apply"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ cbExclusiveArea: "733.72", cbSharedArea: "20" }),
    );
  });

  it("회귀: 시점별 면적이 같으면 경고가 없다", async () => {
    mockFetch(
      body(
        unit({
          "2013-01-01": { price: 2_000_000, ea: 366.1, sa: 10 },
          "2021-01-01": { price: 3_000_000, ea: 366.1, sa: 10 },
        }),
        ["2013-01-01", "2021-01-01"],
      ),
    );
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />);
    await openAndWait();
    await click(screen.getByTestId(ROW));
    expect(screen.queryByTestId("cb-stdprice-area-mismatch")).toBeNull();
  });
});

describe("G-14 — 기준일 연도의 고시분이 자료에 없으면 직전 고시분을 채우며 그 사실을 알린다", () => {
  const U = unit({
    "2013-01-01": { price: 4_000_000, ea: 639.47, sa: 357.74 },
    "2026-01-01": { price: 6_000_000, ea: 639.47, sa: 357.74 },
  });

  it("양도일 2027-02-01 · 자료 최신 2026-01-01 → amber 안내(2027년 고시분 없음 · 2026-01-01 사용 · 홈택스 확인)", async () => {
    mockFetch(body(U, ["2013-01-01", "2026-01-01"]));
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2027-02-01" variant="estimated" />);
    await openAndWait();
    const note = screen.getByTestId("cb-stdprice-notice-gap").textContent ?? "";
    expect(note).toContain("양도시");
    expect(note).toContain("2027년");
    expect(note).toContain("2026-01-01");
    expect(note).toContain("홈택스");
  });

  it("회귀: 기준일 연도의 고시분이 있으면 안내가 없다", async () => {
    mockFetch(body(U, ["2013-01-01", "2026-01-01"]));
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2026-06-01" variant="estimated" />);
    await openAndWait();
    expect(screen.queryByTestId("cb-stdprice-notice-gap")).toBeNull();
  });
});

describe("G-16 — 다시 열면 조회가 끝나기 전에는 이전 조회의 목록·선택으로 적용할 수 없다", () => {
  it("재조회 대기 중에는 목록이 없고 「적용」이 비활성이다", async () => {
    const U = unit({
      "2013-01-01": { price: 2_000_000, ea: 50, sa: 10 },
      "2021-01-01": { price: 3_000_000, ea: 50, sa: 10 },
    });
    mockFetch(body(U, ["2013-01-01", "2021-01-01"]));
    const { rerender } = render(
      <CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />,
    );
    await openAndWait();
    await click(screen.getByTestId(ROW));
    await click(screen.getByTestId("cb-stdprice-apply"));

    // 취득일을 최초고시 전으로 고쳐 시점이 바뀐다 — 다시 열고 응답 전에 본다
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {})) as unknown as typeof fetch;
    rerender(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2003-05-01" })}
        onChange={() => {}}
        transferDate="2021-06-01"
        variant="estimated"
      />,
    );
    await click(screen.getByTestId("cb-stdprice-lookup-open"));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect((screen.getByTestId("cb-stdprice-apply") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("cb-stdprice-status").textContent).toContain("조회 중");
  });
});

describe("G-17 — 선택 복원은 같은 소재지(PNU)일 때만", () => {
  const U = unit({
    "2013-01-01": { price: 2_000_000, ea: 50, sa: 10 },
    "2021-01-01": { price: 3_000_000, ea: 50, sa: 10 },
  });

  async function selectAndApply() {
    await openAndWait();
    await click(screen.getByTestId(ROW));
    await click(screen.getByTestId("cb-stdprice-apply"));
  }

  it("소재지를 다른 필지로 바꾸면 같은 위치 키의 호가 미리 선택되지 않는다", async () => {
    mockFetch(body(U, ["2013-01-01", "2021-01-01"]));
    const { rerender } = render(
      <CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />,
    );
    await selectAndApply();
    rerender(
      <CommercialStdPriceLookupModal asset={asset({ addressPnu: PNU_B })} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />,
    );
    await openAndWait();
    expect(screen.getByTestId(ROW).getAttribute("aria-checked")).toBe("false");
    expect((screen.getByTestId("cb-stdprice-apply") as HTMLButtonElement).disabled).toBe(true);
  });

  it("회귀: 같은 소재지로 다시 열면 이전 선택을 복원한다", async () => {
    mockFetch(body(U, ["2013-01-01", "2021-01-01"]));
    render(<CommercialStdPriceLookupModal asset={asset()} onChange={() => {}} transferDate="2021-06-01" variant="estimated" />);
    await selectAndApply();
    await openAndWait();
    expect(screen.getByTestId(ROW).getAttribute("aria-checked")).toBe("true");
  });
});
