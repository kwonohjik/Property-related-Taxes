/**
 * PriorGiftInput meta — 관계 라벨·재산종류코드·헬퍼.
 *
 * PriorGiftInput.tsx 800줄 분할 (PR Z, 2026-05-22).
 */

import type {
  PriorGift,
  DonorRelation,
  GiftDonorRelation,
  GiftPriorPropertyCategory,
  Heir,
  HeirRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 자동 채움 후 사용자가 자동 채움 필드(아래 keys) 중 어느 하나라도 수정했는지 판정.
 * 수정 시 sourceCalculationId 제거 → "📋 이력 기반" 배지 자동 사라짐.
 *
 * 수증자 선택(doneeId가 바뀜)이 함께 바꾼 doneeRelation은 상속인 관계에서 도출한 값이라 수정으로 보지 않는다 — 이력 관계와
 * 도출 관계가 달라도(비친족 이력 vs 「기타」 상속인, 수유자 등) 이력 값·배지를 지킨다(RO2612 별건 1 사용자 결정 1-1).
 */
export function hasUserEditedFields(prev: PriorGift, next: PriorGift): boolean {
  const doneeSelected = prev.doneeId !== next.doneeId;
  const keys: (keyof PriorGift)[] = [
    "giftDate",
    "giftAmount",
    "giftTaxPaid",
    // 영리법인 행 ⑩a — 일반 행 giftTaxPaid와 같다: 직접 고치면 이력 링크·배지를 푼다(RO2612 별건 P-2). 같은 유형(영리법인) 수증자 선택은
    // ⑩a를 바꾸지 않는다(결정 M-3). 자연인 ↔ 영리법인 전환(computeTaxPatch force)은 ⑩a를 새로 써서 링크가 풀린다 — 그 칸 값이 바뀌므로 맞다.
    "corporateGiftComputedTax",
    "giftTaxBase",
    "doneeRelation",
    "donor",
    "computedTax",
    // 증여 모드 그 회차 납부세액공제(이력의 §58 공제를 옮겨 채운 값 — 고치면 이력 값이 아니다)
    "roundPriorTaxCredit",
    // 증여 모드 그 회차 증여세 과세가액(이력의 합산 과세가액을 옮겨 채운 값)
    "roundGiftTaxableValue",
    "additionalGenerationSkipSurcharge",
    "wasGenerationSkip",
    "propertyCategory",
    "propertyName",
    "propertyLocation",
    "isAttachedLandToBuilding", // PR 3
    // 조특법 특례 이력 행(RO2612 별건 3) — doneeId는 넣지 않는다(불러온 뒤 수증자 선택은 예정된 보완)
    "specialTreatmentType",
    "priorSpecialTaxPaid",
    // 2023.1.1. 이후 가업승계 이력의 영위기간(이력에서 옮겨 채운 값 — 고치면 이력 값이 아니다)
    "familyBusinessYears",
    // 2016.1.1. 이후 창업자금 이력의 10명 이상 신규 고용 표시(이력에서 옮겨 채운 값 — 바꾸면 이력 값이 아니다)
    "startupNewHiresAtLeast10",
  ];
  return keys.some((k) => !(doneeSelected && k === "doneeRelation") && prev[k] !== next[k]);
}

/**
 * 평가기준코드는 그 재산의 평가방법이다 — 자산 종류를 바꾸면 버린다. 이력에서 옮긴 코드는 가액·증여일을 고쳐도 버리고
 * (그 회차 값이 아니게 된다), 직접 고른 코드는 남긴다.
 */
export function dropStaleValuationMethodCode(prev: PriorGift, next: PriorGift): PriorGift {
  const stale =
    prev.propertyCategory !== next.propertyCategory ||
    (!next.valuationMethodCodeByUser && (prev.giftAmount !== next.giftAmount || prev.giftDate !== next.giftDate));
  return stale ? { ...next, valuationMethodCode: undefined, valuationMethodCodeByUser: undefined } : next;
}

/**
 * 사전증여 행 「증여재산가액」 칸 hint (증여·상속 공통) — 합산(§47②)·가산(§13)하는 값은 그 회차 증여세 과세가액 중 이번 회차분이다
 * (상증법 §47① 과세가액 = 증여재산가액 − 수증자 인수 채무 · 조심2016서3286). 이력 불러오기도 같은 값을 옮긴다(RO2612 남은 별건 2,
 * 메인 판단 K2). 라벨 「증여재산가액」은 유지한다(E2E 셀렉터).
 */
export const PRIOR_GIFT_NET_AMOUNT_HINT =
  "그 회차 증여재산가액에서 수증자가 인수한 채무(부담부증여)와 비과세·과세가액 불산입액을 뺀 금액";

// ============================================================
// 관계 메타
// ============================================================

export const DONOR_RELATION_LABELS: Record<DonorRelation, string> = {
  spouse: "배우자",
  lineal_ascendant_adult: "직계존속 (성인)",
  lineal_ascendant_minor: "직계존속 (미성년자 기준)",
  lineal_descendant: "직계비속",
  other_relative: "기타 친족",
  none: "비친족 (공제 없음)",
};

export const DONOR_RELATION_LIST: DonorRelation[] = [
  "spouse",
  "lineal_ascendant_adult",
  "lineal_ascendant_minor",
  "lineal_descendant",
  "other_relative",
  // 수유자·영리법인 등 §53 열거 밖 증여자 — 선택지가 없으면 사용자가
  // 「기타 친족」을 고르고 1천만원 공제가 붙는다.
  "none",
];

// Phase A: 증여자 관계 8 enum (gift 모드에서 §47 합산 그룹화·§57 적용 판정용)
export const GIFT_DONOR_LABELS: Record<GiftDonorRelation, string> = {
  father: "부",
  mother: "모",
  grandparent: "조부모",
  spouse: "배우자",
  lineal_descendant: "직계비속",
  sibling: "형제자매",
  other_relative: "기타친족",
  other: "기타",
};

export const GIFT_DONOR_LIST: GiftDonorRelation[] = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

// 신고서 부표 1 ② 재산종류코드 — UI 라벨 (KoreanLaw MCP 검증, 시행규칙 별지 제10호서식 부표 1 뒷면 §2)
// PR 3 (2026-05-22): 부표 1 양식 순서 정합 — 01·02·04·05·06·07·08·09·10·11·12 (점진 도입: 13·14는 후속)
export const GIFT_PRIOR_CATEGORY_LIST: GiftPriorPropertyCategory[] = [
  "cash",
  "real_estate_land",
  "real_estate_individual_house",
  "real_estate_apartment",
  "real_estate_officetel",
  "real_estate_building",
  "real_estate_acquisition_right",
  "listed_stock",
  "unlisted_stock",
  "financial",
  "deposit",
  "other",
];

// PR 3 (2026-05-22): 부표 1 양식 정합 — 04 개별주택·06 오피스텔·08 부동산 권리 추가
export const GIFT_PRIOR_CATEGORY_LABELS: Record<
  GiftPriorPropertyCategory,
  string
> = {
  cash: "01 현금",
  real_estate_land: "02/03 토지 (부수토지 토글)",
  real_estate_individual_house: "04 개별주택 (부수토지 포함)",
  real_estate_apartment: "05 공동주택 (부수토지 포함)",
  real_estate_officetel: "06 오피스텔·상업용건물 (부수토지 포함)",
  real_estate_building: "07 일반건물 (부수토지 제외)",
  real_estate_acquisition_right: "08 부동산을 취득할 수 있는 권리",
  listed_stock: "09 유가증권 (상장)",
  unlisted_stock: "10 유가증권 (비상장)",
  financial: "11 금융재산 (현금·유가증권 제외)",
  deposit: "11 금융재산 (예금)",
  other: "12 기타재산",
};

// ============================================================
// 수증자(Heir) 요약 라벨 — GiftRowEditor·PriorGiftTableView 공용 (단일 진실)
// dual-truth 회피: 라벨 도출을 한 곳에서만 정의 (feedback_ui_engine_dual_truth_avoidance)
// ============================================================

export const HEIR_RELATION_LABEL: Record<HeirRelation, string> = {
  spouse: "배우자",
  child: "자녀",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
  other: "기타",
  legatee: "수유자",
  corporate: "영리법인",
};

/** 수증자 Heir → 요약 라벨. 영리법인은 영리/비영리 분기(isForProfit). */
export function donorSummaryLabel(h: Heir): string {
  if (h.relation === "corporate") {
    return h.isForProfit === false ? "비영리법인" : "영리법인";
  }
  return HEIR_RELATION_LABEL[h.relation];
}

// ============================================================
// 헬퍼
// ============================================================

export function hasCorporatePriorGift(gifts: PriorGift[]): boolean {
  return gifts.some((g) => g.beneficiaryType === "corporate");
}

export function makeEmptyGift(): PriorGift {
  return {
    giftDate: "",
    isHeir: true,
    giftAmount: 0,
    giftTaxPaid: 0,
    sourceCalculationId: undefined,
    marriageBirthDeduction: undefined,
    giftAppraisalFee: undefined,
    giftPriorAppraisalFee: undefined,
    // [B] 과세표준 산정 방식 (UI 메타 — 엔진 무시, giftTaxBase 유무로 branch)
    priorGiftTaxBaseInputMode: undefined,
    // [C] 증여 당시 미성년 여부 (birthDate 미입력 시 fallback 토글)
    doneeWasMinorAtGift: undefined,
  };
}

/** 상속세 모드 세액 칸 표시값 — 0은 빈칸으로 보이되, 직접 넣은 0원(manual)은 「0」으로 남긴다(§54 재해손실공제 회차). */
export function priorGiftTaxFieldValue(gift: PriorGift, tax: number): string {
  return tax > 0 || (tax === 0 && gift.priorGiftTaxSource === "manual") ? String(tax) : "";
}
