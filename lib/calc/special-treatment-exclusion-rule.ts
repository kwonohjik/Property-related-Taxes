/**
 * 조특법 §30의5⑭·§30의6⑦ 창업자금·가업승계 특례 중복 적용 배제 — 입력 모순 차단 (⑧·⑫ 단일 소스 · RO2612 별건 1)
 *
 * 현행 §30의5⑭ 「제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다.」 · §30의6⑦(2027.7.1. 이후 증여분은 ⑧) 「제1항을 적용받는 거주자는
 * 제30조의5를 적용하지 아니한다.」 — 주체는 수증자(거주자)이고 증여자·기간 제한이 없다(조문 문언).
 *
 * 지금 신고하는 증여의 특례가 다른 유형 특례 「기록」 때문에 서지 않는 경우는 막지 않는다 — 엔진이 일반 증여세로 계산하고
 * 경고한다(gift-special-exclusion-gate.ts). 여기서 막는 것은 둘 다 입력값인 모순뿐이다(메인 판단 ②③):
 *   (a) 사전증여 기록 행끼리 같은 수증자에게 두 유형 특례가 함께 있음 — 둘 다 특례를 받았을 수는 없다.
 *       상속세는 같은 doneeId 행끼리(수증자 미선택 행은 이 규칙 밖 — `SPECIAL_PRIOR_NO_DONEE_EXCLUSION_NOTE`로 알린다),
 *       증여세는 목록 전체(모두 같은 수증자), 동시증여는 모든 건 목록의 특례 행 합집합(`giftFormSpecialExclusionPriors`).
 *       2006~2007 창업자금 특례 기록 + 2008년 이후 가업승계 특례 기록도 막는다 — 엔진 게이트와 같이 배제 조항을 적용한다
 *       (가업승계 특례는 2008.1.1. 신설이라 두 유형이 함께 있으면 늦은 쪽은 항상 배제 조항 시행 후 증여다).
 *   (b) 동시증여 주 건·추가 건이 서로 다른 특례를 선택 — 법문에 선택 규정이 없고 어느 쪽인지는 납세자 특례신청이라
 *       계산기가 대신 고를 근거가 없다.
 * 값을 자동으로 바꾸지 않는다(특례 표시를 몰래 일반 증여로 바꾸면 입력과 계산이 달라진다).
 */
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { FAMILY_BUSINESS_GIFT_AMENDED_FROM } from "@/lib/calc/family-business-gift-amendment";
import { otherSpecialTypePrior } from "@/lib/tax-engine/gift-special-exclusion-gate";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

type SpecialKind = "startup" | "family_business";

/** 문구의 두 조항 — §30의6 쪽은 `giftDate`(모순 행 가운데 늦은 증여일) 시행본 항 번호: 2027.7.1.부터 ⑧(⑦은 업종 안분) */
function laws(giftDate: string): string {
  const familyBusiness =
    giftDate >= FAMILY_BUSINESS_GIFT_AMENDED_FROM
      ? TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP_FROM_2027_07
      : TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP;
  return `${TAX_CREDIT.STARTUP_FUND_EXCLUDES_FAMILY_BUSINESS}·${familyBusiness}`;
}

/** (a) 차단 문구 — ⑧은 앞에 「사전증여 N: 」을 붙이고, ⑫는 그 회차 경로에 그대로 */
export function priorSpecialExclusionMessage(latestGiftDate: string): string {
  return (
    `같은 수증자는 창업자금 특례와 가업승계 특례를 함께 받을 수 없습니다(${laws(latestGiftDate)}). ` +
    "실제로 과세특례를 받은 증여만 특례로 입력하고 나머지는 일반 증여로 입력하세요."
  );
}

/** (b) 차단 문구 — ⑧은 앞에 「동시증여 건 N: 」을 붙이고, ⑫는 그 건의 creditInput.specialTreatment 경로에 그대로 */
export function simultaneousSpecialTypeConflictMessage(giftDate: string): string {
  return `같은 수증자는 같은 날 창업자금 특례와 가업승계 특례를 함께 받을 수 없습니다(${laws(giftDate)}) — 하나만 선택하세요.`;
}

