/**
 * §23 재해손실공제 계산 엔진 (상증법 §23 + 상증령 §20)
 *
 * 법령 근거:
 *   상증법 §23① 거주자 상속개시 + §67 신고기한 이내 + 대통령령 재난으로
 *              상속재산이 멸실·훼손 → 손실가액을 과세가액에서 공제.
 *              단서: 보험금 수령·구상권 행사로 보전 가능 금액은 제외.
 *   상증령 §20① 재난 = 화재·붕괴·폭발·환경오염사고·자연재해 등.
 *   상증령 §20② 공제 손실가액 = 재난으로 인하여 손실된 상속재산의 가액.
 *   상증통 23-20…1 보전 가능 가액 미확정 시 재난 종류·보험금·구상권 진상 참작.
 *
 * §24 한도: §23은 §24 본문 열거 공제("§19부터 §23까지")에 포함 →
 *            rawTotal 합산 후 applyDeductionLimit() 자동 capping.
 *
 * ⚠️ 혼동 금지:
 *   - 이 파일의 §23 = 상속세 재해손실공제 (casualtyLoss / casualtyLossDeduction)
 *   - inheritance-deductions.ts의 disasterLossDeduction = §24 3호 분자 보정용 (§54 증여세 재해손실공제)
 *
 * 재산별 상한(손실가액 ≤ 그 재산의 평가액)은 ⑧·⑫ 공용 술어 `casualtyLossIssues`가 막는다.
 * 정수 연산: 재산별 max(0, lossValue − compensatedValue)의 합계 — floor 불요 (정수 입력 보장)
 * Date 직접 비교 금지: parseISO → format → YYYY-MM-DD string 비교 (CLAUDE.md date-coerce 정책)
 */

import { extendedFilingDeadlineIsoFrom } from "../inheritance-gift-filing-era";
import type { CasualtyLossInput } from "../types/inheritance-gift.types";
import type { CasualtyLossDeductionDetail } from "../types/inheritance-deduction-detail.types";
import { INH } from "../legal-codes/inheritance-gift";

// ============================================================
// 반환 타입
// ============================================================

export interface CasualtyLossDeductionResult {
  /** §23 공제액 = 재산별 max(0, 손실가액 − 보전 가능 금액)의 합계. 기한 외 → 0. */
  deduction: number;
  /** 상세 계산 근거 (casualtyLoss 미제공 시 undefined) */
  detail?: CasualtyLossDeductionDetail;
}

// ============================================================
// 신고기한 산정 헬퍼 (§67)
// ============================================================

/**
 * §67 상속세 신고기한 산정.
 * 6개월 · 피상속인이 비거주자이거나 외국에 주소를 둔 상속인이 있으면 9개월(§67④ — `inheritanceFilingMonths`).
 *
 * 2009.1.1. 이후 상속개시 = 「상속개시일이 속하는 달의 말일부터」(만료 월의 말일), 그 전 = 구 §67①
 * 「상속개시일부터」(법률 제9269호 부칙 제2조) — 시기 구분은 `filingDeadlineIsoFrom` 단일 소스.
 * 말일이 토·일·공휴일이면 국세기본법 §5①로 다음날(`extendedFilingDeadlineIsoFrom`).
 * YYYY-MM-DD string 반환 — Date 직접 비교 금지 (CLAUDE.md date-coerce 정책).
 */
function calcFilingDeadline(deathDate: string, monthsToAdd: number): string {
  return extendedFilingDeadlineIsoFrom(deathDate, monthsToAdd);
}

/**
 * §67 신고기한 내 재난 발생 여부 판정 (자동 판정 — string 비교).
 *
 * §23 조건: 상속개시일(deathDate) ≤ disasterDate ≤ 신고기한.
 * 양방향 검사:
 *   - 하한: disasterDate >= deathDate (재난이 상속개시 이후)
 *   - 상한: disasterDate <= filingDeadline (신고기한 이내)
 *
 * @param deathDate    사망일 (YYYY-MM-DD)
 * @param disasterDate 재난 발생일 (YYYY-MM-DD)
 * @param filingMonths 신고기한 개월 수(`inheritanceFilingMonths`)
 */
