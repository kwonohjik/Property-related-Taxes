/**
 * @vitest-environment jsdom
 *
 * 단기재상속 1차 상속 여러 건 — ⑤ 입력(추가·입력·삭제)과 ⑦ 결과 카드(N-25, 사용자 결정 2026-12-29)
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { ShortTermReinheritSection } from "@/components/calc/inheritance/ShortTermReinheritSection";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

afterEach(cleanup);

let cur: FormState;
function Rig() {
  const [form, setForm] = useState<FormState>({ ...INITIAL_FORM, deathDate: "2024-09-10", shortTermReinheritPriorDeathDate: "2020-11-02" });
  return (
    <ShortTermReinheritSection
      form={form}
      set={(p) => {
        const next = { ...form, ...p };
        cur = next;
        setForm(next);
      }}
    />
  );
}

describe("⑤ 1차 상속 추가", () => {
  it("추가 → 둘째 건에 입력 → 첫 건 값은 그대로 → 삭제", () => {
    render(<Rig />);
    expect(screen.queryByText(/^1차 상속 ①$/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ 1차 상속 추가" }));
    expect(screen.getByText("1차 상속 ①")).toBeTruthy();
    const second = screen.getByRole("group", { name: "1차 상속 ②" });
    fireEvent.change(within(second).getByLabelText("연도"), { target: { value: "2024" } });
    fireEvent.change(within(second).getByLabelText("월"), { target: { value: "01" } });
    fireEvent.change(within(second).getByLabelText("일"), { target: { value: "15" } });
    fireEvent.change(within(second).getByLabelText("전의 상속세 산출세액"), { target: { value: "200,000,000" } });
    fireEvent.click(within(second).getByRole("button", { name: "+ 재상속 재산 추가" }));
    expect(cur.shortTermReinheritExtraPriors).toEqual([
      { priorDeathDate: "2024-01-15", taxPaid: "200000000", priorEstateValue: "", priorTaxEquivalent: "", priorTaxableValue: "", assets: [{ name: "", value: "" }] },
    ]);
    expect(cur.shortTermReinheritPriorDeathDate).toBe("2020-11-02");
    expect(cur.shortTermReinheritTaxPaid).toBe("");
    expect(cur.shortTermReinheritAssets).toEqual([]);
    fireEvent.click(within(second).getByRole("button", { name: "이 1차 상속 삭제" }));
    expect(cur.shortTermReinheritExtraPriors).toEqual([]);
  });
});

describe("⑤ 첫 건 삭제", () => {
  it("다음 건이 첫 칸으로 올라온다 — 날짜·세액 칸에도 보인다", () => {
    render(<Rig />);
    fireEvent.click(screen.getByRole("button", { name: "+ 1차 상속 추가" }));
    const second = screen.getByRole("group", { name: "1차 상속 ②" });
    fireEvent.change(within(second).getByLabelText("연도"), { target: { value: "2024" } });
    fireEvent.change(within(second).getByLabelText("월"), { target: { value: "01" } });
    fireEvent.change(within(second).getByLabelText("일"), { target: { value: "15" } });
    fireEvent.change(within(second).getByLabelText("전의 상속세 산출세액"), { target: { value: "200,000,000" } });
    const firstDelete = screen.getAllByRole("button", { name: "이 1차 상속 삭제" })[0];
    expect(second.contains(firstDelete)).toBe(false);
    fireEvent.click(firstDelete);
    expect(cur.shortTermReinheritPriorDeathDate).toBe("2024-01-15");
    expect(cur.shortTermReinheritTaxPaid).toBe("200000000");
    expect(cur.shortTermReinheritExtraPriors).toEqual([]);
    expect((screen.getByLabelText("연도") as HTMLInputElement).value).toBe("2024");
    expect(screen.queryByRole("button", { name: "이 1차 상속 삭제" })).toBeNull();
  });
});

describe("⑦ 결과 카드", () => {
  it("건별 구간·표와 합계를 보인다", () => {
    const credit = calcInheritanceTaxCredits({
      creditInput: {
        isFiledOnTime: false,
        shortTermReinheritPriorDeathDate: "2020-11-02",
        shortTermReinheritTaxPaid: 60_000_000,
        shortTermReinheritExtraPriors: [{ priorDeathDate: "2024-01-15", taxPaid: 200_000_000 }],
      },
      computedTax: 1_000_000_000,
      generationSkipSurcharge: 0,
      taxableEstateValue: 4_000_000_000,
      deathDate: "2024-09-10",
    });
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_000_000_000} />);
    fireEvent.click(screen.getByRole("button", { name: /단기재상속.*산출근거 펼치기/ }));
    const text = container.textContent ?? "";
    expect(text).toContain("1차 상속마다 계산해 더함");
    expect(text).toContain("1차 상속 ① (2020-11-02 상속개시)");
    expect(text).toContain("1차 상속 ② (2024-01-15 상속개시)");
    expect(text).toContain("공제율 70%");
    expect(text).toContain("공제율 100%");
    expect(text).toContain("1차 상속 2건 합계 242,000,000");
    expect(text).toContain("≥ 공제액 → 전액 공제");
  });
});
