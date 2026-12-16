/**
 * anchor RO2612 r2-transfer-new-03·07 — 겸용주택 4열 신고서 × 배율 초과(비사업용 토지 파트).
 *
 * 03: §154③ 본문(주택 연면적 > 상가 — 상가 부분도 주택)이면 비사업용 토지 과세대상이 주택분 토지 몫(hpNbGain)과 상가분 토지 몫(cpNbGain)으로
 *     두 열에 나뉜다. 그런데 장특·양도소득금액은 비사업용 파트 전체를 주택분 토지 열에만 더해 두 열 모두 「과세대상 − 장특 = 소득금액」이 깨졌다.
 * 07: 주택분이 전액 비과세(12억 이하 1세대1주택)라 주택분 토지 열의 과세분이 전부 비사업용 몫이어도 「두 호가 섞인 열」로 보아 세율구분 코드를 비웠고,
 *     과세분 0인 건물 열에는 주택 호(1-10)를 적었다 — 실제 +10%p로 과세된 비사업용 몫의 코드 1-11은 어느 칸에도 없었다.
 *
 * 시료(검증 probe p6 — 실가 대신 기준시가 환산 · mock 세율): 10억 양도 2024-06-01 · 토지 400㎡ · 정착 100㎡ · 수도권 주거(3배 → 초과 100㎡) · 1세대1주택.
 */
import { describe, it, expect } from "vitest";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { calcMixedUseTransferTaxIdN as calc } from "@/__tests__/tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

type Row = { label: string; values: Record<string, number | string | null> };

function rowsOf(res: number, nonres: number, price = 1_000_000_000) {
  const b = calc(price, new Date("2024-06-01"), {
    isMixedUseHouse: true, residentialFloorArea: res, nonResidentialFloorArea: nonres, buildingFootprintArea: 100, totalLandArea: 400,
    landAcquisitionDate: new Date("2015-01-01"), buildingAcquisitionDate: new Date("2015-01-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
    acquisitionStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 70_000_000, landPricePerSqm: 1_200_000 },
    residencePeriodYears: 9, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true,
    buildingUnit: "gu", // PR-C: OH-17의 «전체 기준·비사업용» 의미를 단언하는 시드 — 1동이면 안분(§12)이므로 1구로 둔다
  } as never, makeMockRates());
  const r = mixedUseToFilingResult(b as never);
  const fd = { transferDate: "2024-06-01", filingDate: "2024-08-31", assets: [{ acquisitionDate: "2015-01-01" }] } as never;
  const { mode } = deriveColumns(r);
  const rows = buildRows(r, mode, fd, (fd as { assets: unknown[] }).assets[0] as never, price) as unknown as Row[];
  const row = (l: string) => rows.find((x) => x.label === l)?.values ?? {};
  return { b: b as { nonBusinessLandPart?: { transferGain: number; longTermDeductionAmount: number; incomeAmount: number }; housingPart: { nonBusinessTransferredGain: number } }, row };
}

const COLS = ["housingLand", "housingBuilding", "commercialLand", "commercialBuilding"] as const;
const n = (v: unknown) => (typeof v === "number" ? v : 0);

describe("RO2612 r2-transfer-new-03 — §154③ 본문 × 배율 초과: 열마다 과세대상 − 장특 = 소득금액", () => {
  it("본문(주택 150 > 상가 100) — 비사업용 몫 장특·소득금액도 주택분·상가분 토지 열에 나뉜다 · 합계 열 불변", () => {
    const { b, row } = rowsOf(150, 100);
    const nb = b.nonBusinessLandPart!;
    expect(nb.transferGain).toBe(83_356_521);
    expect(b.housingPart.nonBusinessTransferredGain).toBe(50_013_913);
    const taxable = row("과세대상 양도차익");
    const lt = row("장기보유특별공제");
    const inc = row("양도소득금액");
    expect(taxable.housingLand).toBe(50_013_913);
    expect(taxable.commercialLand).toBe(33_342_608);
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
    // 합계 열은 엔진 값 그대로(세액 불변)
    expect(lt.total).toBe(nb.longTermDeductionAmount);
    expect(inc.total).toBe(nb.incomeAmount);
    expect(n(lt.housingLand) + n(lt.commercialLand)).toBe(nb.longTermDeductionAmount);
    expect(n(inc.housingLand) + n(inc.commercialLand)).toBe(nb.incomeAmount);
  });

  it("대조군 — 단서(주택 100 < 상가 150)는 상가분 몫이 0이라 종전과 같다(주택분 토지 열에 전부)", () => {
    const { b, row } = rowsOf(100, 150);
    const nb = b.nonBusinessLandPart!;
    const lt = row("장기보유특별공제");
    const taxable = row("과세대상 양도차익");
    const inc = row("양도소득금액");
    expect(n(lt.housingLand)).toBe(nb.longTermDeductionAmount);
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
  });
});

describe("RO2612 r2-transfer-new-07 — 주택분 전액 비과세 × 배율 초과: 세율구분 코드", () => {
  it("본문 — 과세분이 전부 비사업용 몫인 토지 열은 1-11, 과세분 0인 건물 열은 비운다", () => {
    const { row } = rowsOf(150, 100);
    const code = row("세율구분 코드");
    expect(code.housingLand).toBe("1-11");
    expect(code.commercialLand).toBe("1-11");
    expect(code.housingBuilding ?? null).toBeNull();
    expect(code.commercialBuilding ?? null).toBeNull();
    // 과세분이 있는 두 열의 코드가 같으므로 합계 열도 1-11
    expect(code.total).toBe("1-11");
  });

  it("단서 — 주택분 토지 열(과세분 = 비사업용 몫 전부)은 1-11 · 주택분 건물 열(과세 0)은 비운다 · 과세되는 상가 열은 종전(1-10)", () => {
    const { row } = rowsOf(100, 150);
    const code = row("세율구분 코드");
    expect(code.housingLand).toBe("1-11");
    expect(code.housingBuilding ?? null).toBeNull();
    expect(code.commercialLand).toBe("1-10");
    expect(code.commercialBuilding).toBe("1-10");
    expect(code.total ?? null).toBeNull();
  });

  it("대조군 — 12억 초과(주택분 과세분 있음) + 배율 초과가 섞인 주택분 토지 열은 종전대로 두 코드라 비운다", () => {
    const { row } = rowsOf(150, 100, 3_000_000_000);
    const taxable = row("과세대상 양도차익");
    expect(n(taxable.housingBuilding)).toBeGreaterThan(0);
    const lt = row("장기보유특별공제");
    const inc = row("양도소득금액");
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
    const code = row("세율구분 코드");
    expect(code.housingLand ?? null).toBeNull();
    expect(code.housingBuilding).toBe("1-10");
  });
});
