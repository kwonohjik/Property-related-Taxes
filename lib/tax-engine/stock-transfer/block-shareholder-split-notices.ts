/**
 * 과점주주(법 §94①4 다목) 분할 양도의 양도시기 고지 (영 §162①10호)
 *
 * 조문은 누적 양도가 50% 이상이 되는 날만 정한다. 그 뒤의 추가 양도·라목과 겹치는 주식·증권거래세율의 기준일은
 * 정하지 않으므로 계산에 쓴 날을 밝히고 확인 필요로 알린다.
 */
import { STOCK_BLOCK_SHAREHOLDER } from "../legal-codes/stock-block-shareholder";
import { calcSecuritiesTransactionTax } from "./securities-transaction-tax";
import type { StockTransferInput } from "./types/stock-transfer.types";

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** @param input 다목 요건을 충족한 분할 입력 — `transferDate`는 50% 도달일(도달 뒤에 처음 팔았으면 첫 매도일) */
export function blockShareholderSplitNotices(input: StockTransferInput): string[] {
  const law = STOCK_BLOCK_SHAREHOLDER.TRANSFER_TIMING_162_1_10;
  const { transferDate } = input;
  const saleDates = (input.transferLots ?? []).map((l) => l.transferDate);
  const notices: string[] = [];

  if (saleDates.some((d) => d < transferDate)) {
    notices.push(
      `누적 양도가 50% 이상이 된 날(${isoDay(transferDate)})을 양도시기로 계산했습니다. 양도가액은 실제로 판 날의 가액입니다(${law}).`,
    );
    if (input.isHeavyRealEstateForRate) {
      notices.push(
        `다목과 라목에 함께 해당하는 주식입니다. 이 주식에도 50% 도달일을 양도시기로 보는지는 확인 필요입니다(${law}).`,
      );
    }
    if (input.transferLots?.some((l) => l.transferStdPricePerShare !== undefined)) {
      notices.push(
        `환산에 쓴 양도 당시 기준시가는 매도 건마다 입력한 값입니다. 50% 도달일의 기준시가를 써야 하는지는 확인 필요입니다(${law}).`,
      );
    }
  }
  if (saleDates.some((d) => d > transferDate)) {
    notices.push(`50%를 넘긴 뒤 판 주식의 양도시기는 확인 필요입니다. 매도일을 양도시기로 보았습니다(${law}).`);
  }

  const stxRate = (d: Date) => calcSecuritiesTransactionTax({ ...input, transferDate: d }, 10_000).totalTax;
  if (saleDates.some((d) => stxRate(d) !== stxRate(transferDate))) {
    notices.push(
      `증권거래세는 ${isoDay(transferDate)}의 세율로 표시했습니다. ${law}는 양도소득세의 양도시기라, 실제 매도일의 세율을 쓰는지는 확인 필요입니다.`,
    );
  }
  return notices;
}
