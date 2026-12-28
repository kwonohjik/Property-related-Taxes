/**
 * @vitest-environment jsdom
 *
 * 구 §30③ 화면 anchor
 * | # | 지점 | 주장 |
 * |---|---|---|
 * | W-1 | ⑤ | 상속개시일 2003.1.1.~2019.12.31.일 때만 「전의 상속세 상당액」 칸이 보인다 |
 * | C-1 | ⑦ | 결과 산식에 차감식(합계 − 상당액 = 차감 후)과 「확인 필요」가 나온다 · 2020 이후엔 없다 |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ShortTermReinheritSection } from "@/components/calc/inheritance/ShortTermReinheritSection";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

afterEach(cleanup);

const form = (deathDate: string): FormState => ({
  ...INITIAL_FORM,
  deathDate,
  shortTermReinheritPriorDeathDate: "2010-06-01",
});

describe("W-1 입력 칸", () => {
  it("2019.12.31. 상속개시 → 칸 보임", () => {
    render(<ShortTermReinheritSection form={form("2019-12-31")} set={() => {}} />);
    expect(screen.getAllByText("전의 상속세 상당액").length).toBeGreaterThan(0);
  });
  it("2020.1.1. 상속개시 → 칸 없음", () => {
    render(<ShortTermReinheritSection form={form("2020-01-01")} set={() => {}} />);
    expect(screen.queryByText("전의 상속세 상당액")).toBeNull();
  });
});

describe("N-21 전부 재상속 안내", () => {
  it("2020.1.1. 이후 개시분 입력 화면에만 보인다 — 그 전은 전의 상속재산가액이 필수다", () => {
    const { rerender } = render(<ShortTermReinheritSection form={form("2024-09-10")} set={() => {}} />);
    expect(screen.getByTestId("reinherit-whole-note").textContent).toContain("모두 비워 두면");
    rerender(<ShortTermReinheritSection form={form("2019-12-31")} set={() => {}} />);
    expect(screen.queryByTestId("reinherit-whole-note")).toBeNull();
  });

  it("결과 카드 — 재산가액 자리에 「미입력(전부 재상속)」을 적고 산출세액을 적지 않는다(옛 저장 결과 포함)", () => {
    const now = calcInheritanceTaxCredits({
      creditInput: { isFiledOnTime: false, shortTermReinheritPriorDeathDate: "2021-03-05", shortTermReinheritTaxPaid: 300_000_000 },
      computedTax: 10_000_000_000, generationSkipSurcharge: 0, taxableEstateValue: 50_000_000_000, deathDate: "2024-09-10",
    });
    const d = now.shortTermReinheritDetail!;
    const old = { ...now, shortTermReinheritDetail: { ...d, perAsset: d.perAsset.map((p) => ({ ...p, priorValue: 300_000_000 })) } };
    for (const c of [now, old]) {
      const { container } = render(<TaxCreditBreakdownCard credit={c} taxBeforeCredit={10_000_000_000} />);
      fireEvent.click(screen.getByRole("button", { name: /단기재상속.*산출근거 펼치기/ }));
      expect(container.textContent).toContain("전의 상속재산가액 미입력(전부 재상속)");
      const row = [...container.querySelectorAll("td")].find((td) => td.textContent === "재상속재산(전부)")!.parentElement!;
      expect([...row.children].map((td) => td.textContent)).toEqual(["재상속재산(전부)", "미입력(전부 재상속)", "300,000,000", "210,000,000"]);
      cleanup();
    }
  });
});

function credit(deathDate: string) {
  return calcInheritanceTaxCredits({
    creditInput: {
      isFiledOnTime: false,
      shortTermReinheritPriorDeathDate: "2015-01-01",
      shortTermReinheritTaxPaid: 1_290_000_000,
      shortTermReinheritPriorEstateValue: 5_000_000_000,
      shortTermReinheritAssets: [{ name: "재산", priorValue: 5_000_000_000 }],
      shortTermReinheritPriorTaxEquivalent: 1_290_000_000,
    },
    computedTax: 10_000_000_000,
    generationSkipSurcharge: 0,
    taxableEstateValue: 50_000_000_000,
    deathDate,
  });
}

describe("C-1 결과 산식", () => {
  it("2015 상속개시 → 차감식·상당액 정의(조심2015중3571) 표시", () => {
    const { container } = render(
      <TaxCreditBreakdownCard credit={credit("2015-06-01")} taxBeforeCredit={10_000_000_000} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /단기재상속.*산출근거 펼치기/ }));
    const text = container.textContent ?? "";
    expect(text).toContain("전의 상속세 상당액");
    expect(text).toContain("3,710,000,000");
    expect(text).toContain("구 §30③");
    expect(text).toContain("실제 부담한 상속세");
    expect(text).toContain("조심2015중3571");
    expect(text).not.toContain("확인 필요");
  });
  it("2020 상속개시 → 차감식 없음", () => {
    const { container } = render(
      <TaxCreditBreakdownCard credit={credit("2020-06-01")} taxBeforeCredit={10_000_000_000} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /단기재상속.*산출근거 펼치기/ }));
    expect(container.textContent ?? "").toContain("재상속분 재산가액");
    expect(container.textContent ?? "").not.toContain("구 §30③");
  });
});
