/**
 * U-24 후속 anchor (Q-U24-1 결정 b) — 편집 화면 §22② 토글·§22 대상 칩·결과뷰 §22② 배지가
 * 간편 판정 항목의 숨은 V2 §22② 체크를 같은 단일 규칙(resolveSection22MajorShareholder)으로 읽는다.
 *
 * - 토글은 표시 fallback만 한다(저장값 불변 · useEffect 없음). 끄면 명시 false를 쓴다.
 * - 결과뷰는 ④와 같은 resolveActiveUnlistedValuation으로 거른 항목에서 배지를 센다(U-05 경계).
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-24」 Q-U24-1
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { EstateCommonAttributesSection } from "@/components/calc/inheritance/EstateCommonAttributesSection";
import { FinancialDeductionChip } from "@/components/calc/inheritance/FinancialDeductionChip";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { EXAMPLE_INPUT } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_HEIRS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_ESTATE_ITEMS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_DEBT_ITEMS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { EXAMPLE_PRIOR_GIFTS } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { DEATH_DATE } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";

afterEach(() => cleanup());

const BASE = {
  id: "s-u24b",
  category: "unlisted_stock",
  name: "가나 주식",
  marketValue: 0,
  unlistedStockData: {
    totalShares: 10_000,
    ownedShares: 10_000,
    weightedNetIncome: 0,
    netAssetValue: 400_000_000,
    capitalizationRate: 0.1,
    assetValueOnlyReason: "liquidation",
  },
  unlistedStockValuationV2: { ...createDefaultUnlistedStockV2(), corpName: "㈜향기", isSection22MajorShareholder: true },
} as unknown as EstateItem;
const LEGACY = BASE;
const SIMPLE: EstateItem = { ...BASE, unlistedValuationMode: "simple" };
const SIMPLE_OFF: EstateItem = { ...SIMPLE, isSection22MajorShareholder: false };
const FORMAL: EstateItem = { ...BASE, unlistedValuationMode: "formal" };

/** MajorShareholderStockToggle은 켜졌을 때만 「제안값」 안내를 낸다 */
const REFLECTED = /제안값/;

function renderSection(item: EstateItem) {
  const onUpdate = vi.fn();
  render(<EstateCommonAttributesSection item={item} onUpdate={onUpdate} mode="inheritance" effectiveValuation={400_000_000} deathDate="2024-01-20" />);
  return onUpdate;
}

describe("Q-U24-1 b — 편집 화면 §22② 토글(EstateCommonAttributesSection) 표시 fallback", () => {
  it("🔑 레거시·명시 간편: 직속 칸 미입력이어도 켜짐으로 보인다(종전 꺼짐) · 저장값은 그대로", () => {
    for (const item of [LEGACY, SIMPLE]) {
      const onUpdate = renderSection(item);
      expect(screen.getByText(REFLECTED)).toBeTruthy();
      expect(onUpdate).not.toHaveBeenCalled();
      expect(item.isSection22MajorShareholder).toBeUndefined();
      cleanup();
    }
  });

  it("켜진 토글을 끄면 명시 false를 쓴다 · 직속 명시 false 항목은 꺼짐으로 보인다", () => {
    const onUpdate = renderSection(SIMPLE);
    fireEvent.click(screen.getByText("최대주주에 해당"));
    expect((onUpdate.mock.calls[0][0] as EstateItem).isSection22MajorShareholder).toBe(false);
    cleanup();
    renderSection(SIMPLE_OFF);
    expect(screen.getByText("최대주주에 해당")).toBeTruthy();
    expect(screen.queryByText(REFLECTED)).toBeNull();
  });

  it("대조군 정식: 직속 토글을 그리지 않는다(V2 카드 안 토글 담당 · 불변)", () => {
    renderSection(FORMAL);
    expect(screen.queryByText("최대주주에 해당")).toBeNull();
  });
});

describe("Q-U24-1 b — §22 대상 칩(FinancialDeductionChip)", () => {
  it("🔑 레거시·명시 간편 «공제 대상 제외»(④ 뒤·엔진과 같음) · 직속 명시 false «공제 대상으로 포함» · 정식 «공제 대상 제외»", () => {
    const title = (item: EstateItem) => {
      render(<FinancialDeductionChip item={item} onUpdate={() => {}} />);
      const t = screen.queryByText("공제 대상 제외") ? "제외" : screen.queryByText("공제 대상으로 포함") ? "포함" : "?";
      cleanup();
      return t;
    };
    expect(title(LEGACY)).toBe("제외");
    expect(title(SIMPLE)).toBe("제외");
    expect(title(SIMPLE_OFF)).toBe("포함");
    expect(title(FORMAL)).toBe("제외");
  });
});

describe("Q-U24-1 b — 결과뷰 §22② 최대주주 제외 배지(④와 같은 거름 뒤 항목)", () => {
  const result = calcInheritanceTax(EXAMPLE_INPUT);
  const badges = (stock: EstateItem) => {
    const { container } = render(
      <InheritanceTaxResultView
        result={result}
        onReset={() => {}}
        onBack={() => {}}
        heirs={EXAMPLE_HEIRS}
        debtItems={EXAMPLE_DEBT_ITEMS as never}
        estateItems={[...EXAMPLE_ESTATE_ITEMS, stock]}
        priorGifts={EXAMPLE_PRIOR_GIFTS}
        deathDate={DEATH_DATE}
      />,
    );
    const n = container.querySelectorAll('[data-testid="section22-excluded-badge"]').length;
    cleanup();
    return n;
  };

  it("🔑 레거시 1(결정 전 0) · 명시 간편 1(결정 전 0) · 직속 명시 false 0 · 정식 1(불변)", () => {
    expect(badges(LEGACY)).toBe(1);
    expect(badges(SIMPLE)).toBe(1);
    expect(badges(SIMPLE_OFF)).toBe(0);
    expect(badges(FORMAL)).toBe(1);
  });
});
