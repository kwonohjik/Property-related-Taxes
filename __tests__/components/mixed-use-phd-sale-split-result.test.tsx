/**
 * ⑦ 결과 — 겸용주택 × §164⑦ 3-시점 환산 × 양도가액 구분 기재 (계획서 `docs/00-pm/mixed-use-phd-sale-split.plan.md` §4.4)
 *
 * 입력은 route anchor(`__tests__/api/transfer.route.mixed-use-phd-sale-split.anchor.test.ts`)의 대현동 교재 사례와 같다.
 *  - 주택 환산 산식은 §164⑦ 파트별 식이어야 한다(「§97」·「기준시가」 라벨이면 사실과 다르다).
 *  - 별개 취득(파트 모델) 행은 「환산취득가액을 취득시 비율로 나눈」이 아니라 파트별 환산을 말해야 한다 — 비-PHD 새 안분에서도 같다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { makeMockRatesWithHouseEngine } from "../tax-engine/_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);

const ASSET: MixedUseAssetInput = {
  isMixedUseHouse: true,
  residentialFloorArea: 327.6,
  nonResidentialFloorArea: 283.06,
  buildingFootprintArea: 100,
  totalLandArea: 168.3,
  residentialLandAreaOverride: 90.2,
  commercialLandAreaOverride: 78.1,
  landAcquisitionDate: new Date("1992-01-01"),
  buildingAcquisitionDate: new Date("1997-09-12"),
  transferStandardPrice: { housingPrice: 872_000_000, commercialBuildingPrice: 143_511_420, landPricePerSqm: 6_216_000 },
  acquisitionStandardPrice: { housingPrice: 0, commercialBuildingPrice: 95_373_387, landPricePerSqm: 2_280_000 },
  usePreHousingDisclosure: true,
  preHousingDisclosure: {
    firstDisclosureDate: new Date("2005-04-30"),
    firstDisclosureHousingPrice: 465_000_000,
    landPricePerSqmAtAcquisition: 2_280_000,
    buildingStdPriceAtAcquisition: 122_786_445,
    landPricePerSqmAtFirstDisclosure: 1_650_000,
    buildingStdPriceAtFirstDisclosure: 132_678_000,
    transferHousingPrice: 872_000_000,
    landPricePerSqmAtTransfer: 6_216_000,
    buildingStdPriceAtTransfer: 174_938_400,
  },
  residencePeriodYears: 28,
  isMetropolitanArea: true,
  commercialBuildingBaseArea: 100,
  commercialBuildingLocalStdPrice: 100_000_000,
  zoneType: "semi_residential",
  isOneHouseExempt: true,
  separateAcquisition: { landMode: "estimated", buildingMode: "estimated" },
} as MixedUseAssetInput;

function run(extra: Partial<MixedUseAssetInput>) {
  return calcMixedUseTransferTax(2_300_000_000, new Date("2026-02-16"), { ...ASSET, ...extra }, makeMockRatesWithHouseEngine());
}

describe("⑦ 겸용 PHD + 구분 기재", () => {
  it("[R-PHD-1] 주택 환산 산식 = §164⑦ 파트별(환산 개별주택가격 토지분·건물분) — 값은 엔진 값 그대로", () => {
    const r = run({ landTransferPrice: 1_700_000_000, buildingTransferPrice: 600_000_000 });
    expect(r.saleSplit?.basis).toBe("declared");
    render(<MixedUseResultCard breakdown={r} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("시행령 §164⑦ 토지·건물 파트별 환산의 합: 주택토지 982,411,068");
    expect(text).toContain("취득시 환산 개별주택가격 토지분 339,706,295");
    expect(text).toContain("양도시 개별주택공시가격 토지분 664,629,410");
    expect(text).toContain("양도시 개별주택공시가격 건물분 207,370,590");
    // 상가분은 종전 §97 라벨 그대로
    expect(text).toContain("§97 토지·건물 파트별 환산의 합: 상가토지 717,588,932");
  });

  it("[R-PHD-2] 별개 취득 행 — 환산 파트는 「따로 환산한 값」(취득시 비율 분할 문구 없음)", () => {
    const r = run({ landTransferPrice: 1_700_000_000, buildingTransferPrice: 600_000_000 });
    render(<MixedUseResultCard breakdown={r} />);
    const rows = screen.getByTestId("mixed-sep-acq-housing-rows").textContent ?? "";
    expect(rows).toContain("주택 토지분 양도가액을 따로 환산한 값");
    expect(rows).not.toContain("취득시 토지분 : 건물분 기준시가 비율로 나눈");
  });

  it("[R-PHD-3] 구분 기재 없음(기준시가 안분) — 종전 §164⑦ 역산 산식과 분할 문구 그대로", () => {
    const r = run({});
    expect(r.saleSplit).toBeUndefined();
    render(<MixedUseResultCard breakdown={r} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("시행령 §164⑦ 역산 환산");
    expect(text).not.toContain("파트별 환산의 합");
    expect(screen.getByTestId("mixed-sep-acq-housing-rows").textContent).toContain("취득시 토지분 : 건물분 기준시가 비율로 나눈");
  });
});
