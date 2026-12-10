/**
 * 상속개시자료 요약 4표 — 헬퍼 (그룹화·소계·합계·formatter·fallback).
 */

import type {
  EstateItem,
  HeirAllocation,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  resolveEstateGroup,
  isRealEstateCategory,
  VALUATION_METHOD_LABEL,
  type EstateGroupKey,
} from "./source-summary-constants";
import { resolveEngineValuatedAmount, resolveValuationMethod } from "@/lib/tax-engine/property-valuation";
import { extractShares } from "@/lib/calc/stock-valuation-tool";
import { injectIntangibleRemainingYears } from "@/lib/calc/estate-item-valuation";

// ============================================================
// 평가금액 도출 — Table A 평가금액 열
// ============================================================

// T4 (R1·§2-4 dual-truth 제거): 엔진 권위 평가(valuatedAmount) 단일 진실.
//   이전 `marketValue ?? appraisedValue ?? standardPrice ?? 0`은 주식 computeStockValuation·
//   §66 담보 하한을 제외 → 엔진 categoryTotals(valuatedAmount)와 어긋나 합계열 과소 표시.
//   (avg×수량·V2 주식이 0/과소로 표시되던 버그 동시 해소)
export function resolveValuation(item: EstateItem, deathDate?: string): number {
  // 무체재산권은 잔존연수를 lib/calc가 합성해 엔진에 넘긴다(서버·사이드바와 같은 헬퍼). 폼 항목 그대로 넘기면
  // 잔존연수 0으로 평가돼 연도별 확정수입은 엔진이 던지고, 종전 모드는 조용히 환산액 0이 된다.
  return resolveEngineValuatedAmount(injectIntangibleRemainingYears(item, deathDate), deathDate); // 평가기준일 — 엔진과 같은 값 (U-18)
}

// ============================================================
// 비고 열 라벨 — valuationMethod 명시 우선 + fallback
// ============================================================

export function resolveValuationLabel(item: EstateItem): string {
  // 명시 valuationMethod 우선 (수동 override·레거시 데이터 보존)
  if (item.valuationMethod) return VALUATION_METHOD_LABEL[item.valuationMethod];
  // 주식(D-7): marketValue 등 4필드 미입력 시 §63 평가 — 도출(standard_price="기준시가")은 부정확.
  //   상장 = 전후 2개월 종가 평균(시가 성격) / 비상장 = 순손익·순자산 보충평가.
  if (item.category === "listed_stock") return "시가";
  if (item.category === "unlisted_stock") return "보충적 평가";
  if (item.category === "financial" && item.financialKind === "collective_investment") {
    return VALUATION_METHOD_LABEL.collective_investment_statutory;
  }
  // 부동산 등: 입력 금액에서 도출(§49②④) — market>appraised>similar>standard.
  return VALUATION_METHOD_LABEL[resolveValuationMethod(item)];
}

// ============================================================
// 수량(면적) 포맷터 — 카테고리별 분기
// ============================================================

function sumAreaM2(allocations?: HeirAllocation[]): number {
  if (!allocations || allocations.length === 0) return 0;
  return allocations.reduce((acc, a) => acc + (a.areaM2 ?? 0), 0);
}

export function formatQuantity(item: EstateItem): string {
  const cat = item.category;
  if (cat === "listed_stock" || cat === "unlisted_stock") {
    // 비상장은 엔진이 평가한 모드(V1·V2)의 주식수 (U-05 후속, extractShares 단일 헬퍼)
    const shares = item.listedStockShares ?? (cat === "unlisted_stock" ? extractShares(item) : undefined);
    return shares && shares > 0 ? `${shares.toLocaleString("ko-KR")}주` : "";
  }
  if (isRealEstateCategory(cat)) {
    // 우선순위: areaSqm 명시 > Σ(heirAllocations.areaM2) fallback (D-15)
    const area = item.areaSqm ?? sumAreaM2(item.heirAllocations);
    return area > 0 ? `${area.toLocaleString("ko-KR")}㎡` : "";
  }
  if (cat === "other") {
    return item.quantityCount && item.quantityCount > 0
      ? `${item.quantityCount.toLocaleString("ko-KR")}점`
      : "";
  }
  // cash · financial · deposit → 빈칸
  return "";
}

// ============================================================
// 상속인별 분배액 — heirId 단일 조회 (없으면 0)
// ============================================================

export function findAllocationAmount(
  allocations: HeirAllocation[] | undefined,
  heirId: string,
): number {
  if (!allocations) return 0;
  return allocations.find((a) => a.heirId === heirId)?.amount ?? 0;
}

// ============================================================
// 카테고리 4그룹화
// ============================================================

export interface GroupedEstateItems {
  group: EstateGroupKey;
  items: EstateItem[];
  groupValuationTotal: number;
}

export function groupEstateItems(items: EstateItem[], deathDate?: string): GroupedEstateItems[] {
  const map = new Map<EstateGroupKey, EstateItem[]>();
  for (const item of items) {
    const g = resolveEstateGroup(item.category);
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push(item);
  }
  const result: GroupedEstateItems[] = [];
  for (const [group, groupItems] of map.entries()) {
    // 소계도 행·합계와 같은 평가기준일로 평가한다 (U-18 누락분 — RO2612 view-inheritance-08)
    const total = groupItems.reduce((acc, it) => acc + resolveValuation(it, deathDate), 0);
    result.push({ group, items: groupItems, groupValuationTotal: total });
  }
  return result;
}

// ============================================================
// 상속인별 그룹 소계 (가로 합산)
// ============================================================

export function sumAllocationByHeir<T extends { heirAllocations?: HeirAllocation[] }>(
  items: T[],
  heirId: string,
): number {
  return items.reduce(
    (acc, it) => acc + findAllocationAmount(it.heirAllocations, heirId),
    0,
  );
}

// ============================================================
// Table C — incurredDate 포맷터 "YYYY.M.D. 발생"
// ============================================================

export function formatIncurredDate(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(iso);
  if (!m) return iso;
  return `${m[1]}.${Number(m[2])}.${Number(m[3])}. 발생`;
}

// ============================================================
// Table D — 증여일시 포맷터 "YYYY.M.D."
// ============================================================

export function formatGiftDate(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(iso);
  if (!m) return iso;
  return `${m[1]}.${Number(m[2])}.${Number(m[3])}.`;
}

// ============================================================
// 셀 fallback — 빈값을 em-dash로
// ============================================================

export function formatCellOrDash(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === "") return "-";
  if (typeof value === "number") {
    if (value === 0) return "-";
    return value.toLocaleString("ko-KR");
  }
  return value;
}
