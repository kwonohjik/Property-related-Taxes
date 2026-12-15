/**
 * NBL 수입금액비율 «필지별 계산»(영 §168의11② 후단) — 엔진 anchor (구현 후). Pre-Do(`…predo.anchor.test.ts`)의 기대를 법문 손계산으로 다시 고정하고 상호작용을 잠근다.
 *
 * 계획서(정본): docs/01-plan/features/nbl-revenue-per-parcel.plan.md §0·§2·§3 · 표: `_helpers/nbl-revenue-parcel-table.ts`
 * 오라클은 전부 손계산이다(구현이 낸 값을 그대로 옮기지 않았다): 필지 비율 = 수입 ÷ 토지가액(1억), 기준 3.00%(주차장운영업), 비사업용 비율 = 미달 필지 면적 ÷ 1,000㎡.
 */
import { describe, it, expect } from "vitest";
import { PARCEL_CASES, parcelRaw, offRaw, parcelFormRows, LV } from "@/__tests__/tax-engine/_helpers/nbl-revenue-parcel-table";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { TaxCalculationError, TaxErrorCode } from "@/lib/tax-engine/tax-errors";

const judgeRaw = (raw: Record<string, unknown>) => judgeNonBusinessLand(buildNblEngineInput(raw as never)!, DEFAULT_NON_BUSINESS_LAND_RULES);
const c = (id: string) => PARCEL_CASES.find((x) => x.id === id)!;
const rows = (...r: Array<[string, number, number]>) => r.map(([id, area, cur]) => ({ id, area, cur }));

describe("필지별 판정 echo — 법문 손계산 (id로 조인)", () => {
  it.each(PARCEL_CASES.map((x) => [x.id, x] as const))("%s — 필지별 pass·면적·비율", (_id, x) => {
    const j = judgeRaw(parcelRaw(x));
    const d = j.revenueParcelDetail!;
    expect(d.map((p) => p.id)).toEqual(x.rows.map((r) => r.id));
    expect(d.map((p) => p.pass)).toEqual([...x.pass]);
    expect(d.map((p) => p.landArea)).toEqual(x.rows.map((r) => r.area));
    expect(d.map((p) => p.businessArea)).toEqual(x.rows.map((r, i) => (x.pass[i] ? r.area : 0)));
    expect(d.map((p) => p.nonBusinessArea)).toEqual(x.rows.map((r, i) => (x.pass[i] ? 0 : r.area)));
    expect(d.every((p) => p.threshold === 0.03)).toBe(true);
    // 필지별 계산에서 단일 격자(revenueTestDetail)는 비운다 — 필지 행이 대신한다
    expect(j.revenueTestDetail).toBeUndefined();
    expect(j.isNonBusinessLand).toBe(x.nonBusinessRatio > 0);
    if (x.nonBusinessRatio > 0 && x.nonBusinessRatio < 1) {
      expect(j.areaProportioning).toMatchObject({ totalArea: 1000, nonBusinessRatio: x.nonBusinessRatio });
      expect(j.surcharge.nonBusinessAreaRatio).toBe(x.nonBusinessRatio);
    }
    if (x.nonBusinessRatio === 0) expect(j.areaProportioning).toBeUndefined();
    if (x.nonBusinessRatio === 1) expect(j.surcharge.nonBusinessAreaRatio).toBe(1);
  });

  it("R13 필지별 비율: A 5.00% · B 0.00% · C 3.00%(경계 통과) — ①만이고 직전 입력 없음이라 ratioCombined 키가 없다", () => {
    const d = judgeRaw(parcelRaw(c("R13"))).revenueParcelDetail!;
    expect(d.map((p) => [p.ratioCurrent, p.actualRatio])).toEqual([[0.05, 0.05], [0, 0], [0.03, 0.03]]);
    expect(d.every((p) => !("ratioCombined" in p))).toBe(true);
  });

  it("R8 필지 A: ①2% < ②(2M+4M)/(1억+1억)=3% — actualRatio는 ②(큰 것), B는 ①②=1%", () => {
    const d = judgeRaw(parcelRaw(c("R8"))).revenueParcelDetail!;
    expect([d[0].ratioCurrent, d[0].ratioCombined, d[0].actualRatio, d[0].pass]).toEqual([0.02, 0.03, 0.03, true]);
    expect([d[1].ratioCurrent, d[1].ratioCombined, d[1].actualRatio, d[1].pass]).toEqual([0.01, 0.01, 0.01, false]);
  });

  it("경계: 수입 2,999,999(토지가액 1억) 필지는 미달 · 3,000,000은 통과 — `>=` (`>`로 바뀌면 통과 필지가 사라진다)", () => {
    const j = judgeRaw(parcelRaw({ ...c("R3"), rows: rows(["A", 500, 3_000_000], ["B", 500, 2_999_999]) }));
    expect(j.revenueParcelDetail!.map((p) => p.pass)).toEqual([true, false]);
    expect(j.areaProportioning?.nonBusinessRatio).toBe(0.5);
  });
});

