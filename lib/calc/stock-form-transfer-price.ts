import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

/**
 * 폼 입력만으로 계산 가능한 양도가액 — **결과 도착 전 추정치**.
 *
 * 사이드바(편집 중·확정 종목)와 3단계 증권거래세 참고 금액이 함께 쓴다. 분할이면 매도 건별 합계다.
 */
export function computeFormTransferPrice(f: StockTransferFormData): number | null {
  if (f.lotsMode === "split") {
    const lotSum = f.transferLots.reduce(
      (s, l) => s + parseAmount(l.perShareTransferPrice) * parseInt(l.shareCount || "0", 10),
      0,
    );
    return lotSum > 0 ? lotSum : null;
  }
  // single 모드 — transferActualInputMode 분기 (per_share / total)
  const priceMode = f.transferPriceMode || "actual";
  const actualMode = f.transferActualInputMode || "total"; // 3중 패턴 default
  let transferPrice: number | null = null;
  if (priceMode === "actual") {
    if (actualMode === "total") {
      const total = parseAmount(f.transferTotalPrice);
      transferPrice = total > 0 ? total : null;
    } else {
      const perShare = parseAmount(f.perShareTransferPrice);
      const count = parseInt(f.shareCount || "0", 10);
      transferPrice = perShare > 0 && count > 0 ? perShare * count : null;
    }
  }
  const exchangeTotal =
    parseAmount(f.exchangePropertyValue) +
    parseAmount(f.exchangeDebtRelief) +
    parseAmount(f.exchangeCash);
  return priceMode === "exchange" ? (exchangeTotal > 0 ? exchangeTotal : null) : transferPrice;
}
