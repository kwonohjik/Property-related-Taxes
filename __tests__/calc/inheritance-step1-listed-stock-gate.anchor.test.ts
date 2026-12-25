/**
 * 상속 1단계(재산) 진행 게이트 — 상장주식 입력 검증(§63②3호·§63③) (2026-12-07).
 *
 * 결함: `collectStepErrors(1)`이 비상장(validateUnlistedStockV2)만 보고 상장(validateListedStockBesshi)을 부르지 않아,
 *   1단계를 통과한 뒤 마지막 계산에서야 `validateInheritanceTaxInput`이 막았다(1단계 「완료」 배지도 거짓).
 * 증여 마법사 `stockValuationGateError`는 둘 다 부른다 — 같은 순서·같은 평가기준일(상속개시일)로 맞춘다.
 */
import { describe, expect, it } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const listed = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "ls", category: "listed_stock", name: "상장전자",
    listedStockAvgPrice: 50_000, listedStockShares: 1_000, ...extra,
  }) as EstateItem;
const form = (stock: EstateItem, deathDate = "2025-03-01"): FormState => ({ ...INITIAL_FORM, deathDate, stockItems: [stock] });

describe("1단계 게이트 = 최종 검증의 상장주식 검사", () => {
  it("최대주주 · 기업 규모 미입력 → 1단계에서 막는다(최종 검증과 같은 문구)", () => {
    const item = listed({ isMaxShareholder: true });
    const expected = validateListedStockBesshi(item, "2025-03-01");
    expect(expected).toContain("기업 규모");
    expect(collectStepErrors(1, form(item))).toContain(expected);
  });
  it("§63②3호 유상증자 미상장분 · 액면가 미입력 → 1단계에서 막는다", () => {
    const item = listed({ isCapitalIncreaseUnlistedShare: true });
    const expected = validateListedStockBesshi(item, "2025-03-01");
    expect(expected).toContain("액면가");
    expect(collectStepErrors(1, form(item))).toContain(expected);
  });
  it("평가기준일은 상속개시일 — 2015 대기업 최대주주는 50% 초과 입력 필요, 2025는 불요", () => {
    const item = listed({ isMaxShareholder: true, companySize: "large", isSection22MajorShareholder: true });
    expect(collectStepErrors(1, form(item, "2015-06-01"))).toEqual([validateListedStockBesshi(item, "2015-06-01")]);
    expect(validateListedStockBesshi(item, "2015-06-01")).not.toBeNull();
    expect(collectStepErrors(1, form(item, "2025-03-01"))).toEqual([]);
  });
  it("최대주주 아닌 상장주식 → 통과", () => {
    expect(collectStepErrors(1, form(listed()))).toEqual([]);
  });
  it("재산 탭(estateItems)에 있는 상장주식도 본다", () => {
    const item = listed({ isMaxShareholder: true });
    const f = { ...INITIAL_FORM, deathDate: "2025-03-01", estateItems: [item] };
    expect(collectStepErrors(1, f)).toContain(validateListedStockBesshi(item, "2025-03-01"));
  });
});
