/**
 * 가업 자산의 가액은 상속세 평가액(§61⑤ 임대료환산·§66 담보채권액 하한)에서 출발하고, 개인가업의 임대 부분은 뺀다.
 */
import { describe, expect, it } from "vitest";
import { familyBusinessNotices } from "@/lib/tax-engine/deductions/family-business-notices";
import type { FamilyBusinessDeductionDetail } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { resolveFamilyBusinessAssetValue } from "@/lib/tax-engine/deductions/family-business-value";
import { familyBusinessLeasedValueIssues } from "@/lib/calc/family-business-input-issues";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem, FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const building = {
  id: "a",
  category: "real_estate_building",
  name: "공장",
  standardPrice: 500_000_000,
  leaseDeposit: 300_000_000,
  monthlyRent: 3_000_000,
  familyBusinessCategory: "business_real_estate",
} as EstateItem;
const fb = {} as FamilyBusinessInheritanceInput;

describe("가업 자산 가액 — 임대 부동산", () => {
  // 환산 3,600만 / 12% + 보증금 3억 = 6억. 보증금 3억은 담보채무로 뺀다.
  it("임대료 환산가액에서 출발한다", () => {
    expect(resolveFamilyBusinessAssetValue({ ...building, familyBusinessLeasedValue: 0 }, "2026-06-01")).toBe(300_000_000);
  });

  it("임대 부분 가액을 뺀다", () => {
    expect(resolveFamilyBusinessAssetValue({ ...building, familyBusinessLeasedValue: 100_000_000 }, "2026-06-01")).toBe(200_000_000);
  });

  it("임대 정보가 없는 자산에 남은 임대 부분 값은 읽지 않는다", () => {
    const item = { ...building, leaseDeposit: 0, monthlyRent: 0, familyBusinessLeasedValue: 100_000_000 };
    expect(resolveFamilyBusinessAssetValue(item, "2026-06-01")).toBe(500_000_000);
  });

  it("2017.2.7. 전 개인가업은 담보채권액 하한이 보인다", () => {
    const item = { ...building, monthlyRent: 0, leaseDeposit: 0, mortgageAmount: 700_000_000 };
    expect(resolveFamilyBusinessAssetValue(item, "2017-02-06")).toBe(700_000_000);
  });

  const issues = (item: EstateItem) => familyBusinessLeasedValueIssues({ familyBusiness: fb }, [item], "2026-06-01");

  it("비우면 묻고, 0은 받는다", () => {
    expect(issues(building)[0]?.path).toEqual(["estateItems", 0, "familyBusinessLeasedValue"]);
    expect(issues({ ...building, familyBusinessLeasedValue: 0 })).toEqual([]);
  });

  it("평가액보다 크면 막는다", () => {
    expect(issues({ ...building, familyBusinessLeasedValue: 600_000_001 })[0]?.message).toContain("600,000,000");
  });

  it("법인 주식·공제액 직접 입력은 묻지 않는다", () => {
    expect(issues({ ...building, familyBusinessCategory: "corporate_stock" })).toEqual([]);
    expect(familyBusinessLeasedValueIssues({ familyBusiness: fb, familyBusinessDirectAmount: 1 }, [building], "2026-06-01")).toEqual([]);
  });

  it("⑫ 스키마가 임대 부분 가액을 버리지 않는다", () => {
    const parsed = estateItemSchema.parse({ ...building, familyBusinessLeasedValue: 100_000_000 });
    expect((parsed as EstateItem).familyBusinessLeasedValue).toBe(100_000_000);
  });

  it("결과 「주의 사항」에 뺀 임대 부분을 적는다", () => {
    const input = { heirs: [], deductionInput: { heirs: [], familyBusiness: fb }, deathDate: "2026-06-01", estateItems: [{ ...building, familyBusinessLeasedValue: 100_000_000 }], decedentType: "resident" as const, preGiftsWithin10Years: [] };
    const out = familyBusinessNotices({ eligible: true, usedDirectInput: false } as FamilyBusinessDeductionDetail, input);
    expect(out.join("\n")).toContain("임대 부분 100,000,000원은");
    expect(out.join("\n")).toContain("두 번 빠지는지도 확인 필요");
  });
});
