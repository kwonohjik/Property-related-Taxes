/**
 * §30②1호 두 단계 산식 표시 — 「전의 상속세 과세가액」을 넣으면 교재 형태로 보이고, 공제액은 그대로다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildSection30Formula } from "@/components/calc/Section30Formula";
import { calcLimitedShortTermReinheritCredit } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { shortTermReinheritExtraPriorsInput } from "@/lib/calc/short-term-reinherit-input";
import type { TaxCreditResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const run = (taxable?: number) =>
  calcLimitedShortTermReinheritCredit({
    creditInput: {
      isFiledOnTime: false,
      shortTermReinheritPriorDeathDate: "2021-05-04",
      shortTermReinheritTaxPaid: 320_000_000,
      shortTermReinheritPriorEstateValue: 3_100_000_000,
      shortTermReinheritPriorTaxableValue: taxable,
      shortTermReinheritAssets: [
        { name: "토지", priorValue: 900_000_000 },
        { name: "건물", priorValue: 300_000_000 },
      ],
    },
    deathDate: "2026-06-08",
    computedTax: 200_000_000,
    giftTaxCredit: 0,
    foreignTaxCredit: 0,
    remainingTax: 200_000_000,
  });

const credit = { giftTaxCredit: 0, specialTreatmentCredit: 0, foreignTaxCredit: 0 } as TaxCreditResult;

describe("§30 두 단계 산식", () => {
  afterEach(cleanup);

  it("과세가액은 공제액을 바꾸지 않는다", () => {
    expect(run().credit).toBe(61_935_482);
    expect(run(2_700_000_000).credit).toBe(61_935_482);
  });

  it("과세가액을 넣으면 상당액과 두 번째 식을 보인다", () => {
    const r = run(2_700_000_000);
    render(<>{buildSection30Formula(r.detail, r.breakdown, credit)}</>);
    const text = screen.getByTestId("reinherit-two-step").textContent;
    expect(text).toContain("783,870,967");
    expect(text).toContain("261,290,322");
    expect(text).toContain("50% = 46,451,612");
    expect(text).toContain("50% = 15,483,870");
  });

  it("비우면 종전 산식만 보인다", () => {
    const r = run();
    render(<>{buildSection30Formula(r.detail, r.breakdown, credit)}</>);
    expect(screen.queryByTestId("reinherit-two-step")).toBeNull();
  });

  it("추가 건의 과세가액도 보낸다 (옛 이력은 값이 없다)", () => {
    const row = { priorDeathDate: "2024-01-15", taxPaid: "1", priorEstateValue: "", priorTaxEquivalent: "", assets: [] };
    expect(shortTermReinheritExtraPriorsInput([{ ...row, priorTaxableValue: "2,700" }], "2026-06-08")?.[0].priorTaxableValue).toBe(2700);
    expect(shortTermReinheritExtraPriorsInput([row], "2026-06-08")?.[0].priorTaxableValue).toBeUndefined();
  });
});
