/**
 * U-53 (비상장주식 리뷰 2026-11-28) — 별지 부표3 제1쪽 ⑦(할증 없는 행) 표시 정합.
 *
 * 종전: 화면은 ⑦ 값을 「해당없음」 문자열, PDF는 ⑥ 금액으로 찍어 같은 서식이 달랐다. 최대주주등인데 상증령 §53⑧
 *   사유로 할증이 배제돼도 라벨이 「최대주주 해당 없음 (⑥ 적용)」, 결과 카드는 「비최대주주 1주당 평가액」이었다.
 * 지금: 화면·PDF 모두 ⑥ 금액 · 라벨은 단일 헬퍼 resolveNonPremiumRow7Label(엔진 premiumExclusionReason).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Page1CoverSection } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page1CoverSection";
import { PerShareValuationResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/PerShareValuationResultCard";
import { resolveNonPremiumRow7Label } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { UnlistedStockBesshiPages } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { Page } from "@react-pdf/renderer";
import { isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";

/** 자산 5억 · 부채 0 · 10,000주 · 3년 각 1억 → ⑥ 80,000 */
const base = (over: Partial<UnlistedStockValuationInput>): UnlistedStockValuationInput => ({
  corpName: "㈜시료",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2026-06-01"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2025-12-31"), taxableIncome: 100_000_000 },
    { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 100_000_000 },
    { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 500_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: false,
  companySize: "large",
  ...over,
});

const NON_MAX = base({});
const SMB_MAX = base({ isMaxShareholder: true, companySize: "small" });

describe("U-53 — ⑦ 할증 없는 행", () => {
  afterEach(() => cleanup());

  it("엔진 — 비최대주주는 배제 사유 없음, 중소기업 최대주주는 small_medium_enterprise · 둘 다 ⑦ = ⑥ 80,000", () => {
    const a = evaluateUnlistedStockV2(NON_MAX);
    const b = evaluateUnlistedStockV2(SMB_MAX);
    expect(a.premiumExclusionReason).toBeUndefined();
    expect(b.premiumExclusionReason).toBe("small_medium_enterprise");
    expect(a.perShareValueNonMaxShareholder).toBe(80_000);
    expect(b.perShareValueNonMaxShareholder).toBe(80_000);
  });

  it("라벨 헬퍼(화면·PDF 공용) — 배제 사유 있으면 「최대주주등 — 할증 배제 (…, ⑥ 적용)」", () => {
    expect(resolveNonPremiumRow7Label(undefined)).toBe("최대주주 해당 없음 (⑥ 적용)");
    expect(resolveNonPremiumRow7Label("small_medium_enterprise")).toBe("최대주주등 — 할증 배제 (중소·중견기업, ⑥ 적용)");
    expect(resolveNonPremiumRow7Label("continuous_loss_3y")).toBe("최대주주등 — 할증 배제 (§53⑧1호, ⑥ 적용)");
  });

  it("화면 별지 — 비최대주주 ⑦ 값은 「해당없음」이 아니라 ⑥ 금액 80,000 (PDF와 같다)", () => {
    render(<Page1CoverSection input={NON_MAX} result={evaluateUnlistedStockV2(NON_MAX)} />);
    const row = screen.getByTestId("p1-⑦");
    expect(row.textContent).toContain("최대주주 해당 없음 (⑥ 적용)");
    expect(row.textContent).toContain("80,000");
    expect(row.textContent).not.toContain("해당없음");
  });

  it("화면 별지 — 중소기업 최대주주 ⑦ 「최대주주등 — 할증 배제 (중소·중견기업, ⑥ 적용)」 80,000", () => {
    render(<Page1CoverSection input={SMB_MAX} result={evaluateUnlistedStockV2(SMB_MAX)} />);
    const row = screen.getByTestId("p1-⑦");
    expect(row.textContent).toContain("최대주주등 — 할증 배제 (중소·중견기업, ⑥ 적용)");
    expect(row.textContent).toContain("80,000");
  });

  it("결과 카드 — 배제 최대주주는 「최대주주등 1주당 평가액 (할증 배제)」, 비최대주주는 종전 「비최대주주 1주당 평가액」", () => {
    render(<PerShareValuationResultCard input={SMB_MAX} />);
    expect(screen.getByText("최대주주등 1주당 평가액 (할증 배제)")).toBeInTheDocument();
    expect(screen.queryByText("비최대주주 1주당 평가액")).toBeNull();
    cleanup();
    render(<PerShareValuationResultCard input={NON_MAX} />);
    expect(screen.getByText("비최대주주 1주당 평가액")).toBeInTheDocument();
  });
});

/** PDF 트리 — 제1쪽(첫 Page)에서 cellNum ⑦ 행의 label·value를 모은다(함수 컴포넌트는 직접 실행해 펼친다). */
function row7InPdf(input: UnlistedStockValuationInput) {
  const acc = { page: 0, rows: [] as Array<{ label: unknown; value: unknown }> };
  const walk = (node: ReactNode) => {
    if (node == null || typeof node === "boolean" || typeof node === "string" || typeof node === "number") return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<{ children?: ReactNode; cellNum?: string; label?: unknown; value?: unknown }>;
    if (el.type === Page) acc.page++;
    if (acc.page === 1 && el.props.cellNum === "⑦") acc.rows.push({ label: el.props.label, value: el.props.value });
    if (typeof el.type === "function") { walk((el.type as (p: unknown) => ReactNode)(el.props)); return; }
    walk(el.props.children);
  };
  walk(UnlistedStockBesshiPages({ input }));
  return acc.rows;
}

describe("U-53 PDF 별지 제1쪽 ⑦ — 화면과 같은 라벨·⑥ 금액", () => {
  it("비최대주주 — 「최대주주 해당 없음 (⑥ 적용)」 80,000", () => {
    expect(row7InPdf(NON_MAX)).toEqual([{ label: "최대주주 해당 없음 (⑥ 적용)", value: 80_000 }]);
  });
  it("중소기업 최대주주 — 「최대주주등 — 할증 배제 (중소·중견기업, ⑥ 적용)」 80,000 (종전 「최대주주 해당 없음」)", () => {
    expect(row7InPdf(SMB_MAX)).toEqual([{ label: "최대주주등 — 할증 배제 (중소·중견기업, ⑥ 적용)", value: 80_000 }]);
  });
});
