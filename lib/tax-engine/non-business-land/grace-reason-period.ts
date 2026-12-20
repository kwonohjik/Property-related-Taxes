/**
 * 부득이한 사유 유예기간 사유별 법정기간 산정 (소득세법 시행령 §168조의14① + 시행규칙 §83조의5①)
 *
 * KoreanLaw 본문 검증(2026-06-16, mst=286211 §168조의14① · mst=286379 §83조의5①):
 * - §168조의14① 1~3호: event_window(사유 존속 기간 입력)
 * - §83조의5① 1·2·3·7·12호: event_window / 4호: 착공일~제공종료일 / 5호: 취득일+2년 ∪ 착공진행
 *   6·8·10·11호: 기산일+2년 / 9호: 멸실일+5년(양도일 2025.3.21. 전은 2년 — `demolitionGraceYears`)
 * - 단서: 부동산매매업 매매용부동산은 1·2호(건축허가·착공 제한) 배제.
 * - 「토지를 취득한 후」 생긴 사유만 인정하는 호(영 ①1·2호 · 칙 ①1·2·7·12호)는 개시일이 취득일보다 앞서면 가산하지 않는다
 *   (집행기준 104의3-168의14-3 — 취득 전에 이미 제한된 토지는 비사업용). 취득 후 연장된 기간은 그 개시일로 입력한다(-4).
 * - 5호는 착공한 토지에만 적용한다 — 착공일이 양도일보다 늦으면(착공 전 양도) 가산하지 않는다(집행기준 104의3-168의14-15).
 * - 사용자가 넣은 종료일(event_window 종료일 · 4호 제공 종료일 · 5호 건설진행 종료일)은 **그날까지 센다** — 반열린 구간 끝은
 *   종료일+1일(`inclusiveEndToExclusive`, 자경·재촌 기간 행과 같은 규칙 · 2026-12-20 사용자 결정).
 */
import { addYears } from "../utc-date";
import { demolitionGraceYears } from "../data/nbl-historical-values-era";
import type { DateInterval, GraceReasonCode } from "./types";
import { inclusiveEndToExclusive } from "./utils/period-math";

export type GraceLengthKind =
  | "fixed_from_anchor"   // 기산일 + N년
  | "event_window"        // 개시·종료 입력
  | "compound_5"          // 5호: 취득일+2년 ∪ 착공일~건설진행종료
  | "anchor_to_input_end"; // 4호: 착공일~제공종료일

export interface GraceReasonSpec {
  code: GraceReasonCode;
  lengthKind: GraceLengthKind;
  /** fixed_from_anchor의 N년 (6·8·10·11=2, 9=5) */
  fixedYears?: number;
  /** 기산일이 토지 취득일인 호(6호) — 사용자 입력 불요, ctx.acquisitionDate 사용 */
  anchorFromAcquisition?: boolean;
  /** §83의5① 단서 — 매매업 매매용부동산 배제 호(1·2호) */
  excludedForDealer: boolean;
  /** 법문이 「토지를 취득한 후」인 호 — 개시일이 취득일보다 앞서면 해당하지 않는다(집행기준 104의3-168의14-3) */
  requiresPostAcquisitionStart?: boolean;
  label: string;
  legalBasis: string;
}

