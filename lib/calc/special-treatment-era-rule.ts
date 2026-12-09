/**
 * 조특법 §30의5(창업자금)·§30의6(가업승계) 증여세 과세특례 — 신설 전 증여일 차단 (⑧·⑫ 단일 소스)
 *
 * 두 조문은 각각 신설 법률의 일반 적용례(부칙 §2④ 「이 법 중 상속세 및 증여세에 관한 개정규정은 이 법 시행 후
 * 최초로 상속이 개시되거나 증여하는 분부터 적용한다」)를 따른다. 조문별 적용례는 없다. 그 전 증여에는 특례가 없어
 * 일반 증여다 — 증여세는 일반 세율·공제로, 상속세는 상증법 §13①1호의 10년 합산기간 안에서만 가산한다.
 *   - §30의5 — 법률 제7839호(2005.12.31. 공포, 2006.1.1. 시행, MST 72568) 신설. 직전 시행본(MST 70281)에는 조문 없음.
 *   - §30의6 — 법률 제8827호(2007.12.31. 공포, 2008.1.1. 시행, MST 82345) 신설. 직전 시행본(MST 79043)에는 조문 없음.
 *   (2026-12-09 KoreanLaw MCP 본문·부칙 원문 실독)
 *
 * 사전증여 행: 상속 ⑧ `validatePriorGift` · 증여 ⑧ `priorGiftRowsError`·`giftDeductionEraError` · ⑫ `priorGiftSchema`.
 * 금번 증여: ⑧ `giftDeductionEraError`(주 건·동시증여 추가 건) · ⑫ `refineGiftDateEraInputs`.
 * 값을 바꾸지 않고 막는다(특례 표시를 몰래 일반 증여로 바꾸면 입력과 계산이 달라진다).
 */
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

type SpecialTreatmentKind = "startup" | "family_business";

/** 신설 법률 시행일 — 이 날 이후 증여분부터 특례 적용 */
const ENACTED_FROM: Record<SpecialTreatmentKind, string> = {
  startup: "2006-01-01",
  family_business: "2008-01-01",
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 특례를 골랐는데 증여일이 그 조문 신설 전인가. 증여일 공란·형식 오류는 증여일 검증이 따로 막는다. */
export function specialTreatmentBeforeEnactment(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): boolean {
  if (type !== "startup" && type !== "family_business") return false;
  if (!giftDate || !ISO_DATE.test(giftDate)) return false;
  return giftDate < ENACTED_FROM[type];
}

const MESSAGES: Record<SpecialTreatmentKind, string> = {
  startup:
    `창업자금 증여세 과세특례(${TAX_CREDIT.STARTUP_FUND})는 2006.1.1. 시행 후 최초로 증여하는 분부터 적용합니다 ` +
    `(${TAX_CREDIT.STARTUP_FUND_ENACTMENT_ADDENDA}). 증여일을 확인하고, 그 전 증여는 일반 증여로 입력하세요.`,
  family_business:
    `가업승계 증여세 과세특례(${TAX_CREDIT.FAMILY_BUSINESS})는 2008.1.1. 시행 후 최초로 증여하는 분부터 적용합니다 ` +
    `(${TAX_CREDIT.FAMILY_BUSINESS_ENACTMENT_ADDENDA}). 증여일을 확인하고, 그 전 증여는 일반 증여로 입력하세요.`,
};

/** 신설 전이면 차단 문구, 아니면 null */
export function specialTreatmentEraMessage(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): string | null {
  return specialTreatmentBeforeEnactment(type, giftDate) ? MESSAGES[type as SpecialTreatmentKind] : null;
}

/** 사전증여 1회차 — 상속 ⑧ `validatePriorGift`와 ⑫ `priorGiftSchema` 공용 */
export function checkSpecialTreatmentEraRule(gift: {
  giftDate?: string;
  specialTreatmentType?: SpecialTreatmentKind;
}): string | null {
  return specialTreatmentEraMessage(gift.specialTreatmentType, gift.giftDate);
}

/** 증여세 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로. ⑫는 회차마다 `priorGiftSchema`가 같은 문구를 낸다. */
export function priorGiftsSpecialTreatmentEraError(
  priorGifts: readonly { giftDate?: string; specialTreatmentType?: SpecialTreatmentKind }[],
): string | null {
  for (let i = 0; i < priorGifts.length; i++) {
    const m = checkSpecialTreatmentEraRule(priorGifts[i]);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}
