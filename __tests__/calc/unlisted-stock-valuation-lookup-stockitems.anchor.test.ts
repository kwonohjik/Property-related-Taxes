/**
 * 비상장주식 이력 조회 모달 — **실제 저장 모양**에서 후보·금액이 잡히는가 (U-05 남은 한계 후속)
 *
 * 🔴 형제 테스트(`unlisted-stock-valuation-lookup.test.ts`·`UnlistedStockHistoryModal.test.tsx`·U-05 anchor)는
 *    inputData를 `{ estateItems: [주식] }`, resultData를 `{ estateValuations: [... breakdown: [{ value }]] }`로
 *    **손으로 심었다**. 엔진·마법사가 만든 적 없는 모양이라 두 결함이 모두 초록 뒤에 숨었다.
 *    [[feedback_fixture_default_masks_gate_defect]]
 *      1. 마법사 자동 저장은 `inputData: form`(폼 전체) — 주식은 `form.stockItems`에 있다
 *         (`InheritanceTaxForm.tsx`·`GiftTaxForm.tsx` useAutoSaveCalculation). 종전 추출은 estateItems·giftItems만 읽어 후보 0건.
 *      2. 자동 저장 `resultData: result`(엔진 결과) — 평가액 키는 `valuationResults`, breakdown 행은
 *         `CalculationStep { label, amount }`. 종전 읽기(estateValuations · value)는 금액 0.
 *    ⇒ 이 파일은 폼을 그대로 inputData로, route가 돌려준 result를 그대로 resultData로 쓴다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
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
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { filterUnlistedStockCandidates } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { toDate } from "@/lib/api/date-coerce";
import type { CalculationRecord } from "@/lib/storage/types";
import type { LocalTaxType } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PropertyValuationResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const d = (s: string) => toDate(s, "anchor");
const DEATH = "2025-06-30";
const GIFT_DATE = "2025-06-30";
const SUB_GIFT_DATE = "2025-05-15";

/** 엔진 실측(route 결과) — 순자산 131,589 · 순손익 366,660 · ⑥ 272,631 × 5,000주 */
const ENGINE_TOTAL = 1_363_155_000;
const ENGINE_PER_SHARE = 272_631;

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

/** 정식평가 카드 — 폼 state 그대로(Date 객체 · 숨은 V1 기본값 0주) */
const formal = (id: string, corpName = V2.corpName): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "formal",
    unlistedStockData: { totalShares: 0, ownedShares: 0, weightedNetIncome: 0, netAssetValue: 0, capitalizationRate: 0.1 },
    unlistedStockValuationV2: { ...V2, corpName },
  }) as unknown as EstateItem;

/** 간편평가로 돌아간 카드 — 잔존 V2가 남아 있다 */
const simpleStale = (id: string): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: "비상장",
    unlistedValuationMode: "simple",
    unlistedStockData: {
      totalShares: 10_000, ownedShares: 5_000, weightedNetIncome: 0,
      netAssetValue: 1_000_000_000, capitalizationRate: 0.1,
    },
    unlistedStockValuationV2: { ...V2 },
  }) as unknown as EstateItem;

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;

async function post(handler: (req: NextRequest) => Promise<Response>, url: string, body: unknown) {
  const res = await handler(
    new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  expect(res.status).toBe(200);
  return res.json();
}

/** 상속 폼 → route 결과(④ = InheritanceTaxForm buildInput의 estateItems + stockItems 병합 · resolveActive → inject) */
async function inheritanceRecordData(stockItems: EstateItem[]) {
  const form = { ...INH_INITIAL_FORM, deathDate: DEATH, estateItems: [cash], stockItems, heirs: [H] };
  const body = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [...form.estateItems, ...form.stockItems]
      .map(resolveActiveUnlistedValuation)
      .map((i) => injectUnlistedV2EvaluationDate(i, DEATH)),
    funeralExpense: 0,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: [H],
    deductionInput: { heirs: [H] },
    creditInput: { isFiledOnTime: true },
  };
  const json = await post(INH, "http://localhost/api/calc/inheritance", body);
  return { form, result: json.result as Record<string, unknown> };
}

