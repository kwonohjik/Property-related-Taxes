/**
 * Anchor — 분납·연부연납 카드 (별지9호 리뷰 2026-12 N-57 · N-72 · N-76)
 *
 *   N-57: 기한 후 신고일이 분납기한(§70② 납부기한 경과 후 2개월, 국세기본법 §5① 연장 반영)보다 뒤면
 *         분납할 수 없다 — ㊹·분납 일정을 비우고 이유를 적는다. 2개월 안의 기한 후 신고는 확인 필요.
 *         증여(분납 카드 공용 · 별지10호 (52))도 같다.
 *   N-72: 연부연납을 켰는데 2천만원 이하면 대상이 아닌 이유를 적는다(상속·증여).
 *   N-76: 분납 희망액 0은 0이다. 빈칸(미입력)은 종전대로 최대 분납액.
 *
 * 날짜: 상속개시 2026-05-10 → 신고기한 2026-11-30, 분납기한 2027-01-31(일) → 2027-02-01.
 *       증여 2026-05-10 → 신고기한 2026-08-31, 분납기한 2026-10-31(토) → 2026-11-02.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, renderHook } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { inheritanceSplitPaymentFilingAmount } from "@/lib/calc/inheritance-split-payment";
import { calcInstallmentSplit } from "@/lib/tax-engine/credits/installment-split";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const amountOf = (testId: string) => parseAmount(screen.getByTestId(testId).textContent ?? "");
/** 별지9호 금액 행(<tr>)의 끝에 있는 금액(빈칸 "—"이면 0) */
const cell = (no: string) => {
  const text = screen.getByTestId(`ff9-${no}`).textContent ?? "";
  return Number((/[\d,]+$/.exec(text)?.[0] ?? "0").replace(/,/g, ""));
};

const DEATH = "2026-05-10";
const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true }] as Heir[];
const estate = (amount: number) =>
  [
    { id: "g", category: "real_estate_land", name: "토지", marketValue: amount, heirAllocations: [{ heirId: "c1", amount }] },
  ] as EstateItem[];

function runInheritance(amount: number, lateFilingDate?: string) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: estate(amount), funeralExpense: 0,
    funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, deathDate: DEATH },
    creditInput: { isFiledOnTime: !lateFilingDate },
    ...(lateFilingDate ? { filingPenalty: { filingStatus: "late", actualFilingDate: lateFilingDate } } : {}),
  } as unknown as InheritanceTaxInput);
}

const SLICE = {
  installmentEnabled: false, splitPaymentEnabled: true, splitPaymentAmount: "", deathDate: DEATH,
  decedentType: "resident" as const, foreignAddressHeir: undefined,
};

describe("N-57 · 기한 후 신고일이 분납기한보다 뒤 — 상속", () => {
  const view = (lateFilingDate: string) => {
    const r = runInheritance(3_000_000_000, lateFilingDate);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={estate(3_000_000_000)}
        deathDate={DEATH} splitPaymentEnabled splitPaymentAmount="" lateFilingDate={lateFilingDate}
      />,
    );
  };

  it("분납기한 뒤 신고: ㊹ 빈칸 · 일정 없음 · 이유를 적고, ㊺ = ㊶ − ㊷ − ㊸ − ㊹", () => {
    view("2027-03-15");
    expect(cell("㊹")).toBe(0);
    expect(cell("㊶")).toBeGreaterThan(0);
    expect(cell("㊺")).toBe(cell("㊶") - cell("㊷") - cell("㊸") - cell("㊹"));
    expect(screen.queryByTestId("split-payment-second")).toBeNull();
    expect(screen.queryByTestId("split-payment-due-date")).toBeNull();
    expect(screen.queryByTestId("split-payment-max")).toBeNull();
    const reason = screen.getByTestId("split-payment-late-blocked").textContent ?? "";
    expect(reason).toContain("2027-02-01");
    expect(reason).toContain("2027-03-15");
    expect(reason).toContain("분납할 수 없습니다");
    // 별지9호 「신고서 항목 주석」도 지난 분납기한이 아니라 이유를 적는다
    const ff9 = screen.getByTestId("ff9-cover-section").parentElement!.textContent ?? "";
    expect(ff9).toContain("분납할 수 없습니다");
    expect(ff9).not.toContain("분납기한 2027");
  });

  it("분납기한 안의 기한 후 신고: ㊹ 그대로 + 확인 필요 안내", () => {
    view("2027-02-01");
    expect(amountOf("split-payment-second")).toBeGreaterThan(0);
    expect(cell("㊹")).toBe(amountOf("split-payment-second"));
    expect(cell("㊺")).toBe(cell("㊶") - cell("㊹"));
    expect(screen.queryByTestId("split-payment-late-blocked")).toBeNull();
    expect(screen.getByTestId("split-payment-late-notice").textContent).toContain("확인");
  });

  it("경계: 늘어난 분납기한 다음 날부터 ㊹ 없음 (검증·㊹ 공용 함수)", () => {
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, { ...SLICE, lateFilingDate: "2027-02-01" })).toBe(25_000_000);
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, { ...SLICE, lateFilingDate: "2027-02-02" })).toBeUndefined();
    expect(inheritanceSplitPaymentFilingAmount(50_000_000, { ...SLICE, lateFilingDate: "" })).toBe(25_000_000);
  });
});

