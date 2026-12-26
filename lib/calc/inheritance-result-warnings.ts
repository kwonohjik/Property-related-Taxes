/**
 * 상속세 결과 화면 「주의 사항」 카드(·PDF 주의 사항)에 그릴 엔진 경고 — `result.warnings`에서
 * **같은 결과 화면의 다른 카드가 같은 문구를 그대로 그리는 것만** 뺀다.
 *
 * 배경: 2026-06-09 「주의 사항」 카드를 중복 표시 정리로 지웠는데(커밋 7ed60f8b8), 그 뒤 추가된 경고
 * (§3의2② 유증 면제 누락·배부표 ⑮ 합계 ≠ 결정세액·가산세 기준 ㊱ 포함 등)는 화면·PDF 어디에도 나오지 않았다.
 * 그래서 「뺄 것만 나열하고 나머지는 전부 그린다」 — 새 경고는 아무것도 하지 않아도 카드에 나온다.
 *
 * 빼는 것(문구가 그대로 다른 카드에 있다 — 술어는 그 카드의 렌더 술어와 같다):
 *  1. 재산 평가 경고 `valuationResults[].warnings` — 「재산 평가 내역」 카드가 항목별로 그린다(항상 렌더, 접힘).
 *  2. 징수유예 고지 `culturalHeritageDeferralDetail.notices` — 징수유예 카드(hasCulturalDeferralContent일 때만 렌더).
 *
 * 빼지 않는 것: 동거 10년 미달 경고 — 동거주택 카드는 배제 배지·일반 문장만 보이고 계산한 동거연수와
 * 「실제 동거기간을 확인하세요」는 보이지 않는다(CohabitDeductionDetailCard의 연수 행은 미배제 분기에만 있다).
 *
 * PDF는 같은 목록을 싣는다. PDF에는 재산 평가 내역·징수유예·비과세 카드가 없다 — 징수유예 고지는 PDF 징수유예 고지
 * (inheritance-cultural-deferral-notes.tsx)가 싣고, 재산 평가 경고와 비과세 항목 경고는 `inheritancePdfCardWarningGroups`로
 * 자산·항목별로 묶어 PDF 「주의 사항」 아래에 싣는다(2026-12-18 — 그 전에는 PDF 어디에도 없었다).
 */
import type { EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { distinctNames } from "@/lib/tax-engine/distinct-names";
import { hasCulturalDeferralContent } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { ASSET_CATEGORY_LABELS } from "@/components/calc/results/InheritanceTaxResultView.types";

/** 재산 표시명 — 이름(공백 제거)이 있으면 이름, 없으면 재산 종류 라벨. 화면 「재산 평가 내역」과 PDF가 같이 쓴다(내부 id 노출 금지). */
export function inheritanceAssetDisplayName(item: EstateItem | undefined): string {
  return item?.name?.trim() || (item ? ASSET_CATEGORY_LABELS[item.category] : undefined) || "재산";
}

/** 재산 id → 표시명. 이름이 같거나 없는 재산은 순번으로 가른다 */
export function inheritanceAssetNames(items: readonly EstateItem[]): Map<string, string> {
  const names = distinctNames(items.map(inheritanceAssetDisplayName));
  return new Map(items.map((i, k) => [i.id, names[k]]));
}

export function inheritanceWarningsShownElsewhere(result: InheritanceTaxResult): Set<string> {
  const shown = new Set<string>();
  for (const vr of result.valuationResults ?? []) for (const w of vr.warnings ?? []) shown.add(w);
  if (hasCulturalDeferralContent(result)) {
    for (const n of result.culturalHeritageDeferralDetail?.notices ?? []) shown.add(n);
  }
  return shown;
}

/** 「주의 사항」에 그릴 경고 — 다른 카드에 이미 있는 문구를 빼고, 같은 문구는 한 번만(엔진 순서 유지). */
export function inheritanceResidualWarnings(result: InheritanceTaxResult): string[] {
  const shown = inheritanceWarningsShownElsewhere(result);
  return [...new Set(result.warnings ?? [])].filter((w) => !shown.has(w));
}

/** PDF 「주의 사항」 아래 묶음 — 화면에서는 다른 카드가 그리지만 PDF에는 그 카드가 없는 경고. */
export interface InheritancePdfWarningGroup {
  /** 「재산 평가 — 토지」·「비과세 — 금양임야」·「과세가액 불산입 — 공익법인 출연 재산」 */
  title: string;
  warnings: string[];
}

/**
 * 화면 「재산 평가 내역」(valuationResults[].warnings)과 비과세·과세가액 불산입 카드(exemptionDetail.itemResults[].warnings)가 그리는 경고를
 * 자산·항목별로 묶는다. 순서는 결과 배열 순서, 같은 묶음 안의 같은 문구는 한 번만, 경고 없는 자산·항목은 뺀다.
 */
export function inheritancePdfCardWarningGroups(
  result: InheritanceTaxResult,
  estateItems: EstateItem[] | undefined,
): InheritancePdfWarningGroup[] {
  const byId = new Map((estateItems ?? []).map((it) => [it.id, it]));
  const groups: InheritancePdfWarningGroup[] = [];
  for (const vr of result.valuationResults ?? []) {
    const ws = [...new Set(vr.warnings ?? [])];
    if (ws.length > 0) groups.push({ title: `재산 평가 — ${inheritanceAssetDisplayName(byId.get(vr.estateItemId))}`, warnings: ws });
  }
  for (const ir of result.exemptionDetail?.itemResults ?? []) {
    const ws = [...new Set(ir.warnings ?? [])];
    // 화면 비과세 카드와 같은 분류 — §16·§17 과세가액 불산입(treatment "not_included")은 §12 비과세와 따로 부른다.
    const kind = ir.treatment === "not_included" ? "과세가액 불산입" : "비과세";
    if (ws.length > 0) groups.push({ title: `${kind} — ${ir.ruleName}`, warnings: ws });
  }
  return groups;
}
