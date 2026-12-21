/**
 * 감면분 농어촌특별세 비과세 else 회귀 가드 — `computeReductionSurtax`의 마지막 else로 떨어지면 감면세액 × 20%가 부과된다
 * (계획 D-5). 세 타입(§58의2·§58의3·§80)이 명시 비과세 분기를 타는지, 6호 재적용 목록에 들어 있는지 고정한다.
 */
import { describe, it, expect } from "vitest";
import { computeReductionSurtax } from "../../../lib/tax-engine/acquisition-reduction-surtax";
import type { AcquisitionReductionType } from "../../../lib/tax-engine/types/acquisition.types";
import { bought, built, kc, su, fr, SGG } from "./business-fixtures";

const call = (reductionType: AcquisitionReductionType, extra: object = {}) =>
  computeReductionSurtax({
    reductionType, reductionAmount: 10_000_000, reductionRate: 0.5, localEducationTax: 1_000_000, propertyType: "building",
    ruralSpecialTax: 500_000, ruralSpecialTaxBase: 5_000_000, acquisitionDate: "2026-12-15", ...extra,
  });

describe("감면분 농특세 비과세 — 명시 분기", () => {
  it.each(["knowledge_center", "startup", "factory_relocation"] as const)("%s → 감면분 농특세 0 · 근거 명시 · 6호 재적용", (t) => {
    const r = call(t);
    expect(r.ruralSpecialTaxOnReduction).toBe(0);
    expect(r.legalBasis.join(" ")).toContain("농어촌특별세");
    expect(r.ruralSpecialTaxReduction).toBeGreaterThan(0); // R × 율을 다시 적용 — 6호 목록에 포함
    expect(r.localEducationTaxReduction).toBe(500_000);
  });
  it("대조군 — 비과세 분기가 없는 감면(국가유공자 · 초과액 없음)은 건물에서 20%가 부과된다(else 경로 실재)", () => {
    expect(call("veteran_loan").ruralSpecialTaxOnReduction).toBe(2_000_000);
  });
  it("§58의3 근거 — 2024.1.1. 전 취득은 §4 3호 · 이후 4의2호", () => {
    expect(call("startup", { acquisitionDate: "2023-12-31" }).legalBasis.join(" ")).toContain("§4 3호");
    expect(call("startup", { acquisitionDate: "2024-01-01" }).legalBasis.join(" ")).toContain("4의2호");
  });
  it("§80 초과액 경로도 감면분 농특세 0", () => {
    const r = call("factory_relocation", { excessSurtax: { localEducationTaxReduction: 300_000, ruralSpecialTaxReduction: 100_000 } });
    expect(r.ruralSpecialTaxOnReduction).toBe(0);
    expect(r.localEducationTaxReduction).toBe(300_000);
    expect(r.ruralSpecialTaxReduction).toBe(100_000);
  });
});

describe("엔진 끝단 — 3종 모두 감면분 농특세 0 (토지·건물)", () => {
  it("건물 §58의2 · §58의3 · §80 / 토지 §58의3 · §80", () => {
    const rs = [
      built(1_000_000_000, kc({ knowledgeCenterRegionCode: SGG.nonCapital })),
      built(1_000_000_000, su()),
      bought("building", 800_000_000, fr()),
      bought("land", 300_000_000, su()),
      bought("land", 1_200_000_000, fr()),
    ];
    for (const r of rs) {
      expect(r.reductionAmount).toBeGreaterThan(0);
      expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    }
  });
});
