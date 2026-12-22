/**
 * 리뷰 2026-11 G-12 — 최초고시 시점(시군구 첫 고시일) · 호별 첫 고시분 찾기 순수 로직.
 */
import { describe, it, expect, vi } from "vitest";
import { pickFirstDisclosureNotice } from "@/lib/stdprice/pick-notice-date";
import { findUnitFirstNotice } from "@/lib/stdprice/find-unit-first-notice";
import type {
  CommercialStdPriceResponse,
  CommercialStdPriceUnitEntry,
} from "@/app/api/address/commercial-standard-price/route";

describe("pickFirstDisclosureNotice", () => {
  it("2005-01-01 고시분이 있으면 그날, 없으면 그 시군구의 첫 고시일", () => {
    expect(pickFirstDisclosureNotice(["2005-01-01", "2006-01-01"])).toBe("2005-01-01");
    expect(pickFirstDisclosureNotice(["2026-01-01", "2023-01-01", "2024-01-01"])).toBe("2023-01-01");
  });
  it("고시분이 없으면 null · 형식이 틀린 값은 건너뛴다", () => {
    expect(pickFirstDisclosureNotice([])).toBeNull();
    expect(pickFirstDisclosureNotice(["bad", "2024-01-01"])).toBe("2024-01-01");
  });
  it("onOrBefore(양도일)보다 늦은 첫 고시일은 null · 같은 날은 인정한다", () => {
    const d = ["2023-01-01", "2024-01-01"];
    expect(pickFirstDisclosureNotice(d, "2020-05-01")).toBeNull();
    expect(pickFirstDisclosureNotice(d, "2022-12-31")).toBeNull();
    expect(pickFirstDisclosureNotice(d, "2023-01-01")).toBe("2023-01-01");
    expect(pickFirstDisclosureNotice(d, undefined)).toBe("2023-01-01");
  });
});

const UNIT = {
  key: "A|4|1|1",
  buildingName: "A",
  dong: "",
  floorClass: "지상",
  floor: "1",
  ho: "1",
  kind: "오피스텔",
  prices: {},
} as CommercialStdPriceUnitEntry;

function body(units: CommercialStdPriceUnitEntry[]): CommercialStdPriceResponse {
  return { success: true, dateStatus: {}, units, availableDates: [] };
}

describe("findUnitFirstNotice", () => {
  const AVAIL = ["2005-01-01", "2006-01-01", "2007-01-01", "2008-01-01", "2009-01-01"];

  it("기준일 이후 고시분을 3개씩 오름차순으로 끊어 조회하고 처음 나온 고시분에서 멈춘다", async () => {
    const fetchDates = vi.fn(async (dates: string[]) =>
      body(
        dates.includes("2008-01-01")
          ? [{ ...UNIT, key: "other-format", prices: { "2008-01-01": { price: 7, ea: 1, sa: 1 }, "2009-01-01": { price: 9, ea: 1, sa: 1 } } }]
          : [],
      ),
    );
    const r = await findUnitFirstNotice({ unit: UNIT, afterDate: "2005-01-01", availableDates: AVAIL, fetchDates });
    expect(fetchDates.mock.calls.map((c) => c[0])).toEqual([
      ["2006-01-01", "2007-01-01", "2008-01-01"],
    ]);
    expect(r).toEqual({ date: "2008-01-01", price: { price: 7, ea: 1, sa: 1 } });
  });

  it("끝까지 없으면 null — 호 식별(건물명·동·층구분·층·호)이 다른 호로는 대신하지 않는다", async () => {
    const other = { ...UNIT, ho: "2", prices: { "2006-01-01": { price: 5, ea: 1, sa: 1 } } };
    const fetchDates = vi.fn(async () => body([other]));
    const r = await findUnitFirstNotice({ unit: UNIT, afterDate: "2005-01-01", availableDates: AVAIL, fetchDates });
    expect(r).toBeNull();
    expect(fetchDates).toHaveBeenCalledTimes(2); // 2006~2008 · 2009
  });

  it("고시분에 「1」·「1호」가 함께 있으면 — 원문이 「1」이던 호는 「1」, 「호」를 뗀 호는 고르지 않고 null", async () => {
    const at = (ho: string, price: number) => ({ ...UNIT, ho, key: ho, prices: { "2006-01-01": { price, ea: 1, sa: 1 } } });
    const run = (unit: CommercialStdPriceUnitEntry) =>
      findUnitFirstNotice({
        unit,
        afterDate: "2005-01-01",
        availableDates: ["2006-01-01"],
        fetchDates: async () => body([at("1", 5), at("1호", 6)]),
      });
    expect((await run(UNIT))?.price.price).toBe(5);
    expect(await run({ ...UNIT, hoSuffixRemoved: true })).toBeNull();
    // 원문 그대로 남은 「1호」(제 고시분에서도 둘 다 있던 호)는 「1호」끼리만 잇는다
    expect((await run({ ...UNIT, ho: "1호" }))?.price.price).toBe(6);
  });

  it("중복 키(ambiguous)로 표시된 항목은 같은 호로 보지 않는다", async () => {
    const amb = { ...UNIT, ambiguous: true, prices: { "2006-01-01": { price: 5, ea: 1, sa: 1 } } };
    const r = await findUnitFirstNotice({
      unit: UNIT,
      afterDate: "2005-01-01",
      availableDates: AVAIL,
      fetchDates: async () => body([amb]),
    });
    expect(r).toBeNull();
  });

  it("오류 본문(success:false · units 없음 · null)은 「이 호 없음」이 아니라 조회 실패로 던진다", async () => {
    for (const bad of [{ success: false, error: "x" }, { success: true }, null]) {
      await expect(
        findUnitFirstNotice({
          unit: UNIT,
          afterDate: "2005-01-01",
          availableDates: AVAIL,
          fetchDates: async () => bad as unknown as CommercialStdPriceResponse,
        }),
      ).rejects.toThrow("조회에 실패했습니다.");
    }
  });
});