const giftForm = (stockItems: EstateItem[], over: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, giftDate: GIFT_DATE, donor: "father", giftItems: [cash], stockItems, ...over,
});

const subForm = (stockItems: EstateItem[]): GiftSubFormState => {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate: SUB_GIFT_DATE, donor: "grandparent", stockItems };
};

/** 마법사 자동 저장과 같은 레코드 — inputData = 폼 전체, resultData = 건 0 엔진 결과 */
const record = (
  id: string,
  taxType: LocalTaxType,
  inputData: unknown,
  resultData: unknown,
): CalculationRecord => ({
  id,
  userId: "local-user",
  taxType,
  title: id,
  inputData: inputData as Record<string, unknown>,
  resultData: resultData as Record<string, unknown>,
  taxLawVersion: DEATH,
  linkedCalculationId: null,
  clientId: null,
  createdAt: "2025-07-01T00:00:00.000Z",
  updatedAt: "2025-07-01T00:00:00.000Z",
});

const engineAmountOf = (result: Record<string, unknown>, itemId: string) =>
  (result.valuationResults as PropertyValuationResult[]).find((v) => v.estateItemId === itemId)?.valuatedAmount;

const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("상속 마법사 저장 모양 — form.stockItems", () => {
  it("후보 1건 · 금액 = 그 이력의 엔진 평가액(valuationResults) · 1주당 ⑥ (수정 전 후보 0건)", async () => {
    const { form, result } = await inheritanceRecordData([formal("stk-inh")]);
    expect(engineAmountOf(result, "stk-inh")).toBe(ENGINE_TOTAL);
    expect(Object.keys(result)).not.toContain("estateValuations");

    const r = filterUnlistedStockCandidates([record("r-inh", "inheritance", form, result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.sourceTaxType, c.totalValuation, c.finalPerShareValue])).toEqual([
      ["r-inh-stk-inh", "inheritance", ENGINE_TOTAL, ENGINE_PER_SHARE],
    ]);
    expect(r.candidates[0].fullInput.corpName).toBe("㈜비상장");
    expect(r.warnings).toEqual([]);
  });

  it("JSON 왕복(백업 가져오기 — Date 문자열)도 같은 후보·금액", async () => {
    const { form, result } = await inheritanceRecordData([formal("stk-inh")]);
    const r = filterUnlistedStockCandidates([record("r-inh", "inheritance", json(form), json(result))], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.totalValuation, c.finalPerShareValue, c.evaluationDate])).toEqual([
      ["r-inh-stk-inh", ENGINE_TOTAL, ENGINE_PER_SHARE, DEATH],
    ]);
  });

  it("간편평가로 돌아간 카드(잔존 V2)는 stockItems에 있어도 후보가 아니다 — U-05 규칙 유지", async () => {
    const { form, result } = await inheritanceRecordData([simpleStale("stk-simple"), formal("stk-formal", "㈜정식")]);
    const r = filterUnlistedStockCandidates([record("r-inh", "inheritance", form, result)], null, undefined, []);
    expect(r.candidates.map((c) => c.calculationId)).toEqual(["r-inh-stk-formal"]);
    expect(r.warnings).toEqual([
      expect.objectContaining({ calculationId: "r-inh-stk-simple", reason: "input_missing" }),
    ]);
  });
});

