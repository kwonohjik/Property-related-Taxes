/**
 * U-24 anchor (④·⑧·⑫·route) — 레거시 비상장 항목(모드 미저장 + V1·V2 공존)이 엔진과 같은 간편 모드로 ④·⑧을 지난다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-24」 · U-06 남은 한계 ③
 *
 * - 세액: 종전 ④(V1·V2 둘 다 전송)와 지금 ④(V2 strip)의 route 결정세액이 같다 — 엔진은 원래 V1으로 평가했다.
 *         숨은 V2에 §22② 최대주주 체크(isSection22MajorShareholder)가 남은 레거시도 ④가 그 체크를 직속 칸으로 이어받아
 *         (Q-U24-1 결정 b · resolveSection22MajorShareholder) 금융재산(상속세 및 증여세법 §22②)에서 계속 빠진다 — 결정세액 그대로.
 * - ⑧: 종전엔 숨은 V2(편집 화면은 간편)를 검사해 고칠 칸 없는 오류를 냈고, 숨은 V1 0주는 보지 않아 ⑫ 400이었다.
 *       지금은 활성 모드(간편)의 V1만 본다 — ⑧ 차단 ↔ ⑫ 차단, ⑧ 통과 ↔ ⑫ 통과.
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
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const V1 = {
  totalShares: 10_000,
  ownedShares: 10_000,
  weightedNetIncome: 0,
  netAssetValue: 400_000_000,
  capitalizationRate: 0.1,
  assetValueOnlyReason: "liquidation" as const,
};
/** 정식평가 카드 기본값(법인명 빈칸) — 레거시에서 한 번 켰다가 간편으로 돌아간 상태 */
const V2_DEFAULT = createDefaultUnlistedStockV2();

/** 사례 6 정식평가(V2 340,392,000원 — U-05 anchor와 같은 값) · 날짜는 이력 JSON 왕복처럼 문자열 */
const V2_CASE6 = {
  corpName: "㈜향기",
  businessStartDate: "2000-01-01",
  evaluationDate: "2024-01-20",
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: "2023-12-31", taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: "2022-12-31", taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: "2021-12-31", taxableIncome: -5_311_910 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 2_476_889_520, assetValuationDelta: 91_548_350,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 65_400_500, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_833_780_000, corporateTaxPayable: 32_627_890,
    farmingSurtax: 0, localIncomeTax: 3_262_780, dividendPayable: 0,
    retirementProvision: 445_785_000, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 301_770_000, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: true,
  companySize: "large",
};

/** 레거시 — 모드 미저장 + V1 + 숨은 V2(법인명 빈칸) */
const LEGACY: EstateItem = {
  id: "s1",
  category: "unlisted_stock",
  name: "가나 주식",
  marketValue: 0,
  unlistedStockData: V1,
  unlistedStockValuationV2: V2_DEFAULT,
} as EstateItem;
/** 레거시 — 숨은 V1이 0주 */
const LEGACY_V1_ZERO: EstateItem = { ...LEGACY, unlistedStockData: { ...V1, totalShares: 0, ownedShares: 0 } };
/** 레거시 — V2 없이 V1만(대조군: 종전에도 간편) */
const LEGACY_V1_ONLY: EstateItem = { ...LEGACY, unlistedStockValuationV2: undefined };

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
  estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: 1_000_000_000 }, s],
  preGiftsWithin10Years: [],
  heirs: [H],
  deductionInput: { heirs: [H] },
  creditInput: { isFiledOnTime: true },
});
const inhStep1 = (s: EstateItem) => collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: "2024-01-20", stockItems: [s] });
const giftGate = (s: EstateItem) => stockValuationGateError({ giftItems: [], stockItems: [s], giftDate: "2024-01-20" });

describe("U-24 ④ — 레거시는 V2를 빼고 보낸다 · 결정세액은 그대로", () => {
  it("🔑 상속: 종전 ④(V1 + 사례 6 V2 둘 다 전송) = 지금 ④(V1만) = V1만 대조군 · 평가액 400,000,000(V2 340,392,000 아님)", async () => {
    const legacyValidV2 = { ...LEGACY, unlistedStockValuationV2: V2_CASE6 } as unknown as EstateItem;
    const stripped = resolveActiveUnlistedValuation(legacyValidV2);
    expect(stripped.unlistedStockValuationV2).toBeUndefined();
    const before = await post(INH, "/api/calc/inheritance", inhBody(legacyValidV2));
    const after = await post(INH, "/api/calc/inheritance", inhBody(stripped));
    const v1Only = await post(INH, "/api/calc/inheritance", inhBody(LEGACY_V1_ONLY));
    for (const r of [before, after, v1Only]) {
      expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
      expect(r.json.result.valuationResults.find((v: { estateItemId: string }) => v.estateItemId === "s1").valuatedAmount).toBe(400_000_000);
    }
    expect(after.json.result.finalTax).toBeGreaterThan(0);
    expect(after.json.result.finalTax).toBe(before.json.result.finalTax);
    expect(after.json.result.finalTax).toBe(v1Only.json.result.finalTax);
  });

  it("증여 ④(buildGiftTaxInput) — 레거시의 숨은 V2를 싣지 않는다 · 200 · V1만과 같은 결정세액", async () => {
    const body = buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems: [LEGACY] });
    const item = (body.giftItems as EstateItem[]).find((g) => g.id === "s1")!;
    expect(item.unlistedStockValuationV2).toBeUndefined();
    expect(item.unlistedStockData).toEqual(V1);
    const r = await post(GIFT, "/api/calc/gift", body);
    const v1 = await post(GIFT, "/api/calc/gift", buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems: [LEGACY_V1_ONLY] }));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.json.result.finalTax).toBeGreaterThan(0);
    expect(r.json.result.finalTax).toBe(v1.json.result.finalTax);
  });
});

