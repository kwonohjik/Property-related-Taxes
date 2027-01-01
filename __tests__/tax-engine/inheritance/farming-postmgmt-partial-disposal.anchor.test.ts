/**
 * 영농상속공제 사후관리 — 영농상속재산 일부 처분은 처분한 비율만큼만 산입한다 (리뷰 N-30)
 *
 * 근거: 상증칙 별지 제9호서식 부표 6 ㉖ = ㉓ × (㉔/㉕) · 기본통칙 18-0…3 ②2호(상속개시일 현재 평가액) ·
 * 서면-2020-법규재산-4153(사실관계: 영농상속재산 3,837,230,000 · 공제 15억 · 일부 처분).
 * 법률·시행령에는 비율 문구가 없다. 영농 종사 중단·조세포탈·회계부정은 전액이다.
 */
import { describe, expect, it } from "vitest";

import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtInputSchema } from "@/lib/validators/farming-post-mgmt-input-schema";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const uncapped = (base: number) => ({
  taxableEstateValue: base,
  rawTotalDeduction: 0,
  deductionLimit: base,
  appraisalFee: 0,
});

const DISPOSED = 599_616_000;
const TOTAL = 3_837_230_000;
const DEDUCTION = 1_500_000_000;

const BASE: FarmingPostMgmtInput = {
  violation: "asset_disposed",
  violationDate: "2026-06-01",
  inheritanceStartDate: "2024-03-10",
  filingDeadline: "2024-09-30",
  originalReturn: uncapped(1_000_000_000),
  interestRate: 0.031,
  disposedFarmingAssetValue: DISPOSED,
  totalFarmingAssetValue: TOTAL,
};

describe("N-30 — 일부 처분은 비율 산입", () => {
  it("산입 234,394,081 → 추징 93,757,632 + 이자 4,849,452", () => {
    const r = calcFarmingPostMgmt(DEDUCTION, BASE);
    expect(r.taxableAmountAddback).toBe(234_394_081);
    expect(r.recaptureAmount).toBe(93_757_632);
    expect(r.interestAmount).toBe(4_849_452);
    expect(r.totalRecapture).toBe(98_607_084);
  });

  it("산식 줄에 두 가액과 처분 비율 산입임을 적는다", () => {
    const r = calcFarmingPostMgmt(DEDUCTION, BASE);
    const row = (head: string) => r.breakdown.find((s) => s.label.startsWith(head));
    expect(row("영농상속받은 재산가액")?.amount).toBe(TOTAL);
    expect(row("처분한 재산가액")?.amount).toBe(DISPOSED);
    const addback = row("상속세 과세가액 산입액");
    expect(addback?.amount).toBe(234_394_081);
    expect(addback?.label).toContain("× 처분 비율");
    expect(addback?.note).toContain("처분한 재산가액이 차지하는 비율만큼");
    expect(addback?.note).toContain("부표 6");
  });

  it("전부 처분(처분가액 = 전체)이면 공제액 전액", () => {
    const r = calcFarmingPostMgmt(DEDUCTION, { ...BASE, disposedFarmingAssetValue: TOTAL });
    expect(r.taxableAmountAddback).toBe(DEDUCTION);
  });

  it.each(["farming_ceased", "tax_fraud_conviction", "accounting_fraud"] as const)(
    "%s는 가액을 넣어도 전액",
    (violation) => {
      const r = calcFarmingPostMgmt(DEDUCTION, { ...BASE, violation, actDate: "2025-01-10" });
      expect(r.taxableAmountAddback).toBe(DEDUCTION);
    },
  );

  it.each([
    ["처분가액 없음", { disposedFarmingAssetValue: undefined }],
    ["전체가액 없음", { totalFarmingAssetValue: undefined }],
    ["처분가액 0", { disposedFarmingAssetValue: 0 }],
    ["처분가액 > 전체", { disposedFarmingAssetValue: TOTAL + 1 }],
  ])("%s — 전액으로 채우지 않고 오류", (_label, patch) => {
    expect(() => calcFarmingPostMgmt(DEDUCTION, { ...BASE, ...patch })).toThrow("재산");
    expect(farmingPostMgmtInputSchema.safeParse({ ...BASE, ...patch }).success).toBe(false);
  });

  it("스키마는 두 가액을 버리지 않는다", () => {
    const parsed = farmingPostMgmtInputSchema.parse(BASE);
    expect(parsed.disposedFarmingAssetValue).toBe(DISPOSED);
    expect(parsed.totalFarmingAssetValue).toBe(TOTAL);
    expect(
      farmingPostMgmtInputSchema.safeParse({
        ...BASE,
        violation: "farming_ceased",
        disposedFarmingAssetValue: undefined,
        totalFarmingAssetValue: undefined,
      }).success,
    ).toBe(true);
  });

  it("전체 가액이 공제액보다 작으면 오류", () => {
    const patch = { disposedFarmingAssetValue: 500_000_000, totalFarmingAssetValue: DEDUCTION - 1 };
    expect(() => calcFarmingPostMgmt(DEDUCTION, { ...BASE, ...patch })).toThrow("공제액보다 작을 수 없습니다");
    expect(calcFarmingPostMgmt(DEDUCTION, { ...BASE, ...patch, totalFarmingAssetValue: DEDUCTION }).taxableAmountAddback).toBe(500_000_000);
  });

  it("두 가액이 필요 없는 경우(5년 경과·정당사유)는 스키마도 통과", () => {
    const noValues = { ...BASE, disposedFarmingAssetValue: undefined, totalFarmingAssetValue: undefined };
    for (const patch of [{ violationDate: "2029-03-11" }, { justifiedReason: "expropriation" as const }]) {
      expect(farmingPostMgmtInputSchema.safeParse({ ...noValues, ...patch }).success).toBe(true);
    }
    // 5년 만료일 당일은 기간 안 — 가액이 필요하다
    expect(farmingPostMgmtInputSchema.safeParse({ ...noValues, violationDate: "2029-03-10" }).success).toBe(false);
    // 법인주식 처분 사유는 최대주주를 유지할 때만 면제
    expect(farmingPostMgmtInputSchema.safeParse({ ...noValues, justifiedReason: "corporate_stock_disposal" }).success).toBe(false);
  });

  it("당초 공제적용한도액 0원이면 가액 없이도 통과하고 0", () => {
    const zero = {
      ...BASE,
      originalReturn: { ...BASE.originalReturn, deductionLimit: 0 },
      disposedFarmingAssetValue: undefined,
      totalFarmingAssetValue: undefined,
    };
    expect(farmingPostMgmtInputSchema.safeParse(zero).success).toBe(true);
    expect(calcFarmingPostMgmt(DEDUCTION, zero).totalRecapture).toBe(0);
  });

  it("5년 경과·정당한 사유는 가액 없이도 종전대로 0", () => {
    const noValues = { ...BASE, disposedFarmingAssetValue: undefined, totalFarmingAssetValue: undefined };
    expect(calcFarmingPostMgmt(DEDUCTION, { ...noValues, violationDate: "2030-01-02" }).totalRecapture).toBe(0);
    expect(calcFarmingPostMgmt(DEDUCTION, { ...noValues, justifiedReason: "expropriation" }).totalRecapture).toBe(0);
  });
});

