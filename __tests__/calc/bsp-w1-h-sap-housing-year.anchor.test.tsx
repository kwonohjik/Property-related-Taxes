/**
 * 건물 기준시가 리뷰(2026-11) 묶음 H — F-13 · G-0 anchor (연도 선택 헬퍼).
 *
 * F-13: §164⑧ 「직전 고시분 조회」가 주택에도 토지 공시 기준(5/31)으로 연도를 골라
 *       5월 취득 주택의 전기·취득당시 고시분을 1년 앞당겼다. 같은 마법사의 취득시 기준시가 칸은
 *       주택 공시 기준을 쓴다 — 취득·양도·전기 비대칭 금지(§164③ 직전 기준시가).
 * G-0: 개별공시지가 공시일 당일(5/31) 기준일은 **당해** 공시지가(사용자 결정 ·
 *       재재산46014-58(1999.2.24.)이 인용한 재삼46014-35(1999.1.7.) 「증여일과 개별공시지가 고시일이
 *       같은 날이면 새로운 개별공시지가에 의하는 것」).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { noticeYearFor, priorNoticeYearFor } from "@/lib/calc/same-adjustment-period-lookup";
import { recommendLandPriceYear } from "@/lib/utils/land-price-year";
import { getDefaultPriceYear } from "@/lib/hooks/useStandardPriceLookup";
import { SameAdjustmentPeriodSection } from "@/components/calc/transfer/SameAdjustmentPeriodSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("[G-0] 개별공시지가 공시일 당일(5/31) = 당해분", () => {
  it.each([
    ["2026-05-30", 2025],
    ["2026-05-31", 2026],
    ["2026-06-01", 2026],
    ["2015-05-31", 2015],
    ["2015-04-30", 2014],
  ])("recommendLandPriceYear(%s) → %i", (d, y) => {
    expect(recommendLandPriceYear(d)).toBe(y);
  });

  it("getDefaultPriceYear(토지)도 같은 경계 — 두 헬퍼가 5/31에서 갈리지 않는다", () => {
    for (const d of ["2026-05-30", "2026-05-31", "2026-06-01"]) {
      expect(getDefaultPriceYear(d, "land")).toBe(String(recommendLandPriceYear(d)));
      expect(getDefaultPriceYear(d, "land_farmland")).toBe(String(recommendLandPriceYear(d)));
    }
  });
});

describe("[F-13] §164⑧ 고시 연도 — 주택은 주택 공시 기준", () => {
  it("주택 2015-05-15 취득: 취득당시 2015년분 · 전기 2014년분", () => {
    expect(noticeYearFor("2015-05-15", "housing")).toBe(2015);
    expect(priorNoticeYearFor("2015-05-15", "housing")).toBe(2014);
  });

  it("토지 2015-05-15 취득: 취득당시 2014년분 · 전기 2013년분 (무회귀)", () => {
    expect(noticeYearFor("2015-05-15", "land")).toBe(2014);
    expect(priorNoticeYearFor("2015-05-15", "land")).toBe(2013);
  });

  it("화면: 주택 자산 「직전 고시분 조회」가 2014·2015년분을 요청한다", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ price: 210_000_000, announcedDate: "20150430" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <SameAdjustmentPeriodSection
        asset={{ ...makeDefaultAsset(1), sapEnabled: true, acquisitionDate: "2015-05-15" }}
        onChange={() => {}}
        transferDate="2016-03-01"
        jibun="서울특별시 종로구 청진동 1"
        assetKind="housing"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "직전 고시분 조회" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const years = fetchMock.mock.calls
      .map((c) => new URL(String((c as unknown[])[0]), "http://x").searchParams.get("year"))
      .sort();
    expect(years).toEqual(["2014", "2015"]);
  });
});
