/**
 * 상속개시일로 끝나는 기간은 상속개시일 당일을 넣는다 (사용자 결정 2027-01-02).
 * 2021-06-02부터 2026-06-01(상속개시일)까지는 5년이다. 연·월은 민법 §160②③.
 */
import { describe, expect, it } from "vitest";

import { suggestFBOperatingYears } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { deriveFBDecedentShareholding } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { deriveFBDecedentCEO } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { unmetInstallmentFbRequirements } from "@/lib/tax-engine/credits/installment-family-business";
import { calcCohabitYears } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";

const DEATH = "2026-06-01";

describe("가업 영위연수·지분 10년", () => {
  it("영위연수 제안 — 당일까지 10년", () => {
    expect(suggestFBOperatingYears("2016-06-02", DEATH)).toBe(10);
    expect(suggestFBOperatingYears("2016-06-03", DEATH)).toBe(9);
    expect(suggestFBOperatingYears("2016-02-29", "2026-02-28")).toBe(10);
    expect(suggestFBOperatingYears("2016-02-29", "2026-02-27")).toBe(9);
  });
  it("지분 10년 계속 보유 — 당일까지", () => {
    expect(deriveFBDecedentShareholding(0.4, "2016-06-02", DEATH, false)).toBe(true);
    expect(deriveFBDecedentShareholding(0.4, "2016-06-03", DEATH, false)).toBe(false);
  });
  it("지분율 임계의 시행 시기는 상속개시일 그대로 본다", () => {
    expect(deriveFBDecedentShareholding(0.45, "2000-01-01", "2022-12-31", false)).toBe(false);
  });
});

describe("가업 대표이사 재직", () => {
  const ceo = (startDate: string, endDate: string, opening = "1990-01-01", death = DEATH) =>
    deriveFBDecedentCEO([{ startDate, endDate }], opening, death);

  it("10년 중 5년 — 당일까지 재직하면 5년", () => {
    expect(ceo("2021-06-02", DEATH).satisfiedAlternative).toBe(3);
    expect(ceo("2021-06-03", DEATH).met).toBe(false);
  });
  it("10년 창은 당일을 마지막 날로 한다 — 창 밖 하루는 세지 않는다", () => {
    expect(ceo("2016-06-02", "2021-06-01").satisfiedAlternative).toBe(3);
    expect(ceo("2016-06-01", "2021-05-31").met).toBe(false);
  });
  it("영위기간에도 당일이 든다 — 절반 판정", () => {
    const half = (end: string) => ceo("2000-01-01", end, "2000-01-01", "2019-12-31");
    expect(half("2009-12-31").satisfiedAlternative).toBe(1);
    const longer = (end: string) => ceo("2000-01-01", end, "2000-01-01", "2020-01-01");
    expect(longer("2009-12-31").met).toBe(false);
    expect(longer("2010-01-01").satisfiedAlternative).toBe(1);
  });
});

describe("가업 연부연납 §68③", () => {
  const unmet = (over: Record<string, unknown>) =>
    unmetInstallmentFbRequirements({
      deathDate: DEATH,
      isSmeOrMedium: true,
      businessType: "unlisted",
      sharePercent: 40,
      shareHeldSince: "2000-01-01",
      managedSince: "2000-01-01",
      ceoFrom: "2000-01-01",
      heirSucceededCeo: false,
      heirIsAdult: true,
      heirOfficerByDeadline: true,
      heirCeoWithinTwoYears: true,
      ...over,
    } as never);

  it("지분·경영 5년은 당일까지", () => {
    expect(unmet({ shareHeldSince: "2021-06-02" })).toEqual([]);
    expect(unmet({ managedSince: "2021-06-02", ceoFrom: "2021-06-02" })).toEqual([]);
    expect(unmet({ shareHeldSince: "2021-06-03" })).toHaveLength(1);
  });
  it("소급 5년 중 3년 — 당일까지", () => {
    expect(unmet({ ceoFrom: "2023-06-02" })).toEqual([]);
    expect(unmet({ ceoFrom: "2023-06-03" })).toHaveLength(1);
  });
});

describe("동거주택 10년 (§23의2①1호)", () => {
  const years = (start: string, death = DEATH, birth?: string) => {
    const r = calcCohabitYears(start, death, birth, undefined, 0);
    return [r.effectiveYears, r.effectiveMonths];
  };

  it("당일까지 10년", () => {
    expect(years("2016-06-02")).toEqual([10, 0]);
    expect(years("2016-06-03")).toEqual([9, 11]);
  });
  it("성년일부터 센다", () => {
    expect(years("2000-01-01", DEATH, "1997-06-02")).toEqual([10, 0]);
    expect(years("2000-01-01", DEATH, "1997-06-03")).toEqual([9, 11]);
  });
  it("상속개시일까지 떨어져 살았으면 당일은 함께 산 날이 아니다", () => {
    const r = calcCohabitYears("2010-06-02", DEATH, undefined, [{ type: "conscription", startDate: "2020-06-02", endDate: DEATH }], 0);
    expect([r.effectiveYears, r.effectiveMonths, r.meetsRequirement]).toEqual([10, 0, true]);
  });
});

describe("동거 — 상속개시일까지 이어진 사유는 당일도 떨어져 산 날", () => {
  const calc = (reason: { type: "work" | "conscription" | "overseas_grad"; startDate: string; endDate: string }) =>
    calcCohabitYears("2014-06-02", DEATH, undefined, [reason], 0);

  it("제외 일수에 당일이 든다 — 5/1부터 상속개시일(6/1)까지 32일", () => {
    const r = calc({ type: "work", startDate: "2026-05-01", endDate: "2026-07-01" });
    expect([r.reasonExcludedDays, r.reasonBreakdown[0].clampedDays]).toEqual([32, 32]);
  });
  it("상속개시일에 시작해 이어진 사유는 1일", () => {
    expect(calc({ type: "conscription", startDate: DEATH, endDate: DEATH }).reasonExcludedDays).toBe(1);
  });
  it("인정되지 않는 사유가 당일까지 이어지면 0년, 단절일은 상속개시일로 적는다", () => {
    const r = calc({ type: "overseas_grad", startDate: "2025-01-01", endDate: "2027-01-01" });
    expect([r.effectiveYears, r.effectiveMonths, r.restartDate]).toEqual([0, 0, DEATH]);
  });
});
