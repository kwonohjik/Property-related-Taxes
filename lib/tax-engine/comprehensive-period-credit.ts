/**
 * 1세대 1주택 세액공제 — 2027 귀속부터 (종합부동산세법 법률 제22153호 §9⑤⑧⑨⑪⑫).
 *
 * - 기간 공제: 2027년은 거주기간 20·40·50%와 보유기간 10·20·25% 중 높은 공제율, 2028년부터 거주기간만.
 *   금액 비교(⑨)와 공제율 비교(⑪1호)는 곱하는 세액이 같아 결과가 같다.
 * - 거주기간은 보유기간 중 거주한 기간의 합산(⑧ 후단)이라, 과세기준일 현재의 거주 여부와 다른 사실이다.
 * - 금액 한도(⑤ 단서)는 고령자 몫을 합하고 안분(⑦⑪)까지 마친 공제액에 건다.
 */
import type { OneHousePeriodCredit } from "./types/comprehensive-residence.types";

export const PERIOD_CREDIT_FIRST_YEAR = 2027;
/** 보유기간 공제(⑨2호)가 남아 있는 마지막 귀속연도 */
export const HOLDING_CREDIT_LAST_YEAR = 2027;

const AMOUNT_CAP_2027 = 8_000_000;
const AMOUNT_CAP_FROM_2028 = 6_000_000;

/** [만 연수 하한, 거주기간 공제율(⑧), 2027년 보유기간 공제율(⑨2호)] */
const PERIOD_RATES = [
  [15, 0.5, 0.25],
  [10, 0.4, 0.2],
  [5, 0.2, 0.1],
] as const;

/** 세액공제 금액 한도 (⑤ 단서) — 2026 이전은 한도 없음 */
export function oneHouseCreditAmountCap(assessmentYear: number): number | undefined {
  if (assessmentYear < PERIOD_CREDIT_FIRST_YEAR) return undefined;
  return assessmentYear <= HOLDING_CREDIT_LAST_YEAR ? AMOUNT_CAP_2027 : AMOUNT_CAP_FROM_2028;
}

/** 기간 공제율과 근거 — 공제율이 같으면 본칙인 거주기간을 근거로 든다 */
export function resolvePeriodCredit(ctx: {
  assessmentYear: number;
  /** 해당 주택의 보유기간 중 거주한 만 연수. 미입력이면 거주기간 공제 없음 */
  residenceYears?: number;
  /** 과세기준일 현재 만 보유 연수. 취득일 미입력이면 undefined */
  holdingYears?: number;
}): OneHousePeriodCredit {
  const { assessmentYear, residenceYears, holdingYears } = ctx;
  const row = (years: number | undefined) => PERIOD_RATES.find(([min]) => (years ?? 0) >= min);
  const residenceRate = row(residenceYears)?.[1] ?? 0;
  const holdingRate = assessmentYear <= HOLDING_CREDIT_LAST_YEAR ? row(holdingYears)?.[2] ?? 0 : undefined;
  const usesHolding = (holdingRate ?? 0) > residenceRate;
  return {
    basis: usesHolding ? "holding" : residenceRate > 0 ? "residence" : "none",
    rate: usesHolding ? holdingRate! : residenceRate,
    residenceYears,
    residenceRate,
    holdingRate,
  };
}

/** 세액공제 고지 — 신청 전제(⑫)와 시행령 대기(⑩) */
export function periodCreditNotices(period: OneHousePeriodCredit | undefined, isResident: boolean | undefined): string[] {
  if (!period) return [];
  const notices: string[] = [];
  if (period.basis !== "none") {
    notices.push(
      "1세대 1주택 세액공제 중 거주·보유기간에 따른 공제는 해당 연도 9월 16일~30일에 관할 세무서에 신청해야 받을 수 있습니다(개정 종합부동산세법 §9⑫). 신청한 것으로 계산했습니다 — 신청하지 않으면 고령자 공제만 적용됩니다.",
    );
  }
  if (period.residenceYears === undefined) {
    notices.push("해당 주택에 거주한 기간을 입력하지 않아 거주기간에 따른 세액공제를 계산하지 않았습니다(개정 종합부동산세법 §9⑧).");
  } else if (period.residenceYears < 15) {
    notices.push(
      "취학·질병의 요양·근무 형편 등으로 거주하지 못한 기간은 합산 4년까지 거주기간에 넣을 수 있으나(개정 종합부동산세법 §9⑩), 사유를 정하는 시행령이 아직 개정되지 않아 입력한 거주기간만으로 계산했습니다 — 확인 필요.",
    );
  }
  if (period.basis === "residence" && isResident === false) {
    notices.push(
      "과세기준일 현재 거주하지 않아도 보유기간 중 거주한 기간을 합산해 거주기간 공제를 계산했습니다(개정 종합부동산세법 §9⑧ 후단) — 확인 필요.",
    );
  }
  return notices;
}
