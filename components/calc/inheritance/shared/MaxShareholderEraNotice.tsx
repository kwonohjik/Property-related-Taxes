"use client";

/**
 * MaxShareholderEraNotice — §63③ 최대주주 할증 평가기준일 연혁 안내 (rose=계산 불가·차단, amber=연혁 고지).
 *
 * 판정은 전부 엔진 era 모듈 술어(`isPremiumBeforeSupportedEra`·`isPremiumExclusionUnavailable`)가 하고 문구도 같은 상수를 쓴다 —
 * ⑧·⑫ 차단 메시지와 화면 안내가 따로 놀지 않는다. 표시 전용(store 쓰기 없음).
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isInhGift2028 } from "@/lib/tax-engine/inheritance-gift-2028";
import {
  LISTED_STOCK_NAV_FLOOR_2028_NOTICE,
  PREMIUM_BEFORE_1997_MESSAGE,
  isPremiumBeforeSupportedEra,
  isPremiumExclusionUnavailable,
  premiumReasonScope,
  premiumReasonUnavailableMessage,
} from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { PremiumEraSubject } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";

interface Props {
  subject: PremiumEraSubject;
  /** 평가기준일 (YYYY-MM-DD 또는 Date) — 비었으면 안내 없음 */
  date: string | Date | undefined;
  /** 상장주식 카드 — 2028.1.1. 이후 §63④ 안내 */
  listed?: boolean;
}

export function MaxShareholderEraNotice({ subject, date, listed }: Props) {
  if (!subject.isMaxShareholder) return null;
  if (isPremiumBeforeSupportedEra(date)) {
    return (
      <ToneCard tone="rose" bodyClassName="space-y-1">
        <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="premium-era-before-1997">
          {PREMIUM_BEFORE_1997_MESSAGE}
        </p>
      </ToneCard>
    );
  }
  const unavailable = isPremiumExclusionUnavailable(subject, date);
  const flat10 = date !== undefined && date !== "" && premiumReasonScope(date) === "none";
  const navFloor = !!listed && isInhGift2028(date);
  if (!unavailable && !flat10 && !navFloor) return null;
  return (
    <ToneCard tone={unavailable ? "rose" : "amber"} bodyClassName="space-y-1">
      {flat10 && (
        <p className="text-caption text-amber-700 dark:text-amber-300" data-testid="premium-era-flat-10">
          평가기준일이 1999.12.31. 이전이면 최대주주등 주식에 일률 100분의 10을 가산합니다(기업 규모·배제 사유·50% 초과 구분 없음).
        </p>
      )}
      {navFloor && (
        <p className="text-caption text-amber-700 dark:text-amber-300" data-testid="premium-era-nav-floor-2028">
          {LISTED_STOCK_NAV_FLOOR_2028_NOTICE}
        </p>
      )}
      {unavailable && (
        <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="premium-era-reason-unavailable">
          {premiumReasonUnavailableMessage(date)}
        </p>
      )}
    </ToneCard>
  );
}
