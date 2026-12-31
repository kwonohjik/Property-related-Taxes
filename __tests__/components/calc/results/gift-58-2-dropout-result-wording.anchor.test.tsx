/**
 * 증여세 §58② drop-out 결과 문구 — 가산 과세표준을 「안분」으로 서술하지 않는다 (RO2612 남은 별건 1 단계 2, 2026-12-11)
 *
 * 엔진 `resolveEffectivePriorAggregation` drop-out 분기는 가산 행에 공제가 적용됐으면 그 공제를 뺀다(법규과-2208 을설 —
 * 776이 이 경우). 적용되지 않았으면 금번 공제를 가액으로 안분한다(서일46014-10913, 2026-12-31). 결과 카드(TaxCreditBreakdownCard)·신고서 ⑮ 산식 문자열은
 * 분자를 「가산한 증여재산 과세표준」으로 적을 뿐 안분을 서술하지 않는다(역grep 결과 — 문구 변경 없음).
 * 이 파일은 그 상태를 고정하고, 카드에 보이는 분자·분모로 한도를 다시 계산하면 엔진 한도와 같은지(자기일관)를 본다.
 * 사례: 상속증여세과-776(2023.12.28.) — `__tests__/calc/gift-58-2-dropout-2208.anchor.test.ts` C776과 같은 입력.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { TaxCreditBreakdownCard } from "@/components/calc/TaxCreditBreakdownCard";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const row = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): PriorGift =>
  ({ giftDate, giftAmount, donor: "spouse", giftTaxBase, computedTax, giftTaxPaid: computedTax, isHeir: true }) as PriorGift;

const form = {
  ...INITIAL_FORM,
  giftDate: "2023-09-15",
  donor: "spouse",
  giftItems: [{ id: "c", category: "cash", name: "c", marketValue: 600_000_000 } as EstateItem],
  priorGifts: [row("2010-10-15", 597_600_000, 0, 0), row("2018-05-15", 600_000_000, 597_600_000, 119_280_000)],
} as FormState;

describe("[D2208-W] 776 drop-out — 결과 카드·신고서 ⑮ 문구", () => {
  const r = calcGiftTax(buildGiftTaxInput(form));
  const d = r.priorGiftCreditDetail!;

  it("TaxCreditBreakdownCard: 분자 「가산한 증여재산 과세표준」 597,600,000 · 「안분」 없음 · 보이는 값으로 한도 재계산 = 엔진 한도", () => {
    const s = txt(
      renderToStaticMarkup(
        createElement(TaxCreditBreakdownCard, {
          credit: r.creditDetail,
          taxBeforeCredit: r.creditDetail.totalComputedTaxWithSurcharge ?? r.computedTax,
          priorGiftCreditDetail: d,
          computedTax: r.computedTax,
        }),
      ),
    );
    expect(d.priorAddedTaxBase).toBe(597_600_000);
    expect(s).toContain("가산한 증여재산 과세표준");
    expect(s).toContain("597,600,000");
    expect(s).toContain(d.aggregatedTaxBase.toLocaleString("ko-KR"));
    expect(s).not.toContain("안분");
    expect(Number((BigInt(r.computedTax) * BigInt(d.priorAddedTaxBase)) / BigInt(d.aggregatedTaxBase))).toBe(d.creditLimit);
  });

  it("신고서 한도 행(세대생략 아님 12행 양식 ⑨ — 18행 양식 ⑮) 산식 문자열에 「안분」 없음", () => {
    // 한도 분자 라벨 「직전 ⑤」는 drop-out에서 가산 과세표준(= min(직전 ⑤, 가산 가액 합))과 다를 수 있다 — 기존 라벨, 이번 범위 밖(보고만)
    expect(r.filingFormRows.find((x) => x.label === "한도")?.amount).toBe(d.creditLimit);
    expect(r.filingFormRows.some((x) => (x.formula ?? "").includes("안분"))).toBe(false);
  });
});
