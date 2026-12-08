/**
 * @vitest-environment jsdom
 *
 * RO2612 B2 — 상장·비상장 주식 평가조서 PDF (화면과의 안내 정합 · 금액 로케일).
 *
 *   pdf-besshi-gift-stock-05: 상장 갑지 PDF에 §53⑧2호 할증 배제 «거부» 사유가 없었다(화면만 IG-054 반영).
 *   pdf-besshi-gift-stock-08: 비상장 별지 PDF 제1쪽에 §63② 기업공개 준비 평가(MAX 공모가) 반영 안내가 없었다.
 *   r2-pdf-robust-01: PDF 금액 포맷터가 인자 없는 toLocaleString() — 브라우저 로케일이 fr-FR 등이면
 *     구분자(U+202F)가 글꼴에 없어 「2/710/030」처럼 깨져 찍혔다. → "ko-KR" 고정.
 *     (같은 PDF에 실리는 비상장 제5쪽 「환산 전」 문구·양도 분리취득 산식 문구 포함)
 *     리뷰 반영: 공용 BesshiSharedAtoms.fmt/renderDelta도 ko-KR 고정 — 제5쪽 합병 행 부기(mergerRowNote)·
 *     제6쪽 합병 부기·제1쪽 자기주식 각주(buildTreasuryFormNotes)가 이 헬퍼로 PDF에 찍힌다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { ListedStockBesshiPages } from "@/lib/pdf/ListedStockBesshiPdfDocument";
import { UnlistedStockBesshiPages } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { resolveP5FiscalYearRows } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { BESSHI_P5_SECTION6 } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-form-constants";
import { buildTreasuryFormNotes } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-treasury-notes";
import { splitAcqBasisFormula } from "@/lib/tax-engine/transfer-tax-split-display";
import type { ListedStockBesshiData } from "@/lib/tax-engine/types/listed-stock-valuation.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(() => vi.restoreAllMocks());

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") {
      try {
        return collectText((el.type as (p: unknown) => ReactNode)(el.props));
      } catch {
        return collectText(el.props.children);
      }
    }
    return collectText(el.props.children);
  }
  return "";
}

/** 브라우저 기본 로케일이 fr-FR인 상황 — 인자 없는 호출만 fr-FR로 바뀐다 */
function simulateFrenchBrowser() {
  const orig = Number.prototype.toLocaleString;
  vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(function (
    this: number,
    locales?: Intl.LocalesArgument,
    options?: Intl.NumberFormatOptions,
  ) {
    return orig.call(this, locales ?? "fr-FR", options);
  });
}

const listed = (over: Record<string, unknown> = {}): ListedStockBesshiData =>
  ({
    page1: { companyName: "H사", valuationDate: "2025-01-01", stockClass: "common", isUnlistedShareSection: false },
    page1Values: { closingAvg: 18_452, perShareMajorShareholder: 22_142, majorShareholderRate: 0.2, ...over },
    page2: {
      beforeM1: [], beforeM2: [], afterM1: [], afterM2: [],
      beforeSubtotal: 1_350_490, afterSubtotal: 1_359_540,
      tradingDays: 84, closingSum: 2_710_030, closingAverage: 18_452,
    },
  }) as unknown as ListedStockBesshiData;

