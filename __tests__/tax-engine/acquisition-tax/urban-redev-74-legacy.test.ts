/**
 * 주거환경개선·재개발 감면 종전 규정 경로(Q-1) — 계획서 §8 #13 · #14 · #14-2~#14-5 + 경로 판정
 * ⓐ 2020.1.1. 전 사업시행계획 인가(종전 §74①·③) · ⓑ 2023.1.1. 전 관리처분 인가 재개발 소유자 · ⓒ 2020~2022 취득 재개발 소유자
 * baseline: A 5억·59㎡ 신축 14,000,000 / 교육세 800,000 · L 5억·90㎡ 14,000,000 / 6호 1,000,000 / 800,000 · J 9억·84㎡ 25,200,000 / 1,440,000
 */
import { describe, it, expect } from "vitest";
import { RD_OWNER, urbanBuild, urbanBuy } from "../_helpers/urban-redev";
import { replBuy } from "../_helpers/replacement";

const D = "2025-06-10";
const PRIOR0 = { minTaxSameOwnerPriorTax: 0 } as const;
/** ⓑ: 사업시행인가 2021 · 관리처분 인가 2022-12-30 · 취득 2024 */
const B_OWNER = { ...RD_OWNER, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, ...PRIOR0 } as const;
/** ⓐ: 사업시행인가 2019-12-31 · 대상 유형 해당 */
const A_OWNER = {
  ...RD_OWNER, urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true, urbanRedevIsSuccessor: false, ...PRIOR0,
} as const;

describe("경로 ⓑ — 재개발 원조합원 · 관리처분 인가 2022-12-30 · 취득 2024", () => {
  it("#13 청산금 1억 · 1주택 — 과세분 2,800,000 → 75% 경감 2,100,000 · 면제분 11,200,000 × 85% = 9,520,000", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 100_000_000 });
    const d = r.urbanRedevDetail!;
    expect(d.route).toBe("legacy_bc");
    expect(d.stackWithOthers).toBe(true);
    expect([d.taxablePart, d.taxablePartTax, d.exemptTax]).toEqual([100_000_000, 2_800_000, 11_200_000]);
    expect(r.reductionType).toBe("urban_redev");
    expect(r.reductionAmount).toBe(11_620_000);
    // 교육세 800,000 = 면제분 640,000 × 85% + 과세분 160,000 × 75%
    expect(r.localEducationTaxReduction).toBe(544_000 + 120_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(14_800_000 - 11_620_000 - 664_000);
  });
  it("청산금 0 — 과세분이 없으면 전부 면제 → 85%", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 0 });
    expect(r.reductionAmount).toBe(11_900_000);
    expect(r.urbanRedevDetail?.reductionRate).toBe(0.85);
  });
  it("200만원 이하 — 면제분 면제 유지(M 5천만) · 과세분은 경감", () => {
    const r = urbanBuild(50_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 10_000_000 });
    // 세액 1,400,000 · 과세분 10,000,000 × 2.8% = 280,000 → 75% 경감 210,000 · 면제분 1,120,000 면제 유지
    expect(r.urbanRedevDetail?.minTaxApplied).toBe(false);
    expect(r.reductionAmount).toBe(1_120_000 + 210_000);
  });
  it("#14-5 승계조합원 — 청산금 5천만 · 초과액 1.5억(과표 5억 − 승계 당시 3.5억) → 큰 쪽 1.5억 과세분 4,200,000", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", {
      ...B_OWNER, urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 50_000_000, urbanRedevSuccessorPriorBase: 350_000_000,
    });
    expect(r.urbanRedevDetail?.taxablePart).toBe(150_000_000);
    expect(r.urbanRedevDetail?.taxablePartTax).toBe(4_200_000);
    // 청산금이 더 크면 청산금
    const liqBigger = urbanBuild(500_000_000, 59, "2024-06-10", {
      ...B_OWNER, urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 200_000_000, urbanRedevSuccessorPriorBase: 450_000_000,
    });
    expect(liqBigger.urbanRedevDetail?.taxablePart).toBe(200_000_000);
    expect(r.urbanRedevDetail?.warnings.join(" ")).toContain("큰 쪽을 과세분으로");
  });
  it("과세분 경감 — 세대 other · 85㎡ 초과는 경감 없이 면제분만", () => {
    const base = { ...B_OWNER, urbanRedevLiquidationAmount: 100_000_000 };
    const other = urbanBuild(500_000_000, 59, "2024-06-10", { ...base, urbanRedevHousehold: "other" });
    expect(other.reductionAmount).toBe(9_520_000);
    const big = urbanBuild(500_000_000, 90, "2024-06-10", base);
    expect(big.reductionAmount).toBe(9_520_000);
  });
  it("ⓑ 상속인 — 종전 ① 「상속인을 포함한다. 이하 이 조에서 같다」 → 소유자와 같은 경감(#13과 동일 11,620,000)", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevOwnerStatus: "heir", urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.urbanRedevDetail?.route).toBe("legacy_bc");
    expect(r.reductionAmount).toBe(11_620_000);
  });
  it("미입력은 불성립 사유 — 청산금 · 승계 여부 · 승계 당시 과표 · 세대", () => {
    const noLiq = urbanBuild(500_000_000, 59, "2024-06-10", B_OWNER);
    expect(noLiq.reductionAmount).toBe(0);
    expect(noLiq.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("청산금 부담액");
    const noSucc = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevIsSuccessor: undefined, urbanRedevLiquidationAmount: 0 });
    expect(noSucc.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("승계취득 여부");
    const noPrior = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 0 });
    expect(noPrior.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("승계취득 당시");
    const noHousehold = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevLiquidationAmount: 100_000_000, urbanRedevHousehold: undefined });
    expect(noHousehold.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("세대의 주택 보유");
  });
  it("관리처분 인가 2023-01-01은 현행 ⑤3호 / 2022-12-31은 종전", () => {
    const cur = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevMgmtPlanDate: "2023-01-01", urbanRedevLiquidationAmount: 100_000_000 });
    expect(cur.urbanRedevDetail?.route).toBe("current");
    expect(cur.reductionAmount).toBe(10_500_000);
    const old = urbanBuild(500_000_000, 59, "2024-06-10", { ...B_OWNER, urbanRedevMgmtPlanDate: "2022-12-31", urbanRedevLiquidationAmount: 100_000_000 });
    expect(old.urbanRedevDetail?.route).toBe("legacy_bc");
  });
});

