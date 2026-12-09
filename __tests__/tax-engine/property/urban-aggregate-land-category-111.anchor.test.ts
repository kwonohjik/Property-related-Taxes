/**
 * anchor: RO2612 별건 3 — 도시지역 종합합산·별도합산 토지의 지목(지방세법 시행령 §111 1호).
 *
 * 시행령 §111 1호(2026.12.3. 시행본 실독): 「토지: 법 제9장에 따른 재산세 과세대상 토지 중 전ㆍ답ㆍ과수원ㆍ목장용지ㆍ임야를 제외한 토지와 …
 * 환지처분의 공고가 된 모든 토지」 — 제외 기준은 지목이고 과세 구분(종합합산·별도합산)과 관계없다. 종전 엔진은 종합합산·별도합산이면
 * 지목을 묻지 않고 도시지역분(§112①2호)을 매겼다. 입력 `urbanExcludedLandCategory`(과세기준일 현재 사실상 지목이 전·답·과수원·목장용지·임야인가):
 * 「예」 = 도시지역분 0 + 환지처분 공고 단서 확인 필요(#4146 저율 토지 고지 재사용) · 「아니오」 = 부과 · 「모름」·미입력 = 부과 + 확인 필요.
 *
 * Pre-Do 실측(수정 전 origin/master 1a0f13933, 과세연도 2026·DB 세율 미전달 — 「예」를 보내도 Zod 미선언·엔진 미사용이라 아래 「수정 전」 값):
 *   종합합산 10억 도시지역분 980,000 · 총 4,880,000 · §118 splitBase 4,230,000 → 「예」 0 · 3,900,000 · 3,250,000
 *   종합합산 7억 686,000 · 총 3,326,000 · §118 대상 → 「예」 0 · 2,640,000 · 비대상(splitBase 2,200,000)
 *   별도합산 30억(공업지역 1,000㎡·바닥 100㎡ — 기준면적 초과 이관분 있음) 2,940,000 · 총 12,984,000 · §118 5,655,000/5,655,000
 *     → 「예」 0 · 10,044,000 · 4,185,000/4,185,000 (이관분까지 같은 필지라 한 답이 덮는다)
 *   종합합산 10억 direct(직전 본세 2,000,000·직전 도시지역분 500,000) 도시지역분 상한 후 750,000 · 총 4,350,000 → 「예」 0 · 3,600,000 · 상한 echo 없음
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";
import {
  URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE,
  urbanExclusion1123Notice,
  urbanLandCategoryBasisText,
  urbanLandCategoryUnknownNotice,
  urbanLowRateLandNotice,
} from "@/lib/tax-engine/property-tax-urban-cap";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";

const calc = (i: Record<string, unknown>) => calculatePropertyTax(i as unknown as PropertyTaxInput);
const URBAN_112 = "지방세법 §112";
const COMP = { objectType: "land", landTaxType: "comprehensive_aggregate", targetDate: "2026-06-01", isUrbanArea: true } as const;
const SA_30 = {
  objectType: "land", landTaxType: "separate_aggregate", publishedPrice: 3_000_000_000, targetDate: "2026-06-01", isUrbanArea: true,
  separateAggregateItem: {
    id: "parcel-1", jurisdictionCode: "", landArea: 1000, officialLandPrice: 3_000_000, zoningDistrict: "industrial",
    buildingFloorArea: 100, buildingPermit: "yes",
  },
  otherSeparateAggregateValue: 0, otherComprehensiveValue: 0,
} as const;

describe("종합합산 10억 — 예 / 아니오 / 모름", () => {
  it("예 — 도시지역분 980,000 → 0 · 총 4,880,000 → 3,900,000 · 결정세액 3,250,000 불변 · §118 splitBase 3,250,000", () => {
    const r = calc({ ...COMP, publishedPrice: 1_000_000_000, urbanExcludedLandCategory: "yes" });
    expect(r.determinedTax).toBe(3_250_000);
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalSurtax).toBe(650_000);
    expect(r.totalPayable).toBe(3_900_000);
    expect(r.installment.splitBase).toBe(3_250_000);
    expect(r.legalBasis).not.toContain(URBAN_112);
  });

  it.each(["no", "unknown", undefined] as const)("%s — 도시지역분 980,000 · 총 4,880,000(종전과 같음)", (answer) => {
    const r = calc({ ...COMP, publishedPrice: 1_000_000_000, urbanExcludedLandCategory: answer });
    expect(r.determinedTax).toBe(3_250_000);
    expect(r.surtax.urbanAreaTax).toBe(980_000);
    expect(r.totalPayable).toBe(4_880_000);
    expect(r.legalBasis).toContain(URBAN_112);
  });
});

describe("§118 분할납부 판정이 바뀌는 경우", () => {
  it("종합합산 7억 예 — 분할납부 대상 → 비대상(splitBase 2,886,000 → 2,200,000) · 총 3,326,000 → 2,640,000", () => {
    const yes = calc({ ...COMP, publishedPrice: 700_000_000, urbanExcludedLandCategory: "yes" });
    expect(yes.surtax.urbanAreaTax).toBe(0);
    expect(yes.totalPayable).toBe(2_640_000);
    expect(yes.installment.eligible).toBe(false);
    expect(yes.installment.splitBase).toBe(2_200_000);
    const no = calc({ ...COMP, publishedPrice: 700_000_000, urbanExcludedLandCategory: "no" });
    expect(no.surtax.urbanAreaTax).toBe(686_000);
    expect(no.totalPayable).toBe(3_326_000);
    expect(no.installment.eligible).toBe(true);
  });

  it("별도합산 30억(기준면적 초과 이관분 포함) 예 — 도시지역분 2,940,000 → 0 · 총 12,984,000 → 10,044,000 · §118 4,185,000/4,185,000", () => {
    const no = calc({ ...SA_30, urbanExcludedLandCategory: "no" });
    expect(no.landSplit).toBeDefined();
    expect(no.surtax.urbanAreaTax).toBe(2_940_000);
    expect(no.totalPayable).toBe(12_984_000);
    const yes = calc({ ...SA_30, urbanExcludedLandCategory: "yes" });
    expect(yes.determinedTax).toBe(8_370_000);
    expect(yes.surtax.urbanAreaTax).toBe(0);
    expect(yes.totalPayable).toBe(10_044_000);
    expect(yes.installment.firstPayment).toBe(4_185_000);
    expect(yes.installment.secondPayment).toBe(4_185_000);
  });
});

describe("직전 도시지역분 상한(§122 각각)이 걸린 경우", () => {
  const E = { ...COMP, publishedPrice: 1_000_000_000, previousYearTax: 2_000_000, previousYearUrbanTax: 500_000 };
  it("아니오 — 도시지역분 980,000 → 상한 750,000 · 총 4,350,000", () => {
    const r = calc({ ...E, urbanExcludedLandCategory: "no" });
    expect(r.determinedTax).toBe(3_000_000);
    expect(r.surtax.urbanAreaTax).toBe(750_000);
    expect(r.nonHousingUrbanCap?.capped).toBe(true);
    expect(r.totalPayable).toBe(4_350_000);
  });
  it("예 — 도시지역분 0 · 상한 echo 없음 · 총 3,600,000 · 본세 상한은 그대로(3,000,000)", () => {
    const r = calc({ ...E, urbanExcludedLandCategory: "yes" });
    expect(r.determinedTax).toBe(3_000_000);
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect("nonHousingUrbanCap" in r).toBe(false);
    expect(r.totalPayable).toBe(3_600_000);
  });
});

describe("도시지역이 아니면 답을 읽지 않는다", () => {
  it("도시지역 OFF + 예 — OFF + 미입력과 같은 결과", () => {
    const off = calc({ ...COMP, publishedPrice: 1_000_000_000, isUrbanArea: false });
    const offYes = calc({ ...COMP, publishedPrice: 1_000_000_000, isUrbanArea: false, urbanExcludedLandCategory: "yes" });
    expect(offYes.totalPayable).toBe(off.totalPayable);
    expect(offYes.warnings).toEqual(off.warnings);
  });
});

describe("고지 — 예 = 저율 토지 고지(환지 단서) · 아니오 = 없음 · 모름·미입력 = 확인 필요", () => {
  const base = { ...COMP, publishedPrice: 1_000_000_000 };
  it("예 — 환지처분 공고 단서 확인 필요(#4146 문구 재사용) · 모름 고지·§112③ 안내 없음(제외 토지라 중복 안내 안 함)", () => {
    const r = calc({ ...base, urbanExcludedLandCategory: "yes" });
    expect(r.warnings).toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
    expect(r.warnings).not.toContain(urbanLandCategoryUnknownNotice(2026));
    expect(r.warnings).not.toContain(urbanExclusion1123Notice(2026));
  });
  it("아니오 — 지목 고지 없음 · §112③ 안내만", () => {
    const r = calc({ ...base, urbanExcludedLandCategory: "no" });
    expect(r.warnings).not.toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
    expect(r.warnings).not.toContain(urbanLandCategoryUnknownNotice(2026));
    expect(r.warnings).toContain(urbanExclusion1123Notice(2026));
  });
  it.each(["unknown", undefined] as const)("%s — 모름 고지(확인 필요) + §112③ 안내", (answer) => {
    const r = calc({ ...base, urbanExcludedLandCategory: answer });
    expect(r.warnings).toContain(urbanLandCategoryUnknownNotice(2026));
    expect(r.warnings).toContain(urbanExclusion1123Notice(2026));
  });
  it("도시지역 아님 — 지목·§112③ 안내 없음", () => {
    const r = calc({ ...base, isUrbanArea: false, urbanExcludedLandCategory: "unknown" });
    expect(r.warnings).not.toContain(urbanLandCategoryUnknownNotice(2026));
    expect(r.warnings).not.toContain(urbanExclusion1123Notice(2026));
  });
});

describe("판정 기준 안내 — 과세연도별(§106③ 신설: 법률 제18655호 부칙 제1조·제2조 → 2022년분부터)", () => {
  it("2022년분 — §106③ 본문 + 단서·시행령 §105의2", () => {
    const t = urbanLandCategoryBasisText(2022);
    expect(t).toContain(`${PROPERTY.ACTUAL_STATUS_TAXATION} 본문`);
    expect(t).toContain(`같은 항 단서·${PROPERTY.ACTUAL_STATUS_REGISTERED_EXCEPTION}`);
    expect(t).not.toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022);
  });
  it("2021년분 — 구 시행령 §119(단서 없음) · §106③ 단서·§105의2를 안내하지 않는다", () => {
    const t = urbanLandCategoryBasisText(2021);
    expect(t).toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022);
    expect(t).not.toContain(PROPERTY.ACTUAL_STATUS_TAXATION);
    expect(t).not.toContain(PROPERTY.ACTUAL_STATUS_REGISTERED_EXCEPTION);
    expect(t).not.toContain("공부상 지목으로 판단합니다");
  });
  it("엔진 고지도 과세연도를 따른다 — 2021년분 모름 고지에는 단서가 없다", () => {
    const r = calc({ ...COMP, targetDate: "2021-06-01", publishedPrice: 1_000_000_000, urbanExcludedLandCategory: "unknown" });
    expect(r.warnings).toContain(urbanLandCategoryUnknownNotice(2021));
    expect(urbanLandCategoryUnknownNotice(2021)).not.toContain(PROPERTY.ACTUAL_STATUS_REGISTERED_EXCEPTION);
  });
});

describe("§112③ 도시지역분 제외 토지 안내 — 입력 없이 과세연도별(법률 제21308호 부칙 제15조 → 2026년분부터 미집행 요건)", () => {
  it("2026년분 — ③1호 미집행·④ + 개발제한구역(③2호·시행규칙 §57 3호)", () => {
    const t = urbanExclusion1123Notice(2026);
    expect(t).toContain("과세기준일 현재 미집행된 공공시설용 토지");
    expect(t).toContain(`${PROPERTY.URBAN_AREA_TAX} 제3항 제1호·제4항`);
    expect(t).toContain(`${PROPERTY.URBAN_AREA_TAX_LAND_RULE} 제3호`);
    expect(t.endsWith("확인 필요.")).toBe(true);
  });
  it("2025년분 — 구 ③ 「지형도면이 고시된 공공시설용지」 · 미집행 요건 없음", () => {
    const t = urbanExclusion1123Notice(2025);
    expect(t).toContain("지형도면이 고시된 공공시설용지");
    expect(t).not.toContain("미집행");
    expect(t).not.toContain("제4항");
  });
  it("2010년 이전(도시계획세 시기) — 안내하지 않는다", () => {
    const r = calc({ ...COMP, targetDate: "2010-06-01", publishedPrice: 1_000_000_000, urbanExcludedLandCategory: "no" });
    expect(r.warnings.some((w) => w.includes("공공시설"))).toBe(false);
  });
});

/**
 * 2010년분까지(도시계획세 시기) — 시행령 §111·§119는 2011.1.1. 시행본(대통령령 제22586호, MST 109669)부터다.
 * 2010.5.31. 시행본(MST 105542) 실독: 구 시행령 §119 「삭제 <1976.12.31>」, 현황부과는 §143 「재산세의 과세대상 물건이 공부상 등재현황과
 * 사실상의 현황이 상이한 경우에는 사실상의 현황에 의하여 재산세를 부과한다」, 도시계획세 대상 토지는 §195 1호 「토지이 법에 의한
 * 재산세과세대상토지중 전ㆍ답ㆍ과수원ㆍ목장용지ㆍ임야를 제외한 토지와 … 환지처분의 공고가 된 모든 토지」(2005.4.22. 시행본 MST 69236도 같은 문언).
 * → 「예」 = 도시지역분 0은 2010년분까지도 같은 결과(근거만 구 시행령 §195 1호). 세액 불변 — 인용 조문만 연도별로 바뀐다.
 */
