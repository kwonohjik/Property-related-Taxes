/**
 * 농특세 서민주택 부분 과세(partial) × 감면 — 6호 R 재감면 · 감면분 9호 · 순차 적용 · 초과액 경로
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §5.5 · 반증 §14 R-1·R-2·R-9 · 결정 §15 Q4)
 *
 * 기대값은 「비서민 = 과세표준」이면 한도 초과 전부 과세(유형 미전송 시료)와 같고, 「비서민 = 절반」이면 6호·감면이 절반이라는
 * 직선성으로 고정한다 — 조용히 0으로 떨어지는 R-2류 결함(전부 과세 기준 R로 구한 값이 partial 6호보다 커 max(0, …) = 0)을 잡는다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { RD_OWNER, urbanBuild } from "../_helpers/urban-redev";
import { replBuy } from "../_helpers/replacement";
import { built, rural } from "./regional-housing-fixtures";
import { natHousingResultLines } from "../../../lib/print/acquisition-nat-housing-lines";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const near = (a: number | undefined, b: number, tol = 2) => expect(Math.abs((a ?? 0) - b)).toBeLessThanOrEqual(tol);

describe("R-2 종전 §74① 면제분·과세분 6호 재감면 — partial이어도 0으로 떨어지지 않는다", () => {
  const owner = { ...RD_OWNER, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, minTaxSameOwnerPriorTax: 0, urbanRedevLiquidationAmount: 100_000_000 };
  const full = urbanBuild(500_000_000, 90, "2024-06-10", owner); // 한도 초과 전부 과세(유형 미전송)
  const detached = (nonScale: number) =>
    urbanBuild(500_000_000, 90, "2024-06-10", { ...owner, natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: nonScale } as Partial<AcquisitionTaxInput>);
  it("대조군 — 전부 과세 6호 감면이 0보다 크다", () => {
    expect(full.urbanRedevDetail?.route).toBe("legacy_bc");
    expect(full.ruralSpecialTax).toBe(1_000_000);
    expect(full.ruralSpecialTaxReduction ?? 0).toBeGreaterThan(0);
  });
  it("비서민 = 과세표준 → 전부 과세와 같은 6호·6호 감면·감면분(9호)", () => {
    const r = detached(500_000_000);
    expect(r.natHousingScope?.mode).toBe("partial");
    expect(r.ruralSpecialTax).toBe(full.ruralSpecialTax);
    expect(r.ruralSpecialTaxReduction).toBe(full.ruralSpecialTaxReduction);
    expect(r.totalTaxAfterReduction).toBe(full.totalTaxAfterReduction);
  });
  it("비서민 = 절반 → 6호 · 6호 감면 모두 절반(±2원)", () => {
    const r = detached(250_000_000);
    near(r.ruralSpecialTax, full.ruralSpecialTax / 2);
    near(r.ruralSpecialTaxReduction, (full.ruralSpecialTaxReduction ?? 0) / 2);
    expect(r.ruralSpecialTaxReduction ?? 0).toBeGreaterThan(0);
  });
});

describe("종전 §74① 면제(2024.2.28. 취득 · 부칙 §11① 밖) × partial — 2024.2.29. 이후 감면분 과세 고지 유지", () => {
  const A = {
    ...RD_OWNER, urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: false, urbanRedevIsSuccessor: false,
    minTaxSameOwnerPriorTax: 0, urbanRedevLiquidationAmount: 100_000_000,
  } as Partial<AcquisitionTaxInput>;
  const notice = (r: ReturnType<typeof urbanBuild>) => (r.urbanRedevDetail?.warnings ?? []).join(" ").includes("부칙 제2조①");
  it("유형 미전송 90㎡(전부 비서민) 고지 · 다가구 partial도 서민주택이 아닌 부분이 대상이라 고지", () => {
    expect(notice(urbanBuild(500_000_000, 90, "2024-02-28", A))).toBe(true);
    const half = urbanBuild(500_000_000, 90, "2024-02-28", {
      ...A, natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 250_000_000,
    } as Partial<AcquisitionTaxInput>);
    expect(half.natHousingScope?.mode).toBe("partial");
    expect(half.ruralSpecialTaxOnReduction ?? 0).toBe(0); // 취득일 기준 ⑦5호 목록 비과세
    expect(notice(half)).toBe(true);
  });
});

describe("순차 적용 §73 → 생애최초 × partial (§12-4 Pre-Do 실측)", () => {
  const D = "2025-06-10";
  const fullArea = replBuy(500_000_000, 300_000_000, D, { isFirstHome: true, areaSqm: 100 });
  const part = (nonScale: number) =>
    replBuy(500_000_000, 300_000_000, D, {
      isFirstHome: true, areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: nonScale,
    } as Partial<AcquisitionTaxInput>);
  it("대조군 — 전부 과세(#20) 6호 감면 800,000 · 감면분 400,000 · 합계 600,000", () => {
    expect(fullArea.ruralSpecialTaxReduction).toBe(800_000);
    expect(fullArea.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(fullArea.totalTaxAfterReduction).toBe(600_000);
  });
  it("비서민 = 과세표준 → 대조군과 같다(§73 6호 600,000 + 생애최초 6호 200,000 · 감면분 400,000)", () => {
    const r = part(500_000_000);
    expect(r.ruralSpecialTaxReduction).toBe(800_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(r.totalTaxAfterReduction).toBe(600_000);
  });
  it("비서민 = 절반 → 6호·6호 감면·감면분 절반 · 감면 합계는 같다", () => {
    const r = part(250_000_000);
    expect(r.reductionAmount).toBe(fullArea.reductionAmount);
    near(r.ruralSpecialTax, fullArea.ruralSpecialTax / 2);
    near(r.ruralSpecialTaxReduction, 400_000);
    near(r.ruralSpecialTaxOnReduction, 200_000);
    expect(r.natHousingScope?.reductionShareApplied).toBe(true);
  });
  it("⑦ 결과 문장 — 감면분 농특세 줄은 9호가 걸린 생애최초 감면세액(2,000,000)으로 적는다(§73 면제분 포함 합계 5,000,000 아님)", () => {
    const r = part(100_000_000);
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.stackedReduction?.amount).toBe(2_000_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(80_000); // 2,000,000 × 1억/5억 × 20%
    const lines = natHousingResultLines(r);
    const line = lines?.formulas.find((f) => f.startsWith("감면분 농어촌특별세")) ?? "";
    expect(line).toContain("감면세액 2,000,000원");
    expect(line).not.toContain("5,000,000원");
    expect(line).toContain("= 80,000원");
    expect(lines?.verdict).toContain("부수토지 배율 초과");
  });
});

describe("R-1 §73 대체취득 초과액 2억(Q4 (가)) — 비서민 몫을 초과액 비율로", () => {
  it("비서민 1억 → 초과액 몫 4천만 → 6호 80,000 · §73 6호 감면 = 200,000 − 80,000 = 120,000", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10", {
      areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000,
    } as Partial<AcquisitionTaxInput>);
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(120_000);
  });
  it("뮤테이션 방어 — 초과액 0 경로(§29① 1호)는 6호 전액 감면(200,000)이고 초과액 몫을 비율 0으로 둔다", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000, balancePaymentDate: "2026-06-01",
      houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: true, areaSqm: 84,
      isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20",
      natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000,
    } as unknown as AcquisitionTaxInput);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
  });
});

describe("§4.3 감면분 9호 — 목록 근거 감면은 partial이어도 비과세 유지", () => {
  it("§16 농어촌 주택개량(영 §4⑦5호 목록 근거) + partial → 감면분 농특세 0 · 비율 미적용 감면분", () => {
    const r = built(300_000_000, "2026-04-01", {
      ...rural({ areaSqm: 90 }), ruralHousingGrossArea: 120, natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 100_000_000,
    } as Partial<AcquisitionTaxInput>);
    expect(r.natHousingScope?.mode).toBe("partial");
    expect(r.reductionType).toBe("rural_housing");
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
  });
});

describe("§16 연면적 칸(ruralHousingGrossArea · Q10) — 150㎡ 판정은 그 칸으로", () => {
  it("1단계 면적(주거전용) 80㎡ + 연면적 160㎡ → 150㎡ 초과 불성립 (종전엔 80㎡라 성립)", () => {
    const r = built(100_000_000, "2026-04-01", { ...rural({ areaSqm: 80 }), ruralHousingGrossArea: 160 });
    expect(r.ruralHousingDetail?.isEligible).toBe(false);
    expect(r.ruralHousingDetail?.ineligibleReasons.join(" ")).toContain("연면적 160㎡");
  });
  it("1단계 면적 160㎡(전용으로 잘못 넣음) + 연면적 120㎡ → 성립 · 칸 미전송 고지 없음", () => {
    const r = built(100_000_000, "2026-04-01", { ...rural({ areaSqm: 160 }), ruralHousingGrossArea: 120 });
    expect(r.ruralHousingDetail?.isEligible).toBe(true);
    expect(r.warnings.join(" ")).not.toContain("ruralHousingGrossArea");
  });
  it("칸 미전송(직접 API) — 1단계 면적을 연면적으로 읽고 확인 필요 고지", () => {
    const r = built(100_000_000, "2026-04-01", rural({ areaSqm: 120 }));
    expect(r.ruralHousingDetail?.isEligible).toBe(true);
    expect(r.warnings.join(" ")).toContain("ruralHousingGrossArea");
    expect(r.warnings.join(" ")).toContain("확인 필요");
  });
  it("증축 — 연면적 칸(증축분) + 기존 연면적 합산 150㎡ 경계", () => {
    const ext = { acquisitionCause: "extension" as const };
    expect(built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 40 }), ruralHousingGrossArea: 50 }).ruralHousingDetail?.isEligible).toBe(true);
    expect(built(100_000_000, "2026-04-01", { ...ext, ...rural({ ruralHousingExistingArea: 100, areaSqm: 40 }), ruralHousingGrossArea: 50.01 }).ruralHousingDetail?.isEligible).toBe(false);
  });
});

describe("R-3 계산 과정(steps) 산식 — partial이면 서민주택이 아닌 부분 과세표준으로 풀어 쓴다", () => {
  it("6호 단계·감면분 단계 문구", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000, balancePaymentDate: "2026-06-01",
      houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: true, isMetropolitan: true, isFirstHome: true, areaSqm: 84,
      natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000,
    } as unknown as AcquisitionTaxInput);
    const f = (label: string) => r.steps.find((s) => s.label === label)?.formula ?? "";
    expect(f("농어촌특별세")).toContain("서민주택이 아닌 부분 과세표준 100,000,000");
    expect(f("농어촌특별세")).not.toMatch(/× 과세표준 500,000,000 × 10%/);
    expect(f("감면분 농어촌특별세")).toContain("서민주택이 아닌 부분 과세표준 100,000,000원 ÷ 전체 과세표준 500,000,000원");
    expect(f("농어촌특별세 부과분 감면")).toContain("전체 과세표준 500,000,000원");
  });
  it("부담부증여 6호 산식은 부분별 서민주택이 아닌 부분 과세표준", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "burdened_gift", acquiredBy: "individual", reportedPrice: 500_000_000, encumbrance: 200_000_000,
      giftRelation: "other", balancePaymentDate: "2026-06-01", houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: true, areaSqm: 84,
      natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000, natHousingNonScaleOnerousTaxBase: 40_000_000,
    } as unknown as AcquisitionTaxInput);
    const f = r.steps.find((s) => s.label === "농어촌특별세")?.formula ?? "";
    expect(f).toContain("유상분 (표준세율 2% + 중과분) × 서민주택이 아닌 부분 과세표준 40,000,000");
    expect(f).toContain("무상분 (표준세율 2% + 중과분) × 서민주택이 아닌 부분 과세표준 60,000,000");
  });
});
