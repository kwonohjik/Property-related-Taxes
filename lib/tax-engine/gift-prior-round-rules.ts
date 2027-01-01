/**
 * 증여세 사전증여 회차 규칙 — 동일인 그룹·§47② 합산기간·회차별 1천만원 판정·재산세과-602 회차별 순세액.
 * `gift-prior-aggregation.ts`에서 분리(파일 크기 정책, 2026-12-27) — 그쪽이 공개 함수를 같은 이름으로 다시 내보낸다.
 */
import { isBefore, parseISO, subYears } from "./utc-date";
import { DEFAULT_INHERITANCE_GIFT_BRACKETS } from "./inheritance-gift-common";
import { calcInheritanceGiftTax } from "./inheritance-gift-common";
import { safeMultiplyThenDivide } from "./tax-utils";
import { GIFT } from "./legal-codes";
import { EXEMPTION } from "./legal-codes";
import type { GiftDonorRelation, DonorGroup, PriorGift } from "./types/inheritance-gift.types";
import type { EstateItem } from "./types/inheritance-gift.types";
import type { RoundNetTax } from "./types/gift-prior-aggregation.types";

export type { RoundNetTax } from "./types/gift-prior-aggregation.types";

// ============================================================
// 그룹 매핑
// ============================================================

export function getDonorGroup(donor: GiftDonorRelation): DonorGroup {
  switch (donor) {
    case "father":
    case "mother":
      return "A";
    case "grandparent":
      return "B";
    case "spouse":
      return "C";
    case "lineal_descendant":
      return "D";
    case "sibling":
      return "E";
    case "other_relative":
      return "F";
    case "other":
      return "G";
  }
}

export function isSameDonorGroup(
  a: GiftDonorRelation,
  b: GiftDonorRelation,
): boolean {
  return getDonorGroup(a) === getDonorGroup(b);
}

// ============================================================
// §47② 「동일인」 — 관계 그룹이 같아도 다른 사람일 수 있다
// ============================================================

/**
 * «이번 증여자와 같은 사람인가»를 묻는 그룹 — 한 관계 값에 부부가 아닌 두 사람이 섞인다
 * (친·외조부모, 자녀 여럿, 형제자매 여럿, 친족·타인).
 * 부·모(A)와 배우자(C)는 묻지 않는다: 이혼 뒤의 합산 회차는 직전 ⑦ 안분(§58) 근거를 확인하기 전까지
 * 분리하지 않는다 (docs/00-pm/gift-same-donor-aggregation.plan.md §3.2).
 */
const SAME_DONOR_ASKED_GROUPS: ReadonlySet<DonorGroup> = new Set<DonorGroup>(["B", "D", "E", "F", "G"]);

/** 관계만으로는 사람을 구별할 수 없는 증여자인가 — «다른 사람»이라는 답을 받는 그룹 */
export function canBeDifferentPerson(donor: GiftDonorRelation): boolean {
  return SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(donor));
}

type SameDonorRow = Pick<PriorGift, "donor" | "sameDonorAsCurrent" | "donorDeceasedDate" | "specialTreatmentType">;

/** 묻는 그룹에서 «다른 사람»이라고 답한 회차인가 */
export function isAnsweredDifferentDonor(p: Pick<PriorGift, "donor" | "sameDonorAsCurrent">): boolean {
  return p.sameDonorAsCurrent === false && !!p.donor && SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(p.donor));
}

/** §47② 합산 대상 증여자인가 — 같은 관계 그룹이고 «다른 사람»이라고 답하지 않았다 */
export function isAggregationDonor(
  p: Pick<PriorGift, "donor" | "sameDonorAsCurrent">,
  currentDonor: GiftDonorRelation,
): boolean {
  return !!p.donor && isSameDonorGroup(p.donor, currentDonor) && !isAnsweredDifferentDonor(p);
}

/**
 * 금번 증여일 전에 사망했고 부부 합산이 없는 그룹(직계비속·형제자매·친족·타인)의 증여자 —
 * 살아서 이번 증여를 한 사람일 수 없다. 직계존속은 그 배우자가 이번 증여자일 수 있다.
 */
export function isDeceasedOtherPerson(p: SameDonorRow, giftDate: string): boolean {
  if (!p.donor || !p.donorDeceasedDate || p.donorDeceasedDate >= giftDate) return false;
  const group = getDonorGroup(p.donor);
  return group !== "A" && group !== "B" && group !== "C";
}

/** «같은 사람인가» 답이 필요한 회차인가 — ⑤·⑧·⑫ 공용 */
export function needsSameDonorAnswer(
  p: SameDonorRow,
  currentDonor: GiftDonorRelation,
  giftDate: string,
): boolean {
  if (!p.donor || p.specialTreatmentType) return false;
  if (!isSameDonorGroup(p.donor, currentDonor)) return false;
  return SAME_DONOR_ASKED_GROUPS.has(getDonorGroup(p.donor)) && !isDeceasedOtherPerson(p, giftDate);
}

/**
 * 조특법 §71 합산 배제 — §47② 합산 가액. 감면농지 회차(farmlandReductionApplied)이고 과세부분(㉯)이 설정되면
 * giftAmount(전액) 대신 ㉯(farmlandTaxablePortion)로 합산 (감면부분 ㉮ 제외).
 *   항 번호는 금번 증여일 시행본 기준 — 2022.12.31.까지 ⑥, 2023.1.1.부터 ⑦ (`farmlandAggregationExclusionLawRef`).
 * 미설정/비감면이면 giftAmount 전액 (2차 = 재재산-1454 불변). 예규 재산세과-2450·법규재산-2314.
 */
/** 조특법 §71 합산 배제 항 — 금번 증여일 시행본 (2022.12.31.까지 ⑥ · 2023.1.1.부터 ⑦). */
export function farmlandAggregationExclusionLawRef(giftDate: string): string {
  return giftDate < "2023-01-01"
    ? GIFT.FARMLAND_AGGREGATION_EXCLUSION_PRE_2023
    : GIFT.FARMLAND_AGGREGATION_EXCLUSION;
}