describe("2010년분(도시계획세 시기) vs 2011년분 — 인용 조문", () => {
  const at = (year: number, answer?: string) =>
    calc({ ...COMP, targetDate: `${year}-06-01`, publishedPrice: 1_000_000_000, urbanExcludedLandCategory: answer });

  it("2011년분 — 판정 기준 구 시행령 §119 · 모름 고지 시행령 §111 제1호", () => {
    expect(urbanLandCategoryBasisText(2011)).toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022);
    expect(urbanLandCategoryBasisText(2011)).not.toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2011);
    expect(urbanLandCategoryUnknownNotice(2011)).toContain(`${PROPERTY.URBAN_AREA_TAX_SCOPE} 제1호`);
    expect(at(2011, "unknown").warnings).toContain(urbanLandCategoryUnknownNotice(2011));
  });

  it.each([2005, 2010])("%i년분 — 판정 기준 구 시행령 §143(확인 필요) · 모름 고지 구 시행령 §195 제1호 · 시행령 §111·구 §119 인용 없음", (year) => {
    const t = urbanLandCategoryBasisText(year);
    expect(t).toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2011);
    expect(t).toContain("확인 필요");
    expect(t).not.toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022);
    const n = urbanLandCategoryUnknownNotice(year);
    expect(n).toContain(`${PROPERTY.URBAN_PLANNING_TAX_SCOPE_PRE_2011} 제1호`);
    expect(n).not.toContain(PROPERTY.URBAN_AREA_TAX_SCOPE);
    expect(n).not.toContain(PROPERTY.ACTUAL_STATUS_TAXATION_PRE_2022);
    const r = at(year, "unknown");
    expect(r.surtax.urbanAreaTax).toBe(980_000);
    expect(r.warnings).toContain(n);
    expect(r.warnings.some((w) => w.includes(PROPERTY.URBAN_AREA_TAX_SCOPE))).toBe(false);
  });

  it("2010년분 「예」 — 도시지역분 980,000 → 0 · 총 4,880,000 → 3,900,000(구 시행령 §195 1호) · 고지에 시행령 §111·지방세법 §112③ 인용 없음", () => {
    expect(at(2010, "no").totalPayable).toBe(4_880_000);
    const r = at(2010, "yes");
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.totalPayable).toBe(3_900_000);
    expect(r.warnings).toContain(urbanLowRateLandNotice(2010));
    expect(r.warnings).not.toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
    expect(urbanLowRateLandNotice(2010)).toContain(`${PROPERTY.URBAN_PLANNING_TAX_SCOPE_PRE_2011} 제1호`);
    expect(urbanLowRateLandNotice(2010)).toContain("환지처분의 공고가 된 토지는 지목과 관계없이");
    expect(urbanLowRateLandNotice(2010)).toContain("확인 필요");
    expect(r.warnings.some((w) => w.includes(PROPERTY.URBAN_AREA_TAX_SCOPE) || w.includes(PROPERTY.URBAN_AREA_TAX))).toBe(false);
  });

  it("2011년분 「예」 — 종전 저율 토지 고지(시행령 §111 1호) 그대로", () => {
    expect(urbanLowRateLandNotice(2011)).toBe(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
    const r = at(2011, "yes");
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.warnings).toContain(URBAN_AREA_TAX_LOW_RATE_LAND_NOTICE);
  });

  it("2010년분 분리과세 농지 — 같은 고지 경로(구 시행령 §195 1호)", () => {
    const r = calc({
      objectType: "land", landTaxType: "separated", targetDate: "2010-06-01", publishedPrice: 1_000_000_000,
      isUrbanArea: true, separateTaxationItem: { isFarmland: true },
    });
    expect(r.surtax.urbanAreaTax).toBe(0);
    expect(r.warnings).toContain(urbanLowRateLandNotice(2010));
  });
});
