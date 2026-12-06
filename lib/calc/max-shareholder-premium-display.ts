/**
 * §63③ 최대주주 할증 — 화면·PDF 표시 헬퍼 (평가기준일별 가산율 10·15·20·30).
 *
 * 가산율 리터럴(`=== 0.2`·`"120%"`·`× 1.2`)을 화면에 두면 0.1·0.15·0.3에서 조용히 할증 없음/120%로 표시된다 —
 * 라벨은 엔진이 echo한 정수 퍼센트(`premiumPercent`·`majorShareholderPercent`)에서만 파생한다. 부동소수 곱(`(1 + rate) * 100`)은 금지
 * (0.15 → 114.99999999999999). 엔진 산식은 `applyPremiumPercent`(max-shareholder-premium-era.ts)가 정수로 곱한다.
 */
import { premiumPercentOfRate } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { PremiumPercent } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { PremiumReasonScope } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { smePremiumExclusionBasisLabel } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import { migrateListedPremiumReason } from "@/lib/tax-engine/types/stock-premium-exclusion.types";
import { STOCK_PREMIUM_EXCLUSION_LABELS } from "@/lib/tax-engine/data/stock-premium-exclusion-labels";
import type { StockPremiumExclusionReason } from "@/lib/tax-engine/types/stock-premium-exclusion.types";

/** 정수 퍼센트 echo가 없는 구 저장 결과는 소수 할증률에서 되찾는다(표에 없는 값은 0). */
export function resolvePremiumPercent(a: { percent?: number; rate?: number }): PremiumPercent {
  if (a.percent !== undefined) return a.percent as PremiumPercent;
  return premiumPercentOfRate(a.rate ?? 0) ?? 0;
}

/** 곱셈 배율 라벨 — 10 → "110%" · 15 → "115%" · 30 → "130%" */
export function premiumMultiplierPercentLabel(percent: number): string {
  return `${100 + percent}%`;
}

/** 곱셈 배율 소수 — 10 → "1.1" · 15 → "1.15" · 20 → "1.2" · 30 → "1.3" (정수 나눗셈이라 꼬리가 없다) */
export function premiumMultiplierDecimal(percent: number): string {
  return String((100 + percent) / 100);
}

/** 곱셈 배율 소수 두 자리 — 10 → "1.10" · 15 → "1.15" · 20 → "1.20" · 30 → "1.30" */
export function premiumMultiplierFixed2(percent: number): string {
  return ((100 + percent) / 100).toFixed(2);
}

/** 배제 사유 선택지가 평가기준일 당시 존재했는가 — 「배제 사유 없음」은 항상 가능, 결손(1호)은 2000.1.1. 이후 */
export function isPremiumReasonSelectable(reason: string, scope: PremiumReasonScope): boolean {
  const r = migrateListedPremiumReason(reason);
  if (r === "none" || scope === "all") return true;
  return scope === "loss_only" && r === "continuous_loss_3y";
}

/**
 * 배제 사유 화면 라벨 — 2005.1.1.~2019.12.31. 중소기업 제외는 상증령 §53⑧9호가 아니라 구 조특법이 근거라
 * 엔진이 echo한 `smeExcludedBy`가 있으면 그 근거 라벨을 쓴다.
 */
export function premiumExclusionDisplayLabel(
  reason: StockPremiumExclusionReason,
  smeExcludedBy?: "decree_53_8_9" | "tax_special",
): string {
  if (reason === "small_medium_enterprise" && smeExcludedBy === "tax_special") {
    return smePremiumExclusionBasisLabel(smeExcludedBy);
  }
  return STOCK_PREMIUM_EXCLUSION_LABELS[reason];
}

/**
 * 중소기업 옵션 설명 — 평가기준일별 효과가 다르다(2003~2004 가산율 10·15 / 2005~2019 조특법 제외 / 2020~ 상증령 §53⑧9호 배제).
 * 날짜를 모르면 현행 문구. 공용 토글(상장·간편)·정식(V2) 규모 라디오가 같은 문구를 쓴다.
 */
export function smallCompanyPremiumDescription(date: Date | undefined): string {
  const t = date?.getTime();
  if (t !== undefined && t < Date.UTC(2005, 0, 1)) {
    return "2003~2004는 최대주주등 주식에 100분의 10 가산(50% 초과 100분의 15) — 할증 배제 아님";
  }
  if (t !== undefined && t < Date.UTC(2020, 0, 1)) return smePremiumExclusionBasisLabel("tax_special");
  return "§53⑧9호 할증 배제";
}

/** 중견기업 옵션 설명 — 2023.1.1. 이후 평가기준일부터만 배제 */
export const MEDIUM_COMPANY_PREMIUM_DESCRIPTION =
  "§53⑧9호 할증 배제 — 2023.1.1. 이후 상속·증여분부터(그 전은 일반기업과 같이 가산)";

export const LARGE_COMPANY_PREMIUM_DESCRIPTION = "할증 대상 — 평가기준일별 가산율 적용";
