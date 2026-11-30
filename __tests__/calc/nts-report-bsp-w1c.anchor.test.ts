/**
 * 묶음 C(국세청 계산서 어댑터) Pre-Do anchor — 리뷰 2026-11-30 F-21 · F-23 · F-40 · F-41.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * ── F-21 `lib/calc/nts-report-adapter.ts` `fillBody` — 합계가 엔진 원값(`b.standardPrice`)을 더한다
 *    F-27 은 행 ⑩ 만 환산 **전** 값(⑧ × ⑨)으로 바꿨다. 취득 ≤2000 **단독** 경로의 원값은
 *    산정기준율을 이미 곱한 값이라 같은 서식 안에서 행 ⑩ 93,366,000 ↔ Ⅲ 합계·⑪ 92,152,242,
 *    Ⅵ 총합계 212,152,242(환산 후 건물 + 2001 기준 토지 = 혼합값)가 된다.
 *    「기준시가 서식.pdf」 작성요령(p.85) Ⅵ-1 「⑪의 금액은 Ⅲ번, Ⅳ번 항목의 기준시가 합계액을
 *    전부 합한 것과 일치」 · ※-2 「2001.1.1현재 기준시가는 … Ⅵ번 ⑪항목의 건물 기준시가 금액과 일치」.
 *
 * ── F-23 §164⑧ 동일조정기간 양도 — 양도 breakdown 은 취득값에서 **파생**(sameAdjustmentPeriodDerived)
 *    이라 ⑧ 이 없고, 양도당시 공시지가 칸은 화면에서 숨겨져 ④⑤ = 0 이다. 그런데도 어댑터가
 *    양도당시 계산서를 그려 총합계에서 토지가액이 통째로 빠진다.
 *    계획서 building-std-price-nts-report.plan.md §7 「동일연도 §164⑧ | 본 양식 비대상(기존 결과 카드 유지)」
 *    ⇒ 파생 양도 breakdown 으로는 양도당시 계산서를 만들지 않는다(취득당시 계산서는 그대로).
 *
 * ── F-40 Ⅲ·Ⅳ 합계 면적·Ⅱ 연면적이 float 합(10.1 + 20.2 = 30.299999999999997)을 그대로 싣는다.
 *    엔진의 면적 합 규약(`round2`, building-standard-price-helpers.ts 안분 합)과 맞춘다.
 *
 * ── F-41 Ⅱ 기본현황이 구조·구조지수·내용연수·잔가율을 첫 주용도 부분 하나로만 채운다.
 *    「기준시가 서식.pdf」 작성요령(p.83) Ⅱ-3 「층별 구조가 틀린 경우에는 층별로 각각을 기재」 ·
 *    Ⅱ-7 「건물의 일부분이 구조가 달라 내용연수가 서로 다른 경우에는 각각의 내용연수 및 잔가율을 적용」.
 *
 * ⚠️ 수정 전에 실패한다 — 의도된 Pre-Do anchor 다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { buildNtsReportModel } from "@/lib/calc/nts-report-adapter";
import type { NtsReportContext } from "@/lib/calc/nts-report-adapter";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";

/** F-27 anchor 와 같은 시료 — rc · 용도1 · 327.6㎡ · 신축1985 · 취득1997 · 양도2024 */
const ACQ_PRE2001: BuildingStandardPriceInput = {
  taxType: "transfer",
  floorArea: 327.6,
  builtYear: 1985,
  acquisitionYear: 1997,
  transferYear: 2024,
  acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_200_000 },
  transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 1_200_000 },
};
const ACQ_CTX: NtsReportContext = {
  taxType: "transfer",
  builtYear: 1985,
  landAreaM2: 100,
  acquisition: { dateLabel: "1997년", landPricePerM2: 1_200_000, year: 1997, atTimeLandPricePerM2: 1_000_000 },
  transfer: { dateLabel: "2024년", landPricePerM2: 1_200_000, year: 2024 },
};

describe("F-21 취득 ≤2000 단독 — Ⅲ 합계·⑪·Ⅵ 총합계 = 환산 전 (작성요령 Ⅵ-1·※-2)", () => {
  const model = buildNtsReportModel(ACQ_CTX, calcBuildingStandardPrice(ACQ_PRE2001));
  const acq = model.instances.find((i) => i.markCell === "acq2000")!;

  it("Ⅲ 합계 = 행 ⑩ 의 합 = 93,366,000", () => {
    expect(acq.mainRows.map((r) => r.standardPrice)).toEqual([93_366_000]);
    expect(acq.mainTotal).toBe(93_366_000);
  });

  it("⑪ = Ⅲ + Ⅳ 합계 = ※(1) 2001.1.1 기준시가", () => {
    expect(acq.buildingTotal).toBe(acq.mainTotal + acq.ancillaryTotal);
    expect(acq.buildingTotal).toBe(acq.acqBase!.total2001);
    // Ⅵ 총합계(⑪ + ⑤) = 93,366,000 + 100 × 1,200,000 — 혼합값 212,152,242 아님
    expect(acq.buildingTotal + acq.landValue).toBe(213_366_000);
  });

  it("환산 후 값은 ※(3)·(5) 에만 남는다 (불변 가드)", () => {
    expect(acq.acqBase).toEqual({
      total2001: 93_366_000,
      rate: 0.987,
      converted: 92_152_242,
      landValue: 100_000_000,
      total: 192_152_242,
    });
  });

  it("양도당시 인스턴스는 그대로 (가드)", () => {
    const t = model.instances.find((i) => i.markCell === "transfer")!;
    expect(t.mainTotal).toBe(95_986_800);
    expect(t.buildingTotal).toBe(95_986_800);
  });
});

