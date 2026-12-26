/**
 * anchor ⑦ SR1225-136(D2-V2) — 일부가 이미 주택이던 겸용주택에서 상가를 주택으로 바꾼 부분을 비과세에서 떼어 과세했으면, 결과 화면이 엔진 echo
 * (`housingPart.usageChangePart`)대로 «바꾼 부분 과세» 문구와 산식을 그린다(「12억 이하 → 전액 비과세 0」 · 주택 전체 안분 산식을 그리지 않는다).
 * 시료: 2014 취득 · 취득 때 주거 100㎡ · 상가 200㎡ → 양도 때 주거 200㎡ · 상가 100㎡, 용도변경 2025-10-01 · 2026-06-10 양도(바꾼 부분 보유 2년 미만).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);
const D = (s: string) => new Date(s);
const asset: MixedUseAssetInput = {
  isMixedUseHouse: true,
  residentialFloorArea: 200,
  nonResidentialFloorArea: 100,
  buildingFootprintArea: 150,
  totalLandArea: 300,
  landAcquisitionDate: D("2014-03-15"),
  buildingAcquisitionDate: D("2014-03-15"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
  acquisitionStandardPrice: { housingPrice: 200_000_000, commercialBuildingPrice: 120_000_000, landPricePerSqm: 1_000_000 },
  residencePeriodYears: 0,
  isMetropolitanArea: false,
  zoneType: "residential",
  isOneHouseExempt: true,
  partialUsageChange: { direction: "commercial_to_house", acqResidentialArea: 100, acqCommercialArea: 200, usageChangeDate: D("2025-10-01") },
};
const text = (price: number) => {
  const b = calc(price, D("2026-06-10"), asset, makeMockRates());
  return { b, h: b.housingPart, t: render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "" };
};
const won = (n: number) => n.toLocaleString();

describe("SR1225-136 결과 화면 — 바꾼 부분 과세 문구와 산식(엔진 echo)", () => {
  it("12억 이하 — 당초 주택분 비과세 · 바꾼 부분 과세 행(「전액 비과세 0」이 아니다)", () => {
    const { h, t } = text(1_100_000_000);
    const u = h.usageChangePart!;
    expect(h.isExempt).toBe(true);
    expect(h.proratedTaxableGain).toBe(u.landGain + u.buildingGain);
    expect(h.proratedTaxableGain).toBeGreaterThan(0);
    expect(t).toContain("적용 (12억 이하 당초 주택분 비과세 — 상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 과세)");
    expect(t).toContain("12억 이하 → 당초 주택분 비과세 · 상가에서 바꾼 부분 과세");
    expect(t).toContain(`상가에서 주택으로 바꾼 부분 ${won(h.proratedTaxableGain)} = (부수토지 양도차익 ${won(h.landTransferGain)} + 건물 양도차익 ${won(h.buildingTransferGain)})`);
    expect(t).toContain("바꾼 면적 100.00㎡");
    expect(t).toContain("양도 때 주택 연면적 200.00㎡");
    expect(t).toContain("부동산거래관리과-1405");
    expect(t).not.toContain("12억 이하 → 전액 비과세");
    expect(t).not.toContain("적용 (12억 이하 비과세)");
  });

  // D2-V8 — 엔진은 바꾼 부분을 보유 · 거주로 함께 판정한다. 강남(용도변경일 2023-01-10 조정대상지역)에서 바꾼 날부터 3년 5개월 보유했지만
  //   거주 12개월이라 거주요건만 못 채운 시료 — 화면이 「보유요건 미달」이라고 적지 않는다.
  it("거주요건만 못 채운 바꾼 부분 — 사유를 「보유요건」으로 적지 않는다", () => {
    const a: MixedUseAssetInput = {
      ...asset,
      regionCode: "1168010100",
      residencePeriodYears: 1,
      partialUsageChange: { ...asset.partialUsageChange!, usageChangeDate: D("2023-01-10") },
    };
    const b = calc(1_100_000_000, D("2026-06-10"), a, makeMockRates());
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(b.housingPart.usageChangePart?.changedArea).toBe(100);
    expect(t).toContain("상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 과세");
    expect(t).toContain("바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주 — 소득세법 시행령 §154① · ⑤ 단서)을 채우지 못해 비과세에서 제외");
    expect(t).not.toContain("보유요건 미달");
    expect(t).not.toContain("바꾼 날부터 보유요건");
  });

  it("12억 초과 — 바꾼 부분 전액 + 당초 주택분에만 12억 초과 안분", () => {
    const { b, h, t } = text(2_000_000_000);
    const u = h.usageChangePart!;
    const changed = u.landGain + u.buildingGain;
    expect(h.isExempt).toBe(false);
    expect(b.calculationRoute.highValueRule).toBe("above_threshold_prorated");
    expect(t).toContain("적용 (12억 초과 안분 과세 — 상가에서 주택으로 바꾼 부분은 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주) 미달로 전액 과세)");
    expect(t).toContain(`상가에서 주택으로 바꾼 부분 ${won(changed)}`);
    expect(t).toContain(`당초 주택분 12억 초과 안분 (주택 양도차익 ${won(h.transferGain)} - 바꾼 부분 ${won(changed)})`);
    expect(t).toContain(`= ${won(h.proratedTaxableGain - changed)}`);
    // 표시 산식이 엔진 값과 맞는다(토지 · 건물 따로 원 미만 버림이라 1원 안쪽)
    const base = h.highValueBase!;
    expect(Math.abs(Math.floor(((h.transferGain - changed) * (base - 1_200_000_000)) / base) - (h.proratedTaxableGain - changed))).toBeLessThanOrEqual(1);
    // 주택 전체에 안분하는 종전 산식 「(주택 양도차익 …) ×」만 있는 행이 아니다
    expect(t).not.toContain(`(주택 양도차익 ${won(h.transferGain)}) ×`);
  });
});
