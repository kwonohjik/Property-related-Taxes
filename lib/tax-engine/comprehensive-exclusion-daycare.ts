/**
 * 종부령 §4①4호(어린이집용 주택) · ③ 의무운영기간 충족 간주 — 판정.
 * 연혁(KoreanLaw MCP 시행본 2021.6.1.·2022.6.1.·2026.6.1. 실독, 2026-12-16):
 * - 2021 과세기준일(2021.2.17. 시행본): 「가정어린이집」으로 시장·군수·구청장의 인가를 받고 고유번호를 부여받은 후 5년 이상 운영.
 * - 2022 과세기준일부터(2022.2.15. 시행본): 가목 「국공립어린이집 외의 어린이집」(인가) · 나목 「운영을 위탁받은 국공립어린이집」, 어린이집끼리 상호 전환하면 전환 전 운영기간 포함.
 * - ③ 충족 간주(소유자·운영 세대원 사망 / 공익사업 협의매수·수용 / 천재지변 등 부득이한 사유)는 2021 시행본에도 있다.
 *   부득이한 사유를 정한 시행규칙 §3은 2006.7.13. 삭제라 문언(「천재ㆍ지변 등」) 그대로 확인 칸으로 둔다.
 * - 「5년 이상 계속하여 운영」 경계: 고유번호 부여일의 5주년 당일까지는 5년이 다 차지 않은 것으로 읽는다(민법 §157 초일불산입 · 규칙 §4 미분양과 같은 읽기) — 직접 해석 없음(확인 필요).
 * 「모름」(값 없음)은 혜택 불성립 + 확인 필요 사유를 단다.
 */
import { addYears } from "./utc-date";
import { COMPREHENSIVE_EXCL } from "./legal-codes";
import type { ExclusionValidationResult, OtherExclusionInput } from "./types/comprehensive.types";

/** 어린이집 구분(가목/나목)이 생긴 시행본 — 2022.2.15. 이후 과세기준일은 구분을 묻는다 */
const KIND_SPLIT_FROM = Date.UTC(2022, 1, 15);
const REQUIRED_YEARS = 5;

/** 가목(인가 국공립 외)·나목(운영위탁 국공립) 구분을 묻는 과세기준일인가 — 화면·⑧도 같은 함수를 쓴다 */
export function daycareKindAsked(assessmentDate: Date): boolean {
  return assessmentDate.getTime() >= KIND_SPLIT_FROM;
}

/** 고유번호 부여일부터 과세기준일 현재 5년 이상 운영했는가(5주년 당일까지는 미충족) — 화면의 「충족 간주 사유」 칸 표시도 같은 함수 */
export function daycareOperatedFiveYears(numberDate: Date, assessmentDate: Date): boolean {
  return assessmentDate.getTime() > addYears(numberDate, REQUIRED_YEARS).getTime();
}

function validDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

export function daycareHousingResult(info: OtherExclusionInput, assessmentDate: Date): ExclusionValidationResult {
  const reasons: string[] = [];
  let unknown = false;

  if (daycareKindAsked(assessmentDate) && info.daycareKind === undefined) unknown = true;
  if (info.daycareHouseholdOperated === undefined) unknown = true;
  else if (!info.daycareHouseholdOperated) reasons.push(COMPREHENSIVE_EXCL.DAYCARE_NOT_HOUSEHOLD);
  if (info.daycareOperatingNow === undefined) unknown = true;
  else if (!info.daycareOperatingNow) reasons.push(COMPREHENSIVE_EXCL.DAYCARE_NOT_OPERATING);

  const start = info.daycareNumberDate;
  if (!validDate(start)) {
    unknown = true;
  } else if (!daycareOperatedFiveYears(start, assessmentDate)) {
    // 의무운영기간 5년이 안 찼어도 ③ 충족 간주 사유(사망·수용·천재지변 등)가 있으면 성립
    if (info.daycareDeemedReason === true) {
      // 충족으로 본다
    } else if (info.daycareDeemedReason === false) {
      reasons.push(COMPREHENSIVE_EXCL.DAYCARE_PERIOD_SHORT);
    } else {
      unknown = true;
    }
  }

  if (unknown) reasons.push(COMPREHENSIVE_EXCL.DAYCARE_FACTS_UNKNOWN);
  return reasons.length > 0
    ? { isExcluded: false, reason: reasons[0], failReasons: reasons }
    : { isExcluded: true, reason: COMPREHENSIVE_EXCL.DAYCARE_HOUSING };
}
