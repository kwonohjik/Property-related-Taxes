/**
 * 주거환경개선·재개발 감면(지특법 §74④⑤) — Zod ⑨⑫ 침묵 stripping 방지 + 시점 게이트 단일 소스(era) anchor
 */
import { describe, it, expect } from "vitest";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { resolveUrbanRedevRegime } from "../../../lib/tax-engine/acquisition-urban-redev-era";
import { ACQUISITION_REDUCTION_NAMES } from "../../../lib/tax-engine/acquisition-reduction-names";

const body = {
  propertyType: "housing", acquisitionCause: "new_construction", acquiredBy: "individual", constructionCost: 500_000_000,
  usageApprovalDate: "2024-06-10", houseCountAfter: 1, isRegulatedArea: false, areaSqm: 59, isMetropolitanRegion: false,
  isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "owner",
  urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevOwnerStatus: "owner",
  urbanRedevImproveMethod: "self_improve", urbanRedevHousehold: "one_house", urbanRedevLiquidationAmount: 100_000_000,
  urbanRedevIsSuccessor: false, urbanRedevSuccessorPriorBase: 0, urbanRedevOldScopeType: true, minTaxSameOwnerPriorTax: 0,
};

describe("Zod ⑨⑫ — 신규 12칸이 스키마를 통과해 엔진까지 닿는다", () => {
  it("strip되지 않고 감면(ⓑ 소유자 11,620,000)까지 도달", () => {
    const parsed = acquisitionTaxInputSchema.parse(body);
    for (const k of Object.keys(body).filter((k) => k.startsWith("urbanRedev") || k === "isUrbanRedevReduction")) {
      expect(parsed, k).toHaveProperty(k);
    }
    expect(parsed.urbanRedevLiquidationAmount).toBe(100_000_000);
    expect(parsed.urbanRedevIsSuccessor).toBe(false); // false는 보존
    expect(parsed.urbanRedevSuccessorPriorBase).toBe(0); // 0은 보존(빈칸≠0)
    const r = calcAcquisitionTax(parsed as never);
    expect(r.reductionType).toBe("urban_redev");
    expect(r.reductionAmount).toBe(11_620_000);
    expect(r.urbanRedevDetail?.route).toBe("legacy_bc");
  });
  it("enum 밖 값·음수 금액은 거부", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevProject: "foo" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevClause: "developer" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevOwnerStatus: true }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevHousehold: "two" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevImproveMethod: "method_1" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, urbanRedevLiquidationAmount: -1 }).success).toBe(false);
  });
  it("빈칸(undefined)·빈 날짜는 undefined — 0으로 메우지 않는다", () => {
    const { urbanRedevLiquidationAmount: _l, ...rest } = body;
    void _l;
    const parsed = acquisitionTaxInputSchema.parse({ ...rest, urbanRedevMgmtPlanDate: "" });
    expect(parsed.urbanRedevLiquidationAmount).toBeUndefined();
    expect(parsed.urbanRedevMgmtPlanDate).toBeUndefined();
    const r = calcAcquisitionTax(parsed as never);
    expect(r.urbanRedevDetail?.isEligible).toBe(false);
    expect(r.reductionAmount).toBe(0);
  });
  it("감면 이름 표기(결과 카드·계산 과정 공용)", () => {
    expect(ACQUISITION_REDUCTION_NAMES.urban_redev).toBe("주거환경개선·재개발");
  });
});

describe("resolveUrbanRedevRegime — 경계 당일은 새 체계", () => {
  const r = (o: Partial<Parameters<typeof resolveUrbanRedevRegime>[0]> & { d: string }) =>
    resolveUrbanRedevRegime({ acquisitionDate: o.d, project: "redevelopment", clause: "owner", planApprovalDate: "2021-03-01", mgmtPlanDate: "2023-05-01", ...o });
  it("취득일 2019-12-31 범위 밖 / 2020-01-01 / 2028-12-31 / 2029-01-01 일몰", () => {
    expect(r({ d: "2019-12-31" }).outOfRange).toBe("before_2020");
    expect(r({ d: "2020-01-01" }).outOfRange).toBeUndefined();
    expect(r({ d: "2028-12-31" }).outOfRange).toBeUndefined();
    expect(r({ d: "2029-01-01" }).outOfRange).toBe("sunset");
  });
  it("사업시행계획 인가 2019-12-31 → 종전(legacy_a) / 2020-01-01 → 현행", () => {
    expect(r({ d: "2025-06-10", planApprovalDate: "2019-12-31" }).route).toBe("legacy_a");
    expect(r({ d: "2025-06-10", planApprovalDate: "2020-01-01" }).route).toBe("current");
  });
  it("재개발 소유자 — 취득 2022-12-31 종전(legacy_bc) · 2023-01-01은 관리처분 인가일로 갈린다", () => {
    expect(r({ d: "2022-12-31", mgmtPlanDate: undefined }).route).toBe("legacy_bc");
    expect(r({ d: "2023-01-01", mgmtPlanDate: undefined }).route).toBeUndefined(); // 인가일 필요
    expect(r({ d: "2023-01-01", mgmtPlanDate: undefined }).needsMgmtDate).toBe(true);
    expect(r({ d: "2023-01-01", mgmtPlanDate: "2022-12-31" }).route).toBe("legacy_bc");
    expect(r({ d: "2023-01-01", mgmtPlanDate: "2023-01-01" }).route).toBe("current");
  });
  it("§180 종전 단서 — 취득 2022-12-31 이하 또는 2023 전 관리처분 재개발 소유자", () => {
    expect(r({ d: "2022-12-31", project: "housing_improvement" }).stackWithOthers).toBe(true);
    expect(r({ d: "2023-01-01", project: "housing_improvement" }).stackWithOthers).toBe(false);
    expect(r({ d: "2024-01-01", mgmtPlanDate: "2022-12-31" }).stackWithOthers).toBe(true);
    expect(r({ d: "2024-01-01", mgmtPlanDate: "2023-01-01" }).stackWithOthers).toBe(false);
  });
  it("상속인 포함 — 현행 경로 2022-12-31 허용 / 2023-01-01~2025-12-31 불허 / 2026-01-01 허용 · 종전 경로 항상 허용", () => {
    const h = (d: string) => r({ d, project: "housing_improvement" }).heirAllowed;
    expect([h("2022-12-31"), h("2023-01-01"), h("2025-12-31"), h("2026-01-01")]).toEqual([true, false, false, true]);
    expect(r({ d: "2025-12-31", mgmtPlanDate: "2022-12-31" }).heirAllowed).toBe(true);
  });
  it("주거환경개선 체비지·보류지는 인가일 게이트가 없다", () => {
    const x = resolveUrbanRedevRegime({ acquisitionDate: "2025-06-10", project: "housing_improvement", clause: "developer_reserved" });
    expect(x.needsPlanDate).toBe(false);
    expect(x.route).toBe("current");
  });
});
