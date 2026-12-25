/**
 * 증여세 4단계 「과소신고」 — 신고한 과세표준·신고서에 합산하지 않은 앞 증여 입력과 결과 산식 (상증법 §69②)
 */
import { useEffect } from "react";
import { useState } from "react";
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CASH = [{ id: "g", category: "cash", name: "현금", marketValue: 1_000_000_000 }] as FormState["giftItems"];
const prior = (over: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate: "2020-05-01", donor: "father", isHeir: true, giftAmount: 400_000_000, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0, ...over }) as PriorGift;
const latest = { form: INITIAL_FORM };
function Harness({ initial }: { initial: Partial<FormState> }) {
  const [form, setForm] = useState<FormState>({ ...INITIAL_FORM, giftDate: "2024-03-15", giftItems: CASH, ...initial });
  useEffect(() => {
    latest.form = form;
  }, [form]);
  return <GiftCreditChecklist form={form} set={(d) => setForm((p) => ({ ...p, ...d }))} />;
}
const underSwitch = () => screen.getByRole("switch", { name: /과소신고/ });

describe("과소신고 입력", () => {
  it("GF-1 꺼져 있으면 칸이 없고, 켜면 「신고한 과세표준」이 「당초 신고세액」보다 먼저 나온다", () => {
    render(<Harness initial={{}} />);
    expect(screen.queryByTestId("gift-reported-tax-base")).toBeNull();
    fireEvent.click(underSwitch());
    const base = screen.getByTestId("gift-reported-tax-base");
    expect(base.compareDocumentPosition(screen.getByRole("textbox", { name: "당초 신고세액" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(base, { target: { value: "550000000" } });
    expect(latest.form.reportedTaxBase!.replace(/,/g, "")).toBe("550000000");
  });

  it("GF-2 합산되는 앞 증여만 묻는다 — 일부만 켜면 기납부세액 칸, 모두 켜면 그 칸이 사라진다", () => {
    render(<Harness initial={{ isUnderReported: true, priorGifts: [prior({ giftDate: "2010-01-01" }), prior({ donor: "sibling" }), prior({}), prior({ giftDate: "2022-05-01" })] }} />);
    expect(screen.queryByTestId("gift-omitted-prior-0")).toBeNull(); // 10년 밖
    expect(screen.queryByTestId("gift-omitted-prior-1")).toBeNull(); // 다른 증여자
    expect(screen.queryByTestId("gift-reported-prior-credit")).toBeNull();
    const row = screen.getByTestId("gift-omitted-prior-2");
    expect(row.textContent).toContain("2020-05-01 · 400,000,000원");
    fireEvent.click(within(row).getByRole("switch"));
    expect(latest.form.priorGifts.map((g) => g.filedGiftTaxBase)).toEqual([undefined, undefined, 0, undefined]);
    fireEvent.change(screen.getByTestId("gift-reported-prior-credit"), { target: { value: "100" } });
    expect(latest.form.reportedPriorTaxCredit).toBe("100");
    fireEvent.click(within(screen.getByTestId("gift-omitted-prior-3")).getByRole("switch"));
    expect(screen.queryByTestId("gift-reported-prior-credit")).toBeNull();
    fireEvent.click(within(screen.getByTestId("gift-omitted-prior-2")).getByRole("switch"));
    expect(latest.form.priorGifts[2].filedGiftTaxBase).toBeUndefined();
  });

  it("GF-3 과소신고를 끄거나 신고 상태를 바꾸면 신고분 입력을 비운다", () => {
    const filled = { isUnderReported: true, reportedTaxBase: "100", reportedPriorTaxCredit: "5" };
    render(<Harness initial={filled} />);
    fireEvent.click(underSwitch());
    expect([latest.form.reportedTaxBase, latest.form.reportedPriorTaxCredit]).toEqual(["", ""]);
    cleanup();
    render(<Harness initial={filled} />);
    fireEvent.click(screen.getByText("무신고"));
    expect([latest.form.isUnderReported, latest.form.reportedTaxBase, latest.form.reportedPriorTaxCredit]).toEqual([false, "", ""]);
  });

  it("GF-4 합산배제분만 있으면 앞 증여를 묻지 않고, 호가 둘 이상이면 칸 대신 나눠 계산하라는 안내 · 특례를 고르면 특례 신청분을 빼라는 안내", () => {
    const excluded = { ...CASH[0], isAggregationExcludedGift: true };
    render(<Harness initial={{ isUnderReported: true, giftItems: [excluded], priorGifts: [prior()] }} />);
    expect(screen.getByTestId("gift-reported-tax-base")).toBeTruthy();
    expect(screen.queryByTestId("gift-omitted-prior-0")).toBeNull();
    cleanup();
    render(<Harness initial={{ isUnderReported: true, giftItems: [excluded, { ...excluded, id: "p", aggregationExcludedClass: "deemed_profit" }] }} />);
    expect(screen.queryByTestId("gift-reported-tax-base")).toBeNull();
    expect(screen.getByTestId("gift-reported-class-issue").textContent).toContain("서식(신고)별로 나눠 계산하세요");
    cleanup();
    render(<Harness initial={{ isUnderReported: true, specialTreatment: "family_business" }} />);
    expect(screen.getByTestId("gift-reported-special-hint").textContent).toContain("특례로 신청한 금액은 신고한 과세표준에 넣지 않습니다 (조심 2025서3928");
  });
});

describe("결과 산식", () => {
  const open = (over: Partial<FormState>) => {
    const f = { ...INITIAL_FORM, giftDate: "2024-03-15", donor: "father", giftItems: CASH, isUnderReported: true, originalFiledTax: "0", ...over } as FormState;
    const r = calcGiftTax(buildGiftTaxInput(f));
    const { container } = render(
      <TaxCreditBreakdownCard credit={r.creditDetail} taxBeforeCredit={r.computedTax} computedTax={r.computedTax} priorGiftCreditDetail={r.priorGiftCreditDetail} farmlandReduction={0} />,
    );
    container.querySelectorAll("button").forEach((b) => fireEvent.click(b));
    return screen.getByTestId("filing-credit-reported-formula").textContent!;
  };

  it("GF-5 비율·금액과 「원 미만은 버립니다」 — 상속인 문구는 없다", () => {
    const text = open({ reportedTaxBase: "550000000" });
    for (const t of ["225,000,000", "550,000,000", "950,000,000", "130,263,157", "3,907,894", "원 미만은 버립니다"]) expect(text).toContain(t);
    expect(text).not.toContain("상속인");
  });

  it("GF-6 세대생략 + 합산한 앞 증여 — 할증을 빼기 전 금액에서 시작해 할증·기납부세액을 뺀다", () => {
    const text = open({
      donor: "grandparent", reportedTaxBase: "90000000", giftItems: [{ ...CASH[0], marketValue: 40_000_000 }],
      priorGifts: [prior({ donor: "grandparent", sameDonorAsCurrent: true, giftAmount: 100_000_000, giftTaxBase: 50_000_000, computedTax: 5_000_000, additionalGenerationSkipSurcharge: 1_500_000 })],
    });
    for (const t of ["앞 증여 할증을 빼기 전", "11,700,000", "앞 증여의 할증과세액 1,500,000", "앞 증여의 기납부세액공제 5,000,000", "5,200,000", "156,000"]) expect(text).toContain(t);
  });

  it("GF-7 합산하지 않은 앞 증여는 빼지 않는다고 적는다", () => {
    const text = open({ giftItems: [{ ...CASH[0], marketValue: 600_000_000 }], reportedTaxBase: "600000000", priorGifts: [prior({ filedGiftTaxBase: 0 })] });
    expect(text).toContain("합산하지 않은 앞 증여의 기납부세액공제와 할증과세액은 여기서 빼지 않습니다(확인 필요)");
    expect(text).toContain("4,263,157");
  });
});
