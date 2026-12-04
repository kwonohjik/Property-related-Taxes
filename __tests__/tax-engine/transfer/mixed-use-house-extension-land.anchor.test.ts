/**
 * anchor — 겸용주택 주택 부분 증축(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §11 · Q-10 a · Q-11 a).
 *
 * 늘어난 한도 내 주택부수토지가 증축일부터 보유요건(「소득세법 시행령」 제154조 제1항) 미만이면 그 몫은 비과세에서 빠져 전액 과세된다
 * (국세청 재일46014-2028 · 재일46014-1298). 면적 leaf는 2028 질의서 숫자(157㎡ × 118.68 ÷ 303.60 = 61.37㎡)를 그대로 재현한다.
 */
import { describe, it, expect } from "vitest";
import { mixedUseExtensionAddedLandArea } from "@/lib/tax-engine/house-extension-land";
import { calcMixedUseTransferTaxIdN as calc } from "../_helpers/mixed-use-identity-std";
import { makeMockRates } from "../_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const rates = makeMockRates();

describe("면적 leaf — mixedUseExtensionAddedLandArea", () => {
  // 재일46014-2028: 대지 157㎡ · 주택 118.68㎡ → 증축 49.92㎡(168.60㎡) · 주택 외 135㎡(근린 126.84 + 그 밖 8.16) · 층만 올림
  const base = {
    totalLandArea: 157,
    buildingFootprintArea: 100,
    residentialFloorArea: 168.6,
    nonResidentialFloorArea: 135,
    residentialLandArea: 87.19, // round2(157 × 168.6 ÷ 303.6)
    residentialFootprintArea: 55.53, // round2(100 × 168.6 ÷ 303.6)
    preExtensionResidentialFloorArea: 118.68,
    preExtensionFootprintArea: 100,
    multiplier: 3,
  };

  it("단서(주택 부분만 주택) — 기존 주택분 61.37㎡(2028 질의 산식), 늘어난 몫 25.82㎡", () => {
    expect(mixedUseExtensionAddedLandArea({ ...base, wholeBuildingDeemedHouse: false })).toEqual({ addedArea: 25.82, withinLimitArea: 87.19 });
  });

  it("증축으로 건물 전부가 주택이 됨(1298 · Q-11 a) — 토지 157㎡ 중 기존 주택분 61.37㎡를 뺀 95.63㎡", () => {
    expect(mixedUseExtensionAddedLandArea({ ...base, wholeBuildingDeemedHouse: true })).toEqual({ addedArea: 95.63, withinLimitArea: 157 });
  });

  it("증축 전에도 주택 연면적이 컸고 지금 본문 — 단독주택과 같은 정착면적 × 배율 축", () => {
    const r = mixedUseExtensionAddedLandArea({
      ...base,
      totalLandArea: 300,
      preExtensionResidentialFloorArea: 150,
      preExtensionFootprintArea: 80,
      wholeBuildingDeemedHouse: true,
    });
    expect(r).toEqual({ addedArea: 60, withinLimitArea: 300 }); // min(300, 100×3) − min(300, 80×3)
  });

  it("주택부수토지 수동 지정 — 기존 주택분은 그 값 × 증축 전 ÷ 현재 주택 연면적", () => {
    const r = mixedUseExtensionAddedLandArea({ ...base, residentialLandArea: 80, residentialLandAreaOverride: 80, wholeBuildingDeemedHouse: false });
    expect(r).toEqual({ addedArea: 23.69, withinLimitArea: 80 }); // 80 − round2(80 × 118.68 ÷ 168.6) = 80 − 56.31
  });

  it("주택 연면적이 늘지 않았으면 null", () => {
    expect(mixedUseExtensionAddedLandArea({ ...base, preExtensionResidentialFloorArea: 168.6, wholeBuildingDeemedHouse: false })).toBeNull();
  });
});

// 건물·토지 2015-01-01 취득 · 2024-06-01 양도 · 주택 150㎡ > 상가 100㎡ · 정착 100㎡ · 토지 200㎡ · 수도권 주거(3배)
function asset(over: Partial<MixedUseAssetInput> = {}): MixedUseAssetInput {
  return {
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
  };
}
const TD = D("2024-06-01");
const ext = (over: Partial<NonNullable<MixedUseAssetInput["houseExtension"]>> = {}) => ({
  houseExtension: { extensionDate: D("2023-10-01"), preExtensionResidentialFloorArea: 90, preExtensionFootprintArea: 100, ...over },
});