describe("경로 ⓒ — 재개발 원조합원 · 취득 2020~2022", () => {
  it("#14-4 J 9억·84㎡ · 청산금 2억 · 1주택 — 과세분 5,600,000 → 50% 경감 2,800,000 · 면제분 19,600,000 × 85% = 16,660,000", () => {
    const r = urbanBuild(900_000_000, 84, "2022-06-10", { ...RD_OWNER, urbanRedevMgmtPlanDate: undefined, urbanRedevIsSuccessor: false, ...PRIOR0, urbanRedevLiquidationAmount: 200_000_000 });
    expect(r.urbanRedevDetail?.route).toBe("legacy_bc");
    expect([r.urbanRedevDetail?.taxablePartTax, r.urbanRedevDetail?.exemptTax]).toEqual([5_600_000, 19_600_000]);
    expect(r.reductionAmount).toBe(19_460_000);
    expect(r.urbanRedevDetail?.warnings.join(" ")).toContain("명시되어 있지 않습니다");
  });
  it("6호 농특세 — 면제분·과세분 과표를 나눠 감면율을 건다(L 90㎡)", () => {
    // 85㎡ 초과는 경감 없음 → 과세분 경감 0 · 면제분만. 6호 과표 1,000만 중 과세분 200만(청산금 1억 × 2%) · 면제분 800만
    const r = urbanBuild(500_000_000, 90, "2022-06-10", { ...RD_OWNER, urbanRedevMgmtPlanDate: undefined, urbanRedevIsSuccessor: false, ...PRIOR0, urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.reductionAmount).toBe(9_520_000);
    // 6호: 200만 + (800만 − 680만) = 320만 × 10% = 32만 → 감면 100만 − 32만 = 68만
    expect(r.ruralSpecialTaxReduction).toBe(680_000);
    expect(r.localEducationTaxReduction).toBe(544_000);
    expect(r.totalTaxAfterReduction).toBe(15_800_000 - 9_520_000 - 544_000 - 680_000);
  });
});

describe("경로 ⓐ — 사업시행계획 인가 2019-12-31 (종전 §74①·③)", () => {
  it("#14 재개발 소유자 · 대상 유형 · A(59㎡) — 종전 ③4호 전부 면제 → §177의2 85%", () => {
    const r = urbanBuild(500_000_000, 59, D, A_OWNER);
    expect(r.urbanRedevDetail?.route).toBe("legacy_a");
    expect(r.urbanRedevDetail?.formula).toContain("③4호");
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([11_900_000, 680_000, 2_220_000]);
  });
  it("#14-2 같은 조건 · L(90㎡) · 청산금 1억 — 종전 ① 면제분 11,200,000 × 85% = 9,520,000 · 과세분 2,800,000 과세", () => {
    const r = urbanBuild(500_000_000, 90, D, { ...A_OWNER, urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.urbanRedevDetail?.formula).not.toContain("③4호");
    expect([r.urbanRedevDetail?.exemptTax, r.urbanRedevDetail?.taxablePartTax]).toEqual([11_200_000, 2_800_000]);
    expect(r.reductionAmount).toBe(9_520_000);
    // 6호 1,000,000 → 과표 1,000만 중 과세분 200만 · 면제분 800만 × 15% = 120만 → (200+120)만 × 10% = 32만 → 감면 68만
    expect([r.localEducationTaxReduction, r.ruralSpecialTaxReduction]).toEqual([544_000, 680_000]);
    // 2025 취득 · 부칙 §11① 밖 · 90㎡ — 농특세령 §4⑦5호에 「제74조제1항」이 없어 감면분 농특세 9,520,000 × 20% = 1,904,000(농특세법 §5①1호 · Q-1)
    expect(r.ruralSpecialTaxOnReduction).toBe(1_904_000);
    expect(r.totalTaxAfterReduction).toBe(5_056_000 + 1_904_000);
  });
  it("ⓐ 상속인 — 종전 ③4호 전부 면제 → 85% (#14와 동일)", () => {
    const r = urbanBuild(500_000_000, 59, D, { ...A_OWNER, urbanRedevOwnerStatus: "heir" });
    expect(r.urbanRedevDetail?.route).toBe("legacy_a");
    expect(r.urbanRedevDetail?.formula).toContain("③4호");
    expect(r.reductionAmount).toBe(11_900_000);
  });
  it("대상 유형이 아니면 ③4호 대신 종전 ① 면제분(청산금 과세분 제외)", () => {
    const r = urbanBuild(500_000_000, 59, D, { ...A_OWNER, urbanRedevOldScopeType: false, urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.reductionAmount).toBe(9_520_000);
  });
  it("승계취득자는 ③4호(고시일 소유자)가 아니라 종전 ① — 초과액이 과세분", () => {
    const r = urbanBuild(500_000_000, 59, D, {
      ...A_OWNER, urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 0, urbanRedevSuccessorPriorBase: 400_000_000,
    });
    expect(r.urbanRedevDetail?.taxablePart).toBe(100_000_000);
    expect(r.reductionAmount).toBe(9_520_000);
  });
  it("#14-3 재개발 시행자 체비지·보류지 — 종전 ① 면제 → 산출세액 × 85%", () => {
    const r = urbanBuy(500_000_000, 59, D, {
      urbanRedevProject: "redevelopment", urbanRedevClause: "developer_reserved", urbanRedevPlanApprovalDate: "2019-12-31",
      urbanRedevMgmtPlanDate: undefined, ...PRIOR0,
    });
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.reductionAmount).toBe(4_250_000);
    expect(r.urbanRedevDetail?.formula).toContain("종전 §74① 재개발 시행자 체비지·보류지 면제");
  });
  it("재개발 시행자 대지 조성 부동산 — 종전 ③1호 75%(대상 유형 해당) / 아니면 불성립", () => {
    const body = { urbanRedevProject: "redevelopment", urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2019-12-31" } as const;
    const ok = urbanBuy(300_000_000, 0, D, { ...body, propertyType: "land", areaSqm: undefined, urbanRedevOldScopeType: true });
    expect(ok.reductionAmount).toBe(9_000_000);
    const no = urbanBuy(300_000_000, 0, D, { ...body, propertyType: "land", areaSqm: undefined, urbanRedevOldScopeType: false });
    expect(no.reductionAmount).toBe(0);
    const unset = urbanBuy(300_000_000, 0, D, { ...body, propertyType: "land", areaSqm: undefined });
    expect(unset.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("대상 유형");
  });
  it("주거환경개선 시행자 주택(종전 ③3호 75%) · 소유자(종전 ③5호 면제 → 85%)", () => {
    const hi = urbanBuild(500_000_000, 59, D, {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true,
    });
    expect(hi.reductionAmount).toBe(10_500_000);
    const owner = urbanBuild(500_000_000, 59, D, {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "owner", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true,
      urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve", ...PRIOR0,
    });
    expect(owner.reductionAmount).toBe(11_900_000);
    const notScope = urbanBuild(500_000_000, 59, D, {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "owner", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: false,
      urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve", ...PRIOR0,
    });
    expect(notScope.reductionAmount).toBe(0);
  });
  it("주거환경개선 체비지·보류지(④2호)는 인가일과 무관하게 현행 75%", () => {
    const r = urbanBuild(500_000_000, 59, D, { urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_reserved", urbanRedevPlanApprovalDate: "2019-12-31" });
    expect(r.urbanRedevDetail?.route).toBe("current");
    expect(r.reductionAmount).toBe(10_500_000);
  });
  it("대상 유형 미입력은 불성립 사유", () => {
    const r = urbanBuild(500_000_000, 59, D, { ...A_OWNER, urbanRedevOldScopeType: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("대상 유형");
  });
  it("V-10 겹침 — 인가 2019-12-31 · 관리처분 2022-12-30 · 취득 2023 이후: 종전 ①·③ 경로 + 확인 필요", () => {
    const r = urbanBuild(500_000_000, 59, D, { ...A_OWNER, urbanRedevMgmtPlanDate: "2022-12-30" });
    expect(r.urbanRedevDetail?.route).toBe("legacy_a");
    expect(r.urbanRedevDetail?.stackWithOthers).toBe(true);
    expect(r.urbanRedevDetail?.warnings.join(" ")).toContain("두 경과조치가 겹칩니다");
  });
});

describe("종전 경로 × 다른 감면", () => {
  it("ⓑ 소유자 면제분·과세분 — 다른 감면(생애최초 · 매매)은 남은 세액에 순차 적용", () => {
    // 매매 5억 1% = 5,000,000 · 청산금 1억 → 과세분 1,000,000 → 75% 경감 750,000 · 면제분 4,000,000 × 85% = 3,400,000 → 감면 4,150,000 → 남은 850,000
    const r = urbanBuy(500_000_000, 59, "2022-08-10", { ...RD_OWNER, urbanRedevMgmtPlanDate: undefined, urbanRedevIsSuccessor: false, urbanRedevLiquidationAmount: 100_000_000, isFirstHome: true, ...PRIOR0 });
    expect(r.urbanRedevDetail?.amount).toBe(4_150_000);
    expect(r.stackedReduction?.remainingTax).toBe(850_000);
    expect(r.stackedReduction?.type).toBe("first_home");
    expect(r.reductionAmount).toBe(5_000_000);
  });
  it("§73 대체취득이 함께 성립한 취득(2023+ · 종전 ① 소유자 면제분 나눔)은 남은 세액에서 계산하지 않고 불성립 + 확인 필요", () => {
    const r = replBuy(500_000_000, 300_000_000, D, {
      acquisitionCause: "purchase", isUrbanRedevReduction: true, urbanRedevPlanApprovalDate: "2019-12-31", ...RD_OWNER, urbanRedevMgmtPlanDate: "2023-05-01",
      urbanRedevOldScopeType: false, urbanRedevIsSuccessor: false, urbanRedevLiquidationAmount: 100_000_000, ...PRIOR0, houseCountAfter: 1,
    });
    expect(r.replacementDetail?.isEligible).toBe(true);
    expect(r.urbanRedevDetail?.isEligible).toBe(false);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("면제분·과세분 나눔");
  });
});