describe("F-23 §164⑧ 동일조정기간 양도 — 파생 양도값으로 양도당시 계산서를 만들지 않는다", () => {
  // 리뷰 실측 시료: 연면적 200 · 토지 100 · 신축 2005 · 취득·양도 2015 · rc · 용도1 · prev 산식
  const SAME_YEAR: BuildingStandardPriceInput = {
    taxType: "transfer",
    floorArea: 200,
    builtYear: 2005,
    acquisitionYear: 2015,
    transferYear: 2015,
    acquisition: { structureKey: "rc", usageNo: 1, landPricePerM2: 3_000_000 },
    transfer: { structureKey: "rc", usageNo: 1, landPricePerM2: 0 },
    holdingMonths: 6,
    sameYearFormula: "prev",
    prevLandPricePerM2: 2_500_000,
  };
  const CTX: NtsReportContext = {
    taxType: "transfer",
    builtYear: 2005,
    landAreaM2: 100,
    acquisition: { dateLabel: "2015년", landPricePerM2: 3_000_000, year: 2015 },
    transfer: { dateLabel: "2015년", landPricePerM2: 0, year: 2015 }, // 칸이 숨겨져 0
  };

  it("엔진은 양도값을 파생으로 표시한다 (전제 가드)", () => {
    const r = calcBuildingStandardPrice(SAME_YEAR);
    expect(r.transfer?.sameAdjustmentPeriodDerived).toBe(true);
    expect(r.transfer?.pricePerM2).toBeUndefined();
  });

  it("양도당시 인스턴스 없음 · 취득당시 인스턴스는 토지 포함으로 남는다", () => {
    const m = buildNtsReportModel(CTX, calcBuildingStandardPrice(SAME_YEAR));
    expect(m.instances.map((i) => i.markCell)).toEqual(["acq2001"]);
    const a = m.instances[0];
    expect(a.landValue).toBe(300_000_000);
    expect(a.buildingTotal).toBe(134_800_000);
  });
});

describe("F-40 Ⅲ·Ⅳ 합계 면적·Ⅱ 연면적 — float 잡음 없이", () => {
  it("10.1㎡ + 20.2㎡ = 30.3㎡", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 30.3,
      builtYear: 2000,
      valuationYear: 2023,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
      compositeParts: [
        { label: "지상1", structureKey: "rc", usageNo: 2, floorArea: 10.1 },
        { label: "지상2", structureKey: "rc", usageNo: 2, floorArea: 20.2 },
      ],
    });
    const inst = buildNtsReportModel(
      {
        taxType: "inheritance_gift",
        builtYear: 2000,
        landAreaM2: 50,
        valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
      },
      r,
    ).instances[0];
    expect(inst.mainTotalArea).toBe(30.3);
    expect(inst.totalFloorArea).toBe(30.3);
  });
});

describe("F-41 Ⅱ 구조·구조지수·내용연수·잔가율 — 구조가 다른 부분은 각각 (작성요령 Ⅱ-3·Ⅱ-7)", () => {
  it("철근콘크리트조 + 연와조 복합 → 두 구조 모두 Ⅱ 에 실린다", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 200,
      builtYear: 2000,
      valuationYear: 2023,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
      compositeParts: [
        { label: "지상1", structureKey: "rc", usageNo: 2, floorArea: 100 },
        { label: "지상2", structureKey: "brick", usageNo: 2, floorArea: 100 },
      ],
    });
    const inst = buildNtsReportModel(
      {
        taxType: "inheritance_gift",
        builtYear: 2000,
        landAreaM2: 100,
        valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
      },
      r,
    ).instances[0];
    const bds = r.compositeBreakdowns!;
    expect(inst.structureParts).toEqual(
      bds.map((b) => ({
        structureLabel: b.applyNotes?.structure,
        structureIndex: b.structureIndex,
        durableYears: b.durableYears,
        residualGroup: b.residualGroup,
        residualRate: b.residualRate,
      })),
    );
    expect(inst.structureParts.map((p) => p.residualGroup)).toEqual(["I", "II"]);
    expect(inst.structureParts.map((p) => p.durableYears)).toEqual([50, 40]);
  });

  it("구조가 같은 부분은 한 번만 (dedup)", () => {
    const r = calcBuildingStandardPrice({
      taxType: "inheritance_gift",
      floorArea: 200,
      builtYear: 2000,
      valuationYear: 2023,
      valuation: { structureKey: "rc", usageNo: 2, landPricePerM2: 2_500_000 },
      compositeParts: [
        { label: "지상1", structureKey: "rc", usageNo: 41, floorArea: 100 },
        { label: "지상2", structureKey: "rc", usageNo: 2, floorArea: 100 },
      ],
    });
    const inst = buildNtsReportModel(
      {
        taxType: "inheritance_gift",
        builtYear: 2000,
        landAreaM2: 100,
        valuation: { dateLabel: "2023년", landPricePerM2: 2_500_000, year: 2023 },
      },
      r,
    ).instances[0];
    expect(inst.structureParts).toHaveLength(1);
    expect(inst.structureParts[0].durableYears).toBe(50);
  });
});
