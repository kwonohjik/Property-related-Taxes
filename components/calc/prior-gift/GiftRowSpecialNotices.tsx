"use client";

/**
 * GiftRowSpecialNotices — 사전증여 행 「§30 조특법 과세특례 여부」 카드의 안내·경고 문구 (800줄 정책 분리 · GiftRowEditor)
 *
 * ⑧·⑫가 막는 조합(신설 전 증여일·특례 증여자 요건·「상속인에게 증여」 켜진 행의 수증자 미선택)은 값을 그대로 두고 미리 알린다. 문구는 lib/calc 헬퍼 단일 소스.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { checkSpecialTreatmentEraRule } from "@/lib/calc/special-treatment-era-rule";
import { priorSpecialTreatmentAgeNotice } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_MULTI_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NO_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { checkSpecialTreatmentDoneeRule } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentNonHeirLimitNotice } from "@/lib/calc/special-treatment-era-rule";
import { inheritancePriorSpecialNoDoneeExclusionNotice } from "@/lib/calc/special-treatment-exclusion-rule";
import { inheritancePriorSpecialDoneeIssue } from "@/lib/calc/special-treatment-relation-rule";
import { inheritancePriorSpecialGrandchildNotice } from "@/lib/calc/special-treatment-relation-rule";
import { giftPriorSpecialDonorIssue } from "@/lib/calc/special-treatment-relation-rule";
import type { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { specialPriorGiftZeroTaxNotice } from "@/lib/calc/prior-gift-auto-tax";
import { startupAggregationCitation } from "@/lib/tax-engine/special-treatment-citation";
import { familyBusinessAppliesStartupCitation } from "@/lib/tax-engine/special-treatment-citation";
import { specialCreditCitation } from "@/lib/tax-engine/special-treatment-citation";
import { FAMILY_BUSINESS_GIFT_AMENDED_FROM } from "@/lib/calc/family-business-gift-amendment";
import { FAMILY_BUSINESS_GIFT_AMENDED_PRIOR_NOTE } from "@/lib/calc/family-business-gift-amendment";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

interface Props {
  gift: PriorGift;
  /** 상속세 모드 — doneeId로 수증자 관계를 찾는다(증여세 모드는 undefined) */
  heirs?: Heir[];
  showGiftPhaseA: boolean;
  showSpecialType: boolean;
  specialDirectTaxReason: ReturnType<typeof specialPriorGiftDirectTaxReason>;
  /** 상속세 모드 2020.1.1. 이후 가업승계 행 — 2020 전 다른 수증자 특례 행 포함 여부 확인 필요(`familyBusinessPre2020OtherDoneeNotice`) */
  pre2020OtherDoneeNotice?: string | null;
  /** 상속세 모드 — 상속개시일(특례 조항 항 번호 연혁, 비면 현행) */
  deathDate?: string;
}

