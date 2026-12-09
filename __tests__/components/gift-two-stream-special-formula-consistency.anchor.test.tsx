/**
 * ⑦ 결과 카드 특례 스트림 세액 줄 — 표시 산식을 화면 값으로 손계산하면 표시 세액과 같아야 한다(자기일관, RO2612 별건 4-2 리뷰).
 *
 * 엔진은 특례 세액을 min(합산 과세가액, 증여일 구간 한도) − 공제 → 세율 → − 종전 특례 기납부세액으로 낸다
 * (gift-special-stream.ts). 카드가 합산 과세가액만 보이고 산식에 한도·기납부 차감이 없으면 손계산이 어긋난다.
 * 결과는 엔진에서 받는다(손으로 짠 픽스처가 결함을 가리지 않게).
 *   R1 2012-06-01 가업 50억(한도 30억) → (30억 − 5억) × 10% = 250,000,000
 *   R2 2024-06-01 가업 100억(영위 30년) + 2020 가업 특례 50억(기납부 6억) → 140억: 120억 × 10% + 20억 × 20% − 6억 = 1,000,000,000
 *   R3 2016-06-01 창업 40억(고용 10명 이상, 한도 50억) + 2010 창업 특례 20억(기납부 1.5억) → (50억 − 5억) × 10% − 1.5억 = 300,000,000
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxCreditInput, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { GiftTwoStreamDetailSection } from "@/components/calc/results/GiftTwoStreamDetailSection";

afterEach(cleanup);

function run(giftDate: string, item: EstateItem, credit: GiftTaxCreditInput, priors: PriorGift[] = []) {
  return calcGiftTax({
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [item],
    priorGiftsWithin10Years: priors,
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: credit,
  } as GiftTaxInput);
}

const fbStock = (value: number): EstateItem =>
  ({ id: "s", category: "unlisted_stock", name: "가업주식", marketValue: value, corporateTotalAssets: value }) as EstateItem;
const cash = (value: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: value }) as EstateItem;
const specialPrior = (
  giftDate: string,
  giftAmount: number,
  paid: number,
  type: "startup" | "family_business",
): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount,
  giftTaxPaid: paid,
  donor: "father",
  giftTaxBase: giftAmount - 500_000_000,
  computedTax: paid,
  specialTreatmentType: type,
  priorSpecialTaxPaid: paid,
});

const textOf = (giftDate: string, r: ReturnType<typeof run>) =>
  render(<GiftTwoStreamDetailSection result={r} giftDate={giftDate} />).container.textContent ?? "";
const won = (n: number) => n.toLocaleString("ko-KR");

describe("⑦ 특례 스트림 세액 줄 — 표시 산식 손계산 = 표시 세액", () => {
  it("R1 2012-06-01 가업 50억 — 한도 30억이 산식과 화면에 보인다", () => {
    const r = run("2012-06-01", fbStock(5_000_000_000), { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 15 });
    expect(r.specialStreamAggregatedValue).toBe(5_000_000_000);
    expect(r.specialStreamEligibleValue).toBe(3_000_000_000);
    const t = textOf("2012-06-01", r);
    expect(t).toContain(`특례 한도 안 과세가액`);
    expect(t).toContain(won(3_000_000_000));
    expect(t).toContain("특례 스트림 세액 = (가업승계 한도 안 과세가액 − 공제 5억원) × 10%");
    expect(t).not.toContain("종전 특례 기납부세액");
    // 손계산: (30억 − 5억) × 10%
    expect((3_000_000_000 - 500_000_000) / 10).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(250_000_000);
  });

  it("R2 2024-06-01 가업 100억 + 2020 가업 특례 50억(기납부 6억) — 기납부 차감이 산식과 화면에 보인다", () => {
    const r = run(
      "2024-06-01",
      fbStock(10_000_000_000),
      { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 30 },
      [specialPrior("2020-06-01", 5_000_000_000, 600_000_000, "family_business")],
    );
    expect(r.specialStreamAggregatedValue).toBe(15_000_000_000);
    expect(r.specialStreamEligibleValue).toBe(15_000_000_000); // 한도 600억 안 — 한도 줄 없음
    expect(r.specialStreamPriorTaxPaid).toBe(600_000_000);
    const t = textOf("2024-06-01", r);
    expect(t).not.toContain("특례 한도 안 과세가액 (");
    expect(t).toContain(
      "특례 스트림 세액 = (가업승계 한도 안 과세가액 − 공제 10억원) × 10%, 과세표준 120억원 초과분은 20% − 종전 특례 기납부세액",
    );
    expect(t).toContain(`- ${won(600_000_000)}`);
    // 손계산: 과세표준 140억 → 120억 × 10% + 20억 × 20% − 6억
    expect(1_200_000_000 + 400_000_000 - 600_000_000).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(1_000_000_000);
  });

  it("R3 2016-06-01 창업 40억(고용 10명 이상) + 2010 창업 특례 20억(기납부 1.5억) — 한도 50억·기납부 차감", () => {
    const r = run(
      "2016-06-01",
      cash(4_000_000_000),
      { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, startupInvestmentCompleted: true, startupNewHiresAtLeast10: true },
      [specialPrior("2010-06-01", 2_000_000_000, 150_000_000, "startup")],
    );
    expect(r.specialStreamAggregatedValue).toBe(6_000_000_000);
    expect(r.specialStreamEligibleValue).toBe(5_000_000_000);
    expect(r.specialStreamPriorTaxPaid).toBe(150_000_000);
    const t = textOf("2016-06-01", r);
    expect(t).toContain("특례 한도 안 과세가액");
    expect(t).toContain(won(5_000_000_000));
    expect(t).toContain("특례 스트림 세액 = (창업자금 한도 안 과세가액 − 공제 5억원) × 10% − 종전 특례 기납부세액");
    expect(t).toContain(`- ${won(150_000_000)}`);
    // 손계산: (50억 − 5억) × 10% − 1.5억
    expect((5_000_000_000 - 500_000_000) / 10 - 150_000_000).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(300_000_000);
  });
});
