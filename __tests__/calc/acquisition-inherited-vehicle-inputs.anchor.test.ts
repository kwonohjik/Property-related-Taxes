/**
 * 사용할 수 없는 차량의 상속 비과세 화면 입력 — 초기값·복원·④ 변환·⑧↔⑫ 일치
 */
import { expect, it } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { isInheritedVehicleExemptForm } from "@/lib/calc/acquisition-inherited-vehicle-fields";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const car = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "inheritance", acquiredBy: "individual",
  balancePaymentDate: "2026-03-15", inheritedVehicleExempt: "scrapped_after", vehicleDeregistrationDate: "2026-09-30", ...p,
});
const parse = (f: FormState) => acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
const run = (f: FormState) => calcAcquisitionTax(acquisitionTaxInputSchema.parse(buildAcquisitionTaxBody(f)) as AcquisitionTaxInput);
const sent = (f: FormState) => {
  const b = buildAcquisitionTaxBody(f);
  return [b.inheritedVehicleExempt, b.vehicleDeregistrationDate, b.hasOverseasHeir];
};

it("초기값·복원", () => {
  const pick = (f: FormState) => [f.inheritedVehicleExempt, f.vehicleDeregistrationDate, f.hasOverseasHeir];
  expect(pick(INITIAL_FORM)).toEqual(["", "", false]);
  expect(pick(normalizeAcquisitionForm({} as never))).toEqual(["", "", false]);
  expect(pick(normalizeAcquisitionForm({ inheritedVehicleExempt: "destroyed", vehicleDeregistrationDate: "2026-01-02", hasOverseasHeir: true } as never)))
    .toEqual(["destroyed", "2026-01-02", true]);
});

it("비과세면 시가표준액 없이 계산하고, 과세면 시가표준액을 요구한다", () => {
  expect([validateStep(1, car()), run(car()).isExempt]).toEqual([null, true]);
  for (const p of [{ inheritedVehicleExempt: "" }, { vehicleDeregistrationDate: "2026-10-01" }]) {
    expect(validateStep(1, car(p)), JSON.stringify(p)).toMatch(/시가표준액을 입력하세요/);
    const priced = car({ ...p, standardValue: "10,000,000" });
    expect([validateStep(1, priced), run(priced).acquisitionTax]).toEqual([null, 700_000]);
  }
});

it.each([
  [{ vehicleDeregistrationDate: "" }, /말소등록일을 입력/], [{ balancePaymentDate: "" }, /상속개시일을 입력/],
  [{ vehicleDeregistrationDate: "2026-03-14" }, /보다 빠릅니다/],
] as const)("⑧↔⑫ %o", (p, msg) => {
  const f = car({ ...p, standardValue: "10,000,000" });
  expect(validateStep(1, f)).toMatch(msg);
  expect(parse(f).success).toBe(false);
  expect(isInheritedVehicleExemptForm(f)).toBe(false);
});

it("숨은 칸에 남은 값은 보내지 않는다", () => {
  expect(sent(car({ hasOverseasHeir: true }))).toEqual(["scrapped_after", "2026-09-30", true]);
  // 외국 주소는 차량 사유와 무관하게 상속 전체에 보낸다(§20① 신고기한)
  expect(sent(car({ inheritedVehicleExempt: "destroyed", hasOverseasHeir: true }))).toEqual(["destroyed", undefined, true]);
  for (const p of [
    { acquisitionCause: "purchase" }, { propertyType: "machinery", nonRealtyKind: "machinery_registered" },
    { nonRealtyKind: "vehicle_non_car" }, { nonRealtyKind: "car_motorcycle_small" }, { nonRealtyKind: "" },
  ]) expect(sent(car(p)), JSON.stringify(p)).toEqual([undefined, undefined, undefined]);
});
