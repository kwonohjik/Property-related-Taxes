/**
 * 서민주택 취득세 면제(지특법 §33②) — 취득일 연혁 단일 소스
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §2.3·D-13·D-18)
 *
 * 화면(상시거주 목적 토글·증여 카드 노출)도 이 파일을 직접 import한다 — 구간 재정의 금지.
 *
 * | 취득일 | 바뀐 것 |
 * |---|---|
 * | ~2010.12.31. | 감면 판정 안 함 |
 * | 2011.1.1.~2018.12.31. | 제외 원인 = 상속·원시취득(증여 허용) · 상시거주 목적 요건 없음 |
 * | 2019.1.1.~ | 제외 원인 = 상속·증여·원시취득 · 상시거주 목적 요건 · ③ 추징 |
 * | 2028.1.1.~ | 일몰(2027.12.31.까지) |
 */
import { ACQUISITION_AGRI_CONST as A } from "./legal-codes";
import type { AgriOutOfRange } from "./acquisition-agri-era";

export interface SeominRegime {
  outOfRange?: AgriOutOfRange;
  /** 증여 취득 제외 — 2019.1.1.~ */
  giftExcluded: boolean;
  /** 상시거주 목적 요건 — 2019.1.1.~ */
  resideIntentRequired: boolean;
}

export function resolveSeominRegime(acquisitionDate: string): SeominRegime {
  const d = acquisitionDate.slice(0, 10);
  const from2019 = d >= A.SEOMIN_RESIDE_INTENT_FROM;
  return {
    outOfRange: d < A.FROM ? "before_2011" : d > A.SEOMIN_UNTIL ? "sunset" : undefined,
    giftExcluded: from2019,
    resideIntentRequired: from2019,
  };
}
