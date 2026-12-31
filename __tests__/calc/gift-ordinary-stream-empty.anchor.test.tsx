/**
 * @vitest-environment jsdom
 *
 * 일반 별지 제10호 0원 표 숨김(계획서 Q-1·F-8·V-6) — 이관 항목이 전부 증여의제이익(§55①2호)이고 사전증여가 없으면
 * 일반 증여재산 스트림이 비어 별지 제10호 금액이 전부 0원이다. 화면·인쇄 가용 id·PDF 세 곳이 같은 술어(`isOrdinaryGiftStreamEmpty`)를 쓴다.
 *
 * 사전증여는 합산할 재산(일반 증여재산·증여자 대납분)이 있을 때만 가산된다(§47② 단서).
 * 술어의 전제(「비면 전부 0원」·「가산한 사전증여가 있으면 0이 아니다」)는 엔진 실측으로 고정한다 — 추정 금지.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { isOrdinaryGiftStreamEmpty } from "@/lib/calc/gift-ordinary-stream-empty";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

type R = Record<string, unknown>;
const json = <T,>(v: T): R => JSON.parse(JSON.stringify(v)) as R;
/** react-pdf 요소 트리를 펼쳐 줄 단위 문자열을 모은다 — Text 하나 = 한 줄 */
function lines(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) lines(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return lines((el.type as (p: unknown) => unknown)(el.props), out);
  const parts = lines(el.props.children, []);
  if (el.type === "TEXT") out.push(parts.join("")); else out.push(...parts);
  return out;
}

const deemed: EstateItem = {
  id: "deemed-related_corp",
  category: "other",
  name: "특수관계법인 거래 증여이익",
  marketValue: 100_000_000,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "deemed_profit",
};
const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };
const prior: PriorGift = {
  giftDate: "2022-01-01", isHeir: false, giftAmount: 200_000_000, giftTaxPaid: 0, donor: "other", giftTaxBase: 0, computedTax: 0,
};

/** 실제 경로와 같게 폼 → 엔진 입력으로 만든다(엔진에 직접 넣으면 필수 칸이 빠져 NaN) */
const giftInput = (items: EstateItem[], priors: PriorGift[] = []): GiftTaxInput =>
  buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2025-12-31", donor: "other", giftItems: items, priorGifts: priors } as FormState);
const nonZeroAmounts = (rows: { amount?: number | null }[]) => rows.filter((r) => (r.amount ?? 0) !== 0 || Number.isNaN(r.amount)).length;

describe("[OSE-1] 술어 isOrdinaryGiftStreamEmpty", () => {
  it("이관(증여의제이익)만 + 사전증여 없음 → true", () => {
    expect(isOrdinaryGiftStreamEmpty([deemed], 0)).toBe(true);
    expect(isOrdinaryGiftStreamEmpty([deemed, { ...deemed, id: "d2" }], 0)).toBe(true);
  });
  it("일반 항목이 섞이거나 사전증여가 있으면 false", () => {
    expect(isOrdinaryGiftStreamEmpty([deemed, cash], 0)).toBe(false);
    expect(isOrdinaryGiftStreamEmpty([deemed], 1)).toBe(false);
  });
  it("항목이 없거나, 합산배제라도 증여의제이익(2호)이 아니면 false — 계획서 범위는 §55①2호뿐", () => {
    expect(isOrdinaryGiftStreamEmpty([], 0)).toBe(false);
    expect(isOrdinaryGiftStreamEmpty([{ ...deemed, aggregationExcludedClass: "nominee_trust" }], 0)).toBe(false);
    expect(isOrdinaryGiftStreamEmpty([{ ...deemed, aggregationExcludedClass: "general" }], 0)).toBe(false);
    expect(isOrdinaryGiftStreamEmpty([{ ...deemed, aggregationExcludedClass: undefined }], 0)).toBe(false);
    expect(isOrdinaryGiftStreamEmpty([{ ...deemed, isAggregationExcludedGift: undefined }], 0)).toBe(false);
  });
});

