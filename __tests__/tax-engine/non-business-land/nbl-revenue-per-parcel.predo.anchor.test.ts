/**
 * NBL 수입금액비율 «필지별 계산»(영 §168의11② 후단) — Pre-Do anchor. **구현 전 현행 엔진에서 «필지별 기대» 열이 FAIL**해야 하고(현행은 필지를 합산 1개로 본다),
 * 구현 후 전부 PASS여야 한다. «현행» 열과 E-OFF 골든은 구현 전후 **동일**해야 한다(키 부재 = OFF = 바이트 동일).
 *
 * 계획서(정본): docs/01-plan/features/nbl-revenue-per-parcel.plan.md §2·§5 · 표: `_helpers/nbl-revenue-parcel-table.ts`
 *
 *   A. 필지별 기대(R3·R4·R5·R8·R9′·R13 + 경계 R6·R7) — 법문 손계산. 구현 전 FAIL → 구현 후 PASS.
 *   B. 현행 열 — 같은 입력을 필지별 OFF(합산 1개)로 돌린 엔진 값. 구현 전후 동일(OFF 불변).
 *   C. E-EQ — 필지 1개 ON ≡ OFF(전체 판정 객체), 전부 통과 2필지 ≡ OFF(판정·면적·기간 수치).
 *   D. E-OFF — 키 부재의 판정 객체 전체 스냅샷 + `nblRevenuePerParcel:false` + stale 행 = 키 부재와 동일.
 *   R10(간주임대료 필지별)은 v1 범위 밖(사용자 결정 Q-B) — 표에 없다.
 */
import { describe, it, expect } from "vitest";
import { PARCEL_CASES, offRaw, parcelRaw, parcelFormRows, type ParcelCase } from "@/__tests__/tax-engine/_helpers/nbl-revenue-parcel-table";
import { buildNblEngineInput } from "@/lib/calc/non-business-land-request";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";

const judgeRaw = (raw: Record<string, unknown>) => judgeNonBusinessLand(buildNblEngineInput(raw as never)!, DEFAULT_NON_BUSINESS_LAND_RULES);
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("A. 필지별 기대 — 법문 손계산(구현 전 현행에서 FAIL)", () => {
  it.each(PARCEL_CASES.map((c) => [c.id, c.scenario, c] as const))("%s — %s", (_id, _s, c) => {
    const j = judgeRaw(parcelRaw(c));
    if (c.nonBusinessRatio === 0) {
      expect(j.isNonBusinessLand).toBe(false);
      return;
    }
    expect(j.isNonBusinessLand).toBe(true);
    const ratio = j.areaProportioning?.nonBusinessRatio ?? 1;
    expect(ratio).toBe(c.nonBusinessRatio);
    if (c.nonBusinessRatio < 1) {
      expect(j.areaProportioning?.nonBusinessArea).toBe(1000 * c.nonBusinessRatio);
      expect(j.areaProportioning?.businessArea).toBe(1000 * (1 - c.nonBusinessRatio));
    }
  });
});

describe("B. 현행 열 — 필지별 OFF(합산 1개) 엔진 값 (구현 전후 동일)", () => {
  it.each(PARCEL_CASES.map((c) => [c.id, c.currentNonBusiness, c] as const))("%s — 합산 판정 = %s", (_id, expected, c) => {
    expect(judgeRaw(offRaw(c)).isNonBusinessLand).toBe(expected);
  });

  it("현행이 틀리는 칸(R3 과소·R4·R5·R8·R9′·R13 과대)을 표로 못 박는다: 현행 방향 ≠ 필지별 기대 방향(전량이 아닌 일부)", () => {
    const wrong = PARCEL_CASES.filter((c) => c.nonBusinessRatio > 0 && c.nonBusinessRatio < 1).map((c) => c.id);
    expect(wrong).toEqual(["R3", "R4", "R5", "R8", "R9p", "R13"]);
    for (const c of PARCEL_CASES.filter((x) => wrong.includes(x.id))) {
      const off = judgeRaw(offRaw(c));
      // 현행은 어느 쪽이든 «일부 면적 안분»을 만들지 못한다(합산 비율이 임계 한쪽에 붙는다)
      expect(off.areaProportioning, c.id).toBeUndefined();
    }
  });
});

describe("C. E-EQ — 필지 1개 ON ≡ OFF", () => {
  /** 필지 1개(전체 면적)에 자산 단위 합산값을 그대로 넣는다 = 같은 입력. */
  const single = (c: ParcelCase) => {
    const off = offRaw(c);
    return parcelRaw(c, {
      nblRevenueParcels: [{
        id: "ONE",
        landArea: "1000",
        currentRevenue: String(off.nblRevenueCurrentRevenue),
        currentLandValue: String(off.nblRevenueCurrentLandValue),
        priorRevenue: String(off.nblRevenuePriorRevenue),
        priorLandValue: String(off.nblRevenuePriorLandValue),
      }],
    });
  };

  it.each(PARCEL_CASES.map((c) => [c.id, c] as const))("%s — 필지 1개(전체 면적) 판정 객체 전체가 OFF와 같다", (_id, c) => {
    // 단일 필지 행에 합산값을 넣으면(= 같은 입력) 현행과 같아야 한다. (이 행의 금액이 자산 단위 합산값이다)
    expect(plain(judgeRaw(single(c)))).toEqual(plain(judgeRaw(offRaw(c))));
  });

  it("DM-01(당해 사업개시일 · 직전 비율② 미통과): 필지 1개 ON ≡ OFF", () => {
    const c: ParcelCase = { ...PARCEL_CASES[0], id: "DM01", start: "2024-09-01", rows: [{ id: "A", area: 1000, cur: 6_000_000 }] };
    expect(plain(judgeRaw(single(c)))).toEqual(plain(judgeRaw(offRaw(c))));
  });

  it("전부 통과(R6) 2필지 ≡ OFF — 판정·면적 안분 없음·기간 수치·기간평가 echo가 같다(수입금액비율 상세는 필지별에서 비운다)", () => {
    const c = PARCEL_CASES.find((x) => x.id === "R6")!;
    const on = judgeRaw(parcelRaw(c));
    const off = judgeRaw(offRaw(c));
    expect(on.isNonBusinessLand).toBe(off.isNonBusinessLand);
    expect(on.areaProportioning).toEqual(off.areaProportioning);
    expect([on.totalOwnershipDays, on.businessUseDays, on.gracePeriodDays, on.effectiveBusinessDays, on.businessUseRatio, on.criteria, on.periodEvaluation]).toEqual([
      off.totalOwnershipDays, off.businessUseDays, off.gracePeriodDays, off.effectiveBusinessDays, off.businessUseRatio, off.criteria, off.periodEvaluation,
    ]);
    expect(on.surcharge).toEqual(off.surcharge);
  });
});

describe("D. E-OFF — 키 부재 = 현행(바이트 동일)", () => {
  it("현행 입력 8건의 판정 객체 전체 스냅샷 — 구현 후에도 한 글자 바뀌지 않는다", () => {
    const snap = Object.fromEntries(PARCEL_CASES.map((c) => [c.id, plain(judgeRaw(offRaw(c)))]));
    expect(snap).toMatchSnapshot();
  });

  it("`nblRevenuePerParcel:false` + 남은(stale) 필지 행 = 키 부재와 판정 객체가 같다", () => {
    for (const c of PARCEL_CASES) {
      const stale = { ...offRaw(c), nblRevenuePerParcel: false, nblRevenueParcels: parcelFormRows(c.rows) };
      expect(plain(judgeRaw(stale)), c.id).toEqual(plain(judgeRaw(offRaw(c))));
    }
  });
});
