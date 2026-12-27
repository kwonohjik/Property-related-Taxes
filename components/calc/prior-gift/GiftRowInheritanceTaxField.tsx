"use client";

/**
 * GiftRowInheritanceTaxField — 상속세 모드 사전증여 행 세액 칸 (800줄 정책 분리 · GiftRowEditor)
 *
 * 영리법인은 「⑩a 상속인외 증여세 산출세액」(§3의2② 산출세액 상당액), 그 외는 「기납부 증여세」(§28 증여세액공제용).
 * 증여세 모드는 §58이 ⑦(computedTax)을 쓰므로 미사용 → GiftRowEditor가 `!showGiftPhaseA`일 때만 렌더한다.
 * 자동계산·수동 수정 판정(userTouchedTax·historyTaxLocked·표시값)은 GiftRowEditor가 계산해 넘긴다.
 *
 * ★ 진입 fallback(phase2-후속): 영리법인 cgct 미설정(undefined)이고 가액 있으면, onChange 트리거 없이도
 *   표시값을 autoComputePriorGiftTax로 derive (기존 데이터·진입 시점 빈칸 해소). store mirror 아님(표시 전용).
 *   계산 정합은 lib/calc/inheritance-api.ts API fallback이 동일 산식으로 보장(mirror 3중).
 */

import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import type { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { SPECIAL_PRIOR_AUTO_TAX_NOTE } from "@/lib/calc/special-treatment-era-rule";

export function GiftRowInheritanceTaxField({
  gift,
  userTouchedTax,
  historyTaxLocked,
  displayGiftTaxPaid,
  specialDirectTaxReason,
  corporateFallbackTax,
  onChange,
}: {
  gift: PriorGift;
  /** 세액 칸 사용자 수동 수정 여부 — 자동 표시·배지 판정 */
  userTouchedTax: boolean;
  /** 이력에서 불러온 행(일반·영리법인 — 사용자 결정 M-3) — 자동계산 배지를 붙이지 않는다(영리법인 진입 fallback 추정값 표시는 예외) */
  historyTaxLocked: boolean;
  /** 일반·특례 행 표시값(특례 행의 예전 일반 산식 자동값은 특례 자동값으로 표시 — ④ buildInput과 같은 헬퍼) */
  displayGiftTaxPaid: number;
  specialDirectTaxReason: ReturnType<typeof specialPriorGiftDirectTaxReason>;
  /** 영리법인 ⑩a 진입 fallback 표시값 — 같은 영리법인의 앞 증여를 §47② 합산한 값(목록이 없으면 단건값) */
  corporateFallbackTax: number;
  onChange: (v: string) => void;
}) {
  const isCorporate = gift.beneficiaryType === "corporate";
  const corpNeedsFallback =
    isCorporate &&
    (gift.corporateGiftComputedTax === undefined ||
      gift.corporateGiftComputedTax <= 0) &&
    (gift.giftAmount ?? 0) > 0 &&
    !userTouchedTax;
  const taxValue = corpNeedsFallback
    ? corporateFallbackTax
    : isCorporate
      ? gift.corporateGiftComputedTax ?? 0
      : displayGiftTaxPaid;
  // 이력 행이라도 영리법인 ⑩a 0·빈칸이면 표시값은 이력 값이 아니라 진입 fallback 추정값이다 — 안내를 붙인다(RO2612 별건 M 리뷰)
  const showAutoBadge =
    !userTouchedTax && (!historyTaxLocked || corpNeedsFallback) && taxValue > 0 && specialDirectTaxReason === null;
  return (
    <div className="space-y-1">
      <CurrencyInput
        label={
          isCorporate
            ? "⑩a 상속인외 증여세 산출세액"
            : "기납부 증여세 (자동·수정 가능)"
        }
        value={taxValue > 0 ? String(taxValue) : ""}
        onChange={onChange}
        hint={
          isCorporate
            ? "영리법인 증여세는 비과세(§4의2③). §28 증여세액공제의 증여세 산출세액 상당액 — 증여일·증여재산가액으로 자동 산출(수정 가능). 같은 영리법인에게 이 증여 전 합산기간(10년) 안에 한 앞 증여가 있으면 함께 입력하세요 — 합산한 세액에서 앞 회차 세액을 뺀 값으로 계산합니다(재산상속46014-2182). 앞선 날의 증여 합계가 1천만원 미만이면 합산하지 않습니다(§47② — 확인 필요)."
            : "§28 증여세액공제 계산 — 증여일·증여재산가액·수증자 관계로 자동 산출(수정 가능). 이 증여 전 합산기간(10년, 1999.1.1. 전 증여는 5년) 안에 피상속인에게서 받은 앞 증여가 있으면 상속개시 10년 전 증여라도 함께 입력하세요. 앞 증여와 합산한 세액에서 앞 회차 세액을 뺀 값으로 계산합니다(서면4팀-1833). 앞선 날의 증여 합계가 1천만원 미만이면 합산하지 않습니다(§47②)."
        }
      />
      {showAutoBadge && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          {gift.specialTreatmentType && !isCorporate
            ? SPECIAL_PRIOR_AUTO_TAX_NOTE
            : "🧮 자동계산 (증여재산가액 − 증여일의 §53 공제(영리법인은 공제 없음) → §56 세율 · 같은 수증자의 앞 증여가 있으면 합산 세액 − 앞 회차 세액). 직접 입력 시 자동 갱신 중지."}
        </p>
      )}
    </div>
  );
}
