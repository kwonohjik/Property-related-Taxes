/**
 * 상속 재해손실공제(§23) 폼 — 손실된 재산별 행과 ④ 변환. 화면·④가 같은 행 목록을 쓴다.
 */
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveEngineValuatedAmount } from "@/lib/tax-engine/property-valuation";
import type { CasualtyLossInput, EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface CasualtyLossFormRow {
  estateItemId: string;
  /** ① 재해손실재산가액 (원) */
  value: string;
  /** ② 보전가능금액 (원) */
  compensated: string;
}

export interface CasualtyLossFormSlice {
  estateItems: EstateItem[];
  stockItems: EstateItem[];
  casualtyLossEnabled: boolean;
  casualtyLossItems: CasualtyLossFormRow[];
  casualtyLossType: NonNullable<CasualtyLossInput["disasterType"]> | "";
  casualtyLossDate: string;
}

/** 지금 있는 재산의 행만 — 지운 재산의 행은 화면에도 계산에도 쓰지 않는다 */
export function activeCasualtyRows(
  form: Pick<CasualtyLossFormSlice, "estateItems" | "stockItems" | "casualtyLossItems">,
): CasualtyLossFormRow[] {
  const ids = new Set([...form.estateItems, ...form.stockItems].map((i) => i.id));
  return form.casualtyLossItems.filter((r) => ids.has(r.estateItemId));
}

/** ④ — 토글이 꺼져 있으면 보내지 않는다. 행이 없거나 금액이 비면 그대로 보내 ⑧이 막는다 */
export function buildCasualtyLossInput(form: CasualtyLossFormSlice): CasualtyLossInput | undefined {
  if (!form.casualtyLossEnabled) return undefined;
  return {
    items: activeCasualtyRows(form).map((r) => ({
      estateItemId: r.estateItemId,
      lossValue: parseAmount(r.value),
      compensatedValue: parseAmount(r.compensated) || undefined,
    })),
    disasterType: form.casualtyLossType || undefined,
    disasterDate: form.casualtyLossDate || undefined,
  };
}

/** 재산의 평가액(손실가액 상한) — 서버와 같은 평가. 입력 중이라 구할 수 없으면 undefined */
export function casualtyAssetValue(item: EstateItem, deathDate: string | undefined): number | undefined {
  try {
    const [engineItem] = buildInheritanceEngineItems([item], deathDate || undefined);
    return resolveEngineValuatedAmount(engineItem, deathDate || undefined);
  } catch {
    return undefined;
  }
}
