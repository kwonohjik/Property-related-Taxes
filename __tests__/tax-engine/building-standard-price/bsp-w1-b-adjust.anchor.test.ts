/**
 * 건물 기준시가 리뷰(2026-11-30) 묶음 B — 조정률 엔진 F-5 · F-6.
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 * F-5 — 구분 II 지능형건축물(14·15번)이 주거용 건물(아파트 포함)에도 붙었다.
 *   고시 원문 확인(2026-11-30):
 *   · 국세청 고시 제2025-39호 「건물 기준시가 계산방법」 제11조 조정률표 구분 II 적용범위(PDF 12쪽):
 *     「주거용건물은 아파트에 한해 최고층수기준만 적용한다.」
 *   · 「2026년 건물 기준시가 계산방법 해설」 다. 적용요령(43~44쪽)
 *     (3) 「다만, 주거용건물에서는 아파트에 한해 최고층수 조정률만 적용한다.」
 *     (4) 「주거용건물에 대해서는 건물 연면적, 인텔리전트시스템빌딩 조정률을 적용하지 아니한다.」
 *   ⇒ 주거용(아파트 포함)에는 지능형을 적용하지 않는다.
 *
 * F-6 — 단일 상증 경로의 조정률 echo(adjustmentItems·applyNotes.adjustment)가
 *   ① specialFeatures 를 넘기지 않으면(화면 기본값 = 직접입력 빈칸) 만들어지지 않고
 *   ② 주거·아파트 판정을 용도번호 없이 플래그만으로 해서
 *   엔진이 실제로 곱한 조정률(computeAdjustmentRate)과 다른 항목을 보였다.
 */
import { describe, it, expect } from "vitest";
import { calcBuildingStandardPrice } from "@/lib/tax-engine/building-standard-price";
import { selectSpecialAdjustment } from "@/lib/tax-engine/building-standard-price-helpers";
import type { BuildingStandardPriceInput } from "@/lib/tax-engine/types/building-standard-price.types";

const base = (over: Partial<BuildingStandardPriceInput>): BuildingStandardPriceInput => ({
  taxType: "inheritance_gift",
  floorArea: 3000,
  builtYear: 2015,
  valuationYear: 2026,
  valuation: { structureKey: "rc", usageNo: 1, landPricePerM2: 3_000_000 },
  ...over,
});
const withUsage = (usageNo: number, over: Partial<BuildingStandardPriceInput> = {}) =>
  base({ valuation: { structureKey: "rc", usageNo, landPricePerM2: 3_000_000 }, ...over });

/** echo 항목의 지수 곱 — 엔진이 곱한 조정률과 같아야 한다 */
const itemsProduct = (items: { rate: number }[] | undefined) =>
  (items ?? []).reduce((acc, s) => acc * (s.rate / 100), 1);

describe("F-5 지능형건축물은 주거용에 적용하지 않는다 (고시 제11조 구분 II 적용범위)", () => {
  it("술어 — 주거·아파트 ctx 에서 지능형 1·2등급을 고르지 않는다", () => {
    const apt = { isResidential: true, isApartment: true, structureKey: "rc" };
    expect(selectSpecialAdjustment({ maxFloors: 10, intelligentBuildingGrade: "1-2" }, 100, 3000, apt)).toEqual([
      { nos: [5], rate: 100 },
    ]);
    const house = { isResidential: true, isApartment: false, structureKey: "rc" };
    expect(selectSpecialAdjustment({ intelligentBuildingGrade: "3-4" }, 100, 200, house)).toEqual([]);
  });

  it("아파트(#1) 최고층수 10층 + 지능형 1·2등급 → 최고층수(5번, 100)만, 특성 없음과 같은 금액", () => {
    const plain = calcBuildingStandardPrice(base({ specialFeatures: { maxFloors: 10 } }));
    const intel = calcBuildingStandardPrice(
      base({ specialFeatures: { maxFloors: 10, intelligentBuildingGrade: "1-2" } }),
    );
    expect(plain.valuation?.standardPrice).toBe(2_685_000_000); // 리뷰 실측(수정 전·후 불변)
    expect(intel.valuation?.adjustmentRate ?? 1).toBe(1);
    expect(intel.valuation?.standardPrice).toBe(2_685_000_000); // 수정 전 3,222,000,000(+20%)
  });

  it("단독주택(#2) 지능형만 → 조정률 없음, 특성 없음과 같은 금액", () => {
    const plain = calcBuildingStandardPrice(withUsage(2, { specialFeatures: {} }));
    const intel = calcBuildingStandardPrice(withUsage(2, { specialFeatures: { intelligentBuildingGrade: "1-2" } }));
    expect(plain.valuation?.standardPrice).toBe(2_439_000_000);
    expect(intel.valuation?.standardPrice).toBe(2_439_000_000); // 수정 전 2,928,000,000
  });

  it("역방향 가드 — 비주거(업무 #28)는 지능형 1·2등급 1.2 가 그대로 붙는다", () => {
    const r = calcBuildingStandardPrice(withUsage(28, { specialFeatures: { intelligentBuildingGrade: "1-2" } }));
    expect(r.valuation?.adjustmentRate).toBe(1.2);
    expect(r.valuation?.standardPrice).toBe(3_954_000_000);
  });
});