export const GRACE_REASON_SPECS: Record<GraceReasonCode, GraceReasonSpec> = {
  // 시행령 §168조의14① 직접 (event_window)
  use_prohibited:        { code: "use_prohibited", lengthKind: "event_window", excludedForDealer: false, requiresPostAcquisitionStart: true, label: "법령상 사용 금지·제한", legalBasis: "소득세법 시행령 §168의14①1호" },
  protected_zone:        { code: "protected_zone", lengthKind: "event_window", excludedForDealer: false, requiresPostAcquisitionStart: true, label: "문화·자연유산 보호구역", legalBasis: "소득세법 시행령 §168의14①2호" },
  inherited_restricted:  { code: "inherited_restricted", lengthKind: "event_window", excludedForDealer: false, label: "사용제한 토지의 상속", legalBasis: "소득세법 시행령 §168의14①3호" },
  // 시행규칙 §83조의5① 1~12호
  building_permit_restricted:    { code: "building_permit_restricted", lengthKind: "event_window", excludedForDealer: true, requiresPostAcquisitionStart: true, label: "건축허가 제한 (1호)", legalBasis: "소득세법 시행규칙 §83의5①1호" },
  construction_start_restricted: { code: "construction_start_restricted", lengthKind: "event_window", excludedForDealer: true, requiresPostAcquisitionStart: true, label: "착공 제한 (2호)", legalBasis: "소득세법 시행규칙 §83의5①2호" },
  access_road:           { code: "access_road", lengthKind: "event_window", excludedForDealer: false, label: "사도·진입도로 (3호)", legalBasis: "소득세법 시행규칙 §83의5①3호" },
  public_open_space:     { code: "public_open_space", lengthKind: "anchor_to_input_end", excludedForDealer: false, label: "공공공지 제공 (4호)", legalBasis: "소득세법 시행규칙 §83의5①4호" },
  construction_in_progress: { code: "construction_in_progress", lengthKind: "compound_5", excludedForDealer: false, label: "건설 착공 (5호)", legalBasis: "소득세법 시행규칙 §83의5①5호" },
  mortgage_or_liquidation: { code: "mortgage_or_liquidation", lengthKind: "fixed_from_anchor", fixedYears: 2, anchorFromAcquisition: true, excludedForDealer: false, label: "저당권 실행·청산 분배 (6호)", legalBasis: "소득세법 시행규칙 §83의5①6호" },
  ownership_litigation:  { code: "ownership_litigation", lengthKind: "event_window", excludedForDealer: false, requiresPostAcquisitionStart: true, label: "소유권 소송 계속 (7호)", legalBasis: "소득세법 시행규칙 §83의5①7호" },
  urban_dev_buildable:   { code: "urban_dev_buildable", lengthKind: "fixed_from_anchor", fixedYears: 2, excludedForDealer: false, label: "도시개발 환지 건축가능 (8호)", legalBasis: "소득세법 시행규칙 §83의5①8호" },
  // 9호 연수는 양도일 연혁이 있다(2025.3.21. 전 2년 · 이후 5년) — `resolveGraceIntervals`가 `demolitionGraceYears`로 정한다(NBL2611-V3-PR05). `fixedYears`는 현행값.
  demolition:            { code: "demolition", lengthKind: "fixed_from_anchor", fixedYears: 5, excludedForDealer: false, label: "건축물 멸실·철거·붕괴 (9호)", legalBasis: "소득세법 시행규칙 §83의5①9호" },
  business_closure_relocation: { code: "business_closure_relocation", lengthKind: "fixed_from_anchor", fixedYears: 2, excludedForDealer: false, label: "휴·폐업·이전 (10호)", legalBasis: "소득세법 시행규칙 §83의5①10호" },
  natural_disaster_wasteland: { code: "natural_disaster_wasteland", lengthKind: "fixed_from_anchor", fixedYears: 2, excludedForDealer: false, label: "천재지변 황지화 (11호)", legalBasis: "소득세법 시행규칙 §83의5①11호" },
  other_justifiable:     { code: "other_justifiable", lengthKind: "event_window", excludedForDealer: false, requiresPostAcquisitionStart: true, label: "도시계획 변경 등 정당한 사유 (12호)", legalBasis: "소득세법 시행규칙 §83의5①12호" },
};

/** 「토지를 취득한 후」 호인데 개시일이 취득일보다 앞서는가 — 같은 날은 앞서지 않는 것으로 본다. ⑧·⑫(`graceRowIssue`)와 엔진이 같은 술어를 쓴다. */
export function startsBeforeAcquisition(reasonCode: GraceReasonCode, anchorDate: Date, acquisitionDate: Date): boolean {
  return GRACE_REASON_SPECS[reasonCode]?.requiresPostAcquisitionStart === true && anchorDate.getTime() < acquisitionDate.getTime();
}

