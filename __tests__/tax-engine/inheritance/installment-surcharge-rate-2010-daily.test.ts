/**
 * Anchor — 연부연납 가산율 2010.4.1.~2011.4.10. 일 10만분의 11.8 (집행기준 72-69-1 표)
 *
 * - 2010.4.1. 전 신청분: 가산율 연혁 없음 → 일정표 대신 사유
 * - 2010.4.1.~2011.4.10. 신청분: 일 11.8/100,000 — 윤년이 낀 꽉 찬 1년도 366일치(일 단위 고시) + 확인 필요 안내
 * - 2011.4.11. 이후: 연 37/1,000 (안내 없음)
 * - 집행기준 표와 다른 두 칸은 법령 본문대로: 2012.3.1.(국기칙 제262호 부칙 제1조 단서) · 2014.3.14. 2.9%(제404호)
 */
import { describe, it, expect } from "vitest";
import { calcInstallmentSchedule } from "@/lib/tax-engine/credits/installment-payment";
import { lookupSurchargeRate } from "@/lib/tax-engine/data/installment-surcharge-rates";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const TODAY = d("2026-12-10");

const schedule = (filingDeadline: string) =>
  calcInstallmentSchedule({
    finalTax: 600_000_000,
    eventDate: d("2010-01-15"),
    filingDeadline: d(filingDeadline),
    requestedYears: 5,
    today: TODAY,
  });

const isUnverifiedNote = (n: string) => n.startsWith("확인 필요: 2010. 4. 1.~2011. 4. 10.");

describe("연부연납 가산율 2010.4.1.~2011.4.10. 일 11.8/100,000", () => {
  it("R10-1 신청일 2010.7.31. — 회차별 가산금 = 잔액 × 일수 × 11.8/100,000 (2회차 366일)", () => {
    const r = schedule("2010-07-31");
    expect(r.unsupportedReason).toBeUndefined();
    const sur = r.rows.map((x) => x.surcharge);
    expect(sur).toEqual([
      0,
      21_535_000, // 5억 × 365 × 0.000118
      17_275_200, // 4억 × 366 × 0.000118 (2012.2.29. 포함 — 연이율 그대로면 17,228,000)
      12_921_000, // 3억 × 365
      8_614_000, // 2억 × 365
      4_307_000, // 1억 × 365
    ]);
    expect(r.notes.some(isUnverifiedNote)).toBe(true);
  });

  it("R10-2 경계: 2010.3.31. 신청 → 일정표 없음 + 사유 · 2010.4.1. 신청 → 계산", () => {
    const before = schedule("2010-03-31");
    expect(before.rows).toHaveLength(0);
    expect(before.unsupportedReason).toContain("2010. 4. 1. 전");
    const on = schedule("2010-04-01");
    expect(on.unsupportedReason).toBeUndefined();
    expect(on.rows[1].surcharge).toBe(21_535_000); // 2010.4.1.~2011.4.1. 365일
  });

  it("R10-3 경계: 2011.4.10. 신청 → 일 율 + 안내 · 2011.4.11. 신청 → 연 3.7%, 안내 없음", () => {
    const last = schedule("2011-04-10");
    expect(last.rows[1].surcharge).toBe(21_594_000); // 2011.4.10.~2012.4.10. 366일 (2012.2.29. 포함)
    expect(last.notes.some(isUnverifiedNote)).toBe(true);
    const next = schedule("2011-04-11");
    expect(next.rows[1].surcharge).toBe(18_500_000); // 5억 × 3.7%
    expect(next.notes.some(isUnverifiedNote)).toBe(false);
  });
});

describe("집행기준 72-69-1 표와 다른 칸 — 법령 본문대로", () => {
  it("R10-4 연 40/1,000 시작 = 2012.3.1.(2.28. 공포일 아님)", () => {
    expect(lookupSurchargeRate(d("2012-02-29"))).toBe(0.037);
    expect(lookupSurchargeRate(d("2012-03-01"))).toBe(0.04);
  });

  it("R10-5 2014.3.14. 연 29/1,000 (집행기준 표에 없는 행)", () => {
    expect(lookupSurchargeRate(d("2014-03-13"))).toBe(0.034);
    expect(lookupSurchargeRate(d("2014-03-14"))).toBe(0.029);
  });
});
