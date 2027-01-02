/**
 * 분할 모드의 «이 계산의 양도일» — ④·화면·검증 단일 소스
 *
 * 분할 모드에는 폼-전역 양도일 칸이 없다(lot 일자가 정본 — 단일→분할 전환이 그 칸을 비운다).
 * ④는 가장 이른 매도 lot 일자를 엔진 `transferDate`로 싣는다(대주주 임계 연도·증권거래세율·
 * 4호 판정·§165④ 연혁·신고기한). 화면·검증이 폼-전역 칸(빈 값)을 읽으면 그 판정들을 건너뛰거나
 * 엔진과 다른 날짜로 재게 된다 ⇒ 같은 값을 여기서 한 번만 정한다.
 *
 * 과점주주(다목)의 분할 양도는 누적 양도가 50% 이상이 된 날이 양도시기다(영 §162①10호).
 * 그 뒤에 처음 판 경우의 양도시기는 조문이 정하지 않아 본인의 첫 매도일을 쓴다(확인 필요).
 *
 * 분할이 아니면(단일·lots-only) 폼-전역 양도일이 정본이다.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

export type EffectiveTransferDateFields = Pick<StockTransferFormData, "transferDate"> &
  Partial<
    Pick<StockTransferFormData, "lotsMode" | "transferLots" | "isQualifyingBlockShareholder" | "blockShareholderCrossingDate">
  >;

/** 가장 이른 매도 건의 일자 — 없으면 빈 값 */
export function earliestSaleDate(lots: readonly { transferDate: string }[] | undefined): string {
  return (
    (lots ?? [])
      .map((l) => l.transferDate)
      .filter((d) => d && d.length > 0)
      .sort()[0] ?? ""
  );
}

/** 「누적 양도가 50% 이상이 된 날」을 묻는 입력인가 — 분할 모드의 다목 */
export function asksBlockShareholderCrossingDate(
  form: Pick<EffectiveTransferDateFields, "lotsMode" | "isQualifyingBlockShareholder">,
): boolean {
  return form.lotsMode === "split" && form.isQualifyingBlockShareholder === true;
}

/** 물어야 하는데 비어 있는가 — ⑧과 이력 재계산이 막는다 */
export function isBlockShareholderCrossingDateMissing(
  form: Pick<EffectiveTransferDateFields, "lotsMode" | "isQualifyingBlockShareholder" | "blockShareholderCrossingDate">,
): boolean {
  return asksBlockShareholderCrossingDate(form) && !form.blockShareholderCrossingDate;
}

export const BLOCK_SHAREHOLDER_CROSSING_DATE_REQUIRED =
  "과점주주(다목) 주식을 나누어 양도했으면 「누적 양도가 50% 이상이 된 날」을 입력하세요 (소득세법 시행령 §162①10호)";

export function effectiveTransferDate(form: EffectiveTransferDateFields): string {
  if (form.lotsMode !== "split") return form.transferDate;
  const earliest = earliestSaleDate(form.transferLots);
  const crossing = asksBlockShareholderCrossingDate(form) ? (form.blockShareholderCrossingDate ?? "") : "";
  return earliest && crossing > earliest ? crossing : earliest;
}
