/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식(PR-1) — 표시 전용 echo의 흐름·경계.
 *   증여의제 결과(relatedCorpForm) → 이관 항목(EstateItem.relatedCorpForm, 선택 수증자 1명) → 증여세 API 몸체(떼어 냄) → 증여세 결과 화면 카드.
 * 핵심 불변: ① 선택 수증자 1명분만 싣는다(서식의 수증자 = 이관되는 수증자) ② 계산 요청 본문에는 없다 ③ Zod는 이 키를 모른다(strip — 의도,
 *   계산에 쓰이지 않는다) ④ 인쇄 가용 id `filing-form-10-3` = 화면 렌더 가드 1:1 ⑤ 옛 이력(echo 없음)은 카드 숨김·throw 없음.
 * 14동기화 지점 중 ⑨~⑭(Zod·body spread·Route)는 새 입력 필드가 없어 「해당 없음(의도)」 — 이 파일이 ②·③을 anchor로 고정한다.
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
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { hasRcBesshiForm, withoutRcForm } from "@/lib/calc/gift-deemed-rc-form";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;
const form = (rcSelectedDoneeIndex: number) => ({ ...INITIAL_DEEMED, type: "related_corp" as const, giftDate: "2025-12-31", rcSelectedDoneeIndex });
const itemOf = (result: DeemedGiftResult, idx: number): EstateItem => buildGiftWizardPrefill(form(idx), result as never).giftItems?.[0] as EstateItem;
const wizard = (items: EstateItem[]) => ({ ...INITIAL_FORM, giftDate: "2025-12-31", donor: "other", giftItems: items }) as FormState;

describe("RF-1 이관 — 선택 수증자 1명의 슬림 echo를 싣는다", () => {
  it("선택 0 → 김일감만, 선택 1 → 정배우만(서식의 수증자 = 이관되는 수증자) · marketValue = echo 소계", () => {
    const a = itemOf(res1(), 0);
    expect(a.relatedCorpForm?.recipientBreakdown.map((r) => r.recipientName)).toEqual(["김일감"]);
    expect(a.marketValue).toBe(29_160_000);
    expect(a.marketValue).toBe(a.relatedCorpForm?.recipientBreakdown[0].subtotal);
    const b = itemOf(res1(), 1);
    expect(b.relatedCorpForm?.recipientBreakdown.map((r) => r.recipientName)).toEqual(["정배우"]);
    expect(b.marketValue).toBe(37_800_000);
    // 수혜법인 공통부는 그대로
    expect(b.relatedCorpForm?.relatedCorpForm.shared.totalSales).toBe(20_000_000_000);
    // 범위 밖 선택은 첫 수증자(prefill의 기존 규칙)
    expect(itemOf(res1(), 9).relatedCorpForm?.recipientBreakdown[0].recipientName).toBe("김일감");
  });

  it("RF-2 옛 결과(echo 없음)는 항목에 아무것도 싣지 않는다 — hasRcBesshiForm false", () => {
    const { relatedCorpForm: _drop, ...old } = res2();
    void _drop;
    const item = itemOf(old as DeemedGiftResult, 0);
    expect("relatedCorpForm" in item).toBe(false);
    expect(item.marketValue).toBe(3_652_485_176);
    expect(hasRcBesshiForm(item)).toBe(false);
  });
});

describe("RF-3 증여세 계산 API 몸체 — 표시 전용 echo를 떼고 나머지는 그대로", () => {
  it("buildGiftTaxInput 결과에 relatedCorpForm·관계별 배열이 없다", () => {
    const item = itemOf(res2(), 0);
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000 } as EstateItem;
    const body = buildGiftTaxInput(wizard([item, cash]));
    const text = JSON.stringify(body);
    expect(text).not.toContain("relatedCorpForm");
    expect(text).not.toContain("recipientBreakdown");
    expect(body.giftItems[0].marketValue).toBe(item.marketValue);
    expect(body.giftItems[0].isAggregationExcludedGift).toBe(true);
    expect(body.giftItems[0].aggregationExcludedClass).toBe("deemed_profit");
    expect(body.giftItems[1]).toEqual(cash);
  });

  it("withoutRcForm — echo 없는 항목은 같은 참조, 있으면 키만 떼고 원본은 그대로", () => {
    const plain = { id: "x" } as EstateItem;
    expect(withoutRcForm(plain)).toBe(plain);
    const carried = itemOf(res1(), 0);
    const stripped = withoutRcForm(carried);
    expect("relatedCorpForm" in stripped).toBe(false);
    expect(carried.relatedCorpForm).toBeTruthy();
  });

  it("RF-4 Zod는 relatedCorpForm을 모른다 — safeParse가 키를 strip한다(계산에 쓰이지 않는 표시 전용 필드임을 고정)", () => {
    const item = itemOf(res1(), 0);
    const parsed = estateItemSchema.safeParse({ ...item, category: "other" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect("relatedCorpForm" in parsed.data).toBe(false);
      expect(parsed.data.marketValue).toBe(29_160_000);
    }
  });
});

