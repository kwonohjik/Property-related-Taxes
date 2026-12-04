/**
 * 증여세 모드 사전증여 ⑤ 합산과세표준·⑦ 산출세액 자동 채움 + 「추정이 틀릴 수 있는 회차」 ⑧ 게이트.
 *
 * 자동 채움은 그 회차 «단독 1건» · «그 증여일의 §53 한도» · «현행 §56 세율» 추정이다(`computePriorGiftBaseTaxPrefill`).
 * 아래 회차는 실제 신고서 ⑤·⑦과 달라질 수 있어, 자동 채움 값이 그대로 남아 있으면 ⑧이 막는다
 * (사용자 결정 2026-12-04 — 추정 대신 신고서 값 입력 요구. 계획: docs/00-pm/gift-prior-round-prefill-multi-round.plan.md).
 *   1. 앞 회차 — 그 회차 증여일 전 10년 이내에 §47 같은 동일인 그룹 또는 §53 같은 호의 다른 회차가 있다
 *      (합산·공제 한도 통산으로 ⑤·⑦이 달라진다. 실측: 교재 재재산-1454 2019 회차 — 차감세액 10,000,000원 과다).
 *   2. 과거 한도 — 그 회차 증여일이 그 §53 구분의 현행 한도 시행일 전.
 *   3. 미성년 — 직계존속 회차인데 그 증여일에 수증자가 미성년(한도 2천만원 — 자동 채움은 성년 5천만원 기준).
 *
 * ⑧ 전용: `baseTaxPrefilled`는 UI 메타라 ④에서 strip된다(⑫는 볼 수 없다).
 */
import { computePriorGiftBaseTaxPrefill } from "@/lib/calc/prior-gift-auto-tax";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { computeAutoMinor } from "@/lib/calc/gift-donee-minor";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import { isSameDonorGroup } from "@/lib/tax-engine/gift-prior-aggregation";
import { isBefore, parseISO, subYears } from "@/lib/tax-engine/utc-date";
import type { DonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 현행 §53 한도가 시행된 날 (상증법 시행본 대조, KoreanLaw):
 *   배우자 6억 — 2008.1.1.(MST 82362, 직전 3억) · 직계존속 5천만/미성년 2천만 — 2014.1.1.(MST 149360, 직전 3천만/1,500만)
 *   직계비속 5천만·기타친족 1천만 — 2016.1.1.(MST 177183, 직전 3천만·500만). 비친족(none)은 공제 없음 — 시기 무관.
 */
const CURRENT_LIMIT_SINCE: Record<DonorRelation, string | null> = {
  spouse: "2008-01-01",
  lineal_ascendant_adult: "2014-01-01",
  lineal_ascendant_minor: "2014-01-01",
  lineal_descendant: "2016-01-01",
  other_relative: "2016-01-01",
  none: null,
};

/** 표시용 「2014.1.1.」 */
function dotDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}.${m}.${d}.`;
}

/**
 * 증여세 모드 ⑤·⑦ 자동 채움 patch — 금액·증여자가 바뀔 때 미터치 회차에 store commit.
 * 공제 이하 회차도 0으로 채운다(⑧은 존재만 요구 — 빈칸이면 「⑤을 입력하세요」로 막혔다).
 * 게이트 미충족(증여자·금액·증여일 없음)이면 빈 patch.
 */
export function buildPriorBaseTaxPrefillPatch(next: PriorGift): Partial<PriorGift> {
  const prefill = computePriorGiftBaseTaxPrefill(next.donor, next.giftAmount ?? 0, next.giftDate);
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
  donee: { residentNumber?: string; isMinorNow: boolean },
): string | null {
  const g = priorGifts[index];
  if (!g?.baseTaxPrefilled || g.specialTreatmentType || !g.donor || !g.giftDate) return null;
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
        isSameDonorGroup(p.donor, g.donor!) ||
        (pool !== "none" && deriveDonorRelation(p.donor, false) === pool)
      );
    })
    .sort((a, b) => b.giftDate.localeCompare(a.giftDate))[0];
  if (earlier) {
    return (
      `${label}: 앞 회차(${dotDate(earlier.giftDate)})와 합산되거나 공제 한도를 함께 쓰는 회차라 ` +
      `자동 채움 값(이 회차 단독 추정)과 실제 ⑤·⑦이 다를 수 있습니다. ${ask}`
    );
  }

  // 2. 과거 §53 한도 시기
  const since = CURRENT_LIMIT_SINCE[pool];
  if (since && g.giftDate < since) {
    return (
      `${label}: ${dotDate(since)} 전 증여라 당시 증여재산공제 한도가 현행과 달라 ` +
      `자동 채움 값과 실제 ⑤·⑦이 다를 수 있습니다. ${ask} (상증법 §53)`
    );
  }

  // 3. 직계존속 회차 당시 미성년 (자동 채움은 성년 한도 기준)
  if (pool === "lineal_ascendant_adult") {
    const minorThen = computeAutoMinor(donee.residentNumber, g.giftDate) ?? (donee.isMinorNow ? true : null);
    if (minorThen === true) {
      return (
        `${label}: 그 증여일에 수증자가 미성년이라 공제 한도가 2천만원인데 자동 채움 값은 성년 한도(5천만원) 기준입니다. ` +
        `${ask} (상증법 §53)`
      );
    }
  }
  return null;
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
