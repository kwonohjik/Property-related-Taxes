/**
 * anchor — 2028 장기거주·장기보유 소득공제 PR-11 「공제율 leaf + 자산종류 분리」
 * 법령: 소득세법 §95②·③ (법률 제22151호, 2028.1.1.·2029.1.1. 시행본 원문 표)
 * 설계 `docs/02-design/features/transfer-2028-lthd.engine.design.md` §2.3. 기대값은 법정 산식 손계산.
 *
 * 누진세율(§55①): 과세표준 3억 초과 5억 이하 40% − 2,594만 · 5억 초과 10억 이하 42% − 3,594만 · 10억 초과 45% − 6,594만.
 * 기본공제 250만.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { CURRENT_LAW_REVISION_LEVEL } from "@/lib/tax-engine/data/amendment-2027-notice";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "../_helpers/mock-rates";

const rates = makeMockRates();

function run(date: string, holdYears: number, over: Partial<TransferTaxInput>) {
  const transferDate = new Date(date);
  const acquisitionDate = new Date(date);
  acquisitionDate.setUTCFullYear(acquisitionDate.getUTCFullYear() - holdYears);
  acquisitionDate.setUTCDate(acquisitionDate.getUTCDate() - 2);
  return calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferDate, acquisitionDate, transferPrice: 2_000_000_000, acquisitionPrice: 500_000_000,
      expenses: 0, householdHousingCount: 1, isOneHousehold: true, residencePeriodMonths: 0, isRegulatedArea: false,
      wasRegulatedAtAcquisition: false, annualBasicDeductionUsed: 0, ...over,
    }),
    rates,
  );
}

const L1 = { transferPrice: 3_200_000_000, acquisitionPrice: 1_200_000_000, residencePeriodMonths: 24 };
const TWO_HOUSES = { householdHousingCount: 2, isOneHousehold: false };

describe("L-1 — 1세대1주택 32억/12억 · 보유 10 · 거주 2 (표2)", () => {
  // 차익 20억 × 20/32 = 12억5,000만
  it.each([
    // 48% = 6억 → 과세표준 6억4,750만 × 42% − 3,594만
    ["2027-12-31", 600_000_000, 236_010_000],
    // 보유 20% + 거주 12% = 32% = 4억 → 8억4,750만 × 42% − 3,594만
    ["2028-01-01", 400_000_000, 320_010_000],
    ["2028-12-31", 400_000_000, 320_010_000],
    // 거주 2년 16% = 2억 → 10억4,750만 × 45% − 6,594만
    ["2029-01-01", 200_000_000, 405_435_000],
  ])("%s", (date, lthd, tax) => {
    const r = run(date, 10, L1);
    expect(r.longTermHoldingDeduction).toBe(lthd);
    expect(r.calculatedTax).toBe(tax);
  });

  it("2028은 보유분·거주분을 합산해 나눈다 (20% / 12%)", () => {
    const r = run("2028-06-01", 10, L1);
    expect(r.steps.find((s) => s.stepKey === "lthd_holding")?.amount).toBe(250_000_000);
    expect(r.steps.find((s) => s.stepKey === "lthd_residence")?.amount).toBe(150_000_000);
    expect(r.lthdAppliedTable).toBe("table2");
    expect(r.lthdTable).toBe("t2");
  });

  it("2029는 거주분만 — 표2", () => {
    const r = run("2029-06-01", 10, L1);
    expect(r.steps.find((s) => s.stepKey === "lthd_holding")?.amount).toBe(0);
    expect(r.steps.find((s) => s.stepKey === "lthd_residence")?.amount).toBe(200_000_000);
    expect(r.lthdAppliedTable).toBe("table2");
  });
});

describe("L-3 — 1세대1주택 20억/5억 · 거주 0 → 표1", () => {
  // 과세 양도차익 6억
  it.each([
    ["2027-12-31", 120_000_000, 165_060_000],
    // max(보유 10%, 거주 0) = 6,000만 → 5억3,750만 × 42% − 3,594만
    ["2028-01-01", 60_000_000, 189_810_000],
    // 거주 0 → 공제 없음 → 5억9,750만 × 42% − 3,594만
    ["2029-01-01", 0, 215_010_000],
  ])("%s", (date, lthd, tax) => {
    const r = run(date, 10, {});
    expect(r.longTermHoldingDeduction).toBe(lthd);
    expect(r.calculatedTax).toBe(tax);
  });

  it("2028 표1에서 보유율이 높으면 표1 — 거주분 0", () => {
    const r = run("2028-06-01", 10, {});
    expect(r.lthdAppliedTable).toBe("table1");
    expect(r.lthdTable).toBe("t1");
    expect(r.steps.find((s) => s.stepKey === "lthd_holding")?.amount).toBe(60_000_000);
    expect(r.steps.find((s) => s.stepKey === "lthd_residence")?.amount).toBe(0);
  });
});

describe("표1 2028 — 거주율이 높으면 거주율 (다주택 · 보유 10 · 거주 10)", () => {
  // max(10%, 20%) = 20% × 15억 = 3억 → 11억9,750만 × 45% − 6,594만 = 472,935,000 (2027·2029와 같다)
  it.each(["2027-12-31", "2028-01-01", "2029-01-01"])("L-5 %s — 472,935,000", (date) => {
    const r = run(date, 10, { ...TWO_HOUSES, residencePeriodMonths: 120 });
    expect(r.longTermHoldingDeduction).toBe(300_000_000);
    expect(r.calculatedTax).toBe(472_935_000);
  });

  it("2028 — 거주분이 이겨도 표1이다(표2로 읽지 않는다)", () => {
    const r = run("2028-06-01", 10, { ...TWO_HOUSES, residencePeriodMonths: 120 });
    expect(r.lthdAppliedTable).toBe("table1");
    expect(r.lthdTable).toBe("t1");
    expect(r.steps.find((s) => s.stepKey === "lthd_holding")?.amount).toBe(0);
    expect(r.steps.find((s) => s.stepKey === "lthd_residence")?.amount).toBe(300_000_000);
  });
});

describe("L-4 — 다주택(중과 아님) 거주 0", () => {
  it.each([
    ["2027-12-31", 472_935_000], // 20%
    ["2028-01-01", 540_435_000], // 10% → 13억4,750만
    ["2029-01-01", 607_935_000], // 0% → 14억9,750만
  ])("%s", (date, tax) => {
    expect(run(date, 10, TWO_HOUSES).calculatedTax).toBe(tax);
  });
});

describe("L-6 — 주택이 아닌 건물·토지는 보유 2%/년 그대로(§95③)", () => {
  it.each(["building", "land", "commercial_building"] as const)("%s", (propertyType) => {
    for (const date of ["2027-12-31", "2028-01-01", "2029-01-01"]) {
      const r = run(date, 10, { ...TWO_HOUSES, propertyType });
      expect(r.longTermHoldingDeduction).toBe(300_000_000);
      expect(r.calculatedTax).toBe(472_935_000);
    }
  });

  it("2028 — lthdTable t3 · 신고서 표 구분은 table1", () => {
    const r = run("2028-06-01", 10, { ...TWO_HOUSES, propertyType: "building" });
    expect(r.lthdTable).toBe("t3");
    expect(r.lthdAppliedTable).toBe("table1");
  });
});

describe("Q-8 — 토지만 본인(건물은 타인 소유) 토지 차익 5억 · 보유 15", () => {
  const land = (sameHousehold: boolean): Partial<TransferTaxInput> => ({
    propertyType: "housing",
    selfOwns: "land_only",
    buildingOwnerSameHousehold: sameHousehold,
    householdHousingCount: 2,
    isOneHousehold: false,
    landAcquisitionDate: undefined,
    transferPrice: 1_000_000_000,
    acquisitionPrice: 400_000_000,
    landTransferPrice: 700_000_000,
    buildingTransferPrice: 300_000_000,
    landStandardPriceAtTransfer: 700_000_000,
    buildingStandardPriceAtTransfer: 300_000_000,
    landAcquisitionPrice: 200_000_000,
    buildingAcquisitionPrice: 200_000_000,
    isSeparateAcquisition: true,
    landAcqMode: "actual",
    buildingAcqMode: "actual",
  });
  const withLand = (date: string, sameHousehold: boolean) => {
    const acq = new Date(date);
    acq.setUTCFullYear(acq.getUTCFullYear() - 15);
    acq.setUTCDate(acq.getUTCDate() - 2);
    return run(date, 15, { ...land(sameHousehold), landAcquisitionDate: acq });
  };

  // 다른 세대 = 보유기간 표(③) 30% → 3억5,000만 − 250만 = 3억4,750만 × 40% − 2,594만
  it.each(["2027-12-31", "2028-01-01", "2029-01-01"])("Q8-O 다른 세대 %s — 113,060,000", (date) => {
    expect(withLand(date, false).calculatedTax).toBe(113_060_000);
  });

  // 같은 세대 = 거주기간 표(②): 2028 max(15%, 0) → 4억2,250만 × 40% − 2,594만 / 2029 0% → 4억9,750만
  it.each([
    ["2027-12-31", 113_060_000],
    ["2028-01-01", 143_060_000],
    ["2029-01-01", 173_060_000],
  ])("Q8-S 같은 세대 %s", (date, tax) => {
    expect(withLand(date, true).calculatedTax).toBe(tax);
  });

  it("같은 세대 2028은 확인 필요를 알린다 · 다른 세대·2027은 알리지 않는다", () => {
    const has = (r: ReturnType<typeof withLand>) => (r.warnings ?? []).some((w) => w.includes("거주기간 표를 적용했습니다"));
    expect(has(withLand("2028-06-01", true))).toBe(true);
    expect(has(withLand("2028-06-01", false))).toBe(false);
    expect(has(withLand("2027-06-01", true))).toBe(false);
  });
});

describe("명칭·계산 기준 표지", () => {
  it("2028 양도는 새 명칭, 2027은 종전 명칭", () => {
    const r28 = run("2028-06-01", 10, L1);
    const r27 = run("2027-06-01", 10, L1);
    expect(r28.lthdName).toBe("장기거주·장기보유 소득공제");
    expect(r28.steps.find((s) => s.stepKey === "lthd")?.label).toBe("장기거주·장기보유 소득공제");
    expect(r27.lthdName).toBeUndefined();
    expect(r27.steps.find((s) => s.stepKey === "lthd")?.label).toBe("장기보유특별공제");
    expect(r28.steps.map((s) => `${s.label} ${s.formula}`).join("\n")).not.toContain("장기보유특별공제");
  });

  it("세액을 바꾸므로 계산 기준 표지를 올린다", () => {
    expect(CURRENT_LAW_REVISION_LEVEL).toBeGreaterThanOrEqual(30);
  });
});

describe("상세명세서 — 2028 표1·보유기간 표의 근거와 비고", () => {
  const note = (r: ReturnType<typeof run>) => {
    const items = buildStatementItems(r, { ...createDefaultTransferFormData(), transferDate: "2028-06-01" }, undefined, undefined, undefined);
    return { holding: items.get("ltHoldingPart")!, residence: items.get("ltResidencePart")! };
  };

  it("표1에서 거주율이 이긴 다주택 — 「거주분 0」이라 적지 않는다", () => {
    const { holding, residence } = note(run("2028-06-01", 10, { ...TWO_HOUSES, residencePeriodMonths: 120 }));
    expect(holding.note).toContain("높은 것");
    expect(holding.note).not.toContain("거주분 0");
    expect(residence.value).toBe(300_000_000);
  });

  it("주택이 아닌 건물 — 근거 §95③", () => {
    const r = run("2028-06-01", 10, { ...TWO_HOUSES, propertyType: "building" });
    expect(r.steps.find((s) => s.stepKey === "lthd")?.legalBasis).toBe("소득세법 §95 ③");
    const { holding } = note(r);
    expect(holding.legalBasis).toBe("소득세법 §95 ③");
    expect(holding.formula).toContain("§95③");
    expect(holding.note).toContain("§95③");
  });
});

describe("Q-8 고지는 주택에만", () => {
  it("건물(비주거) 자산의 토지만 본인은 거주기간 표를 적용했다고 알리지 않는다", () => {
    const land = (propertyType: "housing" | "building") =>
      run("2028-06-01", 10, {
        propertyType, selfOwns: "land_only", isOneHousehold: false, householdHousingCount: 2,
        ...(propertyType === "housing" ? { buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true } : {}),
        landAcquisitionDate: new Date("2018-01-01"), landSplitMode: "actual",
        landTransferPrice: 1_200_000_000, buildingTransferPrice: 800_000_000, landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000,
        standardPriceAtTransfer: 1_000_000_000, landStandardPriceAtTransfer: 600_000_000, buildingStandardPriceAtTransfer: 400_000_000,
      });
    const said = (r: ReturnType<typeof land>) => (r.warnings ?? []).some((w) => w.includes("거주기간 표를 적용"));
    expect(said(land("housing"))).toBe(true);
    expect(said(land("building"))).toBe(false);
  });
});
