/**
 * 생명표 없는 구간(2016.12.2. 전 · 2027.12.1. 이후) — 기대여명 직접 입력 필수. ⑫(route 400)·⑧이 같은 leaf를 쓰는지 고정.
 * 장애인공제(§20①4호) · 정기금 종신(§62 3호) · 신탁 수익시기 미정 종신(§61②) · §33 신탁이익 종신.
 * 사용자 결정 2026-12-07: 당시 공표값이 없는 구간은 조용히 다른 해 표로 계산하지 않는다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { validatePeriodicItem } from "@/lib/calc/estate-item-periodic-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustLifetimeTableGapMessage } from "@/lib/validators/gift-deemed-required-gates";
import type { EstateItem, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

async function post(body: unknown) {
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}
const paths = (json: { issues?: { path: string[] }[] }) => (json.issues ?? []).map((i) => i.path.join("."));

const disabledHeir = (over: object = {}) => ({
  id: "h1",
  relation: "child",
  name: "장애 자녀",
  birthDate: "1976-01-01",
  isDisabled: true,
  gender: "male",
  ...over,
});
const body = (deathDate: string, heirOver: object = {}) => {
  const h = disabledHeir(heirOver);
  return {
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 3e9 }],
    preGiftsWithin10Years: [],
    heirs: [h],
    deductionInput: { heirs: [h] },
    creditInput: { isFiledOnTime: true },
  };
};
const inh8 = (b: object) => validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);

describe("§20①4호 장애인공제 — 생명표 없는 구간", () => {
  it.each(["2016-06-01", "2027-12-01"])("🔴 %s 직접 입력 없음 → ⑫ 400 · ⑧ 차단", async (date) => {
    const r = await post(body(date));
    expect(r.status).toBe(400);
    expect(paths(r.json)).toContain("deductionInput.heirs.0.lifeExpectancyOverride");
    expect(inh8(body(date))).toMatch(/기대여명 직접 입력/);
  });

  it("🟢 직접 입력하면 통과 · 표가 있는 날(2027.11.30.)은 입력 없이 통과", async () => {
    expect((await post(body("2016-06-01", { lifeExpectancyOverride: 40.7 }))).status).toBe(200);
    expect(inh8(body("2016-06-01", { lifeExpectancyOverride: 40.7 }))).toBeNull();
    expect((await post(body("2027-11-30"))).status).toBe(200);
    expect(inh8(body("2027-11-30"))).toBeNull();
    // 종전 구간 시작일(2026.12.1.)은 2025년 표(2026.12.9. 공표)가 들어와 입력 없이 통과 — 12.9. 전은 2024년 표
    expect((await post(body("2026-12-01"))).status).toBe(200);
    expect(inh8(body("2026-12-01"))).toBeNull();
  });
});

describe("정기금·신탁 종신 — 생명표 없는 구간 (⑧ leaf)", () => {
  const periodic = (over: Partial<EstateItem>) =>
    ({ id: "p", category: "periodic_payment", name: "연금", periodicAnnualAmount: 12e6, periodicAnnuityType: "lifetime", periodicBeneficiaryGender: "male", periodicBeneficiaryAge: 60, ...over }) as EstateItem;

  it("§62 종신 — 2016.6.1.은 직접 입력 요구 · 2010.6.1.(75세까지)·2027.11.30.은 아님", () => {
    expect(validatePeriodicItem(periodic({}), "2016-06-01")).toMatch(/기대여명 연수 직접 입력/);
    expect(validatePeriodicItem(periodic({ periodicRemainingYearsOverride: 22 }), "2016-06-01")).toBeNull();
    expect(validatePeriodicItem(periodic({}), "2010-06-01")).toBeNull();
    expect(validatePeriodicItem(periodic({}), "2027-11-30")).toBeNull();
  });

  it("§61② 신탁 수익시기 미정 종신 — 2027.12.1.은 직접 입력 요구", () => {
    const trust = { id: "t", category: "trust_benefit", trustBeneficiaryType: "diff_income", trustAnnuityType: "lifetime", trustBeneficiaryGender: "female", trustBeneficiaryAge: 50 } as EstateItem;
    expect(trustDateIssue(trust, "2027-12-01")?.message).toMatch(/기대여명 연수 직접 입력/);
    expect(trustDateIssue({ ...trust, trustRemainingYearsOverride: 35 } as EstateItem, "2027-12-01")).toBeUndefined();
    expect(trustDateIssue(trust, "2027-11-30")).toBeUndefined();
  });

  it("§33 신탁이익 종신 — 수익권 증여시기 2027.12.1.이면 기대여명 직접 입력 요구", () => {
    expect(trustLifetimeTableGapMessage("lifetime", 0, "same", "2027-12-01", "2027-12-01")).toMatch(/기대여명\(연\)을 직접 입력/);
    expect(trustLifetimeTableGapMessage("lifetime", 30, "same", "2027-12-01", "2027-12-01")).toBeNull();
    expect(trustLifetimeTableGapMessage("lifetime", 0, "same", "2027-11-30", "2027-11-30")).toBeNull();
    // 원본만 — 원본권 증여시기로 본다(숨은 수익권 날짜 무시)
    expect(trustLifetimeTableGapMessage("lifetime", 0, "diff_principal", "2027-12-05", "2027-11-30")).toBeNull();
  });
});