describe("면적·비율 정밀도", () => {
  it("1/3 분할: 333.33 + 333.33 + 333.34 중 첫 필지만 통과 → 사업용 333.33 · 비사업용 666.67 · 비율 0.6667(소수 4자리 half-up) — 합계 1", () => {
    const j = judgeRaw(parcelRaw({ ...c("R3"), rows: rows(["A", 333.33, 6_000_000], ["B", 333.33, 0], ["C", 333.34, 0]) }));
    expect(j.areaProportioning).toMatchObject({ totalArea: 1000, businessArea: 333.33, nonBusinessArea: 666.67, nonBusinessRatio: 0.6667 });
    expect(Math.round((j.areaProportioning!.nonBusinessRatio + j.businessUseRatio) * 1e4) / 1e4).toBe(1);
  });

  it("Σ필지 면적 ≠ 자산 면적이면 엔진이 던진다(자동 보정 없음) — 0.01㎡ 차이도", () => {
    const raw = parcelRaw({ ...c("R3"), rows: rows(["A", 600, 6_000_000], ["B", 399.99, 0]) });
    expect(() => judgeRaw(raw)).toThrow(TaxCalculationError);
    try {
      judgeRaw(raw);
    } catch (e) {
      expect((e as TaxCalculationError).code).toBe(TaxErrorCode.INVALID_INPUT);
    }
  });

  it("부동소수 잡음: 0.1 + 0.2 + 999.7 = 1000 — 합이 같다고 본다(마이크로㎡ 정수 비교)", () => {
    expect(() => judgeRaw(parcelRaw({ ...c("R3"), rows: rows(["A", 0.1, 6_000_000], ["B", 0.2, 0], ["C", 999.7, 0]) }))).not.toThrow();
  });
});

describe("Q-A — 미달 필지 면적은 호별·나목과 넓은 쪽 합성(pickWiderExclusion) · 단순 합산 없음", () => {
  // 2% 미달 건축물(바닥면적 footprint) — core의 나목(Step 3-2 §101①2호나목 바닥면적 별도합산 유지)이 footprint만큼 사업용으로 인정한다
  const withBuilding = (footprint: number) => parcelRaw(c("R3"), { nblOtherHasBuilding: true, nblOtherBuildingFloorArea: String(footprint), nblOtherBuildingValue: "1", nblOtherLandValue: "1000000000" });

  it("나목 바닥면적 800㎡ > 다목(통과 필지) 600㎡ → 나목이 넓다: 비사업용 200㎡(0.2) · 합산(1,400㎡)하지 않는다", () => {
    const j = judgeRaw(withBuilding(800));
    expect(j.areaProportioning).toMatchObject({ businessArea: 800, nonBusinessArea: 200, nonBusinessRatio: 0.2 });
    expect(j.judgmentSteps.some((s) => s.id === "other_exclusion_merge")).toBe(true);
    expect(j.warnings.length).toBeGreaterThan(0);
  });

  it("나목 바닥면적 500㎡ < 600㎡ → 다목(필지별)이 넓다: 비사업용 400㎡(0.4)", () => {
    const j = judgeRaw(withBuilding(500));
    expect(j.areaProportioning).toMatchObject({ businessArea: 600, nonBusinessArea: 400, nonBusinessRatio: 0.4 });
  });

  it("나목 바닥면적 600㎡ = 600㎡ → 같으면 다목(필지별) 결과를 유지한다(0.4)", () => {
    expect(judgeRaw(withBuilding(600)).areaProportioning?.nonBusinessRatio).toBe(0.4);
  });

  it("나목이 부속토지 전부를 사업용으로 인정(바닥면적 1,000㎡ ≥ 토지) → 전량 사업용 — 미달 필지가 다른 목에서 사업용이면 그만큼 사업용", () => {
    const j = judgeRaw(withBuilding(1000));
    expect(j.isNonBusinessLand).toBe(false);
    expect(j.areaProportioning).toBeUndefined();
    expect(j.revenueParcelDetail!.map((p) => p.pass)).toEqual([true, false]); // echo는 필지 자체 판정 그대로
  });
});

