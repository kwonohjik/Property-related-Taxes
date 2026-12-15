/**
 * 목장용지 기준면적 — 화면에 보이는 문구 anchor (별표 1의3 · 집행기준 참고 2 대조 2026-12-16).
 * 값은 바꾸지 않는다: 경고에 내부 키(hanwoo_breeding) 대신 축종 이름을, 두수 단위를 표의 「가축두수」 열대로.
 */
import { describe, it, expect } from "vitest";
import { judgePasture } from "@/lib/tax-engine/non-business-land/pasture";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";
import type { NonBusinessLandInput } from "@/lib/tax-engine/non-business-land/types";
import {
  LIVESTOCK_STANDARD,
  livestockCountUnit,
  livestockStandardSummary,
  livestockDisplayName,
} from "@/lib/tax-engine/livestock-standard-area";

const d = (iso: string) => new Date(iso);
const input = (type: string, count: number): NonBusinessLandInput => ({
  landType: "pasture",
  landArea: 100000,
  zoneType: "agriculture_forest",
  acquisitionDate: d("2014-01-01"),
  transferDate: d("2024-01-01"),
  pasture: { isLivestockOperator: true, livestockType: type, livestockCount: count, hasFacility: true },
  businessUsePeriods: [],
  gracePeriods: [],
});
const warnings = (type: string, count: number) => judgePasture(input(type, count), DEFAULT_NON_BUSINESS_LAND_RULES).warnings ?? [];

describe("[PASTURE-LABEL] 두수 단위 — 표 「가축두수」 열", () => {
  it.each([
    ["hanwoo_breeding", "두"], ["hanwoo_fattening", "두"], ["dairy", "두"], ["sheep", "두"], ["deer", "두"],
    ["rabbit", "두"], ["pig", "두"], ["poultry", "수"], ["mink", "수"],
  ])("%s → %s", (t, u) => expect(livestockCountUnit(t)).toBe(u));

  it("9종 요약이 표 원값과 같다 (붙여넣은 집행기준 참고 2 표)", () => {
    expect(Object.keys(LIVESTOCK_STANDARD)).toHaveLength(9);
    expect(livestockStandardSummary("hanwoo_breeding")).toBe("1두당 — 축사 7.5㎡ · 부대시설 5㎡ · 초지 0.5ha · 사료포 0.25ha");
    expect(livestockStandardSummary("hanwoo_fattening")).toBe("1두당 — 축사 7.5㎡ · 부대시설 5㎡ · 초지 0.2ha · 사료포 0.1ha");
    expect(livestockStandardSummary("dairy")).toBe("1두당 — 축사 11㎡ · 부대시설 7㎡ · 초지 0.5ha · 사료포 0.25ha");
    expect(livestockStandardSummary("sheep")).toBe("10두당 — 축사 8㎡ · 부대시설 3㎡ · 초지 0.5ha · 사료포 0.25ha");
    expect(livestockStandardSummary("deer")).toBe("10두당 — 축사 66㎡ · 부대시설 16㎡ · 초지 0.5ha · 사료포 0.25ha");
    expect(livestockStandardSummary("rabbit")).toBe("100두당 — 축사 33㎡ · 부대시설 7㎡ · 초지 0.2ha · 사료포 0.1ha");
    expect(livestockStandardSummary("pig")).toBe("5두당 — 축사 50㎡ · 부대시설 13㎡ · 초지·사료포 해당 없음");
    expect(livestockStandardSummary("poultry")).toBe("100수당 — 축사 33㎡ · 부대시설 16㎡ · 초지·사료포 해당 없음");
    expect(livestockStandardSummary("mink")).toBe("5수당 — 축사 7㎡ · 부대시설 7㎡ · 초지·사료포 해당 없음");
  });

  it("미등재 축종은 요약 없음·이름은 입력값 그대로", () => {
    expect(livestockStandardSummary("")).toBeUndefined();
    expect(livestockStandardSummary("ostrich")).toBeUndefined();
    expect(livestockDisplayName("ostrich")).toBe("ostrich");
  });
});

describe("[PASTURE-LABEL] 자동산출 경고 — 내부 키 비노출", () => {
  it("한우 10두: 축종 이름·「10두」, 영문 키 없음, 기준면적 125㎡ 불변", () => {
    const w = warnings("hanwoo_breeding", 10).join("\n");
    expect(w).toContain("한우(육우) 사육사업");
    expect(w).toContain("사육두수(10두)");
    expect(w).toContain("= 125㎡");
    expect(w).not.toContain("hanwoo_breeding");
  });

  it("가금 300수: 「300수」, 147㎡ 불변", () => {
    const w = warnings("poultry", 300).join("\n");
    expect(w).toContain("가금 양계사업");
    expect(w).toContain("사육두수(300수)");
    expect(w).toContain("= 147㎡");
    expect(w).not.toContain("poultry");
  });

  it("산출 실패(두수 0) 경고도 이름·단위", () => {
    const w = warnings("mink", 0).join("\n");
    expect(w).toContain("산출하지 못했습니다");
    expect(w).toContain("밍크 사육사업");
    expect(w).toContain("0수");
    expect(w).not.toContain("mink");
  });
});
