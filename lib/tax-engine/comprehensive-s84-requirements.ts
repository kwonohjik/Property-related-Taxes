/**
 * 종합부동산세법 §8④2~4호 1세대 1주택자 의제 — 시행령 §4의2 요건 판정 (단일 소스)
 *
 * 화면 ⑧(`validateSection8para4Requirements`)과 Zod(`comprehensiveTaxInputSchema`)가 같이 쓴다.
 * 엔진은 지정(`section8para4Type`)만 보고 의제하므로, 요건을 갖추지 못한 지정은 여기서 계산 전에 막는다.
 *
 * 연혁 (KoreanLaw 실독, 2026-12-16):
 *   - 법 §8④2~4호·⑤: 2022.9.15. 개정(법률 제18977호)으로 신설 → 2021 귀속에는 1호(부속토지)뿐이다.
 *   - 령 §4의2① 일시적 2주택: 2022.9.23. 2년 → 2023.2.28. 3년. 2026.9.30. 개정 1호(조정→조정 2년)는
 *     부칙 §2상 2026.8.4. 이후 취득분부터 — 2년이 3년과 갈리는 첫 과세기준일은 2029.6.1.이다(아래 한계 참조).
 *   - 령 §4의2② 상속주택: 상속개시 5년 미경과 · 지분 40% 이하 · 지분 상당 공시 6억(수도권 밖 3억) 이하 중 하나.
 *   - 령 §4의2③ 지방 저가주택: 공시 3억(2024 귀속까지) → 4억(2025.2.28. 개정, 부칙 §5 — 2025 귀속부터).
 *     2호 라목(서울 외 수도권 인구감소·접경 지역)은 2023.2.28. 개정(부칙 §4 — 2023 귀속부터).
 *     지역(칙 §4의5→§4의6): 2024=연천·강화·옹진, 2025.3.21.~ 가평 추가.
 *
 * 기간 계산: 「취득한 날부터 N년이 경과하지 않은」 — 민법 §157 초일 불산입·§159 말일 종료.
 *   2023-06-01 취득 → 3년은 2026-06-01에 끝나므로 과세기준일 2026-06-01은 아직 경과 전이다.
 *   ⇒ 과세기준일 ≤ 취득일 + N년 이면 충족.
 *
 * 한계: 2026.8.4. 이후 조정대상지역 종전주택 보유자가 조정대상지역 신규주택을 취득한 경우의 2년은
 *   조정대상지역 여부 칸이 없어 판정하지 않는다(3년으로 본다). 화면은 2026 귀속까지만 고를 수 있어 아직 닿지 않는다.
 */
import { isSpecialActHouse, specialActHouseIssue, type SpecialActHouseInput } from "./comprehensive-special-act-house";
import type { SpecialActHouseType } from "./types/comprehensive-deemed-house.types";
import { renumberSection8 } from "./comprehensive-section8-number";
import { addYears, format, parseISO } from "./utc-date";

export type Section8Para4Kind =
  | "none"
  | "appurtenant_land_only"
  | "temporary_two_house"
  | "inherited_house"
  | "regional_low_price"
  | SpecialActHouseType;

/** 령 §4의2③2호 라목 — 서울 외 수도권 중 재정경제부령으로 정하는 지역 */
export type RegionalLowPriceMetroArea = "yeoncheon_ganghwa_ongjin" | "gapyeong";

