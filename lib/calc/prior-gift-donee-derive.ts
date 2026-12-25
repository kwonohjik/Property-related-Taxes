/**
 * 사전증여 수증자(donee) 파생 헬퍼 — single-source.
 *
 * 상속세 모드 사전증여에서 수증자(doneeId = Step1 Heir)를 선택하면
 * §13 분류(beneficiaryType)·§13 cutoff(isHeir)·§53 증여재산공제 관계(doneeRelation)를
 * 선택된 Heir에서 자동 도출. UI(GiftRowEditor)·anchor 공용.
 *
 * Plan:   docs/00-pm/inheritance-prior-gift-donee-redesign.plan.md
 * Design: docs/02-design/features/inheritance-prior-gift-donee-redesign.design.md
 *
 * 도메인 규칙: 증여인 = 항상 피상속인 / 수증인 = Step1 heirs 중 선택.
 *   → 수증자 지정은 doneeId 하나로 충분. 나머지는 본 헬퍼로 파생.
 */

import type {
  Heir,
  HeirRelation,
  DonorRelation,
  GiftDonorRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { isHeirInLegalOrder } from "@/lib/tax-engine/inheritance-legal-share";
import { isRealHeir } from "@/lib/tax-engine/inheritance-legal-share";

/** Heir.relation이 비상속인(수유자·영리법인)인지 판정 */
export function isNonHeirRelation(relation: HeirRelation): boolean {
  return relation === "legatee" || relation === "corporate";
}

/**
 * 「수유자 + 세대생략 + 대습상속」 손자녀 — 아직 대습상속인으로 바꾸지 않은 상태다(옛 이력 · 대습 그룹을 고르기 전).
 * 법정상속분이 없어 그대로 계산할 수 없다 — ⑧이 막는다(`validateSubstituteHeirs`).
 */
export function isSubstituteLegatee(h: Heir): boolean {
  return h.relation === "legatee" && h.isGenerationSkipBeneficiary === true && h.isSubstituteInheritance === true;
}

/**
 * Heir → isHeir 도출 (§13 cutoff: 상속인 10년 / 비상속인 5년).
 *
 * 상증법 §2 4호의 상속인은 민법 순위에 든 사람이다 — 관계만으로는 알 수 없어 상속인 목록 전체로 순위를 본다
 * (자녀가 있으면 형제자매·직계존속은 상속인이 아니다). 엔진의 법정상속분·납부의무자 판정과 같은 `computeLegalShares` 기준이고,
 * 상속포기자와 대습상속인은 상속인이다(§2 4호 · 재삼46014-1092 · 대법원 2016두54275).
 */
export function deriveIsHeirFromHeir(h: Heir, heirs: readonly Heir[]): boolean {
  if (isNonHeirRelation(h.relation)) return h.isHeir ?? isSubstituteLegatee(h);
  // 대습상속인을 켜고 원래순위를 아직 고르지 않은 상태 — 순위를 정할 수 없고 ⑧이 막는다. 입력 중에 5년으로 바뀌지 않게 상속인으로 둔다.
  if (h.substituteGroupId != null && h.substituteForRelation === undefined) return true;
  return isHeirInLegalOrder(h, heirs);
}

/** 상속인 카드로 넣었지만 선순위 상속인이 있어 상속인이 아닌 사람 — 1단계 안내용 */
export function isLowerRankHeir(h: Heir, heirs: readonly Heir[]): boolean {
  return isRealHeir(h) && !deriveIsHeirFromHeir(h, heirs);
}

/**
 * Heir → beneficiaryType (§13 분류 우월 키).
 *
 * ★ relation만 보면 deriveIsHeirFromHeir(민법 순위)과 어긋나 cutoff·분류 모순 → 같은 인자로 같은 기준을 쓴다.
 *   - corporate + isForProfit !== false → "corporate" (영리법인, §13①2호 5년 + §3의2②)
 *   - corporate + isForProfit === false → "legatee" (비영리법인 — §3의2② 미적용, 일반 비상속인 5년) [donee-phase2]
 *   - deriveIsHeirFromHeir=false (수유자 · 선순위 상속인이 있는 사람 · 며느리 등) → "legatee" (비상속인 5년)
 *   - 그 외 → "heir" (상속인 10년)
 *
 * ⚠️ isForProfit은 relation을 바꾸지 않음(corporate 유지) — beneficiaryType 도출에만 영향.
 *   협의분할·법정상속분·배부 제외는 relation==="corporate" 판정(27곳) 무변경.
 */
export function deriveBeneficiaryTypeFromHeir(
  h: Heir,
  heirs: readonly Heir[],
): "heir" | "legatee" | "corporate" {
  if (h.relation === "corporate") {
    return h.isForProfit === false ? "legatee" : "corporate";
  }
  if (!deriveIsHeirFromHeir(h, heirs)) return "legatee";
  return "heir";
}

/** §53 관계 도출에 쓰는 상속인 필드 */
export type DoneeRelationSourceHeir = Pick<
  Heir,
  "relation" | "isGenerationSkipBeneficiary" | "legateeKinship" | "substituteRole" | "substituteForRelation"
>;

/**
 * Heir → DonorRelation (§53 증여재산공제 관계 도출 — 피상속인 관점 라벨).
 *
 * 증여 당시 미성년 여부는 여기서 보지 않는다 — 엔진·화면이 행마다 `toGiftDeductionDonorRelation`으로 바꿀 때 판정한다.
 * §53은 증여자와 수증자의 관계만 묻는다(수증자가 상속인인지 수유자인지는 요건이 아니다 — 사용자 결정 2026-12-16):
 *   - 대습상속 손자녀(relation "other" + 자녀를 갈음한 직계비속) → 직계비속(§53 2호). 대습 배우자·조카는 기타 친족.
 *   - 세대생략 수유자(손자녀·증손) → 직계비속(§53 2호). §27 「피상속인의 자녀를 제외한 직계비속」과 같은 신호다.
 *   - 그 밖의 수유자 → `legateeKinship`. 미입력이면 undefined(⑧·⑫가 막는다 — prior-gift-legatee-kinship-rule.ts).
 * 영리·비영리 법인 → undefined(§53 「거주자가」 — 법인은 대상이 아니다).
 */
export function deriveDoneeRelationFromHeir(
  heir: DoneeRelationSourceHeir,
): DonorRelation | undefined {
  switch (heir.relation) {
    case "spouse":
      return "spouse"; // 배우자 6억
    case "child":
      return "lineal_descendant"; // 직계비속 5천(미성년 2천)
    case "lineal_ascendant":
      return "lineal_ascendant_adult"; // 직계존속 5천
    case "sibling":
      return "other_relative"; // 기타 친족 1천
    case "other":
      // 사망·결격된 자녀를 갈음한 직계비속(손자녀) — special-treatment-relation-rule.ts와 같은 술어
      if (heir.substituteRole === "descendant" && heir.substituteForRelation === "child") return "lineal_descendant";
      return "other_relative"; // 기타 친족 1천
    case "legatee":
      if (heir.isGenerationSkipBeneficiary === true) return "lineal_descendant";
      switch (heir.legateeKinship) {
        case "lineal_ascendant":
        case "stepparent": // §53 3호 괄호 — 피상속인은 「수증자와 혼인 중인 배우자의 직계비속」
          return "lineal_ascendant_adult";
        case "stepchild": // §53 2호 괄호 — 피상속인은 「수증자의 직계존속과 혼인 중인 배우자」
          return "lineal_descendant";
        case "other_relative":
          return "other_relative";
        case "none":
          return "none";
        default:
          return undefined; // 관계 미입력
      }
    case "corporate":
      return undefined; // 법인 — §53 공제 대상 아님
  }
}

/**
 * GiftDonorRelation → DonorRelation (§53 증여재산공제 관계 도출, G-M3 단일 진실).
 *
 * 증여세 모드 사전증여: 증여자(donor) 단일 입력에서 §53 관계를 자동 도출 →
 *   별도 "수증인과의 관계"(doneeRelation) 입력 폐지. (메인 폼과 동일 매핑)
 *
 * ⚠️ 본 함수는 gift-tax-form-shared.tsx에서 lib로 이동(순환 import 회피).
 *   gift-tax-form-shared.tsx는 하위호환 re-export 유지.
 *
 * 매핑 기준:
 * - father/mother/grandparent → lineal_ascendant_adult (기본)
 *   isMinorDonee=true 이면 lineal_ascendant_minor (2천만원 공제)
 * - spouse → spouse
 * - lineal_descendant → lineal_descendant
 * - sibling/other_relative → other_relative (§53 제4호)
 * - other(기타·타인) → none — §53 각 호 열거 밖이므로 공제 대상이 아니다.
 *   ⚠️ `other_relative`와 한 case로 묶지 말 것. 저장소의 다른 곳은 이미 둘을 구별한다
 *   (`gift-prior-aggregation.ts:45-48`가 F/G 그룹으로 분리, `SpecificCorpShareholderTable.tsx:48`가
 *   `other`를 「타인」으로 라벨). 묶는 순간 비친족에게 1천만원이 붙는다.
 */
export function deriveDonorRelation(
  donor: GiftDonorRelation,
  isMinorDonee: boolean,
): DonorRelation {
  switch (donor) {
    case "father":
    case "mother":
    case "grandparent":
      return isMinorDonee ? "lineal_ascendant_minor" : "lineal_ascendant_adult";
    case "spouse":
      return "spouse";
    case "lineal_descendant":
      return "lineal_descendant";
    case "sibling":
    case "other_relative":
      return "other_relative";
    case "other":
      return "none";
  }
}
