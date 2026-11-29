/**
 * U-21 남은 한계(Q-U21-1) anchor — 보유주식 행의 분모 무효(자기주식 ≥ 발행주식총수)·보유 주식수 > 발행 − 자기.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-21」 해결 줄 남은 한계
 *
 * 시나리오(U-21 문서): 평가대상 A 자산 1,110,000,000·부채 0·1,000주·§54④2호(lt3y).
 *   B 400/1,000주(40%) 상호출자(B가 A 200주 보유 · P 500,000,000 · d 100,000,000 · η 1,000 · 순자산단독).
 *   C 50/1,000주 장부 100,000,000 + 자기주식 칸만 바꾼다(상대 입력 있음·η 0·없음).
 *
 * 결함(종전): 분모 ≤ 0이면 공용 술어(isWithinTenPercentThreshold withinThreshold false → selectCrossHoldingInjectionTargets)는
 *   «주입 대상», 화면 ⑤(「발행주식총수 입력 필요」·상대 칸 숨김)와 ⑧(denom > 0 && …)은 «대상 아님».
 *   숨은 상대 입력이 세액에 들어갔다(1주당 1,363,736 · 주입액 253,736,000 · 상속 결정세액 191,692,176),
 *   η 0이면 ⑧ 통과 + ⑫ 400, 엔진 직접 호출은 「0으로 나눔」 throw.
 * 수정: 분모 무효 행은 술어상 대상 아님(isOverTenPercentHolding — ⑤·⑧·엔진 공용) + ⑧·⑫가 보이는 칸(보유 주식수·
 *   발행주식총수·자기주식 (분모제외))을 가리키는 같은 문구로 막는다(holdingShareCountConflictMessage).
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
import { isOverTenPercentHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { holdingShareCountConflictMessage } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";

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

const C_BASE: OtherUnlistedHolding = {
  rowId: "c", issuerCorpName: "C법인", holdingShares: 50, totalShares: 1_000, bookValue: 100_000_000,
};
const CP_VARIANTS: Record<string, Partial<OtherUnlistedHolding>> = {
  "상대 입력 있음": { counterparty: cp() },
  "상대 η 0": { counterparty: cp({ issuedShares: 0 }) },
  "상대 입력 없음": {},
};
const C = (treasuryShares: number, v: Partial<OtherUnlistedHolding>): OtherUnlistedHolding => ({ ...C_BASE, treasuryShares, ...v });
/** 분모 무효 — 0 · 음수 */
const INVALID_TREASURY = [1_000, 1_200];

