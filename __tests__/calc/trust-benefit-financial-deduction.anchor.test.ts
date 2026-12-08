/**
 * anchor: 신탁의 이익을 받을 권리(trust_benefit)의 §22 금융재산공제 — 추가옵션으로 연다 (사용자 결정 2026-12-08)
 *
 * 상증령 §19① 「금융회사등이 취급하는 … 신탁재산(금전신탁재산에 한한다)」. 종전 화면은 trust_benefit을
 * 「§19① 미열거」로 보고 §22 토글을 영구히 숨겼다. 수익권이 이 「신탁재산」에 드는지는 국세청 해석·심판례·판례가
 * 확인되지 않아(2026-12-08 검색) 기본은 꺼 두고(세액 불변), 금전신탁 수익권이면 사용자가 추가옵션에서 켠다.
 */
import { describe, it, expect } from "vitest";
import { resolveAssetToggleVisibility } from "@/lib/calc/asset-toggle-visibility";
import { isFinancialAssetEligible } from "@/lib/tax-engine/inheritance-tax-financial-eligibility";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { buildPhaseDFinancialRows } from "@/lib/tax-engine/inheritance-tax-financial-rows";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2025-03-01";
const asItem = (x: Record<string, unknown>) => x as unknown as EstateItem;
const benefit = (over: Record<string, unknown> = {}) =>
  asItem({
    id: "b", name: "신탁수익권", category: "trust_benefit",
    trustBeneficiaryType: "same", trustAssets: [{ kind: "cash", value: 400_000_000 }],
    ...over,
  });

describe("TB-1 화면 — trust_benefit §22 토글은 추가옵션", () => {
  it("간주 분류 없음 → financialDeduction hidden_expandable (종전 hidden_permanent) · 영농·가업은 그대로", () => {
    const v = resolveAssetToggleVisibility(benefit());
    expect(v.financialDeduction).toBe("hidden_expandable");
    expect(v.farming).toBe("hidden_permanent");
    expect(v.familyBusiness).toBe("hidden_permanent");
  });

  it("짝 — §9 신탁 분류는 종전과 같다 (금전신탁 default · 그 밖 hidden_expandable)", () => {
    expect(resolveAssetToggleVisibility(benefit({ deemedCategory: "trust", trustType: "cash_trust" })).financialDeduction).toBe("default");
    expect(resolveAssetToggleVisibility(benefit({ deemedCategory: "trust", trustType: "real_estate" })).financialDeduction).toBe("hidden_expandable");
  });

  it("짝 — 정기금을 받을 권리는 영구 숨김 그대로", () => {
    const v = resolveAssetToggleVisibility(asItem({ id: "p", name: "정기금", category: "periodic_payment" }));
    expect(v.financialDeduction).toBe("hidden_permanent");
  });
});

describe("TB-2 엔진 — 기본 꺼짐, 켜면 평가액 400,000,000이 순금융재산", () => {
  it("미지정 → 대상 아님 · 자동 기준액 0 (세액 불변)", () => {
    expect(isFinancialAssetEligible(benefit())).toBe(false);
    expect(suggestNetFinancialAssets([benefit()], [], D).value).toBe(0);
  });

  it("사용자가 켬 → 대상 · 자동 기준액 = 결과 분해 rows 합 = 400,000,000", () => {
    const on = benefit({ isFinancialAssetForDeduction: true });
    expect(isFinancialAssetEligible(on)).toBe(true);
    expect(suggestNetFinancialAssets([on], [], D).value).toBe(400_000_000);
    const rows = buildPhaseDFinancialRows([on], [], [], D);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(400_000_000);
  });
});
