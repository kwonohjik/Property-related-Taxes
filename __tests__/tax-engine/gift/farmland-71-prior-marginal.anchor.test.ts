/**
 * 조특법 §71 영농자녀 농지 감면 ㉠(직전 회차 산출세액) — R-6 drop-out·증여자 사망 안분 보정을 공제 ⑭와 똑같이 받는다
 *
 * ㉡(금번 합산 산출세액)에는 직전 회차가 합산했던 회차 가운데 금번 합산에서 빠진 몫(합산기간 10년 밖 · 금번 전 사망한 증여자)이 없다.
 * ㉠이 그 몫의 세액까지 담은 직전 회차 ⑦ 원값이면 ㉣ = ㉡ − ㉠이 금번 농지분 산출세액보다 작아지고, 공제 ⑭는 보정된 값이라
 * 그 차이(빠진 회차 몫 세액)가 결정세액으로 남는다 — 이번 과세가액 어디에도 없는 재산의 세액이다.
 *   근거: 기획재정부 재산세제과-1454(2022.11.22., 사전-2021-법규재산-0823[법규과-3388]이 인용) ㉡ A+B − ㉠ A농지 = 순증액(B농지분)
 *   산출세액 · 재산세과-421(2012.11.22.) 가산재산 세액 = 「합산과세 산출세액(1․2차)에서 그 직전 증여(1차) 시의 산출세액을
 *   차감한 금액」(대법원 97누13146 같은 방식) · 사망 안분 서일46014-11750 (KoreanLaw MCP 2026-12-22 원문).
 *   보정 산식 자체(뺄셈·곱셈 안분)는 ⑭와 같은 `resolveMarginalPriorAggregation` — ㉠이 따라간다.
 *   (재삼46014-1074 「합산되는 증여의 가액만을 대상으로」는 남은 회차만으로 다시 계산하는 구법 회신 — 97누13146이 그 방식을 파기했다. 근거로 쓰지 않는다.)
 * 그래서 감면 한도 안의 농지만 증여하면 ㉤ + ⑭ = ㉡ → 결정세액 0 — 엔진의 순증액 구조(재재산-1454) 위에서의 결과다. 재재산-521
 *   (2009.3.18.)·조심2012서1239도 한도 안 농지 세액은 전부 감면하고 앞 회차 일반 증여는 한도 초과 농지에만 더했다.
 *   (구법 국심1997중3197·국심2003전1747의 가액 비율 면제세액 방식은 순증액 구조 자체와 다르다 — 별건 확인 필요.)
 * §58① 단서(만료)로는 ㉠을 바꾸지 않는다 — farmland-71-prior-time-barred.anchor.test.ts.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;

const row = (giftDate: string, giftTaxBase: number, computedTax: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  donor: "father",
  isHeir: false,
  giftAmount: EOK,
  giftTaxPaid: 0,
  giftTaxBase,
  computedTax,
  wasGenerationSkip: false,
  ...extra,
});

// 금번 2024-06-01 감면농지 2억 + 가산재산 1억 → 과세표준 2.5억 · 산출 4천만
const input = (priors: PriorGift[], donor: "father" | "mother" = "father"): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor,
  giftItems: [{ id: "f", category: "real_estate_land", name: "농지", marketValue: 2 * EOK, isFarmlandGiftReduction: true }],
  priorGiftsWithin10Years: priors,
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
});

describe("§71 ㉠ = 가산재산 산출세액(⑭와 같은 보정)", () => {
  it("보정 없음(직전 회차 단독) — ㉠ = 직전 ⑦ 500만 · ㉣ 3,500만 · 결정세액 0 (무회귀)", () => {
    const r = calcGiftTax(input([row("2016-03-01", 50_000_000, 5_000_000)]));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.farmlandReductionDetail?.priorComputedTax).toBe(5_000_000);
    expect(r.farmlandReductionDetail?.farmlandComputedTax).toBe(35_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(5_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("R-6 drop-out — 2016 회차 ⑦ 2천만(2013분 700만 포함) → ㉠ = 1,300만 · ㉣ 2,700만 · ⑭ 1,300만(한도 1,280만) · 결정세액 20만", () => {
    // 2013 현금 1억(⑦ 700만)은 금번 10년 밖 · 2016 회차(1억, 2013 합산 ⑤ 1.5억 ⑦ 2천만)만 가산
    const r = calcGiftTax(input([row("2013-03-01", 70_000_000, 7_000_000), row("2016-03-01", 150_000_000, 20_000_000)]));
    expect(r.computedTax).toBe(40_000_000);
    expect(r.farmlandReductionDetail?.priorComputedTax).toBe(13_000_000);
    expect(r.farmlandReductionDetail?.farmlandComputedTax).toBe(27_000_000);
    expect(r.farmlandReductionDetail?.reductionAmount).toBe(27_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(13_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(12_800_000); // 한도 4천만 × (1억 − 늘어난 공제 2천만)/2.5억
    expect(r.finalTax).toBe(200_000); // 보정 전 ㉠(2천만)이면 2013분 700만이 남았다
  });

  it("증여자 사망 안분 — 2018 모 회차 ⑦ 2천만(사망한 부 2016분 포함) → ㉠ = 2천만 × 1억/2억 = 1천만 · 결정세액 0", () => {
    const r = calcGiftTax(
      input(
        [
          row("2016-03-01", 50_000_000, 5_000_000, { donorDeceasedDate: "2020-01-01" }),
          row("2018-03-01", 150_000_000, 20_000_000, { donor: "mother" }),
        ],
        "mother",
      ),
    );
    expect(r.computedTax).toBe(40_000_000);
    expect(r.farmlandReductionDetail?.priorComputedTax).toBe(10_000_000);
    expect(r.farmlandReductionDetail?.farmlandComputedTax).toBe(30_000_000);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(10_000_000);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(10_000_000);
    expect(r.finalTax).toBe(0); // 보정 전 ㉠(2천만)이면 사망한 부 몫 1천만이 남았다
  });
});
