/**
 * 신고서 표(filingFormRows) 신고세액공제·차가감자진납부세액 산식이 금액을 재현한다.
 *
 * 외국납부세액공제·농지 감면은 이 표에 행이 없어 산식에 항으로 적어야 한다. 종전에는 「⑦ − ⑩ − ⑪」뿐이라 그 금액만큼 어긋났고,
 * 신고세액공제 산식은 괄호가 없어 「⑩ × 3%」로 읽혔다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const run = (donor: "father" | "grandparent", farm: boolean, foreign: boolean, prior: boolean) =>
  calcGiftTax({
    giftDate: "2024-03-15", donor, donorRelation: "lineal_ascendant_adult",
    giftItems: [{ id: "g", category: "real_estate_land", name: "토지", marketValue: 10 * EOK, isFarmlandGiftReduction: farm }],
    priorGiftsWithin10Years: prior ? [{ giftDate: "2020-05-01", donor, isHeir: true, giftTaxPaid: 0, giftAmount: 4 * EOK, giftTaxBase: 3.5 * EOK, computedTax: 60_000_000, additionalGenerationSkipSurcharge: donor === "grandparent" ? 18_000_000 : undefined }] : [],
    isGenerationSkip: donor === "grandparent", isMinorDonee: false, deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput: { isFiledOnTime: true, ...(foreign ? { foreignTaxPaid: 30_000_000, foreignGiftTaxBase: 4 * EOK } : {}) },
  } as unknown as GiftTaxInput);

/** 산식 글자를 행 금액·공제액으로 바꿔 계산한다 */
function evaluate(r: GiftTaxResult, formula: string): number {
  const named: [string, number][] = [
    ["§59 외국납부세액", r.creditDetail.foreignTaxCredit],
    ["농지 감면세액", r.farmlandReductionDetail?.reductionAmount ?? 0],
  ];
  let text = formula;
  for (const [name, v] of named) text = text.replaceAll(name, String(v));
  for (const row of r.filingFormRows) if (row.number) text = text.replaceAll(row.number, String(row.amount));
  text = text.replaceAll("−", "-").replaceAll("×", "*").replace(/(\d+)%/, "$1/100");
  expect(text).toMatch(/^[\d\s().*/-]+$/);
  return Math.floor(Number(new Function(`return ${text}`)()));
}

describe("신고서 표 산식 = 금액", () => {
  for (const donor of ["father", "grandparent"] as const)
    for (const farm of [false, true])
      for (const foreign of [false, true])
        for (const prior of [false, true])
          it(`${donor} · 농지 감면 ${farm} · 외국납부 ${foreign} · 앞 증여 ${prior}`, () => {
            const r = run(donor, farm, foreign, prior);
            for (const label of ["신고세액공제", "차가감자진납부세액"]) {
              const row = r.filingFormRows.find((x) => x.label === label)!;
              expect(evaluate(r, row.formula!), `${label}: ${row.formula}`).toBe(row.amount);
            }
          });

  it("기한후신고·무신고는 공제가 0원이라 율 산식 대신 사유를 적는다", () => {
    const r = calcGiftTax({
      giftDate: "2024-03-15", donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 10 * EOK }],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false, deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: false },
    } as unknown as GiftTaxInput);
    expect(r.filingFormRows.find((x) => x.label === "신고세액공제")).toMatchObject({ amount: 0, formula: "신고기한 안에 신고하지 않아 공제 없음" });
  });
});
