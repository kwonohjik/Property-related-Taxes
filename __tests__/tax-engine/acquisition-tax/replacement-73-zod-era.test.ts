/**
 * 토지수용 대체취득 감면(지특법 §73) — Zod ⑨⑫ 침묵 stripping 방지 + 시점 게이트 단일 소스 anchor
 */
import { describe, it, expect } from "vitest";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { resolveReplacementEra } from "../../../lib/tax-engine/acquisition-replacement-era";

const body = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000,
  balancePaymentDate: "2025-06-10", houseCountAfter: 1, isRegulatedArea: false, areaSqm: 100,
  isReplacementReduction: true, replacementPath: "replacement", replacementStartKind: "project_notice",
  replacementStartDate: "2024-01-01", replacementCompensationTotal: 300_000_000, replacementCompensationUsed: 0,
  replacementBasisKind: "last_payment", replacementBasisDate: "2024-06-10", replacementContractDate: "2025-05-01",
  replacementIsPresale: false, replacementPresaleDate: "", replacementRegion: "same_sido", replacementInDesignatedArea: false,
  replacementIsSelfFarmer: false, replacementAbsentee: "no", replacementPriceProven: true, replacementOldStandardValue: 0,
};

describe("Zod ⑨⑫ — 신규 17칸이 스키마를 통과해 엔진에 닿는다", () => {
  it("strip되지 않고 감면까지 도달", () => {
    const parsed = acquisitionTaxInputSchema.parse(body);
    for (const k of Object.keys(body).filter((k) => k.startsWith("replacement") || k === "isReplacementReduction")) {
      expect(parsed, k).toHaveProperty(k);
    }
    expect(parsed.replacementPresaleDate).toBeUndefined(); // 빈 날짜 → undefined
    expect(parsed.replacementCompensationUsed).toBe(0); // 0은 보존(빈칸≠0)
    const r = calcAcquisitionTax(parsed as never);
    expect(r.reductionType).toBe("replacement");
    expect(r.reductionAmount).toBe(3_000_000);
  });
  it("enum 밖 값·음수 금액은 거부", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...body, replacementPath: "foo" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, replacementRegion: "seoul" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, replacementAbsentee: true }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, replacementCompensationTotal: -1 }).success).toBe(false);
  });
  it("빈칸(undefined)은 그대로 undefined — 0으로 메우지 않는다", () => {
    const { replacementCompensationUsed: _u, ...rest } = body;
    void _u;
    const parsed = acquisitionTaxInputSchema.parse(rest);
    expect(parsed.replacementCompensationUsed).toBeUndefined();
    expect(calcAcquisitionTax(parsed as never).replacementDetail?.isEligible).toBe(false);
  });
});

describe("resolveReplacementEra — 경계 당일은 새 체계", () => {
  const e = (d: string) => resolveReplacementEra(d);
  it("2011 / 2019 / 2023 경계", () => {
    expect(e("2010-12-31").era).toBe("before_2011");
    expect(e("2010-12-31").outOfRange).toBe(true);
    expect(e("2011-01-01").era).toBe("y2011_2018");
    expect(e("2018-12-31").askPriceProven).toBe(true);
    expect(e("2019-01-01").era).toBe("y2019_2022");
    expect(e("2019-01-01").askPriceProven).toBe(false);
    expect(e("2022-12-31").era).toBe("y2019_2022");
    expect(e("2023-01-01").era).toBe("y2023_on");
  });
  it("부재부동산 농지 거리 20km → 30km(2021.1.1.)", () => {
    expect(e("2020-12-31").absenteeFarmKm).toBe(20);
    expect(e("2021-01-01").absenteeFarmKm).toBe(30);
  });
});
