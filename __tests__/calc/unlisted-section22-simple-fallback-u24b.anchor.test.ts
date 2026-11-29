/**
 * U-24 후속 anchor (Q-U24-1 결정 b) — 간편 판정 비상장주식이 숨은 V2의 §22② 최대주주 체크를 이어받는다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-24」 Q-U24-1
 * 법령: 상속세 및 증여세법 §22② — 최대주주 보유 주식등은 금융재산에 「포함되지 아니한다」(평가 방식과 무관한 보유자 사실).
 *
 * 규칙(resolveSection22MajorShareholder 단일 소스): 간편 판정(명시 simple · mode 미저장 레거시 V1 우선)이면
 *   직속 칸(item.isSection22MajorShareholder) 명시값 우선 · 미입력(undefined)이면 V2 칸 · 둘 다 없으면 false.
 *   정식평가는 종전대로 직속 || V2.
 * 경로: 편집 칩(chip-config·칩 클릭)·§22 대상 판정(FinancialDeductionChip 술어)·사이드바 자동값(④ 뒤 suggestNetFinancialAssets)·
 *       ④ body(resolveActiveUnlistedValuation)·route 결정세액·증여 ④(§22 개념 없음 — 세액 불변).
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
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { resolveFinancialEligibility } from "@/lib/calc/financial-deduction-resolver";
import { resolveSection22MajorShareholder } from "@/lib/calc/financial-deduction-resolver";
import { resolveChips } from "@/components/calc/inheritance/estate-card/chip-config";
import { countNonDefaultOptions } from "@/components/calc/inheritance/estate-card/chip-config";
import { createChipClickHandler } from "@/components/calc/inheritance/estate-card/handleChipClick";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { ChipState } from "@/components/calc/inheritance/estate-card/chip-config";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const V1 = {
  totalShares: 10_000,
  ownedShares: 10_000,
  weightedNetIncome: 0,
  netAssetValue: 400_000_000,
  capitalizationRate: 0.1,
  assetValueOnlyReason: "liquidation" as const,
};
/** 사례 6 정식평가(V2 340,392,000원) + §22② 최대주주 체크 — 날짜는 이력 JSON 왕복처럼 문자열 */
const V2_S22 = {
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
  isSection22MajorShareholder: true,
};
const BASE = {
  id: "s1",
  category: "unlisted_stock",
  name: "가나 주식",
  marketValue: 0,
  unlistedStockData: V1,
  unlistedStockValuationV2: V2_S22,
};
/** 레거시 — 모드 미저장 + V1 + 숨은 V2 §22 체크 (엔진 판정 simple) */
const LEGACY = BASE as unknown as EstateItem;
/** 명시 간편 + 숨은 V2 §22 체크 (정식 → 간편으로 돌아간 새 항목) */
const SIMPLE = { ...BASE, unlistedValuationMode: "simple" } as unknown as EstateItem;
/** 명시 간편 + 직속 칸을 명시적으로 끔(false) — 직속 값 우선 */
const SIMPLE_OFF = { ...SIMPLE, isSection22MajorShareholder: false } as EstateItem;
/** 정식평가 명시 + V2 §22 체크 — 종전대로 V2 칸 */
const FORMAL = { ...BASE, unlistedValuationMode: "formal" } as unknown as EstateItem;

const H = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
/** 화면 buildInput과 같이 ④ 뒤 항목으로 순금융재산 자동값(사이드바·Step 4 display fallback)을 내고 route로 보낸다 */
async function runInheritance(raw: EstateItem) {
  const stock = resolveActiveUnlistedValuation(raw);
  const items = [
    { id: "f1", category: "financial", name: "예금", marketValue: 100_000_000 } as EstateItem,
    { id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 } as EstateItem,
    stock,
  ];
  const netFinancialAssets = suggestNetFinancialAssets(items, undefined, "2024-01-20").value;
  const res = await INH(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decedentType: "resident",
        deathDate: "2024-01-20",
        estateItems: items,
        preGiftsWithin10Years: [],
        heirs: [H],
        deductionInput: { heirs: [H], netFinancialAssets },
        creditInput: { isFiledOnTime: true },
      }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return {
    bodyS22: stock.isSection22MajorShareholder,
    bodyHasV2: stock.unlistedStockValuationV2 !== undefined,
    netFinancialAssets,
    valuated: json.result.valuationResults.find((v: { estateItemId: string }) => v.estateItemId === "s1").valuatedAmount,
    finalTax: json.result.finalTax,
  };
}

const chipOf = (item: EstateItem) =>
  resolveChips({ item, mode: "inheritance", heirsCount: 0, showMajorShareholderChip: true }).find(
    (c) => c.key === "major-shareholder",
  );
const clickMajor = (item: EstateItem) => {
  const onUpdate = vi.fn();
  createChipClickHandler({ item, onUpdate, setInlineExpandedKey: () => {} })({ key: "major-shareholder" } as ChipState);
  return (onUpdate.mock.calls[0][0] as EstateItem).isSection22MajorShareholder;
};

