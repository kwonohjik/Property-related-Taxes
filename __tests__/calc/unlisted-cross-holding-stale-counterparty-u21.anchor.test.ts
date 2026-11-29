/**
 * U-21 anchor — 보유비율 10% 이하로 바뀐 행에 남은 상호출자 상대 입력(counterparty)은 세액·검증에 닿지 않는다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-21」 · U-06 남은 한계 ①
 *
 * 시나리오(문서): 평가대상 A 자산 1,110,000,000(B 장부 10,000,000 + C 장부 100,000,000 포함)·부채 0·1,000주·§54④2호(lt3y).
 *   B 400/1,000주(40%) 상호출자(B가 A 200주 보유 · P 500,000,000 · d 100,000,000 · η 1,000 · 순자산단독).
 *   C 50/1,000주(5%) 장부 100,000,000 — 화면에서 10% 이하로 고친 뒤 상대 입력이 남아 있다(칸은 숨겨짐·값은 보존).
 *
 * 결함(종전): 엔진 crossHoldingBook이 counterparty만 보고 C 장부가를 TARGET 순자산에서 뺐다 → 1주당 1,360,869 ·
 *   B 652,173 · 주입액 250,869,200(8,696원 과소). 상대 η 0이 남으면 ⑧ 통과 + ⑫ 400.
 * 수정: 엔진·⑫가 연립식과 같은 술어(selectCrossHoldingInjectionTargets)로 그 행의 상대 입력을 무시한다 — 저장값은 그대로.
 * 법령: 상속세 및 증여세법 시행령 §55①(자산은 법 §60~§66 평가액 — 10% 이하 행은 장부가 그대로 자산에 남는다).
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
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import type { OtherUnlistedCounterparty } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";

const cp = (o: Partial<OtherUnlistedCounterparty> = {}): OtherUnlistedCounterparty => ({
  netAssetExStock: 500_000_000,
  totalLiabilities: 100_000_000,
  issuedShares: 1_000,
  netIncomePerShare: 0,
  isRealEstateHeavy: false,
  netAssetOnly: true,
  crossHeldOfTarget: 200,
  ...o,
});
const B: OtherUnlistedHolding = {
  rowId: "b", issuerCorpName: "B법인", holdingShares: 400, totalShares: 1_000, bookValue: 10_000_000, counterparty: cp(),
};
const C_NO_CP: OtherUnlistedHolding = {
  rowId: "c", issuerCorpName: "C법인", holdingShares: 50, totalShares: 1_000, bookValue: 100_000_000,
};
const C_STALE: OtherUnlistedHolding = { ...C_NO_CP, counterparty: cp() };
/** U-06 남은 한계 ① — 숨은 상대 칸에 η 0이 남은 행 */
const C_STALE_ETA0: OtherUnlistedHolding = { ...C_NO_CP, counterparty: cp({ issuedShares: 0 }) };

function v2(holdings: OtherUnlistedHolding[]): UnlistedStockValuationInput {
  return {
    corpName: "A법인",
    businessStartDate: toDate("2000-01-01", "businessStartDate"),
    evaluationDate: toDate("2024-01-20", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 1_000,
    ownedShares: 1_000,
    isRealEstateHeavy: false,
    netAssetOnlyReason: "lt3y",
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fy1"), taxableIncome: 0 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fy2"), taxableIncome: 0 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fy3"), taxableIncome: 0 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 1_110_000_000, assetValuationDelta: 0,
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
    companySize: "small",
    otherUnlistedHoldings: holdings,
  };
}

const stock = (holdings: OtherUnlistedHolding[]): EstateItem =>
  ({
    id: "s1",
    category: "unlisted_stock",
    name: "A법인 주식",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: v2(holdings),
  }) as EstateItem;

type Handler = (req: NextRequest) => Promise<Response>;
async function post(h: Handler, url: string, body: unknown) {
  const res = await h(
    new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
const inhBody = (s: EstateItem) => ({
  decedentType: "resident",
  deathDate: "2024-01-20",
  estateItems: [s],
  preGiftsWithin10Years: [],
  heirs: [H],
  deductionInput: { heirs: [H] },
  creditInput: { isFiledOnTime: true },
});
// 화면 ④ 변환 그대로(buildGiftTaxInput) — 날짜는 JSON 왕복 문자열
const giftBody = (s: EstateItem) =>
  buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems: [s] });