function isDisasterWithinFilingDeadline(
  deathDate: string,
  disasterDate: string,
  filingMonths: 6 | 9,
): boolean {
  const filingDeadline = calcFilingDeadline(deathDate, filingMonths);
  // YYYY-MM-DD string 사전식 비교 (Date 변환 금지)
  return disasterDate >= deathDate && disasterDate <= filingDeadline;
}

// ============================================================
// 메인 계산 함수
// ============================================================

/**
 * §23 재해손실공제 계산.
 *
 * 알고리즘:
 *   1. casualtyLoss 미제공 → deduction: 0, detail: undefined
 *   2. 신고기한 내 발생 판정:
 *      a. disasterDate + deathDate 제공 시 날짜로 판정 (양방향 경계 검사)
 *      b. isWithinFilingDeadline=false → 기한 외
 *      c. 둘 다 미제공 → true (기한 내 가정; 입력 강제는 validate ⑧ 담당)
 *   3. 기한 외 → deduction: 0
 *   4. deduction = Σ Math.max(0, lossValue − (compensatedValue ?? 0))  [재산별, 정수]
 *
 * @param casualtyLoss  §23 재해손실공제 입력 (미제공 시 undefined)
 * @param deathDate     사망일 (YYYY-MM-DD) — 신고기한 자동 판정용
 * @param filingMonths  신고기한 개월 수(`inheritanceFilingMonths`, 기본 6)
 */
export function calcCasualtyLossDeduction(
  casualtyLoss: CasualtyLossInput | undefined,
  deathDate: string | undefined,
  filingMonths: 6 | 9 = 6,
): CasualtyLossDeductionResult {
  // ① casualtyLoss 미제공 → 공제 없음
  if (!casualtyLoss) {
    return { deduction: 0, detail: undefined };
  }

  const { disasterType, disasterDate, isWithinFilingDeadline } = casualtyLoss;

  // ② 신고기한 내 발생 판정
  //    날짜가 있으면 날짜로 판정한다(양방향 — 상속개시 이후 + 신고기한 이내). 명시값은 「기한 밖」만 더할 수 있고, 기한 밖 날짜를 뒤집지 못한다.
  //    날짜가 없으면 명시값, 둘 다 없으면 기한 내 가정(⑧·⑫가 재난 발생일을 요구한다)
  const dateOk = !disasterDate || !deathDate || isDisasterWithinFilingDeadline(deathDate, disasterDate, filingMonths);
  const withinDeadline = dateOk && isWithinFilingDeadline !== false;

  // ③ 재산별 공제액 = max(0, 손실가액 − 보전 가능 금액), 신고기한 외 → 0
  const items = casualtyLoss.items.map(({ estateItemId, lossValue, compensatedValue = 0 }) => ({
    estateItemId,
    lossValue,
    compensatedValue,
    netDeduction: withinDeadline ? Math.max(0, lossValue - compensatedValue) : 0,
  }));
  const sum = (key: "lossValue" | "compensatedValue" | "netDeduction") => items.reduce((s, i) => s + i[key], 0);
  const netDeduction = sum("netDeduction");

  return {
    deduction: netDeduction,
    detail: {
      lossValue: sum("lossValue"),
      compensatedValue: sum("compensatedValue"),
      netDeduction,
      items,
      isWithinFilingDeadline: withinDeadline,
      disasterType,
      disasterDate,
    },
  };
}

// ============================================================
// 법령 상수 re-export (사용처 편의)
// ============================================================

/** 상증법 §23 재해손실공제 법령 상수 */
export const CASUALTY_LOSS_LAW_REF = INH.DISASTER_DEDUCTION;
