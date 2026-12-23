/**
 * 생애최초 소형주택 300만원 한도 요건 대조 anchor
 * (계획: docs/00-pm/acquisition-first-home-small-house-check.plan.md · 결정 (가) 토글 분리 · Q-1 (가) 면적 필수)
 * - 지특법 §36의3①1호 가~다목: 전용 60㎡ 이하 · 취득당시가액 3억원(수도권 6억원) 이하
 * - 같은 호 라목: 인구감소지역 소재 주택 — 2026.1.1. 이후 취득(법률 제21309호)
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";

const buy = (price: number, d: string, area: number | undefined, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: area,
    isFirstHome: true,
    isMetropolitanRegion: false,
    ...x,
  } as AcquisitionTaxInput);
const small = { isSmallHouseFirstHome: true } as Partial<AcquisitionTaxInput>;
const depop = { isDepopulationAreaFirstHome: true } as Partial<AcquisitionTaxInput>;
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");

describe("엔진 — 가~다목 요건 대조 (2025 시행본 · 라목 없음)", () => {
  it("S1 비수도권 2.5억 100㎡ → 60㎡ 초과 · 200만 + 고지 · 1,450,000", () => {
    const r = buy(250_000_000, "2025-06-01", 100, small);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("소형주택(가~다목) 요건 불충족");
    expect(notes(r)).toContain("60㎡");
    expect(r.totalTaxAfterReduction).toBe(1_450_000);
  });

  it("S2 비수도권 2.5억 59㎡ → 충족 · 300만 한도(전액 면제) · 0", () => {
    const r = buy(250_000_000, "2025-06-01", 59, small);
    expect(r.reductionAmount).toBe(2_500_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });

  it("S3 비수도권 5억 59㎡ → 3억 초과 · 200만 · 3,500,000", () => {
    const r = buy(500_000_000, "2025-06-01", 59, small);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("3억원");
    expect(r.totalTaxAfterReduction).toBe(3_500_000);
  });

  it("S4 수도권 5억 59㎡ → 6억 이하 충족 · 300만 · 2,500,000", () => {
    const r = buy(500_000_000, "2025-06-01", 59, { ...small, isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_500_000);
  });

  it("S5 수도권 7억 59㎡ → 6억 초과 · 200만 · 10,859,000", () => {
    const r = buy(700_000_000, "2025-06-01", 59, { ...small, isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(10_859_000);
  });

  it("면적 미입력 → 요건 확인 불가 · 200만 + 고지", () => {
    const r = buy(250_000_000, "2025-06-01", undefined, small);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("전용면적");
  });

  it("3억 초과 6억 이하 + 수도권 여부 미전달 → 200만 + 고지", () => {
    const r = buy(500_000_000, "2025-06-01", 59, { ...small, isMetropolitanRegion: undefined });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(notes(r)).toContain("수도권");
  });

  it("특수관계 저가(신고 2.5억 · 시가 5억) → 취득당시가액 5억으로 판정 · 200만", () => {
    const r = buy(250_000_000, "2025-06-01", 59, { ...small, marketValue: 500_000_000, isRelatedParty: true });
    expect(r.taxBase).toBe(500_000_000);
    expect(r.reductionAmount).toBe(2_000_000);
  });
});

describe("엔진 — 라목 인구감소지역 (2026.1.1. 이후)", () => {
  it("S6a 2026 비수도권 5억 100㎡ 라목 → 300만 · 3,800,000 · 라벨 인구감소지역", () => {
    const r = buy(500_000_000, "2026-03-01", 100, depop);
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(3_800_000);
    expect(r.steps.some((s) => s.label === "생애최초 감면 (인구감소지역 300만 한도)")).toBe(true);
  });

  it("S6b 같은 주택을 가~다 토글로 → 200만 · 4,700,000", () => {
    const r = buy(500_000_000, "2026-03-01", 100, small);
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(4_700_000);
  });

  it("경계 2025-12-31 라목 → 200만 + 고지 · 2026-01-01 → 300만", () => {
    const before = buy(250_000_000, "2025-12-31", 59, depop);
    expect(before.reductionAmount).toBe(2_000_000);
    expect(notes(before)).toContain("2026.1.1.");
    expect(buy(250_000_000, "2026-01-01", 59, depop).reductionAmount).toBe(2_500_000);
  });

  it("가~다 불충족 + 라목 충족 → 300만 · 고지가 200만이라 말하지 않는다", () => {
    const r = buy(500_000_000, "2026-03-01", 100, { ...small, ...depop });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(notes(r)).toContain("인구감소지역 주택(라목)으로 300만원 한도를 적용");
    expect(notes(r)).not.toContain("200만원 한도로 계산");
  });

  it("둘 다 충족 → 가~다 라벨", () => {
    const r = buy(250_000_000, "2026-03-01", 59, { ...small, ...depop });
    expect(r.steps.some((s) => s.label === "생애최초 감면 (소형주택 300만 한도)")).toBe(true);
  });
});

describe("⑧·⑫ — 가~다 토글 모순 차단 (Q-1 (가) 면적 필수)", () => {
  const form = (over: Partial<FormState> = {}): FormState => ({
    ...INITIAL_FORM,
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: "250000000",
    balancePaymentDate: "2025-06-01",
    houseCountAfter: "1",
    areaSqm: "59",
    natHousingKind: "collective",
    isFirstHome: true,
    isSmallHouseFirstHome: true,
    ...over,
  });
  const zodMessages = (f: FormState) => {
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
    return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  };

  it("충족(59㎡·2.5억) → ⑧ 통과 · ⑫ 통과", () => {
    expect(validateStep(5, form())).toBeNull();
    expect(zodMessages(form())).toEqual([]);
  });

  it.each([
    ["100㎡", { areaSqm: "100" }, "60㎡"],
    ["면적 미입력", { areaSqm: "" }, "전용면적"],
    ["비수도권 5억", { reportedPrice: "500000000" }, "3억원"],
    ["수도권 7억", { reportedPrice: "700000000", isMetropolitanRegion: true }, "6억원"],
  ] as const)("%s → ⑧ 차단 · ⑫ 차단", (_, over, word) => {
    const f = form(over as Partial<FormState>);
    expect(validateStep(5, f)).toContain(word);
    expect(zodMessages(f).join(" ")).toContain(word);
  });

  // 리뷰 FAIL-1·2 — ⑧이 ④와 같은 가액(`formReportedPrice`: 비유상 0 · 연부 회차 합산)을 본다
  const installment = (sum: string, leftover: string): Partial<FormState> => ({
    reportedPrice: leftover,
    isInstallmentAcquisition: true,
    installments: [{ id: "a", label: "1회차", paymentDate: "2025-06-01", amount: sum }],
  } as Partial<FormState>);

  it.each([
    ["연부 합산 5억 · 거래금액 칸 비움 → 둘 다 차단", installment("500000000", ""), true],
    ["연부 합산 2.5억 · 거래금액 칸 5억 잔존 → 둘 다 통과", installment("250000000", "500000000"), false],
    ["증여로 바꾼 뒤 거래금액 5억 잔존 → 둘 다 통과(가액 0)", { acquisitionCause: "gift", reportedPrice: "500000000" }, false],
  ] as const)("%s", (_, over, blocked) => {
    const f = form(over as Partial<FormState>);
    const ui = validateStep(5, f);
    const api = zodMessages(f).filter((m) => m.includes("소형주택"));
    expect(ui !== null && ui.includes("소형주택")).toBe(blocked);
    expect(api.length > 0).toBe(blocked);
  });

  it("2026 취득 100㎡ → ⑧ 메시지가 라목 토글을 안내", () => {
    expect(validateStep(5, form({ areaSqm: "100", balancePaymentDate: "2026-03-01" }))).toContain("인구감소지역");
  });

  it("라목 토글만 켠 2026 100㎡ 5억 → ⑧ 통과 · ⑫ 통과 · ④ 신규 필드 전달", () => {
    const f = form({
      areaSqm: "100", reportedPrice: "500000000", balancePaymentDate: "2026-03-01",
      isSmallHouseFirstHome: false, isDepopulationAreaFirstHome: true,
    });
    expect(validateStep(5, f)).toBeNull();
    expect(buildAcquisitionTaxBody(f).isDepopulationAreaFirstHome).toBe(true);
    expect(zodMessages(f)).toEqual([]);
  });
});
