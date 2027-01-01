/**
 * 증여세 모드 사전증여 ⑤ 합산과세표준·⑦ 산출세액 자동 채움 + 「추정이 틀릴 수 있는 회차」 ⑧ 게이트.
 *
 * 자동 채움은 그 회차 «단독 1건» · «그 증여일의 §53 한도·§55② 과세최저한» · «현행 §56 세율» 추정이다
 * (`computePriorGiftBaseTaxPrefill`).
 * 아래 회차는 실제 신고서 ⑤·⑦과 달라질 수 있어, 자동 채움 값이 그대로 남아 있으면 ⑧이 막는다
 * (사용자 결정 2026-12-04 — 추정 대신 신고서 값 입력 요구. 계획: docs/00-pm/gift-prior-round-prefill-multi-round.plan.md).
 *   1. 앞 회차 — 그 회차 증여일 전 10년 이내에 §47 같은 동일인 그룹 또는 §53 같은 호의 다른 회차가 있다
 *      (합산·공제 한도 통산으로 ⑤·⑦이 달라진다. 실측: 교재 재재산-1454 2019 회차 — 차감세액 10,000,000원 과다).
 *   2. 과거 세율 — 그 회차 증여일이 2000.1.1. 전(과거 §53 한도는 추정에 반영하므로 막지 않는다 — 사용자 결정 2026-12-04).
 *   3. 낡은 값 — 저장된 ⑤·⑦이 지금 산식의 추정과 다르다(종전 산식으로 채워 둔 이력·저장분).
 *   4. 미성년 — 직계존속 회차이고 그 증여일에 수증자가 미성년인데 값이 성년 한도 기준이다(채운 뒤에 미성년으로 바꿈).
 *
 * ⑧ 전용: `baseTaxPrefilled`는 UI 메타라 ④에서 strip된다(⑫는 볼 수 없다).
 */
