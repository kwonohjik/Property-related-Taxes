/**
 * anchor — MHS2612-MS-57: 부득이 사유 주택의 취득 당시 기준시가 「0」을 ⑧이 막는다(⑫ `positive()`와 같은 결론).
 * 문구는 그대로(e2e 정규식 `^양도 주택 부득이한 사유: 취득 당시 기준시가`).
 */
import { describe, it, expect } from "vitest";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { houseUnavoidableIssue } from "@/lib/calc/house-row-required-issues";
import { collectSellingHouseSurchargeIssues } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { validateStepByIndex as validateOneHouseStepByIndex } from "@/lib/calc/one-house-exemption-validate";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

function form(price: string | undefined, rowPrice?: string): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2021-06-01",
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01" }],
    sellingHouseExclusion: { isUnavoidableReason: true, unavoidableResidenceYears: "2", unavoidableReasonUnresolved: true, acquisitionOfficialPrice: price },
    houses:
      rowPrice === undefined
        ? []
        : [makeHouse("h1", { acquisitionDate: "2010-01-01", isUnavoidableReason: true, unavoidableResidenceYears: "2", unavoidableReasonUnresolved: true, acquisitionOfficialPrice: rowPrice })],
  } as OneHouseJudgmentFormData;
}
const sellingFields = (f: OneHouseJudgmentFormData) => collectSellingHouseSurchargeIssues(f).map((i) => i.field);

describe("MHS2612-MS-57 부득이 사유 주택 취득 당시 기준시가", () => {
  it("[1] 양도 주택 「0」 → ⑧ 1건 · 문구 그대로", () => {
    const issues = collectSellingHouseSurchargeIssues(form("0")).filter((i) => i.field === "sellingHouseExclusion.acquisitionOfficialPrice");
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/^양도 주택 부득이한 사유: 취득 당시 기준시가/);
  });
  it("[2] 명부 행 「0」·「00」 → leaf 오류 / 메뉴 ⑧ 보유 주택 행 오류", () => {
    for (const v of ["0", "00"]) {
      expect(houseUnavoidableIssue({ isUnavoidableReason: true, unavoidableResidenceYears: "2", acquisitionOfficialPrice: v })?.field).toBe("acquisitionOfficialPrice");
    }
    const errs = validateSurchargeStepByIndex(form("1", "0"), 2).filter((e) => e.severity === "error");
    expect(errs.map((e) => e.field)).toContain("houses.0.acquisitionOfficialPrice");
    // 「1」이면 같은 칸 오류가 없다 — 「0」 차단이 없어도 참이던 종전 `startsWith("houses.0")` 단언의 감도 보강.
    const ok = validateSurchargeStepByIndex(form("1", "500000000"), 2).filter((e) => e.severity === "error");
    expect(ok.map((e) => e.field)).not.toContain("houses.0.acquisitionOfficialPrice");
  });
  it("[2b] 1주택 메뉴 ⑧ — 명부 행 「0」 차단", () => {
    const f = { ...form("1", "0"), isOneHousehold: true } as OneHouseJudgmentFormData;
    const errs = validateOneHouseStepByIndex(f, 2, "one_house").filter((e) => e.severity === "error");
    expect(errs.map((e) => e.field)).toContain("houses.0.acquisitionOfficialPrice");
  });
  it("[3] 「1」은 통과(회귀 가드)", () => {
    expect(sellingFields(form("1"))).not.toContain("sellingHouseExclusion.acquisitionOfficialPrice");
    expect(houseUnavoidableIssue({ isUnavoidableReason: true, unavoidableResidenceYears: "2", acquisitionOfficialPrice: "1" })).toBeNull();
  });
  it("[4] 빈 값은 차단(회귀 가드)", () => {
    expect(sellingFields(form(undefined))).toContain("sellingHouseExclusion.acquisitionOfficialPrice");
    expect(sellingFields(form(""))).toContain("sellingHouseExclusion.acquisitionOfficialPrice");
  });
});
