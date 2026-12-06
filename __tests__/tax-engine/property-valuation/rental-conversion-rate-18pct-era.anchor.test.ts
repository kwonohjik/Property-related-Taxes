import { describe, it, expect } from "vitest";
import { evaluateLand, evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import {
  RENTAL_CONVERSION_NO_PROVISION_NOTICE,
  RENTAL_CONVERSION_NO_RATE_NOTICE,
  rentalConversionNoRateNotice,
  rentalConversionRatePercent,
} from "@/lib/tax-engine/valuation/rental-conversion-rate";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 상증칙 §15의2 율 연혁 — 교재 「임대한 재산의 평가」 각주 「2009.4.22. 이전 상속·증여분은 18%」.
 *   1999.5.7. 신설(제79호) 100분의 18 → 2009.4.23. 전문개정(제74호) 100분의 12
 *   제74호 부칙 제2조: 「이 규칙 시행 후 상속이 개시되거나 증여받는 분부터 적용」
 *   1999.5.6. 이전: 1998.12.31. 이전은 법 §61에 임대 평가 규정이 없고(§61⑦은 1999.1.1. 이후 상속·증여분부터),
 *   1999.1.1.~5.6.은 영 §50⑦(1998.12.31. 신설)이 위임한 율이 없다(제79호 부칙에 소급 적용 없음) → 환산하지 않는다.
 *   안내는 시기별 확정 문구 — 「확인 필요」 없음.
 *
 * 교재 토지(공시지가 3억 · 보증금 2억 · 월세 300만):
 *   12% — 2억 + 3,600만 ÷ 12% = 5억 / 18% — 2억 + 3,600만 ÷ 18% = 4억
 */
const land: EstateItem = {
  id: "tb-land",
  name: "임대 토지",
  category: "real_estate_land",
  standardPrice: 300_000_000,
  leaseDeposit: 200_000_000,
  monthlyRent: 3_000_000,
};

const conversionRow = (r: ReturnType<typeof evaluateLand>) =>
  r.breakdown.find((b) => b.label === "§61⑤ 임대료환산가액 적용");

describe("§61⑤ 임대료 환산율 — 평가기준일별 12%·18%", () => {
  it("율 경계: 1999.5.6. 없음 · 1999.5.7. 18 · 2009.4.22. 18 · 2009.4.23. 12 · 미상 12", () => {
    expect(rentalConversionRatePercent("1999-05-06")).toBeNull();
    expect(rentalConversionRatePercent("1999-05-07")).toBe(18);
    expect(rentalConversionRatePercent("2009-04-22")).toBe(18);
    expect(rentalConversionRatePercent("2009-04-23")).toBe(12);
    expect(rentalConversionRatePercent(undefined)).toBe(12);
  });

  it("2009.4.22. 상속·증여 — 2억 + 3,600만 ÷ 18% = 400,000,000 (행 안내에 18%)", () => {
    const r = evaluateLand(land, "2009-04-22");
    expect(r.valuatedAmount).toBe(400_000_000);
    expect(conversionRow(r)?.amount).toBe(400_000_000);
    expect(conversionRow(r)?.note).toContain("÷ 18%");
  });

  it("2009.4.23. 상속·증여 — 12%로 500,000,000 (교재 본문 값)", () => {
    const r = evaluateLand(land, "2009-04-23");
    expect(r.valuatedAmount).toBe(500_000_000);
    expect(conversionRow(r)?.note).toContain("÷ 12%");
  });

  it("18% 시기에도 §66 담보채권액이 크면 그 값 — Max(4억, 2억 + 3.2억) = 520,000,000", () => {
    const r = evaluateLand({ ...land, mortgageAmount: 320_000_000 }, "2008-06-01");
    expect(r.valuatedAmount).toBe(520_000_000);
    expect(conversionRow(r)?.amount).toBe(400_000_000);
  });

  it("1999.1.1.~5.6. — 환산하지 않고 보충평가 3억 · 율 미시행 확정 안내", () => {
    const r = evaluateLand(land, "1999-05-06");
    expect(r.valuatedAmount).toBe(300_000_000);
    expect(conversionRow(r)).toBeUndefined();
    expect(r.warnings).toContain(RENTAL_CONVERSION_NO_RATE_NOTICE);
    expect(r.warnings).not.toContain(RENTAL_CONVERSION_NO_PROVISION_NOTICE);
  });

  it("1998.12.31. 이전 — 환산하지 않고 보충평가 3억 · 규정 없음 확정 안내", () => {
    const r = evaluateLand(land, "1998-12-31");
    expect(r.valuatedAmount).toBe(300_000_000);
    expect(conversionRow(r)).toBeUndefined();
    expect(r.warnings).toContain(RENTAL_CONVERSION_NO_PROVISION_NOTICE);
    expect(r.warnings).not.toContain(RENTAL_CONVERSION_NO_RATE_NOTICE);
  });

  it("안내 경계: 1998.12.31. 규정 없음 · 1999.1.1.·5.6. 율 없음 · 5.7. 이후 없음 · 「확인 필요」 문구 없음", () => {
    expect(rentalConversionNoRateNotice("1998-12-31")).toBe(RENTAL_CONVERSION_NO_PROVISION_NOTICE);
    expect(rentalConversionNoRateNotice("1999-01-01")).toBe(RENTAL_CONVERSION_NO_RATE_NOTICE);
    expect(rentalConversionNoRateNotice("1999-05-06")).toBe(RENTAL_CONVERSION_NO_RATE_NOTICE);
    expect(rentalConversionNoRateNotice("1999-05-07")).toBeNull();
    expect(rentalConversionNoRateNotice(undefined)).toBeNull();
    for (const n of [RENTAL_CONVERSION_NO_PROVISION_NOTICE, RENTAL_CONVERSION_NO_RATE_NOTICE]) {
      expect(n).not.toContain("확인 필요");
    }
  });

  it("월세가 없으면 율이 없는 시기라도 안내를 띄우지 않는다", () => {
    const r = evaluateLand({ ...land, monthlyRent: undefined }, "1998-01-01");
    expect(r.warnings).not.toContain(RENTAL_CONVERSION_NO_RATE_NOTICE);
    expect(r.warnings).not.toContain(RENTAL_CONVERSION_NO_PROVISION_NOTICE);
  });

  it("엔진 일괄 평가(상속·증여 경로)와 화면 미리보기가 평가기준일을 실어 같은 값", () => {
    expect(evaluateAllEstateItems([land], "2008-06-01")[0]?.valuatedAmount).toBe(400_000_000);
    expect(computeEffectiveValuation(land, "2008-06-01")).toBe(400_000_000);
    expect(computeEffectiveValuation(land, "2022-04-25")).toBe(500_000_000);
  });
});
