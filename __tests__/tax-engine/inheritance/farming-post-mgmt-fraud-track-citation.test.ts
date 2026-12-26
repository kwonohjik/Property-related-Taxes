/**
 * 영농 사후관리 — §18의3⑥2호(조세포탈·회계부정 형 확정) 트랙의 근거 조문 표시 (RO2612 r2-aux-results-03)
 *
 * KoreanLaw MCP 원문 (2026-12-08 조회, 상증령 시행 2026.10.1.본 · 상증법 시행 2026.1.2.본):
 *   - 상증법 §18의3④: 「… 공제받은 금액에 … 대통령령으로 정하는 율을 곱하여 계산한 금액을 … 과세가액에 산입」
 *   - 상증법 §18의3⑥2호: 「영농상속공제 금액을 상속개시 당시의 상속세 과세가액에 산입하여 상속세를 부과할 것.
 *     이 경우 대통령령으로 정하는 바에 따라 계산한 이자상당액을 … 가산」
 *   - 상증령 §16⑦: 「법 제18조의3제4항 각 호 외의 부분 전단에서 "대통령령으로 정하는 율"이란 100분의 100」
 *   - 상증령 §16⑧: 「법 제18조의3제4항 각 호 외의 부분 후단에서 … 이자상당액」
 *   - 상증령 §16⑩: 「법 제18조의3제6항제2호 후단에서 … 이자상당액」 <신설 2023.2.28>
 *
 * 금액은 두 트랙이 같다(공제액 전액 산입 · 같은 이자 산식) — 바뀌는 것은 인용 조문뿐이다.
 */
import { describe, expect, it } from "vitest";

import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";

/** §24 한도에 걸리지 않는 당초 신고 — 산입액이 과세표준에 그대로 더해진다(`base` = 당초 과세표준) */
const uncapped = (base: number) => ({ taxableEstateValue: base, rawTotalDeduction: 0, deductionLimit: base, appraisalFee: 0 });

const BASE: FarmingPostMgmtInput = {
  violation: "asset_disposed",
  disposedFarmingAssetValue: 3_000_000_000, totalFarmingAssetValue: 3_000_000_000, // 전부 처분 — 산입액 = 공제액
  violationDate: "2026-03-15",
  inheritanceStartDate: "2024-01-10",
  filingDeadline: "2024-07-31",
  originalReturn: uncapped(800_000_000),
  interestRate: 0.031,
};

/** ⑥2호 트랙 — 행위일 필수 */
const FRAUD_ACT = "2024-05-01";

const labels = (r: ReturnType<typeof calcFarmingPostMgmt>) => r.breakdown.map((s) => s.label).join("\n");
const lawRefs = (r: ReturnType<typeof calcFarmingPostMgmt>) => r.breakdown.map((s) => s.lawRef ?? "").join("\n");

describe("영농 사후관리 — 트랙별 근거 조문", () => {
  it.each(["tax_fraud_conviction", "accounting_fraud"] as const)(
    "⑥2호(%s): 산입 근거는 §18의3⑥2호, 이자상당액 근거는 상증령 §16⑩ — ④ 트랙 조문을 쓰지 않는다",
    (violation) => {
      const r = calcFarmingPostMgmt(1_000_000_000, { ...BASE, violation, actDate: FRAUD_ACT });
      expect(r.recaptureRequired).toBe(true);
      expect(labels(r)).toContain("상속세 과세가액 산입액 (상증법 §18의3⑥2호 — 공제금액 전액)");
      expect(labels(r)).not.toContain("§18의3④ 전단·§16⑦ 100%");
      expect(lawRefs(r)).toContain("상증령 §16⑩");
      expect(lawRefs(r)).toContain("상증법 §18의3⑥2호");
      expect(lawRefs(r)).not.toContain("상증령 §16⑧");
      expect(lawRefs(r)).not.toContain("상증법 §18의3④");
    },
  );

  it("④(asset_disposed): 종전 근거(§18의3④ 전단·§16⑦ 100% · 상증령 §16⑧) 그대로", () => {
    const r = calcFarmingPostMgmt(1_000_000_000, BASE);
    expect(labels(r)).toContain("상속세 과세가액 산입액 (§18의3④ 전단·§16⑦ 100% × 처분 비율)");
    expect(lawRefs(r)).toContain("상증령 §16⑧");
    expect(lawRefs(r)).toContain("상증법 §18의3④");
    expect(lawRefs(r)).not.toContain("§16⑩");
  });

  it("금액은 두 트랙이 같다 — 인용만 다르다", () => {
    const a = calcFarmingPostMgmt(1_000_000_000, BASE);
    const b = calcFarmingPostMgmt(1_000_000_000, { ...BASE, violation: "tax_fraud_conviction", actDate: FRAUD_ACT });
    expect(b.recaptureAmount).toBe(a.recaptureAmount);
    expect(b.interestAmount).toBe(a.interestAmount);
    expect(b.totalRecapture).toBe(a.totalRecapture);
  });
});
