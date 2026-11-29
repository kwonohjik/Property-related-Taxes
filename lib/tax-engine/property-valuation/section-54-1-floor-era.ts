/**
 * 상증령 §54① 단서(순자산가치 하한) 연혁 게이트 — U-19 (비상장주식 리뷰 2026-11-28).
 *
 * - §54① 단서: 「가중평균한 가액이 1주당 순자산가치에 100분의 80을 곱한 금액보다 낮은 경우에는
 *   1주당 순자산가치에 100분의 80을 곱한 금액을 비상장주식등의 가액으로 한다」 — 대통령령 제27835호(2017.2.7.)로 신설.
 * - 부칙 <제27835호> 제1조 단서: 「제54조제1항 단서의 개정규정은 2017년 4월 1일부터 시행」 → 그 전 평가기준일은 하한 없음.
 * - 부칙 <제27835호> 제7조: 「2017년 4월 1일부터 2018년 3월 31일까지의 기간 동안에 상속이 개시되거나 증여받는
 *   비상장주식등에 대해서는 제54조제1항 단서의 개정규정을 적용할 때 100분의 80을 100분의 70으로 한다.」
 *   (KoreanLaw MST 191562 부칙 원문 실독 2026-11-29)
 * - §54④ 호 구성: 부칙 <제28638호> 제8조 — 현행 3호(부동산 80%)·4호 삭제 개정규정은 2018.2.13. 이후 평가분부터.
 *   그 전 평가기준일은 구 3호(3년 계속 결손금)·구 4호(소득세법 §94①4호라목) 사유가 따로 있어 화면 선택지와 다르다.
 *
 * V1(property-valuation-stock.ts)·V2(unlisted-orchestrator·treasury-stock·cross-holding-equations)가 이 헬퍼 하나를 쓴다.
 */

import { VALUATION } from "../legal-codes";

/** §54① 단서 시행일 (UTC 자정) — 평가기준일이 이 날 이후면 하한 적용 */
export const SECTION_54_1_FLOOR_FROM = new Date(Date.UTC(2017, 3, 1));
/** 부칙 <제27835호> 제7조 70% 특례 마지막 날 (UTC 자정) — 이 날까지 100분의 70 */
export const SECTION_54_1_FLOOR_70_UNTIL = new Date(Date.UTC(2018, 2, 31));
/** §54④ 현행 호 구성 적용일 (UTC 자정) — 부칙 <제28638호> 제8조 */
export const SECTION_54_4_CURRENT_HO_FROM = new Date(Date.UTC(2018, 1, 13));

/** 하한율 — 0(하한 없음) · 0.7(부칙 제7조 특례) · 0.8(현행) */
export type Section54_1FloorRate = 0 | 0.7 | 0.8;

function validDate(d: Date | undefined): d is Date {
  return !!d && !isNaN(d.getTime());
}

/**
 * 평가기준일의 §54① 단서 하한율.
 * 날짜를 모르면(간편평가 미리보기 등) 현행 80%로 본다 — 종전 동작 유지.
 */
export function resolveSection54_1FloorRate(evaluationDate: Date | undefined): Section54_1FloorRate {
  if (!validDate(evaluationDate)) return 0.8;
  const t = evaluationDate.getTime();
  if (t < SECTION_54_1_FLOOR_FROM.getTime()) return 0;
  if (t <= SECTION_54_1_FLOOR_70_UNTIL.getTime()) return 0.7;
  return 0.8;
}

/** 하한율의 10분의 k (BigInt 정수 연산용 — treasury-stock 자기참조 해) */
export function section54_1FloorTenths(rate: Section54_1FloorRate): 0 | 7 | 8 {
  return rate === 0 ? 0 : rate === 0.7 ? 7 : 8;
}

/** 화면·별지 라벨용 퍼센트 문자열 — 「80%」·「70%」 (하한 없음은 호출처가 따로 표시) */
export function section54_1FloorPercentLabel(rate: Section54_1FloorRate | number | undefined): string {
  return rate === 0.7 ? "70%" : "80%";
}

/**
 * §54①·④ 연혁 고지 — 평가기준일이 하한 특례·호 구성 개정 전이면 warnings에 넣는다.
 */
export function section54_1EraNotices(evaluationDate: Date | undefined): string[] {
  if (!validDate(evaluationDate)) return [];
  const notices: string[] = [];
  const rate = resolveSection54_1FloorRate(evaluationDate);
  if (rate === 0) {
    notices.push(
      `평가기준일이 2017.4.1. 전 — 상증령 §54① 단서(순자산가치 하한) 시행 전이라 하한을 적용하지 않았습니다(${VALUATION.UNLISTED_FLOOR_START_ADDENDA} 단서).`,
    );
  } else if (rate === 0.7) {
    notices.push(
      `평가기준일이 2017.4.1.~2018.3.31. — 상증령 §54① 단서 하한을 100분의 70으로 적용했습니다(${VALUATION.UNLISTED_FLOOR_70_ADDENDA}).`,
    );
  }
  if (evaluationDate.getTime() < SECTION_54_4_CURRENT_HO_FROM.getTime()) {
    notices.push(
      `확인 필요: 평가기준일이 2018.2.13. 전 — 상증령 §54④ 호 구성이 현행과 다릅니다(구 3호 3년 계속 결손금 법인·구 4호 사유). 해당하면 순자산가치로만 평가해야 하므로 직접 확인하세요(${VALUATION.UNLISTED_NET_ASSET_ONLY_HO_ADDENDA}).`,
    );
  }
  return notices;
}