describe("RF-5 인쇄 가용 id ↔ 화면 렌더 가드 1:1", () => {
  const ids = (items: EstateItem[]) =>
    buildGiftAvailablePrintIds({
      result: calcGiftTax(buildGiftTaxInput(wizard(items))),
      estateItems: items,
      priorGifts: [],
      transferTaxResults: [],
      stockTransferTaxResults: [],
    });
  const view = (items: EstateItem[], giftDate = "2025-12-31") =>
    render(
      <GiftTaxResultView
        result={calcGiftTax(buildGiftTaxInput(wizard(items)))}
        estateItems={items}
        priorGifts={[]}
        giftDate={giftDate}
        onReset={() => {}}
        onBack={() => {}}
      />,
    );

  it("이관 항목이 있으면 가용 id에 filing-form-10-3 + 화면에 PrintSection · 본표 세액 ㉚ 2,828,520", () => {
    const items = [itemOf(res1(), 0)];
    expect(ids(items).has("filing-form-10-3")).toBe(true);
    const { container } = view(items);
    expect(container.querySelector('[data-print-id="filing-form-10-3"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rc-form-main-㉚"]')?.textContent).toBe("2,828,520");
    expect(container.querySelector('[data-testid="rc-form-s5-0"]')).not.toBeNull();
  });

  it("옛 항목(echo 없음) → 가용 id 없음 · 화면 카드 없음 · throw 없음 (이력 재표시)", () => {
    const { relatedCorpForm: _drop, ...old } = res1();
    void _drop;
    const items = [itemOf(old as DeemedGiftResult, 0)];
    expect(ids(items).has("filing-form-10-3")).toBe(false);
    const { container } = view(items);
    expect(container.querySelector('[data-print-id="filing-form-10-3"]')).toBeNull();
    expect(container.querySelector('[data-testid="rc-form-gift-section"]')).toBeNull();
  });

  it("일반 증여가 섞이면 카드는 있고 ㉓~㉝는 빈칸 + 안내(Q-6 singleItem)", () => {
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;
    const items = [itemOf(res1(), 0), cash];
    const { container } = view(items);
    expect(container.querySelector('[data-print-id="filing-form-10-3"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rc-form-main-㉚"]')?.textContent).toBe("");
    expect(container.querySelector('[data-testid="rc-form-main-notes"]')?.textContent).toContain("다른 증여");
  });

  it("마법사에서 금액을 바꾸면(marketValue ≠ echo 소계) ㉓~㉝ 빈칸 + 안내 — 이관 전 echo는 그대로", () => {
    const items = [{ ...itemOf(res1(), 0), marketValue: 30_000_000 }];
    const { container } = view(items);
    expect(container.querySelector('[data-testid="rc-form-main-㉚"]')?.textContent).toBe("");
    expect(container.querySelector('[data-testid="rc-form-main-㉒-direct"]')?.textContent).toBe("29,160,000");
    expect(container.querySelector('[data-testid="rc-form-main-notes"]')?.textContent).toContain("금액을 바꿔");
  });

  it("마법사에서 증여일을 바꾸면(⑰ 사업연도 종료일 ≠ 증여일) ㉓~㉝ 빈칸 + 안내 — ⑰은 echo 그대로", () => {
    const { container } = view([itemOf(res1(), 0)], "2026-03-31");
    expect(container.querySelector('[data-testid="rc-form-main-⑰"]')?.textContent).toBe("2025.12.31.");
    expect(container.querySelector('[data-testid="rc-form-main-㉚"]')?.textContent).toBe("");
    expect(container.querySelector('[data-testid="rc-form-main-notes"]')?.textContent).toContain("증여일을 바꿔");
  });

  it("증여일이 그대로면(= 사업연도 종료일) ㉚ 2,828,520이 채워진다", () => {
    const { container } = view([itemOf(res1(), 0)], "2025-12-31");
    expect(container.querySelector('[data-testid="rc-form-main-㉚"]')?.textContent).toBe("2,828,520");
  });
});