describe("Q-U24-1 b — 규칙(resolveSection22MajorShareholder)", () => {
  it("🔑 레거시·명시 간편은 숨은 V2 체크를 이어받고, 직속 명시 false는 직속 값 우선, 정식은 직속 || V2(엔진 배제 판정과 같은 값 · Q-U24-2)", () => {
    expect(resolveSection22MajorShareholder(LEGACY)).toBe(true);
    expect(resolveSection22MajorShareholder(SIMPLE)).toBe(true);
    expect(resolveSection22MajorShareholder(SIMPLE_OFF)).toBe(false);
    // Q-U24-2 (가): 활성 모드 판정 단일 함수 — 정식은 엔진 OR과 같다(종전 직속 칸만 false)
    expect(resolveSection22MajorShareholder(FORMAL)).toBe(true);
    // V2 체크가 없으면 종전과 같다
    const noV2S22 = { ...SIMPLE, unlistedStockValuationV2: { ...V2_S22, isSection22MajorShareholder: false } } as unknown as EstateItem;
    expect(resolveSection22MajorShareholder(noV2S22)).toBe(false);
  });
});

describe("Q-U24-1 b — 편집 칩·§22 대상 판정(원본 항목) = ④ 뒤 항목", () => {
  it("🔑 레거시·명시 간편: 칩 켜짐·⚙️ 배지 1·§22 대상 제외 — ④ 뒤 항목도 제외(종전 명시 간편은 칩 «제외» ↔ ④ 뒤 «포함»)", () => {
    for (const item of [LEGACY, SIMPLE]) {
      expect(chipOf(item)?.isActiveData).toBe(true);
      expect(chipOf(item)?.mark).toBe("on");
      expect(countNonDefaultOptions(item, "inheritance")).toBe(1);
      expect(resolveFinancialEligibility(item)).toBe(false);
      expect(resolveFinancialEligibility(resolveActiveUnlistedValuation(item))).toBe(false);
    }
  });

  it("직속 명시 false: 칩 꺼짐·§22 대상 포함 — ④ 뒤도 포함(종전 원본 판정은 V2 OR로 «제외»라 ④ 뒤 «포함»과 어긋났다)", () => {
    expect(chipOf(SIMPLE_OFF)?.isActiveData).toBe(false);
    expect(countNonDefaultOptions(SIMPLE_OFF, "inheritance")).toBe(0);
    expect(resolveFinancialEligibility(SIMPLE_OFF)).toBe(true);
    expect(resolveFinancialEligibility(resolveActiveUnlistedValuation(SIMPLE_OFF))).toBe(true);
  });

  it("칩 클릭: fallback으로 켜진 칩을 끄면 명시 false(undefined면 다시 켜진다) · 꺼진 칩을 켜면 true · V2 체크 없는 항목은 종전대로 true ↔ undefined", () => {
    expect(clickMajor(SIMPLE)).toBe(false);
    expect(clickMajor(LEGACY)).toBe(false);
    expect(clickMajor(SIMPLE_OFF)).toBe(true);
    const plain = { ...SIMPLE, unlistedStockValuationV2: undefined } as EstateItem;
    expect(clickMajor(plain)).toBe(true);
    expect(clickMajor({ ...plain, isSection22MajorShareholder: true })).toBeUndefined();
  });
});

describe("Q-U24-1 b — ④ body · 사이드바 자동값 · route 결정세액", () => {
  it("🔑 레거시: ④가 V2를 빼고 직속 칸 true를 싣는다 · 순금융 100,000,000 · 결정세액 999,100,000(결정 전 500,000,000 · 968,060,000)", async () => {
    expect(await runInheritance(LEGACY)).toEqual({
      bodyS22: true, bodyHasV2: false, netFinancialAssets: 100_000_000, valuated: 400_000_000, finalTax: 999_100_000,
    });
  });

  it("🔑 명시 간편: 같은 동작 · 결정세액 999,100,000(결정 전 968,060,000 · +31,040,000)", async () => {
    expect(await runInheritance(SIMPLE)).toEqual({
      bodyS22: true, bodyHasV2: false, netFinancialAssets: 100_000_000, valuated: 400_000_000, finalTax: 999_100_000,
    });
  });

  it("직속 명시 false: ④ false 그대로 · 금융재산 포함 · 결정세액 968,060,000(불변)", async () => {
    expect(await runInheritance(SIMPLE_OFF)).toEqual({
      bodyS22: false, bodyHasV2: false, netFinancialAssets: 500_000_000, valuated: 400_000_000, finalTax: 968_060_000,
    });
  });

  it("대조군 정식: ④가 V2(§22 체크 포함)를 보내고 직속 칸은 싣지 않는다 · V2 평가 340,392,000 · 결정세액 975,972,096(불변)", async () => {
    expect(await runInheritance(FORMAL)).toEqual({
      bodyS22: undefined, bodyHasV2: true, netFinancialAssets: 100_000_000, valuated: 340_392_000, finalTax: 975_972_096,
    });
  });

  it("증여 ④(§22 개념 없음): 명시 간편 항목이 직속 칸 true를 실어도 200 · 결정세액 58,200,000(V1만과 같음)", async () => {
    const post = async (stockItems: EstateItem[]) => {
      const body = buildGiftTaxInput({ ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems });
      const res = await GIFT(
        new NextRequest("http://localhost/api/calc/gift", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      return { body, status: res.status, json: await res.json() };
    };
    const r = await post([SIMPLE]);
    expect((r.body.giftItems as EstateItem[]).find((g) => g.id === "s1")?.isSection22MajorShareholder).toBe(true);
    expect(r.status).toBe(200);
    const v1 = await post([{ ...SIMPLE, unlistedStockValuationV2: undefined } as EstateItem]);
    expect(r.json.result.finalTax).toBe(58_200_000);
    expect(v1.json.result.finalTax).toBe(58_200_000);
  });
});
