/**
 * 주거환경개선·재개발 감면(지특법 §74④⑤ 현행) — 계획서 §8 케이스 매트릭스 #1~#12 · #15~#19 + 경계값
 * baseline(감면 전)은 엔진 실측, 감면액은 계획서 손계산과 대조(개인 · 비조정 · 1주택 · 취득 2025-06-10)
 */
import { describe, it, expect } from "vitest";
import { HI_OWNER, RD_OWNER, urbanBuild, urbanBuy } from "../_helpers/urban-redev";
import { replBuy } from "../_helpers/replacement";

const D = "2025-06-10";
const HI_SELF = { ...HI_OWNER, urbanRedevImproveMethod: "self_improve" } as const;
const off = { isUrbanRedevReduction: false };

describe("baseline — 감면 전 세액이 계획서 표와 같다", () => {
  it.each([
    ["A 5억·59㎡", 500_000_000, 59, 14_000_000, 0, 800_000],
    ["B 1억·84㎡", 100_000_000, 84, 2_800_000, 0, 160_000],
    ["J 9억·84㎡", 900_000_000, 84, 25_200_000, 0, 1_440_000],
    ["L 5억·90㎡", 500_000_000, 90, 14_000_000, 1_000_000, 800_000],
    ["M 5천만·59㎡", 50_000_000, 59, 1_400_000, 0, 80_000],
  ])("%s", (_n, price, area, tax, rural, edu) => {
    const r = urbanBuild(price, area, D, off);
    expect([r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax]).toEqual([tax, rural, edu]);
    expect(r.reductionAmount).toBe(0);
    expect(r.urbanRedevDetail).toBeUndefined();
  });
});

