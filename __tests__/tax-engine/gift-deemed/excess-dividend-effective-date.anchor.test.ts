/**
 * §41의2 초과배당 — 시행일 하한. 법률 제13557호(2015.12.15.)로 신설, 부칙 §1 2016.1.1. 시행 ·
 * 부칙 §2 「이 법 시행 이후 상속이 개시되거나 증여받는 경우부터 적용」.
 * 종전에는 2015년 이전 배당도 §41의2로 계산했다.
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";

const run = (date: string) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 20_000_000_000 },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
  });

const form = (giftDate: string) =>
  ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate,
    edDonorRelationship: "lineal_ascendant_adult",
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: "20000000000" },
    ],
  }) as DeemedFormState;

describe("§41의2 시행일(2016.1.1.) 전 배당은 계산하지 않는다", () => {
  it("엔진: 2015-12-31 → 미적용 · 금액 0 · 사유에 시행일, 상세 계산 없음", () => {
    const r = run("2015-12-31");
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("2016.1.1.");
    expect(r.excessDividendDetail).toBeUndefined();
  });

  it("엔진: 2016-01-01 → 계산", () => {
    const r = run("2016-01-01");
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(10_000_000_000);
  });

  it("⑧: 2015-12-31 차단, 2016-01-01 통과", () => {
    expect(validateDeemedInput(form("2015-12-31"))).toContain("2016.1.1.");
    expect(validateDeemedInput(form("2016-01-01"))).toBeNull();
  });
});
