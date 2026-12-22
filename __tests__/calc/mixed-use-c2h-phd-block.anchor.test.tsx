/**
 * anchor — 상가 → 주택 용도변경 겸용주택에는 §164⑦ 3-시점 환산(PHD)을 쓰지 않는다(`mixedPhdBlockedByCommercialToHouse`).
 *
 * §164⑦은 개별주택가격 「공시되기 전에 취득한 주택」에만 적용되고, 취득시 기준시가는 취득일 현재 용도로 판정한다
 * (재일46014-2396). 종전에는 ⑤ 토글이 늘 열려 있고 ⑧·⑫가 막지 않아, 엔진이 방향을 보지 않고 최초공시 < 용도변경이면
 * Case A(건물 전체 주택) 모델로 계산했다 — 같은 입력 실측: PHD 끔 240,539,738 / 켬 215,544,927 · 302,871,519.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MixedUseLegacyStdPrice } from "@/components/calc/transfer/mixed-use/MixedUseLegacyStdPrice";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildMixedUsePayload } from "@/lib/calc/transfer-tax-api-mixed-use";
import { mixedUseAssetSchema } from "@/lib/api/transfer-tax-schema-mixed-use";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);

/** 자산 단계 ⑧을 통과하는 겸용 환산 + 용도변경 + PHD 입력(2026-12-22 probe와 같은 값) */
function asset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    assetKind: "housing",
    isMixedUseHouse: true,
    acquisitionCause: "purchase",
    acquisitionDate: "2003-05-01",
    landAcquisitionDate: "2003-05-01",
    useEstimatedAcquisition: true,
    residentialFloorArea: "120",
    nonResidentialFloorArea: "80",
    mixedUseTotalLandArea: "300",
    buildingFootprintArea: "100",
    usePreHousingDisclosure: true,
    hasPartialUsageChange: true,
    partialChangeDirection: "commercial_to_house",
    partialChangeDate: "2015-06-01",
    phdFirstDisclosureDate: "2006-04-28",
    phdFirstDisclosureHousingPrice: "300,000,000",
    phdLandPricePerSqmAtAcq: "1,000,000",
    phdBuildingStdPriceAtAcq: "100,000,000",
    phdLandPricePerSqmAtFirst: "1,200,000",
    phdBuildingStdPriceAtFirst: "120,000,000",
    phdLandPricePerSqmAtTransfer: "2,000,000",
    phdBuildingStdPriceAtTransfer: "150,000,000",
    mixedTransferHousingPrice: "800,000,000",
    mixedAcqCommercialBuildingPrice: "40,000,000",
    mixedAcqLandPricePerSqm: "1,000,000",
    mixedTransferCommercialBuildingPrice: "60,000,000",
    mixedTransferLandPricePerSqm: "2,000,000",
    phdCommercialBuildingStdPriceAtAcq: "40,000,000",
    phdCommercialBuildingStdPriceAtFirst: "48,000,000",
    mixedZoneType: "residential",
    mixedCommercialBaseArea: "100",
    mixedCommercialLocalStdPrice: "100000000",
    actualSalePrice: "2,000,000,000",
    addressJibun: "서울특별시 테스트구 1",
    regionCode: "1168010100",
    ...over,
  } as AssetForm;
}

function form(a: AssetForm): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2026-01-27",
    filingDate: "2026-03-31",
    contractTotalPrice: "2,000,000,000",
    assets: [a],
  } as unknown as TransferFormData;
}

const H2C = { partialChangeDirection: "house_to_commercial" } as const;

describe("⑤ PHD 토글 — 상가 → 주택이면 켜는 쪽만 막는다", () => {
  const toggle = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-field="usePreHousingDisclosure"]');
  const props = { onChange: () => {}, transferDate: "2026-01-27", useEstimatedAcquisition: true } as const;

  it("C2H-1 꺼져 있으면 비활성 · 켜져 있으면 끌 수 있다 · 주택 → 상가는 막지 않는다", () => {
    const off = render(<MixedUseLegacyStdPrice asset={asset({ usePreHousingDisclosure: false })} {...props} />);
    expect(toggle(off.container)?.getAttribute("data-disabled")).toBe("true");
    cleanup();
    const on = render(<MixedUseLegacyStdPrice asset={asset()} {...props} />);
    expect(toggle(on.container)).not.toBeNull();
    expect(toggle(on.container)?.getAttribute("data-disabled")).toBeNull();
    cleanup();
    const h2c = render(<MixedUseLegacyStdPrice asset={asset({ ...H2C, usePreHousingDisclosure: false })} {...props} />);
    expect(toggle(h2c.container)).not.toBeNull();
    expect(toggle(h2c.container)?.getAttribute("data-disabled")).toBeNull();
  });
});

describe("⑧ 자산 단계 — 상가 → 주택 + PHD를 막는다", () => {
  const phdIssue = (a: AssetForm) => collectStepIssues(0, form(a)).find((i) => i.field === "usePreHousingDisclosure");

  it("C2H-2 상가 → 주택 + PHD → 오류(「취득 당시 개별주택가격 미공시」를 끄세요)", () => {
    expect(phdIssue(asset())?.message).toMatch(/상가 → 주택 용도변경.*끄세요/);
  });

  it("C2H-3 대조군 — 주택 → 상가 + PHD · 상가 → 주택 + PHD 끔은 이 오류가 없다", () => {
    expect(phdIssue(asset(H2C))).toBeUndefined();
    expect(phdIssue(asset({ usePreHousingDisclosure: false }))).toBeUndefined();
  });
});

describe("⑫ API 스키마 — 같은 조건을 거부한다", () => {
  const zodIssue = (a: AssetForm) => {
    const r = mixedUseAssetSchema.safeParse(buildMixedUsePayload(a, form(a)));
    return r.success ? undefined : r.error.issues.find((i) => i.path.join(".") === "usePreHousingDisclosure");
  };

  it("C2H-4 상가 → 주택 + PHD → usePreHousingDisclosure 거부 · 주택 → 상가는 통과", () => {
    expect(zodIssue(asset())?.message).toMatch(/상가 → 주택 용도변경/);
    expect(zodIssue(asset(H2C))).toBeUndefined();
  });
});
