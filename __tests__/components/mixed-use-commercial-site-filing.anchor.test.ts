/**
 * anchor — 겸용주택 4열 신고서 × 상가 부수토지 기준면적 판정(PR-A2 · 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-6)
 *
 * 상가 토지분 양도차익 중 기준면적 초과 몫이 비사업용 파트로 옮겨 가면, 신고서 열마다 「과세대상 − 장특 = 소득금액」이 서고 열 합이 엔진 합계와 같아야 한다
 * (1구 carve와 같은 `nblCarvedLandGain` 필드를 재사용 — 신고서 코드는 그 필드를 읽는다).
 */
import { describe, it, expect } from "vitest";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { calcMixedUseTransferTaxIdN as calc } from "@/__tests__/tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

type Row = { label: string; values: Record<string, number | string | null> };
const COLS = ["housingLand", "housingBuilding", "commercialLand", "commercialBuilding"] as const;
const n = (v: unknown) => (typeof v === "number" ? v : 0);

function rowsOf(baseArea: number, over: Record<string, unknown> = {}) {
  const b = calc(1_000_000_000, new Date("2024-06-01"), {
    isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
    landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
    residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "general_residential", isOneHouseExempt: false, buildingUnit: "dong",
    commercialBuildingBaseArea: baseArea,
    ...over,
  } as never, makeMockRates());
  const r = mixedUseToFilingResult(b as never);
  const fd = { transferDate: "2024-06-01", filingDate: "2024-08-31", assets: [{ acquisitionDate: "2021-06-01" }] } as never;
  const { mode } = deriveColumns(r);
  const rows = buildRows(r, mode, fd, (fd as { assets: unknown[] }).assets[0] as never, 1_000_000_000) as unknown as Row[];
  const row = (l: string) => rows.find((x) => x.label === l)?.values ?? {};
  return { b, row };
}

describe("1동 · 상가 부수토지 판정(F=100 → 옮기는 몫 54,600,000) — 신고서 4열", () => {
  const { b, row } = rowsOf(100);
  const taxable = row("과세대상 양도차익");
  const lt = row("장기보유특별공제");
  const inc = row("양도소득금액");
  const sum = (r: Record<string, unknown>) => COLS.reduce((a, c) => a + n(r[c]), 0);

  it("옮기는 몫이 실제로 있다(판정 경로 확인)", () => {
    expect(b.commercialPart.nblCarvedLandGain).toBe(54_600_000);
    expect(b.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(54_600_000);
  });
  it("열마다 과세대상 − 장특 = 소득금액", () => {
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
  });
  it("열 합 = 엔진 합산 소득금액 · 장특 합 = 엔진 장특 합(주택 + 상가 + 비사업용)", () => {
    expect(sum(inc)).toBe(b.total.aggregateIncome);
    expect(sum(lt)).toBe(b.housingPart.longTermDeductionAmount + b.commercialPart.longTermDeductionAmount + b.nonBusinessLandPart!.longTermDeductionAmount);
  });
  it("과세대상 합 = 주택 양도차익(비사업용 주택 몫 포함) + 옮기고 남은 상가 양도차익 + 옮긴 상가 몫 = 193,500,001 + 54,600,000 — 이중 계상 없음", () => {
    expect(b.housingPart.transferGain).toBe(139_500_001);
    expect(b.commercialPart.transferGain).toBe(54_000_000); // 상가 토지 91,000,000 − 54,600,000 + 상가 건물 17,600,000
    expect(sum(taxable)).toBe(139_500_001 + 54_000_000 + 54_600_000);
  });
});

/**
 * PR-A3 — OH-17(비과세 · 12억 이하 · 주거 > 비주거) · 1동: 상가 토지분 한도 초과 몫 E = 63,699,999 중 기준면적도 넘는 몫 54,600,000(min(0.7, 0.6))은 비사업용,
 * 나머지 9,099,999는 상가 토지 일반 과세. 신고서 상가 토지 열은 두 몫을 합친 E가 과세, 한도 안(L − E = 27,300,001)이 비과세다 — 열 코드는 바꾸지 않았다(`cpNbGain = 비사업용 − 주택 몫`).
 */
describe("OH-17 · 1동 · 상가 부수토지 판정(F=100) — 신고서 4열", () => {
  const { b, row } = rowsOf(100, { isOneHouseExempt: true });
  const taxable = row("과세대상 양도차익");
  const exempt = row("비과세 양도차익");
  const lt = row("장기보유특별공제");
  const inc = row("양도소득금액");
  const sum = (r: Record<string, unknown>) => COLS.reduce((a, c) => a + n(r[c]), 0);

  it("판정 경로 확인 — 비사업용 몫 54,600,000 · 일반 과세 잔여 9,099,999", () => {
    expect(b.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(54_600_000);
    expect(b.commercialPart.limitExcessTaxableLandGain).toBe(9_099_999);
  });
  it("상가 토지 열: 과세 = 한도 초과 몫 전체(54,600,000 + 9,099,999) · 비과세 = 한도 안 몫 · 상가 건물 열은 전부 비과세", () => {
    expect(n(taxable.commercialLand)).toBe(63_699_999);
    expect(n(exempt.commercialLand)).toBe(91_000_000 - 63_699_999);
    expect(n(taxable.commercialBuilding)).toBe(0);
  });
  it("열마다 과세대상 − 장특 = 소득금액 · 열 합 = 엔진 합산 소득금액", () => {
    for (const c of COLS) expect(n(taxable[c]) - n(lt[c]), c).toBe(n(inc[c]));
    expect(sum(inc)).toBe(b.total.aggregateIncome);
  });
});
