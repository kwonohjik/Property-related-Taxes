/**
 * 12의2·구 12호 「법 제95조제4항에 따른 보유기간」 기산일 — 한 곳 (MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 영 §167의3①12의2·§167의10①12의2(한시 유예 보유 2년)와 2020.6.30.까지 양도분 12호(10년 보유 배제)는 모두 같은 보유기간을 본다.
 * 종전에는 `surchargeHoldingStartDate`(이월과세 → 지분 → 행 취득일)가 원조합원 기존건물 취득일과 상속개시일을 몰라
 *  - 정비사업조합 조합원이 기존건물·부수토지를 제공하고 받은 신축주택은 「기존건물과 그 부수토지의 취득일부터 기산한다」는 괄호를 놓쳐 완공일부터 셌고,
 *  - 상속 행은 피상속인 취득일을 넣으면(§95④ 단서의 통산은 가업상속공제 적용분뿐) 행이 중과에서 비중과로 뒤집혔다.
 *
 * 순수 함수 — DB 없음. 법 근거 상수는 `legal-codes`에서 읽는다.
 */
import { SURCHARGE_HOLDING_START } from "./legal-codes";
import { SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW } from "./legal-codes";
import { SURCHARGE_TRANSITION } from "./legal-codes";
import { LONG_HOLDING_TEMPORARY_EXCLUSION } from "./legal-codes";
import { isCrisisAcqExempt } from "./legal-codes";
import { subDays, subYears } from "./utc-date";
import type { HouseInfo, MultiHouseSurchargeInput, MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";

export type SurchargeHoldingStartKind = NonNullable<MultiHouseSurchargeResult["holdingStart"]>["kind"] | "acquisition";

/**
 * 양도 행의 12의2·12호 보유기간 기산일.
 *
 * 우선순위(처음 맞는 것):
 *  1. `holdingPeriodStartDate` — STEP 0.5가 실은 기산일(이월과세 증여자 취득일 등). kind는 `holdingPeriodStartKind`(없으면 `carryover_donor`)
 *  2. `originalMemberHouseAcquisitionDate`(≤ 행 취득일) — 12의2·12호 괄호의 기존건물 취득일. 더 늦은 날짜는 버린다(직접 호출 방어)
 *  3. `shareAcquisitionDate` — 축 B 지분 취득일
 *  4. 상속 행의 상속개시일(행 취득일보다 늦을 때) — 영 §162①5호. 행 취득일이 더 늦으면(상속받은 권리가 완공된 행) 5로 간다
 *  5. 행 취득일
 */
export function resolveSurchargeHoldingStart(h: HouseInfo): { date: Date; kind: SurchargeHoldingStartKind } {
  if (h.holdingPeriodStartDate) {
    return { date: h.holdingPeriodStartDate, kind: h.holdingPeriodStartKind ?? "carryover_donor" };
  }
  if (h.originalMemberHouseAcquisitionDate && h.originalMemberHouseAcquisitionDate.getTime() <= h.acquisitionDate.getTime()) {
    return { date: h.originalMemberHouseAcquisitionDate, kind: "original_member_house" };
  }
  if (h.shareAcquisitionDate) return { date: h.shareAcquisitionDate, kind: "share" };
  if (h.isInherited && h.inheritedDate && h.inheritedDate.getTime() > h.acquisitionDate.getTime()) {
    return { date: h.inheritedDate, kind: "inheritance" };
  }
  return { date: h.acquisitionDate, kind: "acquisition" };
}

export type SurchargeCrisisKind = "redev_successor_completion" | "redev_land_completion" | "original_member_house" | "self_rebuild_house" | "share" | "acquisition";

/**
 * MHS2612-MS-20 (O-37) — 위기 취득 특례(「소득세법」 부칙(2008.12.26.) 제14조① 「2009년 3월 16일부터 2012년 12월 31일까지 취득한 자산」) 판정일.
 * 12의2·구 12호 기산(`resolveSurchargeHoldingStart`)과 다른 날일 수 있어 따로 둔다(#12 선언 토지 출자는 기산 = 세대원 건물 취득일 · 판정일 = 준공일, O-48).
 *
 * 우선순위(처음 맞는 것):
 *  1. `crisisAcquisitionDate` — 재개발 승계·토지 출자 신축주택의 준공일(영 §162①4호). kind는 함께 실린 `holdingPeriodStartKind`로 가른다(승계 → 승계, 그 밖 → 토지 출자)
 *  2. `originalMemberHouseAcquisitionDate`(≤ 행 취득일) — 주택을 출자한 원조합원의 종전주택 취득일(O-50 기본안 — 재건축주택은 기존주택의 연장)
 *  3. `selfRebuildHouseAcquisitionDate`(≤ 행 취득일) — SR1225-144 자가 재건축 주택의 헐기 전 종전주택 취득일(결정 Q-52 — 원조합원 갈래와 같은 기준)
 *  4. `shareAcquisitionDate`  5. 행 취득일
 * 상속·이월과세 행은 바꾸지 않는다(O-37 범위 밖 — STEP 0.5가 `crisisAcquisitionDate`를 싣지 않는다).
 * 이월과세(§97의2) 시나리오 A의 위기 취득 판정일 — 명부 있는 경로(`HouseInfo` 양도 행)는 행 취득일(증여받은 날), 명부 없는 경로(`judgeCrisisAcquisitionOfInput`)는 STEP 0.5가 바꾼 본문 취득일(증여자 취득일)로 판정한다. 명부 없는 경로는 화면에서 닿지 않는다(SR1225-92 — 값은 바꾸지 않는다).
 */
export function resolveSurchargeCrisisAcquisition(h: HouseInfo): { date: Date; kind: SurchargeCrisisKind } {
  if (h.crisisAcquisitionDate) {
    return { date: h.crisisAcquisitionDate, kind: h.holdingPeriodStartKind === "redev_successor_completion" ? "redev_successor_completion" : "redev_land_completion" };
  }
  if (h.originalMemberHouseAcquisitionDate && h.originalMemberHouseAcquisitionDate.getTime() <= h.acquisitionDate.getTime()) {
    return { date: h.originalMemberHouseAcquisitionDate, kind: "original_member_house" };
  }
  if (h.selfRebuildHouseAcquisitionDate && h.selfRebuildHouseAcquisitionDate.getTime() <= h.acquisitionDate.getTime()) {
    return { date: h.selfRebuildHouseAcquisitionDate, kind: "self_rebuild_house" }; // SR1225-144
  }
  if (h.shareAcquisitionDate) return { date: h.shareAcquisitionDate, kind: "share" };
  return { date: h.acquisitionDate, kind: "acquisition" };
}

/** 기산일이 쓰이는 호의 창 — 12의2(2022.5.10.~나·다목 절대기한 2026.11.9.) · 구 12호(2019.12.17.~2020.6.30.). 둘 다 밖이면 undefined. */
function holdingStartProvision(transferDate: Date): "12의2" | "12" | undefined {
  const ymd = transferDate.toISOString().slice(0, 10);
  if (ymd >= SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start && ymd <= SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_6M) return "12의2";
  const w = LONG_HOLDING_TEMPORARY_EXCLUSION;
  if (transferDate >= w.FROM && transferDate <= w.UNTIL) return "12";
  return undefined;
}

const sellingRowOf = (input: MultiHouseSurchargeInput): HouseInfo | undefined =>
  input.houses.find((h) => h.id === input.sellingHouseId);

/**
 * 결과 echo — 래퍼(`determineMultiHouseSurcharge`)가 모든 반환에 붙인다. 기산일이 행 취득일과 다를 때(kind ≠ `acquisition`),
 * 양도일이 12의2 창 또는 구 12호 창 안일 때만 싣는다. 세액 불변.
 */
export function holdingStartEcho(input: MultiHouseSurchargeInput): MultiHouseSurchargeResult["holdingStart"] | undefined {
  const selling = sellingRowOf(input);
  if (!selling) return undefined;
  const { date, kind } = resolveSurchargeHoldingStart(selling);
  if (kind === "acquisition") return undefined;
  const provision = holdingStartProvision(input.transferDate);
  if (!provision) return undefined;
  return { kind, startDate: date, rowAcquisitionDate: selling.acquisitionDate, provision };
}

/** 상속개시일부터 센 행 — 상속받은 입주권·분양권이 상속 뒤 완공된 주택이면 완공일부터 세어 결론이 달라질 수 있다(L12). */
export const HOLDING_START_INHERITANCE_NOTICE =
  "취득일이 상속개시일보다 앞서 상속개시일부터 셌습니다. 상속받은 입주권·분양권이 상속 뒤 완공된 주택이면 완공일부터 세어 결론이 달라질 수 있습니다 — 확인이 필요합니다.";

/** 상가·토지 등 출자 원조합원 행 — 건물 취득일 칸이 없어 완공일부터 셌다(P-03-V4 · 00-main O-6 기본안: 칸을 두지 않고 확인 필요만). */
export const HOLDING_START_NON_HOUSE_NOTICE =
  "상가·토지 등을 출자한 원조합원 주택이라 완공일부터 셌습니다. 상가 등 건물을 출자했다면 그 건물 취득일부터 셀 수 있어 다주택 중과 결론이 달라질 수 있습니다 — 확인이 필요합니다.";

/** 표 ⑤ 줄이 이 문장들을 행 결과 `warnings`에서 골라 그린다 — 같은 상수를 쓴다(문자열 사본 금지). */
export const HOLDING_START_NOTICES: readonly string[] = [HOLDING_START_INHERITANCE_NOTICE, HOLDING_START_NON_HOUSE_NOTICE];

/** 결론 단계 — 중과 여부·유형·한시 유예·배제 사유. 보유기간 기산이 이 중 하나라도 바꾸면 사용자가 알아야 한다. */
const stageSignature = (r: MultiHouseSurchargeResult): string =>
  [r.surchargeApplicable, r.surchargeType, r.isSurchargeSuspended, r.exclusionReasons.map((e) => e.type).sort().join(",")].join("|");

/**
 * MHS2612-MS-24 · MS-16 — 기산일을 입력만으로 정하지 못한 행의 확인 필요 고지(결론을 가를 때만).
 *
 *  - 상속개시일부터 센 행(kind `inheritance`): 참 기산일(상속 뒤 완공일)은 상속개시일과 양도일 사이에 있다. 보유 0(기산일 = 양도일) 반사실과
 *    결론 단계가 같으면 어떤 참값에서도 같다 → 고지하지 않는다.
 *  - 상가·토지 출자 원조합원 행(`originalMemberNonHouse`, 기산일을 바꾸지 않았다): 참 기산일(건물 취득일)은 완공일보다 늦지 않다. 양도일 − 10년 − 1일
 *    반사실(가장 이른 날)과 결론 단계가 같으면 어떤 참값에서도 같다 → 고지하지 않는다.
 *
 * 반사실은 `holdingPeriodStartDate`(우선순위 1)로 기산일만 바꿔 같은 엔진을 다시 돌린다.
 */
export function holdingStartNotices(
  input: MultiHouseSurchargeInput,
  result: MultiHouseSurchargeResult,
  recompute: (alt: MultiHouseSurchargeInput) => MultiHouseSurchargeResult,
): string[] {
  const selling = sellingRowOf(input);
  if (!selling) return [];
  const withStart = (date: Date): MultiHouseSurchargeInput => ({
    ...input,
    houses: input.houses.map((h) => (h.id === selling.id ? { ...h, holdingPeriodStartDate: date } : h)),
  });
  const notices: string[] = [];
  if (resolveSurchargeHoldingStart(selling).kind === "inheritance") {
    if (stageSignature(result) !== stageSignature(recompute(withStart(input.transferDate)))) notices.push(HOLDING_START_INHERITANCE_NOTICE);
  }
  if (selling.originalMemberNonHouse === true && holdingStartProvision(input.transferDate)) {
    const earliest = subDays(subYears(input.transferDate, 10), 1);
    if (stageSignature(result) !== stageSignature(recompute(withStart(earliest)))) notices.push(HOLDING_START_NON_HOUSE_NOTICE);
  }
  return notices;
}


const ymdOf = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * MHS2612-MS-20 (O-37) — 위기 취득 판정일 echo. 재개발 kind는 창 안팎과 무관하게 늘, `original_member_house`는 판정일 ≠ 행 취득일일 때만 싣는다.
 * 래퍼가 모든 반환에 붙인다(세액 불변). 창·배제 판정은 엔진이 미리 내 화면이 날짜를 비교하지 않는다.
 */
export function crisisAcquisitionEcho(input: MultiHouseSurchargeInput, result: MultiHouseSurchargeResult): MultiHouseSurchargeResult["crisisAcquisition"] | undefined {
  const selling = sellingRowOf(input);
  if (!selling) return undefined;
  const { date, kind } = resolveSurchargeCrisisAcquisition(selling);
  const redev = kind === "redev_successor_completion" || kind === "redev_land_completion";
  const memberOrRebuild = kind === "original_member_house" || kind === "self_rebuild_house"; // SR1225-144
  if (!redev && !(memberOrRebuild && date.getTime() !== selling.acquisitionDate.getTime())) return undefined;
  return {
    kind,
    date: ymdOf(date),
    rowAcquisitionDate: ymdOf(selling.acquisitionDate),
    rowAcquisitionInWindow: isCrisisAcqExempt(selling.acquisitionDate),
    excluded: result.rateSurchargeStatutoryExcluded === true,
  };
}

/** W1 — #12 선언 토지 출자는 세대원 건물 취득일부터 셌다(세대 단위 괄호 적용 — O-39). 정면 해석이 없어 준공일 기산과 결론이 갈리면 알린다. */
export const HOLDING_START_HOUSEHOLD_BUILDING_NOTICE =
  "세대원이 출자한 건물의 취득일부터 세었습니다(세대 단위로 괄호를 적용). 이 해석은 정면 해석이 없어, 준공일부터 세면 다주택 중과 결론이 달라집니다 — 확인이 필요합니다.";

/** W2 — 토지만 출자해 준공일부터 센 갈래. 상가 등 건물을 함께 출자했으면 그 건물 취득일부터 셀 수 있다(P-03-V4). #12 행에는 돌리지 않는다. */
export const HOLDING_START_LAND_ONLY_NOTICE =
  "토지만 출자해 준공일부터 셌습니다. 상가 등 건물을 함께 출자했다면 그 건물 취득일부터 셀 수 있어 다주택 중과 결론이 달라질 수 있습니다 — 확인이 필요합니다.";

/**
 * W3 — 주택을 출자한 원조합원 신축주택의 위기 취득 판정일은 종전주택 취득일로 했다(재건축주택은 기존주택의 연장 · O-50). 준공일로 보면 결론이 달라질 때만 낸다.
 * 근거 판결: 1심 2023구단73451 · 항소심 서울고등법원 2025누8368(2026.9.18. 원고 항소 기각 — 부칙 판단 부분은 고쳐 썼다). 확정 여부는 확인하지 못했다. 결론(종전주택 취득일)은 그대로다.
 */
export const CRISIS_HOUSE_CONTRIBUTED_NOTICE =
  "주택을 출자한 원조합원 신축주택이라 위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 종전주택 취득일로 판정했습니다(재건축주택은 기존주택의 연장). " +
  "참고: 서울행정법원 2023구단73451 · 서울고등법원 2025누8368(2026.9.18. 원고 항소 기각) · 서면-2026-부동산-1543(판결의 확정 여부는 확인하지 못했습니다). 준공일로 보면 결론이 달라집니다 — 확인이 필요합니다.";

/**
 * SR1225-144 (결정 Q-52) — 자가 재건축 주택을 헐기 전 종전주택 취득일로 판정했다. 완공일(행 취득일)로 보면 결론이 달라질 때만 낸다(W3와 같은 방식).
 * 판결의 종전 건물은 일부만 주택이라 「주택을 헐고 지은 사안」이라고 적지 않는다(계획서 F §3.2).
 * 회신에 일자를 붙인다 — 부동산거래관리과-366은 같은 번호 문서가 둘(2010.3.10. · 2012.7.13.)이라 번호만으로는 특정되지 않는다(F2-V-01).
 */
export const CRISIS_SELF_REBUILD_NOTICE =
  "헐기 전 종전주택 취득일로 위기 취득 특례를 판정했습니다(재산세제과-910(2011.10.26.) · 부동산거래관리과-0561(2011.7.5.) · 부동산거래관리과-366(2010.3.10.)). " +
  "서울행정법원 2025구단52314와 서울고등법원 2025누8680은 신축주택 취득일로 판단했고, 확정 여부는 확인하지 못했습니다 — 확인이 필요합니다.";

/** W3′ — 주택 출자 원조합원의 준공일이 비어 W3 반사실을 만들 수 없을 때(준공일은 이 갈래에서 필수 칸이 아니다). */
export const CRISIS_HOUSE_CONTRIBUTED_NO_COMPLETION_NOTICE =
  "주택을 출자한 원조합원 신축주택이라 위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 종전주택 취득일로 판정했습니다. 준공일(사용승인일)이 입력되지 않아 준공일로 보면 결론이 달라지는지 확인하지 못했습니다 — 확인이 필요합니다.";

/** 위기 취득 세율 가산 여부 — W3 반사실은 이것만 본다(한시 유예로 이미 가산이 없는 양도에서 세액에 닿지 않는 경고가 뜨지 않게). */
const rateApplicable = (r: MultiHouseSurchargeResult): boolean => r.surchargeApplicable;

/**
 * MHS2612-MS-20 — 재개발 W1·W2·W3(명부·메뉴 행 + 계산기 양도 행). 반사실은 같은 엔진을 날짜만 바꿔 다시 돌린다.
 *  - W1(kind `redev_land_household_building`): 기산일을 준공일(`crisisAcquisitionDate`)로 바꾼 반사실과 결론 단계가 갈릴 때.
 *  - W2(kind `redev_land_completion`, 12의2·구 12호 창 안): 기산일을 「보유 요건을 확실히 채우는 날」(양도일 − 10년 − 1일)로 바꾼 반사실과 갈릴 때.
 *  - W3(`originalMemberHouseAcquisitionDate` ≠ 행 취득일 · 중과 대상): 위기 취득 판정일만 행 취득일(블록·명부 모델의 완공일)로 바꾼 반사실과 `surchargeApplicable`이 갈릴 때.
 *    기산 leaf는 `crisisAcquisitionDate`를 읽지 않으므로 반사실에서 12의2 기산은 기존주택 취득일 그대로다(위기 취득과 무관한 차이로 거짓 경고가 뜨지 않는다).
 */
export function redevHoldingNotices(
  input: MultiHouseSurchargeInput,
  result: MultiHouseSurchargeResult,
  recompute: (alt: MultiHouseSurchargeInput) => MultiHouseSurchargeResult,
): string[] {
  const selling = sellingRowOf(input);
  if (!selling) return [];
  const withRow = (patch: Partial<HouseInfo>): MultiHouseSurchargeInput => ({
    ...input,
    houses: input.houses.map((h) => (h.id === selling.id ? { ...h, ...patch } : h)),
  });
  const notices: string[] = [];
  const kind = selling.holdingPeriodStartKind;
  if (kind === "redev_land_household_building" && selling.crisisAcquisitionDate) {
    if (stageSignature(result) !== stageSignature(recompute(withRow({ holdingPeriodStartDate: selling.crisisAcquisitionDate })))) {
      notices.push(HOLDING_START_HOUSEHOLD_BUILDING_NOTICE);
    }
  }
  if (kind === "redev_land_completion" && holdingStartProvision(input.transferDate)) {
    const earliest = subDays(subYears(input.transferDate, 10), 1);
    if (stageSignature(result) !== stageSignature(recompute(withRow({ holdingPeriodStartDate: earliest })))) {
      notices.push(HOLDING_START_LAND_ONLY_NOTICE);
    }
  }
  const memberDate = selling.originalMemberHouseAcquisitionDate;
  if (
    memberDate &&
    !selling.crisisAcquisitionDate &&
    memberDate.getTime() < selling.acquisitionDate.getTime() &&
    result.surchargeType !== "none" &&
    rateApplicable(result) !== rateApplicable(recompute(withRow({ crisisAcquisitionDate: selling.acquisitionDate })))
  ) {
    notices.push(CRISIS_HOUSE_CONTRIBUTED_NOTICE);
  }
  // SR1225-144 — 자가 재건축: 판정일만 행 취득일(완공일)로 되돌린 반사실(경위 사실은 행 취득일 규칙으로 본다)과 세율 가산 여부가 갈릴 때. 기산은 원래 완공일이라 바뀌지 않는다.
  const rebuildDate = selling.selfRebuildHouseAcquisitionDate;
  if (
    rebuildDate &&
    resolveSurchargeCrisisAcquisition(selling).kind === "self_rebuild_house" &&
    rebuildDate.getTime() < selling.acquisitionDate.getTime() &&
    result.surchargeType !== "none" &&
    rateApplicable(result) !== rateApplicable(recompute(withRow({ selfRebuildHouseAcquisitionDate: undefined })))
  ) {
    notices.push(CRISIS_SELF_REBUILD_NOTICE);
  }
  return notices;
}

/** 표 ⑤ 줄의 근거 — 상속개시일이면 영 §162①5호 상수를 쓴다. */
export const HOLDING_START_INHERITANCE_BASIS = SURCHARGE_HOLDING_START.INHERITED_ACQUISITION_DATE;
