/**
 * Anchor — 연부연납 원금 끝수는 첫 회에 합산 (국고금 관리법 §47① · 시행령 §109조의2①)
 *
 * §47①: 국고금 수입에서 10원 미만 끝수는 계산하지 않는다.
 * 시행령 §109조의2①: 분할 징수할 때 분할금액에 10원 미만 끝수가 있으면(2호) 그 끝수를
 *   **최초의 수입금에 합산**한다(§47① 단서의 예외).
 * ⇒ 회분 원금 = (대상 ÷ 분할 회수)의 10원 미만 버림, 나머지(나눗셈 끝수 포함)는 첫 회분.
 */
import { describe, it, expect } from "vitest";
import { calcInstallmentSchedule } from "@/lib/tax-engine/credits/installment-payment";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const base = {
  eventDate: d("2024-03-01"),
  filingDeadline: d("2025-06-30"),
  today: d("2030-01-01"),
};

describe("원금 끝수 — 첫 회 합산", () => {
  it("균등 5년: 100,000,001 ÷ 6 → 회분 16,666,660 · 회차0 = 나머지 16,666,701", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 100_000_001, requestedYears: 5 });
    const p = r.rows.map((x) => x.principal);
    expect(p).toEqual([16_666_701, 16_666_660, 16_666_660, 16_666_660, 16_666_660, 16_666_660]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100_000_001);
    expect(r.deferredTotal).toBe(100_000_001 - 16_666_701); // §72 허가 총세액 = 첫 회 이후분
  });

  it("가업 10년 거치: 첫 원금 회차(10년차)가 나머지를 받는다", () => {
    const r = calcInstallmentSchedule({
      ...base,
      finalTax: 1_100_000_005,
      requestedYears: 10,
      familyBusiness: {
        familyBusinessValue: 1_100_000_000,
        familyBusinessDeduction: 0,
        grossEstateValue: 1_100_000_000, // 비율 100%
        mode: "grace10",
      },
    });
    const fb = r.rows.filter((x) => x.segment === "family_business");
    // 1,100,000,005 ÷ 11 = 100,000,000.45 → 회분 100,000,000, 첫 원금 회차 = 100,000,005
    expect(fb.find((x) => x.installmentNo === 10)!.principal).toBe(100_000_005);
    expect(fb.find((x) => x.installmentNo === 20)!.principal).toBe(100_000_000);
    expect(fb.reduce((a, x) => a + x.principal, 0)).toBe(1_100_000_005);
  });
});

describe("1천만원 단서(§71② 단서)도 회분 = 10원 미만 버린 금액으로 판정", () => {
  it("20,000,029 ÷ 2 = 10,000,014.5 → 회분 10,000,010 > 1천만 → 1년 적격", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 20_000_029 + 10, requestedYears: 3 });
    // 20,000,039: y=1 → 10,000,019.5 → 10,000,010 (>1천만 ✓), y=2 → 6,666,679 (✗)
    expect(r.appliedYears).toBe(1);
    expect(r.rows.map((x) => x.principal)).toEqual([10_000_029, 10_000_010]);
  });

  it("20,000,019 ÷ 2 = 10,000,009.5 → 회분 10,000,000 (초과 아님) → 신청할 기간이 없어 일정표 없음 (N-79)", () => {
    const r = calcInstallmentSchedule({ ...base, finalTax: 20_000_019, requestedYears: 1 });
    expect(r.rows).toHaveLength(0);
    expect(r.unsupportedReason).toContain("신청할 수 있는 연부연납 기간이 없습니다");
    // 끝수를 버리기 전 금액은 1천만원을 넘는 구간 — 어느 금액으로 재는지 확인 필요
    expect(r.unsupportedReason).toContain("확인이 필요");
  });
});
