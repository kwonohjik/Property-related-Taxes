/**
 * @vitest-environment jsdom
 *
 * RO2612 D1 — 주식 결과 화면·신고서 anchor (계산 결과 화면·인쇄 출력 리뷰 2026-12)
 *
 * 핵심 묶음: 다종목 합산에서 결과 화면·신고서·사이드바가 대표 `result`(= **마지막 종목**)를 읽어
 * 합계와 다른 금액·행·라벨을 인쇄하던 결함. 대표 `result`는 이력·사이드바가 단건 결과를 전제해
 * 남겨 두고(Calculator `setResult(agg.items[last])`), **읽는 쪽**이 다종목이면 합계(aggregate)·전 종목을 본다.
 *
 *   D1-03  다종목 + 마지막 종목 비과세 → 비과세 전용 화면으로 가지 않는다
 *   D1-04  다종목 「계산 결과」 표·총 납부세액 = 엔진 합계(신고서 31행 합계와 같다)
 *   D1-05  비과세 종목 열은 19행부터 비우고 18-3행이 합계에서 뺀다(18 + 18-3 = 19)
 *   D1-06  기타자산 주식 신고기한 = §105①1호(달의 말일 + 2개월)
 *   D1-07  §104①9호 25% 구간 → 대주주 조문·§55① 8단계로 인용하지 않는다
 *   D1-09  비과세 고지 근거 = 비과세 사유별
 *   D1-11  누진 분해 등식 우변 = 영 §168② 차감 «전» 산출세액
 *   D1-12  사례 49 산식 카드 = 당회차분(own*) 양도가액·취득가액
 *   D1-13  24-1·24-2(영 §168②) 행이 종목 순서와 무관하게 나오고 24-1 + 24-2 (+ 24-3) = 25 (view-stock-02 엔진 수정 후)
 *   D1-15  비과세 정보용 표의 지방소득세 행 라벨이 0과 모순되지 않는다
 *   D1-18  납부지연 이자율 문구 = 기간별 이자율(국기령 §27조의4)
 *   D1-16  분할(lot) 모드에서 양도가액 산식 카드를 그리지 않는다
 *   D1-19  21행 합계 열 = 종목 열의 합(§94② 미적용 기타자산은 비움)
 *   D1-20  다종목 머리말에 마지막 종목의 종목명·증권사를 싣지 않는다
 *   D1-21  단건 결과 표에 공제·가산세·결정세액 행이 있어 표 안의 합이 성립한다
 *   D1-23  로트 매칭 표는 접어도 DOM에 남는다(인쇄 자동 펼침)
 *   D1-S02 비과세 결과 사이드바는 과세표준·산출세액을 과세 금액처럼 싣지 않는다
 *   D1-S05 단건 사이드바에 가산세·결정세액 줄이 있다
 */

