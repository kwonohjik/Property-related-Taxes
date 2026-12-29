/**
 * @vitest-environment jsdom
 *
 * 세액공제 카드 §29 한도·§30 상한 문구 anchor — 세대생략 할증 제외 기준(RO2612 확인 필요 3 · 사용자 결정 A)
 * | # | 주장 |
 * |---|---|
 * | K1 | 할증이 있고 §26 기준으로 계산한 §29 한도식에 「(세대생략 할증 제외)」가 붙는다 |
 * | K2 | 옛 이력(한도식 산출세액 = 할증 포함 합계)에는 「할증 제외」 문구가 붙지 않는다 |
 * | K3 | §30이 상한 0으로 잘려도 행과 사유(§30③ 한도 = 산출세액 − 증여세액공제 − 외국납부세액공제 = 0)를 보인다 |
 * | K4 | 옛 이력 §30 echo(computedTax 없음)는 종전 문구를 쓴다 |
 * | K5 | 2019.12.31. 이전 개시분(구 §30③ 차감 구간)은 같은 상한식이되 「상증법 §30③ 한도」 배지 없이 「공제 한도」로 보인다 |
 * | K6 | 영리법인 사전증여의 §28 공제가 상한에서 빠지면 산식의 증여세액공제에 그 금액이 들어가고 따로 밝힌다 (세액공제 리뷰 N-10) |
 * | K7 | 영리법인 유증 면제가 상한에서 빠지면 §30 산식에 「− 영리법인 면제」 항이 생기고 §30③ 번호 대신 「공제 한도」 · 확인 필요 (Q-8) |
 * | K8 | 그 면제 때문에 §29가 줄면 사유에 「영리법인 면제」를 적는다 (Q-8) |
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";

afterEach(cleanup);

const BASE = {
  computedTax: 1_000_000_000,
  generationSkipSurcharge: 300_000_000,
  taxableEstateValue: 3_000_000_000,
  taxBase: 2_500_000_000,
  deathDate: "2026-01-01",
};

function expandAll() {
  for (const b of screen.queryAllByRole("button", { name: /펼치기/ })) fireEvent.click(b);
}

describe("§29 한도 문구 — 세대생략 할증 제외", () => {
  const credit = calcInheritanceTaxCredits({
    ...BASE,
    creditInput: { isFiledOnTime: true, foreignTaxPaid: 900_000_000, foreignInheritanceTaxBase: 1_250_000_000 },
  });

  it("K1 할증 있음 → 한도 = 상속세 산출세액(세대생략 할증 제외) × … · 1,000,000,000 × ½ = 500,000,000", () => {
    expect(credit.foreignTaxCredit).toBe(500_000_000);
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} />);
    expandAll();
    expect(container.textContent).toContain("한도 = 상속세 산출세액(세대생략 할증 제외)");
    expect(container.textContent).toContain("상증법 §26 산출세액(세대생략 가산액 제외)");
  });

  it("K2 옛 이력(한도식 산출세액 = 할증 포함 합계) → 「할증 제외」 문구 없음", () => {
    const old = {
      ...credit,
      foreignCreditDetail: { ...credit.foreignCreditDetail!, computedTax: 1_300_000_000, creditLimit: 650_000_000 },
    };
    const { container } = render(<TaxCreditBreakdownCard credit={old} taxBeforeCredit={1_300_000_000} />);
    expandAll();
    expect(container.textContent).toContain("한도 = 상속세 산출세액 ×");
    expect(container.textContent).not.toContain("할증 제외");
  });
});

describe("§30 상한 0 — 사유 표시", () => {
  const credit = calcInheritanceTaxCredits({
    ...BASE,
    creditInput: {
      isFiledOnTime: true,
      priorGifts: [
        { giftDate: "2020-01-01", isHeir: true, doneeId: "g", giftAmount: 1_000, giftTaxBase: 1_000, giftTaxPaid: 1_100_000_000 },
      ],
      shortTermReinheritYears: 1,
      shortTermReinheritTaxPaid: 2_000_000_000,
    },
    heirGiftCreditBasis: new Map([["g", { distributableTax: 1_300_000_000, computedTaxShareDenominator: 1_000, surcharge: 0, taxBaseShare: 1_000 }]]),
  });

  it("K3 §30 0원 행과 상한 산식·사유가 보인다", () => {
    expect(credit.shortTermReinheritCredit).toBe(0);
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} />);
    expect(screen.getByRole("button", { name: /단기재상속공제 산출근거 펼치기/ })).toBeTruthy();
    expandAll();
    const text = container.textContent ?? "";
    expect(text).toContain("상증법 §30③ 한도 = 산출세액(세대생략 할증 제외) − 증여세액공제");
    expect(text).toContain("공제할 한도가 없어 공제하지 않음");
    expect(text).toContain("(0원보다 작으면 0원)");
  });

  it("K4 옛 이력 echo(computedTax 없음) → 종전 문구", () => {
    const detail = { ...credit.shortTermReinheritDetail!, limit: 200_000_000 };
    delete (detail as { computedTax?: number }).computedTax;
    const old = { ...credit, shortTermReinheritCredit: 200_000_000, shortTermReinheritDetail: detail };
    const { container } = render(<TaxCreditBreakdownCard credit={old} taxBeforeCredit={1_300_000_000} />);
    expandAll();
    expect(container.textContent).toContain("§30③ 한도(산출세액 − §28 − §29)");
    expect(container.textContent).not.toContain("세대생략 할증 제외) − 증여세액공제");
  });
});

describe("§30 상한 — 2019.12.31. 이전 개시분 문구", () => {
  // 2015 개시 · §29 500,000,000 공제 → 상한 1,000,000,000 − 0 − 500,000,000 = 500,000,000
  const credit = calcInheritanceTaxCredits({
    ...BASE,
    deathDate: "2015-01-01",
    creditInput: {
      isFiledOnTime: true,
      foreignTaxPaid: 900_000_000,
      foreignInheritanceTaxBase: 1_250_000_000,
      shortTermReinheritPriorDeathDate: "2014-06-01",
      shortTermReinheritTaxPaid: 2_000_000_000,
      shortTermReinheritPriorEstateValue: 4_000_000_000,
      shortTermReinheritAssets: [{ name: "재산", priorValue: 4_000_000_000 }],
    },
  });

  it("K5 pre2020Deduction + computedTax echo → 「공제 한도 = 산출세액(세대생략 할증 제외)」 · 「상증법 §30③ 한도」 없음", () => {
    expect(credit.shortTermReinheritDetail!.pre2020Deduction).toBeDefined();
    expect(credit.shortTermReinheritDetail!.computedTax).toBe(1_000_000_000);
    expect(credit.shortTermReinheritCredit).toBe(500_000_000);
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} />);
    expandAll();
    const text = container.textContent ?? "";
    expect(text).toContain("공제 한도 = 산출세액(세대생략 할증 제외) − 증여세액공제");
    expect(text).not.toContain("상증법 §30③ 한도");
  });
});

describe("§30 상한 — 영리법인 사전증여의 증여세액공제", () => {
  const params = {
    ...BASE,
    creditInput: {
      isFiledOnTime: true,
      shortTermReinheritPriorDeathDate: "2025-06-01",
      shortTermReinheritTaxPaid: 2_000_000_000,
      shortTermReinheritPriorEstateValue: 4_000_000_000,
      shortTermReinheritAssets: [{ name: "재산", priorValue: 4_000_000_000 }],
    },
    corporateExemptionAmount: 150_000_000,
  };

  it("K6 상한 1,000,000,000 − 150,000,000 = 850,000,000 · 문구에 영리법인분을 밝힌다", () => {
    const credit = calcInheritanceTaxCredits({ ...params, corporatePriorGiftCredit: 150_000_000 });
    expect(credit.shortTermReinheritCredit).toBe(850_000_000);
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} corporateExemption={150_000_000} />);
    expandAll();
    const text = (container.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("1,000,000,000 − 150,000,000 − 0 = 850,000,000");
    expect(text).toContain("영리법인 사전증여의 공제 150,000,000이 들어 있습니다");
  });

  it("영리법인 사전증여가 없으면 그 문구가 없다", () => {
    const credit = calcInheritanceTaxCredits({ ...params, corporateExemptionAmount: 0 });
    expect(credit.shortTermReinheritCredit).toBe(1_000_000_000);
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} />);
    expandAll();
    expect(container.textContent).not.toContain("영리법인 사전증여의 공제");
  });
});

describe("Q-8 — 영리법인 유증 면제를 §29·§30 상한에서 뺀 표시", () => {
  // 사전증여 §28 공제 없이 유증 면제 400,000,000만 있는 경우 — 상한 1,000,000,000 − 400,000,000
  const params = { ...BASE, corporateExemptionAmount: 400_000_000 };
  const text = (credit: ReturnType<typeof calcInheritanceTaxCredits>) => {
    const { container } = render(<TaxCreditBreakdownCard credit={credit} taxBeforeCredit={1_300_000_000} corporateExemption={400_000_000} />);
    expandAll();
    return (container.textContent ?? "").replace(/\s+/g, " ");
  };

  it("K7 §30 산식 = 1,000,000,000 − 0 − 0 − 400,000,000 = 600,000,000", () => {
    const credit = calcInheritanceTaxCredits({
      ...params,
      creditInput: {
        isFiledOnTime: true,
        shortTermReinheritPriorDeathDate: "2025-06-01",
        shortTermReinheritTaxPaid: 2_000_000_000,
        shortTermReinheritPriorEstateValue: 4_000_000_000,
        shortTermReinheritAssets: [{ name: "재산", priorValue: 4_000_000_000 }],
      },
    });
    expect(credit.shortTermReinheritCredit).toBe(600_000_000);
    const t = text(credit);
    expect(t).toContain("1,000,000,000 − 0 − 0 − 400,000,000 = 600,000,000");
    expect(t).toContain("공제 한도 = 산출세액(세대생략 할증 제외) − 증여세액공제 − 외국납부세액공제 − 영리법인 면제");
    expect(t).not.toContain("§30③ 한도 =");
    expect(screen.getByTestId("short-term-corporate-exemption-note").textContent).toContain("확인 필요");
  });

  it("K8 §29 사유 = 영리법인 면제 뒤 남은 산출세액까지만", () => {
    const credit = calcInheritanceTaxCredits({
      ...params,
      creditInput: { isFiledOnTime: true, foreignTaxPaid: 900_000_000, foreignInheritanceTaxBase: 2_500_000_000 },
    });
    expect(credit.foreignTaxCredit).toBe(600_000_000);
    expect(credit.creditLimitCorporateExemption).toBe(400_000_000);
    expect(text(credit)).toContain("※ 영리법인 면제 뒤 남은 산출세액(세대생략 할증 제외)까지만 공제 → 600,000,000");
  });
});

