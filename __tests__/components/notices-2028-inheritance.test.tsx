/**
 * 2028.1.1. 시행분 고지 (상증법 §63④·§35③2호·§73②) + 예금 조문 번호(§63④→⑦) — 세액·평가액 불변
 * 계획: docs/00-pm/2027-amendment-gap-fix.plan.md C-5 (LV-1~LV-3)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation/listed-stock";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import { MaxShareholderEraNotice } from "@/components/calc/inheritance/shared/MaxShareholderEraNotice";
import { DeemedInputFields } from "@/components/calc/deemed-gift/shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";
import { PaymentInKindCard } from "@/components/calc/results/payment-in-kind/PaymentInKindCard";
import { EstateBodyFinancial } from "@/components/calc/inheritance/estate-card/variants/EstateBodyFinancial";
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { calcBargainTransferGift } from "@/lib/tax-engine/gift-deemed/bargain-transfer";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";

afterEach(cleanup);

const listed = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "s1", category: "listed_stock", name: "A", listedStockAvgPrice: 10_000, listedStockShares: 100, isMaxShareholder: true, companySize: "small", ...over }) as EstateItem;

describe("LV-1 저평가 상장주식 고지 (§63④)", () => {
  it("평가기준일 2028-01-01부터 고지, 평가액 불변", () => {
    const before = evaluateListedStock(listed(), { valuationDate: "2027-12-31" });
    const after = evaluateListedStock(listed(), { valuationDate: "2028-01-01" });
    expect(before.warnings.join()).not.toContain("§63④");
    expect(after.warnings.filter((w) => w.includes("§63④"))).toHaveLength(1);
    expect(after.valuatedAmount).toBe(before.valuatedAmount);
  });
  it("입력 화면 — 상장주식 최대주주만", () => {
    const subject = { isMaxShareholder: true, companySize: "small" as const };
    render(<MaxShareholderEraNotice subject={subject} date="2028-01-01" listed />);
    expect(screen.getByTestId("premium-era-nav-floor-2028")).toBeTruthy();
    cleanup();
    render(<MaxShareholderEraNotice subject={subject} date="2027-12-31" listed />);
    expect(screen.queryByTestId("premium-era-nav-floor-2028")).toBeNull();
    cleanup();
    render(<MaxShareholderEraNotice subject={subject} date="2028-01-01" />);
    expect(screen.queryByTestId("premium-era-nav-floor-2028")).toBeNull();
  });
});

describe("LV-2 특수관계인 거래 과세제외 (§35③2호)", () => {
  const show = (giftDate: string, over: object = {}) =>
    render(<DeemedInputFields form={{ ...INITIAL_DEEMED, type: "bargain_transfer", bargRelated: true, bargExcluded: true, giftDate, ...over }} set={() => {}} />);
  it("거래일 2028-01-01부터, 특수관계인이고 과세제외를 켰을 때만", () => {
    show("2027-12-31");
    expect(screen.queryByTestId("barg-excluded-2028")).toBeNull();
    cleanup();
    show("2028-01-01");
    expect(screen.getByTestId("barg-excluded-2028").textContent).toContain("§35③");
    cleanup();
    show("2028-01-01", { bargRelated: false });
    expect(screen.queryByTestId("barg-excluded-2028")).toBeNull();
    cleanup();
    show("2028-01-01", { bargExcluded: false });
    expect(screen.queryByTestId("barg-excluded-2028")).toBeNull();
  });
});

describe("물납 §73② 고지", () => {
  const show = (deathDate: string, items: EstateItem[]) =>
    render(
      <PaymentInKindCard
        result={{ finalTax: 100_000_000, taxableEstateValue: 1_000_000_000, warnings: [], valuationResults: [], breakdown: [] } as unknown as InheritanceTaxResult}
        estateItems={items}
        enabled
        ineligibleAmount={0}
        laterIneligibleAmount={0}
        applicationDate={undefined}
        deathDate={deathDate}
      />,
    );
  it("상속개시일 2028-01-01부터 상장주식이 있으면", () => {
    show("2027-12-31", [listed()]);
    expect(screen.queryByTestId("pik-listed-2028")).toBeNull();
    cleanup();
    show("2028-01-01", [listed()]);
    expect(screen.getByTestId("pik-listed-2028").textContent).toContain("§73②");
    cleanup();
    show("2028-01-01", []);
    expect(screen.queryByTestId("pik-listed-2028")).toBeNull();
  });
});

describe("LV-3 예금 조문 번호", () => {
  const deposit = { id: "d1", category: "financial", name: "예금", savingsValuationMode: "manual", savingsPrincipal: 1_000_000, savingsAccruedInterest: 10_000, savingsWithholdingTax: 1_540 } as EstateItem;
  it("엔진 근거 조문 — 2027-12-31 §63④ / 2028-01-01 §63⑦, 평가액 불변", () => {
    const a = evaluateEstateItem(deposit, "2027-12-31");
    const b = evaluateEstateItem(deposit, "2028-01-01");
    expect(a.breakdown[0].lawRef).toBe("상증법 §63 ④");
    expect(b.breakdown[0].lawRef).toBe("상증법 §63 ⑦");
    expect(b.valuatedAmount).toBe(a.valuatedAmount);
  });
  it.each([
    ["2027-12-31", "§63④", "§63⑦"],
    ["2028-01-01", "§63⑦", "§63④"],
  ])("입력 화면 %s", (date, shown, hidden) => {
    const { container } = render(<EstateBodyFinancial item={deposit} onUpdate={() => {}} valuationDate={date} mode="inheritance" showCollateralDeductToggle={false} />);
    expect(container.textContent).toContain(shown);
    expect(container.textContent).not.toContain(hidden);
  });
});

describe("LV-2 결과 화면 — 이력 복원·인쇄에도 남는다", () => {
  it("엔진이 실은 고지를 결과 카드에 그린다", () => {
    const result = calcBargainTransferGift({
      marketValue: 1_000_000_000,
      transactionPrice: 100_000_000,
      isRelatedParty: true,
      transactionType: "purchase",
      isExcludedTransaction: true,
      giftDate: new Date("2028-01-01"),
    });
    render(<DeemedGiftResultView result={result} onToGiftTax={() => {}} />);
    expect(screen.getByTestId("deemed-listed-exclusion-notice").textContent).toContain("§35③");
  });
});
