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

/** 표 ⑤ 줄의 근거 — 상속개시일이면 영 §162①5호 상수를 쓴다. */
export const HOLDING_START_INHERITANCE_BASIS = SURCHARGE_HOLDING_START.INHERITED_ACQUISITION_DATE;