describe("④3호 주거환경개선 소유자 면제 → §177의2", () => {
  it("#1 스스로 개량 A — 1,400만 > 200만 → 85%", () => {
    const r = urbanBuild(500_000_000, 59, D, HI_SELF);
    expect(r.reductionType).toBe("urban_redev");
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([11_900_000, 680_000, 2_220_000]);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0); // 농특세령 §4④ 감면분 비과세
    expect(r.urbanRedevDetail?.minTaxApplied).toBe(true);
    expect(r.urbanRedevDetail?.reductionRate).toBe(0.85);
  });
  it("#2 제4호 방법 84㎡ B — 280만 > 200만 → 85%", () => {
    const r = urbanBuild(100_000_000, 84, D, { ...HI_OWNER, urbanRedevImproveMethod: "method_4" });
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([2_380_000, 136_000, 444_000]);
  });
  it("#3 스스로 개량 M — 140만 ≤ 200만 → 면제 유지", () => {
    const r = urbanBuild(50_000_000, 59, D, HI_SELF);
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([1_400_000, 80_000, 0]);
    expect(r.urbanRedevDetail?.minTaxApplied).toBe(false);
    expect(r.urbanRedevDetail?.reductionRate).toBe(1);
  });
  it("#4 제4호 방법 85.00㎡ 통과 / 85.01㎡ 불성립 — 스스로 개량은 면적 무관(D-5)", () => {
    const ok = urbanBuild(500_000_000, 85, D, { ...HI_OWNER, urbanRedevImproveMethod: "method_4" });
    expect(ok.reductionType).toBe("urban_redev");
    const over = urbanBuild(500_000_000, 85.01, D, { ...HI_OWNER, urbanRedevImproveMethod: "method_4" });
    expect(over.reductionAmount).toBe(0);
    expect(over.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("85㎡를 넘습니다");
    expect(urbanBuild(500_000_000, 85.01, D, HI_SELF).reductionType).toBe("urban_redev");
    // 면적은 round2 뒤 비교 — 85.004 → 85.00
    expect(urbanBuild(500_000_000, 85.004, D, { ...HI_OWNER, urbanRedevImproveMethod: "method_4" }).reductionType).toBe("urban_redev");
  });
  it("#5 스스로 개량 L(90㎡) — 면적 무관 · 6호 농특세 감면 재계산", () => {
    const r = urbanBuild(500_000_000, 90, D, HI_SELF);
    // 6호 과표 2% 치환 1,000만 → 85% 감면 뒤 150만 × 10% = 15만 → 6호 감면 85만
    expect([r.reductionAmount, r.localEducationTaxReduction, r.ruralSpecialTaxReduction]).toEqual([11_900_000, 680_000, 850_000]);
    expect(r.totalTaxAfterReduction).toBe(15_800_000 - 11_900_000 - 680_000 - 850_000);
  });
  it("미입력은 불성립 사유 — 개량 방법·지위·합산분", () => {
    const base = { urbanRedevProject: "housing_improvement", urbanRedevClause: "owner", urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve" } as const;
    const noPrior = urbanBuild(50_000_000, 59, D, base);
    expect(noPrior.reductionAmount).toBe(0);
    expect(noPrior.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("입력해야 최소납부");
    const noMethod = urbanBuild(500_000_000, 59, D, { ...HI_OWNER, urbanRedevImproveMethod: undefined });
    expect(noMethod.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("개량 방법");
    const noStatus = urbanBuild(500_000_000, 59, D, { ...HI_SELF, urbanRedevOwnerStatus: undefined });
    expect(noStatus.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("지위");
    expect(urbanBuild(500_000_000, 59, D, { ...HI_SELF, urbanRedevOwnerStatus: "none" }).reductionAmount).toBe(0);
  });
});

describe("⑤3호 재개발 소유자 1가구 1주택", () => {
  it("#6 가목 59㎡(일시적 2주택 포함) A — 75%", () => {
    for (const h of ["one_house", "temp_two"] as const) {
      const r = urbanBuild(500_000_000, 59, D, { ...RD_OWNER, urbanRedevHousehold: h });
      expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([10_500_000, 600_000, 3_700_000]);
      expect(r.urbanRedevDetail?.reductionRate).toBe(0.75);
    }
  });
  it("#7 나목 84㎡ J — 50%", () => {
    const r = urbanBuild(900_000_000, 84, D, RD_OWNER);
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([12_600_000, 720_000, 13_320_000]);
  });
  it("#8 60.00㎡ → 75% / 60.01㎡ → 50% / 85.00 통과 / 85.01 불성립", () => {
    expect(urbanBuild(500_000_000, 60, D, RD_OWNER).reductionAmount).toBe(10_500_000);
    expect(urbanBuild(500_000_000, 60.01, D, RD_OWNER).reductionAmount).toBe(7_000_000);
    expect(urbanBuild(500_000_000, 60.004, D, RD_OWNER).reductionAmount).toBe(10_500_000);
    expect(urbanBuild(500_000_000, 85, D, RD_OWNER).reductionAmount).toBe(7_000_000);
    expect(urbanBuild(500_000_000, 85.01, D, RD_OWNER).reductionAmount).toBe(0);
  });
  it("#9 L(90㎡) 또는 세대 other → 불성립 · 미입력 사유", () => {
    expect(urbanBuild(500_000_000, 90, D, RD_OWNER).reductionAmount).toBe(0);
    const other = urbanBuild(500_000_000, 59, D, { ...RD_OWNER, urbanRedevHousehold: "other" });
    expect(other.reductionAmount).toBe(0);
    expect(other.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("1가구 1주택");
    const none = urbanBuild(500_000_000, 59, D, { ...RD_OWNER, urbanRedevHousehold: undefined });
    expect(none.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("세대의 주택 보유");
    const noMgmt = urbanBuild(500_000_000, 59, D, { ...RD_OWNER, urbanRedevMgmtPlanDate: undefined });
    expect(noMgmt.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("관리처분계획 인가일");
  });
});

describe("시행자 취득", () => {
  it("#10 ④1호 시행자 대지조성 A — 75%", () => {
    const r = urbanBuild(500_000_000, 59, D, { urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site" });
    expect([r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([10_500_000, 600_000, 3_700_000]);
  });
  it("#11 ⑤1호 시행자 대지 조성 토지 F — 50% · 6호 농특세 재계산", () => {
    const r = urbanBuy(300_000_000, 0, D, { propertyType: "land", areaSqm: undefined, urbanRedevProject: "redevelopment", urbanRedevClause: "developer_site" });
    expect([r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax]).toEqual([12_000_000, 600_000, 1_200_000]);
    // 6호 600,000 → 300,000(2% 치환 600만 → 50% 감면 300만 × 10%) = 감면 300,000
    expect([r.reductionAmount, r.localEducationTaxReduction, r.ruralSpecialTaxReduction, r.totalTaxAfterReduction]).toEqual([6_000_000, 600_000, 300_000, 6_900_000]);
  });
  it("⑤2호 시행자 관리처분계획 주택 — 50% · 토지는 주택만 대상이라 불성립", () => {
    const hi = urbanBuild(500_000_000, 59, D, { urbanRedevProject: "redevelopment", urbanRedevClause: "developer_plan_house" });
    expect(hi.reductionAmount).toBe(7_000_000);
    const land = urbanBuy(300_000_000, 0, D, { propertyType: "land", areaSqm: undefined, urbanRedevProject: "redevelopment", urbanRedevClause: "developer_plan_house" });
    expect(land.reductionAmount).toBe(0);
  });
  it("#12 ④2호 시행자 법인 매입 P(12% 중과 반영 · Q-3) — 75%", () => {
    const r = urbanBuy(500_000_000, 59, D, { acquiredBy: "corporation", urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_reserved" });
    expect([r.acquisitionTax, r.reductionAmount, r.localEducationTaxReduction, r.totalTaxAfterReduction]).toEqual([60_000_000, 45_000_000, 1_500_000, 15_500_000]);
  });
  it("④2호는 사업시행계획 인가일 게이트가 없다(부칙 열거에 없음)", () => {
    const r = urbanBuy(500_000_000, 59, D, { urbanRedevPlanApprovalDate: undefined, urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_reserved" });
    expect(r.reductionType).toBe("urban_redev");
    const site = urbanBuild(500_000_000, 59, D, { urbanRedevPlanApprovalDate: undefined, urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site" });
    expect(site.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("사업시행계획 인가일");
  });
  it("호 구성이 맞지 않으면 불성립 — ④ 관리처분 주택 · ⑤ 체비지(2020.1.1. 이후 인가)", () => {
    expect(urbanBuild(500_000_000, 59, D, { urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_plan_house" }).reductionAmount).toBe(0);
    expect(urbanBuy(500_000_000, 59, D, { urbanRedevProject: "redevelopment", urbanRedevClause: "developer_reserved" }).reductionAmount).toBe(0);
  });
});

describe("취득 원인 · 사치성 · 상속인", () => {
  it("취득 원인 증여는 불성립(Q-4)", () => {
    const r = urbanBuy(500_000_000, 59, D, { acquisitionCause: "gift", ...RD_OWNER });
    expect(r.urbanRedevDetail?.isEligible).toBe(false);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("신축(원시취득)·매매");
  });
  it("#15 현행 경로 상속인 — 취득 2022-12-31 성립 / 2023-01-01 불성립 / 2025-12-31 불성립 / 2026-01-01 성립(종전 ① 정의·2023.3.14. 삭제·본문 개정)", () => {
    const heir = { ...HI_OWNER, urbanRedevImproveMethod: "self_improve", urbanRedevOwnerStatus: "heir" } as const;
    const at2022 = urbanBuild(500_000_000, 59, "2022-12-31", heir);
    expect(at2022.urbanRedevDetail?.route).toBe("current");
    expect(at2022.reductionType).toBe("urban_redev");
    for (const d of ["2023-01-01", "2025-12-31"]) {
      const x = urbanBuild(500_000_000, 59, d, heir);
      expect(x.reductionAmount).toBe(0);
      const why = x.urbanRedevDetail?.ineligibleReasons.join(" ") ?? "";
      expect(why).toContain("2023.3.14. 삭제");
      expect(why).toContain("확인 필요");
    }
    const at2026 = urbanBuild(500_000_000, 59, "2026-01-01", heir);
    expect(at2026.reductionType).toBe("urban_redev");
    const rd = urbanBuild(500_000_000, 59, "2026-01-01", { ...RD_OWNER, urbanRedevOwnerStatus: "heir" });
    expect(rd.reductionAmount).toBe(10_500_000);
  });
});

describe("§180 — 큰 것 하나(2023.1.1.~) · 순차(2022.12.31. 이전) · §73 동시", () => {
  it("#16 2023+ ⑤3호 × 생애최초 동시 — 후보 경쟁(큰 것 하나)", () => {
    const r = urbanBuild(500_000_000, 59, D, { ...RD_OWNER, isFirstHome: true });
    expect(r.reductionType).toBe("urban_redev");
    expect(r.reductionAmount).toBe(10_500_000);
    expect(r.stackedReduction).toBeUndefined();
    expect(r.urbanRedevDetail?.stackWithOthers).toBe(false);
  });
  it("#17 2022 이전 ④3호 × 생애최초 — 순차(④3호 85% 뒤 남은 세액에 생애최초 1건)", () => {
    // 생애최초는 유상거래만 — 매매 5억(1% = 500만원). ④3호 85% = 4,250,000 → 남은 750,000을 생애최초가 면제(한도 200만원 이내)
    const r = urbanBuy(500_000_000, 59, "2022-08-10", { ...HI_SELF, isFirstHome: true });
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.urbanRedevDetail?.stackWithOthers).toBe(true);
    expect(r.reductionType).toBe("urban_redev");
    expect(r.stackedReduction?.type).toBe("first_home");
    expect(r.stackedReduction?.remainingTax).toBe(750_000);
    expect(r.stackedReduction?.amount).toBe(750_000);
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.warnings.join(" ")).toContain("종전 단서로 주거환경개선·재개발(§74) 감면과 다른 감면을 함께 적용");
    expect(r.steps.some((s) => s.label.includes("§74 감면 뒤 남은 세액에 적용"))).toBe(true);
    // 2023.1.1. 이후는 큰 것 하나 — 같은 입력이 후보 경쟁
    const later = urbanBuy(500_000_000, 59, "2023-08-10", { ...HI_SELF, isFirstHome: true });
    expect(later.stackedReduction).toBeUndefined();
    expect(later.reductionAmount).toBe(4_250_000);
  });
  it("#18 2022 이전 §73 × §74 동시 — §74 불성립(큰 것 하나 비교 방식 해석례 없음) · §73은 그대로", () => {
    const r = replBuy(500_000_000, 300_000_000, "2022-06-10", {
      replacementStartDate: "2021-01-01", replacementBasisDate: "2021-12-01", replacementContractDate: "2022-05-01",
      isUrbanRedevReduction: true, urbanRedevPlanApprovalDate: "2021-03-01", ...HI_SELF, acquisitionCause: "purchase",
    });
    expect(r.replacementDetail?.isEligible).toBe(true);
    expect(r.urbanRedevDetail?.isEligible).toBe(false);
    expect(r.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("감면율이 높은 것 하나만");
    expect(r.reductionType).toBe("replacement");
  });
  it("2023+ §73 × §74 — §180 단서(§73은 다른 특례와 모두 적용)로 §73 뒤 남은 세액에 §74 1건", () => {
    const r = replBuy(500_000_000, 300_000_000, D, {
      isUrbanRedevReduction: true, urbanRedevPlanApprovalDate: "2021-03-01", ...HI_SELF, acquisitionCause: "purchase",
    });
    expect(r.replacementDetail?.isEligible).toBe(true);
    expect(r.reductionType).toBe("replacement");
    expect(r.stackedReduction?.type).toBe("urban_redev");
    // §73 초과액 2억 × 1% = 200만 남음 → §74 면제 대상이나 §177의2 200만원 판정은 1차 감면 전 산출세액(5,000,000)으로(리뷰 AR-07)
    // → 200만원 초과라 85% = 1,700,000
    expect(r.stackedReduction?.remainingTax).toBe(2_000_000);
    expect(r.stackedReduction?.amount).toBe(1_700_000);
    expect(r.reductionAmount).toBe(4_700_000);
  });
});

describe("취득일 경계 — 2020.1.1. · 2028.12.31.", () => {
  it("#14-6 취득일 2019-12-31 → 범위 밖 불성립 / 2020-01-01 성립", () => {
    const out = urbanBuild(500_000_000, 59, "2019-12-31", HI_SELF);
    expect(out.reductionAmount).toBe(0);
    expect(out.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("2020.1.1. 전");
    expect(urbanBuild(500_000_000, 59, "2020-01-01", HI_SELF).reductionType).toBe("urban_redev");
  });
  it("#19 취득일 2028-12-31 성립 / 2029-01-01 일몰", () => {
    expect(urbanBuild(500_000_000, 59, "2028-12-31", HI_SELF).reductionType).toBe("urban_redev");
    const sunset = urbanBuild(500_000_000, 59, "2029-01-01", HI_SELF);
    expect(sunset.reductionAmount).toBe(0);
    expect(sunset.urbanRedevDetail?.ineligibleReasons.join(" ")).toContain("2028년 12월 31일까지");
  });
  it("§180 시점 — 2022-12-31 순차(종전 단서) / 2023-01-01 큰 것 하나", () => {
    expect(urbanBuild(500_000_000, 59, "2022-12-31", HI_SELF).urbanRedevDetail?.stackWithOthers).toBe(true);
    expect(urbanBuild(500_000_000, 59, "2023-01-01", HI_SELF).urbanRedevDetail?.stackWithOthers).toBe(false);
  });
});

describe("사업 시행 계획 인가 게이트 — 부칙 2020.1.1.", () => {
  it("인가일이 없으면 불성립 · 인가 2020-01-01은 현행 경로", () => {
    expect(urbanBuild(500_000_000, 59, D, { ...HI_SELF, urbanRedevPlanApprovalDate: undefined }).reductionAmount).toBe(0);
    const r = urbanBuild(500_000_000, 59, D, { ...HI_SELF, urbanRedevPlanApprovalDate: "2020-01-01" });
    expect(r.urbanRedevDetail?.route).toBe("current");
    expect(urbanBuild(500_000_000, 59, D, { ...HI_SELF, urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true }).urbanRedevDetail?.route).toBe("legacy_a");
  });
});

describe("근거 조문 중복 없음 (화면·PDF가 따로 거르지 않아도 된다)", () => {
  it.each([
    ["④3호 주거환경개선", HI_SELF, 59],
    ["⑤3호 재개발", RD_OWNER, 59],
  ])("%s", (_n, red, area) => {
    const b = urbanBuild(500_000_000, area, D, red).urbanRedevDetail!.legalBasis;
    expect(b.length).toBeGreaterThan(0);
    expect(b).toEqual([...new Set(b)]);
  });
});
