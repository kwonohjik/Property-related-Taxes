/**
 * anchor — 겸용주택 4열 신고서 × OH-17 · 1동(계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md` §12 PR-C2)
 *
 * 1동이면 비과세 한도(건물 전체 정착면적 × 배율)를 넘는 상가 토지분은 비사업용이 아니라 «상가 토지분 과세»다 → 상가분 토지 열의 과세대상이 그 몫이고,
 * 비사업용 몫(주택분 토지 열)과 합쳐 열마다 「과세대상 − 장특 = 소득금액」이 서고 합계가 엔진과 같아야 한다.
 */
import { describe, it, expect } from "vitest";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { calcMixedUseTransferTaxIdN as calc } from "@/__tests__/tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

type Row = { label: string; values: Record<string, number | string | null> };
const COLS = ["housingLand", "housingBuilding", "commercialLand", "commercialBuilding"] as const;
const n = (v: unknown) => (typeof v === "number" ? v : 0);

function rowsOf(unit: "dong" | "gu", land = 1000, price = 1_000_000_000) {
  const b = calc(price, new Date("2024-06-01"), {
    isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: land,
    landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
    residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true, buildingUnit: unit,
  } as never, makeMockRates());
  const r = mixedUseToFilingResult(b as never);
  const fd = { transferDate: "2024-06-01", filingDate: "2024-08-31", assets: [{ acquisitionDate: "2021-06-01" }] } as never;
  const { mode } = deriveColumns(r);
  const rows = buildRows(r, mode, fd, (fd as { assets: unknown[] }).assets[0] as never, price) as unknown as Row[];
  const row = (l: string) => rows.find((x) => x.label === l)?.values ?? {};
  return { b, row };
}

describe("OH-17 · 1동 — 신고서 4열", () => {
  const { b, row } = rowsOf("dong");
  const cp = b.commercialPart;
  const nb = b.nonBusinessLandPart!;
  const taxable = row("과세대상 양도차익");
  const exempt = row("비과세 양도차익");
  const lt = row("장기보유특별공제");
  const inc = row("양도소득금액");

  it("상가분 토지 열의 과세대상 = 한도 초과 몫 · 비과세 = 나머지 · 주택분 토지 열의 과세대상 = 비사업용 몫", () => {
    expect(cp.limitExcessTaxableLandGain).toBe(63_699_999);
    expect(taxable.commercialLand).toBe(cp.limitExcessTaxableLandGain);
    expect(exempt.commercialLand).toBe(cp.landTransferGain - cp.limitExcessTaxableLandGain!);
    expect(taxable.housingLand).toBe(b.housingPart.nonBusinessTransferredGain);
    expect(nb.transferGain).toBe(b.housingPart.nonBusinessTransferredGain); // 비사업용 파트에 상가 몫이 들어오지 않는다
  });

  it("열마다 과세대상 − 장특 = 소득금액", () => {
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
  });

  it("열 합 = 엔진 합산 소득금액(비사업용 + 상가 토지 과세분) · 장특 합 = 엔진 장특 합", () => {
    const sum = (r: Record<string, unknown>) => COLS.reduce((a, c) => a + n(r[c]), 0);
    expect(sum(inc)).toBe(b.total.aggregateIncome);
    expect(sum(lt)).toBe(b.housingPart.longTermDeductionAmount + cp.longTermDeductionAmount + nb.longTermDeductionAmount);
  });

  it("건물 열은 비과세(과세 0)", () => {
    expect(n(taxable.housingBuilding)).toBe(0);
    expect(n(taxable.commercialBuilding)).toBe(0);
  });
});

describe("OH-17 · 1구 — 종전 그대로(상가분 토지 열의 과세대상 = 비사업용으로 옮긴 몫)", () => {
  it("열마다 과세대상 − 장특 = 소득금액 · 한도 초과 echo 없음", () => {
    const { b, row } = rowsOf("gu");
    const taxable = row("과세대상 양도차익");
    const lt = row("장기보유특별공제");
    const inc = row("양도소득금액");
    expect(b.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
  });
});
