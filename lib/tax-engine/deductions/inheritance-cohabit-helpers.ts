/**
 * §23의2 동거주택상속공제 헬퍼 — Phase 2~4 (2026-06-07)
 *
 * 800줄 정책에 따라 inheritance-deductions.ts에서 분리.
 * inheritance-deductions.ts가 re-export → 외부 import 경로 무변경.
 *
 * 법령: 상증법 §23의2 + 소득세 시행령 §154⑦
 *   G5: 대상 상속인 범위 (2022.1.1. 개정 — 대습배우자 포함)
 *   G3: 동거연수 계산 (미성년 제외 2016.1.1.~ 시행)
 *   G3-R: 부득이사유 자동산입 (Phase 4 — §23의2② + 상증령 §20의2 + 시행규칙 §9의2)
 *   G4: 주택부수토지 면적한도 차감 (소득세 시행령 §154⑦ 배율)
 */

import { dayAfter, mergeIntervals } from "../date-intervals";
import { addDays, differenceInCalendarDays, differenceInYears, subDays } from "../utc-date";
import { completedMonthsInclusive } from "../civil-period";
import { birthdayAtAge } from "../civil-adult-age";
import { civilAdultDate } from "../civil-adult-age";
import { safeMultiplyThenDivide } from "../tax-utils";
import { statutoryHeirIds } from "../inheritance-legal-share";
import type {
  AncillaryLandRegion,
  CohabitReason,
  CohabitReasonType,
  EstateItem,
  Heir,
  HeirAllocation,
  InheritanceDeductionInput,
} from "../types/inheritance-gift.types";
import type {
  CohabitHeirJudgment,
  CohabitReasonBreakdown,
  CohabitYearsResult,
} from "../types/inheritance-deduction-detail.types";

// ============================================================
// G5: §23의2①1호 대상 상속인 적격성 판정
// ============================================================

// ============================================================
// G6-RIGHT: §23의2 자산 유형(조합원입주권·분양권) 적용 가능 여부 판정
// ============================================================

/**
 * §23의2 동거주택공제 — 자산 유형(cohabitHouseRightType)별 적용 가능 여부.
 *
 * 법령 근거:
 *   - house / single_redev_right / undefined → 적용
 *       · single_redev_right: 기재부 재산세제과-230(2012.3.22)·재산세제과-237(2012.6.25, NTS113036)
 *         — 1세대1주택 멸실로 취득한 (단일) 입주권 + 다른 주택 無 시 1세대1주택 요건 충족·적용
 *         (조심 2017서2253·2021중6665 결정문 전문 축자 인용으로 원문 확보)
 *       · undefined: 레거시(house 간주) — 회귀 0 (validation CV-1 경고로 명시 선택 유도)
 *   - one_plus_one_right → 미적용 (조심 2021중6665·서면-2020-상속증여-5940: 2입주권=1세대1주택 미충족)
 *   - sale_right → 미적용 (§23의2① "주택" 문언상 분양권은 대상 자산 아님)
 *
 * @param rightType InheritanceDeductionInput.cohabitHouseRightType
 * @returns { applicable; reason }
 */
export function isCohabitDeductionApplicableHouse(
  rightType: InheritanceDeductionInput["cohabitHouseRightType"],
): { applicable: boolean; reason: string } {
  switch (rightType) {
    case "one_plus_one_right":
      return {
        applicable: false,
        reason:
          "1주택이 2개 조합원입주권으로 전환 — §23의2① 1세대1주택 요건 미충족 (조심 2021중6665)",
      };
    case "sale_right":
      return {
        applicable: false,
        reason: "분양권은 §23의2① '주택'에 해당하지 않음 — 동거주택 상속공제 대상 아님",
      };
    case "single_redev_right":
    case "house":
    case undefined:
    default:
      return { applicable: true, reason: "" };
  }
}

/** 대습상속인이 된 직계비속의 배우자가 §23의2①1호에 들어온 날 (법률 제18591호) */
const COHABIT_SUBSTITUTE_SPOUSE_FROM = "2022-01-01";

/** 대습상속인이 된 직계비속의 배우자(며느리·사위) — 사망한 형제자매의 배우자는 대상이 아니다(§23의2①1호 「그 직계비속의 배우자」) */
const isSubstituteDescendantSpouse = (h: Heir) =>
  h.relation === "other" &&
  (h.isSubstituteInheritance === true ||
    (h.substituteGroupId != null && h.substituteRole === "spouse" && h.substituteForRelation !== "sibling"));

