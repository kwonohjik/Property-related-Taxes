/**
 * §22② 최대주주 → 금융재산공제 배제 실연동 anchor
 *
 * Plan: docs/00-pm/inheritance-section22-major-shareholder-toggle.plan.md §6
 * 법령: 상증법 §22②(최대주주 보유 주식등은 금융재산공제 금융재산에 포함되지 아니한다)
 *
 * - AN-1: resolveFinancialEligibility — 비상장 V2 토글 ON(isSection22MajorShareholder=true) → false(제외)
 *         (구현 전 = 가드 없음 → unlisted_stock default true 반환 → RED)
 * - AN-2: suggestNetFinancialAssets — ON 시 비상장 평가액이 제안 순금융재산에서 제외
 * - AN-3: OFF/undefined → 기존대로 포함 (회귀 0)
 */

import { describe, expect, it } from "vitest";
import {
  resolveFinancialEligibility,
  isSection22MajorShareholderExcluded,
} from "@/lib/calc/financial-deduction-resolver";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { resolveAssetToggleVisibility } from "@/lib/calc/asset-toggle-visibility";
import { toDate } from "@/lib/api/date-coerce";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import type {
  EstateItem,
  UnlistedStockValuationInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";

// 비상장 V2 자산 — resolveFinancialEligibility는 unlistedStockValuationV2.isSection22MajorShareholder만 참조.
// 제안값(AN-2)은 정식평가값을 쓰므로 V2 입력으로 평가액 5,000,000,000을 만든다
// (1주당 순자산 500,000 = 총자산 500억 ÷ 100,000주 · 순손익 500,000 = 연 50억 ÷ 100,000주 ÷ 10%).
// 종전 픽스처는 V2 카드에 시가 칸(marketValue 663,200,000)을 얹었다 — 정식평가는 시가류 칸을 보지 않는다(⑫가 막는 조합).
const V2_VALUE = 5_000_000_000;
function unlistedV2Asset(isSection22Major: boolean | undefined): EstateItem {
  const def = createDefaultUnlistedStockV2();
  const d = (x: string) => toDate(x, "anchor");
  const fy = (y: string) => ({ fiscalYearLabel: y, fiscalYearEndDate: d(`${y}-12-31`), taxableIncome: 5_000_000_000 });
  return {
    id: "v2",
    category: "unlisted_stock",
    name: "비상장주식 V2",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: {
      ...def,
      totalShares: 100_000,
      ownedShares: 10_000,
      evaluationDate: d("2025-06-02"),
      businessStartDate: d("2000-01-01"),
      fiscalYears: [fy("2024"), fy("2023"), fy("2022")],
      netAssetValueRaw: { ...def.netAssetValueRaw, bsTotalAssets: 50_000_000_000 },
      isSection22MajorShareholder: isSection22Major,
    } as UnlistedStockValuationInput,
  };
}

// ============================================================
// AN-1 — resolveFinancialEligibility §22② 가드
// ============================================================
describe("[AN-1] §22② 가드 — 최대주주 ON → 금융재산공제 제외", () => {
  it("ON(true) → false (§22② 법정 배제)", () => {
    expect(resolveFinancialEligibility(unlistedV2Asset(true))).toBe(false);
  });

  it("§22② ON은 사용자 명시 isFinancialAssetForDeduction=true보다 우선 (false 반환)", () => {
    const item = { ...unlistedV2Asset(true), isFinancialAssetForDeduction: true };
    expect(resolveFinancialEligibility(item)).toBe(false);
  });
});

// ============================================================
// AN-3 — OFF/undefined 회귀 (포함 유지)
// ============================================================
describe("[AN-3] OFF/미입력 → 비상장 default 포함 (회귀)", () => {
  it("OFF(false) → true (포함)", () => {
    expect(resolveFinancialEligibility(unlistedV2Asset(false))).toBe(true);
  });
  it("undefined → true (포함)", () => {
    expect(resolveFinancialEligibility(unlistedV2Asset(undefined))).toBe(true);
  });
});

// ============================================================
// AN-2 — suggestNetFinancialAssets 제안값 제외
// ============================================================
describe("[AN-2] §22 순금융재산 제안 — ON 시 비상장 평가액 제외", () => {
  it("ON → 제안 순금융재산에서 비상장 평가액(5,000,000,000) 제외", () => {
    const on = suggestNetFinancialAssets([unlistedV2Asset(true)], []);
    expect(on.value).toBe(0);
  });
  it("OFF → 제안 순금융재산에 비상장 평가액 포함", () => {
    const off = suggestNetFinancialAssets([unlistedV2Asset(false)], []);
    expect(off.value).toBe(V2_VALUE);
  });
});

// ============================================================
// D5-1 — isSection22MajorShareholderExcluded 헬퍼 단독 검증 (D-5 anchor)
// ============================================================
describe("[D5-1] isSection22MajorShareholderExcluded — 헬퍼 단독 검증", () => {
  it("직속 isSection22MajorShareholder=true → true (배제 대상)", () => {
    const item: EstateItem = {
      id: "direct-on",
      category: "listed_stock",
      name: "상장주식",
      isSection22MajorShareholder: true,
    };
    expect(isSection22MajorShareholderExcluded(item)).toBe(true);
  });

  it("V2 nested isSection22MajorShareholder=true + 직속 없음 → true (배제 대상)", () => {
    expect(isSection22MajorShareholderExcluded(unlistedV2Asset(true))).toBe(true);
  });

  it("직속 false + V2 nested 없음 → false (배제 아님)", () => {
    const item: EstateItem = {
      id: "direct-off",
      category: "listed_stock",
      name: "상장주식",
      isSection22MajorShareholder: false,
    };
    expect(isSection22MajorShareholderExcluded(item)).toBe(false);
  });

  it("직속 undefined + V2 nested undefined → false (배제 아님)", () => {
    expect(isSection22MajorShareholderExcluded(unlistedV2Asset(undefined))).toBe(false);
  });

  it("직속 true + V2 nested false → true (직속 OR 우선)", () => {
    const item: EstateItem = {
      id: "direct-on-nested-off",
      category: "unlisted_stock",
      name: "비상장주식",
      isSection22MajorShareholder: true,
      unlistedStockValuationV2: {
        isSection22MajorShareholder: false,
      } as unknown as import("@/lib/tax-engine/types/inheritance-gift.types").UnlistedStockValuationInput,
    };
    expect(isSection22MajorShareholderExcluded(item)).toBe(true);
  });

  it("헬퍼 true ↔ resolveFinancialEligibility false 일관성 (단일 진실 검증)", () => {
    // 헬퍼가 true 이면 resolveFinancialEligibility는 반드시 false
    const item = unlistedV2Asset(true);
    expect(isSection22MajorShareholderExcluded(item)).toBe(true);
    expect(resolveFinancialEligibility(item)).toBe(false);
  });
});

// ============================================================
// AN-6 — §22 Phase 1 법령 override: unlisted_stock financialDeduction hidden_permanent
// ============================================================
describe("[AN-6] §22 Phase 1 — unlisted_stock 토글 가시성 hidden_permanent (법령 override)", () => {
  it("§22② ON → financialDeduction 'hidden_permanent' (§22 일반 토글 비노출, §22② 전용 토글만 배제 역할)", () => {
    // 법령 override(Phase 1)가 활성 우선 이후에 실행 → ON이어도 hidden_permanent 최종 결정.
    // eligible 결과(resolveFinancialEligibility=false)는 유지 — 금액 영향 0.
    expect(resolveAssetToggleVisibility(unlistedV2Asset(true)).financialDeduction).toBe("hidden_permanent");
  });
  it("§22② OFF → financialDeduction 'hidden_permanent' (주식 카테고리 법령 override 적용)", () => {
    expect(resolveAssetToggleVisibility(unlistedV2Asset(false)).financialDeduction).toBe("hidden_permanent");
  });
});