/**
 * 상증칙 §6 단서 — 「영농상속받은 재산을 처분하는 경우를 제외한다」. §16⑥7호는 처분의 정당한 사유가 아니다.
 * 2016.3.21. 개정(기획재정부령 제557호, 부칙 §2) 뒤의 어순은 다르게 읽힐 여지가 있어 「확인 필요」를 붙인다
 * (사용자 결정 2027-01-01).
 */
describe("§16⑥7호 — 재산 처분에는 적용되지 않는다", () => {
  const BEFORE: FarmingPostMgmtInput = {
    ...BASE,
    inheritanceStartDate: "2016-03-20",
    filingDeadline: "2016-09-30",
    violationDate: "2018-06-01",
    justifiedReason: "other_similar",
  };
  const readingNote = (r: ReturnType<typeof calcFarmingPostMgmt>) =>
    (r.confirmationNeeded ?? []).some((c) => c.includes("사유가 끝난 뒤의 처분"));

  it.each([
    ["2016.3.21. 전 상속", {}, false],
    ["개정 시행일의 상속", { inheritanceStartDate: "2016-03-21" }, true],
    ["현행 상속", { inheritanceStartDate: "2024-03-10", filingDeadline: "2024-09-30", violationDate: "2026-06-01" }, true],
  ])("%s — 처분 비율만큼 추징, 확인 필요는 개정 뒤 상속에만", (_label, patch, needsConfirm) => {
    const r = calcFarmingPostMgmt(DEDUCTION, { ...BEFORE, ...patch });
    expect(r.recaptureRequired).toBe(true);
    expect(r.taxableAmountAddback).toBe(234_394_081);
    const row = r.breakdown.find((s) => s.label.includes("재산 처분에 적용되지 않아 추징"));
    // 2016.1.1.~2.4. 상속은 당시 령 §16④, 그 뒤는 §16⑥ — 조문 번호는 상속개시일 시행본
    expect(row?.label).toContain("§16⑥7호");
    expect(row?.note).toContain("상증칙 §6 단서");
    expect(readingNote(r)).toBe(needsConfirm);
  });

  it("처분 가액을 요구한다 (스키마)", () => {
    const noValues = { ...BEFORE, disposedFarmingAssetValue: undefined, totalFarmingAssetValue: undefined };
    expect(farmingPostMgmtInputSchema.safeParse(noValues).success).toBe(false);
  });

  it.each(["2016-03-20", "2024-03-10"])("영농 종사 중단(상속 %s)은 7호로 추징하지 않는다", (inheritanceStartDate) => {
    const r = calcFarmingPostMgmt(DEDUCTION, { ...BEFORE, inheritanceStartDate, violation: "farming_ceased", violationDate: "2018-06-01" < inheritanceStartDate ? "2026-06-01" : "2018-06-01" });
    expect(r.recaptureRequired).toBe(false);
    expect(r.totalRecapture).toBe(0);
  });
});