const zIssues = (s: EstateItem) => {
  const z = unlistedStockValuationV2Schema.safeParse(JSON.parse(JSON.stringify(s.unlistedStockValuationV2)));
  return z.success ? [] : z.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const gift8 = (s: EstateItem) => stockValuationGateError({ giftItems: [], stockItems: [s], giftDate: "2024-01-20" });

describe("엔진 — 분모 무효 행은 주입 대상이 아니다(상대 입력 무시 = 상대 입력 없는 값)", () => {
  for (const t of INVALID_TREASURY) {
    for (const [label, v] of Object.entries(CP_VARIANTS)) {
      it(`🔑 자기주식 ${t}(분모 ${1_000 - t}) · ${label} → 1,369,565 · 주입액 259,565,200 · throw 없음(종전 1,363,736 · η 0 throw)`, () => {
        const c = C(t, v);
        expect(isOverTenPercentHolding(c)).toBe(false);
        expect(selectCrossHoldingInjectionTargets([B, c]).map((h) => h.rowId)).toEqual(["b"]);
        const r = evaluateUnlistedStockV2(v2([B, c]));
        expect(r.finalPerShareValue).toBe(1_369_565);
        expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(259_565_200);
        expect(r.crossHoldingReflection?.solution.perShareSupplementary.b).toBe(673_913);
        expect(r.crossHoldingReflection?.appliedHoldings.map((h) => h.rowId)).toEqual(["b"]);
      });
    }
  }

  it("경계: 분모 500(정확히 10%)은 대상 아님 — 1,369,565", () => {
    const c = C(500, { counterparty: cp() });
    expect(isOverTenPercentHolding(c)).toBe(false);
    expect(evaluateUnlistedStockV2(v2([B, c])).finalPerShareValue).toBe(1_369_565);
  });

  it("대조군: 분모 499(10.02%) 정상 행은 주입 대상 — 1,363,736 · 주입액 253,736,000 · η 0은 엔진 throw(⑧·⑫가 η 칸을 막는다)", () => {
    const c = C(501, { counterparty: cp() });
    expect(isOverTenPercentHolding(c)).toBe(true);
    const r = evaluateUnlistedStockV2(v2([B, c]));
    expect(r.finalPerShareValue).toBe(1_363_736);
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(253_736_000);
    expect(() => evaluateUnlistedStockV2(v2([B, C(501, { counterparty: cp({ issuedShares: 0 }) })]))).toThrow();
  });

  it("저장값은 지우지 않는다 — 평가·⑫ 뒤에도 C의 자기주식·상대 입력이 그대로", () => {
    const input = v2([B, C(1_000, { counterparty: cp() })]);
    evaluateUnlistedStockV2(input);
    unlistedStockValuationV2Schema.safeParse(JSON.parse(JSON.stringify(input)));
    expect(input.otherUnlistedHoldings?.[1]).toEqual(C(1_000, { counterparty: cp() }));
  });
});

describe("⑧ ↔ ⑫ — 같은 문구 · 보이는 칸", () => {
  for (const t of INVALID_TREASURY) {
    for (const [label, v] of Object.entries(CP_VARIANTS)) {
      it(`🔑 자기주식 ${t} · ${label} → ⑧ 상속·증여 차단 = ⑫ issue 1건(자기주식 칸 · 같은 문구 · η 칸 issue 없음)`, () => {
        const c = C(t, v);
        const msg = holdingShareCountConflictMessage(c);
        expect(msg).toBe(
          `보유 다른 비상장주식 "C법인"의 자기주식(${t.toLocaleString("ko-KR")}주)이 발행주식총수(1,000주) 이상입니다. ` +
            "발행주식총수·자기주식 (분모제외) 칸을 확인해야 합니다.",
        );
        const s = stock([B, c]);
        expect(validateUnlistedStockV2(s)).toBe(`비상장주식 "A법인 주식" — ${msg}`);
        expect(gift8(s)).toBe(`비상장주식 "A법인 주식" — ${msg}`);
        expect(zIssues(s)).toEqual([{ path: "otherUnlistedHoldings.1.treasuryShares", message: msg }]);
      });
    }
  }

  it("보유 주식수 > 발행 − 자기(50 > 1) → ⑧ = ⑫ 보유 주식수 칸 · 같은 문구", () => {
    const s = stock([B, C(999, { counterparty: cp() })]);
    const msg = "보유 다른 비상장주식 \"C법인\"의 보유 주식수(50주)가 발행주식총수에서 자기주식을 뺀 주식수(1주)보다 많습니다. " +
      "보유 주식수·발행주식총수·자기주식 (분모제외) 칸을 확인해야 합니다.";
    expect(validateUnlistedStockV2(s)).toBe(`비상장주식 "A법인 주식" — ${msg}`);
    expect(gift8(s)).toBe(`비상장주식 "A법인 주식" — ${msg}`);
    expect(zIssues(s)).toEqual([{ path: "otherUnlistedHoldings.1.holdingShares", message: msg }]);
  });

  it("경계: 보유 주식수 = 발행 − 자기(50 = 50)는 막지 않는다 · 분모 500·499 정상 행 통과", () => {
    for (const c of [C(950, {}), C(500, { counterparty: cp() }), C(501, {}), C(501, { counterparty: cp() })]) {
      const s = stock([B, c]);
      expect(holdingShareCountConflictMessage(c)).toBeNull();
      expect(validateUnlistedStockV2(s)).toBeNull();
      expect(gift8(s)).toBeNull();
      expect(zIssues(s)).toEqual([]);
    }
  });

  it("발행주식총수 0은 종전 필수 검사가 막는다(주식수 모순 문구 아님)", () => {
    const c: OtherUnlistedHolding = { ...C_BASE, totalShares: 0 };
    expect(holdingShareCountConflictMessage(c)).toBeNull();
    expect(validateUnlistedStockV2(stock([B, c]))).toContain("보유 주식수·발행주식총수를 입력해야 합니다");
    expect(zIssues(stock([B, c])).map((i) => i.path)).toEqual(["otherUnlistedHoldings.1.totalShares"]);
  });
});

describe("route — 상속·증여", () => {
  it("🔑 상속: 자기주식 1,000 + 상대 입력 → 400 · 자기주식 칸 issue(종전 200 · 191,692,176) / 분모 499 상대 입력 없음 → 200 · 193,388,415", async () => {
    const bad = await post(INH, "/api/calc/inheritance", inhBody(stock([B, C(1_000, { counterparty: cp() })])));
    expect(bad.status).toBe(400);
    expect(bad.json.issues.map((i: { path: string[] }) => i.path.join("."))).toEqual([
      "estateItems.0.unlistedStockValuationV2.otherUnlistedHoldings.1.treasuryShares",
    ]);
    const ok = await post(INH, "/api/calc/inheritance", inhBody(stock([B, C(501, {})])));
    expect(ok.status, JSON.stringify(ok.json).slice(0, 300)).toBe(200);
    expect(ok.json.result.valuationResults[0].valuatedAmount).toBe(1_369_565_000);
    expect(ok.json.result.finalTax).toBe(193_388_415);
  });

  it("증여(화면 ④): 자기주식 1,000 + 상대 η 0 → 400 · 자기주식 칸(η 칸 아님)", async () => {
    const r = await post(GIFT, "/api/calc/gift", giftBody(stock([B, C(1_000, { counterparty: cp({ issuedShares: 0 }) })])));
    expect(r.status).toBe(400);
    const paths: string[] = r.json.issues.map((i: { path: string[] }) => i.path.join("."));
    expect(paths.some((p) => p.endsWith("otherUnlistedHoldings.1.treasuryShares"))).toBe(true);
    expect(paths.some((p) => p.includes("counterparty"))).toBe(false);
  });
});