/** 조특법 §71 상속세 과세가액 가산 제외 항 — 상속개시일 시행본 (2022.12.31.까지 ⑤ · 2023.1.1.부터 ⑥). */
export function farmlandInheritanceExclusionLawRef(deathDate: string): string {
  return deathDate < "2023-01-01"
    ? EXEMPTION.FARMLAND_INHERITANCE_EXCLUSION_PRE_2023
    : EXEMPTION.FARMLAND_INHERITANCE_EXCLUSION;
}

export function priorAggregatedValue(p: PriorGift): number {
  return p.farmlandReductionApplied && p.farmlandTaxablePortion != null
    ? p.farmlandTaxablePortion
    : p.giftAmount;
}

type FarmlandItem = Pick<EstateItem, "category" | "isFarmlandGiftReduction">;

/** 이번 증여(또는 그 이력의 증여) 재산에 조특법 §71 감면 농지가 있는가 — `deriveFarmlandReduction`의 대상 자산 술어 */
export function hasReducedFarmlandItem(items: unknown): boolean {
  return (
    Array.isArray(items) &&
    (items as FarmlandItem[]).some((i) => i?.category === "real_estate_land" && !!i.isFarmlandGiftReduction)
  );
}

type CurrentRoundRow = Pick<PriorGift, "giftDate" | "farmlandTaxablePortion"> &
  Partial<
    Pick<
      PriorGift,
      | "donor"
      | "specialTreatmentType"
      | "giftAmount"
      | "giftTaxBase"
      | "computedTax"
      | "farmlandReductionApplied"
      | "farmlandReductionAmount"
      | "roundMarriageBirthDeduction"
      | "wasGenerationSkip"
      | "additionalGenerationSkipSurcharge"
      | "roundOtherUsedDeduction"
      | "doneeWasMinorAtGift"
    >
  >;

/** 회차 산출세액 ⑦ = 세율(⑤) */
export const roundTax = (taxBase: number) => calcInheritanceGiftTax(taxBase, DEFAULT_INHERITANCE_GIFT_BRACKETS);

/** 직계존속에게서 받은 증여의 §53 한도 — 2014.1.1. 전 3천만(미성년 1,500만) · 이후 5천만(2천만)(`resolveGiftDeductionRule`과 같은 값) */
const ascendantLimit = (giftDate: string, minor: boolean) =>
  giftDate < "2014-01-01" ? (minor ? 15_000_000 : 30_000_000) : minor ? 20_000_000 : 50_000_000;

const ASCENDANT_DONORS: ReadonlySet<GiftDonorRelation | undefined> = new Set<GiftDonorRelation>(["father", "mother", "grandparent"]);

/** 직계존속의 일반 증여 행인가 — 수증자가 그때 미성년이었는지(§53 2호 단서)에 따라 한도가 갈리는 행 */
export function isAscendantGiftRow(g: Pick<CurrentRoundRow, "donor" | "specialTreatmentType">): boolean {
  return ASCENDANT_DONORS.has(g.donor) && g.specialTreatmentType === undefined;
}

/** 「그 증여 때 수증자가 미성년」으로 표시한 행 가운데 가장 늦은 증여일 */
export function latestMinorGiftDate(rows: readonly Pick<PriorGift, "giftDate" | "doneeWasMinorAtGift">[]): string | undefined {
  return rows.reduce<string | undefined>(
    (last, g) => (g.doneeWasMinorAtGift === true && g.giftDate && (last === undefined || g.giftDate > last) ? g.giftDate : last),
    undefined,
  );
}

/** 어느 증여 때 미성년이었으면 같은 날과 그 전 증여 때도 미성년이다 — 표시가 빠진 직계존속 행을 채운다 */
export function withEarlierMinorRows<T extends CurrentRoundRow>(priorGifts: readonly T[]): T[] {
  const last = latestMinorGiftDate(priorGifts.filter(isAscendantGiftRow));
  return priorGifts.map((g) =>
    last !== undefined && g.giftDate <= last && g.doneeWasMinorAtGift !== true && isAscendantGiftRow(g) ? { ...g, doneeWasMinorAtGift: true } : g,
  );
}

/**
 * §71 감면 농지 회차의 증여재산공제를 다 쓴 값 — 직계비속의 §53 한도(`minor` — 그때 만 18세 미성년이면 미성년 한도)에서 그 회차에 합산되지 않은 직계존속 증여가 이미 쓴 공제를
 * 뺀 금액 + 그 회차 혼인·출산 공제. ⑤가 감면분을 빼기 전(신고서) 값이면 가액 합 − ⑤가 이 값과 꼭 같다. 범위가 아니라 일치로 보는 것은
 * 앞 증여 행이 빠졌거나(차이가 줄어든다) 감면분을 이미 뺀 ⑤(차이가 감면분만큼 늘어난다)를 감면 전 값으로 읽지 않기 위해서다.
 * 공제를 일부만 쓴 회차는 일치하지 않아 직접 입력으로 남는다.
 * @param otherUsed `usedDeductionBeforeRound` — 증여재산공제는 먼저 받은 증여부터 차례로 쓴다(상증법 §53 · 상증령 §46①1호 · 재삼46014-3310)
 */
