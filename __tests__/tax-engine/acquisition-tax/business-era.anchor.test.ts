/** 사업용 감면 3종 시점 게이트(단일 소스 `acquisition-business-era.ts`) 경계 anchor — 계획 §2·D-9 */
import { describe, it, expect } from "vitest";
import { bought, built, kc, su, fr, SGG } from "./business-fixtures";
import {
  factoryMinTaxApplies, periodEndIso, resolveFactoryRelocRange, resolveKnowledgeCenterRegime, resolveStartupFounded, startupPeriodEnd,
} from "../../../lib/tax-engine/acquisition-business-era";

describe("§58의2 era", () => {
  it("취득일 구간별 감면율 — 2017 ①②50% · 2018~2022 ①35%②50% · 2023~ ②35%", () => {
    expect(resolveKnowledgeCenterRegime("2017-12-31")).toMatchObject({ founderRate: 0.5, firstBuyerRate: 0.5 });
    expect(resolveKnowledgeCenterRegime("2018-01-01")).toMatchObject({ founderRate: 0.35, firstBuyerRate: 0.5 });
    expect(resolveKnowledgeCenterRegime("2022-12-31").firstBuyerRate).toBe(0.5);
    expect(resolveKnowledgeCenterRegime("2023-01-01").firstBuyerRate).toBe(0.35);
  });
  it("시작 2017.1.1. · 일몰 2028.12.31. · 수도권 구간 2026.1.1.", () => {
    expect(resolveKnowledgeCenterRegime("2016-12-31").outOfRange).toBe("before_start");
    expect(resolveKnowledgeCenterRegime("2017-01-01").outOfRange).toBeUndefined();
    expect(resolveKnowledgeCenterRegime("2028-12-31").outOfRange).toBeUndefined();
    expect(resolveKnowledgeCenterRegime("2029-01-01").outOfRange).toBe("sunset");
    expect(resolveKnowledgeCenterRegime("2025-12-31").capitalTierApplies).toBe(false);
    expect(resolveKnowledgeCenterRegime("2026-01-01").capitalTierApplies).toBe(true);
  });
  it("엔진 — 2017 취득 ① 50% · 2016-12-31 · 2029-01-01 불성립", () => {
    const at = (d: string) => built(1_000_000_000, { ...kc({ knowledgeCenterRegionCode: SGG.nonCapital }), usageApprovalDate: d }).knowledgeCenterDetail;
    expect(at("2017-06-01")?.reductionRate).toBe(0.5);
    expect(at("2016-12-31")?.isEligible).toBe(false);
    expect(at("2028-12-31")?.isEligible).toBe(true);
    expect(at("2029-01-01")?.isEligible).toBe(false);
  });
  it("② 2022-12-31 50% · 2023-01-01 35% (엔진)", () => {
    const at = (d: string) => bought("building", 200_000_000, {
      acquiredBy: "individual", isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true, knowledgeCenterSme: true,
      knowledgeCenterBusinessFacility: true, balancePaymentDate: d, registrationDate: d,
    }).knowledgeCenterDetail?.reductionRate;
    expect(at("2022-12-31")).toBe(0.5);
    expect(at("2023-01-01")).toBe(0.35);
  });
});

describe("§58의3 era (창업일 게이트 · 4년/5년 기간)", () => {
  it("창업일 2021-01-01~2029-12-31만", () => {
    expect(resolveStartupFounded("2020-12-31")).toBe("before_start");
    expect(resolveStartupFounded("2021-01-01")).toBeUndefined();
    expect(resolveStartupFounded("2026-12-31")).toBeUndefined();
    expect(resolveStartupFounded("2029-12-31")).toBeUndefined();
    expect(resolveStartupFounded("2030-01-01")).toBe("sunset");
  });
  it("기간 만료일 — 창업일 2022-03-01: 4년 2026-03-01 · 청년 5년 2027-03-01 (초일 불산입)", () => {
    expect(startupPeriodEnd("2022-03-01", false)).toBe("2026-03-01");
    expect(startupPeriodEnd("2022-03-01", true)).toBe("2027-03-01");
    expect(startupPeriodEnd("2020-02-29", false)).toBe("2024-02-29");
  });
  it("엔진 — 청년 5년 만료일 당일 성립 · 다음날 불성립", () => {
    expect(built(1_000_000_000, { ...su(), usageApprovalDate: "2027-03-01" }).startupDetail?.isEligible).toBe(true);
    expect(built(1_000_000_000, { ...su(), usageApprovalDate: "2027-03-02" }).startupDetail?.isEligible).toBe(false);
  });
});

describe("§80 era", () => {
  it("취득일 2022-01-01~2027-12-31 · 최소납부는 2019.1.1.부터(§80 전용 상수)", () => {
    expect(resolveFactoryRelocRange("2021-12-31")).toBe("before_start");
    expect(resolveFactoryRelocRange("2022-01-01")).toBeUndefined();
    expect(resolveFactoryRelocRange("2027-12-31")).toBeUndefined();
    expect(resolveFactoryRelocRange("2028-01-01")).toBe("sunset");
    expect(factoryMinTaxApplies("2018-12-31")).toBe(false);
    expect(factoryMinTaxApplies("2019-01-01")).toBe(true);
  });
  it("엔진 — 2021-12-31 · 2028-01-01 불성립", () => {
    // 날짜 요건이 취득일과 겹치지 않게 사업 시작·조업 중단·철거·착공을 취득일과 같은 날로(조업 중단은 철거 뒤일 수 없다 — AF-07), 4호는 정당한 사유로 면제
    const at = (d: string) => bought("land", 500_000_000, {
      ...fr({ factoryRelocNewBusinessStartDate: d, factoryRelocOldOperationStopDate: d, factoryRelocOldClosedDate: d, factoryRelocConstructionStartDate: d, factoryRelocJustCause: true }),
      balancePaymentDate: d, registrationDate: d,
    }).factoryRelocDetail?.isEligible;
    expect(at("2022-01-01")).toBe(true);
    expect(at("2021-12-31")).toBe(false);
    expect(at("2027-12-31")).toBe(true);
    expect(at("2028-01-01")).toBe(false);
  });
  it("periodEndIso — 말일 기산 6개월 (4.30 → 10.31)", () => {
    expect(periodEndIso("2026-04-30", 6)).toBe("2026-10-31");
  });
});
