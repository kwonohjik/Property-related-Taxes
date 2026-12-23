/**
 * anchor(⑤) — §164⑦ 산식 괄호 단서(§164⑧ 준용) 안내: 겸용주택 · 감면 조문 위젯 · 상속·증여 주택 (3단계).
 * 안내 문구는 ⑧ 차단과 같은 함수에서 나온다. 대상이면 비율 1로 계산한 값을 화면에 보이지 않는다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HouseValuationSection } from "@/components/calc/transfer/inheritance/HouseValuationSection";
import { MixedUsePreHousingDisclosureSection } from "@/components/calc/transfer/mixed-use/MixedUsePreHousingDisclosureSection";
import { ReductionPhdInput } from "@/components/calc/transfer/ReductionPhdInput";
import { ReductionStdPriceSection } from "@/components/calc/transfer/ReductionStdPriceSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);
const NOOP = () => {};
const TD = "2024-03-01";
const text = () => document.body.textContent ?? "";

describe("겸용주택", () => {
  const show = (over: Partial<AssetForm> = {}) =>
    render(
      <MixedUsePreHousingDisclosureSection
        asset={
          {
            ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-04-09", isMixedUseHouse: true,
            residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
            useEstimatedAcquisition: true, usePreHousingDisclosure: true, phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
            phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000",
            ...over,
          } as unknown as AssetForm
        }
        onChange={NOOP}
        transferDate={TD}
      />,
    );
  it("합계가 같으면 안내하고 계산 버튼은 두지 않는다 / 다르면 없다", () => {
    show();
    expect(screen.getByTestId("mixed-phd-same-sum-notice").textContent).toContain("§164⑧을 준용해야");
    expect(screen.queryByText("§164⑧ 준용 가액 계산")).toBeNull();
    cleanup();
    show({ phdBuildingStdPriceAtFirst: "40000001" });
    expect(screen.queryByTestId("mixed-phd-same-sum-notice")).toBeNull();
  });
});

describe("감면 조문 위젯", () => {
  const VALUE = {
    phdMode: true, firstDisclosureDate: "2005-04-30", firstDisclosurePrice: "200000000", landAreaSqm: "100",
    landPricePerSqmAtAcq: "1400000", landPricePerSqmAtFirst: "1400000", buildingStdAtAcq: "40000000", buildingStdAtFirst: "40000000",
  };
  const show = (over: Partial<typeof VALUE> = {}) =>
    render(<ReductionPhdInput acquisitionDate="2005-04-09" value={{ ...VALUE, ...over }} onChange={NOOP} fieldType="unsold_98_3" />);
  it("합계가 같으면 안내하고 환산 결과(200,000,000원)를 보이지 않는다 / 다르면 결과를 보인다", () => {
    show();
    expect(screen.getByTestId("reduction-phd-same-sum-notice").textContent).toContain("「최초공시 전 환산」을 끄고");
    expect(text()).not.toContain("환산 공동주택가격 (소득세법 시행령 §164⑦ 산식) =");
    expect(text()).not.toContain("⚠ 환산을 위해");
    cleanup();
    show({ buildingStdAtFirst: "50000000" });
    expect(screen.queryByTestId("reduction-phd-same-sum-notice")).toBeNull();
    expect(text()).toContain("환산 공동주택가격 (소득세법 시행령 §164⑦ 산식) =");
  });
  it("최초공시일이 비면 날짜 입력을 안내한다 · 이동할 칸이 있다 · 토글이 꺼져 있으면 안내하지 않는다", () => {
    show({ firstDisclosureDate: "" });
    expect(screen.getByTestId("reduction-phd-same-sum-notice").textContent).toContain("최초공시일자를 입력하세요");
    expect(document.querySelector('[data-field="reduction.unsold_98_3.phdFirstDisclosureDate"] input')).not.toBeNull();
    expect(document.querySelector('[data-field="reduction.unsold_98_3.phdMode"]')).not.toBeNull();
    cleanup();
    show({ phdMode: false });
    expect(screen.queryByTestId("reduction-phd-same-sum-notice")).toBeNull();
  });
  it("취득시 기준시가 자동 산출 칸도 비율 1로 계산한 값을 보이지 않는다", () => {
    const section = (buildingStdAtFirst: string) =>
      render(
        <ReductionStdPriceSection
          acquisitionDate="2005-04-09" transferDate={TD} fieldType="unsold_98_3" testidPrefix="t" snapshotKeyPrefix="t" jibun="" dong="" ho=""
          stdPriceAtAcquisition="" onStdPriceAtAcquisitionChange={NOOP} stdPriceAt5Years="" onStdPriceAt5YearsChange={NOOP}
          stdPriceAtTransfer="" onStdPriceAtTransferChange={NOOP} phd={{ ...VALUE, buildingStdAtFirst }} onPhdChange={NOOP}
        />,
      );
    section("40000000");
    expect(text()).toContain("위 환산 입력을 확인하세요");
    expect(text()).not.toContain("200,000,000 원");
    cleanup();
    section("50000000");
    expect(text()).not.toContain("위 환산 입력을 확인하세요");
  });
});

describe("상속·증여 주택", () => {
  const show = (over: Partial<AssetForm> = {}) =>
    render(
      <HouseValuationSection
        asset={
          {
            ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2005-04-09", inheritanceStartDate: "2005-04-09",
            decedentAcquisitionDate: "1990-01-01", inheritanceAssetKind: "house_individual",
            inhHouseValLandArea: "200", inhHouseValLandPricePerSqmAtTransfer: "3000000", inhHouseValLandPricePerSqmAtFirst: "1000000",
            inhHouseValHousePriceAtFirst: "300000000", inhHouseValLandPricePerSqmAtInheritance: "1000000",
            inhHouseValBuildingStdPriceAtFirst: "50000000", inhHouseValBuildingStdPriceAtInheritance: "50000000",
            ...over,
          } as unknown as AssetForm
        }
        onChange={NOOP}
        transferDate={TD}
      />,
    );
  it("합계가 같으면 안내하고 이동할 토글이 있다 / 값을 직접 입력하면 사라진다 / 다르면 없다", () => {
    show();
    expect(screen.getByTestId("inherited-house-same-sum-notice").textContent).toContain("직접 입력」을 켜고");
    expect(document.querySelector('[data-field="inhHouseValUseHousePriceOverride"] [role="switch"]')).not.toBeNull();
    cleanup();
    show({ inhHouseValUseHousePriceOverride: true, inhHouseValHousePriceAtInheritanceOverride: "290000000" });
    expect(screen.queryByTestId("inherited-house-same-sum-notice")).toBeNull();
    expect(document.querySelector('[data-field="inhHouseValHousePriceAtInheritanceOverride"]')).not.toBeNull();
    cleanup();
    show({ inhHouseValBuildingStdPriceAtFirst: "50000001" });
    expect(screen.queryByTestId("inherited-house-same-sum-notice")).toBeNull();
  });
});
