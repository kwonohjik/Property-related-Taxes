/**
 * 증여세 사전증여 행의 「그 회차 혼인·출산 공제액」(`PriorGift.roundMarriageBirthDeduction`) 공용 술어 — ⑧·⑫·⑤ 단일 소스.
 *
 * 별지 제10호서식 부표 3 ⑨(10년 이내 이미 공제받은 금액)은 이번 증여재산공제 ⑯ = ⑨ + ⑭에 다시 들어간다.
 * 엔진은 합산 대상 앞 회차의 칸 값을 합쳐 다시 빼므로, 합산 대상 행의 공란은 조용히 0으로 읽힌다 → ⑧·⑫가 차단한다(0은 통과).
 * 행의 칸이 표시되는 조건과 필수 조건을 한 곳에 둬 화면·⑧·⑫가 갈리지 않게 한다.
 */
import { isAggregationDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { isMarriageBirthEligibleRelation } from "@/lib/tax-engine/deductions/gift-deductions";
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** §53의2③ 혼인·출산 공제 통산 한도 */
export const ROUND_MARRIAGE_BIRTH_LIMIT = 100_000_000;

type RoundRow = Pick<
  PriorGift,
  | "giftDate"
  | "donor"
  | "specialTreatmentType"
  | "sameDonorAsCurrent"
  | "donorDeceasedDate"
  | "farmlandReductionApplied"
  | "farmlandTaxablePortion"
  | "roundMarriageBirthDeduction"
>;

/** 증여자가 직계존속(부·모·조부모)인가 — §53의2는 「직계존속으로부터」 받은 증여에만 있다 */
export function isAscendantGiftDonor(donor: GiftDonorRelation | "" | undefined): boolean {
  return !!donor && isMarriageBirthEligibleRelation(deriveDonorRelation(donor, false));
}

/**
 * 이 행에 칸을 둘 수 있는가 — 증여일 2024.1.1. 이후 · 일반 행(특례 아님) · 증여자 직계존속.
 * 명의신탁 일반 스트림(이번 증여)은 호출처가 따로 거른다(이번 증여에서 공제가 없다).
 */
export function roundMarriageBirthApplicableRow(
  p: Pick<RoundRow, "giftDate" | "donor" | "specialTreatmentType">,
): boolean {
  return (
    ISO_DATE.test(p.giftDate) &&
    isMarriageBirthEraDate(p.giftDate) &&
    p.specialTreatmentType === undefined &&
    isAscendantGiftDonor(p.donor)
  );
}

/**
 * 편집기 onChange(증여일·증여자·특례 구분)가 칸을 쓸 수 없게 만든 행인가 — 칸이 화면에서 사라지므로 같은 onChange에서 값을 비운다.
 * 증여일이 아직 다 입력되지 않았거나(ISO 아님) 증여자를 고르기 전이면 판단하지 않는다(타이핑 중 값을 지우지 않는다).
 */
export function roundMarriageBirthShouldClear(
  p: Pick<RoundRow, "giftDate" | "donor" | "specialTreatmentType" | "roundMarriageBirthDeduction">,
): boolean {
  if (p.roundMarriageBirthDeduction === undefined) return false;
  if (p.specialTreatmentType !== undefined) return true;
  if (ISO_DATE.test(p.giftDate) && !isMarriageBirthEraDate(p.giftDate)) return true;
  return !!p.donor && !isAscendantGiftDonor(p.donor);
}

/**
 * 이 행의 칸이 필수인가(공란 차단·0 통과) — 이번 증여의 §47② 합산 대상이면서 칸을 둘 수 있는 행.
 * 이번 증여가 2024.1.1. 이후이고 증여자가 직계존속이며 명의신탁 일반 스트림이 아닐 때만 엔진이 재차감을 읽는다.
 */
export function roundMarriageBirthRequired(
  p: RoundRow,
  currentDonor: GiftDonorRelation | "" | undefined,
  giftDate: string,
  nomineeGeneralStream: boolean,
): boolean {
  if (nomineeGeneralStream || !currentDonor || !ISO_DATE.test(giftDate)) return false;
  if (!isMarriageBirthEraDate(giftDate) || !isAscendantGiftDonor(currentDonor)) return false;
  if (!roundMarriageBirthApplicableRow(p) || !isAggregationDonor(p, currentDonor)) return false;
  if (p.giftDate > giftDate) return false;
  if (!isWithinSec47Window(p.giftDate, parseISO(giftDate))) return false;
  // 이번 증여일 전에 증여자가 사망한 회차는 합산에서 빠진다(재산-58)
  return !(p.donorDeceasedDate && p.donorDeceasedDate < giftDate);
}

export const ROUND_MARRIAGE_BIRTH_MISSING_MESSAGE =
  "그 회차에서 공제받은 혼인·출산 증여재산공제액을 입력하세요. 없었다면 0을 입력합니다 (상증법 §53의2③ · 별지 제10호서식 부표 3 ⑨).";

/** §53①2호 직계존속 증여재산공제 최대(성년 5천만원) */
const ASCENDANT_DEDUCTION_LIMIT = 50_000_000;

/**
 * 칸 값이 0보다 큰데 그 값을 쓸 수 없는 행이면 문구, 아니면 undefined. 증여자가 비어 있으면 증여자 누락이 먼저 막으므로 묻지 않는다.
 * §71 일부 감면 농지 회차는 ㉯가 그 회차 공제 이상이면 통과(공제는 전부 과세부분), 아니면 막는다. 전액 감면 행(㉯ 0)은 합산에서 빠지고, 이번 증여가 감면
 * 농지면(`currentHasReducedFarmland`) 전액 합산하므로 막지 않는다. 통산 1억 한도(아래 누계 규칙)에는 그대로 든다.
 */
export function roundMarriageBirthRowIssue(p: RoundRow, currentHasReducedFarmland = false): string | undefined {
  if (!((p.roundMarriageBirthDeduction ?? 0) > 0)) return undefined;
  if (p.specialTreatmentType !== undefined) {
    return `조특법 특례(창업자금·가업승계) 회차에는 혼인·출산 증여재산공제가 없습니다. 입력한 혼인·출산 공제액을 지워 주세요 (${GIFT.MARRIAGE_DEDUCTION}).`;
  }
  if (ISO_DATE.test(p.giftDate) && !isMarriageBirthEraDate(p.giftDate)) {
    return `2024.1.1. 전 증여에는 혼인·출산 증여재산공제가 없습니다 (${GIFT.MARRIAGE_BIRTH_ERA_ADDENDA}). 입력한 혼인·출산 공제액을 지워 주세요.`;
  }
  if (p.donor && !isAscendantGiftDonor(p.donor)) {
    return `혼인·출산 증여재산공제는 직계존속(부·모·조부모)으로부터 받은 증여에만 있습니다 (${GIFT.MARRIAGE_DEDUCTION}). 입력한 혼인·출산 공제액을 지워 주세요.`;
  }
  // 일부 감면이면 그 회차 공제는 전부 과세부분에서 뺀 것으로 보고 다시 뺀다. ㉯가 공제보다 작을 수 있으면 나눌 수 없다
  if (
    p.farmlandReductionApplied &&
    !currentHasReducedFarmland &&
    p.farmlandTaxablePortion !== 0 &&
    !((p.farmlandTaxablePortion ?? 0) >= (p.roundMarriageBirthDeduction ?? 0) + ASCENDANT_DEDUCTION_LIMIT)
  ) {
    return (
      "조특법 §71 감면 농지 회차의 과세부분 ㉯가 비어 있거나 그 회차 공제(혼인·출산 + 5천만원)보다 작으면, 혼인·출산 공제를 이번 증여에서 다시 뺄 몫을 나눌 근거가 없습니다. " +
      "이 조합은 계산을 지원하지 않습니다(확인 필요). 실제로 공제받은 혼인·출산 공제액은 0으로 바꾸지 마세요."
    );
  }
  return undefined;
}

/**
 * 3단계 누계 규칙 — 칸을 입력한 2024.1.1. 이후 일반 행의 합(S) 대비 「이미 공제받은 혼인·출산 공제액(평생 누계)」.
 *   - S가 1억원을 넘으면 통산 한도(§53의2③) 위반이다.
 *   - 이번 증여에서 혼인·출산 공제를 받으려는데(요청 > 0) 누계가 S보다 작으면, 누계는 앞 회차 합보다 작을 수 없다.
 * 다른 증여자·10년 밖 회차도 S에 든다 — §53의2③은 기간 제한 없이 수증자 기준 통산이다.
 * @param requested 이번 증여의 혼인공제 + 출산공제 입력 합 (공란 0)
 * @param cumulativeUsed 「이미 공제받은 혼인·출산 공제액」 (공란 0)
 * @param currentEligible 이번 증여가 2024.1.1. 이후 직계존속 증여이고 명의신탁 일반 스트림이 아닌가 — 아니면 요청 규칙은 건너뛴다
 */
export function roundMarriageBirthCumulativeIssue(
  priorGifts: readonly RoundRow[],
  requested: number,
  cumulativeUsed: number,
  currentEligible: boolean,
): string | undefined {
  const sum = priorGifts
    .filter((p) => roundMarriageBirthApplicableRow(p))
    .reduce((s, p) => s + Math.max(0, p.roundMarriageBirthDeduction ?? 0), 0);
  if (sum > ROUND_MARRIAGE_BIRTH_LIMIT) {
    return `사전증여 행의 그 회차 혼인·출산 공제액 합계 ${sum.toLocaleString("ko-KR")}원이 통산 한도 1억원을 넘습니다 (${GIFT.MARRIAGE_CUMULATIVE_LIMIT}). 각 회차 입력값을 확인하세요.`;
  }
  if (currentEligible && requested > 0 && cumulativeUsed < sum) {
    return (
      `「이미 공제받은 혼인·출산 공제액」은 사전증여 행에 입력한 그 회차 혼인·출산 공제액 합계 ${sum.toLocaleString("ko-KR")}원 이상이어야 합니다. ` +
      `기간 제한 없이 이 수증자가 이미 공제받은 총액을 입력하세요 (${GIFT.MARRIAGE_CUMULATIVE_LIMIT}).`
    );
  }
  return undefined;
}
