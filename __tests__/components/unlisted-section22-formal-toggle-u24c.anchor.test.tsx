/**
 * U-24 후속 anchor (Q-U24-2 (가)) — 정식평가 V2 카드 §22② 토글이 잔존 직속 값까지 엔진과 같은 판정으로 보이고,
 * 정식 화면에서 끄면 직속·V2 두 칸을 한 번에 끈다(직속 미입력·V2 false).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-24」 Q-U24-2
 * 법령: 상속세 및 증여세법 §22② — 최대주주 보유 주식등은 금융재산에 「포함되지 아니한다」(평가 방식과 무관한 보유자 사실).
 *
 * 종전: 간편 단계에서 켠 직속 칸(item.isSection22MajorShareholder = true)이 정식 전환 뒤에도 남는데, 정식 화면은
 *   V2 칸만 읽는 토글(꺼짐)을 보여 주고 엔진·④는 직속 || V2로 «제외» — 정식 화면 안에서 끌 방법이 없었다.
 * 지금: 표시값 = resolveSection22MajorShareholder(엔진 isSection22MajorShareholderExcluded와 같은 단일 함수) ·
 *   끄면 직속 미입력(undefined)·V2 false(한 객체로 한 번에 씀 — 명시 false를 남기면 정식 «끔 → 켬» 뒤 간편이
 *   직속 false 우선으로 «포함»이 된다) · 켜면 V2만 true(종전 동작) · 세액 규칙(엔진 OR)은 그대로.
 * 시료(상속 route): 예금 100,000,000 + 현금 3,000,000,000 + 사례 6 V2(340,392,000) · 자녀 1인 · 2024-01-20.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { useState } from "react";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST as INH } from "@/app/api/calc/inheritance/route";
import { StockValuationForm } from "@/components/calc/StockValuationForm";
import { isSection22MajorShareholderExcluded } from "@/lib/calc/financial-deduction-resolver";
import { resolveSection22MajorShareholder } from "@/lib/calc/financial-deduction-resolver";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { suggestNetFinancialAssets } from "@/lib/calc/inheritance-deduction-suggest";
import { countNonDefaultOptions } from "@/components/calc/inheritance/estate-card/chip-config";
import { createChipClickHandler } from "@/components/calc/inheritance/estate-card/handleChipClick";
import { toDate } from "@/lib/api/date-coerce";
import type { ChipState } from "@/components/calc/inheritance/estate-card/chip-config";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const d = (s: string) => toDate(s, "date");
/** 사례 6 정식평가(V2 340,392,000원) — §22② V2 칸은 시료마다 덮어쓴다 */
const V2 = {
  corpName: "㈜향기",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d("2024-01-20"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: d("2023-12-31"), taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: d("2022-12-31"), taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: d("2021-12-31"), taxableIncome: -5_311_910 },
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
/** 간편 V1(순자산가치만 400,000,000원) — 간편 전환 route 시료 */
const V1 = {
  totalShares: 10_000,
  ownedShares: 10_000,
  weightedNetIncome: 0,
  netAssetValue: 400_000_000,
  capitalizationRate: 0.1,
  assetValueOnlyReason: "liquidation" as const,
};
type S22 = boolean | undefined;
function stock(mode: "formal" | undefined, direct: S22, v2: S22): EstateItem {
  return {
    id: "s1",
    category: "unlisted_stock",
    name: "가나 주식",
    marketValue: 0,
    ...(mode ? { unlistedValuationMode: mode } : {}),
    isSection22MajorShareholder: direct,
    isSection22NotMajorConfirmed: true, // 할증(최대주주)을 켠 시료라 §22② 답이 없으면 계산이 막힌다 — 여기서는 토글 동작만 본다
    unlistedStockValuationV2: { ...V2, isSection22MajorShareholder: v2 },
  } as unknown as EstateItem;
}
/** 결함 시료 — 정식 + 간편 단계에서 켠 직속 true 잔존 + V2 false */
const FORMAL_STALE = stock("formal", true, false);
/** 레거시 V2 단독(mode 미저장 · V1 없음 → formal 판정) + 직속 true + V2 false */
const LEGACY_V2_ONLY = stock(undefined, true, false);

/** 화면과 같은 상태 하네스 — StockValuationForm → StockItemEditor → UnlistedStockV2Card (onChange = setState) */
function mount(initial: EstateItem) {
  const ref = { item: initial };
  function H({ onState }: { onState: (v: EstateItem[]) => void }) {
    const [v, setV] = useState<EstateItem[]>([initial]);
    onState(v);
    return <StockValuationForm items={v} onChange={setV} mode="inheritance" valuationDate="2024-01-20" />;
  }
  render(<H onState={(v) => (ref.item = v[0])} />);
  fireEvent.click(screen.getByTestId("stock-card"));
  return ref;
}
/** MajorShareholderStockToggle은 켜졌을 때만 「제안값」 안내를 낸다 */
const toggleOn = () => screen.queryAllByText(/제안값/).length === 1;
/** PerShareValuationResultCard 판정 결과 줄 */
const echo = () =>
  screen.queryByText("해당 (금융재산공제 제외)") ? "해당" : screen.queryByText("미해당 (포함)") ? "미해당" : "?";
const clickToggle = () => fireEvent.click(screen.getByText("최대주주에 해당"));

const H1 = { id: "h1", relation: "child", name: "자녀", birthDate: "1980-01-01" };
/** 화면 buildInput과 같이 ④ 뒤 항목으로 순금융재산 자동값을 내고 상속 route로 보낸다 */
async function runInheritance(raw: EstateItem) {
  const s = resolveActiveUnlistedValuation(raw);
  const items = [
    { id: "f1", category: "financial", name: "예금", marketValue: 100_000_000 } as EstateItem,
    { id: "e1", category: "cash", name: "현금", marketValue: 3_000_000_000 } as EstateItem,
    s,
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
        heirs: [H1],
        deductionInput: { heirs: [H1], netFinancialAssets },
        creditInput: { isFiledOnTime: true },
      }),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
  return { netFinancialAssets, finalTax: json.result.finalTax as number };
}

