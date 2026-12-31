/**
 * 영농 사후관리 — 법인주식 처분 정당사유의 가·나목(상증령 §16⑥6호) · 날짜 앞뒤 검증
 * 6호는 「주식등을 처분한 경우 중」 가목(물납) 또는 나목(§15⑧3호 각 목)이면서
 * 「처분 후에도 상속인이 최대주주등」인 경우만 정당한 사유다.
 */
import { describe, expect, it } from "vitest";

import {
  calcFarmingPostMgmt,
  farmingPostMgmtDateError,
  needsFarmingDisposalValues,
} from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtInputSchema } from "@/lib/validators/farming-post-mgmt-input-schema";
import type {
  FarmingCorporateStockDisposalGround,
  FarmingPostMgmtInput,
} from "@/lib/tax-engine/types/inheritance-farming.types";

const DEDUCTION = 1_500_000_000;

const BASE: FarmingPostMgmtInput = {
  violation: "asset_disposed",
  disposedFarmingAssetValue: 3_000_000_000,
  totalFarmingAssetValue: 3_000_000_000,
  violationDate: "2026-06-01",
  inheritanceStartDate: "2024-03-10",
  filingDeadline: "2024-09-30",
  originalReturn: { taxableEstateValue: 5_000_000_000, rawTotalDeduction: 0, deductionLimit: 5_000_000_000, appraisalFee: 0 },
  interestRate: 0.031,
  justifiedReason: "corporate_stock_disposal",
  maintainsMajorShareholder: true,
};

const run = (patch: Partial<FarmingPostMgmtInput>) => calcFarmingPostMgmt(DEDUCTION, { ...BASE, ...patch });

const expectRecaptured = (patch: Partial<FarmingPostMgmtInput>) => {
  const r = run(patch);
  expect(r.recaptureRequired).toBe(true);
  expect(r.recaptureAmount).toBe(750_000_000);
  expect(r.interestAmount).toBe(38_792_465);
  expect(r.totalRecapture).toBe(788_792_465);
  return r;
};

describe("§16⑥6호 가·나목", () => {
  it.each([undefined, "not_applicable" as const])("최대주주만 유지하고 사유가 %s 이면 추징", (ground) => {
    const r = expectRecaptured({ corporateStockDisposalGround: ground });
    expect(r.breakdown.map((s) => s.label).join("\n")).toContain("§16⑥6호 가·나목에 해당하지 않아 추징");
  });

  it.each<FarmingCorporateStockDisposalGround>([
    "payment_in_kind",
    "reorg_share_transfer",
    "third_party_dilution",
    "state_donation_share",
    "listing_dilution",
    "court_decision",
  ])("%s → 면제", (ground) => {
    const r = run({ corporateStockDisposalGround: ground });
    expect(r.recaptureRequired).toBe(false);
    expect(r.exemptedBy).toBe("corporate_stock_disposal");
    expect(r.totalRecapture).toBe(0);
  });

  it.each<FarmingCorporateStockDisposalGround>(["heir_death_succession", "uniform_capital_decrease"])(
    "%s 는 요건 확인이 있어야 면제",
    (ground) => {
      expectRecaptured({ corporateStockDisposalGround: ground });
      expectRecaptured({ corporateStockDisposalGround: ground, disposalGroundProvisoMet: false });
      expect(run({ corporateStockDisposalGround: ground, disposalGroundProvisoMet: true }).totalRecapture).toBe(0);
    },
  );

  it("최대주주가 아니면 사유가 있어도 추징 — 결과 문구는 「최대주주 미유지」", () => {
    const r = expectRecaptured({ corporateStockDisposalGround: "payment_in_kind", maintainsMajorShareholder: false });
    const labels = r.breakdown.map((s) => s.label).join("\n");
    expect(labels).toContain("최대주주 미유지");
    expect(labels).not.toContain("가·나목에 해당하지 않아");
  });

  it("영농 종사 중단에는 6호를 적용하지 않는다", () => {
    expectRecaptured({ violation: "farming_ceased", corporateStockDisposalGround: "payment_in_kind" });
  });

  it("처분 가액은 6호가 면제로 판정될 때만 묻지 않는다", () => {
    expect(needsFarmingDisposalValues(BASE, false)).toBe(true);
    expect(needsFarmingDisposalValues({ ...BASE, corporateStockDisposalGround: "payment_in_kind" }, false)).toBe(false);
  });

  it("스키마 — 처분 + 6호인데 사유 미선택이면 오류, 선택하면 통과", () => {
    expect(farmingPostMgmtInputSchema.safeParse(BASE).success).toBe(false);
    const parsed = farmingPostMgmtInputSchema.parse({
      ...BASE,
      corporateStockDisposalGround: "uniform_capital_decrease",
      disposalGroundProvisoMet: true,
    });
    expect(parsed.corporateStockDisposalGround).toBe("uniform_capital_decrease");
    expect(parsed.disposalGroundProvisoMet).toBe(true);
  });
});

describe("날짜 앞뒤", () => {
  const plain = { ...BASE, justifiedReason: undefined };

  it("위반일·신고기한은 상속개시일 당일까지 허용하고 앞서면 오류", () => {
    expect(farmingPostMgmtDateError({ ...plain, violationDate: "2024-03-10" })).toBeUndefined();
    expect(farmingPostMgmtDateError({ ...plain, violationDate: "2024-03-09" })).toBe(
      "위반일은 상속개시일보다 앞설 수 없습니다.",
    );
    expect(farmingPostMgmtDateError({ ...plain, filingDeadline: "2024-03-09" })).toBe(
      "신고기한은 상속개시일보다 앞설 수 없습니다.",
    );
  });

  it("조세포탈·회계부정 — 형 확정일이 행위일보다 앞서면 오류", () => {
    const fraud = { ...plain, violation: "accounting_fraud" as const, actDate: "2026-06-02" };
    expect(farmingPostMgmtDateError(fraud)).toBe("형 확정일은 행위일보다 앞설 수 없습니다.");
    expect(farmingPostMgmtDateError({ ...fraud, actDate: "2026-06-01" })).toBeUndefined();
    // 처분·종사중단에는 행위일이 없다 — 남은 값이 있어도 보지 않는다
    expect(farmingPostMgmtDateError({ ...plain, actDate: "2026-06-02" })).toBeUndefined();
  });

  it("스키마도 같은 판정", () => {
    const r = farmingPostMgmtInputSchema.safeParse({ ...plain, violationDate: "2024-03-09" });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("위반일은 상속개시일보다 앞설 수 없습니다.");
  });
});
