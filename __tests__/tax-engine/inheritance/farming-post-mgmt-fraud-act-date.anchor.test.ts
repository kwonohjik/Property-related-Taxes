/**
 * 영농 사후관리 — 조세포탈·회계부정 추징의 행위일 요건 (사용자 결정 2026-12-26, 13번)
 *
 * 법령:
 *   - 상증법 §18의2⑧ 괄호: 「상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내의 기간 중의 행위로 한정한다.
 *     이하 제18조의3에서 같다」
 *   - 법률 제19195호 부칙 §8②: 영농은 2023.1.1. 이후 상속개시분의 2023.1.1. 이후 행위부터
 *
 * `violationDate`는 형 확정일(신고기한·이자 기산), `actDate`는 행위일(대상 판정)이다.
 */
import { describe, expect, it } from "vitest";

import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtInputSchema } from "@/lib/validators/farming-post-mgmt-input-schema";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const BASE: FarmingPostMgmtInput = {
  violation: "tax_fraud_conviction",
  violationDate: "2029-06-01",
  inheritanceStartDate: "2024-01-10",
  filingDeadline: "2024-07-31",
  originalReturn: {
    taxableEstateValue: 800_000_000,
    rawTotalDeduction: 0,
    deductionLimit: 800_000_000,
    appraisalFee: 0,
  },
  interestRate: 0.031,
};

const calc = (over: Partial<FarmingPostMgmtInput>) => calcFarmingPostMgmt(1_000_000_000, { ...BASE, ...over });
const notes = (r: ReturnType<typeof calc>) => r.breakdown.map((s) => `${s.label} ${s.note ?? ""}`).join("\n");

describe("[FA13] 행위일 5년 상한 — 만료일 당일은 기간 안", () => {
  it("2029-01-10 → 추징", () => {
    const r = calc({ actDate: "2029-01-10" });
    expect(r.recaptureAmount).toBe(380_000_000);
    expect(r.interestDays).toBe(1766);
    expect(r.interestAmount).toBe(56_995_835);
    expect(r.totalRecapture).toBe(436_995_835);
    expect(r.reportDeadline).toBe("2029-12-31");
    expect(r.fraudActExcluded).toBeUndefined();
    expect(notes(r)).toContain("2029-01-10");
  });

  it("2029-01-11 → 대상 아님", () => {
    const r = calc({ actDate: "2029-01-11" });
    expect(r.recaptureRequired).toBe(false);
    expect(r.fraudActExcluded).toBe("outside_window");
    expect(r.totalRecapture).toBe(0);
    expect(r.taxableAmountAddback).toBe(0);
    expect(r.recalculation).toBeUndefined();
    // 법문은 「이하 제18조의3에서 같다」 — 준용 규정이 아니다
    expect(notes(r)).toContain("상증법 §18의2⑧ 괄호 — 제18조의3에서도 같다");
  });
});

describe("[FA13] 부칙 시작일", () => {
  it("2022-12-31 행위 → 대상 아님", () => {
    const r = calc({ actDate: "2022-12-31" });
    expect(r.fraudActExcluded).toBe("act_before_2023");
    expect(r.totalRecapture).toBe(0);
    expect(notes(r)).toContain("법률 제19195호 부칙 §8②");
  });

  it("2023-01-01 행위 → 추징", () => {
    expect(calc({ actDate: "2023-01-01" }).recaptureAmount).toBe(380_000_000);
  });

  it("2023 전 상속개시 → 행위일과 무관하게 대상 아님", () => {
    const r = calc({ inheritanceStartDate: "2021-03-01", actDate: "2024-05-01" });
    expect(r.fraudActExcluded).toBe("inheritance_before_2023");
    expect(r.totalRecapture).toBe(0);
    expect(notes(r)).toContain("법률 제19195호 부칙 §8②");
  });
});

describe("[FA13] 행위일 10년 하한 — 당일은 기간 안", () => {
  const late = { inheritanceStartDate: "2035-01-10", filingDeadline: "2035-07-31", violationDate: "2036-03-15" };

  it("2025-01-09 → 대상 아님", () => {
    expect(calc({ ...late, actDate: "2025-01-09" }).fraudActExcluded).toBe("outside_window");
  });

  it("2025-01-10 → 추징", () => {
    expect(calc({ ...late, actDate: "2025-01-10" }).recaptureAmount).toBe(380_000_000);
  });
});

describe("[FA13] 형 확정일 기준 이자 · 입력 누락", () => {
  it("형 확정 2026-03-15 → 592일 이자", () => {
    const r = calc({ violationDate: "2026-03-15", actDate: "2024-05-01" });
    expect(r.interestDays).toBe(592);
    expect(r.interestAmount).toBe(19_106_191);
    expect(r.totalRecapture).toBe(399_106_191);
  });

  it.each(["tax_fraud_conviction", "accounting_fraud"] as const)("%s에 행위일이 없으면 throw", (violation) => {
    expect(() => calc({ violation })).toThrow("행위일");
    expect(farmingPostMgmtInputSchema.safeParse({ ...BASE, violation }).success).toBe(false);
    expect(farmingPostMgmtInputSchema.safeParse({ ...BASE, violation, actDate: "2024-05-01" }).success).toBe(true);
  });

  it("처분(④)은 행위일 없이 종전과 같다", () => {
    const full = { violation: "asset_disposed" as const, disposedFarmingAssetValue: 3_000_000_000, totalFarmingAssetValue: 3_000_000_000 };
    const r = calc({ ...full, violationDate: "2026-03-15" });
    expect(r.totalRecapture).toBe(399_106_191);
    expect(r.fraudActExcluded).toBeUndefined();
    expect(farmingPostMgmtInputSchema.safeParse({ ...BASE, ...full }).success).toBe(true);
  });
});
