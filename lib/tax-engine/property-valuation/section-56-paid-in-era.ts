/**
 * 상증령 §56③·⑤ 유상증자·유상감자 연혁 게이트 (교재 「계산사례 ④」 대조 2026-12-06).
 *
 * - 2011.7.25. 전 §56② 단서: 「평가기준일이 속하는 사업연도전 3년이내에 무상증자 또는 무상감자를 한 사실이
 *   있는 경우에는 무상증자 또는 무상감자전의 각 사업연도 종료일 현재의 발행주식총수는 재정경제부령이 정하는
 *   바에 의한다」 — 유상증자·유상감자는 주식수를 환산하지 않았다(2007.2.28. 시행본 MST 77435 실독).
 *   유상증자·유상감자 순손익액 가산·차감(현행 §56⑤)도 없었다.
 * - 대통령령 제23040호(2011.7.25.)로 §56③ 「증자 또는 감자」로 넓히고 §56⑤를 신설(MST 115327 실독).
 * - 부칙 <제23040호> 제5조: 「제56조제3항 및 제5항의 개정규정은 이 영 시행 후 최초로 상속하거나 증여하는
 *   비상장주식부터 적용한다.」 (시행일 = 공포일 2011.7.25.)
 *
 * 무상감자 연혁 (2026-12-06 실독 — 교재 「2000.12.31. 이전」 주석은 1년 어긋남):
 * - 1997.12.31.·1999.12.31. 시행본(MST 60438·60436) §56② 단서: 「무상주를 발행한 사실이 있는 경우」만 환산.
 * - 대통령령 제16660호(1999.12.31. 공포, 2000.1.1. 시행)로 「무상증자 또는 무상감자」(MST 60437).
 *   부칙 제2조: 「이 영 시행후 최초로 상속이 개시되거나 증여하는 분부터 적용」.
 * - 환산식: 재정경제부령 제137호(2000.4.3.) §17의2③2호(MST 51630, 부칙 ② 2000.1.1. 이후 상속·증여분부터) →
 *   제195호(2001.4.3.) §17의3④로 조 번호만 이동(MST 56566).
 */

import { VALUATION } from "../legal-codes";
import type { UnlistedCapitalChange } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

/** §56③·⑤ 개정규정 시행일 (UTC 자정) — 평가기준일이 이 날 이후면 유상증자·유상감자도 환산·가산 */
export const SECTION_56_PAID_IN_FROM = new Date(Date.UTC(2011, 6, 25));
/** §56② 단서 무상감자 추가 시행일 (UTC 자정) — 평가기준일이 이 날 이후면 무상감자도 환산 */
export const SECTION_56_FREE_REDUCTION_FROM = new Date(Date.UTC(2000, 0, 1));

/**
 * 평가기준일에 유상증자·유상감자 주식수 환산(§56③)과 순손익액 가산·차감(§56⑤)이 적용되는지.
 * 날짜를 모르면(간편평가 미리보기 등) 현행 규정으로 본다 — 종전 동작 유지.
 */
export function hasSection56PaidInRule(evaluationDate: Date | undefined): boolean {
  if (!evaluationDate || isNaN(evaluationDate.getTime())) return true;
  return evaluationDate.getTime() >= SECTION_56_PAID_IN_FROM.getTime();
}

/**
 * 평가기준일에 무상감자 주식수 환산이 적용되는지 (2000.1.1. 이후 상속·증여분 — 대통령령 제16660호 부칙 제2조).
 * 날짜를 모르면 현행 규정으로 본다.
 */
export function hasSection56FreeReductionRule(evaluationDate: Date | undefined): boolean {
  if (!evaluationDate || isNaN(evaluationDate.getTime())) return true;
  return evaluationDate.getTime() >= SECTION_56_FREE_REDUCTION_FROM.getTime();
}

/** 시기별 환산 대상 — 둘 다 기본 true(현행). false면 그 변동은 잔고 계산에만 쓰고 환산 비율은 곱하지 않는다. */
export interface CapitalChangeConversionEra {
  /** 유상증자·유상감자 환산 (2011.7.25. 이후) */
  convertPaidChanges?: boolean;
  /** 무상감자 환산 (2000.1.1. 이후) */
  convertFreeReductions?: boolean;
}

/** 이 변동에 §17의3⑤(종전 §17의2③) 환산 비율을 곱하는지 — 비합병·합병 경로 공용 단일 소스 */
export function isConvertedCapitalChange(
  ch: Pick<UnlistedCapitalChange, "changeType">,
  era: CapitalChangeConversionEra,
): boolean {
  if (isPaidCapitalChange(ch)) return era.convertPaidChanges ?? true;
  if (ch.changeType === "free_reduction") return era.convertFreeReductions ?? true;
  return true;
}

/** 유상증자(paid_in)·유상감자(capital_reduction) 여부 */
export function isPaidCapitalChange(ch: Pick<UnlistedCapitalChange, "changeType">): boolean {
  return ch.changeType === "paid_in" || ch.changeType === "capital_reduction";
}

/** 2011.7.25. 전 평가기준일에 유상증자·유상감자 행이 있으면 화면 고지 */
export function section56PaidInEraNotice(
  evaluationDate: Date | undefined,
  capitalChanges: readonly Pick<UnlistedCapitalChange, "changeType">[],
): string[] {
  if (hasSection56PaidInRule(evaluationDate)) return [];
  if (!capitalChanges.some(isPaidCapitalChange)) return [];
  return [
    `평가기준일이 2011.7.25. 전 — 유상증자·유상감자는 각 사업연도말 주식수를 환산하지 않고 순손익액에 더하거나 빼지도 않았습니다. ` +
      `그 전 상증령 §56② 단서는 무상증자·무상감자만 환산했습니다(${VALUATION.UNLISTED_PAID_IN_ERA_ADDENDA}).`,
  ];
}

/** 2000.1.1. 전 평가기준일에 무상감자 행이 있으면 화면 고지 */
export function section56FreeReductionEraNotice(
  evaluationDate: Date | undefined,
  capitalChanges: readonly Pick<UnlistedCapitalChange, "changeType">[],
): string[] {
  if (hasSection56FreeReductionRule(evaluationDate)) return [];
  if (!capitalChanges.some((c) => c.changeType === "free_reduction")) return [];
  return [
    `평가기준일이 2000.1.1. 전 — 무상감자는 각 사업연도말 주식수를 환산하지 않았습니다. ` +
      `그 전 상증령 §56② 단서는 무상주 발행만 환산했습니다(${VALUATION.UNLISTED_FREE_REDUCTION_ERA_ADDENDA}).`,
  ];
}