/** 「2022.1.1. 이후 결정·경정하는가」를 물어야 하는 카드 — 제도가 생긴 2009년부터 2021년까지 상속의 대습 며느리·사위 */
export function asksCohabitAssessmentDate(heir: Heir, deathDate: string | undefined): boolean {
  return (
    !!deathDate &&
    deathDate >= "2009-01-01" &&
    deathDate < COHABIT_SUBSTITUTE_SPOUSE_FROM &&
    isSubstituteDescendantSpouse(heir)
  );
}

/**
 * §23의2①1호 괄호의 **관계**만 판정한다(직계비속 또는 대습상속인이 된 그 배우자). 상속인인지는 보지 않는다 —
 * 공제 대상 판정은 `isCohabitDeductionEligibleHeir`를 쓴다.
 *
 * 법령 근거 (KoreanLaw time_travel 20210101↔20220101 검증, 자수 755→787):
 *   ~2021.12.31.:  직계비속(child + 손자녀 legatee+isGenerationSkipBeneficiary=true)만 적격
 *   2022.1.1.~:   직계비속 + 민법§1003② 대습상속된 직계비속의 배우자도 적격
 *                 (그 전 상속도 2022.1.1. 이후 결정·경정하면 적격 — 부칙 제3조, heir.cohabitAssessedFrom2022)
 *
 * 계약 C1: HeirRelation에 lineal_descendant 추가 금지.
 *   손자녀 = legatee + isGenerationSkipBeneficiary=true (대습상속을 켜도 직계비속이다)
 * 계약 C2: 대습상속 배우자 = relation="other" + isSubstituteInheritance=true (2022.1.1.~)
 *
 * @param heir 상속인 정보
 * @param deathDate 상속개시일 (YYYY-MM-DD). undefined 시 "9999-12-31" 가정 (2022 이후로 처리)
 * @returns 적격 여부
 */
export function isCohabitDeductionEligibleRelation(
  heir: Heir,
  deathDate: string | undefined,
): boolean {
  const d = deathDate ?? "9999-12-31";
  if (heir.isFetus) return false; // 출생 전 — §23의2①의 동거 요건을 갖출 수 없다

  // 직계비속: child(자녀) + legatee 세대생략 손자녀 (상속인인지는 isCohabitDeductionEligibleHeir가 가린다)
  //   + 그룹키 모델 대습 손자녀(사망 자녀를 갈음한 직계비속 — §23의2①1호 "직계비속")
  // 전 기간 허용 (2009.1.1.~ §23의2 제도 도입 이후). KoreanLaw §23의2①1호 검증(mst 276123).
  // ※ 대습 조카(substituteForRelation="sibling")는 피상속인의 직계비속이 아니므로 제외.
  const isLinealDescendant =
    heir.relation === "child" ||
    (heir.relation === "legatee" && heir.isGenerationSkipBeneficiary === true) ||
    (heir.substituteGroupId != null &&
      heir.substituteRole === "descendant" &&
      heir.substituteForRelation === "child");

  // 대습상속된 직계비속의 배우자: 2022.1.1. 이후 상속, 또는 그 전 상속이라도 2022.1.1. 이후 결정·경정하는 경우
  //   (법률 제18591호 부칙 제3조 — 사용자 결정 2026-12-25)
  return (
    isLinealDescendant ||
    ((d >= COHABIT_SUBSTITUTE_SPOUSE_FROM || heir.cohabitAssessedFrom2022 === true) && isSubstituteDescendantSpouse(heir))
  );
}

/**
 * §23의2① 「상속인이 상속받은 주택」의 상속인 — 관계 요건 + 상속세법상 상속인(§2 4호).
 * 자녀가 살아 있어 상속인이 아닌 손자녀(유증)는 대상이 아니고, 대습상속인이거나 자녀 전원의 포기로 상속인이 된 손자녀는 대상이다.
 */
export function isCohabitDeductionEligibleHeir(
  heir: Heir,
  heirs: readonly Heir[],
  deathDate: string | undefined,
): boolean {
  return isCohabitDeductionEligibleRelation(heir, deathDate) && statutoryHeirIds(heirs).has(heir.id);
}

