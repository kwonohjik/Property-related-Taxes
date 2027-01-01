/**
 * 상속세 사전증여 정제본 — 엔진 입력(④ buildInput)과 결과 화면·PDF가 같은 값을 읽는가 (RO2612 확인 필요 2 리뷰 반영)
 *
 * 종전: buildInput만 applySpecialPriorGiftTaxMigration∘applyCorporateGiftTaxFallback을 거치고, 결과 화면
 * (InheritanceTaxResultView → PriorGiftSummaryTable·InheritanceFilingFormTable·PDF inputData)은 store의 form.priorGifts를
 * 그대로 읽었다. 예전 일반 산식 자동값이 남은 특례 행(가업 2012 20억)이면 명세 기납부 칸 628,000,000 · 엔진 공제 150,000,000.
 * 이제 두 곳 모두 normalizeInheritancePriorGifts를 쓴다 — 연결 지점은 InheritanceTaxForm.tsx 소스로 확인한다
 * (같은 방식: unlisted-fe8-zod-parity-u06.anchor.test.ts).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const special: PriorGift = {
  giftDate: "2012-06-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount: 2_000_000_000,
  giftTaxPaid: 628_000_000, // 예전 일반 산식 자동값
  specialTreatmentType: "family_business",
};
const corporate: PriorGift = {
  giftDate: "2020-06-01",
  isHeir: false,
  beneficiaryType: "corporate",
  giftAmount: 700_000_000,
  giftTaxPaid: 0,
};

describe("normalizeInheritancePriorGifts — 영리법인 fallback → 특례 행 예전 자동값 교체", () => {
  it("특례 행은 특례 자동값, 영리법인 미계산 행은 산출세액 상당액", () => {
    expect(autoComputePriorGiftTax(2_000_000_000, "lineal_descendant", "2012-06-01")).toBe(628_000_000);
    const out = normalizeInheritancePriorGifts([special, corporate]);
    expect(out[0].giftTaxPaid).toBe(150_000_000);
    expect(out[1].corporateGiftComputedTax).toBe(150_000_000);
  });
});

describe("InheritanceTaxForm — buildInput과 결과 화면이 같은 정제본을 쓴다", () => {
  const src = readFileSync(join(process.cwd(), "components/calc/InheritanceTaxForm.tsx"), "utf8");

  it("④ buildInput — preGiftsWithin10Years·creditInput.priorGifts가 정제본", () => {
    // 과소신고가 아니면 「신고 때 빠뜨린 사전증여」 표시만 뗀다(priorGiftsForFiling) — 나머지는 정제본 그대로
    expect(src).toMatch(/const normalizedPriorGifts = priorGiftsForFiling\(filingStatus, form\.isUnderReported, normalizeInheritancePriorGifts\(form\.priorGifts, form\.heirs\)\);/);
    expect(src).toMatch(/priorGifts: normalizedPriorGifts,/);
    expect(src).toMatch(/preGiftsWithin10Years: normalizedPriorGifts,/);
  });

  it("결과 화면(명세·원천자료 요약·PDF inputData)의 priorGifts도 정제본 — store 원본을 넘기지 않는다", () => {
    expect(src).toMatch(/priorGifts=\{normalizeInheritancePriorGifts\(form\.priorGifts, form\.heirs\)\}/);
    expect(src).not.toMatch(/priorGifts=\{form\.priorGifts\}/);
  });
});
