/**
 * anchor — 주식 신고서 양식: 항목명·값만, 조문·산식·설명은 결과 「핵심 결과」의 「신고서 항목 주석」으로 (2026-12-18 사용자 요청 · P3)
 *
 * 계획서: `docs/02-design/features/filing-form-annotation-cleanup.plan.md`
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, within } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { StockFilingFormTable } from "@/components/calc/stock-transfer/StockFilingFormTable";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import { splitBasis } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

const D = (s: string) => new Date(s);
/** 코스피 대주주 — 과세(신고불성실·납부지연 행·세율 근거가 다 있는 단건) */
const input = (o: Partial<StockTransferInput> = {}): StockTransferInput =>
  ({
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
  }) as StockTransferInput;

describe("P3 — 주식 신고서 양식", () => {
  it("🔴 항목명 칸에 조문(§)이 없고, 표 아래 ※ 안내 블록도 없다", () => {
    const r = calculateStockTransferTax(input());
    const { container } = render(<StockFilingFormTable result={r} />);
    const itemCells = [...container.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("td")?.textContent ?? "");
    expect(itemCells.length).toBeGreaterThan(20);
    expect(itemCells.filter((t) => t.includes("§"))).toEqual([]);
    expect(container.textContent).not.toContain("* 금액 단위");
    expect(container.textContent).not.toContain("본 표는 참고용입니다");
  });

  it("🔴 뺀 근거는 「신고서 항목 주석」 줄로 남는다 — 26·27행 가산세 근거 · 23행 세율 근거 · 표 아래 안내", () => {
    const lines = stockFilingAnnotationLines(calculateStockTransferTax(input()));
    expect(lines).toContain("26. 신고불성실 가산세 — 국세기본법 §47조의2·§47조의3");
    expect(lines).toContain("27. 납부지연 가산세 — 국세기본법 §47조의4");
    expect(lines.some((l) => l.startsWith("23. 적용 세율 — ") && l.includes("§104①11"))).toBe(true);
    expect(lines).toContain("금액 단위: 원. 본세·가산세 10원 미만 절사 (국고금 관리법 §47①).");
  });

  it("결과뷰 「핵심 결과」 카드 안에 실린다", () => {
    const r = calculateStockTransferTax(input());
    const { container } = render(<StockTransferTaxResultView result={r} shareCount={100} />);
    const box = within(container).getByTestId("stock-filing-annotations");
    expect(box.textContent).toContain("신고서 항목 주석");
    expect(box.closest("[data-print-section='calculation'], [data-print-id='calculation']")).not.toBeNull();
  });

  it("🔴 04행 환산취득가 근거는 환산 산식 조문(영 §176의2②1호) — 취득 후 상장 전용 §165⑤가 아니다", () => {
    const lines = stockFilingAnnotationLines({ ...calculateStockTransferTax(input()), acquisitionMode: "estimated" });
    expect(lines).toContain("04. 취득가액 산정 방식 — 환산취득가 (소득세법 시행령 §176의2②1호)");
  });

  it("splitBasis — 「값 (…§…)」은 값과 원문으로, § 없는 괄호·괄호 없는 값은 그대로", () => {
    expect(splitBasis("20% (§118의11 → §104①11 가목2) 준용)")).toEqual({ value: "20%", basis: "20% (§118의11 → §104①11 가목2) 준용)" });
    expect(splitBasis("환산취득가 (소득세법 시행령 §176의2②1호)")).toEqual({
      value: "환산취득가",
      basis: "환산취득가 (소득세법 시행령 §176의2②1호)",
    });
    expect(splitBasis("기타자산 §104①9호 (③란 합산 제외)")).toEqual({ value: "기타자산 §104①9호 (③란 합산 제외)" });
    expect(splitBasis("실가")).toEqual({ value: "실가" });
  });
});