/** §23의2①3호 상속인의 주택 요건 — 화면 안내용. 공동 보유자는 2020.1.1. 이후 상속개시분부터(법률 제16846호 부칙 제2조) */
export function cohabitHouseholdRequirement(deathDate: string | undefined): string {
  return deathDate && deathDate < "2020-01-01"
    ? "상속개시일 현재 무주택"
    : "상속개시일 현재 무주택(또는 피상속인과 공동으로 1세대 1주택 보유)";
}

// ============================================================
// 상속인별 요건 × 동거주택 지분 (별지 제6호의2 ⑤~⑨ · 재산세과-97)
// ============================================================

/** 동거주택 지분을 읽을 자산 상태 — 엔진(share_missing)·⑧·⑫가 같은 술어를 쓴다. */
export type CohabitShareSource =
  | { status: "not_claimed" }
  | { status: "missing_house" }
  | { status: "multiple_houses"; indices: number[] }
  | { status: "missing_allocation"; index: number; house: EstateItem }
  | { status: "ok"; index: number; house: EstateItem };

/** 동거주택으로 지정한 주택 카드 — 다른 종류로 바꾼 카드에 남은 지정(옛 이력)은 세지 않는다(§23의2① 「상속받은 주택」) */
export function isCohabitHouseItem(item: Pick<EstateItem, "category" | "isCohabitantHouse">): boolean {
  return item.isCohabitantHouse === true && item.category === "real_estate_apartment";
}

/**
 * 동거주택공제 일반 경로의 지분 출처 판정.
 *
 * 「청구」 = 직접 입력액 0 이하 ∧ 자산 종류 게이트 통과 ∧ (상속주택가액 > 0 ∨ 동거주택 지정 자산 있음).
 * 청구가 아니면 not_claimed(기존 경로 그대로 — 가액 0이면 공제 0, isExcluded 없음).
 * 지분이 없을 때 주택 전체를 동거 상속인 몫으로 보는 자동 안분은 하지 않는다.
 */
export function resolveCohabitShareSource(
  estateItems: readonly EstateItem[] | undefined,
  di: Pick<
    InheritanceDeductionInput,
    "cohabitHouseStdPrice" | "cohabitDirectAmount" | "cohabitHouseRightType"
  >,
): CohabitShareSource {
  if ((di.cohabitDirectAmount ?? 0) > 0) return { status: "not_claimed" };
  if (!isCohabitDeductionApplicableHouse(di.cohabitHouseRightType).applicable) {
    return { status: "not_claimed" };
  }
  const indices: number[] = [];
  (estateItems ?? []).forEach((item, i) => {
    if (isCohabitHouseItem(item)) indices.push(i);
  });
  if (indices.length === 0) {
    return (di.cohabitHouseStdPrice ?? 0) > 0
      ? { status: "missing_house" }
      : { status: "not_claimed" };
  }
  if (indices.length > 1) return { status: "multiple_houses", indices };
  const index = indices[0];
  const house = estateItems![index];
  const allocs = house.heirAllocations ?? [];
  const total = allocs.reduce((s, a) => s + a.amount, 0);
  if (allocs.length === 0 || total <= 0) {
    return { status: "missing_allocation", index, house };
  }
  return { status: "ok", index, house };
}

const COHABIT_HEIR_RELATION_LABEL: Record<string, string> = {
  spouse: "배우자",
  child: "자녀",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
  other: "기타",
  legatee: "수유자",
  corporate: "법인",
};

/** 상속인별 판정의 표시명 — 이름이 없으면 관계(예: 「자녀」), 그것도 없으면 「이름 미입력 상속인」. 경고·결과 카드 공용. */
export function cohabitHeirDisplayName(
  j: Pick<CohabitHeirJudgment, "heirName" | "heirRelation">,
): string {
  const name = j.heirName?.trim();
  if (name) return name;
  return (j.heirRelation && COHABIT_HEIR_RELATION_LABEL[j.heirRelation]) || "이름 미입력 상속인";
}

/**
 * 상속인 1명의 동거주택공제 요건 판정 (별지 ⑥·⑧ 행).
 * 관계 적격(§23의2①1호 괄호) → 동거 선언(무주택 선언 포함 — 사용자 결정) →
 * 동거 시작일이 있으면 10년(미성년 제외) 충족. 시작일 미입력이면 선언을 믿는다.
 */