describe("10억 · 증축 후 8개월 · 주택 90→150㎡로 건물 전부가 주택이 됨(Q-11 a)", () => {
  const before = calc(1_000_000_000, TD, asset(), rates);
  const b = calc(1_000_000_000, TD, asset(ext()), rates);
  const hp = b.housingPart;
  const cp = b.commercialPart;

  it("증축 입력 없으면 전액 비과세(종전 — 늘어난 토지까지 비과세)", () => {
    expect(before.housingPart.proratedTaxableGain).toBe(0);
    expect(before.commercialPart.incomeAmount).toBe(0);
    expect(before.total.determinedTax).toBe(0);
  });

  it("늘어난 면적 128㎡ = 토지 200㎡ − 기존 주택분 72㎡(200 × 90 ÷ 250)", () => {
    expect(hp.extensionLandPart).toMatchObject({ addedArea: 128, withinLimitArea: 200 });
  });

  it("주택분 — 토지 양도차익 × 128 ÷ 200 만 과세(건물·나머지 토지 비과세)", () => {
    const g = Math.floor((hp.landTransferGain * 128) / 200);
    expect(g).toBe(78_077_305); // 121,995,790 × 128 ÷ 200 = 78,077,305.6
    expect(hp.extensionLandPart?.gain).toBe(g);
    expect(hp.proratedTaxableGain).toBe(g);
    expect(hp.isExempt).toBe(true);
  });

  it("상가로 보던 부분의 토지도 같은 비율 몫 과세 · 장특은 상가 토지 종전 공제율(표1 9년 18%)", () => {
    const g = Math.floor((cp.landTransferGain * 128) / 200);
    expect(cp.extensionLandGain).toBe(g);
    expect(cp.longTermDeductionRate).toBe(0.18);
    expect(cp.longTermDeductionAmount).toBe(Math.floor(g * 0.18));
    expect(cp.incomeAmount).toBe(g - Math.floor(g * 0.18));
  });

  it("세액이 생기고 확인 필요 고지가 붙는다", () => {
    expect(b.total.determinedTax).toBe(9_130_537); // mock 세율 — 종전 0
    expect(b.warnings?.some((w) => w.includes("주택 부분 증축으로 늘어난 주택부수토지 128.00㎡") && w.includes("확인 필요"))).toBe(true);
  });
});

describe("보유요건 충족(증축 후 3년) · 수용 단서 — 종전과 같다", () => {
  it("증축 2021-06-01 → 제외 없음", () => {
    const b = calc(1_000_000_000, TD, asset(ext({ extensionDate: D("2021-06-01") })), rates);
    expect(b.housingPart.extensionLandPart).toBeUndefined();
    expect(b.housingPart.proratedTaxableGain).toBe(0);
  });
});

describe("15억 · 건물 전체로 고가(L-10) · 주택분 9.87억 ≤ 12억 — 안분 0이어도 증축분은 과세", () => {
  const b = calc(1_500_000_000, TD, asset(ext({ preExtensionResidentialFloorArea: 120 })), rates);
  it("주택분 과세 양도차익 = 증축분 37,030,736(185,153,684 × 24 ÷ 120)뿐", () => {
    expect(b.housingPart.extensionLandPart).toEqual({ addedArea: 24, withinLimitArea: 120, gain: 37_030_736 });
    expect(b.housingPart.proratedTaxableGain).toBe(37_030_736);
  });
});

describe("20억 고가 · 단서(주택 부분만) · 주택 120→150㎡ 수직 증축", () => {
  const b = calc(2_000_000_000, TD, asset(ext({ preExtensionResidentialFloorArea: 120 })), rates);
  const plain = calc(2_000_000_000, TD, asset(), rates);
  const hp = b.housingPart;

  it("늘어난 면적 24㎡ = 주택부수토지 120㎡ − 200 × 120 ÷ 250(96㎡)", () => {
    expect(hp.extensionLandPart).toMatchObject({ addedArea: 24, withinLimitArea: 120 });
  });

  it("증축분은 안분 없이 전액, 나머지는 12억 초과 안분 — 과세 양도차익이 그 차만큼 는다", () => {
    const g = Math.floor((hp.landTransferGain * 24) / 120);
    expect(hp.extensionLandPart?.gain).toBe(g);
    const ratio = (plain.housingPart.highValueBase! - 1_200_000_000) / plain.housingPart.highValueBase!;
    expect(hp.proratedTaxableGain).toBe(g + Math.floor((hp.landTransferGain - g) * ratio) + Math.floor(hp.buildingTransferGain * ratio));
    expect(hp.proratedTaxableGain).toBe(90_815_821); // 49,662,316 + 17,481,135 + 23,672,370
    expect(plain.housingPart.proratedTaxableGain).toBe(45_523_788);
  });
});