describe("증여 마법사 저장 모양 — form.stockItems · 동시증여 추가 건", () => {
  it("단건: 후보 1건 · 금액 = 엔진 평가액 (수정 전 후보 0건)", async () => {
    const form = giftForm([formal("stk-gift")]);
    const json1 = await post(GIFT, "http://localhost/api/calc/gift", buildGiftTaxInput(form));
    expect(engineAmountOf(json1.result, "stk-gift")).toBe(ENGINE_TOTAL);

    const r = filterUnlistedStockCandidates([record("r-gift", "gift", form, json1.result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.sourceTaxType, c.totalValuation, c.finalPerShareValue])).toEqual([
      ["r-gift-stk-gift", "gift", ENGINE_TOTAL, ENGINE_PER_SHARE],
    ]);
  });

  it("동시증여: 추가 건 주식도 후보 · 금액은 없음(저장 resultData는 건 0 결과뿐 — 추정하지 않는다)", async () => {
    const form = giftForm([formal("stk-main")], { simultaneousGiftForms: [subForm([formal("stk-sub", "㈜추가")])] });
    const inputs = buildSimultaneousGiftInputs(form);
    const res = await post(GIFT, "http://localhost/api/calc/gift", { ...inputs[0], simultaneousGiftForms: inputs.slice(1) });
    // 추가 건 평가액은 응답 simultaneousResults에만 있고, 자동 저장 resultData(= result)에는 없다
    expect(engineAmountOf(res.result, "stk-sub")).toBeUndefined();
    expect(engineAmountOf(res.simultaneousResults[0], "stk-sub")).toBe(ENGINE_TOTAL);

    const r = filterUnlistedStockCandidates([record("r-sim", "gift", form, res.result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.corpName, c.totalValuation, c.finalPerShareValue])).toEqual([
      ["r-sim-stk-main", "㈜비상장", ENGINE_TOTAL, ENGINE_PER_SHARE],
      ["r-sim-stk-sub", "㈜추가", 0, 0],
    ]);
  });

  it("추가 건 항목 id가 건 0 결과에 있어도 그 금액을 빌려 쓰지 않는다", async () => {
    // 건 0 결과의 valuationResults에 같은 id가 있는 레코드 — 추가 건 금액으로 쓰면 다른 증여의 평가액이다
    const main = await post(GIFT, "http://localhost/api/calc/gift", buildGiftTaxInput(giftForm([formal("dup")])));
    const form = giftForm([], { simultaneousGiftForms: [subForm([formal("dup", "㈜추가")])] });
    const r = filterUnlistedStockCandidates([record("r-sim", "gift", form, main.result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.totalValuation])).toEqual([["r-sim-dup", 0]]);
  });
});

/** 평가기준일 칸을 비운 정식 카드 — 화면은 「상속개시일·증여일 자동 적용」, ④가 그 날을 싣는다(U-06) */
const formalNoDate = (id: string, corpName = V2.corpName): EstateItem => {
  const it = formal(id, corpName);
  return { ...it, unlistedStockValuationV2: { ...it.unlistedStockValuationV2!, evaluationDate: undefined } } as unknown as EstateItem;
};

