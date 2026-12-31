/**
 * U-06 (비상장주식 리뷰 2026-11-28 · major) — ⑧은 통과시키는데 ⑫ Zod가 400으로 막던 V2·V1 필수값.
 *
 * (A) 평가기준일 — 화면(CorporateInfoSection 「상속개시일·증여일 자동 적용」)·⑧(validateUnlistedStockV2)은
 *     상속개시일·증여일 fallback, ④에는 fallback이 없어 undefined → ⑫ z.coerce.date() 400.
 *     처리: ④가 같은 단일 헬퍼(injectUnlistedV2EvaluationDate → resolveUnlistedV2EvaluationDate)로 채운다.
 * (B) 화면이 fallback을 보여 주지 않는 필수값 — ⑧에 ⑫와 같은 검사를 넣어 화면에서 막는다(자동 채움 없음).
 *
 * 상속(④ = InheritanceTaxForm buildInput 파이프라인) · 증여 본 건 · 동시증여 추가 건(증여일이 건마다 다름).
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import { POST as GIFT } from "@/app/api/calc/gift/route";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { resolveUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");
const DEATH = "2025-06-30";
const GIFT_DATE = "2025-06-30";
const SUB_GIFT_DATE = "2025-05-15";

const V2: UnlistedStockValuationInput = {
  corpName: "㈜비상장",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d(DEATH),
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

/** 정식평가 카드 — 숨은 V1 기본값 0주 포함(StockValuationForm.handleAdd → 「정식평가」 전환 상태) */
const formal = (p: Partial<UnlistedStockValuationInput>): EstateItem =>
  ({
    id: "u",
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "formal",
    unlistedStockData: { totalShares: 0, ownedShares: 0, weightedNetIncome: 0, netAssetValue: 0, capitalizationRate: 0.1 },
    unlistedStockValuationV2: { ...V2, ...p },
  }) as unknown as EstateItem;

/** 간편평가 카드 — 새 카드 기본값에서 일부만 채운 상태 */
const simple = (p: { totalShares?: number; ownedShares?: number; capitalizationRate?: number }): EstateItem =>
  ({
    id: "u",
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000, ownedShares: 5_000, weightedNetIncome: 0,
      netAssetValue: 1_000_000_000, capitalizationRate: 0.1, ...p,
    },
  }) as unknown as EstateItem;

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;

/** 상속 ④ — InheritanceTaxForm buildInput의 비상장 단계(resolveActive → inject)와 같은 순서 */
const inhFourth = (item: EstateItem) =>
  injectUnlistedV2EvaluationDate(resolveActiveUnlistedValuation(item), DEATH);

const inhInput = (estateItem: EstateItem) =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [estateItem],
    funeralExpense: 0,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: [H],
    deductionInput: { heirs: [H] },
    creditInput: { isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;

const giftForm = (stockItems: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate: GIFT_DATE, donor: "father", stockItems, ...over,
});

const subForm = (stockItems: EstateItem[]): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate: SUB_GIFT_DATE, donor: "grandparent", stockItems };
};

/**
 * 추가 건 자산 — 입력된 평가기준일은 증여일로 맞춘다(U-25: 평가기준일 ≠ 증여일은 ⑧이 막는다 · 상증법 §60①).
 * 동시증여는 같은 날 증여라 추가 건의 증여일은 본 건의 것이다 — 추가 건에 남은 날짜(SUB_GIFT_DATE)는 쓰지 않는다.
 */
const atMainGiftDate = (item: EstateItem): EstateItem => {
  const v2 = v2Of(item);
  return v2?.evaluationDate
    ? ({ ...item, unlistedStockValuationV2: { ...v2, evaluationDate: d(GIFT_DATE) } } as unknown as EstateItem)
    : item;
};
const simForm = (item: EstateItem) =>
  giftForm([], { giftItems: [cash], simultaneousGiftForms: [subForm([atMainGiftDate(item)])] });
const simBody = (f: FormState) => {
  const inputs = buildSimultaneousGiftInputs(f);
  return { ...inputs[0], simultaneousGiftForms: inputs.slice(1) };
};

const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const zIssues = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.success ? [] : (r.error?.issues ?? []).map((i) => i.path.map(String).join("."));

async function post(handler: (req: NextRequest) => Promise<Response>, url: string, body: unknown) {
  const res = await handler(
    new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: await res.json() };
}
const postInh = (body: unknown) => post(INH, "http://localhost/api/calc/inheritance", body);
const postGift = (body: unknown) => post(GIFT, "http://localhost/api/calc/gift", body);

