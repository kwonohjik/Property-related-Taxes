/**
 * U-25 anchor (비상장주식 리뷰 2026-11-28 · 결정 (가) 2026-11-29) — 정식평가(V2) 평가기준일이 상속개시일·증여일과 다르면
 * 상속·증여 마법사 ⑧이 막고 고칠 칸(정식평가 1번 섹션 「평가대상 비상장법인」 평가기준일)을 안내한다.
 *
 * 법령: 상증법 §60① — 「상속개시일 또는 증여일(이하 "평가기준일"이라 한다) 현재의 시가」.
 * 종전: V2 evaluationDate는 정식평가를 처음 고를 때만 상속개시일·증여일로 채워지고(StockItemEditor handleModeChange),
 *   그 뒤 날짜를 고쳐도 남은 값으로 계산됐다(⑧·⑫ 모두 통과).
 * 지금: ⑧(ctx.requireEvaluationDateMatch — 상속 Step 1·④ 뒤 validateInheritanceTaxInput·증여 본 건·동시증여 추가 건)만 막는다.
 *   저장값은 지우지 않는다 · ⑫는 그대로(⑧이 더 엄격 — 막다른 길 없음) · 평가 도구는 플래그를 넘기지 않는다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { unlistedV2EvaluationDateMismatch } from "@/lib/calc/unlisted-valuation-mode";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");
const OLD = "2025-03-01";
const NEW = "2026-03-01";

const V2: UnlistedStockValuationInput = {
  corpName: "㈜비상장",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d(OLD),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 5_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2024", fiscalYearEndDate: d("2024-12-31"), taxableIncome: 500_000_000 },
    { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 300_000_000 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 100_000_000 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 1_000_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "large",
};
const formal = (evaluationDate: Date | undefined): EstateItem =>
  ({
    id: "u", category: "unlisted_stock", name: "비상장", unlistedValuationMode: "formal",
    unlistedStockValuationV2: { ...V2, evaluationDate },
  }) as unknown as EstateItem;

const MSG = (entered: string, base: string) =>
  `비상장주식 "비상장" — 평가기준일(${entered})이 상속개시일·증여일(${base})과 다릅니다(상증법 §60① — 평가기준일은 상속개시일 또는 증여일). 정식평가 1번 섹션 「평가대상 비상장법인」의 평가기준일 칸에서 고치세요.`;

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;
const inhInput = (item: EstateItem, deathDate: string) =>
  ({
    decedentType: "resident", deathDate,
    estateItems: [injectUnlistedV2EvaluationDate(resolveActiveUnlistedValuation(item), deathDate)],
    debts: 0, preGiftsWithin10Years: [], heirs: [H], deductionInput: { heirs: [H] }, creditInput: { isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
const giftForm = (stockItems: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate: NEW, donor: "father", stockItems, ...over,
});
const subForm = (stockItems: EstateItem[], giftDate: string): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate, donor: "grandparent", stockItems };
};
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("U-25 술어 — UTC 달력일 비교 · 칸 비움/기준일 없음은 판정 안 함", () => {
  it("같은 날(문자열 이력 복원 포함)은 null · 다른 날은 두 날짜", () => {
    expect(unlistedV2EvaluationDateMismatch(d(NEW), NEW)).toBeNull();
    expect(unlistedV2EvaluationDateMismatch("2026-03-01T00:00:00.000Z", NEW)).toBeNull();
    expect(unlistedV2EvaluationDateMismatch(d(OLD), NEW)).toEqual({ entered: OLD, base: NEW });
    expect(unlistedV2EvaluationDateMismatch(undefined, NEW)).toBeNull();
    expect(unlistedV2EvaluationDateMismatch(d(OLD), undefined)).toBeNull();
  });
});

describe("U-25 상속 — 상속개시일을 고친 뒤 남은 평가기준일", () => {
  const stale = formal(d(OLD));

  it("Step 1·④ 뒤 ⑧이 막고 고칠 칸을 안내한다 · 같은 날이면 통과(구별력)", () => {
    expect(collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: NEW, stockItems: [stale] })).toEqual([MSG(OLD, NEW)]);
    expect(validateInheritanceTaxInput(inhInput(stale, NEW))).toBe(MSG(OLD, NEW));
    expect(collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: OLD, stockItems: [stale] })).toEqual([]);
    expect(validateInheritanceTaxInput(inhInput(stale, OLD))).toBeNull();
  });

  it("칸을 비우면 상속개시일 fallback으로 통과(④가 채움) · 저장값은 ⑧이 지우지 않는다", () => {
    expect(validateInheritanceTaxInput(inhInput(formal(undefined), NEW))).toBeNull();
    const kept = injectUnlistedV2EvaluationDate(stale, NEW);
    expect((kept as { unlistedStockValuationV2: UnlistedStockValuationInput }).unlistedStockValuationV2.evaluationDate?.toISOString())
      .toBe("2025-03-01T00:00:00.000Z");
  });

  it("⑫는 이 검사를 하지 않는다(⑧이 더 엄격 — UI 통과 ↔ API 400 없음)", () => {
    expect(inheritanceTaxInputSchema.safeParse(json(inhInput(stale, NEW))).success).toBe(true);
  });

  it("평가 도구(플래그 없음)는 막지 않는다", () => {
    expect(validateUnlistedStockV2(stale, { evaluationDateFallback: NEW })).toBeNull();
    expect(validateUnlistedStockV2(stale, { evaluationDateFallback: NEW, requireEvaluationDateMatch: true })).toBe(MSG(OLD, NEW));
  });
});

describe("U-25 증여 — 본 건 증여일 · 동시증여 추가 건도 본 건 증여일(같은 날 증여)", () => {
  it("본 건: 증여일과 다르면 Step 1 차단 · 같으면 통과 · ⑫는 통과", () => {
    expect(validateStep(1, giftForm([formal(d(OLD))]))).toBe(MSG(OLD, NEW));
    expect(validateStep(1, giftForm([formal(d(NEW))]))).toBeNull();
    expect(giftSimultaneousRequestSchema.safeParse(json(buildGiftTaxInput(giftForm([formal(d(OLD))])))).success).toBe(true);
  });

  it("추가 건: 추가 건에 남은 날짜가 아니라 본 건 증여일과 비교한다", () => {
    const SUB = "2025-05-15";
    const sim = (item: EstateItem) =>
      giftForm([], { giftItems: [cash], simultaneousGiftForms: [subForm([item], SUB)] });
    expect(validateStep(3, sim(formal(d(NEW))))).toBeNull();
    expect(validateStep(3, sim(formal(d(SUB))))).toBe(`동시증여 건 1: ${MSG(SUB, NEW)}`);
  });
});

describe("U-25 증여 — 마지막 단계(계산) 재검사: 단계 표시줄로 Step 1을 건너뛰어도 막는다", () => {
  it("증여일을 고친 뒤 Step 3로 바로 가면 Step 3이 막는다 · 같은 날이면 통과(구별력)", () => {
    expect(validateStep(3, giftForm([formal(d(OLD))]))).toBe(MSG(OLD, NEW));
    expect(validateStep(3, giftForm([formal(d(NEW))]))).toBeNull();
    // 증여재산 칸(giftItems)의 V2도 같다
    expect(validateStep(3, giftForm([], { giftItems: [formal(d(OLD))] }))).toBe(MSG(OLD, NEW));
  });
});
