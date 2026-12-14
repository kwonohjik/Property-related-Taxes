/**
 * 집행기준 104의3-168의8-3 — 연접 시·군·구에 «지형도상 해상경계선으로 연접되는 경우»도 포함.
 *
 * 연접 목록(`sigungu-codes.json`)은 육지 경계 접촉으로만 만들어 도서 시·군·구는 목록이 비어 있다. 해상 연접 쌍은 근거 자료가 없어
 * 데이터로 만들지 않고, 재촌이 인정되지 않은 비사업용 판정에 확인 필요 고지만 싣는다(판정 불변).
 */
import { describe, it, expect } from "vitest";
import { judgeFarmland } from "@/lib/tax-engine/non-business-land/farmland";
import { judgeForest } from "@/lib/tax-engine/non-business-land/forest";
import type { NonBusinessLandInput } from "@/lib/tax-engine/non-business-land/types";
import { DEFAULT_NON_BUSINESS_LAND_RULES as R } from "@/lib/tax-engine/non-business-land/types";
import { NBL_SEA_ADJACENCY_UNJUDGED_NOTICE as NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";

const d = (iso: string) => new Date(iso);
const GEOJE = "4831000000"; // 거제시 — 연접 목록 비어 있음(도서)
const TONGYEONG = "4838000000";

const history = (sigunguCode: string) => ({
  residenceHistories: [
    { sidoName: "경남", sigunguName: "통영시", sigunguCode, startDate: d("2015-01-01"), endDate: d("2024-01-01"), hasResidentRegistration: true },
  ],
});

function farm(over: Partial<NonBusinessLandInput> = {}): NonBusinessLandInput {
  return {
    landType: "farmland", landArea: 1000, zoneType: "agriculture_forest",
    acquisitionDate: d("2015-01-01"), transferDate: d("2024-01-01"), farmingSelf: true,
    landLocation: { sigunguCode: GEOJE }, ownerProfile: history(TONGYEONG),
    businessUsePeriods: [{ startDate: d("2015-01-02"), endDate: d("2024-01-01"), usageType: "자경" }],
    gracePeriods: [], adjacentSigunguCodes: [],
    ...over,
  };
}

function forest(over: Partial<NonBusinessLandInput> = {}): NonBusinessLandInput {
  return {
    landType: "forest", landArea: 5000, zoneType: "agriculture_forest",
    acquisitionDate: d("2015-01-01"), transferDate: d("2024-01-01"),
    landLocation: { sigunguCode: GEOJE }, ownerProfile: history(TONGYEONG),
    businessUsePeriods: [], gracePeriods: [], adjacentSigunguCodes: [],
    ...over,
  };
}

describe("집행기준 104의3-168의8-3 — 해상 연접 미판정 고지", () => {
  it("[SA-1] 농지 — 연접 목록이 빈 소재지 + 다른 시·군·구 거주 → 비사업용 + 고지", () => {
    const r = judgeFarmland(farm(), R);
    expect(r.isBusiness).toBe(false);
    expect(r.warnings).toContain(NOTICE);
  });

  it("[SA-2] 농지 — 같은 사실이라도 연접 목록에 거주지가 있으면 사업용 · 고지 없음", () => {
    const r = judgeFarmland(farm({ adjacentSigunguCodes: [TONGYEONG] }), R);
    expect(r.isBusiness).toBe(true);
    expect(r.warnings).not.toContain(NOTICE);
  });

  it("[SA-3] 농지 — 거주 이력이 없으면 고지하지 않는다(이력 미입력 경로 몫)", () => {
    const r = judgeFarmland(farm({ ownerProfile: { residenceHistories: [] } }), R);
    expect(r.isBusiness).toBe(false);
    expect(r.warnings).not.toContain(NOTICE);
  });

  it("[SA-4] 농지 — 재촌이 인정돼 사업용이면 고지하지 않는다(소재지와 같은 시·군·구)", () => {
    const r = judgeFarmland(farm({ ownerProfile: history(GEOJE) }), R);
    expect(r.isBusiness).toBe(true);
    expect(r.warnings).not.toContain(NOTICE);
  });

  it("[SA-5] 임야 — 연접 목록이 빈 소재지 + 다른 시·군·구 거주 → 비사업용 + 고지", () => {
    const r = judgeForest(forest(), R);
    expect(r.isBusiness).toBe(false);
    expect(r.warnings).toContain(NOTICE);
  });

  it("[SA-6] 임야 — 연접 목록에 거주지가 있으면 사업용 · 고지 없음", () => {
    const r = judgeForest(forest({ adjacentSigunguCodes: [TONGYEONG] }), R);
    expect(r.isBusiness).toBe(true);
    expect(r.warnings).not.toContain(NOTICE);
  });

  it("[SA-7] 고지 문구에 개발자 식별자가 없다 — 집행기준 번호만 인용", () => {
    expect(NOTICE).toContain("양도소득세 집행기준 104의3-168의8-3");
    expect(NOTICE).not.toMatch(/adjacent|sigungu|undefined/i);
  });
});
