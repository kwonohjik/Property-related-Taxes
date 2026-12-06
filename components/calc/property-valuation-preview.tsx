"use client";

/**
 * PropertyValuationForm 보조 — 예상 평가액 미리보기 컴포넌트 (800줄 정책 분리)
 *
 * §66·시행령 §63: 저당권 등이 설정된 재산 = MAX(평가액, 담보채권액). 차감이 아니라 하한.
 * 담보채무 자체는 §14 부채로 별도 공제 (Phase 2 자동반영 전까지 부채 명세 수동 입력).
 */

import { computeSecuredClaim } from "@/lib/tax-engine/valuation/resolve-estate-item-value";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { computeEffectiveValuationMethod } from "@/lib/calc/estate-item-valuation";
import { evaluateEstateItem } from "@/lib/tax-engine/property-valuation";
import type { EstateItem, ValuationMethod } from "@/lib/tax-engine/types/inheritance-gift.types";

const REAL_ESTATE_CATEGORIES = new Set([
  "real_estate_land",
  "real_estate_building",
  "real_estate_apartment",
]);

/** §66 담보채권 하한 발동 여부 — 엔진 breakdown 권위 판정(근사 비교 금지·dual-truth 회피). 부동산만 의미. */
function isCollateralRaised(item: EstateItem, valuationDate?: string): boolean {
  if (!REAL_ESTATE_CATEGORIES.has(item.category)) return false;
  try {
    return evaluateEstateItem(item, valuationDate).breakdown.some(
      (b) => b.label.includes("담보채권액") && b.label.includes("하한"),
    );
  } catch {
    return false;
  }
}

// ============================================================
// 예상 평가액 미리보기 (자산 1건) — 엔진 단일 진실 위임(estate-valuation-single-source)
// ============================================================

export function EstimatedValuePreview({
  item,
  valuationDate,
}: {
  item: EstateItem;
  /** 평가기준일(상속개시일) — §61⑤ 임대료 환산 율(2009.4.22. 이전 18%). 칩·엔진과 같은 값을 보이려면 필수. */
  valuationDate?: string;
}) {
  // 평가액·평가방법 모두 엔진 단일 진실로 위임 (§61⑤ 임대료환산·미임대·§66 담보하한 반영)
  const net = computeEffectiveValuation(item, valuationDate);
  if (net === 0) return null;

  // 결과 화면 「재산 평가 내역」과 같은 평가방법 — 엔진 위임(재산 종류·평가기준일 반영). 부분입력이면 null → 줄 숨김
  const method = computeEffectiveValuationMethod(item, valuationDate);
  // §66·§63② — 담보채권액. 엔진 단일 진실 `computeSecuredClaim`에 위임한다:
  // max(0, mortgageAmount − creditGuaranteeAmount) + leaseDeposit.
  // 종전의 로컬 재계산은 «신용보증기관 보증액 차감»을 빠뜨려, 보증액이 입력되면
  // 같은 카드 안에서 하한 금액(:70-72)과 평가액(:82, 엔진값)이 서로 어긋났다.
  const securedClaim = computeSecuredClaim(item);
  const isReal = item.category !== "deposit";
  const collateralRaised = isCollateralRaised(item);

  const methodLabel: Record<ValuationMethod, string> = {
    market_value: "시가",
    appraisal: "감정가",
    standard_price: "보충적 평가",
    similar_sales: "유사매매사례",
    acquisition_cost: "취득가액",
    book_value: "장부가액",
    deposit_statutory: "예금·적금 법정평가",
    crypto_statutory: "가상자산 법정평가",
    collective_investment_statutory: "집합투자증권 기준가격",
  };

  return (
    <div className="rounded-md bg-gray-50 dark:bg-gray-800 px-3 py-2 text-xs space-y-1">
      {method && (
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>적용 방법</span>
          <span className="font-medium text-indigo-700 dark:text-indigo-400">
            {methodLabel[method]}
          </span>
        </div>
      )}
      {collateralRaised && (
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>§66 담보채권액 하한</span>
          <span>{formatKRW(securedClaim)}</span>
        </div>
      )}
      {isReal && securedClaim > 0 && !collateralRaised && (
        <div className="flex justify-between text-amber-700 dark:text-amber-400">
          <span>담보채무 {formatKRW(securedClaim)}</span>
          <span>부채 명세 별도 공제</span>
        </div>
      )}
      <div className="flex justify-between font-semibold border-t border-gray-200 dark:border-gray-700 pt-1">
        <span>예상 평가액</span>
        <span className="text-indigo-700 dark:text-indigo-300">{formatKRW(net)}</span>
      </div>
    </div>
  );
}

// ============================================================
// 총 예상 평가액 합산
// ============================================================

export function TotalEstimatedValue({
  items,
  valuationDate,
}: {
  items: EstateItem[];
  /** 평가기준일 — 날짜 의존 자산(지상권·채권·전환사채·정기금 등)이 0원으로 떨어지는 것을 막는다.
   *  같은 목록의 접기 헤더 합계는 이미 날짜를 넘긴다(Step1Estate.tsx:48). */
  valuationDate?: string;
}) {
  // 엔진 단일 진실 위임 — 자산별 computeEffectiveValuation 합산(임대료환산·미임대·담보하한 반영)
  const total = items.reduce((sum, item) => sum + computeEffectiveValuation(item, valuationDate), 0);

  if (total === 0 || items.length === 0) return null;

  return (
    <div className="rounded-md border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/20 px-4 py-3 flex justify-between items-center">
      <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
        재산 합계 (예상)
      </span>
      <span className="text-base font-bold text-indigo-800 dark:text-indigo-200">
        {formatKRW(total)}
      </span>
    </div>
  );
}