describe("Q-U24-2 (가) — 정식 V2 카드 §22② 토글 표시 = 엔진 판정", () => {
  it("🔑 결함 시료(정식·레거시 V2 단독 × V2 false/칸 없음 + 직속 true): 토글 켜짐 · 판정 결과 «해당» · 엔진·④ «제외»(종전 토글 꺼짐 · «미해당»)", () => {
    for (const item of [FORMAL_STALE, stock("formal", true, undefined), LEGACY_V2_ONLY, stock(undefined, true, undefined)]) {
      mount(item);
      expect(toggleOn()).toBe(true);
      expect(echo()).toBe("해당");
      expect(isSection22MajorShareholderExcluded(item)).toBe(true);
      expect(isSection22MajorShareholderExcluded(resolveActiveUnlistedValuation(item))).toBe(true);
      cleanup();
    }
  });

  it("격자 전수(정식·레거시 V2 단독 × 직속 3 × V2 3): 토글·판정 결과 줄·⚙️ 배지 = 엔진 판정 = ④ 뒤 판정", () => {
    const vals: S22[] = [undefined, true, false];
    for (const mode of ["formal", undefined] as const) {
      for (const direct of vals) {
        for (const v2 of vals) {
          const item = stock(mode, direct, v2);
          const engine = isSection22MajorShareholderExcluded(item);
          const tag = `${mode ?? "legacy"} direct=${direct} v2=${v2}`;
          expect(engine, tag).toBe(direct === true || v2 === true);
          expect(resolveSection22MajorShareholder(item), tag).toBe(engine);
          expect(isSection22MajorShareholderExcluded(resolveActiveUnlistedValuation(item)), tag).toBe(engine);
          expect(countNonDefaultOptions(item, "inheritance"), tag).toBe(engine ? 1 : 0);
          mount(item);
          expect(toggleOn(), tag).toBe(engine);
          expect(echo(), tag).toBe(engine ? "해당" : "미해당");
          cleanup();
        }
      }
    }
  }, 20_000); // 상속 주식 폼 18회 렌더 — CI에서 5초를 넘겼다(2026-11-30 PR 9회 중 4회 실패 · 계획서 vitest-load-sensitive-tests.plan.md R3와 같은 처방)
});