describe("부분 통과 × 건축물 이력 · 유예", () => {
  const hist = { nblOtherStateHistoryMode: "changed", nblOtherStateEvents: [{ kind: "building_removed", date: "2020-01-01", propertyTaxTypeBefore: "separate" }] };

  it("부분 통과(R3) + 건축물 이력: 이력을 읽지 않는다(면적 일부만 비사업용인 core는 `applyStateHistory`가 건드리지 않는다) — 고지 + basis `state_at_transfer`", () => {
    const j = judgeRaw(parcelRaw(c("R3"), hist));
    expect(j.areaProportioning?.nonBusinessRatio).toBe(0.4);
    expect(j.periodEvaluation?.basis).toBe("state_at_transfer");
    expect(j.warnings.some((w) => w.includes("면적의 일부만 비사업용"))).toBe(true);
    expect(j.revenueParcelDetail).toHaveLength(2);
  });

  it("전부 미달(R7)·전부 통과(R6) + 건축물 이력: 이력 경로(`state_history`)를 타고 필지 echo가 남는다", () => {
    for (const id of ["R7", "R6"]) {
      const j = judgeRaw(parcelRaw(c(id), hist));
      expect(j.periodEvaluation?.basis, id).toBe("state_history");
      expect(j.revenueParcelDetail, id).toHaveLength(2);
    }
  });

  it("부분 통과 + 유예(9호 철거 2년이 소유기간 730일의 80% 이상): 영 §168의14① 잔여분 판정으로 전량 사업용(안분 없음) — 현행 다목 부분인정과 같은 후처리", () => {
    const short = { ...c("R3"), acq: "2023-01-01", transfer: "2024-12-31" };
    const none = judgeRaw(parcelRaw(short));
    expect([none.isNonBusinessLand, none.areaProportioning?.nonBusinessRatio]).toEqual([true, 0.4]);
    const g = judgeRaw(parcelRaw(short, { nblGracePeriods: [{ reasonCode: "demolition", anchorDate: "2023-01-02" }] }));
    expect(g.isNonBusinessLand).toBe(false);
    expect(g.areaProportioning).toBeUndefined();
    expect(g.periodEvaluation).toMatchObject({ basis: "state_at_transfer", graceJudged: { gracePeriodDays: 730, meets: true } });
  });
});

describe("12호 도소매 품목 · 당해 사업개시일(DM-01) — 필지마다 단일 계산과 같은 규칙", () => {
  const wholesale = (item: string, inMarket: boolean) => ({ nblRevenueBusinessType: "wholesale_retail", nblRevenueWholesaleItem: item, nblRevenueWholesaleInMarket: inMarket });
  const hi = (id: string, area: number, cur: number) => ({ id, area, cur });

  it("도소매 품목 미선택은 던진다 · 농산물인데 시장이 아니면 통과 비율이어도 어느 필지도 인정하지 않는다(notRecognizedReason)", () => {
    const x = { ...c("R3"), rows: [hi("A", 600, 20_000_000), hi("B", 400, 20_000_000)] }; // 20% ≥ 10%
    expect(() => judgeRaw(parcelRaw(x, wholesale("", false)))).toThrow(TaxCalculationError);
    const j = judgeRaw(parcelRaw(x, wholesale("agricultural_product", false)));
    expect(j.isNonBusinessLand).toBe(true);
    expect(j.revenueParcelDetail!.map((p) => [p.pass, p.businessArea])).toEqual([[true, 0], [true, 0]]);
    expect(j.revenueParcelDetail![0].notRecognizedReason).toMatch(/도소매업/);
    const ok = judgeRaw(parcelRaw(x, wholesale("block", false)));
    expect(ok.isNonBusinessLand).toBe(false);
  });

  it("DM-01: 개시일 2024-09-01 + 직전 비율② 미통과 → 통과 필지도 [개시일, 양도일) 기간기준을 못 채우면 인정하지 않는다 — 필지 1개 ≡ 단일 계산", () => {
    const x = { ...c("R3"), start: "2024-09-01", rows: rows(["A", 600, 6_000_000], ["B", 400, 4_000_000]) };
    const on = judgeRaw(parcelRaw(x));
    const off = judgeRaw(offRaw(x));
    expect(on.isNonBusinessLand).toBe(true);
    expect(on.isNonBusinessLand).toBe(off.isNonBusinessLand);
    expect(on.revenueParcelDetail!.every((p) => p.pass && p.businessArea === 0 && p.notRecognizedReason && p.businessStartJudged?.meets === false)).toBe(true);
    expect(on.judgmentReason).toContain("사업개시일");
  });

  it("DM-01: 직전 비율②가 통과한 필지는 개시일을 쓰지 않고 전 기간으로 본다(인정) · 직전 없는 필지는 개시일을 쓴다 → 부분 인정", () => {
    const x = {
      ...c("R3"),
      start: "2024-09-01",
      rows: [{ id: "A", area: 600, cur: 6_000_000, prior: 6_000_000 }, { id: "B", area: 400, cur: 6_000_000 }],
    };
    const j = judgeRaw(parcelRaw(x));
    expect(j.revenueParcelDetail!.map((p) => p.businessArea)).toEqual([600, 0]);
    expect(j.areaProportioning?.nonBusinessRatio).toBe(0.4);
  });
});

