/**
 * anchor: 비사업용 토지 기간 행의 **종료일 당일을 센다**(사용자 결정 2026-12-20).
 *
 * 대상 = 사용자가 시작일·종료일로 적는 사용·거주 기간 5종(자경·사업용 사용 · 재촌 거주 · 목장 축산 · 별장 사용 ·
 * 부득이 임대). 입력 경계(`form-mapper`)에서 종료일 다음 날을 반열린 구간 끝으로 바꾼다 — 엔진 내부는 계속 [시작, 끝).
 * 유예기간의 사용자 종료일도 같은 규칙이다(`grace-end-inclusive.anchor.test.ts`). 범위 밖: 세대 주택 소유 기간(화면이 「소유하지 않게 된 첫날」로 받는다).
 *
 * 시료: 서귀포 호근동 628-2 농지(문제 풀이) — 취득 1988-12-03 · 양도 2026-02-16 · 자경 1988-12-03~2008-12-02.
 * 소유기간 (취득일, 양도일] = 13,589일. 자경 1988-12-04(초일불산입)~2008-12-02(종료일 당일 포함) = 7,304일.
 * 종전 엔진은 종료일 당일을 빼 7,303일이었다.
 */
import { describe, expect, it } from "vitest";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import { mapAssetToNblInput } from "@/lib/tax-engine/non-business-land/form-mapper";
import { judgeNonBusinessLand } from "@/lib/tax-engine/non-business-land/engine";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import { periodRowIssue } from "@/lib/tax-engine/non-business-land/period-row-issue";
import { toOptionalDate } from "@/lib/api/date-coerce";

const ctx = {
  acquisitionDate: new Date("1988-12-03T00:00:00Z"),
  transferDate: new Date("2026-02-16T00:00:00Z"),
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
    acquisitionDate: "1988-12-03",
    acquisitionArea: "2417",
    nblUseDetailedJudgment: true,
    nblLandType: "farmland",
    nblZoneType: "green",
    nblLandDivision: "dong",
    nblLandSigunguCode: "50130",
    nblLandSigunguName: "제주특별자치도 서귀포시",
    nblLandBjdongCode: "5013010400",
    nblFarmingSelf: true,
    nblBusinessUsePeriods: [{ startDate: "1988-12-03", endDate: "2008-12-02", usageType: "자경" }],
    nblResidenceHistories: [
      { sigunguCode: "50130", sigunguName: "제주특별자치도 서귀포시", startDate: "1988-12-03", endDate: "2026-02-16", hasResidentRegistration: true },
    ],
    ...over,
  } as unknown as Record<string, unknown>;
}

const judge = (over: Record<string, unknown> = {}) => {
  const input = mapAssetToNblInput(asset(over), ctx);
  expect(input).not.toBeNull();
  return judgeNonBusinessLand(input!, DEFAULT_NON_BUSINESS_LAND_RULES);
};

describe("[END-INCL] 기간 행 종료일 당일 포함", () => {
  it("🔴 호근동 628-2 — 자경 1988-12-03~2008-12-02 → 사업용 7,304일 / 소유 13,589일", () => {
    const r = judge();
    expect(r.totalOwnershipDays).toBe(13_589);
    expect(r.businessUseDays).toBe(7_304);
  });

  it("🔴 재촌 종료일도 당일 포함 — 거주가 2008-12-01에 끝나면 재촌·자경 교집합은 그날까지(7,303일)", () => {
    const r = judge({
      nblResidenceHistories: [
        { sigunguCode: "50130", sigunguName: "제주특별자치도 서귀포시", startDate: "1988-12-03", endDate: "2008-12-01", hasResidentRegistration: true },
      ],
    });
    expect(r.businessUseDays).toBe(7_303);
  });

  it("종료일 = 양도일이면 양도일까지(말일산입과 같은 값 — 종전과 같다)", () => {
    const r = judge({ nblBusinessUsePeriods: [{ startDate: "1988-12-03", endDate: "2026-02-16", usageType: "자경" }] });
    expect(r.businessUseDays).toBe(13_589);
  });

  it("🔴 mapper — 자경·축산·별장 행의 반열린 끝 = 종료일 다음 날", () => {
    const farm = mapAssetToNblInput(asset(), ctx)!;
    expect(farm.businessUsePeriods[0].endDate.toISOString().slice(0, 10)).toBe("2008-12-03");
    expect(farm.ownerProfile?.residenceHistories?.[0].endDate.toISOString().slice(0, 10)).toBe("2026-02-17");
    const pasture = mapAssetToNblInput(
      asset({ nblLandType: "pasture", nblPastureLivestockPeriods: [{ startDate: "1990-01-01", endDate: "1999-12-31", usageType: "" }] }),
      ctx,
    )!;
    expect(pasture.pasture?.livestockPeriods?.[0].endDate.toISOString().slice(0, 10)).toBe("2000-01-01");
    const villa = mapAssetToNblInput(
      asset({ nblLandType: "villa_land", nblVillaUsePeriods: [{ startDate: "1990-01-01", endDate: "1999-12-31", usageType: "" }] }),
      ctx,
    )!;
    expect(villa.villa?.villaUsePeriods[0].endDate.toISOString().slice(0, 10)).toBe("2000-01-01");
  });

  it("🔴 mapper — 부득이 임대 기간도 종료일 당일 포함 · 판정 단계 문구는 입력한 종료일을 그대로 쓴다", () => {
    const over = {
      nblFarmingSelf: false,
      nblBusinessUsePeriods: [],
      nblFarmlandIsSickElderlyRental: true,
      nblFarmlandSickRentalPeriods: [{ startDate: "2010-01-01", endDate: "2010-12-31" }],
    };
    const input = mapAssetToNblInput(asset(over), ctx)!;
    expect(input.farmlandDeeming?.sickElderlyRentalPeriods?.[0].end.toISOString().slice(0, 10)).toBe("2011-01-01");
    const r = judgeNonBusinessLand(input, DEFAULT_NON_BUSINESS_LAND_RULES);
    expect(JSON.stringify(r)).toContain("부득이한 사유 임대 기간 2010-01-01~2010-12-31");
  });

  it("🔴 같은 날 시작·종료 = 하루 — 사용 기간 행은 막지 않고, 유예 행(기본)은 종전대로 막는다", () => {
    expect(periodRowIssue("2010-01-01", "2010-01-01", { inclusiveEnd: true })).toBeNull();
    expect(periodRowIssue("2010-01-01", "2010-01-01")).toBe("same_day");
    expect(periodRowIssue("2010-01-02", "2010-01-01", { inclusiveEnd: true })).toBe("reversed");
  });
});
