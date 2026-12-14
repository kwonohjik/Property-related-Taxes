/**
 * anchor: 농지 재촌 — 제물포구 ↔ 검단구 연접을 법정동으로 가른다 (소령 §153③ 괄호 · 집행기준 104의3-168의8-4).
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md §10
 *
 * 입력: 토지 법정동 `nblLandBjdongCode`(주소 검색 PNU 앞 10자리) · 거주 이력 행 `bjdongCode`.
 * 모름(법정동 없음)은 현행 판정 그대로 — 확장하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { mapAssetToNblInput } from "@/lib/tax-engine/non-business-land/form-mapper";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { toOptionalDate } from "@/lib/api/date-coerce";

const JEMULPO = "28125";
const GEOMDAN = "28290";
const SEOHAE = "28275";
const MANSEOK = "2812510100"; // 제물포구 만석동 — 옛 동구
const SINHEUNG3 = "2812513500"; // 제물포구 신흥동3가 — 옛 중구
const YEONGJONG_UNSEO = "2815510300";

const ctx = {
  acquisitionDate: new Date("2015-01-01T00:00:00Z"),
  transferDate: new Date("2026-12-14T00:00:00Z"),
  parseDate: (s: string) => toOptionalDate(s || undefined),
  parseNumber: (s: string) => {
    const n = parseFloat(String(s).replace(/,/g, ""));
    return Number.isFinite(n) ? n : undefined;
  },
};

type Row = { sigunguCode: string; sigunguName: string; bjdongCode?: string };
const row = (r: Row) => ({ ...r, startDate: "2015-01-01", endDate: "2026-06-30", hasResidentRegistration: true });

function asset(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionDate: "2015-01-01",
    nblUseDetailedJudgment: true,
    nblLandType: "farmland",
    nblZoneType: "agriculture_forest",
    nblLandSigunguCode: JEMULPO,
    nblLandBjdongCode: MANSEOK,
    acquisitionArea: "500",
    nblFarmingSelf: true,
    nblBusinessUsePeriods: [{ startDate: "2015-01-01", endDate: "2026-06-30", usageType: "자경" }],
    nblResidenceHistories: [row({ sigunguCode: GEOMDAN, sigunguName: "인천 검단구" })],
    ...over,
  } as unknown as Record<string, unknown>;
}

const map = (over: Record<string, unknown> = {}) => {
  const input = mapAssetToNblInput({ ...(asset(over) as unknown as AssetForm) } as unknown as Record<string, unknown>, ctx);
  expect(input).not.toBeNull();
  return input!;
};
const judge = (over: Record<string, unknown> = {}) => {
  const input = map(over);
  return judgeNonBusinessLand({ ...input, transferDate: ctx.transferDate }, DEFAULT_NON_BUSINESS_LAND_RULES);
};
const flag = (over: Record<string, unknown> = {}) => (map(over).ownerProfile?.residenceHistories ?? []).map((h) => (h as { reorgAdjacent?: boolean }).reorgAdjacent);

describe("[REORG-BJDONG-MAP] 토지 법정동 × 검단구 거주", () => {
  it("B-1 제물포구 토지가 옛 동구 법정동 → 검단구 거주 행에 reorgAdjacent", () => {
    expect(flag()).toEqual([true]);
  });
  it("B-2 제물포구 토지가 옛 중구 법정동 → 플래그 없음(옛 중구–옛 서구 해협)", () => {
    expect(flag({ nblLandBjdongCode: SINHEUNG3 })).toEqual([undefined]);
  });
  it("B-3 토지 법정동을 모르면 확장하지 않는다", () => {
    expect(flag({ nblLandBjdongCode: "" })).toEqual([undefined]);
    expect(flag({ nblLandBjdongCode: undefined })).toEqual([undefined]);
  });
  it("B-4 토지 법정동이 토지 시·군·구와 어긋나면(주소는 영종구인데 시·군·구를 직접 고친 경우 등) 확장하지 않는다", () => {
    expect(flag({ nblLandBjdongCode: YEONGJONG_UNSEO })).toEqual([undefined]);
  });
  it("B-5 경계: 경작개시 2026-07-01이면 확장하지 않는다 · 자경 아님이면 확장하지 않는다", () => {
    expect(flag({ nblBusinessUsePeriods: [{ startDate: "2026-07-01", endDate: "2026-12-14", usageType: "자경" }] })).toEqual([undefined]);
    expect(flag({ nblFarmingSelf: false })).toEqual([undefined]);
  });
  it("B-6 임야는 적용하지 않는다(농지만)", () => {
    expect(flag({ nblLandType: "forest" })).toEqual([undefined]);
  });
});

describe("[REORG-BJDONG-MAP] 검단구 토지 × 제물포구 거주 법정동", () => {
  const over = (bj?: string) => ({
    nblLandSigunguCode: GEOMDAN,
    nblLandBjdongCode: "",
    nblResidenceHistories: [row({ sigunguCode: JEMULPO, sigunguName: "인천 제물포구", ...(bj !== undefined ? { bjdongCode: bj } : {}) })],
  });
  it("B-7 거주 행이 옛 동구 법정동 → 플래그", () => {
    expect(flag(over(MANSEOK))).toEqual([true]);
  });
  it("B-8 거주 행이 옛 중구 법정동 → 플래그 없음", () => {
    expect(flag(over(SINHEUNG3))).toEqual([undefined]);
  });
  it("B-9 거주 행 법정동 없음(옛 세션·수동 선택) → 확장하지 않는다", () => {
    expect(flag(over(undefined))).toEqual([undefined]);
    expect(flag(over(""))).toEqual([undefined]);
  });
  it("B-10 행마다 따로 판정한다 — 옛 동구 행만 플래그", () => {
    const r = [
      row({ sigunguCode: JEMULPO, sigunguName: "인천 제물포구", bjdongCode: SINHEUNG3 }),
      row({ sigunguCode: JEMULPO, sigunguName: "인천 제물포구", bjdongCode: MANSEOK }),
    ];
    expect(flag({ ...over(), nblResidenceHistories: r })).toEqual([undefined, true]);
  });
});

describe("[REORG-BJDONG-ENGINE] 엔진 echo", () => {
  it("E-1 옛 동구 토지 / 검단구 거주 → 재촌 연접 + byReorg", () => {
    const m = judge().residenceMatch;
    expect(m?.matchType).toBe("adjacent");
    expect(m?.byReorg).toBe(true);
  });
  it("E-2 옛 중구 토지 / 검단구 거주 → 재촌 미충족(현행 그대로)", () => {
    expect(judge({ nblLandBjdongCode: SINHEUNG3 }).residenceMatch).toBeUndefined();
  });
  it("E-3 이미 현행 연접인 서해구 거주는 byReorg 표시를 달지 않는다(현행 우선)", () => {
    const m = judge({ nblResidenceHistories: [row({ sigunguCode: SEOHAE, sigunguName: "인천 서해구" })] }).residenceMatch;
    expect(m?.matchType).toBe("adjacent");
    expect(m?.byReorg).not.toBe(true);
  });
});
