/**
 * 재고주택 사업 유형 — 주택신축판매업자(건설업) 재고는 다주택 중과 주택 수에서도 빠진다 (집행기준 104-167의3-6).
 *
 * 영 §167의3②3호는 **부동산매매업자** 재고만 「포함한다」고 정한다. 신축판매업자 재고는 같은 호에 문언이 없고 행정해석이 주택 수에 넣지 않는다.
 * 구현은 클라이언트 명부 단일 술어(`housesOwnedAtTransfer`)다 — 같은 날 먼저 양도한 행과 같은 경로로 ④ 페이로드·주택 수 파생·⑧이 한꺼번에 일치하고,
 * 서버(Zod·route·엔진)는 그 행을 받지 않는다.
 *
 * | B-* | 내용 |
 * |---|---|
 * | B-1 | 술어 — 신축판매업자만 빠진다(매매업자·미선택·표지 꺼짐은 남는다) · 입주권 양도 게이트 |
 * | B-2 | 주택 수 파생(`countedHouseRows`·`resolveHouseholdHousingCount`)과 비과세 거울이 행을 빼고도 이중 차감하지 않는다 |
 * | B-3 | ④ 페이로드 — 신축판매업자 행은 실리지 않고 매매업자 행은 표지와 함께 실린다 |
 * | B-4 | 엔진 대조 — 신축판매업자 행 = 그 행이 없는 명부(주택 수 3→2 · 중과 유형 3주택+ → 2주택). 매매업자는 그대로 3 |
 */
import { describe, it, expect } from "vitest";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { countedHouseRows, housesOwnedAtTransfer, resolveHouseholdHousingCount } from "@/lib/calc/household-house-count";
import { isNewHouseBuilderInventory } from "@/lib/calc/inventory-house-scope";
import { exemptionCountExcludedHouseIds } from "@/lib/calc/temp-two-house-candidate-exclusion";
import { resolveExemptionHousingCount } from "@/lib/calc/exemption-house-count";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import "@/lib/api/transfer-tax-schema"; // 순환 import 순서 — schema가 먼저 로드돼야 schema-sub가 풀린다
import { mapHousesToEngine } from "@/lib/api/transfer-route-multi-house";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { HOUSE_COUNT_EXCLUSION_RULES } from "@/lib/tax-engine/data/transfer-rate-seed";
import type { HouseCountExclusionRules } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { mockRegulatedHistory, suspensionNone, makeInput } from "../tax-engine/_helpers/multi-house-mock";
import { makeHouse } from "./one-house-rulings/harness";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const TD = "2026-07-01";
const GANGNAM = "1168010100";
const RULES = HOUSE_COUNT_EXCLUSION_RULES as unknown as HouseCountExclusionRules;

const row = (id: string, over: Partial<HouseEntry> = {}) =>
  makeHouse(id, { region: "capital", regionCode: GANGNAM, acquisitionDate: "2018-01-01", officialPrice: "500000000", ...over });