describe("U-21 엔진 — 10% 이하 행의 잔존 상대 입력 유무로 평가액이 같다", () => {
  it("상대 입력 없음 = 1주당 1,369,565 · B 673,913 · 주입액 259,565,200", () => {
    const r = evaluateUnlistedStockV2(v2([B, C_NO_CP]));
    expect(r.finalPerShareValue).toBe(1_369_565);
    expect(r.totalValuation).toBe(1_369_565_000);
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(259_565_200);
    expect(r.crossHoldingReflection?.solution.perShareSupplementary.b).toBe(673_913);
  });

  it("🔑 잔존 상대 입력(정상값·η 0) = 같은 값(종전 1,360,869 · B 652,173 · 주입액 250,869,200)", () => {
    for (const c of [C_STALE, C_STALE_ETA0]) {
      const r = evaluateUnlistedStockV2(v2([B, c]));
      expect(r.finalPerShareValue).toBe(1_369_565);
      expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(259_565_200);
      expect(r.crossHoldingReflection?.solution.perShareSupplementary.b).toBe(673_913);
      expect(r.crossHoldingReflection?.appliedHoldings.map((h) => h.rowId)).toEqual(["b"]);
    }
  });

  it("저장값은 지우지 않는다 — 평가 뒤에도 C의 상대 입력이 남아 있다", () => {
    const input = v2([B, C_STALE]);
    evaluateUnlistedStockV2(input);
    unlistedStockValuationV2Schema.parse(JSON.parse(JSON.stringify(input)));
    expect(input.otherUnlistedHoldings?.[1].counterparty).toEqual(cp());
  });
});

describe("U-21 ⑧ ↔ ⑫ — 숨은 상대 칸은 둘 다 보지 않는다(η 0 포함)", () => {
  it("🔑 C 잔존 η 0 → ⑧ 상속·증여 통과 ↔ ⑫ 통과(종전 ⑫ issue otherUnlistedHoldings.1.counterparty.issuedShares)", () => {
    const s = stock([B, C_STALE_ETA0]);
    expect(validateUnlistedStockV2(s)).toBeNull();
    expect(stockValuationGateError({ giftItems: [], stockItems: [s], giftDate: "2024-01-20" })).toBeNull();
    const z = unlistedStockValuationV2Schema.safeParse(JSON.parse(JSON.stringify(s.unlistedStockValuationV2)));
    expect(z.success, JSON.stringify(z.error?.issues)).toBe(true);
  });

  it("대조군: 10% 초과 행(B)의 η 0은 ⑧·⑫ 모두 막는다", () => {
    const s = stock([{ ...B, counterparty: cp({ issuedShares: 0 }) }, C_NO_CP]);
    expect(validateUnlistedStockV2(s)).toContain("발행주식총수(η)");
    const z = unlistedStockValuationV2Schema.safeParse(JSON.parse(JSON.stringify(s.unlistedStockValuationV2)));
    expect(z.success).toBe(false);
    expect(z.error?.issues.map((i) => i.path.join("."))).toEqual(["otherUnlistedHoldings.0.counterparty.issuedShares"]);
  });

  it("대조군: 숫자가 아닌 보유 주식수는 술어가 대상으로 남겨 ⑫가 그 칸을 막는다", () => {
    const raw = JSON.parse(JSON.stringify(v2([B, C_STALE])));
    raw.otherUnlistedHoldings[1].holdingShares = "50";
    const z = unlistedStockValuationV2Schema.safeParse(raw);
    expect(z.success).toBe(false);
    expect(z.error?.issues.map((i) => i.path.join("."))).toContain("otherUnlistedHoldings.1.holdingShares");
  });
});

describe("U-21 route — 상속·증여", () => {
  it("🔑 상속: 상대 입력 없음·잔존·잔존 η 0 모두 200 · 평가액 1,369,565,000 · 결정세액 193,388,415(종전 잔존 190,857,879 · η 0은 400)", async () => {
    for (const c of [C_NO_CP, C_STALE, C_STALE_ETA0]) {
      const r = await post(INH, "/api/calc/inheritance", inhBody(stock([B, c])));
      expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
      expect(r.json.result.valuationResults[0].valuatedAmount).toBe(1_369_565_000);
      expect(r.json.result.finalTax).toBe(193_388_415);
    }
  });

  it("증여(화면 ④): 잔존 η 0 = 200 · 상대 입력 없음과 같은 결정세액", async () => {
    const none = await post(GIFT, "/api/calc/gift", giftBody(stock([B, C_NO_CP])));
    const stale = await post(GIFT, "/api/calc/gift", giftBody(stock([B, C_STALE_ETA0])));
    expect(none.status, JSON.stringify(none.json).slice(0, 300)).toBe(200);
    expect(stale.status, JSON.stringify(stale.json).slice(0, 300)).toBe(200);
    expect(none.json.result.finalTax).toBeGreaterThan(0);
    expect(stale.json.result.finalTax).toBe(none.json.result.finalTax);
  });
});
