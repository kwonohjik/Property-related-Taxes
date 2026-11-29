/**
 * U-13 anchor — 10% 초과 보유주식(상호출자 포함) ②평가차액 주입액이 별지 제2쪽 ②·⑧·다와 제4쪽 ①·가에 반영된다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」
 *
 * 엔진(`unlisted-orchestrator` STEP 6)은 evaluationDelta + 주입액으로 순자산을 다시 계산한다(마·영업권 자기자본).
 * 별지 화면·PDF가 입력 원본만 다시 합산하던 동안 ② 0 · 다 800,000,000 · 마 1,300,000,000으로 다+라≠마였다.
 *
 * 시나리오(리뷰 문서): 자산 10억·부채 2억, B법인 50% 보유(장부 1억)·상대 입력(순자산 20억−부채 5억·10만주·순손익 0)
 *   → 엔진 주입액 500,000,000 · 마 1,300,000,000 · 영업권 0.
 *   기대 별지: ② 500,000,000 · ⑧ 1,500,000,000 · ⑲ 200,000,000 · 다 1,300,000,000 · 라 0 · 마 1,300,000,000,
 *             제4쪽 자산 행 「B법인 주식」 600,000,000 / 100,000,000 / 500,000,000 · ① 차액 = 가 = 500,000,000.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Page } from "@react-pdf/renderer";
// 인쇄뷰의 개별 PDF 버튼(next/dynamic → react-pdf web 전용)은 jsdom에서 throw — 빈 컴포넌트로 둔다.
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { BesshiForm4Buppyo3PrintView } from "@/components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { Page2NetAssetTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page2NetAssetTable";
import { Page4ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page4ValuationDeltaTable";
import { UnlistedStockBesshiPages } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { BESSHI_P4_SECTION5 } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { toDate } from "@/lib/api/date-coerce";

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const INPUT: UnlistedStockValuationInput = {
  corpName: "A법인",
  businessStartDate: toDate("2000-01-01", "businessStartDate"),
  evaluationDate: toDate("2024-01-20", "evaluationDate"),
  faceValuePerShare: 5_000,
  totalShares: 100_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
    { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
    { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
  ],
  capitalChanges: [],
  netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000 },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "small",
  otherUnlistedHoldings: [
    {
      rowId: "b",
      issuerCorpName: "B법인",
      holdingShares: 50_000,
      totalShares: 100_000,
      bookValue: 100_000_000,
      counterparty: {
        netAssetExStock: 2_000_000_000, totalLiabilities: 500_000_000, issuedShares: 100_000,
        netIncomePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false, crossHeldOfTarget: 0,
      },
    },
  ],
};

const amt = (s: string | null | undefined) => {
  const m = (s ?? "").match(/△?[\d,]+(?!.*\d)/);
  if (!m) return NaN;
  const n = Number(m[0].replace(/[△,]/g, ""));
  return m[0].startsWith("△") ? -n : n;
};

describe("U-13 엔진 — 세액 경로는 이미 주입액을 반영한다(별지 표시만 정정)", () => {
  it("주입액 500,000,000 · 마 1,300,000,000 · 영업권 0 · 자기자본 1,300,000,000", () => {
    const r = evaluateUnlistedStockV2(INPUT);
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(500_000_000);
    expect(r.netAssetTotal).toBe(1_300_000_000);
    expect(r.goodwillCalculation.goodwillFinal).toBe(0);
    expect(r.goodwillCalculation.selfCapital).toBe(1_300_000_000);
  });
});

describe("U-13 화면 별지 제2·4쪽", () => {
  const r = evaluateUnlistedStockV2(INPUT);
  const holdings = r.crossHoldingReflection?.appliedHoldings;

  it("제2쪽 ② 500,000,000 · ⑧ 1,500,000,000 · 다 1,300,000,000 · 다+라=마", () => {
    const { getByTestId } = render(
      <Page2NetAssetTable raw={INPUT.netAssetValueRaw} netAssetTotal={r.netAssetTotal} goodwillFinal={r.goodwillCalculation.goodwillFinal} crossHolding={holdings} />,
    );
    // [번호][라벨][값][참조] — 값 칸만 읽는다(참조 칸 「제4쪽 5.」의 숫자 배제)
    const v = (id: string) => amt(getByTestId(`p2-${id}`).querySelectorAll("td")[2]?.textContent);
    expect(v("②")).toBe(500_000_000);
    expect(v("⑧")).toBe(1_500_000_000);
    expect(v("⑲")).toBe(200_000_000);
    expect(v("다")).toBe(1_300_000_000);
    expect(v("라")).toBe(0);
    expect(v("마")).toBe(1_300_000_000);
    expect(v("다") + v("라")).toBe(v("마"));
  });

  it("제4쪽 자산 행 「B법인 주식」 · ① 차액 = 가 = 500,000,000 (= 제2쪽 ②)", () => {
    const { getByTestId, container } = render(<Page4ValuationDeltaTable raw={INPUT.netAssetValueRaw} crossHolding={holdings} />);
    const totalRow = getByTestId("p4-①").closest("tr")!;
    const cells = Array.from(totalRow.querySelectorAll("td")).map((td) => td.textContent);
    expect(cells.slice(1, 4)).toEqual(["600,000,000", "100,000,000", "500,000,000"]);
    expect(amt(getByTestId("p4-가").textContent)).toBe(500_000_000);
    const holdingRow = Array.from(container.querySelectorAll("tr")).find((tr) => tr.textContent?.includes("B법인 주식"));
    expect(holdingRow).toBeDefined();
  });

  it("제4쪽 총액 모드 안내 — 주입 행만 있으면 없고, 사용자 총액이 있으면 그대로 나온다", () => {
    const { container, unmount } = render(<Page4ValuationDeltaTable raw={INPUT.netAssetValueRaw} crossHolding={holdings} />);
    expect(container.textContent).not.toContain(BESSHI_P4_SECTION5.totalModeNote);
    unmount();
    const withTotal = { ...INPUT.netAssetValueRaw, assetValuationDelta: 30_000_000 };
    const { container: c2 } = render(<Page4ValuationDeltaTable raw={withTotal} crossHolding={holdings} />);
    expect(c2.textContent).toContain(BESSHI_P4_SECTION5.totalModeNote);
  });
});

describe("U-13 화면 인쇄뷰 배관 — 결과 echo(appliedHoldings)가 제2·4쪽까지 닿는다", () => {
  it("BesshiForm4Buppyo3PrintView: ② 500,000,000 · 다 1,300,000,000 · 가 500,000,000", () => {
    const { container } = render(<BesshiForm4Buppyo3PrintView input={INPUT} />);
    const p2 = (id: string) =>
      amt(container.querySelector(`section[aria-label="제2쪽 4. 순자산가액"] [data-testid="p2-${id}"]`)?.querySelectorAll("td")[2]?.textContent);
    expect(p2("②")).toBe(500_000_000);
    expect(p2("다")).toBe(1_300_000_000);
    expect(amt(container.querySelector(`section[aria-label="제4쪽 평가차액"] [data-testid="p4-가"]`)?.textContent)).toBe(500_000_000);
  });
});

/** PDF 트리 — 제2쪽(두 번째 Page)의 P2Row(cellNum·amount)와 텍스트 순서를 모은다(함수 컴포넌트는 직접 실행해 펼친다). */
function walkPdf(node: ReactNode, acc: { page: number; cells: Record<string, number>; text: string[] }) {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") { acc.text.push(String(node)); return; }
  if (Array.isArray(node)) { node.forEach((n) => walkPdf(n, acc)); return; }
  if (!isValidElement(node)) return;
  const el = node as ReactElement<{ children?: ReactNode; cellNum?: string; amount?: number; left?: string[] }>;
  if (el.type === Page) acc.page++;
  if (acc.page === 2 && typeof el.props.cellNum === "string" && typeof el.props.amount === "number") acc.cells[el.props.cellNum] = el.props.amount;
  if (Array.isArray(el.props.left)) acc.text.push(...el.props.left);
  if (typeof el.type === "function") { walkPdf((el.type as (p: unknown) => ReactNode)(el.props), acc); return; }
  walkPdf(el.props.children, acc);
}