/**
 * ①3호(사용제한 토지의 상속)가 성립하지 않는 까닭 — 법문 「제1호 및 제2호에 해당되는 토지로서 상속받은 토지」.
 * - `not_inherited`: 상속인이 상속받은 토지가 아니다(수유자 제외 — `isNonHeirBequest`와 같은 선, 계획서 `docs/00-pm/nbl-bequest-non-heir.plan.md` §1-4).
 * - `before_decedent_acquisition`: 피상속인이 취득하기 전부터 제한된 토지다(집행기준 104의3-168의14-1·-3 — 상속받은 토지는 피상속인 취득일 기준). 같은 날은 인정한다.
 */
export function inheritedRestrictionIssue(
  reasonCode: GraceReasonCode,
  anchorDate: Date,
  heirDecedentAcquisitionDate: Date | undefined,
): "not_inherited" | "before_decedent_acquisition" | null {
  if (reasonCode !== "inherited_restricted") return null;
  if (!heirDecedentAcquisitionDate) return "not_inherited";
  return anchorDate.getTime() < heirDecedentAcquisitionDate.getTime() ? "before_decedent_acquisition" : null;
}

/** 5호 착공일이 양도일보다 늦은가(착공 전 양도) — 같은 날은 늦지 않은 것으로 본다. */
export function constructionStartsAfterTransfer(constructionStart: Date, transferDate: Date): boolean {
  return constructionStart.getTime() > transferDate.getTime();
}

export interface GraceResolveContext {
  transferDate: Date;
  acquisitionDate: Date;
  isRealEstateDealerMatter: boolean;
  /** 상속인이 상속받은 토지의 피상속인 취득일 — 그 밖의 토지는 undefined(①3호 행을 가산하지 않는다). */
  heirDecedentAcquisitionDate?: Date;
}

/**
 * 사유코드·기산일·보조일 + ctx로 grace 구간 배열을 산출한다.
 * 단서 배제·기산일 부재 등 부적격이면 빈 배열. 종료일은 사유별 법정기간으로 자동 산정.
 */
export function resolveGraceIntervals(
  reasonCode: GraceReasonCode,
  anchorDate: Date | undefined,
  endDateInput: Date | undefined,
  secondaryDate: Date | undefined,
  ctx: GraceResolveContext,
): DateInterval[] {
  const spec = GRACE_REASON_SPECS[reasonCode];
  if (!spec) return [];
  // 단서: 부동산매매업 매매용부동산은 1·2호 가산 배제
  if (spec.excludedForDealer && ctx.isRealEstateDealerMatter) return [];

  switch (spec.lengthKind) {
    case "fixed_from_anchor": {
      const anchor = spec.anchorFromAcquisition ? ctx.acquisitionDate : anchorDate;
      if (!anchor || spec.fixedYears === undefined) return [];
      const years = reasonCode === "demolition" ? demolitionGraceYears(ctx.transferDate) : spec.fixedYears;
      return [{ start: anchor, end: addYears(anchor, years) }];
    }
    case "event_window":
    case "anchor_to_input_end": {
      // [개시일, 종료일] — 둘 다 입력 필수 (자동 안분 fallback 금지)
      if (!anchorDate || !endDateInput) return [];
      if (startsBeforeAcquisition(reasonCode, anchorDate, ctx.acquisitionDate)) return [];
      if (inheritedRestrictionIssue(reasonCode, anchorDate, ctx.heirDecedentAcquisitionDate)) return [];
      return [{ start: anchorDate, end: inclusiveEndToExclusive(endDateInput) }];
    }
    case "compound_5": {
      // 5호: [취득일, 취득일+2년] ∪ [착공일, 건설진행종료일(미입력 시 양도일까지 진행)]
      if (secondaryDate && constructionStartsAfterTransfer(secondaryDate, ctx.transferDate)) return [];
      const intervals: DateInterval[] = [
        { start: ctx.acquisitionDate, end: addYears(ctx.acquisitionDate, 2) },
      ];
      if (secondaryDate) {
        // 미입력 = 양도일(반열린 끝이 양도일이면 `extendThroughTransfer`가 양도일 당일까지 늘린다)
        intervals.push({ start: secondaryDate, end: endDateInput ? inclusiveEndToExclusive(endDateInput) : ctx.transferDate });
      }
      return intervals;
    }
    default:
      return [];
  }
}
