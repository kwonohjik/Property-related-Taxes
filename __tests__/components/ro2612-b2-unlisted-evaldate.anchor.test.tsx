/**
 * @vitest-environment jsdom
 *
 * RO2612 B2 pdf-besshi-gift-stock-01 — 평가기준일 칸을 비운 정식평가(V2)의 별지4 부표3 출력.
 *
 * 칸을 비우는 것은 지원되는 상태다 — 화면은 증여일·상속개시일을 「자동 적용」으로 보여 주고(U-06),
 * ⑧·④(`injectUnlistedV2EvaluationDate`)도 그 날로 평가한다. 그런데 결과 화면 별지·통합 PDF는
 * 폼 원본 V2를 그대로 평가해 연혁 게이트(§54① 하한율 등)가 「날짜 모름 = 현행」으로 돌았다.
 * 증여일 2016-06-01이면 엔진은 하한율 0(1주당 20,000원·총 2억원)인데 별지는 80% 하한(총 4억원)을 찍었다.
 *
 * 고정: 결과 화면 섹션·증여/상속 통합 PDF 페이지가 ④와 같은 헬퍼로 평가기준일을 채운 V2를 쓴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { UnlistedStockBesshiResultSection } from "@/components/calc/results/UnlistedStockBesshiResultSection";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { injectUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(cleanup);

const GIFT_DATE = "2016-06-01";

/** 자산 5억·부채 0·10,000주·3년 순손익 0 — 평가기준일 칸 비움 */
const v2: UnlistedStockValuationInput = {
  corpName: "㈜기준일",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: undefined as unknown as Date,
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2015-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2014-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2013-12-31"), taxableIncome: 0 },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 500_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
    otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0,
    corporateTaxPayable: 0, farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0,
    otherProvision: 0, reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "large",
};

const item = {
  id: "s1",
  name: "비상장",
  category: "unlisted_stock",
  unlistedValuationMode: "formal",
  unlistedStockValuationV2: v2,
} as unknown as EstateItem;

/** ④ 엔진 경로(gift-api.ts)와 같은 평가 */
const engine = evaluateUnlistedStockV2(injectUnlistedV2EvaluationDate(item, GIFT_DATE).unlistedStockValuationV2!);

/** PDF 트리에서 UnlistedStockBesshiPages 원소의 input prop을 모은다 */
function collectUnlistedInputs(node: ReactNode, out: UnlistedStockValuationInput[] = []): UnlistedStockValuationInput[] {
  if (node == null || typeof node === "boolean" || typeof node === "string" || typeof node === "number") return out;
  if (Array.isArray(node)) {
    node.forEach((n) => collectUnlistedInputs(n, out));
    return out;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode; input?: UnlistedStockValuationInput }>;
    if (typeof el.type === "function" && el.type.name === "UnlistedStockBesshiPages") {
      out.push(el.props.input!);
      return out;
    }
    collectUnlistedInputs(el.props.children, out);
  }
  return out;
}

describe("[pdf-besshi-gift-stock-01] 평가기준일 칸 비운 V2 — 출력도 엔진과 같은 날로 평가", () => {
  it("전제: 엔진(④) 경로는 2016-06-01 하한율 0 · 총 2억원", () => {
    expect(engine.netAssetFloorRate).toBe(0);
    expect(engine.totalValuation).toBe(200_000_000);
  });

  it("결과 화면 섹션 — valuationDate를 받으면 별지 총액이 엔진 값과 같다", () => {
    render(<UnlistedStockBesshiResultSection estateItems={[item]} taxKind="gift" valuationDate={GIFT_DATE} />);
    const total = screen.getByTestId("p1-총").textContent ?? "";
    expect(total).toContain("200,000,000");
    expect(total).not.toContain("400,000,000");
    expect(screen.getByTestId("p1-②").textContent).toContain("2016");
  });

  it("증여 통합 PDF — 비상장 별지 input에 증여일이 평가기준일로 실린다", () => {
    const tree = GiftSelectedBesshiPages({
      resultData: { valuationResults: [], besshi10Rows: [] },
      inputData: { giftDate: GIFT_DATE, giftItems: [], stockItems: [item] },
      selectedSectionIds: ["unlisted-stock-besshi"],
    });
    const inputs = collectUnlistedInputs(tree);
    expect(inputs).toHaveLength(1);
    expect(evaluateUnlistedStockV2(inputs[0]).totalValuation).toBe(engine.totalValuation);
  });

  it("상속 통합 PDF — 상속개시일이 평가기준일로 실린다", () => {
    const tree = InheritanceSelectedBesshiPages({
      resultData: {},
      inputData: { deathDate: GIFT_DATE, estateItems: [], stockItems: [item] },
      selectedSectionIds: ["unlisted-stock-besshi"],
    });
    const inputs = collectUnlistedInputs(tree);
    expect(inputs).toHaveLength(1);
    expect(evaluateUnlistedStockV2(inputs[0]).totalValuation).toBe(engine.totalValuation);
  });

  it("평가기준일을 입력한 V2는 그대로 둔다(덮어쓰기 금지)", () => {
    const entered = { ...item, unlistedStockValuationV2: { ...v2, evaluationDate: new Date("2024-06-01") } } as EstateItem;
    const tree = GiftSelectedBesshiPages({
      resultData: {},
      inputData: { giftDate: GIFT_DATE, giftItems: [], stockItems: [entered] },
      selectedSectionIds: ["unlisted-stock-besshi"],
    });
    const [input] = collectUnlistedInputs(tree);
    expect(new Date(input.evaluationDate).toISOString().slice(0, 10)).toBe("2024-06-01");
  });
});