describe("배타·방어 — 영위 기간(과세기간별)과 함께 쓰면 던진다 · 필지 1건은 단일 계산 · 키 부재 = 현행", () => {
  it("필지별 + 영위 기간(`nblRevenuePeriodOn`) → 엔진 INVALID_INPUT", () => {
    expect(() => judgeRaw(parcelRaw(c("R3"), { nblRevenuePeriodOn: true, nblRevenueBusinessEndDate: "", nblRevenueYearRows: [] }))).toThrow(TaxCalculationError);
  });

  it("필지 1건(엔진 직접) ≡ 합산 1개: 자산 단위 칸 대신 그 필지 값으로 단일 계산하고 필지 echo는 없다 — 자산 단위 칸이 달라도(stale) 필지 값이 이긴다", () => {
    const x = c("R4");
    const input = buildNblEngineInput(offRaw({ ...x, rows: rows(["A", 1000, 4_000_000]) }) as never)!; // 합산 1개 = 4M / 1억 → 4% 통과
    const staleSum = buildNblEngineInput(offRaw(x) as never)!; // 합산 4M / 2억 → 2% 미달(자산 단위 칸이 다르다)
    const one = { ...staleSum, revenueTest: { ...staleSum.revenueTest!, parcels: [{ id: "ONE", landArea: 1000, currentRevenue: 4_000_000, currentLandValue: LV }] } };
    const rules = DEFAULT_NON_BUSINESS_LAND_RULES;
    expect(JSON.stringify(judgeNonBusinessLand(one, rules))).toBe(JSON.stringify(judgeNonBusinessLand(input, rules)));
    expect(judgeNonBusinessLand(one, rules).revenueParcelDetail).toBeUndefined();
  });

  it("와이어(⑭ 매퍼)에서는 필지 1건이면 모드가 비활성이다 — 필지 행을 읽지 않고 자산 단위 칸을 쓴다(키 부재 = 현행)", () => {
    const x = c("R4");
    const wire = parcelRaw(x, { nblRevenueParcels: parcelFormRows([{ id: "ONE", area: 1000, cur: 6_000_000 }]) });
    expect(JSON.stringify(judgeRaw(wire))).toBe(JSON.stringify(judgeRaw(offRaw(x))));
  });

  it("자산 단위 간주임대료·공통수입 칸은 필지별 모드에서 읽지 않는다(v1 미지원 · 읽으면 R4의 A가 통과하는 값으로 뒤집힌다)", () => {
    const j = judgeRaw(parcelRaw(c("R4"), { nblRevenueCurrentDeposit: "1000000000000", nblRevenueCurrentRentDays: "366", nblRevenueCommonApportion: true, nblRevenueCommonRevenue: "999999999", nblRevenueOtherLandValue: "1" }));
    expect(j.revenueParcelDetail!.map((p) => p.pass)).toEqual([true, false]);
    expect(j.areaProportioning?.nonBusinessRatio).toBe(0.4);
  });
});
