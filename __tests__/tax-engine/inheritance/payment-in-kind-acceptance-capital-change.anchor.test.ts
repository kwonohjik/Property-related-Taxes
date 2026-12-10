/**
 * Anchor — 물납 수납가액 증자·감자 (상증령 §75①1호 · 상증칙 §20의2 · 집행기준 73-75-1)
 *
 * - 산식 4종: 무상증자 V/(1+n) · 유상증자 (V+A×n)/(1+n) · 무상감자 V/(1−n) · 유상감자 (V−A×n)/(1−n)
 * - 여러 건 = 순서대로 연쇄, 건마다 원 미만 버림 (국세청 재산세과-91: 12,142 → 11,428)
 * - 공모증자·특별법 증자 신주 = 산식 미적용 (칙 §20의2②)
 * - 주식 수 = 물납 신청 시점 보유분(신·구주 구분 없음, 재산(상속)46014-310)
 */
import { describe, it, expect } from "vitest";
import { calcSecuritiesAcceptance } from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import type {
  CapitalChangeEvent,
  SecuritiesAcceptanceInput,
} from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";

const base = (over: Partial<SecuritiesAcceptanceInput>): SecuritiesAcceptanceInput => ({
  applicationDate: "2011-02-01",
  requestedTax: 10_000_000,
  shares: 1_000,
  baseTotalValue: 15_000_000, // 1주당 과세가액 15,000
  noticeUnitValue: 100_000, // 하락 없음
  declineReasonApplies: false,
  otherEstateValue: 0,
  ...over,
});
const ev = (kind: CapitalChangeEvent["kind"], ratio: number, perShareAmount = 0, excluded = false): CapitalChangeEvent => ({
  kind,
  ratio,
  perShareAmount,
  excluded,
});

describe("§75①1호 증자·감자 수납가액", () => {
  it("CC-1 재산세과-91 — 유상증자 2회 연쇄: 12,142 → 11,428, 물납 875주", () => {
    const r = calcSecuritiesAcceptance(
      base({
        capitalChanges: [ev("paid_issue", 0.4, 5_000), ev("paid_issue", 0.5, 10_000)],
        currentShares: 2_100, // 1,000 × 1.4 × 1.5
      }),
    );
    expect(r.capitalChange?.steps.map((st) => st.unitAfter)).toEqual([12_142, 11_428]);
    expect(r.capitalChange?.acceptanceUnitValue).toBe(11_428);
    expect(r.acceptanceTotalValue).toBe(23_998_800); // 11,428 × 2,100
    expect(r.sharesToPay).toBe(875);
    expect(r.paidValue).toBe(9_999_500);
    expect(r.remainingTax).toBe(500);
  });

  it("CC-2 무상증자 1:1 — 15,000 ÷ 2 = 7,500", () => {
    const r = calcSecuritiesAcceptance(
      base({ capitalChanges: [ev("free_issue", 1)], currentShares: 2_000 }),
    );
    expect(r.capitalChange?.acceptanceUnitValue).toBe(7_500);
    expect(r.sharesToPay).toBe(1_333); // 10,000,000 ÷ 7,500
  });

  it("CC-3 무상감자 0.5 — 재산상속46014-560(과세가액 합계 ÷ 감자 후 주식 수): 30,000", () => {
    const r = calcSecuritiesAcceptance(
      base({ capitalChanges: [ev("free_reduction", 0.5)], currentShares: 500 }),
    );
    expect(r.capitalChange?.acceptanceUnitValue).toBe(30_000);
    expect(r.acceptanceTotalValue).toBe(15_000_000); // 평가기준일 가액 그대로
  });

  it("CC-4 유상감자 0.2 · 1주당 지급 5,000 — (15,000 − 1,000) ÷ 0.8 = 17,500", () => {
    const r = calcSecuritiesAcceptance(
      base({ capitalChanges: [ev("paid_reduction", 0.2, 5_000)], currentShares: 800 }),
    );
    expect(r.capitalChange?.acceptanceUnitValue).toBe(17_500);
  });

  it("CC-5 1주당 과세가액에 원 미만이 있어도 첫 건은 버림 전 값으로 계산", () => {
    // 10,000,001 ÷ 1,000 = 10,000.001 → 무상 1:1 → 5,000.0005 → 5,000
    const r = calcSecuritiesAcceptance(
      base({ baseTotalValue: 10_000_001, capitalChanges: [ev("free_issue", 1)], currentShares: 2_000 }),
    );
    expect(r.capitalChange?.steps[0].unitBefore).toBe(10_000);
    expect(r.capitalChange?.acceptanceUnitValue).toBe(5_000);
  });

  it("CC-6 공모증자 신주(칙 §20의2②) — 산식 미적용 · 안내", () => {
    const r = calcSecuritiesAcceptance(
      base({ capitalChanges: [ev("paid_issue", 0.5, 5_000, true)], currentShares: 1_500 }),
    );
    expect(r.capitalChange?.steps[0].unitAfter).toBe(15_000);
    expect(r.capitalChange?.acceptanceUnitValue).toBe(15_000);
    expect(r.acceptanceTotalValue).toBe(22_500_000); // 15,000 × 1,500
    expect(r.warnings.some((w) => w.includes("공모증자"))).toBe(true);
  });

  it("CC-7 1호+3호 — 무상 1:1 후 1주당 3,000(환산 7,500 대비 60% 하락) → 발송일 전일 가액 수납 + 확인 필요", () => {
    const r = calcSecuritiesAcceptance(
      base({
        applicationDate: "2021-05-01",
        noticeUnitValue: 3_000,
        declineReasonApplies: true,
        otherEstateValue: 100_000_000,
        capitalChanges: [ev("free_issue", 1)],
        currentShares: 2_000,
      }),
    );
    expect(r.meetsDeclineRate).toBe(true);
    expect(r.revalued).toBe(true);
    expect(r.noticeTotalValue).toBe(6_000_000); // 3,000 × 2,000
    expect(r.acceptanceTotalValue).toBe(6_000_000);
    expect(r.warnings.some((w) => w.startsWith("확인 필요: 증자·감자"))).toBe(true);
  });

  it("CC-8 무상 1:1만 있고 주가가 그만큼 반으로 — 하락으로 보지 않음(환산 후 비교)", () => {
    const r = calcSecuritiesAcceptance(
      base({
        applicationDate: "2021-05-01",
        noticeUnitValue: 7_500,
        declineReasonApplies: true,
        capitalChanges: [ev("free_issue", 1)],
        currentShares: 2_000,
      }),
    );
    expect(r.meetsDeclineRate).toBe(false);
    expect(r.acceptanceTotalValue).toBe(15_000_000);
  });

  it("CC-9 증자·감자 없음 → 기존 결과와 같고 capitalChange 없음", () => {
    const r = calcSecuritiesAcceptance(base({}));
    expect(r.capitalChange).toBeUndefined();
    expect(r.acceptanceTotalValue).toBe(15_000_000);
    expect(r.sharesToPay).toBe(666);
  });

  it("CC-10 감자주식수 1 이상·보유 주식 수 0은 입력 오류", () => {
    expect(() =>
      calcSecuritiesAcceptance(base({ capitalChanges: [ev("free_reduction", 1)], currentShares: 1 })),
    ).toThrow();
    expect(() =>
      calcSecuritiesAcceptance(base({ capitalChanges: [ev("free_issue", 1)], currentShares: 0 })),
    ).toThrow();
  });
});
