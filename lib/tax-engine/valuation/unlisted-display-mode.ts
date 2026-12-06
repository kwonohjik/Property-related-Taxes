/**
 * 비상장주식 간편(V1)·정식(V2) 평가 모드 판정 — 평가 모듈에 의존하지 않는 leaf (resolve-estate-item-value·stock-market-value-premium·⑫ 공용).
 * resolve-estate-item-value.ts에서 옮겼다(그 파일은 다시 내보낸다) — stock-market-value-premium이 순환 import 없이 쓰도록.
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { VALUATION } from "@/lib/tax-engine/legal-codes";

/**
 * 비상장주식 표시 모드 도출 — 단일 진실 헬퍼.
 * (J-1 이동: lib/calc/stock-valuation.ts → 엔진. EstateItem 필드 접근만이라 무손실.)
 *
 * 우선순위 (2026-05-31 보강 — V1 사용자 보호):
 *   1. `unlistedValuationMode` 명시 → 그대로 사용 (사용자 명시 선택 최우선)
 *   2. `unlistedStockData` 존재 → "simple" (V1 사용자 보호. V2 객체가 stale 잔류해도 V1 우선)
 *   3. `unlistedStockValuationV2` 단독 → "formal"
 *   4. 모두 없음 → "simple" (default)
 *
 * 보강 사유: 사용자 store에 `unlistedValuationMode` 필드가 명시 저장되지 않은 채
 * V2 객체만 stale 잔류한 케이스(사용자가 한 번 V2 켰다가 V1로 복귀)에서,
 * 종전 default "formal" → V2 라우팅 → V1 산식 무시되어 dual-truth 발생.
 * `unlistedStockData` 존재 시 simple 우선으로 V1 사용자 보호. V2 정식 사용자는
 * unlistedStockData를 사용하지 않으므로 영향 없음(또는 mode 명시로 1순위 hit).
 *
 * @param item EstateItem (category: "unlisted_stock" 상정)
 * @returns "simple" | "formal"
 */
export function resolveUnlistedDisplayMode(item: EstateItem): "simple" | "formal" {
  if (item.unlistedValuationMode) return item.unlistedValuationMode;
  if (item.unlistedStockData) return "simple";
  if (item.unlistedStockValuationV2) return "formal";
  return "simple";
}

/** 엔진이 정식평가(V2)로 평가하는 비상장주식인가 — `evaluateAllEstateItems` V2 라우팅과 같은 조건 */
export function isFormalUnlistedV2(item: EstateItem): boolean {
  return item.category === "unlisted_stock" && resolveUnlistedDisplayMode(item) === "formal" && !!item.unlistedStockValuationV2;
}

const FORMAL_V2_MARKET_FIELDS = ["marketValue", "appraisedValue", "similarSalesValue", "standardPrice"] as const;

export const FORMAL_V2_MARKET_FIELD_MESSAGE = `정식평가(V2) 비상장주식에는 시가·감정가액·매매사례가액·기준시가를 함께 보낼 수 없습니다 — 정식평가는 보충적 평가(${VALUATION.UNLISTED_FORMULA})입니다. 시가(${VALUATION.MARKET_VALUE_RANGE})로 평가하려면 정식평가 입력을 빼세요.`;

/** 정식평가(V2) 비상장주식에 함께 들어온 시가류 칸 — ⑫ 차단용. 없으면 undefined */
export function formalV2MarketFieldConflict(item: EstateItem): (typeof FORMAL_V2_MARKET_FIELDS)[number] | undefined {
  if (!isFormalUnlistedV2(item)) return undefined;
  return FORMAL_V2_MARKET_FIELDS.find((k) => {
    const v = item[k];
    return typeof v === "number" && v > 0;
  });
}
