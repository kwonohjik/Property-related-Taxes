/**
 * SV-B3 (2026-12-08 주식 평가 후속 형제 리뷰) — 상장주식 평균가·주식수 미입력이 ⑧을 통과하고 ⑫에서 400.
 *
 * ⑫ `listedStockItemSchema`는 `listedStockAvgPrice` 양수·`listedStockShares` 양의 정수를 요구하는데,
 * ⑧ `validateListedStockBesshi`(상속 최종·상속 1단계 게이트·증여 `stockValuationGateError` 공용)는 보지 않았다.
 * 같은 격자에서 ⑧ 통과 ⟺ ⑫ 두 칸 통과를 대조한다.
 */
import { describe, expect, it } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { listedStockItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const listed = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "ls", category: "listed_stock", name: "상장전자",
    listedStockAvgPrice: 50_000, listedStockShares: 1_000, ...extra,
  }) as EstateItem;

const FIELDS = ["listedStockAvgPrice", "listedStockShares"] as const;
const zodFieldOk = (item: EstateItem) => {
  const r = listedStockItemSchema.safeParse(item);
  return r.success || !r.error.issues.some((i) => FIELDS.includes(i.path[0] as (typeof FIELDS)[number]));
};

describe("SV-B3 ⑧ 상장주식 평균가·주식수 = ⑫ listedStockItemSchema", () => {
  const AVG = [undefined, 0, -1, 0.5, 50_000];
  const SHARES = [undefined, 0, -3, 1.5, 1, 1_000];
  it("격자 30조합 — ⑧ 통과 ⟺ ⑫ 두 칸 통과", () => {
    const mismatch: string[] = [];
    for (const a of AVG) {
      for (const s of SHARES) {
        const item = listed({ listedStockAvgPrice: a, listedStockShares: s });
        const fe8 = validateListedStockBesshi(item, "2025-03-01") === null;
        if (fe8 !== zodFieldOk(item)) mismatch.push(`avg=${a} shares=${s} ⑧=${fe8}`);
      }
    }
    expect(mismatch).toEqual([]);
  });

  it("평균가 미입력 → 칸 이름을 단 오류", () => {
    expect(validateListedStockBesshi(listed({ listedStockAvgPrice: undefined }), "2025-03-01")).toContain("종가 단순평균");
  });
  it("주식수 미입력 → 칸 이름을 단 오류", () => {
    expect(validateListedStockBesshi(listed({ listedStockShares: undefined }), "2025-03-01")).toContain("보유 주식 수");
  });

  it("상속 1단계 게이트에서 막는다", () => {
    const item = listed({ listedStockAvgPrice: undefined });
    const f: FormState = { ...INITIAL_FORM, deathDate: "2025-03-01", stockItems: [item] };
    expect(collectStepErrors(1, f)).toContain(validateListedStockBesshi(item, "2025-03-01"));
  });
  it("증여 주식 평가 게이트에서 막는다", () => {
    const item = listed({ listedStockShares: undefined });
    expect(validateListedStockBesshi(item, "2025-03-01")).not.toBeNull();
    expect(stockValuationGateError({ giftItems: [], stockItems: [item], giftDate: "2025-03-01" })).toBe(
      validateListedStockBesshi(item, "2025-03-01"),
    );
  });
});
