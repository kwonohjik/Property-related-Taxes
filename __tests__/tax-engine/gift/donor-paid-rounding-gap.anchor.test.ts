/**
 * 증여자 대납(§36) 반복 — 대납액과 결정세액이 맞는 원 단위 금액이 없을 때
 *
 * 농지 감면(조특법 §71)이 있으면 대납액이 1원 늘 때 결정세액이 1원 줄기도 해, 두 금액을 번갈아 오가며 100회 상한까지 돌았다.
 * 멈춘 회차에 따라 「총 결정세액」 echo와 실제 결정세액이 1원 달랐다. 작은 쪽을 대납액으로 하고 남는 1원은 수증자가 낸 것으로 본다.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcGiftTaxWithDonorPaidTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const prior = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number, roundPriorTaxCredit: number, over = {}) =>
  ({ giftDate, isHeir: true, giftAmount, giftTaxPaid: 0, donor: "mother", giftTaxBase, computedTax, roundPriorTaxCredit, ...over });
const INPUT = {
  giftDate: "2024-03-15", donor: "mother", donorRelation: "lineal_ascendant_adult",
  giftItems: [
    { id: "g", category: "real_estate_land", name: "농지", marketValue: 89_813_713, isFarmlandGiftReduction: true },
    { id: "m", category: "cash", name: "현금", marketValue: 147_579_274 },
  ],
  priorGiftsWithin10Years: [
    prior("2013-03-15", 158_504_491, 108_504_491, 11_700_898, 0),
    prior("2014-11-15", 5_000_000, 113_504_491, 12_700_898, 11_700_898, { giftTaxTimeBarred: true }),
    prior("2015-09-15", 200_000_000, 313_504_491, 52_700_898, 12_700_898),
  ],
  isGenerationSkip: false, isMinorDonee: false, deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true }, donorPaysGiftTax: true,
} as unknown as GiftTaxInput;
const taxAt = (addition: number) => calcGiftTax({ ...INPUT, _donorPaidTaxAddition: addition }).finalTax;

describe("대납 반복의 1원 진동", () => {
  it("전제 — 24,269,477을 대납하면 결정세액이 24,269,478, 24,269,478을 대납하면 24,269,477이라 맞는 금액이 없다", () => {
    expect([taxAt(24_269_477), taxAt(24_269_478)]).toEqual([24_269_478, 24_269_477]);
    for (let d = 24_269_427; d <= 24_269_527; d++) expect(taxAt(d)).not.toBe(d);
  });

  it("작은 쪽에서 멈추고 결정세액 = 대납액 + 수증자 납부액이 맞는다", () => {
    const r = calcGiftTaxWithDonorPaidTax(INPUT);
    const g = r.donorPaidTaxGrossUp!;
    expect(g).toMatchObject({ donorPaidTax: 24_269_477, totalGiftTax: 24_269_478, doneePaidTax: 1, roundingGap: 1 });
    expect(r.finalTax).toBe(g.totalGiftTax);
    expect(g.iterations).toBeLessThan(20); // 종전 100
    expect(g.grossedUpNetGift).toBe(g.originalNetGift + g.donorPaidTax);
  });

  it("수증자 일부 납부가 있어도 같다 — 남는 금액은 입력한 납부액에 더해진다", () => {
    for (let paid = 1_000_000; paid < 1_000_040; paid++) {
      const r = calcGiftTaxWithDonorPaidTax({ ...INPUT, doneePaidGiftTax: paid });
      const g = r.donorPaidTaxGrossUp!;
      expect(r.finalTax).toBe(g.totalGiftTax);
      expect(g.donorPaidTax + g.doneePaidTax!).toBe(r.finalTax);
      expect(g.doneePaidTax).toBe(paid + (g.roundingGap ?? 0));
    }
  });

  it("맞는 금액이 있으면 종전과 같다 — 남는 금액 표시가 없다", () => {
    const plain = { ...INPUT, priorGiftsWithin10Years: [], giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 500_000_000 }] } as unknown as GiftTaxInput;
    const g = calcGiftTaxWithDonorPaidTax(plain).donorPaidTaxGrossUp!;
    expect(g.roundingGap).toBeUndefined();
    expect(g.doneePaidTax).toBe(0);
    expect(g.donorPaidTax).toBe(g.totalGiftTax);
  });
});
