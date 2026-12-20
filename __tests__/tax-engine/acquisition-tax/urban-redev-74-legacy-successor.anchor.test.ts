/**
 * AR-03·AR-06 (취득세 감면 코드 리뷰 2026-12 · R2-01·R2-04) — 종전 지특법 §74① 재개발 소유자 면제.
 * - 종전 ① 「해당 사업의 대상이 되는 부동산의 소유자(상속인을 포함한다 …)」 — 정비구역지정 고시일 한정이 없다(단서 2호가 승계취득자를 전제).
 *   고시일 현재 소유자 요건은 종전 ③4·5호와 종전 ⑤3호(과세분 경감)에만 있다.
 * - 단서 2호 괄호: 승계취득일 현재 지정지역이면 「정비구역 지정」 이후 승계취득자도 승계취득자(초과액 과세) — 화면 질문 안내로 묻는다.
 * 사례: 신축 5억·59㎡ 2.8% → 산출세액 14,000,000.
 */
import { describe, it, expect } from "vitest";
import { RD_OWNER, urbanBuild } from "../_helpers/urban-redev";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";

const B = { ...RD_OWNER, urbanRedevMgmtPlanDate: "2022-12-30", minTaxSameOwnerPriorTax: 0 } as const;

describe("종전 ①(경로 ⓑ) — 고시일 지위 「해당 없음」도 면제분", () => {
  it("승계조합원 · 청산금 5천만 · 승계 당시 과표 3.5억 → 과세분 1.5억(큰 쪽) · 면제분 9,800,000 × 85% = 8,330,000 · ⑤3호 경감 없음 (종전 0)", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", {
      ...B, urbanRedevOwnerStatus: "none", urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 50_000_000, urbanRedevSuccessorPriorBase: 350_000_000,
    });
    expect(r.urbanRedevDetail?.isEligible).toBe(true);
    expect(r.urbanRedevDetail?.taxablePart).toBe(150_000_000);
    expect(r.urbanRedevDetail?.taxablePartTax).toBe(4_200_000);
    expect(r.reductionAmount).toBe(8_330_000);
    expect(r.warnings.join(" ")).toContain("고시일 현재 소유자(상속인 포함)가 아닌 경우에는 적용하지 않았습니다");
  });

  it("대조군 — 같은 입력의 고시일 소유자는 ⑤3호 과세분 경감까지 11,480,000", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", {
      ...B, urbanRedevOwnerStatus: "owner", urbanRedevHousehold: "one_house", urbanRedevIsSuccessor: true,
      urbanRedevLiquidationAmount: 50_000_000, urbanRedevSuccessorPriorBase: 350_000_000,
    });
    expect(r.reductionAmount).toBe(11_480_000);
  });

  it("고시일 뒤·사업시행인가 전 매수(승계 아님) · 청산금 1억 → 면제분 11,200,000 × 85% = 9,520,000 (종전 0)", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", {
      ...B, urbanRedevOwnerStatus: "none", urbanRedevIsSuccessor: false, urbanRedevLiquidationAmount: 100_000_000,
    });
    expect(r.reductionAmount).toBe(9_520_000);
  });

  it("AR-06 지정지역 정비구역 지정 뒤 승계 → 「예」로 답하면 초과액 과세 1.5억 (「아니오」면 청산금 5천만만)", () => {
    const x = { ...B, urbanRedevOwnerStatus: "none" as const, urbanRedevLiquidationAmount: 50_000_000, urbanRedevSuccessorPriorBase: 350_000_000 };
    expect(urbanBuild(500_000_000, 59, "2024-06-10", { ...x, urbanRedevIsSuccessor: true }).urbanRedevDetail?.taxablePart).toBe(150_000_000);
    expect(urbanBuild(500_000_000, 59, "2024-06-10", { ...x, urbanRedevIsSuccessor: false }).urbanRedevDetail?.taxablePart).toBe(50_000_000);
  });
});

describe("종전 ①(경로 ⓐ · 2020.1.1. 전 사업시행인가)", () => {
  const A = { ...RD_OWNER, urbanRedevPlanApprovalDate: "2019-12-31", minTaxSameOwnerPriorTax: 0 } as const;
  it("승계조합원 「해당 없음」 · 90㎡ · 과표 차 1억 → 면제분 11,200,000 × 85% = 9,520,000 (종전 0)", () => {
    const r = urbanBuild(500_000_000, 90, "2025-06-10", {
      ...A, urbanRedevOldScopeType: false, urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 0,
      urbanRedevSuccessorPriorBase: 400_000_000, urbanRedevOwnerStatus: "none",
    });
    expect(r.urbanRedevDetail?.route).toBe("legacy_a");
    expect(r.reductionAmount).toBe(9_520_000);
  });

  it("종전 ③4호 지름길(청산금 포함 전부 면제)은 고시일 소유자만 — 「해당 없음」 원조합원 59㎡·청산금 1억은 ① 면제분 9,520,000", () => {
    const x = { ...A, urbanRedevOldScopeType: true, urbanRedevIsSuccessor: false, urbanRedevLiquidationAmount: 100_000_000 };
    const owner = urbanBuild(500_000_000, 59, "2025-06-10", { ...x, urbanRedevOwnerStatus: "owner" });
    const none = urbanBuild(500_000_000, 59, "2025-06-10", { ...x, urbanRedevOwnerStatus: "none" });
    expect(owner.urbanRedevDetail?.formula).toContain("종전 §74③4호");
    expect(owner.reductionAmount).toBe(11_900_000); // 14,000,000 × 85%
    expect(none.urbanRedevDetail?.formula).not.toContain("종전 §74③4호");
    expect(none.reductionAmount).toBe(9_520_000);
  });
});

describe("화면 칸(⑤·④·⑧ 공용 술어) — 「해당 없음」이면 ③4호 지름길·⑤3호 세대 질문을 열지 않는다", () => {
  const form = (x: Partial<FormState>): FormState => ({
    ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: "500000000", balancePaymentDate: "2024-06-10", areaSqm: "59", houseCountAfter: "1",
    isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "owner",
    urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: "yes", urbanRedevLiquidationAmount: "50000000", urbanRedevSuccessorPriorBase: "350000000",
    ...x,
  });
  it("경로 ⓑ 과세분 있음: 소유자는 세대 질문 · 해당 없음은 없음", () => {
    expect(urbanRedevFieldFlags(form({ urbanRedevOwnerStatus: "owner" })).reliefHousehold).toBe(true);
    expect(urbanRedevFieldFlags(form({ urbanRedevOwnerStatus: "none" })).reliefHousehold).toBe(false);
    expect(urbanRedevFieldFlags(form({ urbanRedevOwnerStatus: "none" })).liquidation).toBe(true);
  });
});
