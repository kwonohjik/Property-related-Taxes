/**
 * SR1225-41 (결정 Q-21 (다)) — 12호 가·나목(소형 신축 · 준공 후 미분양)으로 주택 수에서 뺀 행이 있으면 결과에 「소득세법 시행규칙」 §82①·②
 * 요건(사업주체·분양사업자로부터 최초 매매계약 등) 확인 필요 1건. 화면은 그 요건을 묻지 않는다. 판정·세액은 바꾸지 않는다.
 *
 * | # | 주장 |
 * |---|---|
 * | SN-1 | 서초 소형 신축 59㎡(가목) 행이 빠짐 → 고지 1건 · 주택 수 1 |
 * | SN-2 | 가목 행 둘 → 고지는 1건 |
 * | SN-3 | 61㎡(불성립 · 산입) → 고지 없음 |
 * | SN-4 | 비수도권 준공 후 미분양(나목) 행이 빠짐 → 고지 1건 |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const NOTICE = "소형 신축 또는 준공 후 미분양으로 주택 수에서 뺀 주택이 있습니다. 사업주체와 맺은 최초 매매계약인지 등 소득세법 시행규칙 §82";

const small = (id: string, area: number): HouseInfo =>
  makeHouse(id, {
    regionCode: "11650",
    acquisitionDate: new Date("2024-03-01"),
    completionDate: new Date("2024-03-01"),
    acquisitionPrice: 500_000_000,
    isApartment: false,
    exclusiveArea: area,
    isCapitalArea: true,
  });
const unsold = (): HouseInfo =>
  makeHouse("u", {
    regionCode: "4719010100",
    region: "non_capital",
    acquisitionDate: new Date("2024-06-01"),
    acquisitionPrice: 400_000_000,
    exclusiveArea: 84,
    isUnsoldNewHouse: true,
    isCapitalArea: false,
  });
const gangnam = (): HouseInfo => makeHouse("gn", { regionCode: "11680", acquisitionDate: new Date("2015-01-01"), acquisitionPrice: 300_000_000 });
const run = (houses: HouseInfo[]) =>
  determineMultiHouseSurcharge(makeInput(houses, { sellingHouseId: "gn", transferDate: new Date("2026-06-01") }), defaultRules, mockRegulatedHistory, suspensionNone, true);
const notices = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes(NOTICE));

describe("SR1225-41 12호 가·나목 배제 행 — 시행규칙 §82 요건 확인 필요", () => {
  it("[SN-1] 가목 59㎡ 행 배제 → 고지 1건", () => {
    const r = run([gangnam(), small("s1", 59)]);
    expect(r.excludedHouses.map((e) => e.reason)).toContain("small_new_house");
    expect(r.effectiveHouseCount).toBe(1);
    expect(notices(r)).toHaveLength(1);
  });

  it("[SN-2] 가목 행 둘 → 고지 1건", () => {
    const r = run([gangnam(), small("s1", 59), small("s2", 50)]);
    expect(r.excludedHouses.filter((e) => e.reason === "small_new_house")).toHaveLength(2);
    expect(notices(r)).toHaveLength(1);
  });

  it("[SN-3] 61㎡ — 산입 · 고지 없음", () => {
    const r = run([gangnam(), small("s1", 61)]);
    expect(r.effectiveHouseCount).toBe(2);
    expect(notices(r)).toHaveLength(0);
  });

  it("[SN-4] 나목 준공 후 미분양 배제 → 고지 1건", () => {
    const r = run([gangnam(), unsold()]);
    expect(r.excludedHouses.find((e) => e.houseId === "u")?.reason).toBe("small_new_house");
    expect(notices(r)).toHaveLength(1);
  });
});
