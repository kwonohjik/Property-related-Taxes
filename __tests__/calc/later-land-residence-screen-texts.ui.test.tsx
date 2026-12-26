/**
 * @vitest-environment jsdom
 *
 * ⑤⑦ 주택보다 나중에 조정대상지역에서 취득한 부수토지 — 화면 문구가 원인(보유요건 · 거주요건)을 가려 말한다.
 * 설계: docs/00-pm/later-land-residence-requirement.plan.md §3-5
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { LandExclusionExemptBasisCard } from "@/components/calc/results/shared/LandExclusionExemptBasisCard";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);

const D = (s: string) => new Date(s);

/** 건물 2010-03-01 · 토지 2020-03-01(마포 = 조정) · 거주는 토지 취득 전에 끝남 */
function mixed(over: Partial<MixedUseAssetInput> = {}): MixedUseAssetInput {
  return {
    isMixedUseHouse: true,
    residentialFloorArea: 150,
    nonResidentialFloorArea: 100,
    buildingFootprintArea: 100,
    totalLandArea: 200,
    landAcquisitionDate: D("2020-03-01"),
    buildingAcquisitionDate: D("2010-03-01"),
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 2_000_000 },
    acquisitionStandardPrice: {
      housingPrice: 350_000_000,
      commercialBuildingPrice: 80_000_000,
      landPricePerSqm: 1_500_000,
      landPricePerSqmAtBuildingAcq: 1_400_000,
    },
    residencePeriodYears: 3,
    landHoldingResidencePeriodYears: 0,
    landWasRegulatedAtAcquisition: true,
    isMetropolitanArea: true,
    zoneType: "residential",
    isOneHouseExempt: true,
    ...over,
  };
}

describe("⑦ 겸용 결과 — 거주요건 미달 토지분", () => {
  const b = calc(1_000_000_000, D("2024-06-01"), mixed(), makeMockRates());

  it("엔진 — 나중 취득 토지분 과세 · 원인은 거주", () => {
    expect(b.housingPart.laterLandExemptExcluded).toBe(true);
    expect(b.housingPart.laterLandExclusionCause).toBe("residence");
    expect(b.commercialPart.longTermDeductionAmount).toBeGreaterThan(0);
  });

  it("화면 — 배너·주택분·상가분이 거주요건을 말하고 보유요건 미달이라 하지 않는다", () => {
    const t = render(<MixedUseResultCard breakdown={b} />).container.textContent ?? "";
    expect(t).toContain("적용 (12억 이하 비과세 — 나중에 취득한 부수토지분은 거주요건 미달로 과세)");
    expect(t).toContain("주택보다 나중에 조정대상지역에서 취득해 토지 보유기간 중 거주기간이 거주요건");
    expect(t).toContain("주택보다 나중에 조정대상지역에서 취득해 거주요건(같은 영 §154①)에 못 미치므로");
    expect(t).not.toContain("보유기간이 보유요건");
    expect(t).not.toContain("보유요건 미달로 과세");
    expect(t).not.toContain("장특 0");
  });
});

describe("⑦ 비과세 근거 카드 — 원인별 문장", () => {
  const card = (laterLandCause?: "residence") =>
    render(<LandExclusionExemptBasisCard result={{ housingLandExemptExclusion: { excessLand: false, laterLand: true, laterLandCause }, exemptReason: "1세대1주택 비과세" }} />).container.textContent ?? "";

  it("거주 원인", () => {
    const t = card("residence");
    expect(t).toContain("조정대상지역에서 취득해 토지 보유기간 중 거주요건을 채우지 못한 부수토지분");
    expect(t).not.toContain("보유기간 요건");
  });

  it("보유 원인 — 종전 문장 그대로", () => {
    expect(card()).toContain("주택을 취득한 뒤 취득해 보유기간 요건을 채우지 못한 부수토지분");
  });
});

const GUIDE = "later-land-residence-guide";
const MAPO = { regionCode: "1144010100", addressJibun: "서울특별시 마포구 아현동 1-1" };
const CHUNCHEON = { regionCode: "5111010100", addressJibun: "강원특별자치도 춘천시 봉의동 1-1" };

const house = (o: Partial<AssetForm> = {}) =>
  ({
    ...makeDefaultAsset(1),
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2010-03-01",
    hasSeperateLandAcquisitionDate: true,
    landAcquisitionDate: "2020-03-01",
    ...MAPO,
    ...o,
  }) as AssetForm;
const card = (o: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(2), assetKind: "land", landNature: "appurtenant", acquisitionCause: "purchase", acquisitionDate: "2019-03-15", ...o }) as AssetForm;

function renderStep(assets: AssetForm[], over: Partial<TransferFormData> = {}) {
  const form: TransferFormData = {
    ...createDefaultTransferFormData(),
    transferDate: "2026-02-16",
    isOneHousehold: true,
    householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets,
    ...over,
  };
  render(<Step4 form={form} onChange={() => {}} />);
  return screen.queryByTestId(GUIDE);
}

describe("⑤ Step4 안내 — 토지 취득일이 조정대상지역일 때만", () => {
  it("분리취득 주택: 안내가 보인다", () => {
    const g = renderStep([house()]);
    expect(g?.textContent).toContain("토지 보유기간 중 2년 거주해야 토지분도 비과세");
    expect(g?.textContent).toContain("확인 필요");
    expect(g?.textContent).not.toMatch(/유리|불리|절감|절세/);
  });

  it("따로 입력한 부수토지 카드: 주택 소재지로 판정해 안내가 보인다", () => {
    expect(renderStep([house({ hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" }), card()])).not.toBeNull();
  });

  it.each([
    ["비조정 소재지", [house(CHUNCHEON)]],
    ["2017.8.3 전 취득 토지", [house({ landAcquisitionDate: "2017-08-02" })]],
    ["토지를 먼저 취득", [house({ landAcquisitionDate: "2008-03-01" })]],
    ["같은 날 취득", [house({ hasSeperateLandAcquisitionDate: false, landAcquisitionDate: "" })]],
  ])("%s: 안내 없음", (_label, assets) => {
    expect(renderStep(assets as AssetForm[])).toBeNull();
  });

  it("1세대가 아니면 안내 없음", () => {
    expect(renderStep([house()], { isOneHousehold: false })).toBeNull();
  });
});