export function farmlandRoundDeduction(giftDate: string, marriageBirth: number, otherUsed = 0, minor = false): number {
  return Math.max(0, ascendantLimit(giftDate, minor) - otherUsed) + Math.min(marriageBirth, 100_000_000);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
type UsedDeductionRow = Pick<CurrentRoundRow, "giftDate" | "donor" | "specialTreatmentType" | "giftAmount" | "giftTaxBase" | "farmlandReductionApplied" | "farmlandTaxablePortion" | "roundMarriageBirthDeduction" | "roundOtherUsedDeduction" | "doneeWasMinorAtGift">;

/** 그 증여일의 행에 「그 증여 때 수증자가 미성년」 표시가 있는가 */
const isMinorOn = (rows: readonly Pick<PriorGift, "giftDate" | "doneeWasMinorAtGift">[], date: string) =>
  rows.some((g) => g.giftDate === date && g.doneeWasMinorAtGift === true);

/** 감면 농지 회차(`roundDate`) 전 10년 안의, 그 회차에 합산되지 않은 직계존속 일반 증여(조부모 · 그 회차 전에 사망한 부·모) */
export function otherAscendantRowsBefore<T extends UsedDeductionRow>(priorGifts: readonly T[], roundRows: readonly T[], roundDate: string): T[] {
  const round = parseISO(roundDate);
  return priorGifts.filter(
    (g) =>
      (g.donor === "father" || g.donor === "mother" || g.donor === "grandparent") &&
      g.specialTreatmentType === undefined &&
      (g.giftAmount ?? 0) > 0 &&
      ISO_DATE.test(g.giftDate) &&
      g.giftDate < roundDate &&
      isWithinSec47Window(g.giftDate, round) &&
      !roundRows.includes(g),
  );
}

/**
 * 감면 농지 회차 전 10년 안에, 그 회차에 합산되지 않은 직계존속 증여가 이미 쓴 증여재산공제(혼인·출산 제외). 감면 농지 행의
 * 「그 회차 전에 이미 쓴 증여재산공제」가 있으면 그 값이다. 없으면 그 증여 행의 가액 − ⑤로 구한다 — 같은 증여자의 앞 회차를 합산한 ⑤인지
 * 따로 과세된 ⑤인지에 따라 값이 둘 이상이거나 ⑤가 비었으면 알 수 없다(undefined — ⑧·⑫가 묻는다, 추정 금지).
 */
export function usedDeductionBeforeRound<T extends UsedDeductionRow>(
  priorGifts: readonly T[],
  roundRows: readonly T[],
  roundDate: string,
): number | undefined {
  const entered = roundRows
    .filter((g) => g.giftDate === roundDate && g.farmlandReductionApplied === true && g.roundOtherUsedDeduction !== undefined)
    .map((g) => g.roundOtherUsedDeduction!);
  if (entered.length > 0) return entered.every((v) => v === entered[0]) ? entered[0] : undefined;
  let totals = [0];
  for (const { values } of usedDeductionsByDate(priorGifts, otherAscendantRowsBefore(priorGifts, roundRows, roundDate), roundDate)) {
    if (values === undefined) return undefined;
    totals = [...new Set(totals.flatMap((t) => values.map((v) => t + v)))];
  }
  const known = totals.filter((v) => v <= ascendantLimit(roundDate, isMinorOn(roundRows, roundDate)));
  return known.length === 1 ? known[0] : undefined;
}

/** 한 증여일의 직계존속 증여가 쓴 공제(`usedDeductionsByDate`) */
export interface UsedDeductionOnDate {
  /** 가능한 값 — 알 수 없으면 undefined, 맞는 값이 없으면 빈 배열 */
  values: number[] | undefined;
  /** 그 날까지의 감면 농지 회차 가운데 ⑤가 감면분을 뺀 값인지 모르는 회차가 있다 */
  reducedUnknown: boolean;
}

/**
 * 직계존속 증여 `others`가 쓴 증여재산공제(혼인·출산 제외)로 가능한 값 — 증여일·증여자 쪽(조부모 / 부·모)마다 하나, 그 행의 가액 − ⑤.
 * ⑤가 비었거나 같은 날 일부 행만 `others`에 들면 undefined(알 수 없음), 맞는 값이 없으면 빈 배열. 감면 농지 회차의 ⑤가 감면분을 뺀 값이면
 * 감면분을 되돌려 비교한다 — 그대로 비교하면 감면분이 쓴 공제로 잡힌다(`farmlandRoundValue`로 가리고, 모르면 둘 다 가능한 값으로 본다).
 * @param before 이 날 전의 행만 본다
 */
export function usedDeductionsByDate<T extends UsedDeductionRow>(
  priorGifts: readonly T[],
  others: readonly T[],
  before: string,
): UsedDeductionOnDate[] {
  const result: UsedDeductionOnDate[] = [];
  for (const grandparents of [true, false]) {
    // 같은 증여자 쪽 앞 회차 전부(감면 농지 회차에 합산된 행 · 10년이 지난 행 포함) — ⑤가 누적액이면 바로 앞 ⑤를 뺀다
    const chain = priorGifts.filter(
      (g) =>
        (grandparents ? g.donor === "grandparent" : g.donor === "father" || g.donor === "mother") &&
        g.specialTreatmentType === undefined &&
        ISO_DATE.test(g.giftDate) &&
        g.giftDate < before,
    );
    /** 바로 앞 회차 ⑤로 가능한 값 — 감면분이 든 값(raw)과 그 안의 감면분(reduced) */
    let previous: { raw: number; reduced: number }[] = [{ raw: 0, reduced: 0 }];
    let reducedUnknown = false;
    for (const date of [...new Set(chain.map((g) => g.giftDate))].sort()) {
      const rows = chain.filter((g) => g.giftDate === date);
      const first = rows[0].giftTaxBase;
      const base: number | undefined = rows.every((g) => g.giftTaxBase === first) ? first : undefined;
      const ownReduced = rows
        .filter((g) => g.farmlandReductionApplied === true)
        .reduce((s, g) => s + Math.max(0, (g.giftAmount ?? 0) - (g.farmlandTaxablePortion ?? g.giftAmount ?? 0)), 0);
      // 일반 증여 회차의 ⑤에는 앞 감면 농지의 감면분이 들어 있지 않다(조특법 §71⑦)
      const withReduced = ownReduced > 0 ? taxBaseMayIncludeReduced(priorGifts, date, grandparents ? "grandparent" : "father") : [false];
      reducedUnknown ||= withReduced.length > 1;
      const chained = [{ raw: 0, reduced: 0 }, ...previous];
      const possible =
        base === undefined
          ? []
          : withReduced.flatMap((included) =>
              chained.map((p) => {
                const reduced = ownReduced + p.reduced;
                return { raw: included ? base : base + reduced, reduced, previousRaw: p.raw };
              }),
            );
      const counted = rows.filter((g) => others.includes(g));
      if (counted.length > 0) {
        // 같은 날 일부만 해당하면 공제를 나눌 수 없다
        const known = base !== undefined && counted.length === rows.length;
        const amount = rows.reduce((s, g) => s + (g.giftAmount ?? 0), 0);
        const marriageBirth = rows.reduce((s, g) => s + (g.roundMarriageBirthDeduction ?? 0), 0);
        const values = possible
          .map((p) => amount - marriageBirth + p.previousRaw - p.raw)
          .filter((v) => v >= 0 && v <= ascendantLimit(date, isMinorOn(rows, date)))
          // 한도가 오른 뒤의 회차는 앞 증여 몫까지 더 공제받는다 — 그 행이 쓴 공제는 그 행 가액까지다
          .map((v) => Math.min(v, amount));
        result.push({ values: known ? [...new Set(values)] : undefined, reducedUnknown });
      }
      previous = [...new Map(possible.map((p) => [`${p.raw}|${p.reduced}`, { raw: p.raw, reduced: p.reduced }])).values()];
    }
  }
  return result;
}

/** 감면 농지 회차 ⑤에 감면분이 들어 있는가로 가능한 답 — 확인되면 하나, 모르면 둘(`farmlandRoundValue`) */
function taxBaseMayIncludeReduced(priorGifts: readonly UsedDeductionRow[], roundDate: string, donor: GiftDonorRelation): boolean[] {
  const value = farmlandRoundValue(priorGifts as readonly PriorGift[], roundDate, roundDate, donor);
  if (value?.state === "excluded") return [false];
  if (value?.state === "includes_reduced" && !value.assumedIncludesReduced) return [true];
  if (!value || value.ambiguous || value.mayIncludeReduced === value.mayBeExcluded) return [true, false];
  return [value.mayIncludeReduced];
}

/** §71 영농자녀 증여 — 부·모 회차만 감면분을 자동으로 뺀다(세대생략 할증 회차는 감면 비율의 분모가 달라 제외) */
function isParentRoundRow(g: Pick<CurrentRoundRow, "donor" | "wasGenerationSkip" | "additionalGenerationSkipSurcharge">): boolean {
  return (g.donor === "father" || g.donor === "mother") && !g.wasGenerationSkip && !((g.additionalGenerationSkipSurcharge ?? 0) > 0);
}

/**
 * 감면 농지 단독 회차의 과세부분 ㉯가 비어 있으면 감면세액 비율로 채운다 — 감면받은 가액 = 가액 × 감면세액 ÷ 산출세액
 * (이력 불러오기 `readFarmlandReduction`과 같은 산식 · 사전-2024-법규재산-0291). ⑤·⑦이 감면분을 빼기 전(신고서) 값일 때만:
 * ⑦ = 세율(⑤)이고 가액 − ⑤가 `farmlandRoundDeduction`과 같다. 앞 회차를 합산한 회차는 ⑦이 농지분 산출세액이 아니라 채우지 않는다.
 * 다른 직계존속 증여가 쓴 공제를 알 수 없으면 표시만 남긴다(`farmlandPortionNeedsUsedDeduction` — ⑧·⑫가 묻는다).
 */
function withFarmlandTaxablePortion<T extends CurrentRoundRow>(row: T, rows: readonly T[]): T {
  const { donor, giftAmount = 0, giftTaxBase = 0, computedTax = 0, farmlandReductionAmount: reduction = 0 } = row;
  if (row.farmlandTaxablePortion !== undefined || !row.farmlandReductionApplied) return row;
  if (!donor || !isParentRoundRow(row) || row.specialTreatmentType !== undefined) return row;
  if (giftAmount <= 0 || reduction <= 0 || reduction > computedTax || computedTax !== roundTax(giftTaxBase)) return row;
  const date = parseISO(row.giftDate);
  const alone = !rows.some(
    (o) =>
      o !== row &&
      !!o.donor &&
      o.specialTreatmentType === undefined &&
      getDonorGroup(o.donor) === getDonorGroup(donor) &&
      o.giftDate <= row.giftDate &&
      isWithinSec47Window(o.giftDate, date),
  );
  if (!alone) return row;
  const marriageBirth = row.roundMarriageBirthDeduction ?? 0;
  const minor = row.doneeWasMinorAtGift === true;
  const used = usedDeductionBeforeRound(rows, [row], row.giftDate);
  if (used === undefined)
    return couldIncludeReducedValue(row.giftDate, marriageBirth, giftAmount - giftTaxBase, minor) ? { ...row, farmlandPortionNeedsUsedDeduction: true } : row;
  if (giftAmount - giftTaxBase !== farmlandRoundDeduction(row.giftDate, marriageBirth, used, minor)) return row;
  return { ...row, farmlandTaxablePortion: giftAmount - safeMultiplyThenDivide(giftAmount, reduction, computedTax) };
}

/**
 * 이번 증여가 감면 농지이면 앞 감면 농지는 가액 전액을 합산한다(재재산-1454 · 법규재산-2314 「1차·2차 농지가액을 각각 가산」) —
 * 앞 행의 과세부분 ㉯를 쓰지 않는다. §47② 합산기간이 지난 행은 그대로 둔다: 그 행은 직전 회차(그때의 증여) 판정에만 쓰이고,
 * 직전 회차가 일반 증여였으면 ㉯가 있어야 그 회차에 합산되지 않았음을 알 수 있다.
 * 감면 표시는 남긴다(§71 5년 한도 누계·농지 회차 판정). ⑧·⑫·엔진·결과 표시가 같이 쓴다.
 * 이번 증여가 감면 농지가 아니면 비어 있는 ㉯를 채운다(`withFarmlandTaxablePortion`).
 * 「그 증여 때 수증자가 미성년」 표시는 그 전 증여에도 채운다(`withEarlierMinorRows`).
 */
export function priorRowsForCurrentRound<T extends CurrentRoundRow>(
  rows: readonly T[],
  currentItems: unknown,
  giftDate: string,
): T[] {
  const priorGifts = withEarlierMinorRows(rows);
  if (!hasReducedFarmlandItem(currentItems)) return priorGifts.map((p) => withFarmlandTaxablePortion(p, priorGifts));
  const current = parseISO(giftDate);
  return priorGifts.map((p) =>
    p.farmlandTaxablePortion !== undefined && isWithinSec47Window(p.giftDate, current)
      ? { ...p, farmlandTaxablePortion: undefined, pastRoundTaxablePortion: p.farmlandTaxablePortion }
      : p,
  );
}

/** 감면 농지 회차의 §58 기준값 — 감면분을 뺀 ⑤·⑦ */
export interface FarmlandRoundCreditBasis {
  giftDate: string;
  /** 합산에서 빠지는 감면분 가액 Σ(가액 − ㉯) */
  excludedValue: number;
  giftTaxBase: number;
  computedTax: number;
}

/**
 * 가장 최근 합산 회차가 §71 감면 농지 회차면 그 회차 ⑤·⑦에서 감면분을 뺀다(조특법 §71⑦ 합산 배제 · §58). 그 회차의
 * 증여재산공제는 전부 과세부분에서 뺀 것으로 본다(사용자 결정 2026-12-30 · 직접 해석은 찾지 못함 — 확인 필요).
 * ⑤′ = ⑤ − 감면분(음수면 0 — 감면분이 ⑤보다 크면 남은 ㉯는 공제 안이라 그 회차 산출세액이 없다고 본다, 사용자 결정 2027-01-01),
 * ⑦′ = 세율(⑤′). ⑤가 감면분을 빼기 전 값(`farmlandRoundDeduction` 일치)일 때만 뺀다. 다음이면
 * undefined(값을 그대로 두고 ⑧·⑫가 판정한다): 부·모가 아닌 행·세대생략 회차 · 같은 날 행의 ⑤·⑦이 다름 · ⑦ ≠ 세율(⑤) ·
 * 전액 감면 행(㉯ 0)에 혼인·출산 공제(그 공제는 다시 빼지 않는다).
 */
export function farmlandRoundCreditBasis(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): FarmlandRoundCreditBasis | undefined {
  const value = farmlandRoundValue(priorGifts, roundDate, giftDate, currentDonor);
  if (value?.state !== "includes_reduced") return undefined;
  const base = Math.max(0, value.giftTaxBase - value.excludedValue);
  return { giftDate: roundDate, excludedValue: value.excludedValue, giftTaxBase: base, computedTax: roundTax(base) };
}

/** 가액 합 − ⑤(`gap`)가 쓴 공제(0~한도)에 따라 감면분을 빼기 전 값일 수 있는가 */
const couldIncludeReducedValue = (giftDate: string, marriageBirth: number, gap: number, minor: boolean) =>
  gap >= farmlandRoundDeduction(giftDate, marriageBirth, ascendantLimit(giftDate, minor), minor) && gap <= farmlandRoundDeduction(giftDate, marriageBirth, 0, minor);

export interface FarmlandRoundValue {
  giftTaxBase: number;
  excludedValue: number;
  /**
   * includes_reduced: ⑤에 감면분이 들어 있다 · excluded: 감면분을 뺀 ⑤다 · needs_used_deduction: 다른 직계존속 증여가 쓴 공제를 알 수 없어
   * 가릴 수 없다 · unmatched: 어느 쪽과도 맞지 않는다
   */
  state: "includes_reduced" | "excluded" | "needs_used_deduction" | "unmatched";
  /** 쓴 공제를 0~한도 어디로 보느냐에 따라 감면분이 든 값일 수도(mayIncludeReduced), 뺀 값일 수도 있다(mayBeExcluded) — 둘 다면 ambiguous */
  ambiguous: boolean;
  mayIncludeReduced: boolean;
  mayBeExcluded: boolean;
  /**
   * 감면분이 든 값으로 봤지만, 행에 없는 직계존속 증여가 그 회차 전에 감면분만큼 공제를 더 썼으면 이미 뺀 값이다 — 쓴 공제를 직접 적지
   * 않았을 때만. ⑧·⑫가 물을 근거(설명되지 않는 「10년 내 기사용 공제」)가 없으면 결과에 알린다.
   */
  assumedIncludesReduced: boolean;
}

/**
 * §71 감면 농지 회차의 가액·공제 — 행 집합(`aggregatedRoundRows`)과 쓴 공제(`usedDeductionBeforeRound`)를 여기서만 구한다.
 * 감면분 제외(`farmlandRoundValue`) · ⑧·⑫ 판정(`mixedFarmlandRoundTaxBaseIssue`)이 같은 값을 쓴다.
 */
export function farmlandRoundFacts(priorGifts: readonly PriorGift[], roundDate: string, giftDate: string, currentDonor: GiftDonorRelation) {
  const rows = aggregatedRoundRows(priorGifts, roundDate, giftDate, currentDonor);
  const giftTaxBase = rows.find((g) => g.giftDate === roundDate)?.giftTaxBase ?? 0;
  const grossSum = rows.reduce((s, g) => s + g.giftAmount, 0);
  const marriageBirth = rows.reduce((s, g) => s + (g.roundMarriageBirthDeduction ?? 0), 0);
  const used = usedDeductionBeforeRound(priorGifts, rows, roundDate);
  const minor = isMinorOn(rows, roundDate);
  return {
    rows,
    /** 그 회차 때 수증자가 미성년 */
    minor,
    giftTaxBase,
    /** 합산에서 빠지는 감면분 가액 Σ(가액 − ㉯) */
    excludedValue: grossSum - rows.reduce((s, g) => s + priorAggregatedValue(g), 0),
    marriageBirth,
    /** 가액 합 − ⑤ */
    gap: grossSum - giftTaxBase,
    used,
    /** 쓴 공제를 「그 회차 전에 이미 쓴 증여재산공제」 칸에 적었는가 */
    usedEntered: rows.some((g) => g.giftDate === roundDate && g.farmlandReductionApplied === true && g.roundOtherUsedDeduction !== undefined),
    /** 그 회차에 합산되지 않은 직계존속 증여 행(그 회차 전 10년 안) */
    otherRows: otherAscendantRowsBefore(priorGifts, rows, roundDate),
    /** 그 회차 공제(`farmlandRoundDeduction`) — 쓴 공제를 모르면 undefined */
    deduction: used === undefined ? undefined : farmlandRoundDeduction(roundDate, marriageBirth, used, minor),
  };
}

/** §71 감면 농지 회차의 ⑤가 감면분을 뺀 값인지 — 판정할 수 없는 회차(`farmlandRoundCreditBasis` 주석)면 undefined */
export function farmlandRoundValue(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): FarmlandRoundValue | undefined {
  const facts = farmlandRoundFacts(priorGifts, roundDate, giftDate, currentDonor);
  const { rows, giftTaxBase, excludedValue, marriageBirth, gap, deduction, minor } = facts;
  const latestRows = rows.filter((g) => g.giftDate === roundDate);
  if (!latestRows.some(isReducedFarmlandRow) || !rows.every(isParentRoundRow)) return undefined;
  if (rows.some((g) => g.farmlandTaxablePortion === 0 && (g.roundMarriageBirthDeduction ?? 0) > 0)) return undefined;
  const { computedTax = 0 } = latestRows[0];
  if (latestRows.some((g) => (g.giftTaxBase ?? 0) !== giftTaxBase || (g.computedTax ?? 0) !== computedTax)) return undefined;
  if (computedTax !== roundTax(giftTaxBase)) return undefined;
  const mayIncludeReduced = couldIncludeReducedValue(roundDate, marriageBirth, gap, minor);
  // 감면분을 뺀 ⑤면 가액 합 − ⑤가 적어도 감면분 + 혼인·출산 공제다
  const mayBeExcluded = gap - excludedValue >= Math.min(marriageBirth, 100_000_000);
  // 감면분을 뺀 값일 수 없고 공제 한도를 다 쓴 값과 꼭 같으면 쓴 공제와 관계없이 감면분이 든 값이다
  if (!mayBeExcluded && gap === farmlandRoundDeduction(roundDate, marriageBirth, 0, minor)) {
    return { giftTaxBase, excludedValue, state: "includes_reduced", ambiguous: false, mayIncludeReduced, mayBeExcluded, assumedIncludesReduced: false };
  }
  const state =
    deduction === undefined
      ? mayIncludeReduced
        ? "needs_used_deduction"
        : "unmatched"
      : gap === deduction
        ? "includes_reduced"
        : gap === deduction + excludedValue
          ? "excluded"
          : "unmatched";
  const ambiguous = mayIncludeReduced && mayBeExcluded;
  return {
    giftTaxBase,
    excludedValue,
    state,
    ambiguous,
    mayIncludeReduced,
    mayBeExcluded,
    assumedIncludesReduced: state === "includes_reduced" && ambiguous && !facts.usedEntered,
  };
}

/** ⑤에서 공제 말고 더 빠졌을 수 있는 감정평가수수료의 어림 상한(상증령 §46의2 · §20의3 한도 500만원 · 1천만원 가운데 큰 쪽) — 판정 여유로만 쓴다 */
const APPRAISAL_FEE_MARGIN = 10_000_000;

/**
 * 감면 농지 회차의 ⑤가 감면분을 뺀 값으로 확인되는가. 쓴 공제까지 맞으면(`excluded`) 그렇고, 꼭 맞지 않아도 가액 합 − ⑤가 「감면분 + 그 회차
 * 공제」 이상이거나 「공제 한도 + 감정평가수수료」보다 크면(감면분이 든 값일 수 없다) 그렇다. 감면분을 뺀 나머지가 앞 회차까지 받은 공제에
 * 못 미치면 감정평가수수료가 빠진 신고서 값이다.
 */
export function farmlandBaseIsExcluded(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  const value = farmlandRoundValue(priorGifts, roundDate, giftDate, currentDonor);
  if (value?.state !== "unmatched") return value?.state === "excluded";
  const { rows, gap, excludedValue, marriageBirth, deduction, minor } = farmlandRoundFacts(priorGifts, roundDate, giftDate, currentDonor);
  const earlier = [...new Set(rows.map((g) => g.giftDate).filter((d) => d < roundDate))].map((d) => {
    const before = farmlandRoundFacts(priorGifts, d, giftDate, currentDonor);
    return before.gap - before.excludedValue;
  });
  const own = gap - excludedValue;
  if (own < marriageBirth || own + APPRAISAL_FEE_MARGIN < Math.max(0, ...earlier)) return false;
  return (deduction !== undefined && own >= deduction) || gap > farmlandRoundDeduction(roundDate, marriageBirth, 0, minor) + APPRAISAL_FEE_MARGIN;
}

// ============================================================
// §47② 합산기간
// ============================================================

/** 합산기간 5년 → 10년 연장의 적용 기준일 — 이 날 전 증여분은 종전 5년 */
export const TEN_YEAR_PERIOD_FROM = "1999-01-01";

/**
 * 사전증여가 `ref`(증여일) 기준 §47② 합산기간 안에 있는가. 경계일 당일 포함.
 * 1999.1.1. 전 증여분은 5년, 이후 증여분은 10년 (상증법 법률 제5582호 부칙 ④ — §47②·§53① 합산기간).
 */
export function isWithinSec47Window(priorGiftDate: string, ref: Date): boolean {
  const years = priorGiftDate < TEN_YEAR_PERIOD_FROM ? 5 : 10;
  return !isBefore(parseISO(priorGiftDate), subYears(ref, years));
}

/** R-6 탈락 회차 후보·그 회차 합산 회차 공통 필터 — 특례 행·합산 대상 아닌 증여자·금번 전 사망한 타인 제외 */
export function isDropoutCandidateDonor(g: PriorGift, giftDate: string, currentDonor: GiftDonorRelation): boolean {
  return g.specialTreatmentType === undefined && isAggregationDonor(g, currentDonor) && !isDeceasedOtherPerson(g, giftDate);
}

/** 조특법 §71 감면 농지 회차 가운데 과세부분 ㉯가 가액보다 작은 것(전액 감면 ㉯ 0 포함) */
export function isReducedFarmlandRow(g: Pick<PriorGift, "farmlandReductionApplied" | "farmlandTaxablePortion" | "giftAmount">): boolean {
  return g.farmlandReductionApplied === true && g.farmlandTaxablePortion != null && g.farmlandTaxablePortion < g.giftAmount;
}

/**
 * 그 날 회차에 함께 들었는데 그 뒤(이번 증여일 전) 증여자가 사망해 §47② 합산에서 빠지는 행. 특례·합산 대상 아닌 증여자·
 * 사망한 타인은 제외. 일반 증여 회차면 §71 전액 감면 농지(㉯ 0)는 그 ⑦에 합산되지 않았다.
 */
export function sameDateDeceasedPriors(
  priorGifts: readonly PriorGift[],
  date: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const farmlandRound = isFarmlandRoundOn(priorGifts, date, giftDate, currentDonor);
  return roundRowsOn(priorGifts, date, giftDate, currentDonor).filter(
    (g) =>
      g.donorDeceasedDate !== undefined &&
      g.donorDeceasedDate >= date &&
      g.donorDeceasedDate < giftDate &&
      !(!farmlandRound && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0),
  );
}

/**
 * 그 증여일의 회차가 조특법 §71 감면 농지 회차인가(같은 날 행 중 하나라도). 농지 회차가 앞 감면 농지를 합산할 때는 농지가액
 * 전액을 더한다(법규재산-2314 「1차 증여분 농지가액을 합산하여 과세」 · 재재산-1454 ㉡ A+B) — 일반 증여 회차와 다르다.
 */
export function isFarmlandRoundOn(
  priorGifts: readonly PriorGift[],
  date: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  return priorGifts.some(
    (g) => g.giftDate === date && g.farmlandReductionApplied === true && isDropoutCandidateDonor(g, giftDate, currentDonor),
  );
}

/**
 * 그 회차(`roundDate`)의 §47② 1천만 임계를 입력 행만으로 판정 — 「…증여재산가액을 합친 금액이 1천만원 이상인 경우에는 그 가액을 … 가산한다」.
 * 금번 회차 임계(`aggregatePriorGiftsForGift` — 앞선 증여만 합친다)와 같은 해석: 그 회차 합산기간 안·그 날보다 이전의 후보 행(그 회차 전에
 * 사망한 증여자 행 제외 — 재산-58) 가액 합. 가액은 그 회차가 일반 증여 회차면 §71 과세부분 ㉯, 농지 회차면 전액(`droppedRoundAggregatedSum`
 * 규칙). 입력 행 합이 1천만 이상이면 합산했다(입력 행은 실제 증여다). 미만이면 빠진 행·같은 날 다른 행 때문에 실제로는 합산했을 수 있어
 * 입력 행만으로 정할 수 없다(2026-12-22 반박 검토 — 빠진 더 이른 증여가 탈락 회차를 조용히 지웠다).
 */
export function roundEnteredEarlierMeetsThreshold(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  return roundEnteredEarlierSum(priorGifts, roundDate, giftDate, currentDonor) >= GIFT.AGGREGATION_THRESHOLD;
}

/** 그 회차 합산기간 안·그 날보다 이전에 입력한 후보 행의 합산 가액 합 — 위 임계 판정의 합계 */
function roundEnteredEarlierSum(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): number {
  const round = parseISO(roundDate);
  const farmlandRound = isFarmlandRoundOn(priorGifts, roundDate, giftDate, currentDonor);
  return priorGifts
    .filter(
      (g) =>
        isDropoutCandidateDonor(g, giftDate, currentDonor) &&
        !(g.donorDeceasedDate !== undefined && g.donorDeceasedDate < roundDate) &&
        g.giftDate < roundDate &&
        isWithinSec47Window(g.giftDate, round),
    )
    .reduce((s, g) => s + (farmlandRound ? g.giftAmount : priorAggregatedValue(g)), 0);
}

/**
 * 그 회차 행(같은 날 후보 행 — 특례 행·합산 대상 아닌 증여자·금번 전 사망한 타인 제외). 「그 회차 증여세 과세가액」 판정·⑧·⑫ 요구·
 * 칸 노출이 같은 행 집합을 쓴다(2026-12-22 반박 검토 — 같은 날 특례·다른 증여자 행까지 값을 요구하면 막다른 길).
 */
export function roundRowsOn(priorGifts: readonly PriorGift[], roundDate: string, giftDate: string, currentDonor: GiftDonorRelation): PriorGift[] {
  return priorGifts.filter((g) => g.giftDate === roundDate && isDropoutCandidateDonor(g, giftDate, currentDonor));
}

/**
 * 그 회차가 앞선 증여를 실제로 합산했는가(R-6 뺄셈·사망 안분·겹친 합산의 전제). 입력 행 합이 1천만 이상이면 합산했다. 미만이면
 * 그 회차 「그 회차 증여세 과세가액」(같은 날 행이 같은 값일 때 — 앞 회차 가산액 포함)이 근거다: 과세가액 > 그 회차 행 가액 합이면 앞 증여를
 * 가산했다. 과세가액이 없거나 같은 날 행끼리 다르면 종전대로 합산한 것으로 본다 — ⑧·⑫가 과세가액을 요구한다(`roundThresholdValueDate` ·
 * 추정 금지. §71 감면 농지 회차에는 요구하지 않지만, 이력에서 온 값이 있으면 쓴다). 2026-12-22 별건 ⑤(조부 증여로 §53 한도가 소진된 소액 회차 ⑦을 빼던 결함).
 */
export function roundAggregatedEarlier(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  if (roundEnteredEarlierMeetsThreshold(priorGifts, roundDate, giftDate, currentDonor)) return true;
  const rows = roundRowsOn(priorGifts, roundDate, giftDate, currentDonor);
  const value = agreedRoundTaxableValue(rows);
  if (value === undefined) return true;
  return value > rows.reduce((s, g) => s + g.giftAmount, 0);
}

/**
 * 「그 회차 증여세 과세가액」 — 값이 있는 같은 날 행끼리 다르면 쓰지 않는다(행 순서로 판정이 갈린다). 값이 세액에 닿는 회차는
 * ⑧·⑫가 같은 값을 요구하지만(`roundTaxableValueProblem`), 만료 회차만 남아 칸이 숨은 회차에는 예전 값이 남아 있을 수 있다.
 */
function agreedRoundTaxableValue(rows: readonly PriorGift[]): number | undefined {
  const values = new Set(rows.flatMap((g) => (g.roundGiftTaxableValue === undefined ? [] : [g.roundGiftTaxableValue])));
  return values.size === 1 ? [...values][0] : undefined;
}

/**
 * 그 회차가 앞 증여를 합산했다고 **확인된** 경우 — 입력 합 1천만원 이상, 또는 「그 회차 증여세 과세가액」으로 확인. 그 회차 ⑦을
 * 가액 비율로 나눌 때 더 이른 행을 넣는 기준이다(`roundAggregatedEarlier`의 「값이 없으면 합산」 가정은 비율에 쓰지 않는다).
 */
export function roundAggregatedEarlierConfirmed(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  return (
    roundEnteredEarlierMeetsThreshold(priorGifts, roundDate, giftDate, currentDonor) ||
    (agreedRoundTaxableValue(roundRowsOn(priorGifts, roundDate, giftDate, currentDonor)) !== undefined &&
      roundAggregatedEarlier(priorGifts, roundDate, giftDate, currentDonor))
  );
}

/**
 * 합산 여부 판정에 쓰는 「그 회차 증여세 과세가액」을 쓸 수 없는 사유 — 없으면 undefined.
 *   missing: 비었거나 같은 날 행끼리 다르다.
 *   below_own: 그 회차 행 가액 합보다 작다 — 과세가액은 그 회차 증여재산가액(채무를 뺀 금액)을 포함하므로 작을 수 없다.
 *   base_includes_earlier: 과세가액은 앞 증여를 뺀 값인데 ⑤는 앞 증여를 더한 값이다(⑤ = 과세가액 + 앞 증여 가액 합) — 그대로 두면 앞 회차
 *     세액이 두 번 공제된다. 금액이 꼭 맞을 때만 본다(⑤가 더 큰 것은 증여자 대납 가산으로도 생긴다).
 */
export function roundTaxableValueProblem(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): "missing" | "below_own" | "base_includes_earlier" | undefined {
  const rows = roundRowsOn(priorGifts, roundDate, giftDate, currentDonor);
  const value = rows[0]?.roundGiftTaxableValue;
  if (value === undefined || rows.some((g) => g.roundGiftTaxableValue !== value)) return "missing";
  if (value < rows.reduce((s, g) => s + g.giftAmount, 0)) return "below_own";
  const earlierSum = roundEnteredEarlierSum(priorGifts, roundDate, giftDate, currentDonor);
  return earlierSum > 0 && rows[0].giftTaxBase === value + earlierSum ? "base_includes_earlier" : undefined;
}

/**
 * 재산세과-602(2011.12.20.) 「각 가산되는 증여재산가액에 대한 산출세액(가산되는 재산이 있는 경우 이를 합한 가액에 대한 산출세액)에서
 * 같은 조 규정에 따른 납부세액공제를 한 후의 세액의 합계액」 — 합산 회차(증여일별)마다 ⑦ − 그 회차 납부세액공제(증여일 오름차순).
 * 부과제척기간 만료 회차(§58① 단서 — 그 증여세는 공제하지 아니함)는 합계에 넣지 않는다(같은 날 표시 불일치는 `giftPriorTimeBarredIssue`).
 * ⑦은 그 날 첫 행(엔진 직전 회차 ⑦과 같은 규칙), 납부세액공제는 그 날 행 모두에 같은 값이어야 하고 ⑦ 이하여야 한다 — 아니면 undefined.
 */
export function roundNetTaxesFor602(
  rounds602: readonly PriorGift[],
): RoundNetTax[] | undefined {
  const dates = [...new Set(rounds602.map((g) => g.giftDate))].sort();
  const rounds: RoundNetTax[] = [];
  for (const date of dates) {
    const rows = rounds602.filter((g) => g.giftDate === date);
    const credit = rows[0].roundPriorTaxCredit;
    const computedTax = rows[0].computedTax ?? 0;
    if (credit === undefined || credit > computedTax || rows.some((g) => g.roundPriorTaxCredit !== credit)) return undefined;
    rounds.push({ giftDate: date, computedTax, priorTaxCredit: credit });
  }
  return rounds;
}

/**
 * 그 회차(그 증여일) 합산에 들었을 수 있는 입력 행 — 그 회차 합산기간 안·그 날 이전의 후보 증여자 행. 그 회차 전에 사망한 증여자 행(재산-58 —
 * 그 회차 합산에서 이미 빠짐)과, 그 회차가 일반 증여 회차면 §71 전액 감면 농지(㉯ 0 — §71⑥ 합산 배제, `collectDroppedSubPriors`와 같은
 * 규칙)는 뺀다. 앞선 증여 합계가 1천만원 미만인지는 보지 않는다.
 */
export function roundCandidateRows(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const round = parseISO(roundDate);
  const skipFullyReducedFarmland = !isFarmlandRoundOn(priorGifts, roundDate, giftDate, currentDonor);
  return priorGifts.filter(
    (g) =>
      isDropoutCandidateDonor(g, giftDate, currentDonor) &&
      !(g.donorDeceasedDate !== undefined && g.donorDeceasedDate < roundDate) &&
      !(skipFullyReducedFarmland && g.farmlandReductionApplied === true && g.farmlandTaxablePortion === 0) &&
      g.giftDate <= roundDate &&
      isWithinSec47Window(g.giftDate, round),
  );
}

/**
 * 그 회차 ⑤·⑦에 실제로 합산된 행 — 그 날 행(전액 감면 농지·그 뒤 사망한 증여자 포함)과, 그 회차가 앞선 증여를 합산했다고 확인될 때만
 * 더 이른 행. 회차 금액을 행 가액으로 나누거나 맞춰 볼 때는 이 집합만 쓴다.
 */
export function aggregatedRoundRows(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorGift[] {
  const aggregatedEarlier = roundAggregatedEarlierConfirmed(priorGifts, roundDate, giftDate, currentDonor);
  return roundCandidateRows(priorGifts, roundDate, giftDate, currentDonor).filter((g) => g.giftDate === roundDate || aggregatedEarlier);
}