const v2Of = (item: EstateItem) => (item as { unlistedStockValuationV2?: UnlistedStockValuationInput }).unlistedStockValuationV2;
const withoutEvalDate = (item: EstateItem): EstateItem => {
  const v2 = v2Of(item);
  return v2 ? ({ ...item, unlistedStockValuationV2: { ...v2, evaluationDate: undefined } } as unknown as EstateItem) : item;
};

// ─────────────────────────────────────────────────────────────
// (A) 평가기준일 — ④ fallback
// ─────────────────────────────────────────────────────────────
describe("U-06 (A) V2 평가기준일 비움 → ④가 화면·⑧과 같은 fallback을 싣는다", () => {
  const cleared = formal({ evaluationDate: undefined });

  it("단일 헬퍼: 입력값 우선 · 비면 fallback · 문자열(이력 복원)도 받는다", () => {
    expect(resolveUnlistedV2EvaluationDate(d("2025-01-02"), DEATH)?.toISOString()).toBe("2025-01-02T00:00:00.000Z");
    expect(resolveUnlistedV2EvaluationDate(undefined, DEATH)?.toISOString()).toBe("2025-06-30T00:00:00.000Z");
    expect(resolveUnlistedV2EvaluationDate("2025-01-02T00:00:00.000Z", DEATH)?.toISOString()).toBe("2025-01-02T00:00:00.000Z");
    expect(resolveUnlistedV2EvaluationDate(undefined, undefined)).toBeUndefined();
  });

  it("상속: 종전 ④(strip만) ⑧ 통과 + route 400 evaluationDate → ④ inject 후 200 · 상속개시일 명시와 같은 결과", async () => {
    const before = resolveActiveUnlistedValuation(cleared);
    expect(validateInheritanceTaxInput(inhInput(before))).toBeNull();
    const r0 = await postInh(inhInput(before));
    expect(r0.status).toBe(400);
    expect(r0.json.issues.map((i: { path: string[] }) => i.path.join("."))).toContain(
      "estateItems.0.unlistedStockValuationV2.evaluationDate",
    );

    const after = inhFourth(cleared);
    expect(v2Of(after)?.evaluationDate?.toISOString()).toBe("2025-06-30T00:00:00.000Z");
    expect(validateInheritanceTaxInput(inhInput(after))).toBeNull();
    const r1 = await postInh(inhInput(after));
    expect(r1.status, JSON.stringify(r1.json).slice(0, 300)).toBe(200);
    const explicit = await postInh(inhInput(inhFourth(formal({ evaluationDate: d(DEATH) }))));
    expect(r1.json.result).toEqual(explicit.json.result);
    expect(r1.json.result.finalTax).toBeGreaterThan(0);
  });

  it("상속 ④ 실제 파이프라인(InheritanceTaxForm buildInput)이 상속개시일로 inject한 목록을 보낸다", () => {
    const src = readFileSync(join(process.cwd(), "components/calc/InheritanceTaxForm.tsx"), "utf8");
    expect(src).toMatch(
      /const allItems = buildInheritanceEngineItems\(\s*\[\.\.\.form\.estateItems, \.\.\.form\.stockItems\],\s*form\.deathDate \|\| undefined,?\s*\)/,
    );
    const [item] = buildInheritanceEngineItems([cleared], "2025-06-30");
    expect(v2Of(item)?.evaluationDate?.toISOString()).toBe("2025-06-30T00:00:00.000Z");
  });

  it("증여 본 건: 종전 ⑫ 400 → buildGiftTaxInput이 증여일을 싣고 200 · 증여일 명시와 같은 결과", async () => {
    const f = giftForm([cleared]);
    expect(validateStep(1, f)).toBeNull();
    const built = buildGiftTaxInput(f);
    expect(v2Of(built.giftItems[0])?.evaluationDate?.toISOString()).toBe("2025-06-30T00:00:00.000Z");

    const r0 = await postGift({ ...built, giftItems: built.giftItems.map(withoutEvalDate) });
    expect(r0.status).toBe(400);

    const r1 = await postGift(built);
    expect(r1.status, JSON.stringify(r1.json).slice(0, 300)).toBe(200);
    const explicit = await postGift(buildGiftTaxInput(giftForm([formal({ evaluationDate: d(GIFT_DATE) })])));
    expect(r1.json.result).toEqual(explicit.json.result);
  });

  it("동시증여 추가 건: 추가 건에 남은 날짜가 아니라 본 건 증여일로 채운다 — 같은 규칙", async () => {
    const f = simForm(cleared);
    expect(validateStep(3, f)).toBeNull();
    const body = simBody(f);
    expect(v2Of(body.simultaneousGiftForms[0].giftItems[0])?.evaluationDate?.toISOString()).toBe(
      "2025-06-30T00:00:00.000Z",
    );
    const r0 = await postGift({
      ...body,
      simultaneousGiftForms: body.simultaneousGiftForms.map((s) => ({ ...s, giftItems: s.giftItems.map(withoutEvalDate) })),
    });
    expect(r0.status).toBe(400);
    const r1 = await postGift(body);
    expect(r1.status, JSON.stringify(r1.json).slice(0, 300)).toBe(200);
    const explicit = await postGift(simBody(simForm(formal({ evaluationDate: d(GIFT_DATE) }))));
    expect(r1.json.simultaneousResults).toEqual(explicit.json.simultaneousResults);
  });

  it("⑧: fallback 날까지 없으면 ⑫처럼 막는다", () => {
    expect(validateUnlistedStockV2(cleared, {})).toBe(`비상장주식 "비상장" — 평가기준일을 입력해야 합니다.`);
  });
});