const v2Base: UnlistedStockValuationInput = {
  corpName: "㈜공모",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date("2025-01-15"),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: 0 },
    { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2022-12-31"), taxableIncome: 0 },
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

describe("[pdf-besshi-gift-stock-05] 상장 갑지 PDF — §53⑧2호 배제 거부 사유", () => {
  it("fail 라벨이 있으면 PDF에도 화면과 같은 문구가 찍힌다", () => {
    const text = collectText(ListedStockBesshiPages({ besshi: listed({ section53_8_2FailLabel: "매매계약일이 허용기간 밖" }) }));
    expect(text).toContain("§53⑧2호 할증 배제가 적용되지 않았습니다 — 매매계약일이 허용기간 밖");
  });

  it("대조군: 라벨이 없으면 문구가 없다", () => {
    const text = collectText(ListedStockBesshiPages({ besshi: listed() }));
    expect(text).not.toContain("할증 배제가 적용되지 않았습니다");
  });
});

describe("[pdf-besshi-gift-stock-08] 비상장 별지 PDF 제1쪽 — §63② 공모가 MAX 반영 안내", () => {
  const withIpo: UnlistedStockValuationInput = {
    ...v2Base,
    preIpoListing: { publicOfferingPrice: 50_000, securitiesFilingDate: new Date("2025-03-01"), taxKind: "gift" },
  };

  it("전제: 엔진이 §63②를 적용해 ⑥을 공모가로 덮는다", () => {
    const r = evaluateUnlistedStockV2(withIpo);
    expect(r.preIpoListingResult?.applied).toBe(true);
    expect(r.finalPerShareValue).toBe(50_000);
  });

  it("PDF 제1쪽에 화면과 같은 안내가 찍힌다", () => {
    const text = collectText(UnlistedStockBesshiPages({ input: withIpo, taxKind: "gift" }));
    expect(text).toContain("§63②1호(기업공개 준비) + 상증령 §57①");
    expect(text).toContain("공모가격 50,000과 보충적평가액 중 큰 금액을 반영했습니다");
  });

  it("대조군: 적용 안 되면 안내가 없다", () => {
    const text = collectText(UnlistedStockBesshiPages({ input: v2Base, taxKind: "gift" }));
    expect(text).not.toContain("공모가격 50,000과 보충적평가액");
  });
});

describe("[r2-pdf-robust-01] 평가조서 PDF 금액은 브라우저 로케일과 무관하게 ko-KR", () => {
  it("상장 평가조서(을지) 종가합계 2,710,030", () => {
    simulateFrenchBrowser();
    const text = collectText(ListedStockBesshiPages({ besshi: listed() }));
    expect(text).toContain("2,710,030");
    expect(text).toContain("18,452");
  });

  it("비상장 별지 제1쪽 총액 400,000,000", () => {
    simulateFrenchBrowser();
    const text = collectText(UnlistedStockBesshiPages({ input: v2Base, taxKind: "gift" }));
    expect(text).toContain("400,000,000");
  });

  it("비상장 제5쪽 「환산 전」 문구", () => {
    simulateFrenchBrowser();
    const rows = resolveP5FiscalYearRows(
      [{ finalNetIncome: 3_000_000 }, { finalNetIncome: 2_000_000 }, { finalNetIncome: 1_000_000 }] as never,
      [true, false, false],
      [6_000_000, 2_000_000, 1_000_000],
    );
    expect(rows[0].extraLines[0]).toContain("환산 전 3,000,000");
  });

  it("비상장 제5쪽 합병 행 부기(mergerRowNote — 공용 fmt/renderDelta 경유)", () => {
    simulateFrenchBrowser();
    const note = BESSHI_P5_SECTION6.mergerRowNote(1_234_567, -2_345_678);
    expect(note).toContain("합병법인 1,234,567 − 피합병법인 안분 2,345,678");
    expect(BESSHI_P5_SECTION6.mergerRowNote(-1_234_567, 100)).toContain("△1,234,567");
  });

  it("비상장 제1쪽 자기주식 각주(buildTreasuryFormNotes — 공용 fmt 경유)", () => {
    simulateFrenchBrowser();
    const notes = buildTreasuryFormNotes(
      { totalShares: 1_000_000 } as never,
      { treasuryStockApplied: { purpose: "cancellation", shares: 100_000, effectiveTotalShares: 900_000 } } as never,
    );
    expect(notes[0]).toBe("① 발행주식총수 900,000주 = 발행주식총수 1,000,000주 − 소각·감자 목적 자기주식 100,000주");
  });

  it("양도 분리취득 산식 문구(PDF 산출근거에 실린다)", () => {
    simulateFrenchBrowser();
    const s = splitAcqBasisFormula({
      partLabel: "토지", legalBasis: "", reportedLabel: "상속개시일 평가액", sec164Label: "영 §164④ 가액",
      reported: 1_234_567, sec164: 1_000_000, convertedLabel: "", adopted: "reported", adoptedValue: 1_234_567,
    } as never);
    expect(s).toContain("1,234,567");
  });
});
