/**
 * Anchor — 상속 결과 화면의 분납·연부연납·물납 카드와 인쇄 게이트가 «결정세액 − §74 징수유예» 기준을 쓴다
 * (RO2612 확인 필요 5 · 2026-12-09). 계산 근거는 `__tests__/calc/inheritance-installment-base-deferral.anchor.test.ts`.
 *
 * - 분납 카드 1차 납부 = 기준 − ㊹ + 가산세 (가산세가 징수유예만큼 부풀지 않는다 — totalPayableWithPenalty 함정)
 * - 가산세 0이면 엔진이 totalPayableWithPenalty 키를 싣지 않는다 → 「NaN」 렌더 금지
 * - 100% 문화유산이면 분납·연부연납 카드가 없고 인쇄 선택 목록(split-payment·installment-guide)에도 없다
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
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
  installmentEnabled: false, paymentInKindEnabled: false, paymentInKindIneligibleAmount: "", paymentInKindRequestedAmount: "",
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
