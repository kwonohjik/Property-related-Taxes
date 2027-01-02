/**
 * 재산세 폼 변환 레이어 (components/calc/property/shared.ts) — R1 회귀
 *
 * - 면적 소수점: DecimalInput + parseDecimal (CurrencyInput 소수부 절단 버그 회귀 방어)
 * - 주택 previousYearTax 미전송 (§122 단서 — 엔진·UI 3중 동기화)
 * - 분리과세 옵션: 대중·간이 골프장 / 기타 제거 (엔진 비해당 → 무조건 422였던 옵션)
 */

import { describe, it, expect } from "vitest";
import {
  buildPropertyTaxRequestBody,
  validateStep,
  INITIAL_FORM,
  SEPARATED_TYPE_OPTIONS,
  type FormState,
} from "../../../components/calc/property/shared";

function makeForm(overrides: Partial<FormState>): FormState {
  return { ...INITIAL_FORM, ...overrides };
}

describe("별도합산 면적 소수점 (R1 회귀)", () => {
  it("토지 면적 '333.06' → landArea 333.06 (소수부 보존) + 공시지가 역산", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "land",
        publishedPrice: "1,000,000,000",
        landTaxType: "separate_aggregate",
        saZoningDistrict: "commercial",
        saLandArea: "333.06",
        saBuildingFloorArea: "100.5",
        saBuildingPermit: "yes", // PSA-S2 — 바닥면적·용도지역은 허가 «예»일 때만 싣는다(허가 «아니오»·«모름»·미선택이면 결과가 확정이라 미전송)
      }),
    );
    const item = body.separateAggregateItem as Record<string, unknown>;
    expect(item.landArea).toBe(333.06);
    // floor(1,000,000,000 / 333.06) = 3,002,462
    expect(item.officialLandPrice).toBe(3_002_462);
    expect(item.buildingFloorArea).toBe(100.5);
  });

  it("validateStep — 소수점 면적 입력 통과", () => {
    const form = makeForm({
      objectType: "land",
      landTaxType: "separate_aggregate",
      saZoningDistrict: "commercial",
      saLandArea: "333.06",
      saBuildingFloorArea: "100.5",
      saBuildingPermit: "yes", // PSA-E3 — 영 §101① 단서
      saBuildingStdValue: "500,000,000",
    });
    expect(validateStep(2, form)).toBeNull();
  });

  it("validateStep — 면적 미입력은 차단 유지", () => {
    const form = makeForm({
      objectType: "land",
      landTaxType: "separate_aggregate",
      saZoningDistrict: "commercial",
      saLandArea: "",
    });
    expect(validateStep(2, form)).toContain("토지 면적");
  });
});

describe("주택 previousYearTax 미전송 (§122 단서, R1 회귀)", () => {
  it("주택: 전년도 세액 입력해도 body에서 제외", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "housing",
        publishedPrice: "200,000,000",
        previousYearTax: "300,000",
      }),
    );
    expect(body.previousYearTax).toBeUndefined();
  });

  it("건축물: 전년도 세액 전송 유지 (150% 상한 계산용)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "building",
        publishedPrice: "200,000,000",
        previousYearTax: "300,000",
      }),
    );
    expect(body.previousYearTax).toBe(300_000);
  });
});

describe("주택 직전연도 공시가격 전송 — 과세표준상한제 §110③", () => {
  it("주택: 값>0 입력 시 priorYearPublishedPrice 전송", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "housing",
        publishedPrice: "700,000,000",
        priorYearPublishedPrice: "500,000,000",
      }),
    );
    expect(body.priorYearPublishedPrice).toBe(500_000_000);
  });

  it("주택: 미입력 시 priorYearPublishedPrice 미전송 (상한 미적용)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({ objectType: "housing", publishedPrice: "700,000,000" }),
    );
    expect(body.priorYearPublishedPrice).toBeUndefined();
  });

  it("건축물: 직전연도 공시가격 입력해도 미전송 (주택 전용)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "building",
        publishedPrice: "700,000,000",
        priorYearPublishedPrice: "500,000,000",
      }),
    );
    expect(body.priorYearPublishedPrice).toBeUndefined();
  });
});

describe("건축물 화재위험 등급 전송 — 소방분 중과 §146③2호·2의2호", () => {
  it("건축물: 대형 화재위험 → fireHazardClass 전송", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "building",
        publishedPrice: "100,000,000",
        fireHazardClass: "large_fire_hazard",
      }),
    );
    expect(body.fireHazardClass).toBe("large_fire_hazard");
  });

  it("건축물: 일반(none) → 미전송", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({ objectType: "building", publishedPrice: "100,000,000", fireHazardClass: "none" }),
    );
    expect(body.fireHazardClass).toBeUndefined();
  });

  it("주택: 화재위험 지정해도 미전송 (건축물 전용)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "housing",
        publishedPrice: "700,000,000",
        fireHazardClass: "fire_hazard",
      }),
    );
    expect(body.fireHazardClass).toBeUndefined();
  });
});

describe("주택 건축물 부분 시가표준액 전송 — 건물분 소방분 §146④ 단서", () => {
  it("주택: 값>0 입력 시 housingBuildingValue 전송", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "housing",
        publishedPrice: "300,000,000",
        housingBuildingValue: "150,000,000",
      }),
    );
    expect(body.housingBuildingValue).toBe(150_000_000);
  });

  it("주택: 미입력 시 미전송 (소방분 미산출)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({ objectType: "housing", publishedPrice: "300,000,000" }),
    );
    expect(body.housingBuildingValue).toBeUndefined();
  });

  it("건축물: 건물분 입력해도 미전송 (주택 전용)", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "building",
        publishedPrice: "100,000,000",
        housingBuildingValue: "150,000,000",
      }),
    );
    expect(body.housingBuildingValue).toBeUndefined();
  });
});

describe("분리과세 옵션 정리 (R1 회귀)", () => {
  it("엔진 비해당 옵션(대중·간이 골프장, 기타) 미노출 — 선택 시 무조건 422였던 경로", () => {
    const values = SEPARATED_TYPE_OPTIONS.map((o) => o.value);
    expect(values).not.toContain("golf_public");
    expect(values).not.toContain("other");
    expect(values).toContain("golf_member");
  });

  it("회원제 골프장 매핑 — golfCourseType 'member' 전송", () => {
    const body = buildPropertyTaxRequestBody(
      makeForm({
        objectType: "land",
        publishedPrice: "1,000,000,000",
        landTaxType: "separated",
        stSeparatedType: "golf_member",
      }),
    );
    const st = body.separateTaxationItem as Record<string, unknown>;
    expect(st.isGolfCourse).toBe(true);
    expect(st.golfCourseType).toBe("member");
  });
});
