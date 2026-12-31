/**
 * 상속세 사전증여 — 수증자(doneeId)로 연결된 행을 지금 상속인 정보로 다시 파생한다 (상속인 변경·이력 복원 경로).
 * 상속인 여부는 민법 순위라 다른 상속인을 넣고 뺄 때도 바뀐다(자녀를 추가하면 형제자매는 상속인이 아니다).
 * 수유자의 세대생략 토글·피상속인과의 관계(legateeKinship)를 바꿔도 같은 경로로 doneeRelation(§53 관계)이 다시 파생된다.
 *
 * 수증자를 고르면 GiftRowEditor `handleDoneeSelect`가 isHeir·beneficiaryType·doneeRelation을 그 상속인에서 파생해 store에 쓴다.
 * 그 뒤 1단계에서 상속인의 관계(자녀 → 수유자·법인)·상속인 여부·영리 여부를 바꾸면 행 편집 화면의 수증자 요약은 바뀐 상속인으로
 * 다시 파생해 보여 주지만(GiftRowDoneeSelect), store 값은 그대로라 엔진이 옛 값을 읽었다 — 예: 비상속인이 된 수증자의 8년 전 증여를
 * 상속인 10년(§13①1호)으로 가산(상증법 §13①2호는 상속인이 아닌 자에게 5년).
 *
 * 수증자를 다시 고른 것과 같은 patch를 쓴다(`handleDoneeSelect`와 같은 규칙):
 *   - 세 필드 + §53의2 게이트가 닫히면 marriageBirthDeduction 정리(IG-064)
 *   - §53 관계가 달라지면 모드 없이 남은 과세표준을 「자동 도출」로 되돌린다. 이력에서 불러온 행은 영리법인 ↔ 일반 수증자 전환일 때만 되돌린다.
 *   - 기납부 증여세: 영리법인 ↔ 일반 수증자 전환이면 그 칸이 쓰이지 않게 되므로 자동값을 새로 쓴다(force).
 *     그 밖에는 직접 친 값·이력에서 불러온 값(sourceCalculationId)을 지키고 자동값만 다시 계산한다(결정 M-3).
 *   - 같은 수증자 뒤 회차 자동값은 `refreshAggregatedPriorGiftTaxes`가 갱신한다. 같은 영리법인 이력 행이 둘 이상이면 그 행도 포함한다(N-36).
 * 바뀐 것이 없으면 행 객체를 그대로 둔다(참조 동일성).
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";
import {
  deriveBeneficiaryTypeFromHeir,
  deriveDoneeRelationFromHeir,
  deriveIsHeirFromHeir,
} from "@/lib/calc/prior-gift-donee-derive";
import { isInheritancePriorGiftMarriageBirthEligible } from "@/lib/calc/prior-gift-marriage-birth-rule";
import {
  autoComputePriorGiftTaxInList,
  isUserEnteredPriorGiftTax,
  refreshAggregatedPriorGiftTaxes,
} from "@/lib/calc/prior-gift-auto-tax";

/** 상속인 생년월일이 바뀌었는가 — 행별 §53 관계(증여 당시 미성년 여부)가 달라져 자동 기납부 증여세가 바뀔 수 있다 */
function birthDateChanged(prevHeirs: readonly Heir[] | undefined, heirs: readonly Heir[]): boolean {
  if (!prevHeirs) return false;
  const prevById = new Map(prevHeirs.map((h) => [h.id, h.birthDate]));
  return heirs.some((h) => prevById.has(h.id) && prevById.get(h.id) !== h.birthDate);
}

/**
 * @param prevHeirs 바뀌기 전 상속인 — 주면 생년월일만 바뀐 경우에도 자동값 행을 다시 계산한다(사용자 결정 2026-12-16 — 행별 미성년 판정).
 *   이력·저장분 복원 경로는 넘기지 않는다(복원한 값을 그대로 둔다).
 */
export function syncPriorGiftsToHeirs(gifts: PriorGift[], heirs: readonly Heir[], prevHeirs?: readonly Heir[]): PriorGift[] {
  const byId = new Map(heirs.map((h) => [h.id, h]));
  const changed: number[] = [];
  const out = gifts.map((g, i) => {
    const h = g.doneeId ? byId.get(g.doneeId) : undefined;
    if (!h) return g;
    const isHeir = deriveIsHeirFromHeir(h, heirs);
    const beneficiaryType = deriveBeneficiaryTypeFromHeir(h, heirs);
    const doneeRelation = deriveDoneeRelationFromHeir(h);
    if (g.isHeir === isHeir && g.beneficiaryType === beneficiaryType && g.doneeRelation === doneeRelation) return g;
    changed.push(i);
    // 행 편집기 `handleDoneeSelect`와 같은 술어 — 관계 미입력 수유자·비영리법인은 관계 비교로는 법인과 구분되지 않는다.
    const crossesCorporate = (g.beneficiaryType === "corporate") !== (beneficiaryType === "corporate");
    const keepsHistoryPair = Boolean(g.sourceCalculationId) && !crossesCorporate;
    const staleBase =
      (g.doneeRelation !== doneeRelation || crossesCorporate) &&
      !keepsHistoryPair &&
      g.giftTaxBase != null &&
      g.priorGiftTaxBaseInputMode === undefined;
    return {
      ...g,
      ...(staleBase ? { priorGiftTaxBaseInputMode: "auto" as const, giftTaxBase: undefined } : {}),
      isHeir,
      beneficiaryType,
      doneeRelation,
      ...(isInheritancePriorGiftMarriageBirthEligible(doneeRelation) ? {} : { marriageBirthDeduction: undefined }),
    };
  });
  // 파생 필드가 그대로여도 생년월일이 바뀌면 자동값 행(같은 객체)을 다시 계산한다 — `refreshAggregatedPriorGiftTaxes`는 같은 객체로
  // 남은 자동값 행을 지금 상속인으로 다시 계산하고 값이 바뀐 행만 새 객체로 쓴다(직접 친 값·이력 행은 건드리지 않는다 — 같은 영리법인 이력 행이 둘 이상인 경우만 예외, N-36).
  if (changed.length === 0) return birthDateChanged(prevHeirs, heirs) ? refreshAggregatedPriorGiftTaxes(gifts, gifts, heirs) : gifts;

  // 앞 회차 값이 뒤 회차 합산 자동값에 쓰이므로 증여일 순서로 세액을 정한다.
  changed.sort((a, b) => out[a].giftDate.localeCompare(out[b].giftDate) || a - b);
  for (const i of changed) {
    const prev = gifts[i];
    const next = out[i];
    const crossesCorporate = (prev.beneficiaryType === "corporate") !== (next.beneficiaryType === "corporate");
    if (!crossesCorporate && (prev.sourceCalculationId || isUserEnteredPriorGiftTax(gifts, i, heirs))) continue;
    const tax = autoComputePriorGiftTaxInList(out, i, heirs);
    out[i] =
      next.beneficiaryType === "corporate"
        ? {
            ...next,
            corporateGiftComputedTax: tax > 0 ? tax : undefined,
            giftTaxPaid: 0,
            giftTaxBase: undefined,
            priorGiftTaxBaseInputMode: undefined,
            priorGiftTaxSource: "auto",
          }
        : { ...next, giftTaxPaid: tax, priorGiftTaxSource: "auto" };
  }
  return refreshAggregatedPriorGiftTaxes(gifts, out, heirs);
}
