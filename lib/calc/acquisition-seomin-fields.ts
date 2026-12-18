/**
 * 서민주택 면제(지특법 §33②) — 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4·§7 · D-13 · Q-6)
 *
 * 카드 노출은 엔진 `assessSeominHouseReduction`의 원인 판정과 같은 축 — 상속·원시취득·간주취득·부담부증여 제외, 증여(기부 포함)는 취득일 2019.1.1. 전만
 * (`resolveSeominRegime().giftExcluded`). 부담부증여는 카드 없이 「확인 필요」 고지만 낸다(Q-6).
 * 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴). 날짜는 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 */
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isInheritanceCause, isOriginalCause } from "@/lib/calc/acquisition-cause-group";
import { isDeemedAcquisitionCause } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { resolveSeominRegime } from "@/lib/tax-engine/acquisition-seomin-era";
import type { SeominRegime } from "@/lib/tax-engine/acquisition-seomin-era";

export interface SeominFieldFlags {
  acquisitionDate: string;
  regime: SeominRegime;
  /** 카드 노출 — 개인 · 주택 · 대상 원인 */
  visible: boolean;
  /** 부담부증여(개인·주택) — 카드 없이 확인 필요 고지만 (Q-6) */
  burdenedGiftNotice: boolean;
  /** 카드 켬 + 취득일이 판정 범위 안 — 칸·body·⑧의 기준 */
  on: boolean;
  /** 카드는 켜졌으나 취득일이 판정 범위 밖 */
  outOfRange: boolean;
  household: boolean;
  priorSaleDate: boolean;
  resideIntent: boolean;
}

export function seominFieldFlags(form: FormState, acquisitionDate?: string): SeominFieldFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
  const regime = resolveSeominRegime(date);
  const cause = form.acquisitionCause;
  const individualHousing = form.acquiredBy === "individual" && form.propertyType === "housing";
  const excluded = isInheritanceCause(cause) || isOriginalCause(cause) || isDeemedAcquisitionCause(cause) || cause === "burdened_gift"
    || ((cause === "gift" || cause === "donation") && regime.giftExcluded);
  const visible = individualHousing && !excluded;
  const on = visible && form.isSeominHouseReduction && !regime.outOfRange;
  return {
    acquisitionDate: date, regime, visible,
    burdenedGiftNotice: individualHousing && cause === "burdened_gift",
    on,
    outOfRange: visible && form.isSeominHouseReduction && !!regime.outOfRange,
    household: on,
    priorSaleDate: on && form.seominHousehold === "sell_prior_within_60d",
    resideIntent: on && regime.resideIntentRequired,
  };
}
