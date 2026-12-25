/**
 * 사용할 수 없는 차량의 상속 비과세(「지방세법」 §9⑦ · 영 §12의3) — 대상·시행 시기·말소등록 기한
 */
import { describe, expect, it } from "vitest";
import { inheritedVehicleDeregistrationDeadline as deadline } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { inheritedVehicleExemptIssue } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { inheritedVehicleExemptOptions } from "@/lib/tax-engine/acquisition-inherited-vehicle-exempt";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const car = (p: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "inheritance", acquiredBy: "individual",
    reportedPrice: 0, standardValue: 10_000_000, balancePaymentDate: "2026-03-15", ...p,
  } as AcquisitionTaxInput);
const after = (balancePaymentDate: string, vehicleDeregistrationDate: string, hasOverseasHeir?: boolean) =>
  car({ inheritedVehicleExempt: "scrapped_after", balancePaymentDate, vehicleDeregistrationDate, hasOverseasHeir });

describe("1호 — 상속개시 전에 사용할 수 없게 된 자동차", () => {
  it("사유를 고르지 않으면 종전대로 과세한다", () => {
    const r = car();
    expect([r.isExempt, r.acquisitionTax]).toEqual([false, 700_000]);
  });
  it.each(["destroyed", "scrapped_before", "over_age_lost"] as const)("%s → 비과세 + 신청 고지", (inheritedVehicleExempt) => {
    const r = car({ inheritedVehicleExempt });
    expect([r.isExempt, r.exemptionType, r.totalTax]).toEqual([true, "inherited_vehicle", 0]);
    expect(r.warnings.join()).toContain("신청해야 합니다");
  });
  it.each([["2016-12-31", false], ["2017-01-01", true]])("시행일 경계 — %s 상속 → 비과세 %s", (balancePaymentDate, exempt) => {
    const r = car({ inheritedVehicleExempt: "scrapped_before", balancePaymentDate });
    expect(r.isExempt).toBe(exempt);
    if (!exempt) expect([r.acquisitionTax, r.warnings.join().includes("2017.1.1. 이후")]).toEqual([700_000, true]);
  });
  it("상속개시일이 없으면 전제를 알린다", () => {
    const r = car({ inheritedVehicleExempt: "destroyed", balancePaymentDate: undefined });
    expect([r.isExempt, r.warnings.join().includes("상속개시일을 입력하지 않아")]).toEqual([true, true]);
  });
});

describe("대상 — 자동차의 상속만", () => {
  it.each([
    [{ acquisitionCause: "gift" }], [{ propertyType: "machinery", nonRealtyKind: "machinery_dump_mixer" }],
    [{ nonRealtyKind: "vehicle_non_car" }],
  ] as const)("%o → 사유를 보내도 과세", (p) => {
    expect(car({ inheritedVehicleExempt: "scrapped_before", ...p } as Partial<AcquisitionTaxInput>).isExempt).toBe(false);
  });
  it("소형 이륜자동차는 차령 기준이 없어 차령 사유를 고를 수 없다", () => {
    const base = { propertyType: "vehicle", acquisitionCause: "inheritance", nonRealtyKind: "car_motorcycle_small" };
    expect(inheritedVehicleExemptOptions(base)).toEqual(["destroyed", "scrapped_before"]);
    expect(car({ nonRealtyKind: "car_motorcycle_small", inheritedVehicleExempt: "over_age_lost" }).isExempt).toBe(false);
    expect(inheritedVehicleExemptOptions({ ...base, nonRealtyKind: undefined })).toEqual([]);
  });
});

describe("2호 — 상속 뒤 폐차·말소등록 기한", () => {
  it.each([
    // 달의 말일부터 6개월·9개월 (2024.7.1. · 외국 주소 상속인 2024.4.1. 이후 상속)
    ["2026-03-15", false, "2026-09-30"], ["2026-03-15", true, "2026-12-31"],
    ["2024-07-01", false, "2025-01-31"], ["2024-04-01", true, "2025-01-31"],
    // 상속개시일부터 3개월 — 2024.6.30. · 2024.9.30.은 월요일
    ["2024-06-30", false, "2024-09-30"], ["2024-03-31", true, "2024-07-01"],
    // 말일이 일요일(2026-05-31) → 다음 날
    ["2025-11-10", false, "2026-06-01"],
  ] as const)("%s 상속(외국 상속인 %s) → %s", (from, overseas, end) => {
    expect(deadline(from, overseas)?.end).toBe(end);
  });
  it("2021.10.1. 전 상속은 적용 전", () => {
    expect(deadline("2021-09-30", false)).toBeNull();
    expect(deadline("2021-10-01", false)?.end).toBe("2022-01-03"); // 2022-01-01 공휴일(토) → 01-03(월)
  });
  it.each([
    ["2026-03-15", "2026-09-30", undefined, true], ["2026-03-15", "2026-10-01", undefined, false],
    ["2026-03-15", "2026-10-01", true, true], ["2026-03-15", "2026-03-15", undefined, true],
    ["2021-10-15", "2021-12-31", undefined, false], ["2021-10-15", "2022-01-01", undefined, true],
    ["2021-09-30", "2022-01-01", undefined, false],
  ] as const)("%s 상속 · %s 말소 · 외국 상속인 %s → 비과세 %s", (from, done, overseas, exempt) => {
    const r = after(from, done, overseas);
    expect(r.isExempt).toBe(exempt);
    if (!exempt) expect([r.acquisitionTax, r.warnings.join().includes("비과세하지 않고")]).toEqual([700_000, true]);
  });
  it("두 날짜가 없거나 앞뒤가 바뀌면 막는다 — 엔진 직접 호출은 과세", () => {
    const base = { propertyType: "vehicle", acquisitionCause: "inheritance", nonRealtyKind: "car_passenger", inheritedVehicleExempt: "scrapped_after" } as const;
    expect(inheritedVehicleExemptIssue({ ...base })).toMatch(/상속개시일을 입력/);
    expect(inheritedVehicleExemptIssue({ ...base, balancePaymentDate: "2026-03-15" })).toMatch(/말소등록일을 입력/);
    expect(inheritedVehicleExemptIssue({ ...base, balancePaymentDate: "2026-03-15", vehicleDeregistrationDate: "2026-03-14" })).toMatch(/보다 빠릅니다/);
    expect(car({ inheritedVehicleExempt: "scrapped_after" }).isExempt).toBe(false);
    expect(after("2026-03-15", "2026-03-14").isExempt).toBe(false);
  });
});