describe("Q-U24-2 (가) — 끄기·켜기 이벤트(한 객체로 한 번에 쓴다)", () => {
  it("🔑 끄기: 직속 미입력·V2 false · 토글 꺼짐 · 엔진 «포함» · 결정세액 975,972,096 → 949,557,677(순금융 100,000,000 → 440,392,000)", async () => {
    expect(await runInheritance(FORMAL_STALE)).toEqual({ netFinancialAssets: 100_000_000, finalTax: 975_972_096 });
    const ref = mount(FORMAL_STALE);
    clickToggle();
    expect(ref.item.isSection22MajorShareholder).toBeUndefined();
    expect(ref.item.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(false);
    expect(toggleOn()).toBe(false);
    expect(echo()).toBe("미해당");
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(false);
    expect(await runInheritance(ref.item)).toEqual({ netFinancialAssets: 440_392_000, finalTax: 949_557_677 });
  });

  it("레거시 V2 단독도 같다: 끄면 직속 미입력·V2 false · 결정세액 949,557,677", async () => {
    const ref = mount(LEGACY_V2_ONLY);
    clickToggle();
    expect(ref.item.isSection22MajorShareholder).toBeUndefined();
    expect(ref.item.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(false);
    expect(ref.item.unlistedValuationMode).toBeUndefined();
    expect(toggleOn()).toBe(false);
    expect(await runInheritance(ref.item)).toEqual({ netFinancialAssets: 440_392_000, finalTax: 949_557_677 });
  });

  it("켜기: V2만 true(직속 칸은 그대로 — false·미입력) · 엔진 «제외» · 결정세액 975,972,096", async () => {
    for (const direct of [false, undefined]) {
      const ref = mount(stock("formal", direct, false));
      clickToggle();
      expect(ref.item.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(true);
      expect(ref.item.isSection22MajorShareholder).toBe(direct);
      expect(toggleOn()).toBe(true);
      expect(isSection22MajorShareholderExcluded(ref.item)).toBe(true);
      expect(await runInheritance(ref.item)).toEqual({ netFinancialAssets: 100_000_000, finalTax: 975_972_096 });
      cleanup();
    }
  });
});

describe("Q-U24-2 (가) × 결정 b — 정식에서 끄거나 켠 뒤 간편 전환 판정", () => {
  const toSimple = () => fireEvent.click(screen.getByText("간편평가"));

  it("🔑 정식에서 끈 뒤 간편: 직속 미입력 → V2 false 이어받기 «포함» · 간편 직속 토글 꺼짐(사용자 의도와 일치)", () => {
    const ref = mount(FORMAL_STALE);
    clickToggle();
    toSimple();
    expect(ref.item.unlistedValuationMode).toBe("simple");
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(false);
    expect(isSection22MajorShareholderExcluded(resolveActiveUnlistedValuation(ref.item))).toBe(false);
    expect(toggleOn()).toBe(false);
  });

  it("직속 미입력에서 정식으로 켠 뒤 간편: 숨은 V2 체크 이어받기 «제외»(결정 b) · 간편 직속 토글 켜짐", () => {
    const ref = mount(stock("formal", undefined, false));
    clickToggle();
    toSimple();
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(true);
    expect(resolveActiveUnlistedValuation(ref.item).isSection22MajorShareholder).toBe(true);
    expect(toggleOn()).toBe(true);
  });

  it("남은 한계 ①(고정): 직속 명시 false 잔존에서 정식으로 켠 뒤 간편 — 직속 false 우선 «포함»", () => {
    const ref = mount(stock("formal", false, false));
    clickToggle();
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(true);
    toSimple();
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(false);
    expect(toggleOn()).toBe(false);
  });

  it("🔑 정식 «끔 → 다시 켬» 뒤 간편: 직속 칸에 명시 false가 남지 않아 «제외»(마지막 동작 = 켬) · 결정세액 999,100,000(«포함»이면 968,060,000)", async () => {
    const ref = mount({ ...stock("formal", undefined, true), unlistedStockData: V1 } as EstateItem);
    clickToggle();
    clickToggle();
    expect(ref.item.isSection22MajorShareholder).toBeUndefined();
    expect(ref.item.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(true);
    toSimple();
    expect(ref.item.unlistedValuationMode).toBe("simple");
    expect(toggleOn()).toBe(true);
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(true);
    expect(resolveActiveUnlistedValuation(ref.item).isSection22MajorShareholder).toBe(true);
    expect(await runInheritance(ref.item)).toEqual({ netFinancialAssets: 100_000_000, finalTax: 999_100_000 });
  });

  it("남은 한계 ⑤(고정): 정식 켬 → 간편 끔 → 정식 — 간편 끄기는 직속 false만 쓰고 V2 체크가 남아 정식은 직속 || V2로 다시 켜짐(화면 = 엔진 · 정식에서 다시 끌 수 있음)", () => {
    const ref = mount(stock("formal", undefined, false));
    clickToggle();
    toSimple();
    clickToggle();
    expect(ref.item.isSection22MajorShareholder).toBe(false);
    expect(ref.item.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(true);
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(false);
    fireEvent.click(screen.getByText("정식평가"));
    expect(ref.item.unlistedValuationMode).toBe("formal");
    expect(toggleOn()).toBe(true);
    expect(echo()).toBe("해당");
    expect(isSection22MajorShareholderExcluded(ref.item)).toBe(true);
    // 간편 major-shareholder 칩 끄기도 같다 — 직속 false만 쓰고 V2 칸은 그대로
    const simpleS22 = { ...stock("formal", undefined, true), unlistedValuationMode: "simple", unlistedStockData: V1 } as EstateItem;
    const onUpdate = vi.fn();
    createChipClickHandler({ item: simpleS22, onUpdate, setInlineExpandedKey: () => {} })({ key: "major-shareholder" } as ChipState);
    const chipOff = onUpdate.mock.calls[0][0] as EstateItem;
    expect(chipOff.isSection22MajorShareholder).toBe(false);
    expect(chipOff.unlistedStockValuationV2?.isSection22MajorShareholder).toBe(true);
    expect(isSection22MajorShareholderExcluded(chipOff)).toBe(false);
    expect(isSection22MajorShareholderExcluded({ ...chipOff, unlistedValuationMode: "formal" } as EstateItem)).toBe(true);
  });
});