/** ⑤ 상속세 사전증여 — 수증자를 고르지 않은 특례 행(「상속인에게 증여」 꺼짐)에 붙이는 한계 안내 */
export function specialPriorNoDoneeExclusionNote(giftDate: string): string {
  return `수증자를 선택하지 않은 특례 증여는 같은 수증자의 창업자금·가업승계 특례 중복(${laws(giftDate)})도 검사할 수 없습니다 — 확인 필요.`;
}

/**
 * 증여세 사전증여 1회차 — 비교 대상은 배제 판정용 목록(단건은 그 건 목록, 동시증여는 모든 건 합집합 — ⑤·⑧·⑫·엔진 같은 값).
 * 모순인 두 유형의 행 모두에 문구가 붙는다(어느 쪽이 실제 특례였는지는 납세자만 안다). 판정은 엔진 게이트와 같은 `otherSpecialTypePrior`.
 */
export function giftPriorSpecialExclusionIssue(
  row: SpecialExclusionPrior,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
): string | null {
  const type = row.specialTreatmentType;
  if (type !== "startup" && type !== "family_business") return null;
  if (!otherSpecialTypePrior(type, exclusionPriors)) return null;
  const latest = exclusionPriors.reduce(
    (max, p) => (p.specialTreatmentType && p.giftDate && p.giftDate > max ? p.giftDate : max),
    row.giftDate ?? "",
  );
  return priorSpecialExclusionMessage(latest);
}

interface InheritancePriorRow extends SpecialExclusionPrior {
  doneeId?: string;
}

/** 상속세 사전증여 1회차 — 같은 doneeId 행끼리만 비교한다. 수증자 미선택 행은 규칙 밖 */
export function inheritancePriorSpecialExclusionIssue(rows: ReadonlyArray<InheritancePriorRow>, index: number): string | null {
  const row = rows[index];
  if (!row.doneeId) return null;
  return giftPriorSpecialExclusionIssue(row, rows.filter((g) => g.doneeId === row.doneeId));
}

/** 상속세 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로 (⑧). ⑫는 회차 경로마다 같은 문구 */
export function inheritancePriorGiftsSpecialExclusionError(rows: ReadonlyArray<InheritancePriorRow> | undefined): string | null {
  const list = rows ?? [];
  for (let i = 0; i < list.length; i++) {
    const m = inheritancePriorSpecialExclusionIssue(list, i);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/**
 * ⑤ 상속세 사전증여 행 — 「상속인에게 증여」 꺼진 특례 행(수증자 미선택)이면 한계 안내(막지 않는다).
 * 켜진 미선택 행은 ⑧·⑫가 수증자 선택을 먼저 요구한다(`checkSpecialTreatmentDoneeRule`). 영리법인 행은 특례 대상 밖.
 */
export function inheritancePriorSpecialNoDoneeExclusionNotice(
  row: InheritancePriorRow & { isHeir?: boolean; beneficiaryType?: string },
): string | null {
  const special = row.specialTreatmentType === "startup" || row.specialTreatmentType === "family_business";
  return special && !row.doneeId && row.isHeir !== true && row.beneficiaryType !== "corporate"
    ? specialPriorNoDoneeExclusionNote(row.giftDate ?? "")
    : null;
}

/**
 * (b) 동시증여 건들(주 건 먼저)의 본 증여 특례 선택 — 앞서 고른 특례와 다른 특례를 고른 첫 건의 위치(주 건 = 0), 없으면 -1.
 * 특례를 고르지 않은 건(일반 증여)은 함께 있어도 된다.
 */
export function simultaneousSpecialTypeConflictIndex(types: ReadonlyArray<SpecialKind | "" | undefined>): number {
  const chosen = (t: SpecialKind | "" | undefined): t is SpecialKind => t === "startup" || t === "family_business";
  const first = types.find(chosen);
  return first === undefined ? -1 : types.findIndex((t) => chosen(t) && t !== first);
}
