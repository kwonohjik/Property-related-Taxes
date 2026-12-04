/**
 * 증여재산공제 — 증여일에 따라 달라지는 **화면 문구** (⑤ 전용, 순수 함수).
 *
 * 금액·연령·호 구성은 전부 엔진 단일 소스(`resolveGiftDeductionRule`·`civilAdultAge`)에서 읽는다.
 * 증여일이 비었거나 입력 중이면 엔진 규칙을 부르지 않는다(`resolveGiftDeductionRule`은 던진다).
 */
import { isMarriageBirthEraDate } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { civilAdultAge } from "@/lib/tax-engine/civil-adult-age";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function hasGiftDate(giftDate: string | undefined): giftDate is string {
  return ISO_DATE.test(giftDate ?? "");
}

/** 증여일이 입력돼 있고 §53의2 시행(2024.1.1.) 전인가 — 증여일 공란은 false */
export function isBeforeMarriageBirthEra(giftDate: string | undefined): boolean {
  return hasGiftDate(giftDate) && !isMarriageBirthEraDate(giftDate);
}

/** 공제 한도 표기 — 6억 · 5천만 · 1,500만 */
export function formatDeductionLimit(amount: number): string {
  if (amount % 100_000_000 === 0) return `${amount / 100_000_000}억`;
  if (amount % 10_000_000 === 0) return `${amount / 10_000_000}천만`;
  return `${(amount / 10_000).toLocaleString("ko-KR")}만`;
}

/** 직계존속 증여의 §53 공제 안내 — 성년·미성년 한도와 성년 연령은 증여일 기준 */
export function linealAscendantDeductionText(giftDate: string | undefined): string {
  if (!hasGiftDate(giftDate)) {
    return "§53 직계존속 공제는 증여일과 수증자의 성년 여부에 따라 정해집니다.";
  }
  const { limits } = resolveGiftDeductionRule(giftDate);
  return (
    `§53 직계존속 공제(증여일 기준): 성년 ${formatDeductionLimit(limits.lineal_ascendant_adult)} 원 / ` +
    `미성년(만 ${civilAdultAge(giftDate)}세 미만) ${formatDeductionLimit(limits.lineal_ascendant_minor)} 원.`
  );
}

/** 직계존속·직계비속이 다른 호가 된 날부터 10년 — 이 날 전의 증여만 2013년 이전 회차를 합산기간에 담는다 */
const CLAUSE_STRADDLE_UNTIL = "2024-01-01";

/**
 * 「10년 내 기사용 공제」 — 2014.1.1.을 걸치는 호 구성 안내 (Q-1: 금번 증여일의 호 구성으로 센다).
 * 직계존속·직계비속 증여가 아니거나, 합산기간이 2013년 이전에 닿지 않으면 undefined.
 */
export function priorUsedClauseHint(
  giftDate: string | undefined,
  relation: DonorRelation,
): string | undefined {
  const ascendant = relation === "lineal_ascendant_adult" || relation === "lineal_ascendant_minor";
  if (!hasGiftDate(giftDate) || (!ascendant && relation !== "lineal_descendant")) return undefined;
  if (resolveGiftDeductionRule(giftDate).linealMerged) {
    return "2013.12.31. 이전 증여는 직계존속과 직계비속이 같은 호입니다. 직계존속·직계비속 어느 쪽에게서 받은 증여의 공제든 함께 입력하세요.";
  }
  if (giftDate >= CLAUSE_STRADDLE_UNTIL) return undefined;
  const [same, other] = ascendant ? ["직계존속", "직계비속"] : ["직계비속", "직계존속"];
  return `직계존속과 직계비속은 2014.1.1.부터 다른 호입니다. 이번 증여는 ${same}에게서 받은 증여의 공제만 입력하고, 2013.12.31. 이전에 ${other}에게서 받은 공제는 넣지 않습니다.`;
}

/** 부담부증여 — 「직계비속」 선택의 뜻을 다시 확인해야 하는 양도일 구간 (Q-5) */
const BURDENED_RECHECK_FROM = "2014-01-01";
const BURDENED_RECHECK_UNTIL = "2016-01-01";

/**
 * 부담부증여의 「직계비속」은 **증여자**가 직계비속(자녀→부모)이다. 2014.1.1.~2015.12.31. 양도는
 * 직계비속 3천만 · 직계존속 5천만(미성년 2천만)으로 갈려, 저장된 선택을 다시 확인하게 한다.
 */
export function burdenedDescendantRecheckNotice(
  relation: string | undefined,
  transferDate: string | undefined,
): string | undefined {
  if (relation !== "lineal_descendant" || !hasGiftDate(transferDate)) return undefined;
  if (transferDate < BURDENED_RECHECK_FROM || transferDate >= BURDENED_RECHECK_UNTIL) return undefined;
  const { limits } = resolveGiftDeductionRule(transferDate);
  return (
    "「직계비속」은 증여자가 직계비속인 경우(자녀→부모 증여)입니다. 부모가 자녀에게 증여했다면 「직계존속」을 선택하세요. " +
    `이 양도일의 공제는 직계비속 ${formatDeductionLimit(limits.lineal_descendant)} 원, ` +
    `직계존속 ${formatDeductionLimit(limits.lineal_ascendant_adult)} 원(미성년 ${formatDeductionLimit(limits.lineal_ascendant_minor)} 원)으로 다릅니다.`
  );
}
