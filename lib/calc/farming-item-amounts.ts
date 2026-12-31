/**
 * 영농 분류 자산 한 건의 평가액 — 자동 합산(`suggestFarmingAssetValue`)과 2016.2.5. 전 「전부」 확인 판정이 함께 쓴다.
 *
 * `farming-asset-value-suggest`에 두지 않는 이유: 그 파일은 `inheritance-farming-deduction`을 import해 순환이 된다.
 */
import { calcCorporateStockAdjustedValue } from "@/lib/tax-engine/property-valuation-corporate";
import { resolveEngineValuatedAmount } from "@/lib/tax-engine/property-valuation";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 영농자산의 평가액(차감 전)과 영농상속재산가액 기준액.
 *   - 평가액은 상속재산에 넣는 값과 같아야 한다 — 엔진 평가(§66 담보채권액 하한 포함)를 쓴다.
 *   - 영농법인 주식은 사업무관자산을 뺀다(§16⑤2호 — §15⑤2호 준용). 총자산 미입력 시 차감하지 않는다.
 */
export function farmingItemAmounts(item: EstateItem, deathDate?: string): { raw: number; adjusted: number } {
  let raw: number;
  try {
    const [engineItem] = buildInheritanceEngineItems([item], deathDate || undefined);
    raw = resolveEngineValuatedAmount(engineItem, deathDate || undefined);
  } catch {
    raw = resolveEstateItemValue(item, deathDate); // 입력 중인 카드 — 평가 함수가 예외를 던진다
  }
  if (item.farmingCategory !== "corporate_stock" || !item.corporateTotalAssets) return { raw, adjusted: raw };
  return {
    raw,
    adjusted: calcCorporateStockAdjustedValue(
      raw,
      item.corporateTotalAssets,
      item.corporateNonBusinessAssets,
      deathDate,
    ).adjustedValue,
  };
}