describe("N-57 · 증여도 같다 — 별지10호 (52)와 분납 카드", () => {
  const form = (lateFilingDate: string) => ({
    ...INITIAL_FORM, giftDate: DEATH, filingStatus: "late" as const, lateFilingDate, splitPaymentEnabled: true,
  });

  it("④ 분납기한 뒤 신고면 분납 신청을 엔진에 보내지 않는다(분납기한 안이면 보낸다)", () => {
    expect(buildGiftTaxInput(form("2026-12-01")).applyInstallmentSplit).toBe(false);
    expect(buildGiftTaxInput(form("2026-11-02")).applyInstallmentSplit).toBe(true);
    expect(buildGiftTaxInput(form("2026-11-03")).applyInstallmentSplit).toBe(false);
  });

  it("카드: 일정 없이 이유를 적는다", () => {
    const r = calcGiftTax({
      giftDate: DEATH, donorRelation: "lineal_descendant", donor: "father",
      giftItems: [{ id: "g1", category: "other", name: "재산", marketValue: 1_000_000_000 }],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: false },
      filingPenalty: { filingStatus: "late", actualFilingDate: "2026-12-01" }, applyInstallmentSplit: false,
    } as GiftTaxInput);
    render(
      <GiftTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate={DEATH}
        splitPaymentEnabled splitPaymentAmount="" lateFilingDate="2026-12-01"
      />,
    );
    expect(screen.queryByTestId("split-payment-second")).toBeNull();
    expect(screen.queryByTestId("split-payment-due-date")).toBeNull();
    expect(screen.getByTestId("split-payment-late-blocked").textContent).toContain("2026-11-02");
  });
});

