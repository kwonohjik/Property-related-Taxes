/**
 * besshi-1-buppyo-2-data — 별지 제1호서식 부표 2 가업용 자산 명세 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제1호서식 부표 2 <개정 2025. 3. 21.>
 * 개인가업은 가업으로 분류한 자산, 법인가업은 주식 카드의 「법인의 사업용 자산 목록」을 옮긴다.
 * 서식 조건은 부표 1과 같다(가업상속공제가 있을 때).
 */

import { buildBesshi1Buppyo1Data } from "./besshi-1-buppyo-1-data";
import { familyBusinessLeasedValue } from "@/lib/tax-engine/deductions/family-business-value";
import { resolveEstateItemValue } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";

export interface Besshi1Buppyo2Data {
  rows: { code: "①" | "②" | "③"; name: string; value: number | null }[];
  notes: string[];
}

const CODE = { land: "①", building: "②", equipment: "③" } as const;

export function buildBesshi1Buppyo2Data(
  result: InheritanceTaxResult,
  estateItems: EstateItem[] | undefined,
  familyBusinessInput?: FamilyBusinessInheritanceInput,
  deathDate?: string,
): Besshi1Buppyo2Data | null {
  const form1 = buildBesshi1Buppyo1Data(result, estateItems, familyBusinessInput, deathDate);
  if (!form1) return null;

  const excluded = new Set(result.deductionDetail?.familyBusinessDetail?.excludedEstateItemIds);
  const assets = (estateItems ?? []).filter((e) => e.familyBusinessCategory != null && !excluded.has(e.id));
  const corporate = assets.filter((e) => e.familyBusinessCategory === "corporate_stock");

  const rows: Besshi1Buppyo2Data["rows"] = [];
  for (const e of assets) {
    if (e.familyBusinessCategory === "corporate_stock") continue;
    const valued =
      result.valuationResults.find((v) => v.estateItemId === e.id)?.valuatedAmount ?? resolveEstateItemValue(e, deathDate);
    rows.push({
      code: e.category === "real_estate_land" ? "①" : e.category === "real_estate_building" ? "②" : "③",
      name: e.name,
      value: Math.max(0, valued - familyBusinessLeasedValue(e)),
    });
  }
  for (const stock of corporate) {
    for (const a of stock.corporateBusinessAssets ?? []) {
      rows.push({ code: CODE[a.kind], name: corporate.length > 1 ? `${stock.name} ${a.name}` : a.name, value: a.value ?? null });
    }
  }

  const notes: string[] = [];
  if (corporate.length > 0 && corporate.every((s) => !s.corporateBusinessAssets?.length)) {
    notes.push("법인의 사업용 자산 목록을 입력하지 않아 비웠습니다. 주식 카드의 「법인의 사업용 자산 목록」에 입력하거나 인쇄 후 작성합니다.");
  }
  if (assets.length === 0) notes.push("가업으로 분류한 자산이 없어 비웠습니다.");
  return { rows, notes };
}