export function GiftRowSpecialNotices({
  gift,
  heirs,
  showGiftPhaseA,
  showSpecialType,
  specialDirectTaxReason,
  pre2020OtherDoneeNotice,
  deathDate,
}: Props) {
  const eraIssue = checkSpecialTreatmentEraRule(gift);
  const ageNotice = priorSpecialTreatmentAgeNotice(gift);
  // 특례 증여자 요건(조특법 §30의5①·§30의6①) — 증여세 행은 행의 증여자, 상속세 행은 수증자(상속인) 관계로 판정
  const relationIssue = showGiftPhaseA
    ? giftPriorSpecialDonorIssue(gift)
    : inheritancePriorSpecialDoneeIssue(gift, heirs ?? []);
  const grandchildNotice = showGiftPhaseA ? null : inheritancePriorSpecialGrandchildNotice(gift, heirs ?? []);
  // 「상속인에게 증여」 켜진 특례 행의 수증자 미선택(⑧·⑫ 차단을 미리 알림) / 꺼진 행은 막지 않고 한도 누적 한계만 알림
  const doneeRequired = showGiftPhaseA ? null : checkSpecialTreatmentDoneeRule(gift);
  const nonHeirLimitNotice = showGiftPhaseA ? null : specialTreatmentNonHeirLimitNotice(gift);
  // 수증자 미선택 행은 같은 수증자의 창업자금·가업승계 특례 공존(§30의5⑭·§30의6⑦) 차단 규칙 밖 — 한계만 알림
  const noDoneeExclusionNotice = showGiftPhaseA ? null : inheritancePriorSpecialNoDoneeExclusionNotice(gift);
  const zeroTaxNotice = specialPriorGiftZeroTaxNotice(gift, specialDirectTaxReason);
  return (
    <>
      {/* 신설 전 증여일 + 특례 — ⑧·⑫가 막는 조합을 미리 알린다(값은 그대로 둔다) */}
      {eraIssue && (
        <p data-testid="prior-gift-special-before-enactment" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {eraIssue}
        </p>
      )}
      {/* 2008.1.1. 전 창업자금 행 — 그 시행본 연령 요건 안내만(과세 사실 기록 행이라 나이를 묻지 않는다) */}
      {ageNotice && (
        <p data-testid="prior-gift-special-age-era" className="text-caption text-muted-foreground">
          {ageNotice}
        </p>
      )}
      {relationIssue && (
        <p data-testid="prior-gift-special-relation" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {relationIssue}
        </p>
      )}
      {/* 손자녀(대습상속인·세대생략 수유자) 행 — 막지 않고 요건만 알린다 */}
      {grandchildNotice && (
        <p data-testid="prior-gift-special-grandchild" className="text-caption text-muted-foreground">
          {grandchildNotice}
        </p>
      )}
      {gift.specialTreatmentType === "startup" && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          {showGiftPhaseA
            ? `${TAX_CREDIT.STARTUP_FUND}① 후단 — 창업자금은 증여 시기와 무관하게 현재 신고분과 합산됩니다. §47②(10년 합산)에서 제외되어 별도 특례 스트림으로 계산됩니다.`
            : `${startupAggregationCitation(deathDate)} — 창업자금은 §13 10년/5년 기간과 관계없이 상속세 과세가액에 가산됩니다.`}
        </p>
      )}
      {gift.specialTreatmentType === "family_business" && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          {showGiftPhaseA
            ? "가업승계 특례 주식은 앞서 같은 특례를 적용받은 가업승계 주식의 과세가액과 합산합니다(증여세 신고서 부표 2 ⑦ 「기 과세특례적용분」 — 합산 근거 조문은 확인 필요). 일반 증여재산과는 합산하지 않습니다."
            : `${familyBusinessAppliesStartupCitation(deathDate)} — 가업승계 주식은 창업자금 규정(${startupAggregationCitation(deathDate)} 등)을 준용합니다. §13 기간과 관계없이 상속세 과세가액에 가산됩니다. 이 주식도 가업상속공제를 받으려면 조특령 §27의6⑨ 요건을 확인하고 4단계 「가업상속재산가액」에 직접 더해 넣으세요.`}
        </p>
      )}
      {gift.specialTreatmentType === "family_business" && gift.giftDate >= FAMILY_BUSINESS_GIFT_AMENDED_FROM && (
        <p data-testid="prior-gift-special-fb-2027" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {FAMILY_BUSINESS_GIFT_AMENDED_PRIOR_NOTE}
        </p>
      )}
      {/* 상속세 모드 — 특례 prior의 §28/§30의5⑩ 공제액 입력 (증여 당시의 증여세 산출세액 — 상증법 §28① 괄호) */}
      {showSpecialType && !showGiftPhaseA && gift.specialTreatmentType && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          ⓘ {specialCreditCitation(deathDate)} — 창업자금·가업승계 특례 증여세액은 §28 안분 한도 없이, 다른 증여세액공제를 뺀 상속세 산출세액(세대생략 할증 제외)까지 공제합니다. 넘는 금액은 환급하지 않습니다. 그 회차 증여세 산출세액을 아래 &quot;기납부 증여세&quot; 란에 입력하세요.
        </p>
      )}
      {specialDirectTaxReason === "multi_donee" && (
        <p data-testid="prior-gift-special-multi-donee" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {SPECIAL_PRIOR_MULTI_DONEE_NOTE}
        </p>
      )}
      {doneeRequired && (
        <p data-testid="prior-gift-special-donee-required" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {doneeRequired}
        </p>
      )}
      {specialDirectTaxReason === "no_donee" && !doneeRequired && (
        <p data-testid="prior-gift-special-no-donee" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {SPECIAL_PRIOR_NO_DONEE_NOTE}
        </p>
      )}
      {/* 직접 친 0 — 막지 않고 신고서 확인을 알린다 */}
      {zeroTaxNotice && (
        <p data-testid="prior-gift-special-zero-tax" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {zeroTaxNotice}
        </p>
      )}
      {nonHeirLimitNotice && (
        <p data-testid="prior-gift-special-non-heir-limit" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {nonHeirLimitNotice}
        </p>
      )}
      {pre2020OtherDoneeNotice && (
        <p data-testid="prior-gift-special-fb-pre2020-other-donee" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {pre2020OtherDoneeNotice}
        </p>
      )}
      {noDoneeExclusionNotice && (
        <p data-testid="prior-gift-special-no-donee-exclusion" className="text-caption text-amber-700 dark:text-amber-400">
          ⚠️ {noDoneeExclusionNotice}
        </p>
      )}
    </>
  );
}
