/**
 * SR1225-50 — 다른 보유 주택의 공시가격을 주소로 채운 뒤 양도일을 뒤로 옮기면, 채운 연도가 양도일 기준 연도보다 앞서도 경고가 없었다.
 *
 * 채운 값은 다주택 주택 수 산정의 기준시가(양도 당시)로 쓰인다. 기존 경고(`house-price-notice-after-transfer`)는 채운 연도가 **뒤**일 때만 낸다.
 * 앞설 때는 새 경고를 따로 낸다 — 값은 바꾸지 않고 다시 조회하지도 않는다. 직접 입력한 값에는 내지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { HousePriceYearLookup } from "@/components/calc/transfer/HousePriceYearLookup";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

afterEach(cleanup);

const BEFORE = "house-price-year-before-transfer";
const AFTER = "house-price-notice-after-transfer";

function view(year: string, transferDate: string, filled = true) {
  const house = {
    ...createHouseEntry("h1"), officialPrice: "290000000", officialPriceYear: year, addressLookupFilled: filled,
    addressPnu: "4211010100100010000", regionCode: "4211010100", region: "non_capital" as const, acquisitionDate: "2016-03-01",
  };
  const { queryByTestId } = render(<HousePriceYearLookup house={house as never} transferDate={transferDate} onUpdate={() => {}} />);
  return { before: queryByTestId(BEFORE)?.textContent ?? null, after: queryByTestId(AFTER)?.textContent ?? null };
}

describe("SR1225-50 채운 공시가격 연도 < 양도일 기준 연도", () => {
  it.each([
    ["2022", "2026"],
    ["2025", "2026"],
  ])("SR50-1 채운 %s년 · 양도 2026-09-18 → 새 경고", (year) => {
    const r = view(year, "2026-09-18");
    expect(r.before).toBe(`${year}년 공시가격입니다 — 양도일 기준 연도(2026년)보다 앞섭니다. 양도 당시 기준시가가 맞는지 확인 필요.`);
    expect(r.after).toBeNull();
  });

  it.each([
    ["2026", "2026-09-18"],
    ["2025", "2026-04-29"], // 4/30 공시 전 양도 — 기준 연도 2025
  ])("SR50-2 채운 %s년 · 양도 %s → 경고 없음", (year, td) => {
    expect(view(year, td)).toEqual({ before: null, after: null });
  });

  it("SR50-3 채운 2026년 · 양도 2022-09-18 → 기존 경고만", () => {
    const r = view("2026", "2022-09-18");
    expect(r.before).toBeNull();
    expect(r.after).toContain("2026년분은 양도일 현재 공시되지 않았을 수 있는 연도의 공시가격입니다");
  });

  it("SR50-4 직접 입력한 값(주소 조회 아님) → 경고 없음", () => {
    expect(view("2022", "2026-09-18", false)).toEqual({ before: null, after: null });
  });
});
