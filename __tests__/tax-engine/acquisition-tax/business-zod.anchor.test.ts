/** ⑫ Zod — 사업용 감면 3종 필드 전수가 스키마를 통과하고 키가 그대로 남는다 (침묵 stripping 방지) */
import { describe, it, expect } from "vitest";
import { acquisitionTaxInputSchema } from "../../../lib/validators/acquisition-input";
import { su, fr, kc } from "./business-fixtures";

const base = { propertyType: "building", acquisitionCause: "purchase", reportedPrice: 300_000_000, acquiredBy: "corporation", balancePaymentDate: "2026-12-15", houseCountAfter: 1 };

describe("⑫ 사업용 감면 Zod 컴패니언", () => {
  it("3종 필드 전수 — 파싱 성공 · 키 보존", () => {
    const body = {
      ...base, ...kc({ knowledgeCenterRegionCode: "41110", knowledgeCenterSme: true, knowledgeCenterFirstSale: true, knowledgeCenterApprovalDate: "2026-03-01" }),
      ...su({ startupKind: "startup_venture", ventureConfirmDate: "2023-06-01", startupVentureQualified: true }),
      ...fr({ factoryRelocTrialRunDays: 10, factoryRelocJustCause: true, factoryRelocValueBasis: "standard_value", factoryRelocOldTotal: 1, factoryRelocNewLandTotal: 2, factoryRelocNewBuildingTotal: 3 }),
    };
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    for (const k of Object.keys(body)) expect((parsed.data as Record<string, unknown>)[k], k).toBeDefined();
  });
  it("잘못된 값은 거부 — 시운전 일수 소수 · 날짜 형식 · 업종 enum · 시군구 코드", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...base, factoryRelocTrialRunDays: 1.5 }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...base, startupDate: "2022/03/01" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...base, startupIndustry: "retail" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...base, knowledgeCenterRegionCode: "서울" }).success).toBe(false);
  });
  it("빈 문자열 날짜는 undefined로 — 엔진이 입력 필요로 처리", () => {
    const parsed = acquisitionTaxInputSchema.safeParse({ ...base, startupDate: "", factoryRelocOldClosedDate: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.startupDate).toBeUndefined();
  });
});