export function judgeCohabitHeir(
  heirId: string,
  heir: Heir | undefined,
  allocationAmount: number,
  deathDate: string,
  /** 상속세법상 상속인 (`statutoryHeirIds`) */
  statutoryIds: ReadonlySet<string>,
): CohabitHeirJudgment {
  const relationEligible =
    heir !== undefined && statutoryIds.has(heir.id) && isCohabitDeductionEligibleRelation(heir, deathDate);
  const declaredCohabitant = heir?.isCohabitant === true;
  const cohabitYears =
    heir && relationEligible && declaredCohabitant && heir.cohabitStartDate
      ? calcCohabitYears(
          heir.cohabitStartDate,
          deathDate,
          heir.birthDate,
          heir.cohabitReasons,
          heir.cohabitExcludedYears ?? 0,
        )
      : undefined;
  const failReason: CohabitHeirJudgment["failReason"] = !relationEligible
    ? "relation"
    : !declaredCohabitant
      ? "not_cohabitant"
      : cohabitYears && !cohabitYears.meetsRequirement
        ? "under_ten_years"
        : undefined;
  return {
    heirId,
    heirName: heir?.name,
    heirRelation: heir?.relation,
    allocationAmount,
    relationEligible,
    declaredCohabitant,
    cohabitYears,
    qualified: failReason === undefined,
    failReason,
  };
}

/**
 * 동거주택 분배 행마다 요건을 판정하고 요건 충족 분배액 합(⑨ 분자)·분배액 합계(⑨ 분모)를 낸다.
 * 정수 덧셈만 한다(비율·부동소수 없음). heirs에 없는 heirId는 관계 부적격으로 본다.
 */
export function judgeCohabitHeirShares(
  allocations: readonly HeirAllocation[],
  heirs: readonly Heir[],
  deathDate: string,
): {
  heirJudgments: CohabitHeirJudgment[];
  qualifiedAllocationTotal: number;
  allocationTotal: number;
} {
  const statutoryIds = statutoryHeirIds(heirs);
  const heirJudgments = allocations.map((a) =>
    judgeCohabitHeir(
      a.heirId,
      heirs.find((h) => h.id === a.heirId),
      a.amount,
      deathDate,
      statutoryIds,
    ),
  );
  let qualifiedAllocationTotal = 0;
  let allocationTotal = 0;
  for (const j of heirJudgments) {
    allocationTotal += j.allocationAmount;
    if (j.qualified) qualifiedAllocationTotal += j.allocationAmount;
  }
  return { heirJudgments, qualifiedAllocationTotal, allocationTotal };
}

// ============================================================
// G3+G3-R: §23의2①1호 동거연수 계산 (Phase 2~4 통합)
// ============================================================

const REASON_EFFECT: Record<CohabitReasonType, CohabitReasonBreakdown["effect"]> = {
  conscription: "excluded",
  mobilization: "excluded",
  schooling: "excluded",
  work: "excluded",
  medical: "excluded",
  reconstruction_lease: "included",
  overseas_grad: "not_recognized",
};

/** 사유 1건의 효과 — 엔진·입력 화면 공용. 요양은 1년 이상 치료·요양이 필요한 질병일 때만 인정한다(칙 §9의2 3호) */
export function cohabitReasonEffect(
  reason: Pick<CohabitReason, "type" | "needsOverOneYearTreatment">,
): CohabitReasonBreakdown["effect"] {
  if (reason.type === "medical" && reason.needsOverOneYearTreatment !== true) return "not_recognized";
  return REASON_EFFECT[reason.type];
}

/** 「9년 10개월」 — 끝수 개월이 없거나(옛 저장 결과) 0이면 연만 적는다 */
export function formatCohabitPeriod(years: number, months: number | undefined): string {
  return months ? `${years}년 ${months}개월` : `${years}년`;
}

const daysBetween = (start: string, end: string) => differenceInCalendarDays(new Date(end), new Date(start));