describe("F-6 단일 상증 echo = 엔진이 곱한 조정률", () => {
  const SMALL = { floorArea: 500, builtYear: 2000 };
  const usage = (usageNo: number) => ({ structureKey: "rc", usageNo, landPricePerM2: 2_500_000 });

  it("(a) 특성 미전달(직접입력 빈칸) 근생 #41 → 0.9 를 곱했으면 echo 도 9번", () => {
    const r = calcBuildingStandardPrice(base({ ...SMALL, valuation: usage(41) }));
    expect(r.valuation?.adjustmentRate).toBe(0.9);
    expect(r.valuation?.adjustmentItems).toEqual([{ nos: [9], rate: 90 }]);
    expect(r.valuation?.applyNotes?.adjustment).toContain("9.");
  });

  it("(b) 단독 #2 {maxFloors:3} 플래그 없음 → 적용 1.0, echo 없음(종전 4번 90)", () => {
    const r = calcBuildingStandardPrice(base({ ...SMALL, floorArea: 400, valuation: usage(2), specialFeatures: { maxFloors: 3 } }));
    expect(r.valuation?.adjustmentRate ?? 1).toBe(1);
    expect(r.valuation?.adjustmentItems).toBeUndefined();
    expect(r.valuation?.applyNotes?.adjustment).toBeUndefined();
  });

  it("(c) 아파트 #1 20,000㎡ {maxFloors:15} → 6번 110(종전 echo 12번 120)", () => {
    const r = calcBuildingStandardPrice(
      base({ ...SMALL, floorArea: 20_000, valuation: usage(1), specialFeatures: { maxFloors: 15 } }),
    );
    expect(r.valuation?.adjustmentRate).toBe(1.1);
    expect(r.valuation?.adjustmentItems).toEqual([{ nos: [6], rate: 110 }]);
  });

  it("(d) 단독 #2 400㎡ {houseTypeTier:17} → 17번 140 하나(종전 9번 90 이 섞임)", () => {
    const r = calcBuildingStandardPrice(
      base({ ...SMALL, floorArea: 400, valuation: usage(2), specialFeatures: { houseTypeTier: 17 } }),
    );
    expect(r.valuation?.adjustmentRate).toBe(1.4);
    expect(r.valuation?.adjustmentItems).toEqual([{ nos: [17], rate: 140 }]);
  });

  it("불변식 — 여러 입력에서 items 지수 곱 = adjustmentRate", () => {
    const cases: Partial<BuildingStandardPriceInput>[] = [
      { ...SMALL, valuation: usage(41) },
      { ...SMALL, valuation: usage(41), specialFeatures: { commercialFloor: 20 } },
      { ...SMALL, valuation: usage(1), specialFeatures: { roofMaterial: 1 } },
      { ...SMALL, floorArea: 400, valuation: usage(2), specialFeatures: { maxFloors: 3, houseTypeTier: 17 } },
      { ...SMALL, floorArea: 20_000, valuation: usage(1), specialFeatures: { maxFloors: 15 } },
    ];
    for (const c of cases) {
      const v = calcBuildingStandardPrice(base(c)).valuation!;
      expect(itemsProduct(v.adjustmentItems)).toBeCloseTo(v.adjustmentRate ?? 1, 12);
    }
  });

  it("역방향 가드 — 직접입력(manual)은 echo 를 만들지 않는다", () => {
    const r = calcBuildingStandardPrice(base({ ...SMALL, valuation: usage(41), manualAdjustmentRate: 120 }));
    expect(r.valuation?.adjustmentRate).toBe(1.2);
    expect(r.valuation?.adjustmentItems).toBeUndefined();
  });
});
