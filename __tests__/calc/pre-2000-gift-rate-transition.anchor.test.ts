/**
 * 법률 제6048호(1999.12.28.) 부칙 §5 1호 — 2000.1.1. 전 증여분 30억원 초과 합산은 계산하지 않고 막는다 (2026-12-08)
 *
 * 2호(그 전 증여분 30억 이하)는 현행 §26 세액과 같아 막지 않는다. 합산되는 회차만 센다
 * (상속 `isWithin13Cutoff` · 증여 `aggregatePriorGiftsForGift` — 엔진과 같은 판정).
 */
import { describe, expect, it } from "vitest";
import { inheritancePre2000GiftsOver30B } from "@/lib/calc/pre-2000-gift-rate-transition";
import { giftPre2000GiftsOver30B } from "@/lib/calc/pre-2000-gift-rate-transition";
import { PRE_2000_GIFTS_OVER_30B_MESSAGE } from "@/lib/calc/pre-2000-gift-rate-transition";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const heirGift = (giftDate: string, giftAmount: number): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  giftAmount,
  giftTaxPaid: 0,
});

const fatherGift = (giftDate: string, giftAmount: number): PriorGift => ({
  giftDate,
  isHeir: true,
  giftAmount,
  giftTaxPaid: 0,
  donor: "father",
});

describe("상속 — 2000.1.1. 이후 상속개시", () => {
  it("TR-1 1999 증여 31억(상속인·10년 안) → 차단 · 30억 정확히는 2호라 통과", () => {
    expect(inheritancePre2000GiftsOver30B("2005-06-01", [heirGift("1999-03-01", 3_100_000_000)])).toBe(true);
    expect(inheritancePre2000GiftsOver30B("2005-06-01", [heirGift("1999-03-01", 3_000_000_000)])).toBe(false);
  });

  it("TR-2 2000.1.1. 이후 증여분은 세지 않는다 · 1999.12.31. 상속개시는 종전 표라 대상 아님", () => {
    expect(inheritancePre2000GiftsOver30B("2005-06-01", [heirGift("2000-01-01", 3_100_000_000)])).toBe(false);
    expect(inheritancePre2000GiftsOver30B("1999-12-31", [heirGift("1999-03-01", 3_100_000_000)])).toBe(false);
  });

  it("TR-3 합산기간 밖 회차(상속인 10년 경과)는 세지 않는다", () => {
    expect(inheritancePre2000GiftsOver30B("2010-06-01", [heirGift("1999-03-01", 3_100_000_000)])).toBe(false);
  });

  it("TR-4 ⑧ validateInheritanceTaxInput가 같은 메시지로 막는다", () => {
    const input = {
      deathDate: "2005-06-01",
      estateItems: [],
      // 1998.12.31. 이전 증여분은 종전 5년(법률 제5582호 부칙 ④)이라 2005 상속에서 1998-03-01은 합산기간 밖 — 1999년 회차 둘로 30억 초과
      preGiftsWithin10Years: [heirGift("1999-03-01", 2_000_000_000), heirGift("1999-06-01", 1_500_000_000)],
    } as unknown as InheritanceTaxInput;
    expect(validateInheritanceTaxInput(input)).toBe(PRE_2000_GIFTS_OVER_30B_MESSAGE);
  });
});

describe("증여 — 2000.1.1. 이후 증여", () => {
  it("TG-1 같은 증여자 1999 증여 31억 → 차단", () => {
    expect(giftPre2000GiftsOver30B("2005-06-01", "father", [fatherGift("1999-06-01", 3_100_000_000)])).toBe(true);
  });

  it("TG-2 다른 증여자 그룹 회차는 합산되지 않아 세지 않는다", () => {
    expect(giftPre2000GiftsOver30B("2005-06-01", "sibling", [fatherGift("1999-06-01", 3_100_000_000)])).toBe(false);
  });

  it("TG-3 1999.1.1. 전 증여분은 종전 5년 — 기간이 지났으면 세지 않고, 안이면 센다", () => {
    expect(giftPre2000GiftsOver30B("2005-06-01", "father", [fatherGift("1998-06-01", 3_100_000_000)])).toBe(false);
    expect(giftPre2000GiftsOver30B("2002-06-01", "father", [fatherGift("1998-06-01", 3_100_000_000)])).toBe(true);
  });

  it("TG-4 증여자 미선택 · 사전증여 없음 → 판정하지 않음", () => {
    expect(giftPre2000GiftsOver30B("2005-06-01", "", [fatherGift("1999-06-01", 3_100_000_000)])).toBe(false);
    expect(giftPre2000GiftsOver30B("2005-06-01", "father", [])).toBe(false);
  });
});
