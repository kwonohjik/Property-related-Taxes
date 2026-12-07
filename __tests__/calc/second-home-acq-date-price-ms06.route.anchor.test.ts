/**
 * MHS2612-MS-06 (P-07-e) — 명부 행 「취득일 현재 기준시가」 와이어 도달: 폼(HouseEntry) → ④ `buildOtherHousesPayload`
 * → ⑫ `houseSchema` → ⑭ `mapHousesToEngine` → 엔진 `countEffectiveHouses`.
 *
 * 시료: 강화(인구감소지역·수도권 접경, 다목 한도 4억) 2026-03-01 취득, 양도일 공시 4.1억.
 *  - 취득일 현재 3.9억 → 한도 안 → 불산입
 *  - 취득일 현재 비움 → 산입(「모름」 = 불성립)
 *  - 취득일 현재 4.1억 → 한도 초과 → 산입
 */
import { describe, it, expect } from "vitest";
import { propertySchema as _loadSchemaFirst } from "@/lib/api/transfer-tax-schema"; // 순환 import 순서 — houseSchema보다 먼저
import { buildOtherHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { houseSchema } from "@/lib/api/transfer-tax-schema-sub";
import { mapHousesToEngine } from "@/lib/api/transfer-route-multi-house";
import { countEffectiveHouses } from "@/lib/tax-engine/multi-house-surcharge";
import { defaultRules } from "../tax-engine/_helpers/multi-house-mock";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

void _loadSchemaFirst;
const TD = "2026-12-01";
const entry = (over: Partial<HouseEntry>): HouseEntry =>
  ({
    id: "gh",
    region: "capital",
    regionCode: "2871025021",
    acquisitionDate: "2026-03-01",
    officialPrice: "410000000",
    isPopulationDeclineArea: true,
    populationAreaType: "decline",
    isInherited: false,
    isLongTermRental: false,
    isApartment: false,
    isOfficetel: false,
    isUnsoldHousing: false,
    ...over,
  }) as HouseEntry;

function viaWire(acq: string | undefined) {
  const payload = buildOtherHousesPayload([entry({ acquisitionOfficialPrice: acq })]);
  const parsed = payload.map((p) => houseSchema.parse(p));
  // ④ 값이 ⑫를 지나 보존돼야 한다(침묵 stripping 감지)
  expect(parsed[0].acquisitionOfficialPrice).toBe(acq ? parseInt(acq) : undefined);
  const engine = mapHousesToEngine(parsed, TD)!;
  expect(engine[0].acquisitionOfficialPrice).toBe(acq ? parseInt(acq) : undefined);
  return countEffectiveHouses(engine, new Date(TD), [], defaultRules);
}

describe("MS-06 와이어 — 취득일 현재 기준시가가 엔진 한도 판정에 도달한다", () => {
  it("3.9억(양도일 공시 4.1억) → 한도 안 → 불산입", () => {
    const r = viaWire("390000000");
    expect(r.count).toBe(0);
    expect(r.excluded[0].reason).toBe("population_decline_second_home");
    expect(r.excluded[0].detail).toContain("취득일 현재 기준시가 390,000,000");
  });
  it("비움 → 산입(모름 = 혜택 불성립)", () => {
    expect(viaWire(undefined).count).toBe(1);
  });
  it("4.1억 → 한도 초과 → 산입", () => {
    expect(viaWire("410000000").count).toBe(1);
  });
});
