/**
 * anchor — 결과 화면 · OH-17(비과세 · 12억 이하 · 주거 > 비주거) · 1동 × 상가 부수토지 기준면적 판정 (PR-A3 · 계획서 Q-C ⓐ)
 *
 * 엔진 결과(시료 = `mixed-use-commercial-site-oh17-dong.anchor.test.ts`)를 그대로 그려, 화면 산식이 «두 초과 비율 중 작은 쪽»과 옮긴 몫·남은 몫을 밝히는지 본다.
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | R-1 | F=100(기준 초과 0.6 < 한도 초과 0.7) | ④ 섹션에 «두 초과 비율 중 작은 쪽» 행(60%)과 «확인 필요» · 비사업용 양도차익 산식이 적용 비율 60%를 쓴다 |
 * | R-2 | 같은 사실 · 상가 행 | «주택으로 봄» 행이 옮긴 몫 54,600,000과 일반 과세 잔여 9,099,999를 함께 적는다 |
 * | R-3 | 판정 없음(기준면적 안 · F=300) | 겹침 행 없음 · 상가 행은 종전 문구(«비사업용 토지가 아니라 상가 토지로 일반 과세») |
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MixedUseNblSection } from "@/components/calc/results/mixed-use/MixedUseNblSection";
import { MixedUseLimitExcessRow } from "@/components/calc/results/mixed-use/MixedUseUnitCarveRow";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);

const run = (f: number) =>
  calc(1_000_000_000, new Date("2024-06-01"), {
    isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
    landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
    residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "general_residential", isOneHouseExempt: true, buildingUnit: "dong",
    commercialBuildingBaseArea: f,
  } as MixedUseAssetInput, makeMockRates());

const nblText = (r: ReturnType<typeof run>) =>
  render(
    <MixedUseNblSection
      nb={r.nonBusinessLandPart!}
      landTransferGain={r.housingPart.landTransferGain}
      nonBusinessTransferRatio={r.housingPart.nonBusinessTransferRatio ?? 0}
      commercialLandTransferGain={r.commercialPart.landTransferGain}
      open
      onToggle={() => undefined}
    />,
  ).container.textContent ?? "";

describe("PR-A3 결과 화면 — OH-17 · 1동", () => {
  it("R-1 ④ 섹션: 두 초과 비율 중 작은 쪽(60%) 행 · 확인 필요 · 비사업용 양도차익 산식이 적용 비율을 쓴다", () => {
    const t = nblText(run(100));
    expect(t).toContain("④ 비사업용토지 (부수토지 기준면적 초과)");
    expect(t).toContain("비사업용으로 보는 상가 토지분 비율 (두 초과 비율 중 작은 쪽)");
    expect(t).toMatch(/초과 비율 70(\.00)?%와 기준면적 초과 비율 60(\.00)?% 중 작은 쪽/);
    expect(t).toContain("확인 필요");
    expect(t).toMatch(/상가 부수토지분 양도차익 91,000,000 × 비사업용으로 보는 비율 60(\.00)?% = 54,600,000/);
    expect(t).toContain("아래 상가 부수토지 기준면적 판정으로 나눕니다");
  });

  it("R-2 상가 행: 옮긴 몫 54,600,000과 일반 과세 잔여 9,099,999", () => {
    const r = run(100);
    const t = render(<MixedUseLimitExcessRow c={r.commercialPart} site={r.nonBusinessLandPart?.commercialSite} />).container.textContent ?? "";
    expect(t).toContain("54,600,000은 ④ 비사업용토지로 옮기고");
    expect(t).toContain("나머지 9,099,999은 1동의 건물이라 상가 토지로 일반 과세");
  });

  it("R-3 기준면적 안(F=300): 겹침 행 없음 · 상가 행은 종전 문구", () => {
    const r = run(300);
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(nblText(r)).not.toContain("두 초과 비율 중 작은 쪽");
    const t = render(<MixedUseLimitExcessRow c={r.commercialPart} site={r.nonBusinessLandPart?.commercialSite} />).container.textContent ?? "";
    expect(t).toContain("1동의 건물이라 비사업용 토지가 아니라 상가 토지로 일반 과세합니다");
    expect(t).toContain("63,699,999");
  });
});
