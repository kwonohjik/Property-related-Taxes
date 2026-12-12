/**
 * 재고주택(`HouseEntry.isInventoryHouse`) — 클라이언트 거울 leaf · ④ 전송 · 중과 불변 anchor.
 *
 * 엔진 `resolveInventoryHouseExclusion`(lib/tax-engine/transfer-inventory-house-exclusion.ts)과 같은 게이트를 클라이언트가 같게 읽는지,
 * 그리고 **중과 쪽 입력(`housesOwnedAtTransfer`·중과 payload·`householdHousingCount` 파생)에는 이 표지가 닿지 않는지**를 고정한다.
 */
import { describe, it, expect } from "vitest";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm, deriveJudgmentHouseCount } from "@/lib/stores/one-house-judgment-form.types";
import {
  exemptionCountExcludedHouseIds,
  inventoryCountExcludedHouseIds,
  temporaryTwoHouseCandidateExcludedIds,
} from "@/lib/calc/temp-two-house-candidate-exclusion";
import { resolveExemptionHousingCount } from "@/lib/calc/exemption-house-count";
import { countedHouseRows, housesOwnedAtTransfer, resolveHouseholdHousingCount } from "@/lib/calc/household-house-count";
import { inventoryHouseApplies } from "@/lib/calc/inventory-house-scope";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { computeOneHouseJudgmentSummary } from "@/lib/calc/one-house-exemption-validate";
import "@/lib/api/transfer-tax-schema"; // 순환 import 순서 — schema가 먼저 로드돼야 schema-sub가 풀린다
import { houseSchema } from "@/lib/api/transfer-tax-schema-sub";
import { mapHousesToEngine } from "@/lib/api/transfer-route-multi-house";
import { resolveInventoryHouseExclusion } from "@/lib/tax-engine/transfer-inventory-house-exclusion";
import { makeHouse } from "./one-house-rulings/harness";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const TD = "2025-06-01";
const inv = (id: string, over: Partial<HouseEntry> = {}) =>
  makeHouse(id, { region: "non_capital", acquisitionDate: "2012-01-01", isInventoryHouse: true, ...over });

function calcForm(houses: HouseEntry[], kind = "housing", over: Record<string, unknown> = {}) {
  const f = createDefaultTransferFormData();
  f.isOneHousehold = true;
  f.transferDate = TD;
  f.assets[0] = { ...f.assets[0], assetKind: kind as never, acquisitionDate: "2015-01-01" };
  return Object.assign(f, { presaleRights: [], houses, householdHousingCount: "1", ...over });
}

describe("IV-L 거울 leaf — 엔진 게이트와 같다", () => {
  it("IV-L1 표지한 행만 비과세 제외 집합에 든다 · 제외 후 주택 수가 준다", () => {
    const f = calcForm([inv("a"), makeHouse("b", { acquisitionDate: "2012-01-01" })]);
    expect([...exemptionCountExcludedHouseIds(f)]).toEqual(["a"]);
    // 명부 정본(날짜 있는 행 있음) = 양도 1 + 보유 2 = 3 → 재고 1 제외 = 2
    expect(resolveExemptionHousingCount(f)).toBe(2);
    expect(resolveHouseholdHousingCount({ primaryKind: "housing", declared: 1, houses: f.houses, transferDate: TD, legacyPrecedence: false })).toBe(3);
  });
  it("IV-L2 일시적 2주택 신규 주택 후보에서도 빠진다(비과세 제외 집합 경유)", () => {
    const f = calcForm([inv("a", { acquisitionDate: "2020-01-01" })]);
    expect(temporaryTwoHouseCandidateExcludedIds(f).has("a")).toBe(true);
  });
  it("IV-L3 게이트 밖은 비어 있다 — 입주권 양도 · 1세대 아님 · 양도일 당일/이후 취득 · 취득일 없음", () => {
    expect(exemptionCountExcludedHouseIds(calcForm([inv("a")], "right_to_move_in")).size).toBe(0);
    expect(exemptionCountExcludedHouseIds(calcForm([inv("a")], "housing", { isOneHousehold: false })).size).toBe(0);
    expect(exemptionCountExcludedHouseIds(calcForm([inv("a", { acquisitionDate: TD })])).size).toBe(0);
    expect(exemptionCountExcludedHouseIds(calcForm([inv("a", { acquisitionDate: "" })])).size).toBe(0);
    expect(exemptionCountExcludedHouseIds(calcForm([makeHouse("a", { acquisitionDate: "2012-01-01" })])).size).toBe(0);
  });
  it("IV-L4 이미 다른 제외로 빠진 행은 건너뛴다(한 주택은 한 번만)", () => {
    const f = calcForm([inv("a"), inv("b")]);
    expect([...inventoryCountExcludedHouseIds(f, new Set(["a"]))]).toEqual(["b"]);
  });
  it("IV-L5 게이트 술어 — 조합원입주권만 닫는다(엔진과 같다)", () => {
    expect(inventoryHouseApplies("right_to_move_in")).toBe(false);
    for (const k of ["housing", "redevelopment_apt", undefined]) expect(inventoryHouseApplies(k)).toBe(true);
  });
  it("IV-L6 엔진 직접 대조 — 같은 행 id를 낸다", () => {
    const f = calcForm([inv("a"), inv("b"), makeHouse("c", { acquisitionDate: "2012-01-01" })]);
    const payload = buildHousesPayload(f.assets[0], f.houses, 0, undefined, TD)!;
    const engineHouses = mapHousesToEngine(payload as never, TD)!;
    const r = resolveInventoryHouseExclusion(
      { isOneHousehold: true, houses: engineHouses, sellingHouseId: "selling", propertyType: "housing" },
      new Set(),
    );
    expect(r.excludedHouses.map((h) => h.houseId).sort()).toEqual([...exemptionCountExcludedHouseIds(f)].sort());
  });
});

