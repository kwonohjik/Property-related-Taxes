/**
 * anchor — SR1225-47: 전남광주통합특별시(2026.7.1.)의 자치구 5개는 현행 코드(12…)로 들어와도 「광역시(군 제외)」다.
 *
 * 「전남광주통합특별시 설치를 위한 특별법」 §11⑩ 「자치구의 관할구역에 대해서는 광역시에 적용되는 법령을 적용」.
 * 인구감소지역 세컨드홈 단서(「소득세법 시행령」 §167의3①12호 다·라목 · 「조세특례제한법 시행령」 §68의2① · 「지방세특례제한법 시행령」 §35의6④2호)를
 * 한 함수(`populationDeclineLocationExcluded`)가 판정하는데 옛 코드(29…)만 알아봤다.
 * 현행 코드는 자동판정 데이터에 없어 화면에서 「인구감소지역 소재」를 켠 행만 여기에 닿는다.
 * 취득세(§75의5)는 지정 고시 사유 함수가 별칭을 먼저 봐서 결과가 그대로다 — `pop-decline-designation-notice.anchor.test.ts`의 광주 동구 두 행이 지킨다(SR47-4).
 */
import { describe, it, expect } from "vitest";
import { populationDeclineLocationExcluded } from "@/lib/tax-engine/data/population-decline-areas";
import { classifyRegionCriteriaDetail } from "@/lib/tax-engine/multi-house-surcharge-region-criteria";
import { resolvePopulationDecline71_2 } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import type { PopDeclineHouse } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { INTEGRATED_GWANGJU_DISTRICT_CODES } from "@/lib/geo/sigungu-code-alias";

const D = (s: string) => new Date(`${s}T00:00:00Z`);

describe("SR1225-47 전남광주통합특별시 자치구 — 광역시(군 제외)", () => {
  it.each([["동구", "12210"], ["서구", "12240"], ["남구", "12270"], ["북구", "12300"], ["광산구", "12330"]])("SR47-1 %s %s", (_n, code) => {
    for (const kind of ["interest", "decline"] as const) {
      expect(populationDeclineLocationExcluded(`${code}10100`, kind, "2026-08-01")).toBe("metro_district");
    }
    expect(INTEGRATED_GWANGJU_DISTRICT_CODES.has(code)).toBe(true);
    expect(classifyRegionCriteriaDetail(`${code}10100`).reason).toBe("metro_district");
  });

  it("SR47-1 (대조) 시·군은 도에 적용되는 법령이라 빠지지 않는다", () => {
    for (const code of ["1279025000", "1211010100", "1213010100"]) {
      expect(populationDeclineLocationExcluded(code, "interest", "2026-08-01")).toBeNull();
    }
  });

  it("SR47-5 조세특례제한법 §71의2 — 광주 동구에 「인구감소지역 소재」를 켜도 옛 코드와 같이 후보가 아니다", () => {
    const entries = (regionCode: string) =>
      resolvePopulationDecline71_2({
        houses: [
          { id: "selling", acquisitionDate: D("2023-06-01"), regionCode: "1135010500", isInherited: false },
          {
            id: "p", acquisitionDate: D("2026-08-01"), acquisitionOfficialPrice: 200_000_000, isInherited: false, regionCode,
            isPopulationDeclineArea: true, populationAreaType: "interest", popDeclSoleAtAcquisition: "yes", popDeclAcquiredByGift: "no",
          } as PopDeclineHouse,
        ],
        sellingHouseId: "selling", transferDate: D("2026-12-10"), presaleRights: [], alreadyExcludedIds: new Set(), otherExcludedCount: 0,
        householdHousingCount: 2, sellingIsHousing: true,
      }).entries;
    expect(entries("2911010100")).toEqual([]);
    expect(entries("1221010100")).toEqual([]);
    expect(entries("1279025000")).toHaveLength(1); // 해남군 — 광역시가 아니라 후보로 남는다
  });
});
