/**
 * anchor(⑤) — §164⑦ 산식 괄호 단서(§164⑧ 준용) 안내: 겸용주택 · 감면 조문 위젯 · 상속·증여 주택 (3단계).
 * 안내 문구는 ⑧ 차단과 같은 함수에서 나온다. 대상이면 비율 1로 계산한 값을 화면에 보이지 않는다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BurdenedGiftMixedUsePanel } from "@/components/calc/transfer/BurdenedGiftMixedUsePanel";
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

describe("겸용주택 — 2005.4.30. 전 상속·증여의 준용 가액 칸", () => {
  const LABEL = "취득당시 주택가액(§164⑧ 준용)";
  const INHERIT = { acquisitionCause: "inheritance", inheritanceStartDate: "2005-04-09" };
  const show = (over: Record<string, unknown> = {}, onChange: (p: Partial<AssetForm>) => void = NOOP) =>
    render(
      <MixedUsePreHousingDisclosureSection
        asset={
          {
            ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2005-04-09", isMixedUseHouse: true, ...INHERIT,
            residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
            usePreHousingDisclosure: true, phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
            phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000",
            ...over,
          } as unknown as AssetForm
        }
        onChange={onChange}
        transferDate={TD}
      />,
    );
  it("칸이 나오고 입력하면 전용 필드에 저장한다 · 조회·계산 버튼은 카드에 없다", () => {
    const patches: Partial<AssetForm>[] = [];
    show({}, (p) => patches.push(p));
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "197983501" } });
    expect(patches).toContainEqual({ mixedPhdProvisoHousingPrice: "197983501" });
    const card = screen.getByTestId("mixed-phd-same-sum-notice").parentElement!;
    expect(card.querySelector('[data-field="mixedPhdProvisoHousingPrice"]')).not.toBeNull();
    expect(card.querySelectorAll("button")).toHaveLength(0);
  });
  it("값을 넣어도 칸이 남는다 / 최초공시 가격과 같을 때만 확인 안내", () => {
    show({ mixedPhdProvisoHousingPrice: "197983501" });
    expect(screen.getByLabelText(LABEL)).toBeTruthy();
    expect(screen.queryByTestId("mixed-phd-direct-same-as-first")).toBeNull();
    cleanup();
    show({ mixedPhdProvisoHousingPrice: "200000000" });
    expect(screen.getByTestId("mixed-phd-direct-same-as-first").textContent).toContain("전기 합계와 취득당시 합계가 같을 때만");
    expect(screen.queryByTestId("mixed-phd-direct-above-first")).toBeNull();
    cleanup();
    show({ mixedPhdProvisoHousingPrice: "200000001" });
    expect(screen.queryByTestId("mixed-phd-direct-same-as-first")).toBeNull();
    expect(screen.getByTestId("mixed-phd-direct-above-first").textContent).toContain("전기 합계가 취득당시 합계보다 클 때만");
  });
  it("부담부증여 합계 카드 — 준용 가액 칸을 읽고, 비면 그 칸 이름으로 알린다", () => {
    const panel = (over: Record<string, unknown>) =>
      render(
        <BurdenedGiftMixedUsePanel
          asset={
            {
              ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2005-04-09", isMixedUseHouse: true, ...INHERIT,
              transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
              residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
              mixedAcqLandPricePerSqm: "1400000", mixedAcqCommercialBuildingPrice: "50000000",
              usePreHousingDisclosure: true, phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
              phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000",
              ...over,
            } as unknown as AssetForm
          }
          transferDate={TD}
        />,
      );
    panel({ mixedPhdProvisoHousingPrice: "197983501" });
    // 197,983,501 + 상가 부수토지 1.4억 + 상가건물 5천만
    expect(screen.getByTestId("bg-mixed-std-total-acq").textContent).toBe("387,983,501");
    cleanup();
    panel({ mixedAcqHousingPrice: "180000000" });
    expect(screen.getByTestId("bg-mixed-valuation-missing").textContent).toContain(LABEL);
  });
  it.each<[string, Record<string, unknown>]>([
    ["매매", { acquisitionCause: "purchase", useEstimatedAcquisition: true }],
    ["2005.4.30. 이후 상속", { acquisitionDate: "2005-06-01", inheritanceStartDate: "2005-06-01", phdFirstDisclosureDate: "2006-04-28" }],
    ["합계가 다름", { phdBuildingStdPriceAtFirst: "50000000" }],
  ])("%s → 칸이 없다(남은 값이 있어도)", (_n, over) => {
    show({ mixedPhdProvisoHousingPrice: "197983501", ...over });
    expect(screen.queryByLabelText(LABEL)).toBeNull();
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
