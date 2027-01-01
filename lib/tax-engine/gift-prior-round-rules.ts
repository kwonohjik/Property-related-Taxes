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
    >
  >;

const roundTax = (taxBase: number) => calcInheritanceGiftTax(taxBase, DEFAULT_INHERITANCE_GIFT_BRACKETS);

/**
 * §71 감면 농지 회차의 증여재산공제를 다 쓴 값 — 성년 직계비속 §53 한도(2014.1.1. 전 3천만, `resolveGiftDeductionRule`과 같은 값)
 * + 그 회차 혼인·출산 공제. ⑤가 감면분을 빼기 전(신고서) 값이면 가액 합 − ⑤가 이 값과 꼭 같다. 범위가 아니라 일치로 보는 것은
 * 앞 증여 행이 빠졌거나(차이가 줄어든다) 감면분을 이미 뺀 ⑤(차이가 감면분만큼 늘어난다)를 감면 전 값으로 읽지 않기 위해서다.
 * 공제를 일부만 쓴 회차는 일치하지 않아 직접 입력으로 남는다.
 */
export function farmlandRoundDeduction(giftDate: string, marriageBirth: number): number {
  return (giftDate < "2014-01-01" ? 30_000_000 : 50_000_000) + Math.min(marriageBirth, 100_000_000);
}

/** §71 영농자녀 증여 — 부·모 회차만 감면분을 자동으로 뺀다(세대생략 할증 회차는 감면 비율의 분모가 달라 제외) */
function isParentRoundRow(g: Pick<CurrentRoundRow, "donor" | "wasGenerationSkip" | "additionalGenerationSkipSurcharge">): boolean {
  return (g.donor === "father" || g.donor === "mother") && !g.wasGenerationSkip && !((g.additionalGenerationSkipSurcharge ?? 0) > 0);
}

/**
 * 감면 농지 단독 회차의 과세부분 ㉯가 비어 있으면 감면세액 비율로 채운다 — 감면받은 가액 = 가액 × 감면세액 ÷ 산출세액
 * (이력 불러오기 `readFarmlandReduction`과 같은 산식 · 사전-2024-법규재산-0291). ⑤·⑦이 감면분을 빼기 전(신고서) 값일 때만:
 * ⑦ = 세율(⑤)이고 가액 − ⑤가 `farmlandRoundDeduction`과 같다. 앞 회차를 합산한 회차는 ⑦이 농지분 산출세액이 아니라 채우지 않는다.
 */
function withFarmlandTaxablePortion<T extends CurrentRoundRow>(row: T, rows: readonly T[]): T {
  const { donor, giftAmount = 0, giftTaxBase = 0, computedTax = 0, farmlandReductionAmount: reduction = 0 } = row;
  if (row.farmlandTaxablePortion !== undefined || !row.farmlandReductionApplied) return row;
  if (!donor || !isParentRoundRow(row) || row.specialTreatmentType !== undefined) return row;
  if (giftAmount <= 0 || reduction <= 0 || reduction > computedTax || computedTax !== roundTax(giftTaxBase)) return row;
  if (giftAmount - giftTaxBase !== farmlandRoundDeduction(row.giftDate, row.roundMarriageBirthDeduction ?? 0)) return row;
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
  return { ...row, farmlandTaxablePortion: giftAmount - safeMultiplyThenDivide(giftAmount, reduction, computedTax) };
}

/**
 * 이번 증여가 감면 농지이면 앞 감면 농지는 가액 전액을 합산한다(재재산-1454 · 법규재산-2314 「1차·2차 농지가액을 각각 가산」) —
 * 앞 행의 과세부분 ㉯를 쓰지 않는다. §47② 합산기간이 지난 행은 그대로 둔다: 그 행은 직전 회차(그때의 증여) 판정에만 쓰이고,
 * 직전 회차가 일반 증여였으면 ㉯가 있어야 그 회차에 합산되지 않았음을 알 수 있다.
 * 감면 표시는 남긴다(§71 5년 한도 누계·농지 회차 판정). ⑧·⑫·엔진·결과 표시가 같이 쓴다.
 * 이번 증여가 감면 농지가 아니면 비어 있는 ㉯를 채운다(`withFarmlandTaxablePortion`).
 */
export function priorRowsForCurrentRound<T extends CurrentRoundRow>(
  priorGifts: readonly T[],
  currentItems: unknown,
  giftDate: string,
): T[] {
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
 * @param roundRows 그 회차에 합산된 행(같은 날 전액 감면 행 포함)
 */
export function farmlandRoundCreditBasis(
  roundRows: readonly PriorGift[],
  roundDate: string,
): FarmlandRoundCreditBasis | undefined {
  const latestRows = roundRows.filter((g) => g.giftDate === roundDate);
  if (!latestRows.some(isReducedFarmlandRow) || !roundRows.every(isParentRoundRow)) return undefined;
  if (roundRows.some((g) => g.farmlandTaxablePortion === 0 && (g.roundMarriageBirthDeduction ?? 0) > 0)) return undefined;
  const { giftTaxBase = 0, computedTax = 0 } = latestRows[0];
  if (latestRows.some((g) => (g.giftTaxBase ?? 0) !== giftTaxBase || (g.computedTax ?? 0) !== computedTax)) return undefined;
  if (computedTax !== roundTax(giftTaxBase)) return undefined;
  const grossSum = roundRows.reduce((s, g) => s + g.giftAmount, 0);
  const excludedValue = grossSum - roundRows.reduce((s, g) => s + priorAggregatedValue(g), 0);
  if (excludedValue <= 0) return undefined;
  const marriageBirth = roundRows.reduce((s, g) => s + (g.roundMarriageBirthDeduction ?? 0), 0);
  if (grossSum - giftTaxBase !== farmlandRoundDeduction(roundDate, marriageBirth)) return undefined;
  const base = Math.max(0, giftTaxBase - excludedValue);
  return { giftDate: roundDate, excludedValue, giftTaxBase: base, computedTax: roundTax(base) };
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
 * 그 회차 「그 회차 증여세 과세가액」(같은 날 행 첫 값 — 앞 회차 가산액 포함)이 근거다: 과세가액 > 그 회차 행 가액 합이면 앞 증여를
 * 가산했다. 과세가액이 없거나 그 회차에 §71 감면 농지가 있으면 종전대로 합산한 것으로 본다 — ⑧·⑫가 과세가액을 요구한다
 * (`roundThresholdValueDate` · 추정 금지). 2026-12-22 별건 ⑤(조부 증여로 §53 한도가 소진된 소액 회차 ⑦을 빼던 결함).
 */
export function roundAggregatedEarlier(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
): boolean {
  if (roundEnteredEarlierMeetsThreshold(priorGifts, roundDate, giftDate, currentDonor)) return true;
  const rows = roundRowsOn(priorGifts, roundDate, giftDate, currentDonor);
  if (rows.some(isReducedFarmlandRow)) return true;
  const value = rows.find((g) => g.roundGiftTaxableValue !== undefined)?.roundGiftTaxableValue;
  if (value === undefined) return true;
  return value > rows.reduce((s, g) => s + g.giftAmount, 0);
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
    (roundRowsOn(priorGifts, roundDate, giftDate, currentDonor).some((g) => g.roundGiftTaxableValue !== undefined) &&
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
