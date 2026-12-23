/**
 * anchor — 재개발 환산(§166③)의 §164⑦ 산식 괄호 단서(§164⑧ 준용) **계산** — 엔진·서버 검사.
 *
 * 분모(최초공시 당시 합계) = 취득당시 합계 + (취득당시 합계 − 전기 합계) × 보유월수 ÷ 조정월수(시행규칙 §80①1호 가목).
 * 시료 = 교재 보광동 사례: 두 합계 122,190,400 · 전기 합계 105,550,400 · 1월/12월 → 취득당시 85,034,988 · 환산취득가 141,221,534.
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 */
import { describe, it, expect } from "vitest";
import { z } from "zod";
import { computeConvertedAcquisitionPrice } from "@/lib/tax-engine/redevelopment-valuation";
import type { ConvertedAcquisitionInput } from "@/lib/tax-engine/redevelopment-valuation";
import { redevelopmentSchema } from "@/lib/api/transfer-tax-redevelopment-schema";
import { refineRedevelopment166_3Inputs } from "@/lib/api/transfer-tax-schema-redev-166-3-refines";

const base: ConvertedAcquisitionInput = {
  acquisitionDate: new Date("2005-04-09"),
  rightsValue: 219_218_500,
  managementDisposalHousingPrice: 132_000_000,
  firstDisclosureDate: new Date("2005-04-30"),
  firstDisclosureHousingPrice: 86_000_000,
  landArea: 83.2,
  landPricePerSqmAtAcq: 1_400_000,
  buildingStdPriceAtAcq: 5_710_400,
  landPricePerSqmAtFirst: 1_400_000,
  buildingStdPriceAtFirst: 5_710_400,
};
const PRIOR = { priorLandPricePerSqm: 1_200_000, priorBuildingStdPrice: 5_710_400, stdPriceAdjustMonths: 12 };
const run = (over: Partial<ConvertedAcquisitionInput>) => computeConvertedAcquisitionPrice({ ...base, ...over });

describe("엔진 — §164⑧ 준용 분모", () => {
  it("교재 보광동: 취득당시 85,034,988 · 환산취득가 141,221,534", () => {
    const r = run(PRIOR);
    expect(r.meta.numerator).toBe(85_034_988);
    expect(r.acquisitionPrice).toBe(141_221_534);
    expect(r.meta.preDisclosureStep1?.sec164_8).toMatchObject({
      priorSum: 105_550_400, holdingMonths: 1, adjustMonths: 12, denominator: 123_577_066, capApplied: false,
    });
    expect(r.meta.rationale).toContain("§164 ⑧");
  });

  it("전기 자료가 하나라도 없으면 비율 1로 계산하지 않고 오류를 낸다 — 건물 0은 자료로 본다", () => {
    expect(() => run({})).toThrow(/§164 ⑧/);
    expect(() => run({ ...PRIOR, priorBuildingStdPrice: undefined })).toThrow(/§164 ⑧/);
    expect(() => run({ ...PRIOR, stdPriceAdjustMonths: undefined })).toThrow(/§164 ⑧/);
    // 전기 합계 99,840,000 → 분모 122,190,400 + 22,350,400 ÷ 12
    expect(run({ ...PRIOR, priorBuildingStdPrice: 0 }).meta.preDisclosureStep1?.sec164_8?.denominator).toBe(124_052_933);
  });

  it("합계가 다르면 전기 자료가 와도 종전 산식 그대로", () => {
    const over = { landPricePerSqmAtAcq: 1_200_000 };
    expect(run({ ...over, ...PRIOR })).toEqual(run(over));
  });

  it("최초공시가 취득 다음 연도 말일 뒤면 비율 1(시행규칙 §80①2호) — 전기 자료가 와도 무시", () => {
    const r = run({ acquisitionDate: new Date("2003-12-31"), ...PRIOR });
    expect(r.meta.numerator).toBe(86_000_000);
    expect(r.meta.preDisclosureStep1?.sec164_8).toBeUndefined();
  });

  it("보유월수가 조정월수를 넘으면 비율은 100%까지", () => {
    const d = run({ acquisitionDate: new Date("2004-01-10"), ...PRIOR }).meta.preDisclosureStep1?.sec164_8;
    expect(d).toMatchObject({ holdingMonths: 16, capApplied: true, denominator: 122_190_400 + 16_640_000 });
  });

  it("전기가 더 높으면(하락) 분모가 작아진다 — 하한을 걸지 않는다", () => {
    expect(run({ ...PRIOR, priorLandPricePerSqm: 1_500_000 }).meta.numerator).toBe(86_490_766);
  });
});

describe("서버 검사 — 전기 자료 없는 요청 거부", () => {
  const issues = (rd: Record<string, unknown>, data: Record<string, unknown> = {}) => {
    const schema = z.object({ data: z.any() }).superRefine((v, ctx) => refineRedevelopment166_3Inputs(v.data, ctx));
    const r = schema.safeParse({
      data: {
        useEstimatedAcquisition: true, acquisitionDate: "2005-04-09",
        redevelopment: {
          subject: "apt", originalAssetType: "housing", settlementDirection: "pay",
          ...base, acquisitionDate: undefined, firstDisclosureDate: "2005-04-30", ...rd,
        },
        ...data,
      },
    });
    return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
  };

  it("없으면 거부 · 있으면 통과", () => {
    expect(issues({})).toEqual(["redevelopment.priorLandPricePerSqm"]);
    expect(issues(PRIOR)).toEqual([]);
  });
  it("2호 구간·합계 다름·실가 모드·토지 출자는 거부하지 않는다", () => {
    expect(issues({}, { acquisitionDate: "2003-02-01" })).toEqual([]);
    expect(issues({ landPricePerSqmAtAcq: 1_200_000 })).toEqual([]);
    expect(issues({}, { useEstimatedAcquisition: false })).toEqual([]);
    expect(issues({ originalAssetType: "land", landStdPriceAtAcq: 1, landStdPriceAtApproval: 1 })).toEqual([]);
  });
  it("이월과세는 증여자 취득일로 판정한다", () => {
    expect(issues({}, { acquisitionDate: "2005-04-20", carryoverTaxation: { donorAcquisitionDate: "2003-02-01" } })).toEqual([]);
    expect(issues({}, { acquisitionDate: "2008-06-01", carryoverTaxation: { donorAcquisitionDate: "2005-04-09" } }))
      .toEqual(["redevelopment.priorLandPricePerSqm"]);
  });
  it("⑫ 스키마가 새 3필드를 지우지 않는다", () => {
    const parsed = redevelopmentSchema.parse({
      subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: "2009-10-23", rightsValue: 219_218_500,
      settlementDirection: "pay", settlementAmount: 92_781_500, preApprovalExpenses: 0, originalAssetType: "housing", ...PRIOR,
    });
    expect(parsed).toMatchObject(PRIOR);
  });
});
