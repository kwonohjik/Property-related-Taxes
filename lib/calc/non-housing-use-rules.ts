/**
 * 보유 중 주택 외 용도 사용 기간(집행기준 89-154-24)의 날짜 규칙 — **순수 leaf**(폼 모듈 import 없음).
 * ⑧(`one-house-non-housing-use.ts`)과 ⑫(`lib/api/transfer-tax-schema-refines.ts`)가 같은 함수를 부르도록 서버 스키마가 폼 모듈을 끌어오지 않게 분리했다.
 */
import { sameHouseholdInheritanceHoldingStart } from "@/lib/tax-engine/one-house/same-household-inheritance-start";
import { giftHouseholdHoldingStart } from "@/lib/tax-engine/one-house/gift-household-basis";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { residenceMonthsOutside } from "@/lib/stores/calc-wizard-asset-residence";

/**
 * 동일세대 상속(§154⑧3호)·증여 통산의 **세대 보유 시작일** — 통산이 서지 않으면 undefined. 성립 조건은 엔진 함수를 그대로 쓴다.
 * 인자는 ④ 본문 = ⑫ 스키마의 필드 모양이다(⑧은 ④ 빌더가 낸 조각을 넘긴다).
 */
export function sameHouseholdHoldingStartOf(p: {
  acquisitionDate?: string;
  acquisitionCause?: string;
  decedentSameHouseholdBeforeInheritance?: boolean;
  decedentCohabitationHoldingStartDate?: string;
  donorAcquisitionDate?: string;
  giftSameHouseholdContinuous?: boolean;
  giftHouseholdHoldingStartDate?: string;
  giftDonorDeceased?: boolean;
  giftRejoinedAfterDivorce?: boolean;
}): string | undefined {
  const acquisitionDate = toOptionalDate(p.acquisitionDate);
  if (!acquisitionDate) return undefined;
  if (
    sameHouseholdInheritanceHoldingStart({
      acquisitionCause: p.acquisitionCause === "inheritance" ? "inheritance" : undefined,
      decedentSameHouseholdBeforeInheritance: p.decedentSameHouseholdBeforeInheritance,
      decedentCohabitationHoldingStartDate: toOptionalDate(p.decedentCohabitationHoldingStartDate),
      acquisitionDate,
    })
  )
    return p.decedentCohabitationHoldingStartDate;
  const donorAcquisitionDate = toOptionalDate(p.donorAcquisitionDate);
  if (p.acquisitionCause !== "gift" || !donorAcquisitionDate) return undefined;
  return giftHouseholdHoldingStart({
    giftDate: acquisitionDate,
    donorAcquisitionDate,
    continuousSameHousehold: p.giftSameHouseholdContinuous,
    householdHoldingStartDate: toOptionalDate(p.giftHouseholdHoldingStartDate),
    donorDeceased: p.giftDonorDeceased,
    rejoinedAfterDivorce: p.giftRejoinedAfterDivorce,
  })
    ? p.giftHouseholdHoldingStartDate
    : undefined;
}

export interface NonHousingUseRuleIssue {
  field: "startDate" | "endDate" | "both" | "residence";
  message: string;
}

/**
 * 두 날짜가 갖춰진 뒤의 규칙 — ⑧(판정 메뉴)과 ⑫(`transfer-tax-schema-refines.ts`)가 같은 함수를 부른다(ISO `YYYY-MM-DD` 문자열 비교).
 * 비주택으로 취득해 주택으로 바꾼 자산(§154⑤ 단서)과는 함께 쓸 수 없다 — 기산일을 두 번 옮기게 된다.
 */
export function nonHousingUseRuleIssues(p: {
  startDate: string;
  endDate: string;
  acquisitionDate: string;
  transferDate: string;
  hasNonHousingToHousingConversion: boolean;
  /** `sameHouseholdHoldingStartOf` — 있으면 취득일(상속개시일·증여일) 전 사용분도 받는다(결정 Q-6). */
  householdStartDate?: string;
  /** 거주 개월(직접 입력·④ 본문) — 날짜가 없어 점포 기간을 자를 수 없으므로 주택으로 사용한 기간을 상한으로 막는다. */
  residenceMonths?: number;
}): NonHousingUseRuleIssue[] {
  const out: NonHousingUseRuleIssue[] = [];
  if (p.hasNonHousingToHousingConversion) {
    out.push({
      field: "both",
      message: "비주택으로 취득해 주택으로 바꾼 자산(§154⑤ 단서)과 함께 쓸 수 없습니다 — 그 자산은 「주거용으로 사용한 날」만 입력하세요.",
    });
  }
  const from = p.householdStartDate || p.acquisitionDate;
  if (from && p.startDate <= from) {
    out.push({
      field: "startDate",
      message: `주택 외 용도로 바꾼 날은 ${p.householdStartDate ? "동일세대 보유 시작일" : "취득일"}보다 뒤여야 합니다.`,
    });
  }
  if (p.endDate <= p.startDate) {
    out.push({ field: "endDate", message: "다시 주택으로 바꾼 날은 주택 외 용도로 바꾼 날보다 뒤여야 합니다." });
  }
  if (p.transferDate && p.endDate >= p.transferDate) {
    out.push({
      field: "endDate",
      message: "다시 주택으로 바꾼 날은 양도일보다 앞이어야 합니다 — 양도일 현재 주택 외 용도라면 양도 대상이 주택이 아닙니다.",
    });
  }
  if (out.length === 0 && p.residenceMonths !== undefined && p.acquisitionDate && p.transferDate) {
    const max = residenceMonthsOutside(p.acquisitionDate, p.transferDate, p);
    if (p.residenceMonths > max) {
      out.push({
        field: "residence",
        message: `거주기간 ${p.residenceMonths}개월이 주택으로 사용한 기간 ${max}개월을 넘습니다 — 주택 외 용도로 사용한 기간의 거주는 빼고 입력하세요(집행기준 89-154-24).`,
      });
    }
  }
  return out;
}
