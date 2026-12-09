/**
 * 조특법 §30의5⑭·§30의6⑦ 중복 적용 배제 — 이번 증여일보다 뒤에 받은 다른 유형 특례 행은 배제 판정 밖 (RO2612 별건 1 리뷰 반영, 2026-12-10)
 *
 * 법문(KoreanLaw MCP 현행본 실독): §30의5⑭ 「제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다.」·§30의6⑦ 「제1항을 적용받는
 * 거주자는 제30조의5를 적용하지 아니한다.」 — 배제되는 것은 이미 다른 특례를 적용받은 거주자의 나중 특례다. 이번 증여보다 뒤에 받은
 * 특례 기록이 앞서 적용된 이번 특례를 소급해 없앨 근거는 법문에 없다(근거 없는 불리 적용 금지).
 *
 * 수정 전: 2015-01-15 가업승계 30억(영위 30년, 부) + 사전증여 목록 [창업 2018-06-01 3억] → 특례 불성립 · finalTax 918,000,000
 *          (그 행이 없으면 250,000,000). ⑤ 배제 안내·연부연납 15년 상한·⑧·⑫도 같은 술어라 함께 틀렸다.
 * 같은 날 행은 종전대로 배제 판정에 넣는다(어느 쪽이 먼저인지 알 수 없음 — 막을지·폴백할지는 확인 필요, 별도 판단).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftInstallmentFamilyBusinessSpecial } from "@/lib/calc/gift-installment";
import { giftFormSpecialExclusionPriors } from "@/lib/calc/gift-special-treatment-facts";
import { specialTreatmentExclusionNotice } from "@/lib/calc/gift-special-treatment-facts";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { specialTreatmentExclusionIssue } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE } from "@/lib/tax-engine/gift-family-business-asset-equivalent";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const EOK = 100_000_000;
const fbStock = (v: number): EstateItem =>
  ({
    id: "s",
    category: "unlisted_stock",
    name: "s",
    marketValue: v,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: v },
    corporateTotalAssets: v,
  }) as EstateItem;
const startupRow = (giftDate: string): PriorGift => ({
  giftDate,
  isHeir: false,
  giftAmount: 3 * EOK,
  giftTaxPaid: 0,
  donor: "father",
  specialTreatmentType: "startup",
  priorSpecialTaxPaid: 0,
});
const fbForm = (priorGifts: PriorGift[]): FormState => ({
  ...INITIAL_FORM,
  giftDate: "2015-01-15",
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: "30",
  specialTreatmentDoneeAge: "30",
  specialTreatmentDonorAge: "65",
  giftItems: [fbStock(30 * EOK)],
  priorGifts,
});

describe("이번 증여보다 뒤의 다른 유형 특례 행 — 배제 판정 밖", () => {
  it("엔진 — 2015 가업승계 30억 + 2018 창업 행 → 특례 성립, 그 행이 없을 때와 같은 250,000,000", () => {
    const later = calcGiftTax(buildGiftTaxInput(fbForm([startupRow("2018-06-01")])));
    const none = calcGiftTax(buildGiftTaxInput(fbForm([])));
    expect(none.finalTax).toBe(250_000_000);
    expect(later.specialTreatmentEligible).toBe(true);
    expect(later.finalTax).toBe(250_000_000);
    expect(later.warnings.some((w) => w.includes("§30의5⑬"))).toBe(false);
  });

  it("⑤ 배제 안내 없음 · 연부연납 15년 판정(특례 적격)도 행이 없을 때와 같다", () => {
    const f = fbForm([startupRow("2018-06-01")]);
    expect(specialTreatmentExclusionNotice(f, giftFormSpecialExclusionPriors(f))).toBeNull();
    const clean = fbForm([]);
    expect(giftInstallmentFamilyBusinessSpecial(f, giftFormSpecialExclusionPriors(f))).toBe(
      giftInstallmentFamilyBusinessSpecial(clean, giftFormSpecialExclusionPriors(clean)),
    );
  });

  it("⑧·⑫ 형제 경로 — 특례가 서므로 가업자산상당액 총자산 미입력을 둘 다 막는다(앞선 행이면 불성립이라 막지 않는다)", () => {
    const noAssets = (row: PriorGift): FormState => ({ ...fbForm([row]), giftItems: [{ ...fbStock(30 * EOK), corporateTotalAssets: undefined }] });
    const zod = (f: FormState) => {
      const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    const later = noAssets(startupRow("2018-06-01"));
    expect(validateStep(3, later)).toBe(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    expect(zod(later)).toContain(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    const earlier = noAssets(startupRow("2014-06-01"));
    expect(validateStep(3, earlier)).not.toBe(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
    expect(zod(earlier)).not.toContain(FAMILY_BUSINESS_TOTAL_ASSETS_MISSING_MESSAGE);
  });

  it("앞선 행은 종전대로 배제(2014 창업 행 → 불성립 · §30의5⑬), 같은 날 행도 종전대로 판정에 넣는다", () => {
    expect(specialTreatmentExclusionIssue("family_business", [{ giftDate: "2014-06-01", specialTreatmentType: "startup" }], "2015-01-15")).not.toBeNull();
    expect(specialTreatmentExclusionIssue("family_business", [{ giftDate: "2015-01-15", specialTreatmentType: "startup" }], "2015-01-15")).not.toBeNull();
    expect(specialTreatmentExclusionIssue("family_business", [{ giftDate: "2015-01-16", specialTreatmentType: "startup" }], "2015-01-15")).toBeNull();
    // 앞선 행과 뒤 행이 함께 있으면 경고가 인용하는 행은 앞선 행이다
    const both = specialTreatmentExclusionIssue(
      "family_business",
      [{ giftDate: "2018-06-01", specialTreatmentType: "startup" }, { giftDate: "2014-06-01", specialTreatmentType: "startup" }],
      "2015-01-15",
    );
    expect(both?.warning).toContain("사전증여 2014-06-01");
    expect(both?.warning).not.toContain("2018-06-01");
  });
});
