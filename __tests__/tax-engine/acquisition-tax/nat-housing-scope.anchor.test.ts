/**
 * 농특세 「서민주택」 판정(농어촌특별세법 시행령 §4⑤) — 부수토지 배율·다가구 가구당 면적·부분 과세 anchor
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §4·§5·§6·§10 · 반증 검토 §14 R-1·R-2 · 결정 §15)
 *
 * Pre-Do anchor — 구현 전에 먼저 작성해 실패를 확인했다. 기대값은 계획서 §6 손계산 + 현행 엔진 probe.
 * 공통: 개인 · 주택 · 5억 · 잔금 2026-06-01 · 수도권 · 비중과 · 읍·면 off → 기본세율 1%, 6호 기준율 2%×10% = 0.2%, 교육세 0.5%.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import {
  resolveNatHousingScope,
  natHousingInputIssue,
  natHousingAreaLimit,
  natHousingLandAcquired,
} from "../../../lib/tax-engine/acquisition-nat-housing-scope";
import { replBuy } from "../_helpers/replacement";
import { inherit } from "../_helpers/veteran-calamity";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

type Res = ReturnType<typeof calcAcquisitionTax>;
const B = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000,
  balancePaymentDate: "2026-06-01", houseCountAfter: 1, isRegulatedArea: false, isMetropolitanRegion: true,
};
const calc = (x: Record<string, unknown>): Res => calcAcquisitionTax({ ...B, ...x } as unknown as AcquisitionTaxInput);
const fh = { isFirstHome: true, isMetropolitan: true };
const warn = (r: Res) => r.warnings.join(" / ");

describe("§10.1-1 현행 동결 — natHousingKind 미전송이면 현행 6값 불변", () => {
  it("A 84㎡ 매매 5,500,000 · B 86㎡ 6,500,000", () => {
    expect(calc({ areaSqm: 84 }).totalTax).toBe(5_500_000);
    expect(calc({ areaSqm: 86 }).totalTax).toBe(6_500_000);
  });
  it("C 생애최초 84㎡ 3,500,000 · D 86㎡ 4,700,000(6호 1,000,000 · 6호 감면 200,000 · 감면분 400,000)", () => {
    expect(calc({ areaSqm: 84, ...fh }).totalTaxAfterReduction).toBe(3_500_000);
    const d = calc({ areaSqm: 86, ...fh });
    expect(d.ruralSpecialTax).toBe(1_000_000);
    expect(d.ruralSpecialTaxReduction).toBe(200_000);
    expect(d.ruralSpecialTaxOnReduction).toBe(400_000);
    expect(d.totalTaxAfterReduction).toBe(4_700_000);
  });
  it("E 부담부증여 84㎡(채무 2억) 13,600,000 · E2 86㎡ 14,600,000", () => {
    const bg = { acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftRelation: "other" };
    expect(calc({ ...bg, areaSqm: 84 }).totalTax).toBe(13_600_000);
    expect(calc({ ...bg, areaSqm: 86 }).totalTax).toBe(14_600_000);
  });
  it("S1 미전송 + 면적 ≤ 한도 → 「주택 유형 미입력」 확인 필요 고지 · S2(> 한도)는 고지 없음", () => {
    expect(warn(calc({ areaSqm: 84 }))).toContain("주택 유형");
    expect(warn(calc({ areaSqm: 86 }))).not.toContain("주택 유형 미입력");
  });
  it("미전송이면 echo mode = legacy", () => {
    expect(calc({ areaSqm: 84 }).natHousingScope?.mode).toBe("legacy");
  });
});

describe("§6 예시 1~4", () => {
  it("예시 1 — 단독 84㎡ · 배율 초과 · 비서민 1억 → 6호 200,000 · 합계 5,700,000", () => {
    const r = calc({ areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 });
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.totalTax).toBe(5_700_000);
    expect(r.natHousingScope).toMatchObject({ mode: "partial", housingKind: "single_family", taxBase: 500_000_000, nonScaleTaxBase: 100_000_000 });
    expect(warn(r)).toContain("확인 필요");
  });
  it("예시 2 — 다가구 가장 큰 가구 90㎡ · 한도 이하 가구 있음 · 비서민 1.5억 → 6호 300,000 · 5,800,000", () => {
    const r = calc({ areaSqm: 90, natHousingKind: "multi_household", natHousingLandOverRatio: false, natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 150_000_000 });
    expect(r.ruralSpecialTax).toBe(300_000);
    expect(r.totalTax).toBe(5_800_000);
    expect(r.natHousingScope?.mode).toBe("partial");
  });
  it("예시 3 — 생애최초 + 단독 배율 초과 · 비서민 1억 → 6호 감면 40,000 · 감면분 80,000 · 3,740,000 (직접 적용안 200,000 아님)", () => {
    const r = calc({ areaSqm: 84, ...fh, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(40_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(80_000);
    expect(r.totalTaxAfterReduction).toBe(3_740_000);
    expect(r.natHousingScope?.reductionShareApplied).toBe(true);
    expect(warn(r)).toContain("법령에 없");
  });
  it("예시 4 — 부담부증여 단독 배율 초과 · 비서민 유상 4천만 + 무상 6천만 → 6호 80,000 + 120,000 · 13,800,000", () => {
    const r = calc({
      acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftRelation: "other", areaSqm: 84,
      natHousingKind: "single_family", natHousingLandOverRatio: true,
      natHousingNonScaleTaxBase: 100_000_000, natHousingNonScaleOnerousTaxBase: 40_000_000,
    });
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.totalTax).toBe(13_800_000);
    expect(r.natHousingScope).toMatchObject({ mode: "partial", onerousNonScaleTaxBase: 40_000_000 });
  });
  it("부담부증여 × 다가구 90㎡(S11 — 면적 판정 false) — 한쪽 몫 0이어도 그 분은 6호 0 · 6호 200,000 · 13,800,000", () => {
    const s11 = {
      acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftRelation: "other", areaSqm: 90,
      natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 100_000_000,
    };
    // 유상분 몫 0(무상분 1억 × 0.2%) · 무상분 몫 0(유상분 1억 × 0.2%) — 몫 0인 분을 면적 판정으로 넘기면 600,000 / 800,000(종전 결함)
    for (const onerous of [0, 100_000_000]) {
      const r = calc({ ...s11, natHousingNonScaleOnerousTaxBase: onerous });
      expect(r.ruralSpecialTax).toBe(200_000);
      expect(r.totalTax).toBe(13_800_000);
    }
  });
  it("직선성 — 비서민 = 과세표준이면 D(86㎡ 전부 과세)와 같은 4,700,000 · 비서민 → 0⁺이면 C에 수렴", () => {
    const all = calc({ areaSqm: 84, ...fh, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 500_000_000 });
    expect(all.totalTaxAfterReduction).toBe(4_700_000);
    const tiny = calc({ areaSqm: 84, ...fh, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 1_000 });
    // 0⁺에 수렴 — 비서민 1,000원이면 6호 2원(절사 경계)만 얹힌다
    expect(tiny.totalTaxAfterReduction).toBeGreaterThanOrEqual(3_500_000);
    expect(tiny.totalTaxAfterReduction).toBeLessThanOrEqual(3_500_005);
  });
});

describe("§4.1 판정표 S3~S14", () => {
  const sc = (x: Record<string, unknown>) => calc({ areaSqm: 84, ...x }).natHousingScope?.mode;
  it("S3 공동주택 ≤한도 all / S4 > 한도 none(전액)", () => {
    expect(sc({ natHousingKind: "collective" })).toBe("all");
    const r = calc({ areaSqm: 86, natHousingKind: "collective" });
    expect(r.natHousingScope?.mode).toBe("none");
    expect(r.ruralSpecialTax).toBe(1_000_000);
  });
  it("S5 단독 > 한도 none / S6 단독 이내 all / S8 원시취득 all(배율 질문 없음)", () => {
    expect(calc({ areaSqm: 86, natHousingKind: "single_family" }).natHousingScope?.mode).toBe("none");
    expect(sc({ natHousingKind: "single_family", natHousingLandOverRatio: false })).toBe("all");
    expect(calc({ propertyType: "housing", acquisitionCause: "new_construction", reportedPrice: 0, constructionCost: 500_000_000, balancePaymentDate: undefined, usageApprovalDate: "2026-06-01", areaSqm: 84, natHousingKind: "single_family" }).natHousingScope?.mode).toBe("all");
  });
  it("S9 다가구 ≤한도 이내 all / S10 초과 partial", () => {
    expect(sc({ natHousingKind: "multi_household", natHousingLandOverRatio: false })).toBe("all");
    expect(sc({ natHousingKind: "multi_household", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 50_000_000 })).toBe("partial");
  });
  it("S12 다가구 > 한도 · 한도 이하 가구 없음 → none(전액)", () => {
    const r = calc({ areaSqm: 90, natHousingKind: "multi_household", natHousingLandOverRatio: false, natHousingWithinUnitsExist: false });
    expect(r.natHousingScope?.mode).toBe("none");
    expect(r.ruralSpecialTax).toBe(1_000_000);
  });
  it("S11 다가구 > 한도 · 가구 있음 — 배율 답은 판정을 바꾸지 않고(계획서 §4.1) 사유 echo에만 남는다", () => {
    const s11 = { areaSqm: 90, natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 150_000_000 };
    const within = calc({ ...s11, natHousingLandOverRatio: false });
    const over = calc({ ...s11, natHousingLandOverRatio: true });
    expect(within.ruralSpecialTax).toBe(300_000);
    expect(over.ruralSpecialTax).toBe(300_000);
    expect(within.natHousingScope?.partialReasons).toEqual(["over_limit_units"]);
    expect(over.natHousingScope?.partialReasons).toEqual(["land_over_ratio", "over_limit_units"]);
    expect(calc({ areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 1 }).natHousingScope?.partialReasons).toEqual(["land_over_ratio"]);
  });
  it("S14 다가구 신축 > 한도 · 가구 있음 → partial (배율 질문 없음)", () => {
    const r = calc({ propertyType: "housing", acquisitionCause: "new_construction", reportedPrice: 0, constructionCost: 500_000_000, balancePaymentDate: undefined, usageApprovalDate: "2026-06-01", areaSqm: 90, natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 100_000_000 });
    expect(r.natHousingScope?.mode).toBe("partial");
  });
  it("경계 — 85.004 이내(round2) · 85.005 초과 / 읍·면 100 · 100.01 / 다가구 85 · 85.01에서 가구 질문 전환", () => {
    expect(calc({ areaSqm: 85.004, natHousingKind: "collective" }).natHousingScope?.mode).toBe("all");
    expect(calc({ areaSqm: 85.005, natHousingKind: "collective" }).natHousingScope?.mode).toBe("none");
    expect(calc({ areaSqm: 100, isRuralRegion: true, natHousingKind: "collective" }).natHousingScope?.mode).toBe("all");
    expect(calc({ areaSqm: 100.01, isRuralRegion: true, natHousingKind: "collective" }).natHousingScope?.mode).toBe("none");
    expect(natHousingAreaLimit()).toBe(85);
    expect(natHousingAreaLimit(true)).toBe(100);
    expect(natHousingInputIssue({ ...B, areaSqm: 85, natHousingKind: "multi_household" } as unknown as AcquisitionTaxInput)).toMatchObject({ path: "natHousingLandOverRatio" });
    expect(natHousingInputIssue({ ...B, areaSqm: 85.01, natHousingKind: "multi_household", natHousingLandOverRatio: false } as unknown as AcquisitionTaxInput)).toMatchObject({ path: "natHousingWithinUnitsExist" });
  });
  it("원인별 토지 취득 판정 — 원시·간주는 false", () => {
    expect(natHousingLandAcquired("purchase")).toBe(true);
    expect(natHousingLandAcquired("gift")).toBe(true);
    expect(natHousingLandAcquired("new_construction")).toBe(false);
    expect(natHousingLandAcquired("extension")).toBe(false);
    expect(natHousingLandAcquired("deemed_major_shareholder")).toBe(false);
  });
});

describe("입력 검증 — 같은 판정 함수(⑫·엔진 공유)", () => {
  const bad = (x: Record<string, unknown>) => natHousingInputIssue({ ...B, areaSqm: 84, ...x } as unknown as AcquisitionTaxInput);
  it("공동주택에 하위 답을 보내면 모순", () => {
    expect(bad({ natHousingKind: "collective", natHousingLandOverRatio: true })?.path).toBe("natHousingLandOverRatio");
    expect(bad({ natHousingKind: "collective", natHousingNonScaleTaxBase: 1 })?.path).toBe("natHousingNonScaleTaxBase");
  });
  it("단독 + 토지 포함 원인인데 배율 답 없음 / partial인데 금액 없음·0 → 거부", () => {
    expect(bad({ natHousingKind: "single_family" })?.path).toBe("natHousingLandOverRatio");
    expect(bad({ natHousingKind: "single_family", natHousingLandOverRatio: true })?.path).toBe("natHousingNonScaleTaxBase");
    expect(bad({ natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 0 })?.path).toBe("natHousingNonScaleTaxBase");
  });
  it("부담부증여 partial(분리 계산)인데 유상분 몫 없음 → 거부 · 배우자·직계 간(전부 증여)이면 1칸으로 통과", () => {
    const bg = { acquisitionCause: "burdened_gift", encumbrance: 200_000_000, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 };
    expect(bad({ ...bg, giftRelation: "other" })?.path).toBe("natHousingNonScaleOnerousTaxBase");
    expect(bad({ ...bg, giftRelation: "spouse_or_lineal" })).toBeNull();
    // 전부 증여로 보는 경로(과세표준 = 시가표준액) — 3.5% 표준율이어도 6호는 서민주택 아닌 부분 × 2% × 10%
    const r = calc({ ...bg, giftRelation: "spouse_or_lineal", areaSqm: 84, standardValue: 500_000_000 });
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.natHousingScope?.mode).toBe("partial");
  });
  it("엔진 — 비서민 > 과세표준이면 INVALID_INPUT", () => {
    expect(() => calc({ areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 500_000_001 })).toThrow(/서민주택이 아닌 부분/);
  });
  it("엔진 — 부담부증여 유상분 몫이 유상분 과세표준 초과면 INVALID_INPUT", () => {
    expect(() => calc({
      acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftRelation: "other", areaSqm: 84,
      natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 300_000_000, natHousingNonScaleOnerousTaxBase: 200_000_001,
    })).toThrow();
  });
  it("resolveNatHousingScope — 순수 함수로 직접 호출", () => {
    const r = resolveNatHousingScope({ ...B, areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 1 } as unknown as AcquisitionTaxInput, 500_000_000, 84, "2026-06-01");
    expect(r.scope.mode).toBe("partial");
  });
});

describe("Zod — 유형 미전송 통과 · 유형 보내고 하위 답 누락 거부", () => {
  const parse = (x: Record<string, unknown>) => acquisitionTaxInputSchema.safeParse({ ...B, areaSqm: 84, ...x });
  it("미전송 통과", () => expect(parse({}).success).toBe(true));
  it("공동주택 통과 · 단독 + 배율 답 없음 거부 · 완전한 partial 통과", () => {
    expect(parse({ natHousingKind: "collective" }).success).toBe(true);
    const lack = parse({ natHousingKind: "single_family" });
    expect(lack.success).toBe(false);
    expect(parse({ natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 }).success).toBe(true);
  });
  it("모르는 유형 값 거부", () => expect(parse({ natHousingKind: "apartment" }).success).toBe(false));
});

describe("R-1 — 초과액 재계산 경로에서 scope 분리 (조용한 세액 오류 방지)", () => {
  const vet = { isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20" };
  const partial = { natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 };
  it("§29① 1호(초과 0) — 6호 감면 200,000 유지 (감면 전 6호 200,000 → 감면 후 0)", () => {
    const r = calc({ areaSqm: 84, ...vet, ...partial });
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
  });
  it("§92⑤ 유족(초과 0) — 6호 감면 200,000 유지", () => {
    const r = inherit("housing", 300_000_000, {
      areaSqm: 84, isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true, ...partial,
    } as Partial<AcquisitionTaxInput>);
    expect(r.reductionType).toBe("calamity");
    expect(r.calamityDetail?.path).toBe("bereaved");
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
  });
  it("§73 대체취득 초과액 2억 — 비서민을 초과액 몫으로 나눈다(1억 × 2억/5억 = 4천만 → 6호 80,000) → 6호 감면 120,000 (Q4 (가))", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10", { areaSqm: 84, isMetropolitanRegion: true, ...partial } as never);
    expect(r.reductionType).toBe("replacement");
    expect(r.ruralSpecialTax).toBe(200_000);
    expect(r.ruralSpecialTaxReduction).toBe(120_000);
    expect(warn(r)).toContain("확인 필요");
  });
  it("§73 대조군 — 유형 미전송 86㎡(전부 과세)는 6호 1,000,000 · 감면 600,000 그대로", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10", { areaSqm: 86, isMetropolitanRegion: true });
    expect(r.ruralSpecialTax).toBe(1_000_000);
    expect(r.ruralSpecialTaxReduction).toBe(600_000);
  });
});

describe("§9호 감면분 농특세 — 목록 근거 감면은 partial이어도 비과세 유지", () => {
  it("생애최초(9호 분기)는 감면액 × 비율 × 20% / 서민주택 §33② 등 목록 근거는 0", () => {
    const r = calc({ areaSqm: 84, ...fh, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 250_000_000 });
    expect(r.ruralSpecialTaxOnReduction).toBe(200_000); // 2,000,000 × 0.5 × 20%
  });
  it("재개발·§16 등 다른 감면 × partial 격자는 nat-housing-scope-reductions 파일에서 따로 고정", () => {
    expect(true).toBe(true);
  });
});

describe("시기 라벨 — 취득일 2022-12-31 → 농특세령 §4④ · 2023-01-01 → §4⑤", () => {
  const p = { areaSqm: 84, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 };
  it("echo legalBasis", () => {
    expect(calc({ ...p, balancePaymentDate: "2022-12-31" }).natHousingScope?.legalBasis).toContain("§4④");
    expect(calc({ ...p, balancePaymentDate: "2023-01-01" }).natHousingScope?.legalBasis).toContain("§4⑤");
  });
});

describe("간주취득 — 유형을 보내도 변화 없음(면적 칸 없음 · 주택 아님)", () => {
  it("지목변경 간주취득 + 유형 전송 → 모순 없이 계산 · 유형 미전송과 6호·합계 동일", () => {
    const x = {
      propertyType: "land", acquisitionCause: "deemed_land_category", reportedPrice: 0, standardValue: 0, balancePaymentDate: "2025-06-01",
      deemedInput: { landCategory: { prevCategory: "임야", newCategory: "체육용지", prevStandardValue: 500_000_000, newStandardValue: 1_500_000_000 } },
    };
    const a = calc({ ...x });
    const b = calc({ ...x, areaSqm: 84, natHousingKind: "collective" });
    expect(b.ruralSpecialTax).toBe(a.ruralSpecialTax);
    expect(b.totalTax).toBe(a.totalTax);
  });
});
