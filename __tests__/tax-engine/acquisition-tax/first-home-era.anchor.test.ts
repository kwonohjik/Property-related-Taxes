/**
 * 지특법 §36의3 생애최초 감면 — 취득일 연혁 anchor (계획: docs/00-pm/acquisition-first-home-era.plan.md)
 *
 * - 법률 제17474호 부칙 제4조: 2020.7.10. 이후 최초 취득분부터
 * - 종전 ①(2022.6.20. 이전): 합산소득 7천만원 이하 · 3억(수도권 4억) 이하 · 1.5억 이하 면제 · 초과 50%
 * - 법률 제19232호 부칙 제5조: 2022.6.21. 이후 12억·200만원
 * - 법률 제20632호: 2025.1.1. 이후 ①1호 소형주택 300만원
 * - 현행 ①: 2028.12.31.까지
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const buy = (price: number, d: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 59,
    isFirstHome: true,
    isMetropolitanRegion: true,
    ...x,
  } as AcquisitionTaxInput);

const notes = (r: ReturnType<typeof buy>) => r.warnings.join(" ");
const income = { firstHomeIncomeWithin70M: true };

describe("2020.7.10. 전 취득 — §36의3 적용 전", () => {
  it.each(["2019-06-01", "2020-07-09"])("%s 3억 → 감면 0 · 부칙 제4조 고지", (d) => {
    const r = buy(300_000_000, d, income);
    expect(r.reductionAmount).toBe(0);
    expect(r.reductionType).toBeUndefined();
    expect(notes(r)).toContain("법률 제17474호 부칙 제4조");
    expect(notes(r)).toContain("구 §36의2");
  });
});

describe("2020.7.10.~2022.6.20. — 종전 ① (결정 (가))", () => {
  it("2020-07-10 당일 1.5억 · 소득 충족 → 전액 면제 1,500,000", () => {
    const r = buy(150_000_000, "2020-07-10", income);
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.reductionType).toBe("first_home");
  });

  it("수도권 3.5억 · 소득 충족 → 50% 1,750,000 (현행 산식이면 2,000,000)", () => {
    const r = buy(350_000_000, "2021-03-01", income);
    expect(r.acquisitionTax).toBe(3_500_000);
    expect(r.reductionAmount).toBe(1_750_000);
    expect(r.steps.some((s) => s.formula.includes("× 50%"))).toBe(true);
  });

  it("소득 미입력 → 감면 0 + 확인 필요", () => {
    const r = buy(350_000_000, "2021-03-01");
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("합산소득 7천만원 이하");
  });

  it.each([
    [400_000_000, true, 2_000_000],
    [400_000_001, true, 0],
    [300_000_000, false, 1_500_000],
    [300_000_001, false, 0],
  ] as const)("가액 %s · 수도권 %s → %s (3억·수도권 4억 「이하」)", (price, metro, expected) => {
    const r = buy(price, "2021-03-01", { ...income, isMetropolitanRegion: metro });
    expect(r.reductionAmount).toBe(expected);
  });

  it("수도권 5억 → 감면 불가 (현행 산식이면 2,000,000)", () => {
    expect(buy(500_000_000, "2021-03-01", income).reductionAmount).toBe(0);
  });

  it("1.5억 경계 — 150,000,001은 50%", () => {
    const r = buy(150_000_001, "2021-03-01", income);
    expect(r.reductionAmount).toBe(750_000);
  });

  it("2022-06-20 → 종전 · 2022-06-21 → 12억·200만원 (소득 요건 없음)", () => {
    expect(buy(350_000_000, "2022-06-20").reductionAmount).toBe(0);
    expect(buy(350_000_000, "2022-06-21").reductionAmount).toBe(2_000_000);
  });
});

describe("2022.6.21. 이후 — 300만원 구간·일몰", () => {
  it("2024-06-01 소형주택 3억 → 200만원 + 고지 (현행 로직이면 300만원)", () => {
    const r = buy(300_000_000, "2024-06-01", { isSmallHouseFirstHome: true });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("법률 제20632호 부칙 제2조");
  });

  it("2024-12-31 → 200만원 · 2025-01-01 → 300만원", () => {
    expect(buy(300_000_000, "2024-12-31", { isSmallHouseFirstHome: true }).reductionAmount).toBe(2_000_000);
    expect(buy(300_000_000, "2025-01-01", { isSmallHouseFirstHome: true }).reductionAmount).toBe(3_000_000);
  });

  it("2028-12-31 → 감면 · 2029-01-01 → 일몰", () => {
    expect(buy(300_000_000, "2028-12-31").reductionAmount).toBe(2_000_000);
    const r = buy(300_000_000, "2029-01-01");
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("2028.12.31.까지");
  });

  it("2026.1.1. 이후 추징 고지는 현행 ④(3년 이내 매각·증여) · 인용 §36의3④", () => {
    const r = buy(300_000_000, "2026-03-01");
    expect(notes(r)).toContain("지방세특례제한법 §36의3④");
    expect(notes(r)).toContain("3년 이내 매각·증여");
    expect(notes(r)).not.toContain("§36의3②");
  });

  it("12억 초과 → 감면 불가 (현행)", () => {
    expect(buy(1_200_000_001, "2024-06-01").reductionAmount).toBe(0);
  });
});

describe("리뷰 추가 경계 — 고지 연혁·토글 무시·수도권 미지정", () => {
  it("추징 고지 — 2021-12-31은 2020.8.12. 시행본 ④(1가구 1주택) · 2022-01-01은 추가 취득 + 부칙 제5조②", () => {
    const old = notes(buy(300_000_000, "2021-12-31", income));
    expect(old).toContain("1가구 1주택이 되지 않은");
    expect(old).not.toContain("추가로 주택을 취득");
    const mid = notes(buy(300_000_000, "2022-01-01", income));
    expect(mid).toContain("추가로 주택을 취득");
    expect(mid).toContain("법률 제21309호 부칙 제5조②");
  });

  it("추징 고지 — 2025-12-31은 종전 ④ · 2026-01-01은 현행 ④", () => {
    expect(notes(buy(300_000_000, "2025-12-31"))).toContain("추가로 주택을 취득");
    const now = notes(buy(300_000_000, "2026-01-01"));
    expect(now).toContain("3년 이내 매각·증여");
    expect(now).not.toContain("추가로 주택을 취득");
  });

  it("2021 종전 구간에서 소형주택 토글은 무시 — 50% 1,500,000 (300만원 아님)", () => {
    const r = buy(300_000_000, "2021-03-01", { ...income, isSmallHouseFirstHome: true });
    expect(r.reductionAmount).toBe(1_500_000);
  });

  it("수도권 미지정 → 수도권 외 3억 한도 (3.5억 감면 불가)", () => {
    const r = buy(350_000_000, "2021-03-01", { ...income, isMetropolitanRegion: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("수도권 외");
  });
});

describe("법률 제21309호(2026.1.1.) ① 국민·거주 목적 요건 고지 · ④ 임대인 지위 승계 기산 조건", () => {
  it("2026-01-01 취득 → 국민·거주 목적 고지 + 감면은 그대로", () => {
    const r = buy(300_000_000, "2026-01-01");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("본인이 대한민국 국민이고 본인이 거주할 목적으로 취득해야 감면합니다");
  });
  it("2025-12-31 취득 → 국민·거주 목적 고지 없음(부칙 제5조① — 시행 이후 납세의무 성립분부터)", () => {
    expect(notes(buy(300_000_000, "2025-12-31"))).not.toContain("대한민국 국민");
  });
  it("현행 ④ 고지 — 임대인 지위 승계는 임차인 계속 거주 + 남은 임대차기간 1년 이내일 때만 만료일 기산", () => {
    const now = notes(buy(300_000_000, "2026-01-01"));
    expect(now).toContain("취득일부터 3년 이내 매각·증여");
    expect(now).toContain("그 임차인이 계속 거주하며 취득일 기준 남은 임대차기간이 1년 이내이면 그 임대차기간 만료일부터 3년");
  });
});
