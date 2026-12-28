/**
 * anchor: 개산공제 미리보기는 미등기양도자산이면 0.3%다(엔진 `estimatedDeductionRate`와 같은 율).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { CarryoverEstimationSection } from "@/components/calc/transfer/CarryoverEstimationSection";
import { HousingContribEstimatedSection } from "@/components/calc/transfer/HousingContribEstimatedSection";
import { RedevelopmentValuationSection } from "@/components/calc/transfer/RedevelopmentValuationSection";
import { ParcelListInput } from "@/components/calc/inputs/ParcelListInput";
import { useCalcWizardStore, makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

const initial = useCalcWizardStore.getState().formData;
afterEach(() => {
  cleanup();
  useCalcWizardStore.setState({ formData: initial });
});

const make = (over: Partial<AssetForm>): AssetForm => ({ ...makeDefaultAsset(1), ...over });
const seed = (asset: AssetForm, isUnregistered: boolean) =>
  useCalcWizardStore.setState({ formData: { ...initial, assets: [asset], isUnregistered } });
const noop = () => {};

const carry = make({
  assetKind: "land",
  acquisitionCause: "carryover_gift",
  carryover: {
    ...CARRYOVER_DEFAULTS,
    useEstimatedAcquisition: true,
    estimationMode: "general",
    donorStandardPriceAtAcquisition: "200,000,000",
    donorStandardPriceAtTransfer: "500,000,000",
  },
});
const housing = make({
  assetKind: "redevelopment_apt",
  redevSubject: "apt",
  redevRightsValue: "500,000,000",
  redevHousingStdPriceAtAcq: "200,000,000",
  redevHousingStdPriceAtApproval: "400,000,000",
});
const land = make({
  assetKind: "redevelopment_apt",
  redevSubject: "apt",
  redevOriginalAssetType: "land",
  useEstimatedAcquisition: true,
  redevRightsValue: "500,000,000",
  redevLandStdPriceAtAcq: "200,000,000",
  redevLandStdPriceAtApproval: "400,000,000",
});

const cases: [string, AssetForm, (a: AssetForm) => React.ReactElement][] = [
  ["이월과세 환산", carry, (a) => <CarryoverEstimationSection asset={a} carryover={a.carryover!} transferDate="2026-03-01" onCarryoverChange={noop} onAssetChange={noop} />],
  ["재개발 주택 출자", housing, (a) => <HousingContribEstimatedSection asset={a} onChange={noop} />],
  ["재개발 토지 출자", land, (a) => <RedevelopmentValuationSection asset={a} onChange={noop} />],
];

describe.each(cases)("%s 미리보기", (_name, asset, el) => {
  it.each([
    [false, "3%", "6,000,000"],
    [true, "0.3%", "600,000"],
  ])("미등기 %s → %s", (unreg, pct, amount) => {
    seed(asset, unreg);
    const t = render(el(asset)).container.textContent ?? "";
    expect(t).toMatch(new RegExp(`× ${pct.replace(".", "\\.")} ?=`));
    expect(t).toContain(`= ${amount}`);
  });
});

describe("다필지 미리보기", () => {
  it.each([
    [false, "3,000,000"],
    [true, "300,000"],
  ])("미등기 %s → %s", (unreg, amount) => {
    const parcel = {
      id: "p1", acquisitionMethod: "estimated", acquisitionDate: "2000-01-01", acquisitionArea: "100", transferArea: "100",
      standardPricePerSqmAtAcq: "1000000", areaScenario: "same",
    } as never;
    const t = render(<ParcelListInput parcels={[parcel]} totalTransferPrice={500_000_000} onChange={noop} isUnregistered={unreg} />).container.textContent ?? "";
    expect(t).toMatch(new RegExp(`개산공제\\(자동\\):\\s*${amount}원?`));
  });
});
