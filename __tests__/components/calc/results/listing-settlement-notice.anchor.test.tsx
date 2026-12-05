/**
 * V-13 0단계 — §41의3④ 정산 방식 고지 (세액 변화 없음).
 * 설계: docs/02-design/features/gift-listing-gain-settlement-aggregation.plan.md §5
 *
 * 고지는 상장·합병상장이익 **과세**일 때만 뜬다. 환급·다른 유형·다른 합산배제재산(§45의2 등)·
 * 출처 없는 옛 이력에는 뜨지 않는다(같은 `general` 합산배제 카드라도 상장이익만).
 */
import { afterEach } from "vitest";
import { describe } from "vitest";
import { expect } from "vitest";
import { it } from "vitest";
import { vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { render } from "@testing-library/react";
import { within } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { hasListingGainTransferredItem } from "@/components/calc/results/ListingSettlementAggregationNotice";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

/** 1호 증여 → 상장 — 이익 (30,000 − 5,000 − 20,000) × 300,000주 = 15억 */
const listing = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2025-03-15",
  lgEventType: "merger",
  lgSettlementPrice: "30000",
  lgAcqValue: "5000",
  lgCorpGrowth: "20000",
  lgShares: "300000",
  lgEventDate: "2026-01-05",
  lgSettlementKind: "three_months",
  lgAcqRoute: "gift_from_major",
  lgRelatedToMajor: "yes",
  lgSourceIsMajor: "yes",
  lgMergerCounterpart: "yes",
  ...over,
});

function renderDeemed(form: DeemedFormState) {
  const result = calcDeemedGift(buildDeemedGiftInput(form));
  return { result, ...render(<DeemedGiftResultView result={result} onToGiftTax={() => {}} />) };
}

describe("증여이익 계산기 결과 — 상장이익 정산 고지", () => {
  it("[LSN-1] 과세 방향이면 고지가 뜬다", () => {
    const { result, container } = renderDeemed(listing());
    expect(result.applied).toBe(true);
    const notice = within(container).getByTestId("listing-settlement-notice");
    expect(notice.textContent).toContain("당초 증여세 과세가액에 더해 다시 계산");
    expect(notice.textContent).toContain("조심2025중2185");
    expect(notice.textContent).not.toContain("÷");
  });

  it("[LSN-2] 환급 방향(정산가 < 당초 과세가액)이면 고지가 없다", () => {
    const { result, container } = renderDeemed(listing({ lgSettlementPrice: "3000", lgCorpGrowth: "0" }));
    expect("direction" in result && result.direction).toBe("refund");
    expect(within(container).queryByTestId("listing-settlement-notice")).toBeNull();
  });

  it("[LSN-3] 다른 유형(§35 저가 양수)에는 고지가 없다", () => {
    const result = calcDeemedGift({
      type: "bargain_transfer",
      transactionPrice: 500_000_000,
      marketValue: 1_000_000_000,
      isRelatedParty: true,
      transactionType: "purchase",
    });
    const { container } = render(<DeemedGiftResultView result={result} onToGiftTax={() => {}} />);
    expect(within(container).queryByTestId("listing-settlement-notice")).toBeNull();
  });
});

describe("증여세 마법사 결과 — 합산배제 카드 안 고지", () => {
  function wizard() {
    const deemed = listing();
    const prefill = buildGiftWizardPrefill(deemed, calcDeemedGift(buildDeemedGiftInput(deemed)));
    const form: FormState = { ...INITIAL_FORM, ...JSON.parse(JSON.stringify(prefill)), donor: "other", filingStatus: "none" };
    const wire = giftTaxInputSchema.parse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
    return { form, result: calcGiftTax(wire as unknown as GiftTaxInput) };
  }

  it("[LSN-4] 계산기에서 이관한 상장이익이면 합산배제 카드 안에 고지가 뜬다 — 세액은 그대로", () => {
    const { form, result } = wizard();
    expect(result.aggregationExcludedDetail).toBeDefined();
    const { container } = render(
      <GiftTaxResultView result={result} estateItems={form.giftItems} giftDate={form.giftDate} onReset={() => {}} onBack={() => {}} />,
    );
    const notice = within(container).getByTestId("listing-settlement-notice");
    expect(notice.closest('[data-print-id="aggregation-excluded"]')).not.toBeNull();
  });

  it("[LSN-5] 출처 없는 옛 이력(같은 금액·같은 합산배제)에는 고지가 없다", () => {
    const { form, result } = wizard();
    const legacy = form.giftItems.map(({ deemedSource: _drop, ...rest }) => rest as EstateItem);
    const { container } = render(
      <GiftTaxResultView result={result} estateItems={legacy} giftDate={form.giftDate} onReset={() => {}} onBack={() => {}} />,
    );
    expect(within(container).getByTestId("aggregation-excluded-card")).toBeTruthy();
    expect(within(container).queryByTestId("listing-settlement-notice")).toBeNull();
  });

  it("[LSN-6] 판별은 출처 유형만 — §45의2 명의신탁 등 다른 이관 항목은 false", () => {
    const item = (type: string): EstateItem => ({ id: "x", category: "other", name: "x", marketValue: 1, deemedSource: { type, input: {} } });
    expect(hasListingGainTransferredItem([item("listing_gain")])).toBe(true);
    expect(hasListingGainTransferredItem([item("nominee_trust")])).toBe(false);
    expect(hasListingGainTransferredItem([item("excess_dividend")])).toBe(false);
    expect(hasListingGainTransferredItem([])).toBe(false);
  });
});