const builder = (id: string) => row(id, { isInventoryHouse: true, inventoryBusinessKind: "new_house_builder" });
const dealer = (id: string) => row(id, { isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" });

function calcForm(houses: HouseEntry[], kind = "housing", over: Record<string, unknown> = {}) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.transferDate = TD;
  f.assets[0] = { ...f.assets[0], assetKind: kind as never, acquisitionDate: "2015-01-01", regionCode: GANGNAM } as never;
  return Object.assign(f, { presaleRights: [], houses, householdHousingCount: "1", ...over });
}

describe("B-1 술어", () => {
  it("B-1a 표지 + 신축판매업자일 때만 true", () => {
    expect(isNewHouseBuilderInventory(builder("a"))).toBe(true);
    expect(isNewHouseBuilderInventory(dealer("a"))).toBe(false);
    expect(isNewHouseBuilderInventory(row("a", { isInventoryHouse: true }))).toBe(false); // 미선택 = 매매업자
    expect(isNewHouseBuilderInventory(row("a", { isInventoryHouse: undefined, inventoryBusinessKind: "new_house_builder" }))).toBe(false); // 표지 꺼짐 + 남은 유형
  });
  it("B-1b 명부 단일 술어 — 신축판매업자 행만 빠진다", () => {
    const houses = [builder("a"), dealer("b"), row("c", { isInventoryHouse: true }), row("d")];
    expect(housesOwnedAtTransfer(houses, TD, "housing").map((h) => h.id)).toEqual(["b", "c", "d"]);
  });
  it("B-1c 게이트 — 조합원입주권 양도에는 거르지 않는다(재고 표지가 닿지 않는 양도 대상)", () => {
    expect(housesOwnedAtTransfer([builder("a")], TD, "right_to_move_in").map((h) => h.id)).toEqual(["a"]);
    expect(housesOwnedAtTransfer([builder("a")], TD, "redevelopment_apt")).toHaveLength(0);
  });
  it("B-1d 1세대 여부와 무관하게 빠진다 — 주택 수 정의이지 비과세 게이트가 아니다", () => {
    const f = calcForm([builder("a"), row("b")], "housing", { isOneHousehold: false });
    expect(housesOwnedAtTransfer(f.houses, TD, "housing").map((h) => h.id)).toEqual(["b"]);
  });
});

describe("B-2 주택 수 파생", () => {
  it("B-2a 세대 주택 수 = 양도 1 + 남은 행 — 신축판매업자 행은 세지 않는다", () => {
    const houses = [builder("a"), row("b")];
    expect(countedHouseRows(houses, TD, "housing")).toBe(1);
    const base = { primaryKind: "housing", declared: 1, transferDate: TD, legacyPrecedence: false };
    expect(resolveHouseholdHousingCount({ ...base, houses })).toBe(2);
    expect(resolveHouseholdHousingCount({ ...base, houses: [dealer("a"), row("b")] })).toBe(3);
  });
  it("B-2b 비과세 거울 — 이미 명부에서 빠진 행을 다시 빼지 않는다(이중 차감 없음)", () => {
    const fb = calcForm([builder("a"), row("b")]);
    expect([...exemptionCountExcludedHouseIds(fb)]).toEqual([]);
    expect(resolveExemptionHousingCount(fb)).toBe(2); // 양도 1 + b 1
    const fd = calcForm([dealer("a"), row("b")]);
    expect([...exemptionCountExcludedHouseIds(fd)]).toEqual(["a"]); // 매매업자는 비과세에서만 빠진다(종전 동작)
    expect(resolveExemptionHousingCount(fd)).toBe(2); // 양도 1 + b 1 (a 제외)
  });
});

describe("B-3 ④ 페이로드", () => {
  it("B-3a 신축판매업자 행은 실리지 않고 매매업자 행은 표지와 함께 실린다", () => {
    const houses = [builder("a"), dealer("b"), row("c")];
    const f = calcForm(houses);
    const rows = buildHousesPayload(f.assets[0], houses, 0, undefined, TD) as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.id)).toEqual(["selling", "b", "c"]);
    expect(rows.find((r) => r.id === "b")?.isInventoryHouse).toBe(true);
    expect(rows.some((r) => "inventoryBusinessKind" in r)).toBe(false); // 서버는 사업 유형을 모른다
  });
});

describe("B-4 엔진 대조 — 신축판매업자 재고 = 그 행이 없는 명부", () => {
  function judge(houses: HouseEntry[]) {
    const f = calcForm(houses);
    const payload = buildHousesPayload(f.assets[0], houses, 0, undefined, TD)!;
    const engineHouses = mapHousesToEngine(payload as never, TD)!;
    return determineMultiHouseSurcharge(
      makeInput(engineHouses, { sellingHouseId: "selling", transferDate: new Date(TD) }),
      RULES,
      mockRegulatedHistory,
      suspensionNone,
      true,
    );
  }
  const pick = (r: ReturnType<typeof judge>) => ({ n: r.effectiveHouseCount, type: r.surchargeType, applied: r.surchargeApplicable });

  it("B-4a 서울 3주택에서 한 채가 신축판매업자 재고 → 2주택 중과(3주택 중과가 아니다)", () => {
    const withBuilder = pick(judge([builder("a"), row("b")]));
    expect(withBuilder).toEqual({ n: 2, type: "multi_house_2", applied: true });
    expect(withBuilder).toEqual(pick(judge([row("b")]))); // 그 행이 없는 명부와 같다
  });
  it("B-4b 매매업자 재고·미선택은 종전대로 3주택 산입", () => {
    expect(pick(judge([dealer("a"), row("b")]))).toEqual({ n: 3, type: "multi_house_3plus", applied: true });
    expect(pick(judge([row("a", { isInventoryHouse: true }), row("b")]))).toEqual({ n: 3, type: "multi_house_3plus", applied: true });
  });
  it("B-4c 신축판매업자 재고만 있는 2주택 세대는 1주택으로 중과 없음", () => {
    expect(pick(judge([builder("a")]))).toMatchObject({ n: 1, applied: false });
  });
});
