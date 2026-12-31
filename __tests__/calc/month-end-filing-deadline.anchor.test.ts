/**
 * Anchor — 「~이 속하는 달의 말일부터 N개월」 기한 (상증법 §67①·§68①·§70②·§18의2⑨·§18의3⑦, 법인세법 §60①)
 *
 * 말일은 초일불산입(민법 §157)이라 다음 달 1일부터 역으로 센다(§160①) → **만료 월의 말일**.
 * 종전 `addMonths(endOfMonth(d), n)`은 말일이 30·28·29일인 달에서 1~3일 짧았다
 * (2025-04-10 증여 → 07-30, 2025-02-10 증여 → 05-28). 국세청 증여세 안내 예시
 * 「증여일 2021.4.10. → 신고기한 2021.7.31.」와 같은 계산.
 *
 * 수치 영향(실측 2026-12-07): 결정세액 1억 · 2025-02-10 증여 · 2025-06-30 기한후신고 —
 *   종전 기한 05-28 → 「1개월 초과」 감면 30% → 무신고가산세 14,000,000원
 *   법정 기한 05-31 → 「1개월 이내」 감면 50% → 10,000,000원 (4,000,000원 과다였다)
 */
import { describe, it, expect } from "vitest";
import { monthEndPeriodEnd } from "@/lib/tax-engine/civil-period";
import {
  getGiftFilingDueDates,
  getInheritanceFilingDueDates,
} from "@/lib/calc/inheritance-gift-filing-deadline";
import { resolveGiftStatutoryDeadline } from "@/lib/calc/gift-api";
import { calcInheritanceGiftFilingPenalty } from "@/lib/tax-engine/inheritance-gift-penalty";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("monthEndPeriodEnd — 만료 월의 말일", () => {
  it.each([
    ["2025-04-10", 3, "2025-07-31"],
    ["2025-02-10", 3, "2025-05-31"],
    ["2024-02-29", 6, "2024-08-31"],
    ["2025-06-30", 2, "2025-08-31"],
    ["2025-11-15", 6, "2026-05-31"],
    ["2024-08-10", 6, "2025-02-28"],
    ["2025-08-10", 6, "2026-02-28"],
    ["2023-08-10", 6, "2024-02-29"],
    ["2025-12-31", 3, "2026-03-31"],
  ] as const)("%s 속하는 달 말일부터 %i개월 → %s", (event, months, expected) => {
    expect(iso(monthEndPeriodEnd(d(event), months))).toBe(expected);
  });
});

describe("상속·증여 신고·분납기한", () => {
  it("MED-1 증여 2025-04-10 → 신고 07-31 · 분납 09-30 / 2025-02-10 → 05-31 · 07-31", () => {
    expect(getGiftFilingDueDates("2025-04-10")).toEqual({ filing: "2025-07-31", installment: "2025-09-30" });
    expect(getGiftFilingDueDates("2025-02-10")).toEqual({ filing: "2025-05-31", installment: "2025-07-31" });
  });

  it("MED-2 상속 2025-04-10 → 10-31 · 비거주자 2026-01-31 / 2025-06-10 → 12-31", () => {
    expect(getInheritanceFilingDueDates("2025-04-10").filing).toBe("2025-10-31");
    expect(getInheritanceFilingDueDates("2025-04-10", { decedentType: "non_resident", foreignAddressHeir: undefined }).filing).toBe("2026-01-31");
    expect(getInheritanceFilingDueDates("2025-06-10").filing).toBe("2025-12-31");
  });

  it("MED-3 증여 폼 → 엔진 기한 → 기한후신고 감면 50% · 무신고가산세 10,000,000원", () => {
    const deadline = resolveGiftStatutoryDeadline({ ...INITIAL_FORM, giftDate: "2025-02-10" });
    expect(deadline).toBe("2025-05-31");
    const r = calcInheritanceGiftFilingPenalty(100_000_000, {
      filingStatus: "late",
      statutoryDeadline: deadline,
      actualFilingDate: "2025-06-30",
    });
    expect(r.reductionRate).toBe(0.5);
    expect(r.filingPenalty).toBe(10_000_000);
  });
});

describe("§23 재해손실공제 — 신고기한 이내 재난 (casualty·⑧ 같은 기한)", () => {
  it("MED-4 2025-04-10 사망 · 2025-10-31 재난 → 기한(10-31) 이내라 공제", async () => {
    const { calcCasualtyLossDeduction } = await import("@/lib/tax-engine/deductions/casualty-loss-deduction");
    const r = calcCasualtyLossDeduction(
      { items: [{ estateItemId: "m", lossValue: 100_000_000 }], disasterType: "fire", disasterDate: "2025-10-31" },
      "2025-04-10",
    );
    expect(r.deduction).toBe(100_000_000);
  });
});