import { computePriorGiftBaseTaxPrefill } from "@/lib/calc/prior-gift-auto-tax";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { priorDoneeAge } from "@/lib/calc/gift-donee-minor";
import type { DoneeAgeFacts } from "@/lib/calc/gift-donee-minor";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { isAnsweredDifferentDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { isSameDeductionClause } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { isBefore, parseISO, subYears } from "@/lib/tax-engine/utc-date";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 현행 §56(→§26) 세율표가 시행된 날 — 법률 제6048호 부칙 §1·§2(2000.1.1. 이후 증여분).
 * 그 전(MST 51687)은 최고구간이 「50억원 초과 45%」였다.
 */
const CURRENT_TAX_RATE_FROM = "2000-01-01";

/** 표시용 「2000.1.1.」 */
function dotDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}.${m}.${d}.`;
}

/** 표시용 「1,500만원」 */
function manWon(amount: number): string {
  return `${(amount / 10_000).toLocaleString("ko-KR")}만원`;
}

/**
 * 증여세 모드 ⑤·⑦ 자동 채움 patch — 금액·증여자가 바뀔 때 미터치 회차에 store commit.
 * 공제 이하 회차도 0으로 채운다(⑧은 존재만 요구 — 빈칸이면 「⑤을 입력하세요」로 막혔다).
 * 게이트 미충족(증여자·금액·증여일 없음)이면 빈 patch.
 * @param minor 그 증여 때 수증자가 미성년(`priorDoneeAge`)
 */
export function buildPriorBaseTaxPrefillPatch(next: PriorGift, minor = false): Partial<PriorGift> {
  const prefill = computePriorGiftBaseTaxPrefill(
    next.donor,
    next.giftAmount ?? 0,
    next.giftDate,
    next.roundMarriageBirthDeduction,
    minor,
  );
  if (!prefill) return {};
  return {
    giftTaxBase: prefill.giftTaxBase,
    computedTax: prefill.computedTax,
    baseTaxPrefilled: true,
  };
}

/**
 * 자동 채움 값이 그대로 남은 회차 중 추정이 틀릴 수 있는 회차면 ⑧ 메시지, 아니면 null.
 *
 * @param index 검사할 회차 (0부터)
 * @param donee 수증자 미성년 판정 재료 — 주민등록번호(그 날짜 기준 판정)와 금번 증여 미성년 여부
 */
export function prefilledPriorRoundIssue(
  priorGifts: PriorGift[],
  index: number,
  donee: DoneeAgeFacts,
): string | null {
  const g = priorGifts[index];
  if (!g?.baseTaxPrefilled || g.specialTreatmentType || !g.donor || !g.giftDate) return null;
  // 이번 증여자와 다른 사람의 회차는 합산하지 않으므로 그 ⑤·⑦을 계산에 쓰지 않는다
  if (isAnsweredDifferentDonor(g)) return null;
  const label = `사전증여 ${index + 1}`;
  const ask = "그 회차 신고서의 과세표준 ⑤·산출세액 ⑦을 입력하세요.";
  const pool = deriveDonorRelation(g.donor, false);
  const date = parseISO(g.giftDate);
  const boundary = subYears(date, 10);

  // 1. 앞 회차 (합산 또는 §53 한도 통산)
  const earlier = priorGifts
    .filter((p, j) => {
      if (j === index || p.specialTreatmentType || !p.donor || !p.giftDate) return false;
      if (p.giftDate >= g.giftDate) return false;
      if (isBefore(parseISO(p.giftDate), boundary)) return false;
      return (
        (isSameDonorGroup(p.donor, g.donor!) && !isAnsweredDifferentDonor(p)) ||
        // §53 같은 호인지는 «이 회차 증여일»의 호 구성이다 — 2014.1.1. 전에는 직계존속·직계비속이 한 호
        (pool !== "none" && isSameDeductionClause(deriveDonorRelation(p.donor, false), pool, g.giftDate))
      );
    })
    .sort((a, b) => b.giftDate.localeCompare(a.giftDate))[0];
  if (earlier) {
    return (
      `${label}: 앞 회차(${dotDate(earlier.giftDate)})와 합산되거나 공제 한도를 함께 쓰는 회차라 ` +
      `자동 채움 값(이 회차 단독 추정)과 실제 ⑤·⑦이 다를 수 있습니다. ${ask}`
    );
  }

  // 2. 현행 세율표 시행 전
  if (g.giftDate < CURRENT_TAX_RATE_FROM) {
    return (
      `${label}: ${dotDate(CURRENT_TAX_RATE_FROM)} 전 증여라 당시 세율이 현행과 달라 ` +
      `자동 채움 값과 실제 ⑤·⑦이 다를 수 있습니다. ${ask} (상증법 §56)`
    );
  }

  const minorThen = priorDoneeAge(priorGifts, index, donee)?.minor === true;
  const matches = (minor: boolean) => {
    const p = computePriorGiftBaseTaxPrefill(g.donor, g.giftAmount ?? 0, g.giftDate, g.roundMarriageBirthDeduction, minor);
    return p !== null && p.giftTaxBase === (g.giftTaxBase ?? 0) && p.computedTax === (g.computedTax ?? 0);
  };
  if (matches(minorThen)) return null;
  // 4. 직계존속 회차 당시 미성년인데 성년 한도로 채운 값
  if (minorThen && matches(false)) {
    const { limits } = resolveGiftDeductionRule(g.giftDate);
    return (
      `${label}: 그 증여일에 수증자가 미성년이라 공제 한도가 ${manWon(limits.lineal_ascendant_minor)}인데 ` +
      `자동 채움 값은 성년 한도(${manWon(limits.lineal_ascendant_adult)}) 기준입니다. 증여재산가액을 다시 입력하거나, ${ask} (상증법 §53)`
    );
  }
  // 3. 지금 산식의 추정과 다른 저장값
  return `${label}: 저장된 자동 채움 값이 증여일 기준 추정과 다릅니다. 증여재산가액을 다시 입력하거나, ${ask}`;
}

/**
 * 폼(또는 동시증여 추가 건) 전체 사전증여 중 첫 「추정이 틀릴 수 있는 자동 채움 회차」 메시지, 없으면 null.
 * 동시증여 추가 건도 같은 사전증여 편집기(자동 채움)를 쓰므로 같은 게이트를 건다.
 */
export function firstPrefilledPriorRoundIssue(form: {
  priorGifts: PriorGift[];
  giftDate?: string;
  doneeResidentNumber?: string;
  isMinorDonee: boolean;
}): string | null {
  const donee = { residentNumber: form.doneeResidentNumber, isMinorNow: resolveIsMinorDonee(form) };
  for (let i = 0; i < form.priorGifts.length; i++) {
    const issue = prefilledPriorRoundIssue(form.priorGifts, i, donee);
    if (issue) return issue;
  }
  return null;
}
