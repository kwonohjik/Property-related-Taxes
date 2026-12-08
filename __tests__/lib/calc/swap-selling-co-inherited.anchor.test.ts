/**
 * anchor — 맞바꾸기(MS-50)에서 공동상속 지위 보존 (MHS2612-COINH · 계획서 §5.3 · U5)
 *
 * 행(`isCoInherited` + `isLargestCoInheritedShareholder`) ↔ 양도 주택(`isCoInherited` + 3지선다). 「모름」은 행 칩에 자리가 없어 비우고 고지한다
 * (행이 비면 상속주택이 주택 수에 산입 — 「모름」 결론과 같다). 상속이 아닌 행·양도 주택의 stale 값은 옮기지 않는다.
 */
import { describe, it, expect } from "vitest";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

function build(prevAsset: Partial<OneHouseJudgmentFormData["assets"][0]>, rows: HouseEntry[], se?: OneHouseJudgmentFormData["sellingHouseExclusion"]): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    transferDate: "2026-09-18",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", ...prevAsset }],
    houses: rows,
    sellingHouseExclusion: se,
  } as OneHouseJudgmentFormData;
}
const row = (over: Partial<HouseEntry> = {}): HouseEntry => ({ ...createHouseEntry("h2"), acquisitionDate: "2014-01-01", officialPrice: "300000000", ...over });

describe("맞바꾸기 — 공동상속 지위", () => {
  it("[S1] 행(상속 · 공동상속 · 최대지분 true) → 양도 주택 owner · 고지 없음", () => {
    const f = build({}, [row({ isInherited: true, inheritedDate: "2014-01-01", decedentHouseholdSeparate: true, isCoInherited: true, isLargestCoInheritedShareholder: true })]);
    const r = swapSellingHouse(f, "h2");
    expect(r.form.sellingHouseExclusion).toMatchObject({ isCoInherited: true, coInheritedShareAnswer: "owner" });
    expect(r.cleared.join("|")).not.toContain("공동상속");
  });
  it("[S2] 행 최대지분 미답 = 소수지분 → minor", () => {
    const f = build({}, [row({ isInherited: true, inheritedDate: "2014-01-01", decedentHouseholdSeparate: true, isCoInherited: true })]);
    expect(swapSellingHouse(f, "h2").form.sellingHouseExclusion).toMatchObject({ isCoInherited: true, coInheritedShareAnswer: "minor" });
  });
  it("[S3] 상속이 아닌 행의 stale 공동상속 값은 옮기지 않는다", () => {
    const stale = build({}, [row({ isInherited: false, isCoInherited: true })]);
    expect(swapSellingHouse(stale, "h2").form.sellingHouseExclusion?.isCoInherited).toBeUndefined();
  });
  it("[S4] 양도 주택(상속 · minor/owner) → 행 · 값 보존", () => {
    for (const [answer, largest] of [["minor", false], ["owner", true]] as const) {
      const f = build({ acquisitionCause: "inheritance", inheritanceDate: "2015-01-01" }, [row()], { isCoInherited: true, coInheritedShareAnswer: answer });
      const r = swapSellingHouse(f, "h2");
      const moved = r.form.houses.find((h) => h.id === "h2")!;
      expect(moved.isCoInherited).toBe(true);
      expect(moved.isLargestCoInheritedShareholder).toBe(largest);
      expect(r.cleared.join("|")).not.toContain("공동상속");
    }
  });
  it("[S5] 양도 주택 「모름」 → 행에는 싣지 않고 고지한다", () => {
    const f = build({ acquisitionCause: "inheritance", inheritanceDate: "2015-01-01" }, [row()], { isCoInherited: true, coInheritedShareAnswer: "unknown" });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses.find((h) => h.id === "h2")!.isCoInherited).toBeFalsy();
    expect(r.cleared.some((c) => c.includes("공동상속 지분 지위 「모름」"))).toBe(true);
  });
  it("[S6] 양도 주택이 상속이 아니면 stale 값은 행으로 가지 않는다", () => {
    const f = build({ acquisitionCause: "purchase" }, [row()], { isCoInherited: true, coInheritedShareAnswer: "minor" });
    expect(swapSellingHouse(f, "h2").form.houses.find((h) => h.id === "h2")!.isCoInherited).toBeFalsy();
  });
});