/**
 * §23의2①1호 「상속개시일부터 소급하여 10년 이상(상속인이 미성년자인 기간은 제외한다) 계속하여 … 동거」.
 *
 *   1. 세기 시작하는 날 = max(동거 시작일, 성년일). 미성년 제외는 2016.1.1. 이후 상속개시분, 성년일은 그때 시행되던 민법 §4.
 *   2. 인정되지 않는 사유로 떨어져 살았으면 단절 — 그 기간이 끝난 날부터 다시 센다(사전-2024-법규재산-0419 「동거기간이 단절되어
 *      10년 이상 계속하여 동거하지 못한 경우에는 특례를 적용받을 수 없는 것」). 상속개시일까지 이어졌으면 0년이다.
 *   3. 인정되는 사유로 떨어져 산 구간은 산입하지 않고(§23의2② 「산입하지 아니한다」) 함께 산 구간의 **날수를 더해** 마지막으로
 *      함께 산 날에서 거꾸로 센다. 구간이 하나면 그 구간을 달력대로 센 것과 같다. 여러 구간을 합치는 방법을 정한 규정·해석례는
 *      찾지 못했고 날수 합산은 사용자 결정(2027-01-01)이다 — 구간이 만 연수로 나뉘어도 윤일 때문에 하루 모자랄 수 있다.
 *      판정과 표시가 같은 값이다.
 *   4. 사유가 상속개시일까지 이어졌으면 사유가 시작된 날까지의 동거로 10년을 본다(재산세과-177·57, 2010).
 *
 * 연수를 각각 버림한 뒤 빼지 않는다 — 징집 365일이 0년으로 사라져 9년 동거가 10년이 됐다(N-12).
 * 날짜를 아직 넣지 않은 사유 행(빈 문자열)은 세지 않는다 — ⑧이 막는다.
 *
 * @param reasons undefined = 사유별 입력을 쓰지 않음 → excludedYearsLegacy(옛 수동 연수)를 뺀다
 */
export function calcCohabitYears(
  cohabitStartDate: string,
  deathDate: string,
  birthDate: string | undefined,
  reasons: CohabitReason[] | undefined,
  excludedYearsLegacy: number,
): CohabitYearsResult {
  const excludesMinority = deathDate >= "2016-01-01" && !!birthDate;
  const count = (adultDate: string) =>
    countCohabitYears(cohabitStartDate, deathDate, adultDate, reasons, excludedYearsLegacy);
  const result = count(excludesMinority ? civilAdultDate(birthDate) : "");
  return excludesMinority && !result.meetsRequirement && count(birthdayAtAge(birthDate, 19)).meetsRequirement
    ? { ...result, failsOnlyByFormerAdultAge: true }
    : result;
}

function countCohabitYears(
  cohabitStartDate: string,
  deathDate: string,
  /** 성년일 — 미성년 기간을 빼지 않으면 빈 문자열 */
  adultDate: string,
  reasons: CohabitReason[] | undefined,
  excludedYearsLegacy: number,
): CohabitYearsResult {
  const adultStart = adultDate > cohabitStartDate ? adultDate : cohabitStartDate;
  // 끝 칸은 「다시 함께 산 날」 — 상속개시일(이후)이면 당일까지 떨어져 산 것이라 당일도 센다
  const untilDeath = (endDate: string) => endDate >= deathDate;
  const clamp = (r: CohabitReason, from: string) => {
    const start = r.startDate > from ? r.startDate : from;
    const end = untilDeath(r.endDate) ? deathDate : r.endDate;
    return { start, end, days: Math.max(0, daysBetween(start, end) + (untilDeath(r.endDate) ? 1 : 0)) };
  };
  const dated = (reasons ?? []).filter((r) => r.startDate && r.endDate);

  // 단절 — 마지막으로 끝난 인정되지 않는 기간
  const breakEnds = dated
    .filter((r) => cohabitReasonEffect(r) === "not_recognized")
    .map((r) => clamp(r, adultStart))
    .filter((iv) => iv.days > 0)
    .map((iv) => iv.end)
    .sort();
  const restartDate = breakEnds.at(-1);
  const countFrom = restartDate ?? adultStart;

  const reasonBreakdown: CohabitReasonBreakdown[] = dated.map((r) => {
    const effect = cohabitReasonEffect(r);
    const iv = clamp(r, effect === "not_recognized" ? adultStart : countFrom);
    return {
      type: r.type,
      inputStartDate: r.startDate,
      inputEndDate: r.endDate,
      clampedStartDate: iv.start,
      clampedEndDate: iv.end,
      clampedDays: iv.days,
      effect,
    };
  });
  const absences = mergeIntervals(
    reasonBreakdown
      .filter((b) => b.effect === "excluded" && b.clampedDays > 0)
      .map((b) => ({ start: b.clampedStartDate, end: untilDeath(b.inputEndDate) ? dayAfter(deathDate) : b.clampedEndDate })),
  );

  // 상속개시일 당일까지 센다(사용자 결정 2027-01-02) — `togetherEnd`는 그 다음 날(배타 끝)
  const togetherEnd = addDays(new Date(deathDate), 1);
  /** `from`부터 배타 끝 `to` 전날까지 (민법 §160②③) */
  const since = (from: Date, to: Date = togetherEnd) => {
    const total = from < to ? completedMonthsInclusive(from, subDays(to, 1)) : 0;
    return { years: Math.floor(total / 12), months: total % 12 };
  };
  const raw = since(new Date(countFrom));
  const usedLegacyFallback = reasons === undefined && excludedYearsLegacy > 0;
  // 옛 수동 연수는 소수(1.5년)일 수 있어 개월로 뺀다
  const legacyMonths = Math.max(0, raw.years * 12 + raw.months - Math.ceil(excludedYearsLegacy * 12));
  const absentDays = absences.reduce((sum, iv) => sum + daysBetween(iv.start, iv.end), 0);
  const trailing = absences.find((iv) => iv.end > deathDate);
  const lastDayTogether = trailing ? new Date(trailing.start) : togetherEnd;
  const togetherDays = differenceInCalendarDays(togetherEnd, new Date(countFrom)) - absentDays;
  const effective = usedLegacyFallback
    ? { years: Math.floor(legacyMonths / 12), months: legacyMonths % 12 }
    : since(subDays(lastDayTogether, togetherDays), lastDayTogether);

  return {
    rawYears: raw.years,
    rawMonths: raw.months,
    minorYearsDeducted:
      adultStart > cohabitStartDate ? differenceInYears(new Date(adultStart), new Date(cohabitStartDate)) : 0,
    effectiveYears: effective.years,
    effectiveMonths: effective.months,
    meetsRequirement: effective.years >= 10,
    reasonBreakdown,
    reasonExcludedDays: absentDays,
    reasonExcludedYears: usedLegacyFallback ? excludedYearsLegacy : 0,
    restartDate,
    hasReconstructionLeaseNote: reasonBreakdown.some((b) => b.effect === "included" && b.clampedDays > 0),
    usedLegacyFallback,
  };
}

