/**
 * 창업(§58의3) 감면분 농특세 비과세 근거 고지 — 취득세 감면 후속 리뷰 2026-12-22 AF-15(K-03)
 *
 * 농어촌특별세법 부칙 제19929호(2023.12.31.) 제2조 「제4조제4호의2의 개정규정은 이 법 시행 이후 과세표준 및 세액을 신고하거나
 * 결정ㆍ경정하는 경우부터 적용한다.」 — 취득일이 아니라 신고·결정·경정 시점이다. 2023.12.31. 이전 취득분도 2024.1.1. 이후
 * 신고·결정·경정하면 §4 4의2호(「제58조의3제1항제1호 및 같은 조 제2항제1호」)이고, 그 전 §4 3호는 「제58조의3제1항ㆍ제3항」이라
 * 창업벤처(②)가 없다. 세액은 그대로(창업 ① 비과세 · 벤처 2024.1.1. 전 취득 범위 밖 — Q-4 확정) — 문구만.
 */
import { describe, it, expect } from "vitest";
import { built, su } from "./business-fixtures";

const venture = { startupKind: "startup_venture", startupDate: "2022-03-01", ventureConfirmDate: "2022-06-01", startupVentureQualified: true, startupYouth: false } as const;

describe("AF-15 창업 감면분 농특세 비과세 근거 — 신고·결정·경정 시점(부칙 제19929호 제2조)", () => {
  it("벤처 취득 2023-12-31 → 범위 밖 유지 · 「근거가 확인되지 않아」 단정 없이 신고·결정·경정 시점에 따라 갈린다고 적는다", () => {
    const r = built(1_000_000_000, { ...su(venture), usageApprovalDate: "2023-12-31" });
    expect(r.startupDetail?.isEligible).toBe(false);
    const why = r.startupDetail?.ineligibleReasons.join(" ") ?? "";
    expect(why).toContain("범위 밖");
    expect(why).not.toContain("비과세 근거가 확인되지 않아");
    expect(why).toContain("부칙 제19929호 제2조");
    expect(why).toContain("신고하거나 결정·경정하는 경우부터");
    expect(why).toContain("농어촌특별세법 §4 3호");
    expect(why).toContain("농어촌특별세법 §4 4의2호");
  });
  it("창업중소기업 취득 2022-06-10 → 성립 · 근거 §4 3호 유지 + 2024.1.1. 이후 신고·결정·경정이면 §4 4의2호 고지 · 감면분 농특세 0원", () => {
    const r = built(1_000_000_000, { ...su(), usageApprovalDate: "2022-06-10" });
    expect(r.startupDetail?.isEligible).toBe(true);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.startupDetail?.legalBasis).toContain("농어촌특별세법 §4 3호");
    const w = r.startupDetail?.warnings.join(" ") ?? "";
    expect(w).toContain("2024.1.1. 이후 신고하거나 결정·경정하면 농어촌특별세법 §4 4의2호(부칙 제19929호 제2조)");
  });
  it("창업중소기업 취득 2024-01-01 이후 → §4 4의2호 · 신고 시점 고지 없음", () => {
    const r = built(1_000_000_000, su());
    expect(r.startupDetail?.isEligible).toBe(true);
    expect(r.startupDetail?.legalBasis).toContain("농어촌특별세법 §4 4의2호");
    expect(r.startupDetail?.warnings.join(" ") ?? "").not.toContain("부칙 제19929호");
  });
});
