/**
 * @vitest-environment jsdom
 *
 * 증여 결과 화면 「주의 사항」 — PDF(gift-warning-notes.tsx)와 같은 헬퍼로 같은 문구는 한 번만 그린다 (2026-12-18).
 * 엔진은 기준시가 아파트 2건이면 같은 평가 경고를 2회 낸다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const APT_STD = "공동주택 기준시가 보충적 평가 — 실거래가 확인 권장";
const input = (items: EstateItem[]): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
} as GiftTaxInput);

const APTS = [
  { id: "g1", category: "real_estate_apartment", name: "A", standardPrice: 300_000_000 },
  { id: "g2", category: "real_estate_apartment", name: "B", standardPrice: 300_000_000 },
] as EstateItem[];

describe("GW — 증여 화면 「주의 사항」 중복 제거", () => {
  it("GW-1 같은 문구는 카드에 한 번", () => {
    const result = calcGiftTax(input(APTS));
    expect(result.warnings.filter((w) => w === APT_STD)).toHaveLength(2);
    const { container } = render(
      <GiftTaxResultView result={result} estateItems={APTS} priorGifts={[]} giftDate="2024-06-01" onReset={() => {}} onBack={() => {}} />,
    );
    const card = container.querySelector('[data-print-id="warnings"]');
    expect(card).not.toBeNull();
    const items = [...card!.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items.filter((t) => t.includes(APT_STD))).toHaveLength(1);
  });

  it("GW-2 경고가 없으면 인쇄 항목 「주의 사항」 없음", () => {
    const cash = [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }] as EstateItem[];
    const ids = (items: EstateItem[]) =>
      buildGiftAvailablePrintIds({ result: calcGiftTax(input(items)), estateItems: items, priorGifts: [], transferTaxResults: [], stockTransferTaxResults: [] });
    expect(ids(cash).has("warnings")).toBe(false);
    expect(ids(APTS).has("warnings")).toBe(true);
  });
});