// ─────────────────────────────────────────────────────────────
// (B) 화면이 fallback을 보여 주지 않는 필수값 — ⑧ 차단
// ─────────────────────────────────────────────────────────────
type Cell = { label: string; item: EstateItem; zodPath: string; message: string };
const fy = V2.fiscalYears;
const CELLS: Cell[] = [
  { label: "법인명 비움(기본값 \"\")", item: formal({ corpName: "" }),
    zodPath: "unlistedStockValuationV2.corpName", message: "법인명을 입력해야 합니다." },
  { label: "보유 주식수 0(기본값)", item: formal({ ownedShares: 0 }),
    zodPath: "unlistedStockValuationV2.ownedShares", message: "보유 주식수를 1주 이상 입력해야 합니다." },
  { label: "1주당 액면가액 비움 → 0", item: formal({ faceValuePerShare: 0 }),
    zodPath: "unlistedStockValuationV2.faceValuePerShare", message: "1주당 액면가액을 입력해야 합니다." },
  { label: "발행주식총수 0(기본값)", item: formal({ totalShares: 0 }),
    zodPath: "unlistedStockValuationV2.totalShares", message: "발행주식총수를 1주 이상 입력해야 합니다." },
  { label: "2년전 사업연도 라벨 비움", item: formal({ fiscalYears: [fy[0], { ...fy[1], fiscalYearLabel: "" }, fy[2]] }),
    zodPath: "unlistedStockValuationV2.fiscalYears.1.fiscalYearLabel", message: "2년전 사업연도 라벨을 입력해야 합니다." },
  { label: "1년전 사업연도 개시일 > 종료일",
    item: formal({ fiscalYears: [{ ...fy[0], fiscalYearStartDate: d("2025-03-01") }, fy[1], fy[2]] }),
    zodPath: "unlistedStockValuationV2.fiscalYears.0.fiscalYearStartDate", message: "1년전 사업연도 개시일은 종료일 이전이어야 합니다." },
  { label: "기업공개 준비 토글 ON · 공모가 0(기본값)",
    item: formal({ preIpoListing: { publicOfferingPrice: 0, securitiesFilingDate: d(DEATH), taxKind: "inheritance", preparationType: "exchange_listing" } }),
    zodPath: "unlistedStockValuationV2.preIpoListing.publicOfferingPrice",
    message: "기업공개·상장신청 준비 중 평가의 공모가격(1주당)을 입력해야 합니다." },
  { label: "간편 V1 총 발행주식 수 0(기본값)", item: simple({ totalShares: 0 }),
    zodPath: "unlistedStockData.totalShares", message: "총 발행주식 수를 1주 이상 입력해야 합니다." },
  { label: "간편 V1 보유 주식 수 0(기본값)", item: simple({ ownedShares: 0 }),
    zodPath: "unlistedStockData.ownedShares", message: "피상속인·수증자 보유 주식 수를 1주 이상 입력해야 합니다." },
];
const msg = (m: string) => `비상장주식 "비상장" — ${m}`;