export interface Section8Para4RequirementInput extends SpecialActHouseInput {
  newHouseAcquisitionDate?: string;
  inheritanceOpenDate?: string;
  /** 상속 지분율 % (0~100) */
  inheritanceShareRatio?: number;
  regionalLowPriceMetroArea?: RegionalLowPriceMetroArea;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 「기준일 ≤ 시작일 + N년」 — 시작일부터 N년이 경과하지 않음 */
function notElapsed(startDate: string, years: number, baseDate: string): boolean {
  return baseDate <= format(addYears(parseISO(startDate), years), "yyyy-MM-dd");
}

/** 령 §4의2① 기간 — 2022 귀속 2년, 2023 귀속부터 3년 */
export function temporaryTwoHousePeriodYears(assessmentYear: number): number {
  return assessmentYear <= 2022 ? 2 : 3;
}

/** 령 §4의2③1호 공시가격 기준액 — 2024 귀속까지 3억, 2025 귀속부터 4억 */
export function regionalLowPriceLimit(assessmentYear: number): number {
  return assessmentYear <= 2024 ? 300_000_000 : 400_000_000;
}

const won = (n: number) => `${n / 100_000_000}억원`;

/**
 * 2021 귀속 상속주택 — 의제(§8④3호)는 없고, 구 영 §4의2③1호 단서(2021.2.17. 본)의 세율 주택 수 제외만 있다:
 * 「상속을 통해 공동 소유한 주택은 … 소유 지분율 20퍼센트 이하 · 지분율 상당 공시가격 3억원 이하 요건을 모두 갖춘 경우에만 주택 수에서 제외」.
 * 엔진은 2021 상속 지정을 의제에서 빼고 세율 주택 수에서만 뺀다(`comprehensive-tax.ts` s84Properties).
 */
function legacyInheritedShareIssue(p: Section8Para4RequirementInput): string | null {
  const ratio = p.inheritanceShareRatio;
  if (ratio === undefined || !Number.isFinite(ratio)) return "2021 귀속 상속주택은 상속 지분율을 입력해야 합니다.";
  const shareValue = Math.floor((p.assessedValue * ratio) / 100);
  if (ratio <= 20 && shareValue <= 300_000_000) return null;
  return "2021 귀속 상속주택은 공동상속 지분율 20% 이하이면서 지분 상당 공시가격 3억원 이하일 때만 세율 주택 수에서 빠집니다 (구 시행령 §4의2③1호 단서). 1세대 1주택 의제는 2022 귀속부터입니다 — 해당하지 않으면 지정을 해제하세요.";
}

/**
 * 요건 미충족 사유 (충족·해당 없음이면 null). 조항 번호는 귀속연도의 것으로 적는다(2027 귀속부터 §8⑤).
 * @param baseDate 과세기준일 YYYY-MM-DD (`targetDate ?? ${assessmentYear}-06-01`)
 */
export function section8para4RequirementIssue(
  p: Section8Para4RequirementInput,
  assessmentYear: number,
  baseDate: string,
): string | null {
  const issue = requirementIssue(p, assessmentYear, baseDate);
  return issue && renumberSection8(issue, assessmentYear);
}

function requirementIssue(
  p: Section8Para4RequirementInput,
  assessmentYear: number,
  baseDate: string,
): string | null {
  const kind = (p.section8para4Type ?? "none") as Section8Para4Kind;
  if (kind === "none" || kind === "appurtenant_land_only") return null;

  if (isSpecialActHouse(kind)) return specialActHouseIssue(p, assessmentYear, baseDate);

  if (assessmentYear < 2022) {
    if (kind === "inherited_house") return legacyInheritedShareIssue(p);
    return "일시적 2주택·지방 저가주택의 1세대 1주택 의제(종합부동산세법 §8④2·4호)는 2022 귀속부터 적용됩니다. 이 연도에는 지정을 해제하세요.";
  }

  if (kind === "temporary_two_house") {
    const d = p.newHouseAcquisitionDate;
    if (!d || !DATE_RE.test(d)) return "일시적 2주택(§8④2호)은 신규주택 취득일을 입력해야 합니다.";
    if (d > baseDate) return `신규주택 취득일(${d})이 과세기준일(${baseDate}) 뒤입니다 — 과세기준일 현재 보유한 주택만 일시적 2주택에 해당합니다.`;
    const years = temporaryTwoHousePeriodYears(assessmentYear);
    if (!notElapsed(d, years, baseDate)) {
      return `일시적 2주택(§8④2호)은 과세기준일 현재 신규주택 취득일부터 ${years}년이 지나지 않아야 합니다 (종합부동산세법 시행령 §4의2①). 취득일 ${d}부터 ${years}년이 지났습니다.`;
    }
    return null;
  }

  if (kind === "inherited_house") {
    const d = p.inheritanceOpenDate;
    const ratio = p.inheritanceShareRatio;
    if (!d || !DATE_RE.test(d)) return "상속주택(§8④3호)은 상속개시일을 입력해야 합니다.";
    if (ratio === undefined || !Number.isFinite(ratio)) return "상속주택(§8④3호)은 상속 지분율을 입력해야 합니다.";
    if (d > baseDate) return `상속개시일(${d})이 과세기준일(${baseDate}) 뒤입니다.`;
    const withinFiveYears = notElapsed(d, 5, baseDate);
    const smallShare = ratio <= 40;
    // 「수도권 밖」이 확인될 때만 3억 — 그 밖은 6억(수도권). 소재지 미전송은 불리한 쪽(3억)으로 본다.
    const shareLimit = p.location === "metro" ? 600_000_000 : 300_000_000;
    const shareValue = Math.floor((p.assessedValue * ratio) / 100);
    const lowShareValue = shareValue <= shareLimit;
    if (withinFiveYears || smallShare || lowShareValue) return null;
    return `상속주택(§8④3호)은 상속개시일부터 5년 미경과 · 지분율 40% 이하 · 지분 상당 공시가격 ${won(shareLimit)} 이하 중 하나에 해당해야 합니다 (종합부동산세법 시행령 §4의2②). 현재 셋 다 해당하지 않습니다.`;
  }

  // regional_low_price
  const limit = regionalLowPriceLimit(assessmentYear);
  if (p.assessedValue > limit) {
    return `지방 저가주택(§8④4호)은 공시가격이 ${won(limit)} 이하여야 합니다 (종합부동산세법 시행령 §4의2③1호, ${assessmentYear} 귀속).`;
  }
  if (p.location === "non_metro") return null;
  if (p.location === "metro") {
    const area = p.regionalLowPriceMetroArea;
    if (assessmentYear >= 2023 && area === "yeoncheon_ganghwa_ongjin") return null;
    if (assessmentYear >= 2025 && area === "gapyeong") return null;
    if (area === "gapyeong") {
      return "가평군은 2025 귀속부터 지방 저가주택 지역입니다 (종합부동산세법 시행규칙 §4의6, 2025.3.21. 개정).";
    }
    if (area === "yeoncheon_ganghwa_ongjin") {
      return "수도권 지방 저가주택 지역(연천·강화·옹진)은 2023 귀속부터 적용됩니다 (종합부동산세법 시행령 §4의2③2호 라목).";
    }
    return "수도권 주택은 연천군·강화군·옹진군·가평군 소재일 때만 지방 저가주택(§8④4호)에 해당합니다 — 소재 군을 고르거나 지정을 해제하세요 (종합부동산세법 시행령 §4의2③2호 라목).";
  }
  return "지방 저가주택(§8④4호)은 소재지(수도권 여부)를 입력해야 합니다.";
}

/**
 * 1세대 1주택자(§8①1호)·부부 특례 정합 검사에서 「일반주택」으로 셀지.
 * §8④ 지정 주택은 빼되, 2021 귀속 상속 지정은 의제가 아니라 세율 주택 수 제외일 뿐이라 일반주택으로 센다
 * (2021.2.17. 본 영 §2의3②은 1세대 1주택 판정에서 상속 공동지분을 빼지 않는다).
 */
export function countsAsNormalHouse(section8para4Type: string | undefined, assessmentYear: number): boolean {
  const kind = section8para4Type ?? "none";
  if (kind === "none") return true;
  return Number.isFinite(assessmentYear) && assessmentYear < 2022 && kind !== "appurtenant_land_only";
}
