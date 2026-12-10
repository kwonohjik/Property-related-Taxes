/**
 * 무체재산권 fixed_yearly 후속 3건 (집행기준 64-59-4 (2) 후속).
 *  ① 동시증여 «추가 건» ⑧ — 주 건과 같은 재산 leaf 검증(⑫는 추가 건도 막는다 → UI 통과↔400 모순 금지)
 *  ② §22 금융재산 base — 폼 항목은 잔존연수 합성 후 엔진에 위임(종전 fixed=조용히 0원 · fixed_yearly=예외)
 *  ③ Zod 합성 잔존연수 20년 상한 — 엔진·inject의 clamp(20)와 일치
 * 잔존연수: 특허 출원 2015-07-01 · 평가기준일 2022-06-30 → 만료 2035-07-01 → 13년.
 */
import { describe, expect, it } from "vitest";

import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState, GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { resolveFormFinancialAssetValue } from "@/lib/calc/financial-deduction-resolver";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { resolveFinancialAssetValue } from "@/lib/tax-engine/inheritance-tax-financial-value";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const DATE = "2022-06-30";

const patent = (p: Partial<EstateItem>): EstateItem => ({
  id: "ip-1",
  category: "intangible_ip",
  name: "특허권",
  intangibleIpType: "patent",
  intangibleIncomeMode: "fixed_yearly",
  intangibleOriginDate: "2015-07-01",
  ...p,
});
const fill = (n: number, v = 15_000_000) => Array.from({ length: n }, () => v);

describe("① 동시증여 추가 건 ⑧ ↔ ⑫", () => {
  const sub = (items: EstateItem[]): GiftSubFormState =>
    ({ ...INITIAL_FORM, giftDate: DATE, donor: "grandparent", giftItems: items }) as GiftSubFormState;
  const form = (items: EstateItem[]): FormState => ({
    ...INITIAL_FORM,
    giftDate: DATE,
    donor: "sibling",
    giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }],
    simultaneousGiftForms: [sub(items)],
  });
  const zodPaths = (f: FormState): string[] => {
    const [base, ...rest] = buildSimultaneousGiftInputs(f);
    const parsed = giftSimultaneousRequestSchema.safeParse(
      JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })),
    );
    return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join("."));
  };

  it("잔존 13 · 길이 12 — ⑧이 막고 ⑫도 막는다", () => {
    const f = form([patent({ intangibleYearlyIncomes: fill(12) })]);
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: .*13년차 수입금액을 입력하세요/);
    expect(zodPaths(f).some((p) => p.includes("intangibleYearlyIncomes"))).toBe(true);
  });

  it("전부 0원 — ⑧·⑫ 모두 차단", () => {
    const f = form([patent({ intangibleYearlyIncomes: fill(13, 0) })]);
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: .*모두 0원/);
    expect(zodPaths(f).length).toBeGreaterThan(0);
  });

  it("잔존 13 · 길이 13 — ⑧·⑫ 모두 통과", () => {
    const f = form([patent({ intangibleYearlyIncomes: fill(13) })]);
    expect(validateStep(3, f)).toBeNull();
    expect(zodPaths(f)).toEqual([]);
  });

  it("주 건과 같은 leaf — 정기금 필수 입력 누락도 추가 건에서 막는다", () => {
    const f = form([{ id: "pp", category: "periodic_payment", name: "정기금" } as EstateItem]);
    expect(validateStep(3, f)).toMatch(/^동시증여 건 1: /);
    expect(zodPaths(f).length).toBeGreaterThan(0);
  });
});

describe("② §22 폼 항목 가액 — 잔존연수 합성", () => {
  // §22 적격: 사용자 명시 ON(화면 토글은 숨김이나 복원·이력 불러오기로 남을 수 있다)
  const fixedYearly = patent({
    intangibleYearlyIncomes: fill(13),
    isFinancialAssetForDeduction: true,
  });
  const fixed = patent({
    intangibleIncomeMode: "fixed",
    intangibleAnnualIncome: 15_000_000,
    isFinancialAssetForDeduction: true,
  });

  it("fixed — 합성 전 엔진 헬퍼는 0원, 폼 헬퍼는 교재 106,550,336원", () => {
    expect(resolveFinancialAssetValue(fixed, DATE)).toBe(0);
    expect(resolveFormFinancialAssetValue(fixed, DATE)).toBe(106_550_336);
  });

  it("fixed_yearly — 합성 전 엔진 헬퍼는 예외, 폼 헬퍼는 같은 값", () => {
    expect(() => resolveFinancialAssetValue(fixedYearly, DATE)).toThrow(/잔존연수가 0년/);
    expect(resolveFormFinancialAssetValue(fixedYearly, DATE)).toBe(106_550_336);
  });

  it("자동 기준액(suggest)도 예외 없이 같은 가액을 쓴다", () => {
    const s = suggestNetFinancialAssets([fixedYearly], undefined, DATE);
    expect(s.value).toBe(106_550_336);
  });
});

describe("③ Zod 합성 잔존연수 상한", () => {
  const withYears = (y: number) =>
    estateItemSchema.safeParse(
      patent({ intangibleIncomeMode: "fixed", intangibleAnnualIncome: 1_000_000, intangibleRemainingYears: y }),
    );
  it("20 통과 · 21 차단", () => {
    expect(withYears(20).success).toBe(true);
    expect(withYears(21).success).toBe(false);
  });
});