import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import {
  calculateStockTransferTax,
  calculateStockTransferTaxAggregate,
} from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type {
  StockTransferInput,
  StockTransferResult,
} from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { buildRows, deriveColumns } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { rateLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import {
  ProgressiveTaxBreakdown,
  TransferPriceFormulaCard,
} from "@/components/calc/results/StockTransferTaxResultViewHelpers";
import { StockTransferPenaltySection } from "@/components/calc/results/StockTransferPenaltySection";
import { LotMatchingDetailCard } from "@/components/calc/results/LotMatchingDetailCard";
import { StockSidebar } from "@/components/calc/stock-transfer/StockSidebar";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const D = (s: string) => new Date(s);
const won = (n: number) => n.toLocaleString();

function input(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "kospi", isMajorShareholder: true, selfShareRatio: 0.03, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0.03, combinedMarketCap: 0, priorYearEndDate: D("2023-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: D("2022-01-01"),
    transferDate: D("2024-06-01"), shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 500_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
    filingType: "preliminary", filingDate: D("2024-08-31"), isElectronicFiling: false, filingViolation: "none", isFraudulent: false,
    isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
    ...o,
  } as StockTransferInput;
}

/** 코스피 대주주 — 과세 */
const A = input();
/** 코스피 장내 소액주주 — 비과세 */
const B = input({ isMajorShareholder: false, selfShareRatio: 0.0001, combinedShareRatio: 0.0001, transferDate: D("2024-07-01"), perShareTransferPrice: 200_000 });
/** 코스피 대주주 — 과세(두 번째) */
const C = input({ transferDate: D("2024-07-01"), perShareTransferPrice: 200_000 });

/** 과점주주(§94①4다) + 영 §168② 기납부세액 */
const GATE = {
  isQualifyingBlockShareholder: true, blockShareholderRealEstateRatio: 0.7, blockShareholderOwnershipRatio: 0.6,
  cumulativeTransferRatio: 0.6, aggregationFirstTransferDate: D("2023-01-10"),
} as Partial<StockTransferInput>;
function blkInput(o: Partial<StockTransferInput> = {}) {
  return input({
    marketType: "other_asset", selfShareRatio: 0.6, combinedShareRatio: 0.6, shareCount: 60_000, totalIssuedShares: 100_000,
    perShareTransferPrice: 25_000, perShareAcquisitionPrice: 10_000, acquisitionDate: D("2010-05-10"),
    transferDate: D("2025-03-14"), priorYearEndDate: D("2024-12-31"), filingDate: D("2025-05-31"), isSmallMediumEnterprise: true,
    ...GATE, priorMajorShareholderTax: 15_000_000, ...o,
  });
}
const lstInput = input({
  marketType: "kosdaq", shareCount: 500, perShareTransferPrice: 200_000, perShareAcquisitionPrice: 50_000,
  transferDate: D("2025-04-01"), priorYearEndDate: D("2024-12-31"), filingDate: D("2025-05-31"),
});

function aggOf(inputs: StockTransferInput[]) {
  const agg = calculateStockTransferTaxAggregate(inputs as never);
  return { agg, last: agg.items[agg.items.length - 1], meta: { items: agg.items, aggregated: agg } };
}

function rowsOf(inputs: StockTransferInput[]) {
  const { last, meta } = aggOf(inputs);
  const { columns } = deriveColumns(last, meta);
  const rows = buildRows(last, columns, meta);
  const row = (p: string) => rows.find((r) => r.label.trim().startsWith(p));
  return { rows, row, columns, meta };
}

/** 「총 납부세액 (양도세 + 지방세)」 상자의 금액 */
function totalBoxValue(container: HTMLElement): string | undefined {
  const label = Array.from(container.querySelectorAll("span")).find((s) => s.textContent === "총 납부세액 (양도세 + 지방세)");
  return label?.nextElementSibling?.textContent ?? undefined;
}

describe("D1-03·04 다종목 결과 화면 = 엔진 합계", () => {
  it("D1-03: 마지막 종목이 비과세여도 비과세 전용 화면이 아니고 총 납부세액 = 합계", () => {
    const { agg, last, meta } = aggOf([A, B]);
    expect(last.isExempt).toBe(true); // 전제 — 마지막 종목이 비과세
    expect(agg.totalFinalTax).toBeGreaterThan(0);
    const { container } = render(<StockTransferTaxResultView result={last} shareCount={100} aggregate={meta} />);
    const text = container.textContent ?? "";
    expect(text).not.toContain("비과세 (양도소득세 없음)");
    expect(totalBoxValue(container)).toBe(won(agg.totalFinalTax + agg.totalLocalIncomeTax));
  });

  it("D1-04: 대주주 2종목 — 총 납부세액이 마지막 종목 값이 아니라 합계", () => {
    const { agg, last, meta } = aggOf([A, C]);
    expect(agg.totalFinalTax + agg.totalLocalIncomeTax).not.toBe(last.finalTax + last.localIncomeTax);
    const { container } = render(<StockTransferTaxResultView result={last} shareCount={100} aggregate={meta} />);
    expect(totalBoxValue(container)).toBe(won(agg.totalFinalTax + agg.totalLocalIncomeTax));
    expect(container.textContent).toContain("2종목 합산");
  });

  it("D1-04: 대표 종목 고지는 순번(「2번째(마지막)」)이고 화면에 한 번만 보인다", () => {
    const { last, meta } = aggOf([A, C]);
    const { container } = render(<StockTransferTaxResultView result={last} shareCount={100} aggregate={meta} />);
    const notices = Array.from(container.querySelectorAll("p")).filter((p) =>
      (p.textContent ?? "").startsWith("분류 배지·산식·상세 카드는"),
    );
    expect(notices.length).toBeGreaterThan(0);
    expect(notices[0].textContent).toContain("2번째(마지막으로 입력한) 종목");
    const screenVisible = notices.filter((p) => !p.closest(".hidden"));
    expect(screenVisible).toHaveLength(1);
  });

  it("D1-20: 다종목 머리말·신고서 메타에 마지막 종목의 종목명·증권사를 싣지 않는다", () => {
    const { last, meta } = aggOf([A, C]);
    const { container } = render(
      <StockTransferTaxResultView
        result={last}
        shareCount={100}
        aggregate={meta}
        securityName="마지막종목"
        securityCode="000000"
        brokerage="마지막증권"
        transferDate="2024-07-01"
      />,
    );
    const text = container.textContent ?? "";
    expect(text).not.toContain("마지막종목");
    expect(text).not.toContain("마지막증권");
    expect(text).toContain("2종목 합산 신고");
  });
});

describe("D1-05 비과세 종목이 섞인 다종목 신고서", () => {
  const { row, meta } = rowsOf([A, B]);
  const exemptKey = `stock${meta.items.findIndex((i) => i.isExempt)}`;
  it("비과세 종목 열은 19·20·22·25행이 비어 있다", () => {
    for (const p of ["19.", "20.", "22.", "25."]) expect(row(p)!.values[exemptKey]).toBeNull();
  });
  it("합계 열: 18 + 18-3 = 19", () => {
    const v18 = row("18. 양도차익")!.values.total as number;
    const v183 = row("18-3.")!.values.total as number;
    expect(v18 + v183).toBe(row("19.")!.values.total);
  });
  it("비과세 종목이 차손이면 18-3은 양수(되돌림)이고 라벨이 「△」로 단정하지 않는다", () => {
    const Bloss = input({
      isMajorShareholder: false, selfShareRatio: 0.0001, combinedShareRatio: 0.0001,
      transferDate: D("2024-07-01"), perShareTransferPrice: 50_000,
    });
    const r = rowsOf([A, Bloss]);
    const r183 = r.row("18-3.")!;
    expect(r.meta.items[1].isExempt).toBe(true); // 전제
    expect(r183.values.total as number).toBeGreaterThan(0);
    expect(r183.label).not.toContain("△");
    expect((r.row("18. 양도차익")!.values.total as number) + (r183.values.total as number)).toBe(r.row("19.")!.values.total);
  });
});

describe("D1-13 영 §168② 행은 종목 순서와 무관", () => {
  for (const [name, order] of [
    ["과점 → 대주주", [blkInput(), lstInput]],
    ["대주주 → 과점", [lstInput, blkInput()]],
  ] as const) {
    it(name, () => {
      const { row } = rowsOf([...order]);
      expect(row("24-1.")).toBeDefined();
      expect(row("24-2.")).toBeDefined();
      expect(row("25.")!.labelNote).toContain("영 §168② 차감 후"); // 신고서 항목명은 「항목명 (서식 칸)」만 — 산정 근거는 `labelNote`(결과 「신고서 항목 주석」)로 옮겼다(2026-12-18 Q-2)
    });
    // view-stock-02(엔진) 수정 후 — 24-1 + 24-2 (+ 24-3) = 25가 합계 열·종목 열 모두에서 성립한다.
    it(`${name}: 24-1 + 24-2 = 25 (합계 열·종목 열)`, () => {
      const { row, columns, meta } = rowsOf([...order]);
      const n = (p: string, k: string) => (row(p)?.values[k] as number | null | undefined) ?? 0;
      for (const c of columns) {
        expect(n("24-1.", c.key) + n("24-2.", c.key) + n("24-3.", c.key)).toBe(n("25.", c.key));
      }
      // 합계 열 24-1은 종목 열 24-1의 합(역산값이 아니다)
      const itemKeys = columns.filter((c) => c.key !== "total").map((c) => c.key);
      expect(n("24-1.", "total")).toBe(itemKeys.reduce((s, k) => s + n("24-1.", k), 0));
      expect(n("25.", "total")).toBe(meta.aggregated.totalCalculatedTax);
      // 과점 종목 열의 25 = 단건 산출세액
      const blkKey = `stock${meta.items.findIndex((i) => i.clause168_2Credit)}`;
      expect(n("25.", blkKey)).toBe(calculateStockTransferTax(blkInput()).calculatedTax);
    });
  }
  it("기타자산 2건(§104⑤ 비교과세) + 차감 — 합계 열 24-1 + 24-2 = 25", () => {
    const { row, meta } = rowsOf([blkInput(), blkInput({ priorMajorShareholderTax: 0, transferDate: D("2025-04-14") })]);
    expect(meta.aggregated.otherAssetComparativeTax).toBeDefined(); // 전제
    const t = (p: string) => (row(p)?.values.total as number | null | undefined) ?? 0;
    expect(t("24-2.")).toBe(-15_000_000);
    expect(t("24-1.") + t("24-2.") + t("24-3.")).toBe(t("25."));
    expect(t("24-1.")).toBe(meta.aggregated.otherAssetComparativeTax!.aggregatedTax);
  });
});

describe("D1-06 신고기한 — 기타자산 주식은 §105①1호", () => {
  it("과점주주 단건 → 32행 §105①1호 (달의 말일)", () => {
    const r = calculateStockTransferTax(blkInput());
    const rows = buildRows(r, deriveColumns(r).columns);
    const r32 = rows.find((x) => x.label.startsWith("32."))!;
    expect(r32.labelNote).toContain("§105①1호");
    expect(r32.values.total).toContain("달의 말일 + 2개월");
  });
  it("과점주주 + 코스닥 대주주 합산 → 종목별(1호·2호)", () => {
    const { row } = rowsOf([blkInput(), lstInput]);
    expect(row("32.")!.labelNote).toContain("§105①1호·2호");
  });
  it("코스피 대주주 단건 → 종전 §105①2호", () => {
    const r = calculateStockTransferTax(A);
    const rows = buildRows(r, deriveColumns(r).columns);
    expect(rows.find((x) => x.label.startsWith("32."))!.labelNote).toContain("§105①2호");
  });
  it("가산세 카드 안내도 §105①1호", () => {
    const r = calculateStockTransferTax(blkInput({ isElectronicFiling: true }));
    expect(r.electronicFilingCredit).toBeGreaterThan(0); // 전제 — 카드가 렌더된다
    const { container } = render(<StockTransferPenaltySection result={r} />);
    expect(container.textContent).toContain("주식 양도세 신고기한 (§105①1호)");
    expect(container.textContent).not.toContain("반기 말일");
  });
  it("D1-18: 납부지연 이자율은 고정값이 아니라 기간별(국기령 §27조의4) — 「1일 22/100,000」 단정 없음", () => {
    const r = calculateStockTransferTax(blkInput({ isElectronicFiling: true }));
    const { container } = render(<StockTransferPenaltySection result={r} />);
    const text = container.textContent ?? "";
    expect(text).toContain("기간별 1일 이자율");
    expect(text).toContain("현행 1일 10만분의 22, 이자율 개정 전 기간은 당시 이자율로 나눠 계산 (국기령 §27조의4)");
    expect(text).not.toContain("1일 22/100,000");
  });
});

describe("D1-07·D1-11 세율 근거·누진 분해", () => {
  it("D1-07: §104①9호 25% 구간 → §104①9호 세율표 (대주주 가목2)·§55① 8단계 아님)", () => {
    const base = calculateStockTransferTax(blkInput({ priorMajorShareholderTax: undefined }));
    const nbl = { ...base, taxCategory: "other_asset_block_shareholder_nbl", appliedRate: 0.25 } as StockTransferResult;
    expect(rateLabel(nbl)).toBe("25.0% (§104①9호 세율표)");
    const { container } = render(<ProgressiveTaxBreakdown result={{ ...nbl, progressiveDeduction: 1_260_000 }} />);
    expect(container.textContent).toContain("§104①9호");
    expect(container.textContent).not.toContain("8단계");
  });

  it("D1-11: 영 §168② 차감이 있으면 등식 우변은 차감 전 산출세액", () => {
    const r = calculateStockTransferTax(blkInput());
    const c = r.clause168_2Credit!;
    expect(c.deducted).toBeGreaterThan(0); // 전제
    const { container } = render(<ProgressiveTaxBreakdown result={r} />);
    const text = container.textContent ?? "";
    expect(text).toContain(`= ${won(c.grossCalculatedTax)}`);
    expect(text).toContain(`− 대주주로서 납부한 세액 ${won(c.deducted)}`);
  });
});

describe("D1-19 21행 합계 열 = 종목 열의 합", () => {
  it("§94② 미적용 기타자산(직접 선택)이 섞여도 합계 열이 비어 있다", () => {
    const { row, meta } = rowsOf([lstInput, blkInput({ priorMajorShareholderTax: undefined })]);
    expect(meta.items.some((i) => i.section94_2Applied)).toBe(false); // 전제
    expect(row("21.")!.values.total).toBeNull();
  });
});

describe("D1-09·D1-15 비과세 단건 화면", () => {
  const r = calculateStockTransferTax(B);
  it("D1-15: 지방소득세 행 라벨이 「비과세 미적용」이 아니다", () => {
    expect(r.isExempt).toBe(true);
    const { container } = render(<StockTransferTaxResultView result={r} shareCount={100} />);
    expect(container.textContent).not.toContain("지방소득세 (10%) — 비과세 미적용");
    expect(container.textContent).toContain("지방소득세 — 비과세로 부과되지 않음");
  });
  it("D1-09: K-OTC 벤처 비과세 고지는 장내 비대주주 반대해석 문구가 아니다", () => {
    const kotc = { ...r, exemptReason: "kotc_venture" } as StockTransferResult;
    const { container } = render(<StockTransferTaxResultView result={kotc} shareCount={100} />);
    const text = container.textContent ?? "";
    expect(text).toContain("조특법 §14①7호");
    expect(text).not.toContain("반대해석(비대주주의 장내 양도는 과세대상 아님)");
  });
});

describe("D1-21 단건 결과 표 — 공제·가산세 행", () => {
  it("전자신고 공제가 있으면 표 안에 공제·결정세액 행이 있다", () => {
    const r = calculateStockTransferTax(input({ isElectronicFiling: true }));
    expect(r.electronicFilingCredit).toBeGreaterThan(0); // 전제
    const { container } = render(<StockTransferTaxResultView result={r} shareCount={100} />);
    const text = container.textContent ?? "";
    expect(text).toContain("△ 전자신고 세액공제");
    expect(text).toContain(`결정세액 (10원 미만 절사)${won(r.finalTax)}`);
  });
});

describe("D1-12 사례 49 산식 카드 = 당회차분", () => {
  it("기신고 합산이 있으면 양도가액·취득가액이 own* 값이다", () => {
    const r0 = calculateStockTransferTax(
      blkInput({
        priorMajorShareholderTax: undefined,
        priorTransferPrice: 600_000_000, priorAcquisitionPrice: 450_000_000, priorExpenses: 0, priorShareCount: 30_000,
        priorAggregationSourceCount: 1,
      } as Partial<StockTransferInput>),
    );
    expect(r0.priorAggregation).toBeDefined(); // 전제 — 합산 총액 ≠ 당회차분
    const r = {
      ...r0,
      valuationDetail: { ...(r0.valuationDetail ?? {}), method: "acq_face_value_only", acqFaceValuePerShare: 5_000, finalPerShareValue: 64_000 },
    } as StockTransferResult;
    const { getByTestId } = render(<StockTransferTaxResultView result={r} shareCount={60_000} acqFaceValueOnly />);
    const card = getByTestId("case49-formula-card").textContent ?? "";
    expect(card).toContain(won(r.ownTransferPrice));
    expect(card).not.toContain(won(r.transferPrice));
  });
});

describe("D1-16·D1-23 분할(lot) 모드", () => {
  const lotDetail = {
    method: "fifo", matched: [], warnings: [], totalTransferPrice: 0, totalAcquisitionPrice: 0,
    shortTermGain: 0, longTermGain: 0, totalGain: 0,
  } as unknown as NonNullable<StockTransferResult["lotMatchingDetail"]>;
  it("D1-16: lotMatchingDetail이 있으면 양도가액 산식 카드를 그리지 않는다", () => {
    const r = { ...calculateStockTransferTax(A), lotMatchingDetail: lotDetail } as StockTransferResult;
    const { container } = render(
      <TransferPriceFormulaCard result={r} shareCount={0} transferActualInputMode="per_share" perShareTransferPrice={0} />,
    );
    expect(container.textContent).toBe("");
  });
  it("D1-23: 접어도 매칭 표가 DOM에 남고 인쇄 시 펼쳐진다", () => {
    const { container, getByRole } = render(<LotMatchingDetailCard detail={lotDetail} />);
    fireEvent.click(getByRole("button"));
    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    expect(table!.parentElement!.className).toContain("hidden print:block");
  });
});

describe("D1-S02·S05 사이드바 (⑥)", () => {
  function sidebarText(result: StockTransferResult) {
    useStockTransferStore.setState({
      formData: { ...createInitialStockFormData(), marketType: "kospi" },
      savedItems: [],
      result,
      aggregateResult: null,
    });
    const { container } = render(<StockSidebar currentStep={3} onStepClick={() => {}} />);
    return container.textContent ?? "";
  }
  beforeEach(() => cleanup());
  it("S02: 비과세 결과는 산출세액 줄 없이 「비과세」 줄", () => {
    const r = calculateStockTransferTax(B);
    expect(r.calculatedTax).toBeGreaterThan(0); // 전제 — 정보용 echo가 남아 있다
    const text = sidebarText(r);
    expect(text).not.toContain("산출세액");
    expect(text).toContain("비과세 — 최종 납부세액");
    // 기본공제도 정보용 echo(가상)다 — 비과세인데 공제를 쓴 것처럼 보이지 않게 한다
    expect(r.basicDeduction).toBeGreaterThan(0); // 전제
    expect(text).not.toContain("기본공제");
  });
  it("S05: 전자신고 세액공제만 있으면 공제 줄이 결정세액 줄과 함께 나온다", () => {
    const r = calculateStockTransferTax(input({ isElectronicFiling: true }));
    expect(r.electronicFilingCredit).toBeGreaterThan(0); // 전제
    const text = sidebarText(r);
    expect(text).toContain(`△ 전자신고 세액공제-${won(r.electronicFilingCredit)}`);
    expect(text).toContain(`결정세액${won(r.finalTax)}`);
  });
  it("S05: 무신고 가산세가 있으면 가산세·결정세액 줄", () => {
    const r = calculateStockTransferTax(input({ filingViolation: "non_report", filingDate: D("2025-03-31") }));
    const penalty = r.underReportPenalty + r.latePaymentPenalty;
    expect(penalty).toBeGreaterThan(0); // 전제
    const text = sidebarText(r);
    expect(text).toContain(`가산세${won(penalty)}`);
    expect(text).toContain(`결정세액${won(r.finalTax)}`);
  });
});