// ============================================================
// G4: §23의2① 주택부수토지 면적한도 차감
// ============================================================

/** 현행 지역별 배율 (소득세 시행령 §154⑦). 상속개시일에 적용되는 값은 `ancillaryLandRatio`로 읽는다. */
export const ANCILLARY_LAND_RATIO: Record<AncillaryLandRegion, number> = {
  metro_residential_commercial_industrial: 3, // §154⑦1호가
  metro_green: 5,                             // §154⑦1호나
  non_metro: 5,                               // §154⑦1호다
  other: 10,                                  // §154⑦2호
};

/**
 * 수도권 주거·상업·공업지역 3배(§154⑦1호가)의 시행일 — 대통령령 제30395호 부칙 제1조 3호.
 * 그 전 시행령은 도시지역 5배 · 그 밖 10배 두 갈래다.
 */
export const ANCILLARY_LAND_METRO_3X_FROM = "2022-01-01";

/** 상속개시일에 적용되는 배율 — 엔진·화면 미리보기 공용. 상속개시일이 없으면 현행 표 */
export function ancillaryLandRatio(region: AncillaryLandRegion, deathDate?: string): number {
  if (region === "metro_residential_commercial_industrial" && deathDate && deathDate < ANCILLARY_LAND_METRO_3X_FROM) {
    return 5;
  }
  return ANCILLARY_LAND_RATIO[region];
}

/**
 * 주택 평가액 중 부수토지 몫 — 토지·건물 기준시가 비율로 나눈다. 배율 초과분을 주택 평가액과 같은 기준으로 빼기 위한 값이다.
 *   시가 8억(토지 기준시가 3억·건물 1억)에서 개별공시지가 3억만 토지로 보면 초과분이 절반으로 줄었다(N-46).
 *   근거: 상증령 §49③ 단서 → 부가령 §64①1호(기준시가 비례 · 감정가액이 있으면 그 비율), 개별주택가격은 서면4팀-685의 방식.
 *   동거주택공제에 이 방식을 직접 쓴 규정·회신은 찾지 못했다 — 결과에 「확인 필요」를 적는다.
 */
