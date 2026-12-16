/**
 * anchor RO2612 r2-transfer-new-05·06 — 겸용주택 주택 부분 증축(늘어난 주택부수토지 몫) 산식 행.
 *
 * 05: §154③ 본문으로 주택이 된 상가 부분의 증축 행 — 엔진(`exemptCommercialPartAsHouse`)은 「상가 토지분 양도차익 − 배율 초과 몫」에 늘어난/한도 내 면적을 곱한다.
 *     화면은 피승수를 「상가 토지분 양도차익」이라고만 적어 바로 위 「▸ 토지분」 값으로 검산하면 맞지 않았다.
 * 06: L-10(건물 전체로 고가 · 주택분 양도가액 ≤ 12억) + 증축 — 「12억 초과 안분 후 과세대상 양도차익」 값은 증축 몫 전액인데 산식은 「12억 초과분 없음」이었다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTaxIdN as calc } from "@/__tests__/tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "@/__tests__/tax-engine/_helpers/mock-rates";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const asset = (over: Record<string, unknown>) => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100,
  landAcquisitionDate: D("2015-01-01"), buildingAcquisitionDate: D("2015-01-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
  acquisitionStandardPrice: { housingPrice: 300_000_000, commercialBuildingPrice: 70_000_000, landPricePerSqm: 1_200_000 },
  residencePeriodYears: 9, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: true,
  buildingUnit: "gu", // PR-C: OH-17의 «전체 기준·비사업용» 의미를 단언하는 시드 — 1동이면 안분(§12)이므로 1구로 둔다
  ...over,
});
type B = {
  housingPart: { extensionLandPart?: { addedArea: number; withinLimitArea: number; gain: number }; proratedTaxableGain: number; highValueBase: number };
  commercialPart: { landTransferGain: number; extensionLandGain?: number };
  nonBusinessLandPart?: { commercialLandTransferredGain?: number };
  calculationRoute: { highValueRule: string };
};

describe("RO2612 r2-transfer-new-05 — 주택으로 본 상가 부분 증축 행의 피승수는 배율 초과 몫을 뺀 상가 토지분", () => {
  it("10억 · 토지 400㎡(배율 초과) · 증축 전 주택 90㎡ — 피승수 = 상가 토지분 − 배율 초과 몫 · 산식이 값을 만든다", () => {
    const b = calc(1_000_000_000, D("2024-06-01"), asset({
      totalLandArea: 400, houseExtension: { extensionDate: D("2023-10-01"), preExtensionResidentialFloorArea: 90, preExtensionFootprintArea: 100 },
    }) as never, makeMockRates()) as unknown as B;
    const c = b.commercialPart;
    const ext = b.housingPart.extensionLandPart!;
    const cpNb = b.nonBusinessLandPart!.commercialLandTransferredGain!;
    expect(cpNb).toBeGreaterThan(0);
    const base = c.landTransferGain - cpNb;
    expect(Math.floor((base * ext.addedArea) / ext.withinLimitArea)).toBe(c.extensionLandGain);
    const { container } = render(<MixedUseResultCard breakdown={b as never} />);
    const t = container.textContent ?? "";
    expect(t).toContain(`상가 토지분 양도차익 ${base.toLocaleString()} (배율 초과 몫 ${cpNb.toLocaleString()} 제외)`);
    expect(t).not.toContain("= 상가 토지분 양도차익 ×");
  });
});

describe("RO2612 r2-transfer-new-06 — L-10 + 증축: 행 산식이 증축 몫 전액을 적는다", () => {
  it("13억 · 주택분 ≤ 12억 · 증축 전 주택 120㎡ — 값 = 증축 몫 전액, 산식 = 증축 몫 전액 + 나머지 주택분 × 0", () => {
    const b = calc(1_300_000_000, D("2024-06-01"), asset({
      totalLandArea: 200, houseExtension: { extensionDate: D("2023-10-01"), preExtensionResidentialFloorArea: 120, preExtensionFootprintArea: 100 },
    }) as never, makeMockRates()) as unknown as B;
    const h = b.housingPart;
    expect(b.calculationRoute.highValueRule).toBe("above_threshold_prorated");
    expect(h.highValueBase).toBeLessThanOrEqual(1_200_000_000);
    expect(h.proratedTaxableGain).toBe(h.extensionLandPart!.gain);
    const { container } = render(<MixedUseResultCard breakdown={b as never} />);
    const t = container.textContent ?? "";
    const k = t.indexOf("12억 초과 안분 후 과세대상 양도차익");
    expect(k).toBeGreaterThanOrEqual(0);
    const rowText = t.slice(k, k + 400);
    expect(rowText).toContain(`증축으로 늘어난 주택부수토지분 ${h.extensionLandPart!.gain.toLocaleString()}`);
    expect(rowText).toContain("전액 + 나머지 주택분 × 0");
    expect(rowText).toContain("≤ 12억 → 12억 초과분 없음");
  });
});
