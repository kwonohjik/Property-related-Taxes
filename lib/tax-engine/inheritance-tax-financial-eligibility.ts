/**
 * §22 금융재산상속공제 — 자산 적격 판정 순수 함수 (엔진 단일 진실)
 *
 * 법령 근거 (KoreanLaw MCP 검증 2026-05-21):
 *   - 상속세 및 증여세법 §22 (mst=276123, 시행 2026-01-02)
 *   - 상속세 및 증여세법 시행령 §19① (금융재산 정의, mst=283637)
 *   - 시행령 §19④ (금융채무 정의 — §10① 1호 입증 금융회사등 채무 한정)
 *
 * 의존 방향 정책:
 *   - lib/tax-engine/… (이 파일) → lib/calc/… import 금지 (역방향)
 *   - lib/calc/financial-deduction-resolver.ts 가 이 파일의 헬퍼를 import (허용 방향)
 *   - lib/tax-engine/inheritance-tax-financial-rows.ts 도 이 파일을 import
 *
 * 우선순위:
 *   0. §22② 최대주주 강제 배제 (isSection22MajorShareholderExcluded) — 사용자 명시보다 우선
 *   1. 사용자 명시값 (item.isFinancialAssetForDeduction !== undefined)
 *   2. deemedCategory override:
 *      - "insurance" → true (§8 보험금 §19① 명시)
 *      - "trust" + trustType==="cash_trust" → true (§19① 금전신탁만)
 *      - "trust" + 그 외(undefined 포함) → false (안전 default)
 *      - "retirement" → false (§19① 미열거)
 *   3. 거래소에서 거래되는 전환사채·신주인수권부사채 → true (§19① 금융회사등이 취급하는 채권)
 *   4. 카테고리 default (CATEGORY_DEFAULT)
 *
 * M-5 수정 (2026-06-04):
 *   - 이 단일 헬퍼로 buildPhaseDFinancialRows + resolveFinancialEligibility 판정 통일
 *   - 수정 전 rows 누락 케이스: unlisted_stock undefined, cash_trust 신탁
 */

import type { AssetCategory, EstateItem } from "./types/inheritance-gift.types";
import { resolveUnlistedDisplayMode } from "./valuation/resolve-estate-item-value";

// ============================================================
// 카테고리별 §22 default 매핑 (상증령 §19①)
// ============================================================

/**
 * AssetCategory → §22 금융재산 default true 여부.
 * §19①에 열거된 예금·적금·신탁(금전)·보험금·공제금·주식·채권·수익증권·출자지분·어음 등.
 *
 * deposit(전세보증금 반환채권)은 §19① "금융회사등이 취급" 한정에서 제외 — 임대인(사인)에 대한
 * 채권으로 금융회사 취급 금융재산이 아니므로 default 미적용(false). 사용자가 명시 ON 한 경우만 포함.
 */
export const FINANCIAL_CATEGORY_DEFAULT: Partial<Record<AssetCategory, boolean>> = {
  financial: true,        // 예금·적금·부금·채권·수익증권·공제금 등
  listed_stock: true,     // 상장주식 (§22② 최대주주 보유분 제외는 사용자 override)
  unlisted_stock: true,   // 비상장주식 (§22② 최대주주 보유분 제외는 사용자 override)
  // deposit(전세보증금 반환채권)·cash·real_estate_*·other → undefined → false (§19① 미열거)
};

// ============================================================
// §22② 최대주주 배제 판정
// ============================================================

/** 간편평가로 판정되는 비상장주식(명시 simple · mode 미저장 레거시 V1 우선) — 엔진 모드 판정 단일 소스 */
function isSimpleUnlisted(item: EstateItem): boolean {
  return item.category === "unlisted_stock" && resolveUnlistedDisplayMode(item) === "simple";
}

/**
 * 활성 모드 기준 §22② 최대주주 판정 — 엔진 배제 판정(isSection22MajorShareholderExcluded)·④ strip·
 * 편집 화면 표시(간편 직속 토글·칩·⚙️ 배지·정식 V2 카드 토글·판정 결과 줄)가 함께 쓰는 단일 규칙.
 *
 * 상증법 §22② — 최대주주 보유 주식등은 금융재산에 「포함되지 아니한다」(평가 방식과 무관한 보유자 사실).
 *
 * - 간편 판정 비상장주식(Q-U24-1 결정 b): 직속 칸(item.isSection22MajorShareholder) 명시값 우선,
 *   미입력(undefined)이면 숨은 V2 체크(unlistedStockValuationV2.isSection22MajorShareholder).
 *   직속 칸 기본값은 undefined(토글·칩만 값을 쓴다)라 명시 끔(false)은 그대로 존중한다.
 * - 그 밖(정식평가·mode 미저장 레거시 V2 단독·상장): 직속 || V2 — 기존 호환.
 *   정식 화면에는 직속 칸이 없어 V2 카드 토글이 이 값을 표시하고, 끌 때 두 칸을 함께 끈다(직속 미입력·V2 false — Q-U24-2 (가)).
 */