export function cohabitLandValue(housePrice: number, landStdPrice: number, buildingStdPrice: number): number {
  return safeMultiplyThenDivide(housePrice, landStdPrice, landStdPrice + buildingStdPrice);
}

/**
 * §23의2① 주택부수토지 면적한도 초과분 차감 계산.
 *
 * 법령 근거:
 *   §23의2①: "소득세법 §89①3호에 따른 주택부수토지의 가액을 포함" — 주택(건물)가액은 전액 포함,
 *            한도 초과 '주택부수토지'만 상속주택가액에서 제외.
 *   소득세 시행령 §154⑦: 건물 정착 면적 × 지역별 배율 이내의 토지만 주택부수토지로 인정.
 *
 * 전제 (inheritance-cohabit-ancillary-land.plan.md):
 *   단독주택 개별주택가격(cohabitHouseStdPrice)은 건물+토지 일체 평가이므로, 초과분은
 *   '부수토지 가액(ancillaryLandStdPrice)'에서만 비례 차감하고 건물분은 보존해야 한다.
 *
 * 정밀 연산 (건물분 보존):
 *   limitReductionAmount = floor(ancillaryLandStdPrice × excessArea / ancillaryLandArea)  ← 초과 토지분만
 *   adjustedHousePrice   = cohabitHouseStdPrice − limitReductionAmount
 *   = 건물 + 부수토지 × (한도면적 / 전체면적)  (건물 전액 보존)
 *
 * 미입력 안전 처리 (자동 안분 fallback 금지 정책):
 *   ancillaryLandArea·buildingFootprintArea·ancillaryLandRegion·ancillaryLandStdPrice 중
 *   하나라도 미입력 시 차감 없음 반환.
 *
 * @param buildingFootprintArea 건물 정착 면적 (㎡)
 * @param ancillaryLandArea 부수토지 실제 면적 (㎡)
 * @param region 지역 구분
 * @param cohabitHouseStdPrice 상속주택가액 (건물+토지 결합 평가액, 원)
 * @param ancillaryLandStdPrice 위 평가액 중 부수토지 몫 (원, `cohabitLandValue`) — 초과분 차감의 기준가액
 * @param deathDate 상속개시일 — 배율 시행일 판정(`ancillaryLandRatio`)
 */
export function applyAncillaryLandLimit(
  buildingFootprintArea: number | undefined,
  ancillaryLandArea: number | undefined,
  region: AncillaryLandRegion | undefined,
  cohabitHouseStdPrice: number,
  ancillaryLandStdPrice: number | undefined,
  deathDate?: string,
): {
  adjustedHousePrice: number;
  limitArea: number;
  excessArea: number;
  excessRatio: number;
  limitReductionAmount: number;
} {
  // 4필드 중 하나라도 미입력 시 차감 없음 (전부 또는 전무)
  if (
    ancillaryLandArea === undefined ||
    buildingFootprintArea === undefined ||
    region === undefined ||
    ancillaryLandStdPrice === undefined
  ) {
    return {
      adjustedHousePrice: cohabitHouseStdPrice,
      limitArea: 0,
      excessArea: 0,
      excessRatio: 0,
      limitReductionAmount: 0,
    };
  }

  const ratio = ancillaryLandRatio(region, deathDate);
  const limitArea = buildingFootprintArea * ratio;
  const excessArea = Math.max(0, ancillaryLandArea - limitArea);

  if (excessArea === 0 || ancillaryLandArea === 0) {
    return {
      adjustedHousePrice: cohabitHouseStdPrice,
      limitArea,
      excessArea: 0,
      excessRatio: 0,
      limitReductionAmount: 0,
    };
  }

  // 초과 토지분 가액만 차감(건물분 보존): floor(부수토지공시가격 × 초과면적 / 전체부수토지면적)
  // 곱셈 먼저, floor (Math.round 금지). 방어: 토지분이 결합가를 넘지 않도록 clamp.
  const excessLandValue = Math.floor(
    (ancillaryLandStdPrice * excessArea) / ancillaryLandArea,
  );
  const limitReductionAmount = Math.min(excessLandValue, cohabitHouseStdPrice);
  const adjustedHousePrice = Math.max(0, cohabitHouseStdPrice - limitReductionAmount);
  const excessRatio = excessArea / ancillaryLandArea;

  return {
    adjustedHousePrice,
    limitArea,
    excessArea,
    excessRatio,
    limitReductionAmount,
  };
}