describe("N-72 · 연부연납을 켰는데 2천만원 이하 — 이유를 적는다", () => {
  const view = (amount: number) => {
    const r = runInheritance(amount);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={estate(amount)}
        deathDate={DEATH} installmentEnabled installmentYears="10"
      />,
    );
    return r;
  };

  it("상속 1천만원 초과 2천만원 이하: 이유 + 분납 안내로 가는 방법", () => {
    const r = view(650_000_000);
    expect(r.finalTax).toBe(18_430_000);
    const t = screen.getByTestId("installment-deferral-ineligible").textContent ?? "";
    expect(t).toContain("2천만원 이하라 연부연납 대상이 아닙니다");
    expect(t).toContain("연부연납 신청을 끄면 분납");
  });

  it("상속 1천만원 이하: 이유만 (분납도 대상이 아니다)", () => {
    const r = view(600_000_000);
    expect(r.finalTax).toBeLessThanOrEqual(10_000_000);
    const t = screen.getByTestId("installment-deferral-ineligible").textContent ?? "";
    expect(t).toContain("2천만원 이하라 연부연납 대상이 아닙니다");
    expect(t).not.toContain("분납");
  });

  it("상속 인쇄 선택 목록에도 등록된다", () => {
    const r = runInheritance(650_000_000);
    const { result } = renderHook(() =>
      useInheritanceResultDerived({
        result: wire(r), heirs: HEIRS, estateItems: estate(650_000_000), deathDate: DEATH, decedentType: "resident",
        installmentEnabled: true, paymentInKindEnabled: false, paymentInKindIneligibleAmount: "",
        paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "",
        lateFilingDate: "", isUnfiled: false,
      }),
    );
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(true);
  });

  it("증여: 카드에 이유 + 인쇄 선택 목록 등록. 신청을 끄면 종전대로 없음", () => {
    const r = calcGiftTax({
      giftDate: DEATH, donorRelation: "lineal_descendant", donor: "father",
      giftItems: [{ id: "g1", category: "other", name: "재산", marketValue: 200_000_000 }],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
    } as GiftTaxInput);
    expect(r.finalTax).toBe(19_400_000);
    const installment = { enabled: true, years: "5", futureRate: "3.1", permitDate: "", elect2020: false, optOut2023: false };
    render(<GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate={DEATH} installment={installment} />);
    expect(screen.getByTestId("installment-deferral-ineligible").textContent).toContain("2천만원 이하라 연부연납 대상이 아닙니다");
    const ids = (installmentEnabled: boolean) =>
      buildGiftAvailablePrintIds({
        result: r, estateItems: [], priorGifts: [], transferTaxResults: [], stockTransferTaxResults: [], installmentEnabled,
      });
    expect(ids(true).has("installment")).toBe(true);
    expect(ids(false).has("installment")).toBe(false);
    cleanup();
    render(<GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate={DEATH} />);
    expect(screen.queryByTestId("installment-deferral-ineligible")).toBeNull();
  });
});

describe("N-76 · 분납 희망액 0은 0", () => {
  it("엔진: 0 → 0 · 미입력 → 최대 분납액", () => {
    const zero = calcInstallmentSplit({ payableTax: 50_000_000, applyInstallmentSplit: true, requestedSplitAmount: 0 });
    expect(zero.splitAmount).toBe(0);
    expect(zero.firstPayment).toBe(50_000_000);
    expect(calcInstallmentSplit({ payableTax: 50_000_000, applyInstallmentSplit: true }).splitAmount).toBe(25_000_000);
  });

  it("상속 화면: 희망액 「0」이면 2차 0 · ㊹ 빈칸 · ㊺ = ㊶", () => {
    const r = runInheritance(3_000_000_000);
    expect(inheritanceSplitPaymentFilingAmount(r.finalTax, { ...SLICE, splitPaymentAmount: "0" })).toBe(0);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={estate(3_000_000_000)}
        deathDate={DEATH} splitPaymentEnabled splitPaymentAmount="0"
      />,
    );
    expect(amountOf("split-payment-second")).toBe(0);
    expect(cell("㊹")).toBe(0);
    expect(cell("㊺")).toBe(cell("㊶"));
  });

  it("증여: 별지10호 (52) 0 · 명의신탁 병존의 두 카드도 0", () => {
    const form = { ...INITIAL_FORM, giftDate: DEATH, splitPaymentEnabled: true, splitPaymentAmount: "0" };
    expect(buildGiftTaxInput(form).requestedSplitAmount).toBe(0);
    const r = calcGiftTax({
      giftDate: DEATH, donorRelation: "lineal_descendant", donor: "father",
      giftItems: [
        { id: "n", category: "other", name: "n", marketValue: 500_000_000 },
        {
          id: "t", category: "other", name: "t", marketValue: 300_000_000,
          isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust",
        },
      ],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
      applyInstallmentSplit: true, requestedSplitAmount: 0,
    } as GiftTaxInput);
    expect(r.cashDeferred ?? 0).toBe(0);
    render(
      <GiftTaxResultView result={wire(r)} onReset={() => {}} onBack={() => {}} giftDate={DEATH} splitPaymentEnabled splitPaymentAmount="0" />,
    );
    expect(amountOf("split-payment-second-donee")).toBe(0);
    expect(amountOf("split-payment-second-nominee")).toBe(0);
  });
});
