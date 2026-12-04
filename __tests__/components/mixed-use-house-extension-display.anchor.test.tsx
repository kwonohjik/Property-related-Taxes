/**
 * anchor ⑦ — 겸용주택 주택 부분 증축(계획서 §11): 결과 화면·요약 어댑터·신고서 표가 엔진 echo(`extensionLandPart`·`extensionLandGain`)를
 * 그대로 그린다(「전액 비과세 0」을 그리지 않는다 · 재도출 금지). 시료는 엔진 anchor와 같다(10억 · 주택 90→150㎡로 건물 전부가 주택 · 증축 후 8개월).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { fourPartFinancials } from "@/components/calc/results/transfer/FilingFormTableFinancials";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const asset = (over: Partial<MixedUseAssetInput> = {}): MixedUseAssetInput => ({
  isMixedUseHouse: true,
  residentialFloorArea: 150,
  nonResidentialFloorArea: 100,
  buildingFootprintArea: 100,
  totalLandArea: 200,
  landAcquisitionDate: D("2015-01-01"),
  buildingAcquisitionDate: D("2015-01-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
  acquisitionStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 70_000_000, landPricePerSqm: 1_200_000 },
  residencePeriodYears: 9,
  isMetropolitanArea: true,
  zoneType: "residential",
  isOneHouseExempt: true,
  ...over,
});
const EXT = { houseExtension: { extensionDate: D("2023-10-01"), preExtensionResidentialFloorArea: 90, preExtensionFootprintArea: 100 } };

describe("10억 · 증축으로 건물 전부가 주택", () => {
  const b = calc(1_000_000_000, D("2024-06-01"), asset(EXT), makeMockRates());
  const hp = b.housingPart;
  const cp = b.commercialPart;
  const extGain = hp.extensionLandPart!.gain;

  it("화면 — 배너·주택분·상가분 행이 증축분 과세를 말한다", () => {
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(t).toContain("적용 (12억 이하 비과세 — 증축으로 늘어난 주택부수토지분은 보유요건 미달로 과세)");
    expect(t).toContain("12억 이하 → 비과세 · 증축으로 늘어난 주택부수토지분 과세");
    expect(t).toContain("주택으로 봄 → 비과세 · 증축으로 늘어난 주택부수토지분 과세");
    expect(t).toContain(`증축으로 늘어난 주택부수토지분 ${extGain.toLocaleString()}`);
    expect(t).not.toContain("12억 이하 → 전액 비과세");
    expect(t).not.toContain("주택으로 봄 → 1세대1주택 비과세");
  });

  it("요약 어댑터 — 과세대상 양도차익 = 주택분 증축 몫 + 상가분 증축 몫", () => {
    expect(mixedUseToFilingResult(b).taxableGain).toBe(extGain + cp.extensionLandGain!);
  });

  it("신고서 표 — 토지 열에 증축 몫 과세 · 상가 장특은 토지 열 · 건물 열 0", () => {
    const g = new Map<string, number | null>();
    fourPartFinancials(b.housingPart, b.commercialPart, b.nonBusinessLandPart, (row, col, n) => g.set(`${row}:${col}`, n));
    expect(g.get("taxableGain:housingLand")).toBe(extGain);
    expect(g.get("taxableGain:housingBuilding")).toBe(0);
    expect(g.get("taxableGain:commercialLand")).toBe(cp.extensionLandGain);
    expect(g.get("exemptGain:commercialLand")).toBe(cp.landTransferGain - cp.extensionLandGain!);
    expect(g.get("ltDeduction:commercialLand")).toBe(cp.longTermDeductionAmount);
    expect(g.get("ltDeduction:commercialBuilding")).toBe(0);
    expect(g.get("incomeAmount:commercialLand")).toBe(cp.incomeAmount);
  });
});

describe("20억 고가 · 단서 — 12억 초과 산식 행이 증축분 전액 + 나머지 안분을 적는다", () => {
  const b = calc(2_000_000_000, D("2024-06-01"), asset({ houseExtension: { ...EXT.houseExtension, preExtensionResidentialFloorArea: 120 } }), makeMockRates());
  it("산식", () => {
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(t).toContain("적용 (12억 초과 안분 과세 — 증축으로 늘어난 주택부수토지분은 보유요건 미달로 전액 과세)");
    expect(t).toContain(`나머지 주택분 12억 초과 안분 ${(b.housingPart.proratedTaxableGain - b.housingPart.extensionLandPart!.gain).toLocaleString()}`);
  });
});
