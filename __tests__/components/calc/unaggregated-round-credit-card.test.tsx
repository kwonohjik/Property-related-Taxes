/**
 * 뒤 회차가 1천만원 미달로 합산하지 않은 앞 회차(2026-12-27) — 화면: 칸 노출(⑤)·결과 카드 회차별 산식(⑦).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: vi.fn(async () => []) },
}));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const row = (giftDate: string, giftAmount: number, computedTax: number, extra: Partial<PriorGift> = {}): PriorGift =>
  ({ giftDate, giftAmount, giftTaxBase: giftAmount, computedTax, giftTaxPaid: computedTax, donor: "other", sameDonorAsCurrent: true, isHeir: false, ...extra }) as PriorGift;

function openRow(gifts: PriorGift[], index: number) {
  render(<PriorGiftInput gifts={gifts} onChange={() => {}} mode="gift" currentGiftDate="2022-03-01" currentDonor="other" />);
  fireEvent.click(screen.getByTestId(`prior-gift-table-row-${index}`));
}

describe("칸 노출", () => {
  const small = row("2018-03-01", 9_900_000, 990_000);
  it("가장 최근 회차에 「그 회차 증여세 과세가액」", () => {
    openRow([small, row("2020-03-01", 300_000_000, 50_000_000)], 1);
    expect(screen.getByTestId("gift-prior-round-taxable-value")).toBeTruthy();
    expect(screen.queryByTestId("gift-prior-round-tax-credit")).toBeNull();
  });
  it("합산하지 않은 것이 정해지면 소액 회차에 「그 회차 납부세액공제」", () => {
    openRow([small, row("2020-03-01", 300_000_000, 50_000_000, { roundGiftTaxableValue: 300_000_000 })], 0);
    expect(screen.getByTestId("gift-prior-round-tax-credit")).toBeTruthy();
  });
});

describe("결과 카드", () => {
  it("회차별 산식과 1천만원 미만 사유를 보이고, 합산기간이 지났다는 사유는 쓰지 않는다", () => {
    const form = {
      ...INITIAL_FORM,
      giftDate: "2022-03-01",
      donor: "other",
      giftItems: [{ id: "c", category: "cash", name: "c", marketValue: 100_000_000 }],
      priorGifts: [
        row("2018-03-01", 9_900_000, 990_000, { roundPriorTaxCredit: 0 }),
        row("2020-03-01", 300_000_000, 50_000_000, { roundGiftTaxableValue: 300_000_000 }),
      ],
    } as FormState;
    const r = calcGiftTax(buildGiftTaxInput(form));
    const html = renderToStaticMarkup(
      <TaxCreditBreakdownCard credit={r.creditDetail} taxBeforeCredit={r.computedTax} priorGiftCreditDetail={r.priorGiftCreditDetail} computedTax={r.computedTax} />,
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const part of ["2018-03-01", "990,000", "2020-03-01", "50,990,000", "1천만원 미만이라 앞 회차를 합산하지 않았습니다"]) expect(text).toContain(part);
    expect(text).not.toContain("이번 합산기간이 지난 앞 회차가");
  });
});

describe("결과 카드 — 증여자 사망 안분과 겹칠 때(2026-12-31)", () => {
  it("안분액과 앞 회차를 나눠 적어 합이 맞고, 최근 회차 ⑦ 전액을 더한 산식은 쓰지 않는다", () => {
    const latest = { roundGiftTaxableValue: 200_000_000, giftTaxBase: 200_000_000, roundMarriageBirthDeduction: 0 };
    const form = {
      ...INITIAL_FORM,
      giftDate: "2024-06-01",
      donor: "mother",
      donorRelation: "lineal_ascendant_adult",
      giftItems: [{ id: "c", category: "cash", name: "c", marketValue: 100_000_000 }],
      priorUsedDeduction: "50000000",
      priorGifts: [
        row("2018-03-01", 9_900_000, 990_000, { donor: "mother", roundPriorTaxCredit: 0 }),
        row("2022-05-01", 100_000_000, 30_000_000, { donor: "mother", ...latest }),
        row("2022-05-01", 100_000_000, 30_000_000, { donor: "father", donorDeceasedDate: "2023-01-01", ...latest }),
      ],
    } as FormState;
    const r = calcGiftTax(buildGiftTaxInput(form));
    const html = renderToStaticMarkup(
      <TaxCreditBreakdownCard credit={r.creditDetail} taxBeforeCredit={r.computedTax} priorGiftCreditDetail={r.priorGiftCreditDetail} computedTax={r.computedTax} />,
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const part of ["30,000,000", "15,000,000", "2018-03-01", "990,000", "15,990,000", "따로 더합니다"]) expect(text).toContain(part);
    expect(text).not.toContain("회차마다 (그 회차 산출세액");
  });
});