describe("U-24 ④ — 숨은 V2 §22② 최대주주 체크가 남은 레거시(Q-U24-1 b — 직속 칸으로 이어받기)", () => {
  const LEGACY_S22 = {
    ...LEGACY,
    unlistedStockValuationV2: { ...V2_CASE6, isSection22MajorShareholder: true },
  } as unknown as EstateItem;
  /** 화면 buildInput과 같이 ④ 뒤 항목으로 순금융재산 자동값을 낸다(InheritanceTaxForm autoAllItems → autoOrManual) */
  const run = async (s: EstateItem) => {
    const items = [
      { id: "f1", category: "financial", name: "예금", marketValue: 100_000_000 } as EstateItem,
      { id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 } as EstateItem,
      s,
    ];
    const netFinancialAssets = suggestNetFinancialAssets(items, undefined, "2024-01-20").value;
    const r = await post(INH, "/api/calc/inheritance", {
      ...inhBody(s),
      estateItems: items,
      deductionInput: { heirs: [H], netFinancialAssets },
    });
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    const res = r.json.result;
    return {
      netFinancialAssets,
      valuated: res.valuationResults.find((v: { estateItemId: string }) => v.estateItemId === "s1").valuatedAmount,
      taxBase: res.taxBase,
      finalTax: res.finalTax,
    };
  };

  it("🔑 종전 ④(V2 포함 — §22② 제외) = 지금 ④(V2 strip + 직속 칸 true 이어받기): 순금융 100,000,000 · 결정세액 999,100,000(b 전 V2 strip만 하던 때 500,000,000 · 968,060,000)", async () => {
    const before = await run(LEGACY_S22);
    const stripped = resolveActiveUnlistedValuation(LEGACY_S22);
    expect(stripped.unlistedStockValuationV2).toBeUndefined();
    expect(stripped.isSection22MajorShareholder).toBe(true);
    const after = await run(stripped);
    expect(before).toEqual({ netFinancialAssets: 100_000_000, valuated: 400_000_000, taxBase: 2_975_000_000, finalTax: 999_100_000 });
    expect(after).toEqual(before);
  });

  it("직속 칸을 명시적으로 끈 레거시(false) — 직속 값 우선: 금융재산 포함 · 순금융 500,000,000 · 결정세액 968,060,000", async () => {
    const off = { ...LEGACY_S22, isSection22MajorShareholder: false } as EstateItem;
    const stripped = resolveActiveUnlistedValuation(off);
    expect(stripped.isSection22MajorShareholder).toBe(false);
    expect(await run(stripped)).toEqual({ netFinancialAssets: 500_000_000, valuated: 400_000_000, taxBase: 2_895_000_000, finalTax: 968_060_000 });
  });

  it("편집 화면 직속 §22② 토글(item.isSection22MajorShareholder)을 켜면 ④ 뒤에도 제외 — 종전 결정세액과 같다", async () => {
    const direct = { ...LEGACY_S22, isSection22MajorShareholder: true } as EstateItem;
    expect((await run(resolveActiveUnlistedValuation(direct))).finalTax).toBe(999_100_000);
  });
});

describe("U-24 ⑧ ↔ ⑫ — 레거시는 간편 V1만 검사", () => {
  it("🔑 숨은 V2 법인명 빈칸 → 상속 Step 1·증여 ⑧ 통과(종전 「법인명을 입력해야 합니다」) ↔ ④ 뒤 ⑫ 200", async () => {
    expect(inhStep1(LEGACY)).toEqual([]);
    expect(giftGate(LEGACY)).toBeNull();
    const r = await post(INH, "/api/calc/inheritance", inhBody(resolveActiveUnlistedValuation(LEGACY)));
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  });

  it("🔑 숨은 V1 0주 → ⑧ 「총 발행주식 수」 차단(종전 통과) ↔ ④ 뒤 ⑫ 400 unlistedStockData.totalShares", async () => {
    expect(inhStep1(LEGACY_V1_ZERO).join()).toContain("총 발행주식 수를 1주 이상 입력해야 합니다");
    expect(giftGate(LEGACY_V1_ZERO)).toContain("총 발행주식 수를 1주 이상 입력해야 합니다");
    const r = await post(INH, "/api/calc/inheritance", inhBody(resolveActiveUnlistedValuation(LEGACY_V1_ZERO)));
    expect(r.status).toBe(400);
    const paths = (r.json.issues ?? []).map((i: { path: (string | number)[] }) => i.path.join("."));
    expect(paths).toContain("estateItems.1.unlistedStockData.totalShares");
  });

  it("새 항목 정식 명시 → 숨은 V1 0주는 보지 않고 V2를 검사(불변)", () => {
    const formal: EstateItem = { ...LEGACY_V1_ZERO, unlistedValuationMode: "formal" };
    expect(inhStep1(formal).join()).toContain("법인명을 입력해야 합니다");
    expect(giftGate(formal)).toContain("법인명을 입력해야 합니다");
  });
});
