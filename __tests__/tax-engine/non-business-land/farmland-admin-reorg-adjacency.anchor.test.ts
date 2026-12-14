/**
 * anchor: 농지 재촌 — 경작개시 당시 연접이었으나 행정구역 개편으로 연접하지 않게 된 지역 (소령 §153③ 괄호 · 집행기준 104의3-168의8-4).
 *
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md
 *
 * 시료: 김포시(41570) 농지 · 거주 = 서해구(28275, 옛 서구 — 2026.7.1. 이전에는 검단 지역을 포함해 김포시와 연접).
 *   현행 매트릭스로는 서해구가 김포시와 연접하지 않는다(실측 — 서해구 인접에 41570 없음).
 *
 * 결정(2026-12-14): 경작개시 = 가장 이른 자경 기간 행 시작일 · **농지만**(임야 보류 — §168의9②에 같은 괄호 없음).
 */
import { describe, it, expect } from "vitest";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { mapAssetToNblInput } from "@/lib/tax-engine/non-business-land/form-mapper";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { NBL_SEA_ADJACENCY_UNJUDGED_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";

const SEOHAE = "28275";
const GIMPO = "41570";

const ctx = {
  acquisitionDate: new Date("2015-01-01T00:00:00Z"),
  transferDate: new Date("2026-12-14T00:00:00Z"),
  parseDate: (s: string) => toOptionalDate(s || undefined),
  parseNumber: (s: string) => {
    const n = parseFloat(String(s).replace(/,/g, ""));
    return Number.isFinite(n) ? n : undefined;
  },
};

function asset(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionDate: "2015-01-01",
    nblUseDetailedJudgment: true,
    nblLandType: "farmland",
    nblZoneType: "agriculture_forest",
    nblLandSigunguCode: GIMPO,
    acquisitionArea: "500",
    nblFarmingSelf: true,
    nblBusinessUsePeriods: [{ startDate: "2015-01-01", endDate: "2026-06-30", usageType: "자경" }],
    nblResidenceHistories: [
      { sigunguCode: SEOHAE, sigunguName: "인천 서해구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
    ],
    ...over,
  } as unknown as Record<string, unknown>;
}

const map = (over: Record<string, unknown> = {}) => {
  const input = mapAssetToNblInput({ ...(asset(over) as unknown as AssetForm) } as unknown as Record<string, unknown>, ctx);
  expect(input).not.toBeNull();
  return input!;
};

describe("[REORG-MAP] form-mapper — 경작개시일로 연접 목록을 되돌린다", () => {
  it("M-1 농지 + 자경 행 시작 2015 → 연접 목록에 서해구가 들어간다", () => {
    expect(map().adjacentSigunguCodes).toContain(SEOHAE);
  });

  it("M-2 경계: 가장 이른 자경 행이 2026-07-01이면(시행일) 들어가지 않는다", () => {
    const m = map({ nblBusinessUsePeriods: [{ startDate: "2026-07-01", endDate: "2026-12-14", usageType: "자경" }] });
    expect(m.adjacentSigunguCodes).not.toContain(SEOHAE);
  });

  it("M-3 자경 행이 여러 개면 가장 이른 시작일을 쓴다(순서 무관)", () => {
    const m = map({
      nblBusinessUsePeriods: [
        { startDate: "2026-07-01", endDate: "2026-12-14", usageType: "자경" },
        { startDate: "2020-03-01", endDate: "2026-06-30", usageType: "자경" },
      ],
    });
    expect(m.adjacentSigunguCodes).toContain(SEOHAE);
  });

  it("M-4 자경 행이 없으면(경작개시일 모름) 들어가지 않는다 — 자동 추정 금지", () => {
    expect(map({ nblBusinessUsePeriods: [] }).adjacentSigunguCodes).not.toContain(SEOHAE);
  });

  it("M-5 빈 행(시작일 없음)은 경작개시일로 보지 않는다", () => {
    const m = map({ nblBusinessUsePeriods: [{ startDate: "", endDate: "", usageType: "자경" }] });
    expect(m.adjacentSigunguCodes).not.toContain(SEOHAE);
  });

  it("M-6 임야는 적용하지 않는다(보류 결정) — 같은 자경 행이 남아 있어도", () => {
    expect(map({ nblLandType: "forest" }).adjacentSigunguCodes).not.toContain(SEOHAE);
  });

  it("M-8 자경을 하지 않는다고 한 농지(자경 행이 남아 있어도)는 확장하지 않는다 — 엔진이 자경 기간 0으로 보는 것과 같은 기준", () => {
    expect(map({ nblFarmingSelf: false }).adjacentSigunguCodes).not.toContain(SEOHAE);
  });

  it("M-7 답·전·과수원도 농지로 적용한다", () => {
    for (const t of ["paddy", "field", "orchard"]) {
      expect(map({ nblLandType: t }).adjacentSigunguCodes).toContain(SEOHAE);
    }
  });
});

describe("[REORG-JUDGE] 엔진 — 재촌 기간이 늘어 판정이 갈린다", () => {
  const judge = (over: Record<string, unknown> = {}) =>
    judgeNonBusinessLand(map(over), DEFAULT_NON_BUSINESS_LAND_RULES);

  it("J-1 개편 전부터 경작한 농지 — 서해구 거주가 재촌으로 인정돼 사업용", () => {
    const r = judge();
    expect(r.residenceMatch?.matchType).toBe("adjacent");
    expect(r.residenceMatch?.byReorg).toBe(true);
    expect(r.isNonBusinessLand).toBe(false);
  });

  it("J-4 이력이 여러 건이면 현행 연접을 근거로 보인다 — 개편 덕분 이력이 먼저여도", () => {
    const r = judge({
      nblResidenceHistories: [
        { sigunguCode: SEOHAE, sigunguName: "인천 서해구", startDate: "2015-01-01", endDate: "2020-12-31", hasResidentRegistration: true },
        { sigunguCode: "28290", sigunguName: "인천 검단구", startDate: "2021-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
      ],
    });
    expect(r.residenceMatch?.matchType).toBe("adjacent");
    expect(r.residenceMatch?.byReorg).toBeUndefined();
  });

  it("J-5 영종구(현행 연접 목록이 빈 도서) — 확장으로 목록이 차도 해상경계선 미판정 고지는 현행 기준으로 유지된다", () => {
    const input = map({
      nblLandSigunguCode: "28155", // 영종구
      nblResidenceHistories: [
        { sigunguCode: "11110", sigunguName: "서울 종로구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
      ],
    });
    expect(input.adjacentSigunguCodes).toContain("28125"); // 경작개시 당시 연접(제물포구 — 블록 안쪽)으로 목록은 찼다
    const r = judgeNonBusinessLand(input, DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(r.isNonBusinessLand).toBe(true);
    expect(r.warnings).toContain(NBL_SEA_ADJACENCY_UNJUDGED_NOTICE);
  });

  it("J-3 현행 연접(검단구 거주)은 개편 덕분이 아니므로 byReorg를 달지 않는다", () => {
    const r = judge({
      nblResidenceHistories: [
        { sigunguCode: "28290", sigunguName: "인천 검단구", startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true },
      ],
    });
    expect(r.residenceMatch?.matchType).toBe("adjacent");
    expect(r.residenceMatch?.byReorg).toBeUndefined();
  });

  it("J-2 대조: 경작개시를 시행일 이후로 바꾸면 같은 거주 이력이 재촌이 아니다(현행 판정 그대로)", () => {
    const r = judge({
      nblBusinessUsePeriods: [{ startDate: "2026-07-01", endDate: "2026-12-14", usageType: "자경" }],
      nblResidenceHistories: [
        { sigunguCode: SEOHAE, sigunguName: "인천 서해구", startDate: "2026-07-01", endDate: "2026-12-14", hasResidentRegistration: true },
      ],
    });
    expect(r.residenceMatch).toBeUndefined();
  });
});
