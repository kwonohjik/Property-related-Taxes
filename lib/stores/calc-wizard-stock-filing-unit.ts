/**
 * 주식 양도세 — «신고 전체에 하나»인 값 (다종목 = 하나의 양도소득과세표준 신고서).
 *
 * `carryFilingFields`는 종목을 확정할 때 한 번만 승계한다. 그 뒤에 편집기에서 바꾼 값이 확정 종목에 닿지 않으면
 * 종목마다 신고일이 갈리고, ⑧이 앞 종목의 옛 값을 오류로 낸다. store 액션이 이 목록으로 맞춘다
 * (`useEffect` 미러링 아님).
 */
import type { StockTransferFormData } from "./calc-wizard-stock-form";

/** 신고 전체에 하나인 값 — 확정 종목에도 같은 값을 둔다 */
export const STOCK_FILING_UNIT_SYNC_KEYS = ["filingDate", "lateFilingNotified"] as const;

/** 이력 합산 진입 때 기본값으로 되돌리는 가산세 칸 (ST-56 · 국세기본법 §47의2⑤·§47의3⑥) */
export const STOCK_FILING_PENALTY_KEYS = [
  "filingViolation",
  "isFraudulent",
  "isInternationalTransaction",
  "originalFiledTax",
  "priorPaidTax",
  "interestSurcharge",
  "fraudulentPortion",
  "unpaidTax",
  "paymentDeadline",
  "actualPaymentDate",
  "lateFilingNotified",
] as const;

type SyncValues = Partial<Pick<StockTransferFormData, (typeof STOCK_FILING_UNIT_SYNC_KEYS)[number]>>;

/** `source`에 들어 있는 동기화 키만 뽑는다 — 하나도 없으면 `undefined` */
export function pickStockFilingUnitSync(source: Partial<StockTransferFormData>): SyncValues | undefined {
  const picked = Object.fromEntries(
    STOCK_FILING_UNIT_SYNC_KEYS.filter((k) => source[k] !== undefined).map((k) => [k, source[k]]),
  ) as SyncValues;
  return Object.keys(picked).length > 0 ? picked : undefined;
}

export function applyStockFilingUnitSync(
  items: StockTransferFormData[],
  values: SyncValues | undefined,
): StockTransferFormData[] {
  return values ? items.map((item) => ({ ...item, ...values })) : items;
}

/**
 * 저장분(sessionStorage·이력)의 확정 종목을 편집기 값에 맞춘다.
 * 편집기 신고일이 비어 있으면 그대로 둔다 — 확정 종목에만 남은 신고일을 지우지 않는다.
 */
export function alignStockFilingUnit(
  formData: StockTransferFormData,
  savedItems: StockTransferFormData[],
): StockTransferFormData[] {
  return formData.filingDate
    ? applyStockFilingUnitSync(savedItems, pickStockFilingUnitSync(formData))
    : savedItems;
}
