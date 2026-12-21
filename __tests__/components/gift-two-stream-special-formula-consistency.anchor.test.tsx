/**
 * ⑦ 결과 카드 특례 스트림 세액 줄 — 표시 산식을 화면 값으로 손계산하면 표시 세액과 같아야 한다(자기일관, RO2612 별건 4-2 리뷰).
 *
 * 엔진은 특례 세액을 min(합산 과세가액, 증여일 구간 한도) − 공제 → 세율 → − 종전 특례 기납부세액으로 낸다
 * (gift-special-stream.ts). 카드가 합산 과세가액만 보이고 산식에 한도·기납부 차감이 없으면 손계산이 어긋난다.
 * 결과는 엔진에서 받는다(손으로 짠 픽스처가 결함을 가리지 않게).
 *   R1 2012-06-01 가업 50억(한도 30억) → (30억 − 5억) × 10% = 250,000,000
 *   R2 2024-06-01 가업 100억(영위 30년) + 2020 가업 특례 50억(기납부 6억) → 140억: 회차별 세율(2020 몫 45억 = 6억 · 2024 몫 95억 = 10억)
 *      − min(6억, §58② 한도 16억 × 45억 ÷ 140억 = 514,285,714) = 1,085,714,286
 *   R4 2024-06-01 가업 20억 + 2021 가업 특례 55억(기납부 7억) → 회차별 세율(2021 몫 50억 = 7억 · 2024 몫 15억 = 1.5억)
 *      − min(7억, §58② 한도 8.5억 × 50억 ÷ 65억 = 653,846,153) = 196,153,847
 *   (§58② 한도 — 사용자 결정 2026-12-21, gift-special-prior-credit.ts)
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
      "특례 스트림 세액 = 회차별 산출세액 합계(과세표준 = 가업승계 한도 안 과세가액 − 공제 10억원, 증여일 순 회차 몫으로 나눔) − 종전 특례 기납부세액",
    );
    // 회차별 줄(화면 값만으로 손계산 가능) — 법률 제19199호 부칙 §35①·사전-2024-법규재산-0526
    expect(t).toContain(
      `종전 특례분(2020-06-01) 과세표준 몫 ${won(4_500_000_000)} = ${won(3_000_000_000)} × 10% + ${won(1_500_000_000)} × 20%${won(600_000_000)}`,
    );
    expect(t).toContain(
      `이번 증여분(2024-06-01) 과세표준 몫 ${won(9_500_000_000)} = ${won(9_000_000_000)} × 10% + ${won(500_000_000)} × 20%${won(1_000_000_000)}`,
    );
    // §58② 한도 줄(화면 값: 산출세액 · 종전 특례분 과세표준 · 과세표준) → 공제 = min(낸 세액, 한도)
    expect(t).toContain(`§58② 한도 = 특례 산출세액 ${won(1_600_000_000)} × 종전 특례분 과세표준 ${won(4_500_000_000)}과세표준 ${won(14_000_000_000)}${won(514_285_714)}`);
    expect(t).toContain(`종전 특례 기납부세액 공제 (§58 — 낸 세액 ${won(600_000_000)}과 한도 중 작은 금액)- ${won(514_285_714)}`);
    expect(t).toContain("− 종전 특례 기납부세액 공제(§58② 한도 안)");
    // 손계산: 2020 몫 6억 + 2024 몫 10억 − min(6억, floor(16억 × 45억 ÷ 140억))
    expect(600_000_000 + 1_000_000_000 - Math.min(600_000_000, Math.floor((1_600_000_000 * 45) / 140))).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(1_085_714_286);
  });

  it("R4 사전-2024-법규재산-0526 사안 2024 가업 20억 + 2021 특례 55억(기납부 7억) — 회차별 줄 합계 − 기납부 = 표시 세액", () => {
    const r = run(
      "2024-06-01",
      fbStock(2_000_000_000),
      { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 30 },
      [specialPrior("2021-06-01", 5_500_000_000, 700_000_000, "family_business")],
    );
    const t = textOf("2024-06-01", r);
    expect(t).toContain(
      `종전 특례분(2021-06-01) 과세표준 몫 ${won(5_000_000_000)} = ${won(3_000_000_000)} × 10% + ${won(2_000_000_000)} × 20%${won(700_000_000)}`,
    );
    expect(t).toContain(`이번 증여분(2024-06-01) 과세표준 몫 ${won(1_500_000_000)} = ${won(1_500_000_000)} × 10%${won(150_000_000)}`);
    expect(t).toContain(`종전 특례분 과세표준 ${won(5_000_000_000)}과세표준 ${won(6_500_000_000)}${won(653_846_153)}`);
    expect(t).toContain(`- ${won(653_846_153)}`);
    // 화면 값 손계산: 7억 + 1.5억 − min(7억, floor(8.5억 × 50억 ÷ 65억)) (한 번 계산 65억 × 10% − 7억이면 0 — #4551 전 값)
    expect(700_000_000 + 150_000_000 - Math.min(700_000_000, Math.floor((850_000_000 * 50) / 65))).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(196_153_847);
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
    // §58② 한도 = 4.5억 × 15억 ÷ 45억 = 1.5억 = 낸 세액 — 단일 10%라 한도가 걸리지 않는다
    expect(r.specialStreamPriorTaxCreditLimit).toBe(150_000_000);
    // 손계산: (50억 − 5억) × 10% − 1.5억
    expect((5_000_000_000 - 500_000_000) / 10 - 150_000_000).toBe(r.specialStreamTax);
    expect(r.specialStreamTax).toBe(300_000_000);
  });
});