describe("U-13 PDF 별지 제2·4쪽 — 화면과 같은 값", () => {
  const acc = { page: 0, cells: {} as Record<string, number>, text: [] as string[] };
  walkPdf(UnlistedStockBesshiPages({ input: INPUT }), acc);

  it("제2쪽 ② · ⑧ · 다 · 마 — 다+라=마", () => {
    expect(acc.cells["②"]).toBe(500_000_000);
    expect(acc.cells["⑧"]).toBe(1_500_000_000);
    expect(acc.cells["다"]).toBe(1_300_000_000);
    expect(acc.cells["다"] + acc.cells["라"]).toBe(acc.cells["마"]);
    expect(acc.cells["마"]).toBe(1_300_000_000);
  });

  it("제4쪽 ① 합계 차액 · 가 500,000,000 · 「B법인 주식」 행", () => {
    const i1 = acc.text.indexOf(BESSHI_P4_SECTION5.assetTotalLabel);
    expect(acc.text.slice(i1 + 1, i1 + 4)).toEqual(["600,000,000", "100,000,000", "500,000,000"]);
    const iGa = acc.text.lastIndexOf(BESSHI_P4_SECTION5.deltaLabel);
    expect(acc.text[iGa + 1]).toBe("500,000,000");
    expect(acc.text).toContain("B법인 주식");
  });

  it("제4쪽 총액 모드 안내 — 주입 행만 있으면 없고, 사용자 총액이 있으면 나온다(화면과 같은 조건)", () => {
    expect(acc.text).not.toContain(BESSHI_P4_SECTION5.totalModeNote);
    const acc2 = { page: 0, cells: {} as Record<string, number>, text: [] as string[] };
    walkPdf(UnlistedStockBesshiPages({ input: { ...INPUT, netAssetValueRaw: { ...INPUT.netAssetValueRaw, assetValuationDelta: 30_000_000 } } }), acc2);
    expect(acc2.text).toContain(BESSHI_P4_SECTION5.totalModeNote);
  });
});
