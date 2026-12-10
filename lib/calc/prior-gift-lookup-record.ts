/**
 * 사전증여 이력 조회 — 이력 레코드 판별 헬퍼 (증여세 모드·상속세 모드 공용)
 *
 * `prior-gift-lookup.ts`(증여 모드 후보·행 변환)와 `prior-gift-lookup-inheritance.ts`(상속 모드 후보)가 함께 쓴다.
 * 두 파일이 서로를 런타임 import하지 않도록 공용 헬퍼만 여기에 둔다(타입은 `prior-gift-lookup.ts`에서 type import).
 */

import { filterSpecialPriors } from "@/lib/tax-engine/gift-special-stream";
import type {
  GiftDonorRelation,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGiftCandidateSpecial } from "@/lib/calc/prior-gift-lookup";

// ============================================================
// 상수 — donor enum 가드용
// ============================================================

const VALID_DONORS: ReadonlyArray<GiftDonorRelation> = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

export function isValidDonor(v: unknown): v is GiftDonorRelation {
  return typeof v === "string" && VALID_DONORS.includes(v as GiftDonorRelation);
}

// ============================================================
// 조특법 특례 이력 판별 (RO2612 별건 3)
// ============================================================

/** 특례 이력 판별·역산이 읽는 결과 echo 키 — 결과 타입 키로 묶어 엔진에서 이름이 바뀌면 tsc가 잡는다 */
const SPECIAL_HISTORY_ECHO = {
  eligible: "specialTreatmentEligible",
  eligibleValue: "specialStreamEligibleValue",
  specialTax: "specialStreamTax",
  ordinaryTax: "ordinaryStreamTax",
} as const satisfies Record<string, keyof GiftTaxResult>;

/** 옛 형식 특례 이력 제외 사유 (사용자 결정 3-1) */
export const LEGACY_SPECIAL_HISTORY_MESSAGE =
  "옛 형식 특례 이력이라 특례 금액을 알 수 없습니다 — 직접 입력하거나 그 이력을 다시 계산해 저장한 뒤 불러오세요";

type SpecialHistory =
  | { kind: "none" }
  | { kind: "legacy" }
  | { kind: "special"; special: Omit<PriorGiftCandidateSpecial, "ordinaryOutsideWindow"> };

/**
 * 이력이 특례 이력인가.
 *   - 특례 미선택·불성립(specialTreatmentEligible === false — 특례 자산 전액을 일반 스트림으로 계산) → none(종전 일반 행 1개)
 *   - 특례 선택인데 적격 여부·한도 안 과세가액 echo가 없는 옛 저장분 → legacy(후보 제외)
 */
export function readSpecialHistory(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
): SpecialHistory {
  const type = input.specialTreatment;
  if (type !== "startup" && type !== "family_business") return { kind: "none" };
  const eligible = result[SPECIAL_HISTORY_ECHO.eligible];
  if (eligible === false) return { kind: "none" };
  const eligibleValue = result[SPECIAL_HISTORY_ECHO.eligibleValue];
  const specialTax = result[SPECIAL_HISTORY_ECHO.specialTax];
  const ordinaryTax = result[SPECIAL_HISTORY_ECHO.ordinaryTax];
  if (
    eligible !== true ||
    typeof eligibleValue !== "number" ||
    typeof specialTax !== "number" ||
    typeof ordinaryTax !== "number"
  ) {
    return { kind: "legacy" };
  }
  // 엔진과 같은 필터(filterSpecialPriors)로 같은 유형 앞 특례 행을 고른다 — ④는 priorGifts를 1:1로 넘긴다
  const innerPriors = Array.isArray(input.priorGifts) ? (input.priorGifts as PriorGift[]) : [];
  const sameType = filterSpecialPriors(innerPriors, type);
  const priorValue = sameType.reduce((s, p) => s + (typeof p.giftAmount === "number" ? p.giftAmount : 0), 0);
  return {
    kind: "special",
    special: {
      type,
      currentValue: Math.max(0, eligibleValue - priorValue),
      taxPaid: specialTax,
      priorSpecialRowCount: sameType.length,
    },
  };
}

/**
 * 합산기간 밖 이력을 특례 행으로 남길지 (사용자 결정 3-2). 특례 금액이 0이면 남기지 않는다.
 *   - 창업자금: 증여·상속 모두 기간 무관(조특법 §30의5① 후단 합산·§30의5⑨ 상속 가산·중복 배제 — 기간 문언 없음)
 *   - 가업승계: 상속만 기간 무관(§30의6⑤가 §30의5⑨ 준용). 증여 모드는 제외 목록에 사유를 남긴다.
 */
export function keepOutsideWindow(sh: SpecialHistory, mode: "gift" | "inheritance"): boolean {
  if (sh.kind !== "special" || sh.special.currentValue <= 0) return false;
  return mode === "inheritance" || sh.special.type === "startup";
}

/** 이 이력이 일반(특례 아닌) 사전증여 행을 만드는가 — `candidateToPriorGifts`의 일반 행 조건과 같다(일반 부분 > 0·기간 안) */
export function makesGeneralRow(
  result: Record<string, unknown>,
  sh: SpecialHistory,
  ordinaryOutsideWindow: boolean,
): boolean {
  return (result.grossGiftValue as number) > 0 && !(sh.kind === "special" && ordinaryOutsideWindow);
}

export function hasSimultaneousGiftForms(input: Record<string, unknown>): boolean {
  return Array.isArray(input.simultaneousGiftForms) && input.simultaneousGiftForms.length > 0;
}