describe("[OSE-2] 술어의 전제 — 엔진 실측", () => {
  it("true인 입력은 별지 제10호 금액이 전부 0원이다(F-8)", () => {
    const r = calcGiftTax(giftInput([deemed]));
    expect(r.besshi10Rows.length).toBeGreaterThan(0);
    expect(r.filingFormRows.length).toBeGreaterThan(0);
    expect(nonZeroAmounts(r.besshi10Rows)).toBe(0);
    expect(nonZeroAmounts(r.filingFormRows)).toBe(0);
  });
  it("사전증여가 있어도 합산할 재산이 없으면 가산하지 않아 전부 0원이다(§47② 단서) — 엔진이 표시를 싣는다", () => {
    const r = calcGiftTax(giftInput([deemed], [prior]));
    expect(nonZeroAmounts(r.besshi10Rows)).toBe(0);
    expect(r.priorGiftsNotAggregated).toBe(true);
  });
  it("증여자가 대납한 세액이 있으면 그 금액에 사전증여를 합산해 0이 아닌 행이 있다(V-6) — 술어가 사전증여를 보는 이유", () => {
    const r = calcGiftTaxWithDonorPaidTax({ ...giftInput([deemed], [prior]), donorPaysGiftTax: true });
    expect(nonZeroAmounts(r.besshi10Rows)).toBeGreaterThan(0);
    expect(r.priorGiftsNotAggregated).toBeUndefined();
  });
  it("일반 항목이 섞이면 0이 아닌 행이 있다", () => {
    const r = calcGiftTax(giftInput([deemed, cash]));
    expect(nonZeroAmounts(r.besshi10Rows)).toBeGreaterThan(0);
  });
});

describe("[OSE-3] 인쇄 가용 id", () => {
  const ids = (items: EstateItem[], priors: PriorGift[] = []) =>
    buildGiftAvailablePrintIds({
      result: calcGiftTax(giftInput(items, priors)),
      estateItems: items,
      priorGifts: priors,
      transferTaxResults: [],
      stockTransferTaxResults: [],
    });
  it("이관만 → filing-form-10 없음 · 합산배제 카드 id는 그대로", () => {
    const s = ids([deemed]);
    expect(s.has("filing-form-10")).toBe(false);
    expect(s.has("aggregation-excluded")).toBe(true);
  });
  it("일반 항목이 있으면 있고, 가산하지 않은 사전증여만 있으면 없다", () => {
    expect(ids([deemed, cash]).has("filing-form-10")).toBe(true);
    expect(ids([deemed], [prior]).has("filing-form-10")).toBe(false);
    expect(ids([deemed], [prior]).has("prior-gift")).toBe(true);
    expect(ids([cash]).has("filing-form-10")).toBe(true);
  });
});

describe("[OSE-4] 화면", () => {
  const view = (items: EstateItem[], priors: PriorGift[] = []) =>
    render(
      <GiftTaxResultView
        result={calcGiftTax(giftInput(items, priors))}
        estateItems={items}
        priorGifts={priors}
        giftDate="2025-12-31"
        mainDonor="other"
        onReset={() => {}}
        onBack={() => {}}
      />,
    );
  it("이관만 → 별지 제10호 표 없음 + 안내 한 줄", () => {
    const { container } = view([deemed]);
    expect(container.querySelector('[data-print-id="filing-form-10"]')).toBeNull();
    const notice = screen.getByTestId("filing-form-10-empty-notice");
    expect(notice.textContent).toContain("별지 제10호");
    expect(notice.textContent).toContain("0원");
  });
  it("가산하지 않은 사전증여 — 표 없음 · 합산 내역 카드에 제외 사유", () => {
    const { container } = view([deemed], [prior]);
    expect(container.querySelector('[data-print-id="filing-form-10"]')).toBeNull();
    expect(screen.getByTestId("gift-result-prior-excluded-0").textContent).toBe("이번 증여에 합산할 재산 없음 · 합산 제외");
  });
  it("같은 사전증여도 일반 항목이 있으면 제외 사유가 없다", () => {
    view([deemed, cash], [prior]);
    expect(screen.queryByTestId("gift-result-prior-excluded-0")).toBeNull();
  });
  it("일반 항목이 있으면 표가 있고 안내는 없다", () => {
    const { container } = view([deemed, cash]);
    expect(container.querySelector('[data-print-id="filing-form-10"]')).not.toBeNull();
    expect(screen.queryByTestId("filing-form-10-empty-notice")).toBeNull();
  });
});

describe("[OSE-5] PDF", () => {
  const pdf = (items: EstateItem[], priors: PriorGift[] = []) =>
    lines(
      GiftSelectedBesshiPages({
        resultData: json(calcGiftTax(giftInput(items, priors))),
        inputData: json({ giftItems: items, priorGifts: priors, giftDate: "2025-12-31", donor: "other" }),
        selectedSectionIds: ["filing-form-10"],
      }),
    );
  it("이관만 → 별지 제10호 쪽 없음", () => {
    expect(pdf([deemed]).length).toBe(0);
  });
  it("일반 항목이 있으면 쪽이 있고, 가산하지 않은 사전증여만 있으면 없다", () => {
    expect(pdf([deemed, cash]).length).toBeGreaterThan(0);
    expect(pdf([deemed], [prior]).length).toBe(0);
  });
});