export function resolveSection22MajorShareholder(item: EstateItem): boolean {
  if (isSimpleUnlisted(item)) {
    return (item.isSection22MajorShareholder ?? item.unlistedStockValuationV2?.isSection22MajorShareholder) === true;
  }
  return (
    item.isSection22MajorShareholder === true ||
    item.unlistedStockValuationV2?.isSection22MajorShareholder === true
  );
}

/**
 * §22② 최대주주 보유주식 배제 대상 여부 판정 (순수 함수) — resolveSection22MajorShareholder와 같은 값.
 * 간편 판정 항목은 ④가 V2를 빼도 같은 값을 직속 칸에 싣는다(resolveActiveUnlistedValuation).
 */
export function isSection22MajorShareholderExcluded(item: EstateItem): boolean {
  return resolveSection22MajorShareholder(item);
}

// ============================================================
// §22 금융재산 적격 판정 — 단일 진실 헬퍼
// ============================================================

/**
 * §22 금융재산공제 대상 여부 판정 (엔진 단일 진실).
 *
 * buildPhaseDFinancialRows(lib/tax-engine)와
 * resolveFinancialEligibility(lib/calc) 양쪽이 이 함수를 호출하여
 * 동일 판정 기준으로 rows↔base 정합성을 보장.
 *
 * 우선순위:
 *   0. §22② 법정 강제 배제 (isSection22MajorShareholderExcluded)
 *   1. 사용자 명시값 (item.isFinancialAssetForDeduction)
 *   2. deemedCategory override
 *   3. 기본값 (financialEligibilityDefault)
 */
export function isFinancialAssetEligible(item: EstateItem): boolean {
  // 우선순위 0: §22② 최대주주 강제 배제
  if (isSection22MajorShareholderExcluded(item)) {
    return false;
  }
  // 우선순위 1: 사용자 명시값
  if (item.isFinancialAssetForDeduction !== undefined) {
    return item.isFinancialAssetForDeduction;
  }
  return financialEligibilityDefault(item);
}

/**
 * 전환사채·신주인수권부사채(회사채) 여부. 신주인수권증권·신주인수권증서는 채권이 아니고, 금융재산인지 직접 답한
 * 해석례를 찾지 못해 기본값을 켜지 않는다(확인 필요).
 */
export function isCorporateBondItem(item: Pick<EstateItem, "category" | "cbSecurityType">): boolean {
  const type = item.cbSecurityType ?? "convertible_bond";
  return item.category === "convertible_bond" && (type === "convertible_bond" || type === "bond_with_warrant");
}

/**
 * 사용자가 정하지 않았을 때의 §22 대상 여부 — 엔진 판정과 화면 「기본 적용/기본 제외」 배지가 같이 쓴다.
 *
 * 전환사채등: 거래소 거래분은 「금융회사등이 취급하는 채권」(상증령 §19①)이라 기본 포함. 거래소에서 거래되지 않는 것은
 * 금융회사등이 취급했거나 발행회사가 직접 모집·매출한 회사채(상증칙 §8 2호)일 때만 대상이라 사용자가 정한다.
 */
export function financialEligibilityDefault(
  item: Pick<EstateItem, "category" | "deemedCategory" | "trustType" | "cbTradedOnExchange" | "cbSecurityType">,
): boolean {
  // §8 보험금 — §19① 보험금 명시
  if (item.deemedCategory === "insurance") return true;
  // §9 신탁재산 — §19① 「금전신탁재산에 한한다」. cash_trust만 true, 그 외(undefined 포함) false
  if (item.deemedCategory === "trust") return item.trustType === "cash_trust";
  // §10 퇴직금 — §19① 미열거
  if (item.deemedCategory === "retirement") return false;
  if (isCorporateBondItem(item)) return item.cbTradedOnExchange === true;
  return FINANCIAL_CATEGORY_DEFAULT[item.category] ?? false;
}