describe("평가기준일을 비운 정식 카드 — ④와 같은 fallback(U-06)으로 후보", () => {
  it("상속: 후보 1건 · 평가기준일 = 상속개시일 · 금액 = 엔진 평가액 (수정 전 후보 0 · 「Date 필드 복원 실패」)", async () => {
    const { form, result } = await inheritanceRecordData([formalNoDate("stk-nodate")]);
    expect(engineAmountOf(result, "stk-nodate")).toBe(ENGINE_TOTAL);
    for (const f of [form, json(form)]) {
      const r = filterUnlistedStockCandidates([record("r-inh", "inheritance", f, json(result))], null, undefined, []);
      expect(r.candidates.map((c) => [c.calculationId, c.evaluationDate, c.totalValuation, c.finalPerShareValue])).toEqual([
        ["r-inh-stk-nodate", DEATH, ENGINE_TOTAL, ENGINE_PER_SHARE],
      ]);
      expect(r.warnings).toEqual([]);
    }
  });

  it("동시증여: 추가 건도 ④와 같이 첫 건 증여일 — 폼에 남은 옛 sub.giftDate를 쓰지 않는다", async () => {
    const form = giftForm([formalNoDate("stk-main")], {
      simultaneousGiftForms: [subForm([formalNoDate("stk-sub", "㈜추가")])],
    });
    const inputs = buildSimultaneousGiftInputs(form);
    const res = await post(GIFT, "http://localhost/api/calc/gift", { ...inputs[0], simultaneousGiftForms: inputs.slice(1) });
    expect(engineAmountOf(res.result, "stk-main")).toBe(ENGINE_TOTAL);

    const r = filterUnlistedStockCandidates([record("r-sim", "gift", json(form), res.result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.evaluationDate, c.totalValuation])).toEqual([
      ["r-sim-stk-main", GIFT_DATE, ENGINE_TOTAL],
      ["r-sim-stk-sub", GIFT_DATE, 0],
    ]);
    expect(inputs[1].giftDate).toBe(GIFT_DATE);
    expect(SUB_GIFT_DATE).not.toBe(GIFT_DATE);
  });

  it("fallback 날도 없으면(상속개시일 미입력) 후보가 아니다 — 날을 지어내지 않는다", () => {
    const form = { ...INH_INITIAL_FORM, deathDate: "", stockItems: [formalNoDate("stk-x")] };
    const r = filterUnlistedStockCandidates([record("r-x", "inheritance", form, {})], null, undefined, []);
    expect(r.candidates).toEqual([]);
    expect(r.warnings).toEqual([expect.objectContaining({ calculationId: "r-x-stk-x", reason: "input_missing" })]);
  });

  it("입력한 평가기준일은 fallback이 덮어쓰지 않는다", () => {
    const form = { ...INH_INITIAL_FORM, deathDate: "2025-12-31", stockItems: [formal("stk-own")] };
    const r = filterUnlistedStockCandidates([record("r-own", "inheritance", form, {})], null, undefined, []);
    expect(r.candidates.map((c) => c.evaluationDate)).toEqual([DEATH]);
  });
});

describe("레거시 모양 · 매칭 실패 · 범위 밖 이력", () => {
  it("레거시 {estateItems:[주식]} + 엔진 결과 → 후보 1건 · 엔진 평가액", async () => {
    const { result } = await inheritanceRecordData([formal("stk-leg")]);
    const r = filterUnlistedStockCandidates(
      [record("r-leg", "inheritance", { estateItems: [json(formal("stk-leg"))] }, result)],
      null,
      undefined,
      [],
    );
    expect(r.candidates.map((c) => [c.calculationId, c.totalValuation, c.finalPerShareValue])).toEqual([
      ["r-leg-stk-leg", ENGINE_TOTAL, ENGINE_PER_SHARE],
    ]);
  });

  it("레거시 {giftItems:[주식]}도 그대로 후보", () => {
    const r = filterUnlistedStockCandidates(
      [record("r-leg-g", "gift", { giftItems: [json(formal("g1"))] }, {})],
      null,
      undefined,
      [],
    );
    expect(r.candidates.map((c) => [c.calculationId, c.totalValuation])).toEqual([["r-leg-g-g1", 0]]);
  });

  it("resultData에 같은 id가 없으면 금액 없음(0) — 다른 항목 금액을 쓰지 않는다", async () => {
    const { form, result } = await inheritanceRecordData([formal("stk-inh")]);
    const renamed = { ...form, stockItems: [formal("stk-other")] };
    const r = filterUnlistedStockCandidates([record("r-inh", "inheritance", renamed, result)], null, undefined, []);
    expect(r.candidates.map((c) => [c.calculationId, c.totalValuation, c.finalPerShareValue])).toEqual([
      ["r-inh-stk-other", 0, 0],
    ]);
  });

  it("주식 평가 도구 이력(stock_valuation · {valuationDate, stockItems})은 후보 대상이 아니다 — Q6 범위(상속·증여) 유지", () => {
    const tool = { valuationDate: DEATH, stockItems: [formal("stk-tool")] };
    const toolResult = buildStockValuationResult(tool.stockItems, tool.valuationDate);
    expect(toolResult.items.map((i) => [i.id, i.valuationAmount])).toEqual([["stk-tool", ENGINE_TOTAL]]);
    const r = filterUnlistedStockCandidates([record("r-tool", "stock_valuation", tool, toolResult)], null, undefined, []);
    expect(r.candidates).toEqual([]);
  });
});
