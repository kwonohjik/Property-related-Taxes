/**
 * Anchor — 결과 화면: 서식(신고)별 가산세 몫·분납 카드 (RO2612 서식 대조, 사용자 결정 2026-12-08)
 *
 * 합계 카드·서식별 몫 카드·분납 카드가 같은 echo(`penaltyStreams`)에서 나오는지(이중 진실 없음) 렌더로 확인한다.
 * 기대값은 `gift-penalty-streams-per-form.anchor.test.ts`의 손계산 케이스와 같다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { GiftSimultaneousResultSections } from "@/components/calc/results/GiftSimultaneousResultSections";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const amountOf = (testId: string) => parseAmount(screen.getByTestId(testId).textContent ?? "");

const other = (id: string, marketValue: number): EstateItem =>
  ({ id, category: "other", name: id, marketValue }) as EstateItem;
const aggExcl = (id: string, marketValue: number): EstateItem =>
  ({ ...other(id, marketValue), isAggregationExcludedGift: true }) as EstateItem;
const nominee = (id: string, marketValue: number): EstateItem =>
  ({ ...aggExcl(id, marketValue), aggregationExcludedClass: "nominee_trust" }) as EstateItem;

const input = (items: EstateItem[], over: Partial<GiftTaxInput>): GiftTaxInput =>
  ({
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "father",
    giftItems: items,
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: false },
    filingPenalty: { filingStatus: "none" },
    applyInstallmentSplit: true,
    ...over,
  }) as GiftTaxInput;

describe("GiftTaxResultView — 일반 + 합산배제 병존 (무신고 + 분납)", () => {
  const r = calcGiftTax(input([other("n", 500_000_000), aggExcl("x", 650_000_000)], {}));

  it("서식별 몫 카드: 일반분 16,000,000 + 합산배제분 25,200,000 = 합계 41,200,000 = 총 납부세액 − 결정세액", () => {
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(amountOf("gift-penalty-stream-ordinary-penalty")).toBe(16_000_000);
    expect(amountOf("gift-penalty-stream-aggregation_excluded-penalty")).toBe(25_200_000);
    expect(amountOf("gift-penalty-streams-total")).toBe(41_200_000);
    expect(41_200_000).toBe((r.totalPayableWithPenalty ?? 0) - r.finalTax);
  });

  it("분납 카드는 하나 — 결정세액 합계 206,000,000의 50% = 103,000,000, 가산세 41,200,000은 1차 납부에 얹힌다", () => {
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(screen.queryByTestId("split-payment-card-nominee")).toBeNull();
    expect(amountOf("split-payment-second")).toBe(103_000_000);
    expect(amountOf("split-payment-penalty")).toBe(41_200_000);
    expect(amountOf("split-payment-first")).toBe(206_000_000 + 41_200_000 - 103_000_000);
  });

  it("별지10호 (52)는 「—」 + 합계 기준 안내", () => {
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    const row = screen.getByTestId("besshi10-0-(52)");
    expect(row.textContent).toContain("—");
    // 안내는 신고서 칸이 아니라 「핵심 결과」의 「신고서 항목 주석」에 싣는다(2026-12-18 — 신고서 양식은 항목명·금액만)
    expect(row.textContent).not.toContain("분납은 합계 기준");
    expect(screen.getByTestId("gift-filing-annotations").textContent).toContain("(52) 분납 — 분납은 합계 기준");
  });
});

describe("GiftTaxResultView — 일반 + 명의신탁(2019+) 병존 (무신고 + 분납)", () => {
  const r = calcGiftTax(input([other("n", 500_000_000), nominee("t", 300_000_000)], {}));

  it("분납 카드 둘: 수증자 몫 80,000,000 → 40,000,000 · 명의신탁 몫 50,000,000 → 25,000,000", () => {
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(amountOf("split-payment-second-donee")).toBe(40_000_000);
    expect(amountOf("split-payment-penalty-donee")).toBe(16_000_000);
    expect(amountOf("split-payment-first-donee")).toBe(80_000_000 + 16_000_000 - 40_000_000);
    expect(amountOf("split-payment-second-nominee")).toBe(25_000_000);
    expect(amountOf("split-payment-penalty-nominee")).toBe(10_000_000);
    expect(amountOf("split-payment-first-nominee")).toBe(50_000_000 + 10_000_000 - 25_000_000);
    // 엔진 echo와 같은 값 — 두 번째 진실이 없다
    expect(r.penaltyStreams?.find((s) => s.key === "nominee_trust")?.installment?.splitAmount).toBe(25_000_000);
    expect(formatKRW(r.cashDeferred ?? 0)).toBe(formatKRW(65_000_000));
  });
});

describe("GiftTaxResultView — 가산세 0원 병존은 서식별 가산세 카드를 그리지 않는다", () => {
  it("일반 + 합산배제 기한 내 정상 신고 + 분납: 가산세 카드 없음, 분납 카드는 그대로", () => {
    const r = calcGiftTax(
      input([other("n", 500_000_000), aggExcl("x", 650_000_000)], {
        creditInput: { isFiledOnTime: true },
        filingPenalty: undefined,
      }),
    );
    expect(r.penaltyStreams?.length).toBe(2); // 엔진 echo는 별지10호 (52) 판정용이라 유지
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(screen.queryByTestId("gift-penalty-streams-card")).toBeNull();
    expect(screen.getByTestId("gift-filing-annotations").textContent).toContain("분납은 합계 기준");
    expect(screen.getByTestId("split-payment-card")).toBeTruthy();
  });
});

describe("GiftTaxResultView — 명의신탁 의제일 2019.1.1. 부칙 §6 경과조치 확인 안내", () => {
  const items = [other("n", 500_000_000), nominee("t", 300_000_000)];
  it("의제일 2019-01-01: 카드에 부칙 §6 단서 · 일반 의제일(2025-01-01)에는 없음", () => {
    const at = calcGiftTax(input(items, { giftDate: "2019-01-01" }));
    render(
      <GiftTaxResultView result={wire(at)} onReset={() => {}} onBack={() => {}} giftDate="2019-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(screen.getByTestId("gift-penalty-streams-card").textContent).toContain("부칙 §6");
    cleanup();
    const plain = calcGiftTax(input(items, {}));
    render(
      <GiftTaxResultView result={wire(plain)} onReset={() => {}} onBack={() => {}} giftDate="2025-01-01" splitPaymentEnabled splitPaymentAmount="" />,
    );
    expect(screen.getByTestId("gift-penalty-streams-card").textContent).not.toContain("부칙 §6");
  });
});

describe("GiftSimultaneousResultSections — 추가 건 병존의 분납 합계 행", () => {
  it("추가 건 (52)가 「—」인 병존이면 그 건의 분납 합계(cashDeferred)를 행으로 보인다", () => {
    const main = calcGiftTax(input([other("m", 100_000_000)], { filingPenalty: undefined, creditInput: { isFiledOnTime: true } }));
    const sub = calcGiftTax(input([other("n", 500_000_000), aggExcl("x", 650_000_000)], {}));
    expect(sub.cashDeferred).toBeGreaterThan(0);
    render(
      <GiftSimultaneousResultSections
        result={wire(main)}
        simultaneousResults={[wire(sub)]}
        selectedPrintIds={new Set(["simultaneous-filing-10"])}
      />,
    );
    expect(amountOf("sim-result-cash-deferred-0")).toBe(sub.cashDeferred);
  });
});
