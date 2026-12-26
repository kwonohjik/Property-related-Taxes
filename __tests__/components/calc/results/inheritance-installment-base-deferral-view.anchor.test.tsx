/**
 * Anchor — 상속 결과 화면의 분납·연부연납·물납 카드와 인쇄 게이트가 «결정세액 − §74 징수유예» 기준을 쓴다
 * (RO2612 확인 필요 5 · 2026-12-09). 계산 근거는 `__tests__/calc/inheritance-installment-base-deferral.anchor.test.ts`.
 *
 * - 분납 카드 1차 납부 = 기준 − ㊹ + 가산세 (가산세가 징수유예만큼 부풀지 않는다 — totalPayableWithPenalty 함정)
 * - 가산세 0이면 엔진이 totalPayableWithPenalty 키를 싣지 않는다 → 「NaN」 렌더 금지
 * - 100% 문화유산이면 분납·연부연납 카드가 없고 인쇄 선택 목록(split-payment·installment-guide)에도 없다 — 연부연납 미신청일 때.
 *   연부연납 신청 ON이면 부적격 사유 카드가 그려지므로 installment-guide를 등록한다(RO2612 별건 4 — 카드 렌더와 같은 술어)
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { renderHook } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2026-06-01";
const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true }] as Heir[];
const land = (id: string, amt: number, type?: EstateItem["culturalHeritageType"]) =>
  ({
    id, category: "real_estate_land", name: id, marketValue: amt, heirAllocations: [{ heirId: "c1", amount: amt }],
    ...(type ? { culturalHeritageType: type } : {}),
  }) as EstateItem;
const A_ITEMS = [land("h", 2_000_000_000, "designated")];
const B_ITEMS = [land("g", 1_000_000_000), land("h", 1_000_000_000, "designated")];

function run(items: EstateItem[], fp?: InheritanceTaxInput["filingPenalty"]): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: DEATH },
    creditInput: { isFiledOnTime: fp ? fp.filingStatus === "on_time" : true }, ...(fp ? { filingPenalty: fp } : {}),
  } as InheritanceTaxInput);
}
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const amountOf = (testId: string) => parseAmount(screen.getByTestId(testId).textContent ?? "");
const derivedArgs = (result: InheritanceTaxResult, items: EstateItem[]) => ({
  result, heirs: HEIRS, estateItems: items, deathDate: DEATH, decedentType: "resident" as const,
  installmentEnabled: false, paymentInKindEnabled: false, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "", paymentInKindApplicationDate: "", lateFilingDate: "", isUnfiled: false,
});

describe("B 50% 문화유산 — 분납 카드", () => {
  it("가산세 없음: 2차 105,948,797 = ㊹ · 1차 105,948,797 · NaN 없음 · 라벨에 징수유예", () => {
    const r = run(B_ITEMS);
    expect(r.totalPayableWithPenalty).toBeUndefined();
    const { container } = render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    expect(amountOf("split-payment-second")).toBe(105_948_797);
    expect(amountOf("split-payment-first")).toBe(105_948_797);
    expect(screen.getByTestId("ff9-㊹").textContent).toContain(formatKRW(105_948_797));
    expect(screen.getByTestId("split-payment-card").textContent).toContain("납부할 세액 (결정세액 − 문화유산 징수유예)");
    expect(screen.getByTestId("split-payment-base-notice").textContent).toContain("상증법 §70①1호");
    expect(container.textContent).not.toContain("NaN");
  });

  it("무신고 가산세: 가산세 = ㊴ 43,690,225 (징수유예만큼 부풀지 않음) · 1차 = 기준 − ㊹ + 가산세", () => {
    const r = run(B_ITEMS, { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"]);
    const base = r.finalTax - (r.culturalHeritageDeferredTax ?? 0);
    expect(base).toBe(218_451_128);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    const second = amountOf("split-payment-second");
    expect(second).toBe(109_225_564);
    expect(amountOf("split-payment-penalty")).toBe(43_690_225);
    expect(amountOf("split-payment-first")).toBe(base - second + 43_690_225);
    expect(screen.getByTestId("ff9-㊹").textContent).toContain(formatKRW(second));
  });

  it("물납 카드 요건2·3 표시 금액 = 납부할 세액 211,897,594 + 징수유예 고지", () => {
    const r = run(B_ITEMS);
    const { container } = render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
        paymentInKindEnabled
      />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain(`${formatKRW(211_897_594)} (요건2 §73①2호)`);
    expect(text).not.toContain(`${formatKRW(431_446_466)} (요건2 §73①2호)`);
    expect(screen.getByTestId("payment-in-kind-deferral-notice").textContent).toContain("확인 필요");
  });

  it("연부연납 안내 카드 문구도 같은 기준(결정세액 − 문화유산 징수유예)", () => {
    const r = run(B_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
      />,
    );
    expect(screen.getByTestId("installment-schedule-guide").textContent).toContain("납부세액(결정세액 − 문화유산 징수유예) 2천만원 초과");
    expect(screen.getByTestId("installment-deferral-notice").textContent).toContain("확인 필요");
  });
});

describe("징수유예 없음 — 분납 카드 종전 문구 유지(증여와 같은 기본값)", () => {
  it("라벨 「납부할 세액 (결정세액)」 · 고지 없음", () => {
    const r = run([land("g", 2_000_000_000)]);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={[land("g", 2_000_000_000)]} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    expect(screen.getByTestId("split-payment-card").textContent).toContain("납부할 세액 (결정세액)");
    expect(screen.queryByTestId("split-payment-base-notice")).toBeNull();
    expect(screen.queryByTestId("installment-deferral-notice")).toBeNull();
    expect(amountOf("split-payment-second")).toBe(212_430_000);
  });
});

describe("A 100% 문화유산 — 카드와 인쇄 게이트가 같은 기준(둘 다 없음)", () => {
  it("분납·연부연납 카드 없음 · 인쇄 선택 목록에 split-payment·installment-guide 없음", () => {
    const r = run(A_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={A_ITEMS} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    expect(screen.queryByTestId("split-payment-card")).toBeNull();
    expect(screen.queryByTestId("installment-schedule-guide")).toBeNull();
    expect(screen.queryByTestId("installment-deferral-ineligible")).toBeNull();
    const { result } = renderHook(() => useInheritanceResultDerived(derivedArgs(r, A_ITEMS)));
    expect(result.current.availablePrintIds.has("split-payment")).toBe(false);
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(false);
  });

  it("짝: B는 두 인쇄 ID 모두 등록", () => {
    const r = run(B_ITEMS);
    const { result } = renderHook(() => useInheritanceResultDerived(derivedArgs(r, B_ITEMS)));
    expect(result.current.availablePrintIds.has("split-payment")).toBe(true);
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(true);
  });
});

// ── 리뷰 반영(2026-12-09): 결과뷰·인쇄 게이트·카드 배선을 화면 수준에서 고정 ─────────────────────────
const cash = (id: string, amt: number) =>
  ({ id, category: "financial", name: id, marketValue: amt, heirAllocations: [{ heirId: "c1", amount: amt }] }) as EstateItem;
const D_ITEMS = [...B_ITEMS, cash("f", 100_000_000)];
const PIK = { paymentInKindEnabled: true, paymentInKindIneligibleAmount: "", paymentInKindLaterIneligibleAmount: "", paymentInKindRequestedAmount: "" };

describe("D 물납 + 분납 — §70①6호 ㊸을 분납 기준에서 뺀다(결과뷰 splitBaseOpts·인쇄 게이트 배선)", () => {
  it("ff9-㊸ 142,342,578 · ㊹ = 분납 2차 = 50,000,000 · ㊸ + ㊹ ≤ ㊶ · 물납 카드 허용한도 = ㊸", () => {
    const r = run(D_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={D_ITEMS} deathDate={DEATH}
        paymentInKindEnabled splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    expect(screen.getByTestId("ff9-㊸").textContent).toContain(formatKRW(142_342_578));
    expect(amountOf("split-payment-second")).toBe(50_000_000);
    expect(screen.getByTestId("ff9-㊹").textContent).toContain(formatKRW(50_000_000));
    expect(142_342_578 + 50_000_000).toBeLessThanOrEqual(r.finalTax - (r.culturalHeritageDeferredTax ?? 0));
    expect(amountOf("payment-in-kind-allowed-limit")).toBe(142_342_578);
    expect(screen.getByTestId("split-payment-card").textContent).toContain("결정세액 − 문화유산 징수유예 − 물납 신청액");
  });

  it("인쇄 게이트: B + 물납이면 납부할 세액 − ㊸ = 0 → split-payment 미등록 · D + 물납은 등록 (짝)", () => {
    const rb = run(B_ITEMS);
    const hb = renderHook(() => useInheritanceResultDerived({ ...derivedArgs(rb, B_ITEMS), ...PIK }));
    expect(hb.result.current.paymentInKindFilingAmount).toBe(211_897_594);
    expect(hb.result.current.availablePrintIds.has("split-payment")).toBe(false);
    const rd = run(D_ITEMS);
    const hd = renderHook(() => useInheritanceResultDerived({ ...derivedArgs(rd, D_ITEMS), ...PIK }));
    expect(hd.result.current.availablePrintIds.has("split-payment")).toBe(true);
  });
});

describe("B 물납 카드 — 허용한도 = 별지9호 ㊸ = 211,897,594 (카드 판정과 ㊸이 같은 기준)", () => {
  it("허용한도 211,897,594 (결정세액 기준 431,446,466 아님)", () => {
    const r = run(B_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
        paymentInKindEnabled
      />,
    );
    expect(amountOf("payment-in-kind-allowed-limit")).toBe(211_897_594);
    expect(screen.getByTestId("ff9-㊸").textContent).toContain(formatKRW(211_897_594));
  });
});

describe("연부연납 ON — 일정표 대상 = 납부세액(결정세액 − 징수유예)", () => {
  it("B: 연부연납 대상 211,897,594 · 징수유예 고지", () => {
    const r = run(B_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
        installmentEnabled installmentYears="10"
      />,
    );
    expect(screen.getByTestId("installment-schedule-card").textContent).toContain("연부연납 대상 (납부세액(결정세액 − 문화유산 징수유예))");
    expect(amountOf("installment-target-amount")).toBe(211_897_594);
    expect(screen.getByTestId("installment-deferral-notice").textContent).toContain("확인 필요");
  });

  it("A 100% 문화유산: 카드 대신 「대상이 아닙니다」 사유 표시(분납 카드도 숨겨져 아무 것도 안 보이던 경우)", () => {
    const r = run(A_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={A_ITEMS} deathDate={DEATH}
        installmentEnabled installmentYears="10"
      />,
    );
    expect(screen.queryByTestId("installment-schedule-card")).toBeNull();
    expect(screen.getByTestId("installment-deferral-ineligible").textContent).toContain("2천만원 이하라 연부연납 대상이 아닙니다");
  });

  it("짝: 징수유예 없는 2천만원 이하도 신청 ON이면 사유를 적는다(N-72) — 징수유예 고지는 없음", () => {
    const small = [land("g", 600_000_000)];
    const r = run(small);
    expect(r.finalTax).toBeLessThanOrEqual(20_000_000);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={small} deathDate={DEATH}
        installmentEnabled installmentYears="10"
      />,
    );
    expect(screen.getByTestId("installment-deferral-ineligible").textContent).toContain("2천만원 이하라 연부연납 대상이 아닙니다");
    expect(screen.queryByTestId("installment-deferral-notice")).toBeNull();
  });
});

describe("신고불성실가산세 기준 징수유예 차감 — 확인 필요 고지가 화면(징수유예 카드)에 보인다 (사용자 결정 5-1 B)", () => {
  it("B 무신고: cultural-deferral-notices에 가산세 기준 고지 · 확인 필요", () => {
    const r = run(B_ITEMS, { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"]);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={B_ITEMS} deathDate={DEATH}
      />,
    );
    const t = screen.getByTestId("cultural-deferral-notices").textContent ?? "";
    expect(t).toContain("신고불성실가산세 기준 금액에서 문화유산 등 징수유예세액");
    expect(t).toContain("확인 필요");
  });

  it("짝: B 기한 내 정상 신고는 가산세 고지 없음", () => {
    const r = run(B_ITEMS);
    expect(r.culturalHeritageDeferralDetail?.notices ?? []).not.toEqual(
      expect.arrayContaining([expect.stringContaining("신고불성실가산세 기준 금액")]),
    );
  });
});

// ── RO2612 별건 4(2026-12-09): 연부연납 부적격 사유 카드도 인쇄 선택 목록에 등록 ─────────────────────────
// 등록 술어 = InstallmentScheduleCard 렌더 술어(inheritanceInstallmentCardShown) — 적격이거나 신청 ON(N-72).
const derivedOn = (r: InheritanceTaxResult, items: EstateItem[]) => ({ ...derivedArgs(r, items), installmentEnabled: true });

describe("연부연납 ON — installment-guide 등록 = 카드가 그려질 때", () => {
  it("A 100% 문화유산 + ON: 부적격 사유 카드가 그려지므로 등록", () => {
    const r = run(A_ITEMS);
    const { result } = renderHook(() => useInheritanceResultDerived(derivedOn(r, A_ITEMS)));
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(true);
  });

  it("짝: B(적격) + ON 등록", () => {
    const r = run(B_ITEMS);
    const { result } = renderHook(() => useInheritanceResultDerived(derivedOn(r, B_ITEMS)));
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(true);
  });

  it("짝: 징수유예 없는 2천만원 이하 + ON도 사유 카드가 있으므로 등록(N-72)", () => {
    const small = [land("g", 600_000_000)];
    const r = run(small);
    expect(r.finalTax).toBeLessThanOrEqual(20_000_000);
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);
    const { result } = renderHook(() => useInheritanceResultDerived(derivedOn(r, small)));
    expect(result.current.availablePrintIds.has("installment-guide")).toBe(true);
  });

  it("결과뷰 배선: A + ON이면 패널에 「연부연납 안내」가 있고 「전체 선택」 뒤 부적격 사유 카드가 인쇄된다", () => {
    const r = run(A_ITEMS);
    render(
      <InheritanceTaxResultView
        result={wire(r)} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={A_ITEMS} deathDate={DEATH}
        installmentEnabled installmentYears="10"
      />,
    );
    const panel = screen.getByTestId("print-selection-panel");
    expect(panel.textContent).toContain("연부연납 안내");
    fireEvent.click(screen.getByText("전체 선택"));
    const wrap = screen.getByTestId("installment-deferral-ineligible").closest("[data-print-id]");
    expect(wrap?.getAttribute("data-print-id")).toBe("installment-guide");
    expect(wrap?.getAttribute("class") ?? "").not.toContain("print:hidden");
  });
});