describe("U-06 (B) ⑫ 필수값 — ⑧ error와 ⑫ issue가 같은 칸", () => {
  it("전제: 정상 V2·V1은 ⑧·⑫ 모두 통과 (구별력)", () => {
    for (const item of [formal({}), simple({})]) {
      expect(validateInheritanceTaxInput(inhInput(inhFourth(item)))).toBeNull();
      expect(inheritanceTaxInputSchema.safeParse(json(inhInput(inhFourth(item)))).success).toBe(true);
      expect(validateStep(1, giftForm([item]))).toBeNull();
      expect(validateStep(3, simForm(item))).toBeNull();
      expect(giftSimultaneousRequestSchema.safeParse(json(simBody(simForm(item)))).success).toBe(true);
    }
  });

  it.each(CELLS)("$label — 상속", ({ item, zodPath, message }) => {
    const input = inhInput(inhFourth(item));
    expect(zIssues(inheritanceTaxInputSchema.safeParse(json(input)))).toContain(`estateItems.0.${zodPath}`);
    expect(validateInheritanceTaxInput(input)).toBe(msg(message));
  });

  it.each(CELLS)("$label — 증여 본 건", ({ item, zodPath, message }) => {
    const f = giftForm([item]);
    expect(zIssues(giftSimultaneousRequestSchema.safeParse(json(buildGiftTaxInput(f))))).toContain(`giftItems.0.${zodPath}`);
    expect(validateStep(1, f)).toBe(msg(message));
  });

  it.each(CELLS)("$label — 동시증여 추가 건", ({ item, zodPath, message }) => {
    const f = simForm(item);
    expect(zIssues(giftSimultaneousRequestSchema.safeParse(json(simBody(f))))).toContain(
      `simultaneousGiftForms.0.giftItems.0.${zodPath}`,
    );
    expect(validateStep(3, f)).toBe(`동시증여 건 1: ${msg(message)}`);
  });

  it("정식평가 카드의 숨은 V1 0주는 ⑧이 보지 않는다(화면에 칸 없음 · ④가 뺀다 · U-01)", () => {
    expect(validateUnlistedStockV2(formal({}), { evaluationDateFallback: DEATH })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
// 리뷰 후속 — ④ 입력값 보존 · 경계 · 상속 Step 1 숨은 V2(U-23)
// ─────────────────────────────────────────────────────────────
describe("U-06 리뷰 후속", () => {
  it("④ inject: 입력한 평가기준일은 상속개시일·증여일로 덮어쓰지 않는다", () => {
    const kept = injectUnlistedV2EvaluationDate(formal({ evaluationDate: d("2025-01-02") }), DEATH);
    expect(v2Of(kept)?.evaluationDate?.toISOString()).toBe("2025-01-02T00:00:00.000Z");
  });

  it("경계: 사업연도 개시일 = 종료일 · 간편 V1 저장 환원율(1%·100%·0.5%·150%)은 ⑧·⑫ 모두 통과 — 상증칙 §17 법정 10%라 엔진이 읽지 않는다(U-51)", () => {
    const items = [
      formal({ fiscalYears: [{ ...fy[0], fiscalYearStartDate: d("2024-12-31") }, fy[1], fy[2]] }),
      simple({ capitalizationRate: 0.01 }),
      simple({ capitalizationRate: 1 }),
      simple({ capitalizationRate: 0.005 }),
      simple({ capitalizationRate: 1.5 }),
    ];
    for (const item of items) {
      const input = inhInput(inhFourth(item));
      expect(validateInheritanceTaxInput(input)).toBeNull();
      expect(inheritanceTaxInputSchema.safeParse(json(input)).success).toBe(true);
      expect(validateStep(1, giftForm([item]))).toBeNull();
    }
  });

  it("상속 Step 1: 간편평가로 돌아간 카드의 숨은 미완성 V2는 막지 않는다 — 최종 ⑧·⑫와 같은 판정", () => {
    const hidden = (v2: Partial<UnlistedStockValuationInput>): EstateItem =>
      ({ ...simple({}), unlistedStockValuationV2: { ...V2, corpName: "", totalShares: 0, ownedShares: 0, ...v2 } }) as unknown as EstateItem;
    const step1 = (item: EstateItem) => collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: DEATH, stockItems: [item] });
    for (const item of [hidden({}), hidden({ businessStartDate: undefined })]) {
      expect(step1(item)).toEqual([]);
      const input = inhInput(inhFourth(item));
      expect(validateInheritanceTaxInput(input)).toBeNull();
      expect(inheritanceTaxInputSchema.safeParse(json(input)).success).toBe(true);
    }
    // 활성 모드 검사는 그대로 — 간편 V1 0주·정식 V2 법인명 비움은 Step 1에서 막힌다
    expect(step1(simple({ totalShares: 0 }))).toEqual([msg("총 발행주식 수를 1주 이상 입력해야 합니다.")]);
    expect(step1(formal({ corpName: "" }))).toEqual([msg("법인명을 입력해야 합니다.")]);
  });
});
