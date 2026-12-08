/**
 * @vitest-environment jsdom
 *
 * RO2612 view-stock-24 — §104⑤ 후단(§104①8호·9호 동일 자산 의제) 합산 조정액 카드가 **출력 항목 선택**으로 인쇄된다.
 *
 * 종전: 카드(`Cross1045AdjustmentCard`)가 `print:hidden`이고 어느 `PrintSection` 밖에 있어,
 * 「위 차이 N원은 이 계산기의 산출세액에 포함되어 있지 않습니다」는 고지가 어떤 출력물에도 나가지 않았다.
 * 신고서·계산 내역만 보는 사람에게 산출세액이 그만큼 덜 잡혔다는 사실이 전달되지 않는다.
 *
 * 수정: 자기 leaf(`cross-104-5-adjustment`)를 준다 — 화면 순서는 그대로, `data-print-id`도 유일하다.
 * 가용 목록(availablePrintIds)은 **카드가 실제로 그려질 때만** 그 leaf를 넣는다(거짓 선택 방지).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { flattenPrintSectionIds } from "@/lib/print/stock-transfer-print-sections";
import { passingBlockShareholderGate } from "../tax-engine/stock-transfer/_block-shareholder-fixture";

/* jsdom에는 IndexedDB가 없다 — 결과뷰 머리말 훅의 Dexie 접근을 끊는다 */
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { count: async () => 0, list: async () => [] } }));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));

afterEach(cleanup);

/** 기타자산(§94①4다) 1건 — 양도차익 3억 */
function otherAsset(o: Partial<StockTransferInput> = {}): StockTransferInput {
  return {
    marketType: "other_asset", isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0,
    isLargestShareholderGroup: false, combinedShareRatio: 0, combinedMarketCap: 0,
    priorYearEndDate: new Date("2023-12-31"), ...passingBlockShareholderGate(new Date("2024-06-01")),
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false,
    isMidsizeEnterprise: false, isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false,
    acquisitionDate: new Date("2020-01-01"), transferDate: new Date("2024-06-01"), shareCount: 100,
    totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual",
    perShareTransferPrice: 3_000_000 + 10_000, acquisitionMode: "actual", perShareAcquisitionPrice: 10_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual",
    actualExpenses: 0, filingType: "preliminary", filingDate: new Date("2024-08-31"), isElectronicFiling: false,
    filingViolation: "none", isFraudulent: false, isInternationalTransaction: false,
    realEstateGroupBasicDeductionUsed: 0,
    ...o,
  } as StockTransferInput;
}

const CARD_TITLE = "§104⑤ 비사업용 토지 합산 — 추가 확인이 필요합니다";
const LEAF = "cross-104-5-adjustment";

function cardRoot(container: HTMLElement): HTMLElement | null {
  const title = Array.from(container.querySelectorAll("*")).find(
    (el) => el.children.length === 0 && el.textContent === CARD_TITLE,
  );
  return (title?.closest("[data-tone], section, div") as HTMLElement | null) ?? null;
}

describe("RO2612 view-stock-24 — §104⑤ 합산 조정액 카드 인쇄", () => {
  it("레지스트리에 조정액 leaf가 있다", () => {
    expect(flattenPrintSectionIds()).toContain(LEAF);
  });

  it("조정액이 있으면 카드가 자기 leaf 안에 있고, 그 leaf를 고를 수 있으며, 카드 자체는 print:hidden이 아니다", () => {
    const r = calculateStockTransferTax(otherAsset({ nblRatioOfCorpAssets: 0.6, crossClause8TaxBase: 243_500_000 }));
    expect(r.cross1045Adjustment?.adjustment).toBe(25_580_000); // 전제 — 카드가 그려지는 격자
    const { container, getByTestId } = render(<StockTransferTaxResultView result={r} shareCount={100} />);
    const card = cardRoot(container);
    expect(card).not.toBeNull();
    expect(card!.closest(`[data-print-id="${LEAF}"]`)).not.toBeNull();
    // 카드부터 leaf 래퍼 직전까지 어느 조상도 print:hidden을 고정으로 달지 않는다
    let el: HTMLElement | null = card;
    while (el && el.getAttribute("data-print-id") !== LEAF) {
      expect(el.className).not.toContain("print:hidden");
      el = el.parentElement;
    }
    expect(container.querySelectorAll(`[data-print-id="${LEAF}"]`)).toHaveLength(1);
    // 출력 항목 선택 패널에 그 leaf 라벨이 뜬다
    // 조문 표기: 8·9호는 §104①의 호이고, 동일 자산 의제는 §104⑤ 본문 후단이다(⑤에는 1·2호만 있다)
    const panelText = getByTestId("print-selection-panel").textContent;
    expect(panelText).toContain("소득세법 §104⑤ 후단 — §104①8호·9호 합산 조정액");
    expect(panelText).not.toContain("§104⑤ 8호·9호");
  });

  it("조정액이 없으면 leaf도 없고 패널에도 뜨지 않는다(거짓 선택 방지)", () => {
    const r = calculateStockTransferTax(otherAsset({ nblRatioOfCorpAssets: 0.6 }));
    expect(r.cross1045Adjustment).toBeUndefined();
    const { container, getByTestId } = render(<StockTransferTaxResultView result={r} shareCount={100} />);
    expect(container.querySelector(`[data-print-id="${LEAF}"]`)).toBeNull();
    expect(getByTestId("print-selection-panel").textContent).not.toContain("§104①8호·9호 합산 조정액");
  });
});
