/** 증축 증가분 leaf — 면적식(min 토지)·보유요건 연혁(2012-06-29 전 3년)·양도차익 몫 절사. */
import { describe, it, expect } from "vitest";
import { houseExtensionAddedLandArea, houseExtensionLandGain, houseExtensionLandHeldTooShort, houseExtensionSplitAreaM2 } from "@/lib/tax-engine/house-extension-land";

const D = (s: string) => new Date(s);
const base = { zone: "metropolitan_residential" as const, transferDate: D("2026-02-16") };

describe("houseExtensionAddedLandArea", () => {
  it("토지가 증축 후 한도보다 작으면 실제 토지까지만 늘어난다 — min(250, 300) − min(250, 180) = 70", () => {
    expect(houseExtensionAddedLandArea({ ...base, landAreaM2: 250, footprintM2: 100, preExtensionFootprintM2: 60 })).toEqual({ addedArea: 70, withinLimitArea: 250 });
  });
  it("토지가 증축 전 한도 이내면 늘어난 부수토지가 없다(null)", () => {
    expect(houseExtensionAddedLandArea({ ...base, landAreaM2: 150, footprintM2: 100, preExtensionFootprintM2: 60 })).toBeNull();
  });
  it("배율 초과가 남아도 한도 내 면적만 센다 — 토지 500: min(500,300) − min(500,180) = 120", () => {
    expect(houseExtensionAddedLandArea({ ...base, landAreaM2: 500, footprintM2: 100, preExtensionFootprintM2: 60 })).toEqual({ addedArea: 120, withinLimitArea: 300 });
  });
  it("소재지 구분이 없으면 판정하지 않는다(null — ⑧·⑫가 막는다)", () => {
    expect(houseExtensionAddedLandArea({ ...base, zone: undefined, landAreaM2: 300, footprintM2: 100, preExtensionFootprintM2: 60 })).toBeNull();
  });
});

describe("houseExtensionLandHeldTooShort — 양도일 연혁", () => {
  it("2012-06-28 양도는 3년 요건 — 2년 5개월은 미달", () => {
    expect(houseExtensionLandHeldTooShort(D("2010-01-01"), D("2012-06-28"))).toBe(true);
  });
  it("2012-06-29 양도부터 2년 요건 — 2년 5개월은 충족", () => {
    expect(houseExtensionLandHeldTooShort(D("2010-01-01"), D("2012-06-29"))).toBe(false);
  });
  it("현행 2년 경계 — 1년 11개월 미달 · 2년 충족(초일 산입)", () => {
    expect(houseExtensionLandHeldTooShort(D("2024-03-17"), D("2026-02-16"))).toBe(true);
    expect(houseExtensionLandHeldTooShort(D("2024-02-17"), D("2026-02-16"))).toBe(false);
  });
});

describe("houseExtensionLandGain · houseExtensionSplitAreaM2", () => {
  it("몫은 면적 정수비로 나누고 원 미만 절사 — 100,000,001 × 70/250 = 28,000,000", () => {
    expect(houseExtensionLandGain(100_000_001, { addedArea: 70, withinLimitArea: 250 })).toBe(28_000_000);
  });
  it("분리 경로용 면적은 보유요건 미달일 때만 — 충족이면 0", () => {
    const p = { ...base, landAreaM2: 300, footprintM2: 100 };
    expect(houseExtensionSplitAreaM2({ ...p, extension: { extensionDate: D("2025-06-01"), preExtensionFootprintArea: 60 } })).toBe(120);
    expect(houseExtensionSplitAreaM2({ ...p, extension: { extensionDate: D("2023-06-01"), preExtensionFootprintArea: 60 } })).toBe(0);
  });
});
