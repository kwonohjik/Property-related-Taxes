/**
 * A-4 — 전세사기피해주택 재산세 경감 조항: 2027년 과세분부터 지방세특례제한법 §36의4③(2026년까지 ②).
 * 법률 제22178호가 ②(취득세 추징)를 신설해 재산세 경감이 ③으로 옮겨졌다(MST 294285 · 2026년 시행본 MST 281907은 ②).
 * 세액은 바뀌지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

function calc(targetDate: string, extra: Partial<PropertyTaxInput> = {}) {
  return calculatePropertyTax({
    objectType: "housing",
    publishedPrice: 300_000_000,
    isUrbanArea: true,
    targetDate,
    isJeonseFraudVictimHouse: true,
    jeonseFraudExclusiveArea: 59.99,
    jeonseFraudFirstLiabilityYear: 2026,
    ...extra,
  });
}

const text = (r: ReturnType<typeof calc>) => [...r.legalBasis, ...r.warnings].join("\n");

describe("PT3 — 과세연도별 항 번호", () => {
  it.each(["2027-01-01", "2027-06-01"])("PT3-A1 %s → §36의4③", (d) => {
    const r = calc(d);
    expect(r.legalBasis).toContain("지방세특례제한법 §36의4③");
    expect(text(r)).not.toContain("§36의4②");
    expect(r.determinedTax).toBe(135_000);
  });

  it.each(["2026-06-01", "2026-12-31"])("PT3-A2 %s → §36의4②(불변)", (d) => {
    const r = calc(d);
    expect(r.legalBasis).toContain("지방세특례제한법 §36의4②");
    expect(text(r)).not.toContain("§36의4③");
    expect(r.determinedTax).toBe(135_000);
  });

  it("입력 누락 안내도 과세연도의 항 번호를 쓴다", () => {
    const r = calc("2027-06-01", { jeonseFraudExclusiveArea: undefined });
    expect(text(r)).toContain("§36의4③");
    expect(text(r)).not.toContain("§36의4②");
  });

  it("1세대 1주택 특례세율과 겹친 결과의 법령 근거", () => {
    const r = calc("2027-06-01", { isOneHousehold: true });
    expect(r.jeonseFraudReduction?.duplicate).toBeDefined();
    expect(r.legalBasis).toContain("지방세특례제한법 §36의4③");
    expect(r.legalBasis).not.toContain("지방세특례제한법 §36의4②");
  });
});