describe("IV-S 중과 쪽 불변 — 재고 표지가 중과 입력에 닿지 않는다", () => {
  it("IV-S1 housesOwnedAtTransfer·countedHouseRows·householdHousingCount 파생·판정 메뉴 주택 수가 표지 유무에 같다", () => {
    const withFlag = [inv("a"), makeHouse("b", { acquisitionDate: "2012-01-01" })];
    const without = withFlag.map((h) => ({ ...h, isInventoryHouse: undefined }));
    expect(housesOwnedAtTransfer(withFlag, TD, "housing").length).toBe(housesOwnedAtTransfer(without, TD, "housing").length);
    expect(countedHouseRows(withFlag, TD, "housing")).toBe(countedHouseRows(without, TD, "housing"));
    const base = { primaryKind: "housing", declared: 1, transferDate: TD, legacyPrecedence: false };
    expect(resolveHouseholdHousingCount({ ...base, houses: withFlag })).toBe(resolveHouseholdHousingCount({ ...base, houses: without }));
    const jf = (houses: HouseEntry[]) => ({
      ...createInitialOneHouseJudgmentForm(),
      transferDate: TD,
      houses,
    });
    expect(deriveJudgmentHouseCount(jf(withFlag))).toBe(deriveJudgmentHouseCount(jf(without)));
  });
  it("IV-S2 ④ 전송 — 행 수는 같고 표지만 실린다 · 입주권 양도·false는 싣지 않는다", () => {
    const houses = [inv("a"), makeHouse("b", { acquisitionDate: "2012-01-01", isInventoryHouse: false })];
    const f = calcForm(houses);
    const rows = buildHousesPayload(f.assets[0], houses, 0, undefined, TD) as Array<Record<string, unknown>>;
    expect(rows.map((r) => r.id)).toEqual(["selling", "a", "b"]);
    expect(rows.find((r) => r.id === "a")?.isInventoryHouse).toBe(true);
    expect(rows.find((r) => r.id === "b")?.isInventoryHouse).toBeUndefined();
    expect(rows.find((r) => r.id === "selling")?.isInventoryHouse).toBeUndefined();
    const rts = { ...f.assets[0], assetKind: "right_to_move_in" as const };
    const rtsRows = buildHousesPayload(rts, houses, 0, undefined, TD) as Array<Record<string, unknown>> | undefined;
    expect(rtsRows?.some((r) => r.isInventoryHouse !== undefined) ?? false).toBe(false);
  });
  it("IV-S3 ⑫⑭ Zod 수용 → 엔진 명부 pass-through(true만 키를 만든다)", () => {
    const base = { id: "a", region: "non_capital", acquisitionDate: "2012-01-01", officialPrice: 1, isInherited: false, isLongTermRental: false };
    const on = houseSchema.parse({ ...base, isInventoryHouse: true });
    expect(on.isInventoryHouse).toBe(true);
    expect(mapHousesToEngine([on], TD)![0].isInventoryHouse).toBe(true);
    const off = houseSchema.parse({ ...base, isInventoryHouse: false });
    expect("isInventoryHouse" in mapHousesToEngine([off], TD)![0]).toBe(false);
  });
});

describe("IV-U 판정 메뉴 사이드바 줄", () => {
  const jf = (houses: HouseEntry[], kind = "housing") => {
    const f = createInitialOneHouseJudgmentForm();
    return { ...f, isOneHousehold: true, transferDate: TD, contractTotalPrice: "800000000",
      assets: [{ ...f.assets[0], assetKind: kind, acquisitionDate: "2015-01-01" }], presaleRights: [], houses } as never;
  };
  it("IV-U1 재고 행이 있으면 「재고주택으로 제외」 N채 · 주택 수는 불변(중과 입력)", () => {
    const items = computeOneHouseJudgmentSummary(jf([inv("a"), inv("b")]));
    expect(items.find((i) => i.label === "재고주택으로 제외")?.value).toBe("2채");
    expect(items.find((i) => i.label === "세대 보유 주택 수")?.value).toBe("3채");
  });
  it("IV-U2 0채면 줄이 없다(표지 없음 · 입주권 양도)", () => {
    expect(computeOneHouseJudgmentSummary(jf([makeHouse("a", { acquisitionDate: "2012-01-01" })])).some((i) => i.label === "재고주택으로 제외")).toBe(false);
    expect(computeOneHouseJudgmentSummary(jf([inv("a")], "right_to_move_in")).some((i) => i.label === "재고주택으로 제외")).toBe(false);
  });
});
