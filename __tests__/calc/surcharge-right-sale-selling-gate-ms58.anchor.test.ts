/**
 * anchor — MHS2612-MS-58: 조합원입주권 양도에는 양도 주택 전용 배제·한시 유예를 ⑧이 요구하지 않고 ④도 싣지 않는다.
 */
import { describe, it, expect } from "vitest";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

function form(kind: "housing" | "right_to_move_in", transferDate: string, over: Partial<OneHouseJudgmentFormData>): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: kind, acquisitionDate: "2015-01-01", regionCode: "1168010100", standardPriceAtTransfer: "500000000" }],
    houses: [makeHouse("h1", { acquisitionDate: "2010-01-01", region: "capital", officialPrice: "500000000" }), makeHouse("h2", { acquisitionDate: "2011-01-01", region: "capital", officialPrice: "500000000" })],
    ...over,
  } as OneHouseJudgmentFormData;
}
const errFields = (f: OneHouseJudgmentFormData) => validateSurchargeStepByIndex(f, 2).filter((e) => e.severity === "error").map((e) => e.field);
const employee = { sellingHouseExclusion: { isEmployeeHousing: true, freeProvisionYears: "" } };
const grace = { gracePeriod: { enabled: true, contractDate: "" } } as unknown as Partial<OneHouseJudgmentFormData>;

describe("MHS2612-MS-58 입주권 양도의 양도 주택 전용 칸", () => {
  it("[1] 입주권 양도 + 사원용 ON·기간 비움 → ⑧ 0건 · ④ 양도 행에 사원용 미전송", () => {
    const f = form("right_to_move_in", "2021-06-01", employee);
    expect(errFields(f)).not.toContain("sellingHouseExclusion.freeProvisionYears");
    const houses = buildMultiHouseSurchargeApiBody(f).property.houses as Array<Record<string, unknown>> | undefined;
    const selling = houses?.find((h) => h.id === "selling");
    expect(selling?.isEmployeeHousing).toBeUndefined();
  });
  it("[2] 입주권 양도 + 한시 유예 ON·계약일 비움 → ⑧ 0건 · ④ gracePeriod 미전송", () => {
    const f = form("right_to_move_in", "2026-07-01", grace);
    expect(errFields(f)).not.toContain("gracePeriod.contractDate");
    expect(buildMultiHouseSurchargeApiBody(f).property.gracePeriod).toBeUndefined();
  });
  it("[3] 2024-06-01 한시 배제 창 안(이미 닫힘) — 입주권 양도·유예 ON·계약일 비움 → ⑧ 0건 · ④ gracePeriod 없음(회귀 가드)", () => {
    const f = form("right_to_move_in", "2024-06-01", grace);
    expect(errFields(f)).not.toContain("gracePeriod.contractDate");
    expect(buildMultiHouseSurchargeApiBody(f).property.gracePeriod).toBeUndefined();
  });
  it("[4] 주택 양도 + 사원용 기간 비움 → ⑧ 1건(회귀 가드)", () => {
    expect(errFields(form("housing", "2021-06-01", employee))).toContain("sellingHouseExclusion.freeProvisionYears");
  });
  it("[5] 입주권 → 주택으로 되돌리면 저장값이 다시 검사된다", () => {
    const f = form("right_to_move_in", "2021-06-01", employee);
    const back = { ...f, assets: [{ ...f.assets[0], assetKind: "housing" as const }] } as OneHouseJudgmentFormData;
    expect(errFields(back)).toContain("sellingHouseExclusion.freeProvisionYears");
  });
});
