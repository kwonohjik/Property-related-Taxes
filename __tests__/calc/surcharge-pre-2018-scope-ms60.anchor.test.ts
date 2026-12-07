/**
 * anchor — MHS2612-MS-60: 2018-04-01 전 양도(메뉴 범위 밖)에는 ⑧이 M1·명부 가액기준 기준시가를 요구하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { sellingTransferStdPriceRequired, surchargeJudgmentDateInScope } from "@/lib/calc/surcharge-price-criteria";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

const ASAN = "4420010100";
function form(transferDate: string): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate,
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2005-01-01", regionCode: ASAN, standardPriceAtTransfer: "" }],
    houses: [makeHouse("h1", { acquisitionDate: "2000-01-01", regionCode: ASAN, officialPrice: "" })],
  } as OneHouseJudgmentFormData;
}
const errs = (f: OneHouseJudgmentFormData, step: number) => validateSurchargeStepByIndex(f, step).filter((e) => e.severity === "error").map((e) => e.field);

describe("MHS2612-MS-60 중과 메뉴 날짜 범위", () => {
  it("[1] 2017-06-01 → M1·명부 ⑧ 0건", () => {
    const f = form("2017-06-01");
    expect(errs(f, 1)).not.toContain("standardPriceAtTransfer");
    expect(errs(f, 2).filter((x) => x.endsWith("officialPrice"))).toEqual([]);
  });
  it("[2] 2018-03-31 → 0건", () => {
    const f = form("2018-03-31");
    expect(errs(f, 1)).not.toContain("standardPriceAtTransfer");
    expect(errs(f, 2).filter((x) => x.endsWith("officialPrice"))).toEqual([]);
  });
  it("[3] 2018-04-01 경계 → 오류 유지(회귀 가드)", () => {
    const f = form("2018-04-01");
    expect(errs(f, 1)).toContain("standardPriceAtTransfer");
    expect(errs(f, 2)).toContain("houses.0.officialPrice");
  });
  it("[4] 술어 — 양도일 미입력은 범위 안", () => {
    expect(surchargeJudgmentDateInScope(form(""))).toBe(true);
    expect(surchargeJudgmentDateInScope(form("2017-06-01"))).toBe(false);
    expect(sellingTransferStdPriceRequired(form("2017-06-01"))).toBe(false);
    expect(sellingTransferStdPriceRequired(form("2018-04-01"))).toBe(true);
  });
});
