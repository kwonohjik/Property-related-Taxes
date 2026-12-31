/**
 * STEP 0.9 + 0.95: 주택수 제외(§99의4·§98의9·보유 감면주택·상속주택) → 비과세 판정용 유효 주택수 산정.
 *
 * transfer-tax.ts 800줄 정책 분리. effectiveInput의 reductions·houses에서 §89①3호 의제 주택수 제외를
 * 합산해 exemptionJudgeInput(householdHousingCount 차감)을 만들고 관련 step을 push한다.
 * 중과 주택수는 불변(R-D) — 비과세 판정 한정.
 *
 * 순환 의존 방지: 이 파일은 transfer-tax.ts를 import하지 않는다.
 */

import { resolveInheritedHouseExclusionFromInput, buildInheritedExclusionSteps } from "./transfer-inheritance-exclusion";
import { resolveHouseCountExclusion, buildHouseCountExclusionStep } from "./transfer-reductions/unsold-98-9";
import type { New994MergeOrderContext } from "./transfer-reductions/new-99-4";
import { resolveSpecialHouseExclusions, withoutDecreePending } from "./transfer-reductions/unsold-hybrid-p5";
import { resolvePopulationDecline71_2FromInput, POP_DECLINE_71_2_ARTICLE } from "./transfer-reductions/population-decline-71-2";
import type { SpecialHouseExclusionResolution } from "./transfer-reductions/unsold-hybrid-p5";
import type { TransferTaxInput, CalculationStep } from "./types/transfer.types";
import type { DeemedOneHouseBasis } from "./types/multi-house-surcharge.types";
import { INHERITED_GENERAL_HOUSE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE, INVENTORY_HOUSE } from "./legal-codes";
import { resolveInventoryHouseExclusion } from "./transfer-inventory-house-exclusion";
import type { InventoryHouseExclusionResult } from "./transfer-inventory-house-exclusion";
import { qualifiesCulturalHeritageHouse, qualifiesUnavoidableOutsideCapital } from "./transfer-tax-exemption-holding";

/**
 * §155④⑤ 합가 전 구성 판정(`resolveMergeComposition`, PR-3)이 명부에서 **빼고** 셀 행 id를
 * 모은다 — 세 출처 다 houseId가 **있을 때만** 넣는다(없으면 「식별되지 않은 제외」로 남아
 * `knownHouseExclusionCount`와의 차이로 드러난다 · 계획서 §3-4).
 *
 * - `hceApplied` — §99의4·§98의9 적용 건(이미 적격만 필터된 목록을 받는다 전제).
 * - `specialEntries` — 조특법 보유 감면주택 선언 **전건**(여기서 `eligible`만 거른다).
 * - `inheritedExcludedHouses` — §155②③ 상속·공동상속주택 제외(항상 houseId가 있다).
 */
export function collectKnownHouseExclusionIds(sources: {
  hceApplied?: ReadonlyArray<{ houseId?: string }>;
  specialEntries?: ReadonlyArray<{ eligible: boolean; houseId?: string }>;
  inheritedExcludedHouses?: ReadonlyArray<{ houseId: string }>;
  /**
   * 재고주택(`isInventoryHouse`) 제외 행 — **비과세 쪽 소비처만** 넘긴다. 중과 15호 ① 요소로 가는 목록에는 넣지 않는다
   * (중과 주택 수 불변 — `knownHouseExclusionHouseIdsExInventory`).
   */
  inventoryExcludedHouses?: ReadonlyArray<{ houseId: string }>;
}): string[] {
  const ids: string[] = [];
  for (const h of sources.inheritedExcludedHouses ?? []) ids.push(h.houseId);
  for (const h of sources.inventoryExcludedHouses ?? []) ids.push(h.houseId);
  for (const applied of sources.hceApplied ?? []) if (applied.houseId) ids.push(applied.houseId);
  for (const entry of sources.specialEntries ?? []) if (entry.eligible && entry.houseId) ids.push(entry.houseId);
  return ids;
}

/**
 * D5 — §99의4 순서를 합가 상대방 세대 기준으로 볼 맥락(`new994GeneralHouseAcquisitionDate`). 합가일이 둘 다 있으면 혼인을 먼저 본다.
 * ⚠️ 판정 메뉴 `mergeContextOf`는 이제 **먼저 합친 쪽**을 `kind`로 두므로(D4 이중 합가) 두 날짜가 있을 때 이 함수와 같은 순서가
 * 아니다 — §155④⑤ 비과세의 합가 축은 `resolveTwoHouseMergeAxis`(명부 소유 쪽)다. 이 §99의4 맥락이 두 날짜에서 어느 합가를
 * 따라야 하는지는 확인하지 못했다(확인 필요 — 종전 동작 유지). 합가가 없거나 명부가 없으면 `undefined`.
 * 일반 경로와 겸용 경로(`judgeMixedUseOneHouseExemption`)가 **이 한 함수**를 쓴다(S14a-13 · X1-5) — 입력은 합가·명부 세 필드뿐이다.
 */
export function new994MergeOrderOf(
  input: Pick<TransferTaxInput, "marriageMerge" | "parentalCareMerge" | "houses">,
): New994MergeOrderContext {
  const mergeDate = input.marriageMerge?.marriageDate ?? input.parentalCareMerge?.mergeDate;
  if (!mergeDate || !input.houses) return undefined;
  return { houses: input.houses, mergeDate };
}

/**
 * STEP 0.9 + 0.95의 **제외 판정만** — step을 쓰지 않는 순수 함수.
 *
 * E-14 — 중과 판정(STEP 0.5)이 영 §167의10①15호 ① 요소를 판정할 때 비과세와 **같은** 세대 주택 수를
 * 봐야 해서 끌어냈다(그 단계는 이 STEP보다 먼저 돈다). 인자가 같으면 `runHouseCountExclusionStep`과
 * 항상 같은 값이다(그 함수가 이것을 부른다).
 */
export function resolveExemptionHouseCountExclusions(
  effectiveInput: TransferTaxInput,
  generalHouseAcquisitionDate?: Date,
) {
  const { appliedList: hceApplied, new994Detail, unsold989Detail, details: hceDetails } = resolveHouseCountExclusion(
    effectiveInput.reductions,
    {
      generalHouseAcquisitionDate: generalHouseAcquisitionDate ?? effectiveInput.acquisitionDate,
      transferDate: effectiveInput.transferDate,
      mergeOrder: new994MergeOrderOf(effectiveInput),
    },
  );
  const specialDeclared = resolveSpecialHouseExclusions(
    effectiveInput.specialHouseExclusions,
    effectiveInput.transferDate,
  );
  /**
   * 조특법(§99의4·§98의9·보유 감면주택 선언)으로 이미 주택 수에서 빠진 행은 상속주택 제외 후보에서 뺀다 — 한 주택은 한 번만 뺀다(NH-13 ·
   * 사용자 결정 Q-1 A·Q-10 a). 이렇게 만든 `inheritedExclusion`이 **실효** 상속 제외라 개수 소비처(STEP 0.9·중과 15호 ① 요소·근거 라벨·
   * 판정 메뉴 명세)가 모두 이 값을 그대로 쓴다. 인구감소지역(§71의2①)은 아래에서 이 결과를 보고 겹치는 행을 스스로 뺀다.
   */
  const inheritedExclusion = resolveInheritedHouseExclusionFromInput(
    effectiveInput,
    new Set(collectKnownHouseExclusionIds({ hceApplied, specialEntries: specialDeclared.entries })),
  );
  /**
   * 조특법 §71의2① 인구감소지역주택 — 선언이 아니라 **명부에서 도출**한다(결정 #42). 같은 행을 다른 제외가 이미 뺐으면 한 번만 뺀다.
   * 결과 항목은 보유 감면주택 항목 뒤에 이어 붙여(`entries`) 주택 수 제외 개수·행 id·중과 15호 확인 조문·명세 표시가 한 갈래로 읽게 한다.
   */
  const popDecline = resolvePopulationDecline71_2FromInput(effectiveInput, {
    ids: new Set(
      collectKnownHouseExclusionIds({
        hceApplied,
        specialEntries: specialDeclared.entries,
        inheritedExcludedHouses: inheritedExclusion.excludedHouses,
      }),
    ),
    count: hceApplied.length + specialDeclared.excludedCount + inheritedExclusion.excludedCount,
  });
  const specialHouseExclusionDetail = {
    entries: [...specialDeclared.entries, ...withoutDecreePending(popDecline).entries],
    excludedCount: specialDeclared.excludedCount + popDecline.excludedCount,
  };
  // §155④⑤ × ⑳ — 합가 상대 쪽 임대 행(`one-house/merge-rental-carveout.ts`). 비과세·중과 15호 ① 요소가 함께 뺀다. 중과 주택 수 자체는 그대로다.
  const mergeRentalRowId = effectiveInput.mergeRentalCarveout?.rentalRowId;
  const mergeRentalExcluded = mergeRentalRowId ? 1 : 0;
  const specialActExcludedCount = hceApplied.length + specialHouseExclusionDetail.excludedCount + mergeRentalExcluded;
  const popUnconfirmed = popDecline.entries.filter((e) => e.article === POP_DECLINE_71_2_ARTICLE && !e.eligible && e.unconfirmed);
  /**
   * 재고주택(집행기준 89-154-5) — 위 모든 제외(조특법·상속·인구감소지역·합가 상대 임대 행)가 이미 뺀 행은 건너뛴다(한 주택은 한 번만).
   * 비과세 판정 한정 — 중과 주택 수는 불변이라 아래 `knownHouseExclusionHouseIdsExInventory`에는 이 행이 들지 않는다(R1).
   */
  const nonInventoryExcludedIds = collectKnownHouseExclusionIds({
    hceApplied,
    specialEntries: specialHouseExclusionDetail.entries,
    inheritedExcludedHouses: inheritedExclusion.excludedHouses,
  }).concat(mergeRentalRowId ? [mergeRentalRowId] : []);
  const inventoryExclusion = resolveInventoryHouseExclusion(effectiveInput, new Set(nonInventoryExcludedIds));
  return {
    /** 조특법 §71의2① 후보 중 모름·미답·해석 미확보로 불성립한 것 — 결론을 가를 때만 확인 필요를 알리는 재료 */
    popDecline71_2Unconfirmed: popUnconfirmed.length > 0 ? { reasons: popUnconfirmed.map((e) => e.reason ?? "") } : undefined,
    hceApplied,
    new994Detail,
    unsold989Detail,
    hceDetails,
    specialHouseExclusionDetail,
    inheritedExclusion,
    /** 조특법(§99의4·§98의9·보유 감면주택)으로 뺀 수 */
    specialActExcludedCount,
    /**
     * 비과세 판정 주택 수에서 뺀 **실효** 총수 = 조특법으로 뺀 수 + 상속 실효 수. 같은 행이 조특법과 상속에 함께 걸려도 한 번만 센다
     * (상속 풀이 조특법 행을 후보에서 이미 뺐다 — `inheritedExclusion`). STEP 0.9·판정 메뉴 명세 `countedForExemption`이 같은 값을 쓴다.
     */
    exclusionTotal: specialActExcludedCount + inheritedExclusion.excludedCount + inventoryExclusion.excludedCount,
    mergeRentalExcluded,
    /** 재고주택(`isInventoryHouse`) 제외 — 비과세 판정 한정. `specialActExcludedCount`·`inheritedExclusion`에는 들지 않는다 */
    inventoryExclusion,
    /**
     * 주택 수에서 빠진 명부 행 id — 채택 출처와 무관하다(§155⑥⑦⑧ 상대방 대조가 이 목록을 본다 · NH-12). 합가 전 구성 판정(PR-3)도
     * 이 목록으로 명부에서 뺄 행을 정한다. 세 출처 중 houseId가 있는 것만, 같은 id는 한 번만 담는다.
     * **비과세 쪽 소비처 전용** — 재고주택 행을 포함한다. 중과 쪽(15호 ① 요소)은 아래 `…ExInventory`를 쓴다.
     */
    knownHouseExclusionHouseIds: [
      ...new Set([...nonInventoryExcludedIds, ...inventoryExclusion.excludedHouses.map((h) => h.houseId)]),
    ],
    /**
     * 중과(§167의10①15호 ① 요소) 쪽으로 넘기는 제외 행 id — 재고주택 행을 **뺀** 목록(중과 주택 수 불변 · R1). 이 목록으로 의제가 서지 않으면
     * 위 `knownHouseExclusionHouseIds`(재고 포함)로 다시 판정한다(SR1225-45 — `resolveSurchargeDeemedOneHouseDetail`).
     * 15호 ① 요소의 주택 수(`surcharge15HouseCount`)는 재고를 빼지 않으므로, id만 빼 넘기면 `resolveMergeComposition`이 행 수와 주택 수를
     * 대조하다 `roster_missing`으로 떨어진다(`merge-composition.ts:226-237`).
     */
    knownHouseExclusionHouseIdsExInventory: [...new Set(nonInventoryExcludedIds)],
    ...verifiedSpecialAct15Exclusions(specialHouseExclusionDetail, hceApplied),
  };
}

/**
 * 조특법 제외 중 15호·13호의 「「조세특례제한법」에 따라 … 1개의 주택을 소유하고 있는 것으로 보거나」에
 * 든다고 **해석으로 확인된** 조문만 (E-14a) — `SPECIAL_ACT_15HO_VERIFIED_ARTICLES`. 단건·겸용 공용.
 *
 * 두 축을 같은 목록과 대조한다 — 보유 감면주택(STEP 0.95 `entries[].article`)과 §99의4·§98의9(STEP 0.9
 * `hceApplied[].id`). 🔴 종전에는 앞의 것만 대조해 §99의4·§98의9 제외는 늘 「미확인」으로 셌다(2026-10-04).
 */
export function verifiedSpecialAct15Exclusions(
  detail: SpecialHouseExclusionResolution,
  hceApplied: ReadonlyArray<{ id: string; legalBasis: string }>,
): {
  /** 확인된 조문으로 뺀 수 */
  specialActVerified15Count: number;
  /** 그 조문의 인용(표시용) — 중과 배제 사유 detail이 적는다 */
  specialActVerified15Basis: string[];
} {
  const verified = [
    ...hceApplied.filter((d) => SPECIAL_ACT_15HO_VERIFIED_ARTICLES.has(d.id)),
    ...detail.entries.filter((e) => e.eligible && SPECIAL_ACT_15HO_VERIFIED_ARTICLES.has(e.article)),
  ];
  return {
    specialActVerified15Count: verified.length,
    specialActVerified15Basis: verified.map((e) => e.legalBasis),
  };
}

/**
 * 영 §167의10①15호 등 ① 요소 — **확인된** 조특법 감면주택 제외만으로 양도 주택 하나가 남았는가 (E-14a).
 * 상속(§155②③) 제외와 섞이면 열지 않는다(확인 필요). 단건(`resolveSurchargeDeemedOneHouseDetail`)과 겸용이 같은 술어를 쓴다.
 */
export function specialActHouseExclusionBasis(p: {
  isOneHousehold: boolean;
  /** `surcharge15HouseCount`의 값(확인 인자 포함) */
  houseCount: number;
  inheritedExcludedCount: number;
  specialActVerified15Count: number;
  specialActVerified15Basis: string[];
}): { basis: DeemedOneHouseBasis; source: string } | undefined {
  return p.isOneHousehold && p.houseCount === 1 && p.specialActVerified15Count > 0 && p.inheritedExcludedCount === 0
    ? { basis: "special_act_house_exclusion", source: p.specialActVerified15Basis.join("·") }
    : undefined;
}

/**
 * 영 §167의10①15호·§167의3①13호의 「「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로
 * 보거나」에 드는 것으로 **해석이 확인된** 보유 감면주택 조문 (E-14a).
 *
 * - 서면-2023-부동산-0197(부동산납세과-1627, 2023.6.22.) — 조특법 §99의2① 감면주택(A)과 상속주택(B) 보유,
 *   B 양도: 「…A주택은 해당 거주자의 소유주택으로 보지 아니하는 것입니다」 · 「…같은 영 제154조제1항의 요건을
 *   모두 충족하는 경우에는 같은 영 제167조의10제1항제15호에 따라 중과세율을 적용하지 아니하며 장기보유특별공제도
 *   적용할 수 있는 것입니다」.
 * - 아래 조문은 조특법 본문이 §99의2②와 **같은 문형**이다(조특법 MST 284389 실독): 「「소득세법」 제89조제1항
 *   제3호를 적용할 때 제1항을 적용받는 …주택은 해당 거주자의 소유주택으로 보지 아니한다」 — §98의2④·§98의3③·
 *   §98의5②·§98의6②·§98의7②·§98의8②·§99의2② · §99②·§99의3②(「…2007년 12월 31일까지 양도하는 경우에만」).
 * - §97②(「「소득세법」 제89조제1항제3호를 적용할 때 임대주택은 그 거주자의 소유주택으로 보지 아니한다」)·
 *   §97의2②(「…제97조제2항부터 제4항까지의 규정을 준용한다」)도 같은 문형이다(MST 284389 실독 2026-10-02).
 *   §97을 15호·13호에 직접 적용한 해석은 찾지 못했다(taxlaw.nts 검색) — 위 조문들과 같은 기준(같은 문형 +
 *   부동산납세과-1627)으로 넣는다. ⚠️ 중과 **주택 수**에서 빼는 것이 아니다 — 영 §167의3① 본문 괄호는 주택 수
 *   불산입을 1호·12호로 한정하고 §97 임대주택(3호)은 산입된다. 여기서 여는 것은 13호·15호 **배제 사유**뿐이다.
 *
 * - §98의9(준공후미분양)·§99의4(농어촌·고향주택) — `resolveHouseCountExclusion`(STEP 0.9) 축이라 키가 감면 종류
 *   (`hceApplied[].id`)다. 문형은 위와 다르다 — §98의9① 「… 그 준공후미분양주택을 해당 1세대의 소유주택이 아닌 것으로
 *   보아 같은 법 제89조제1항제3호를 적용한다」 · §99의4① 「… 그 농어촌주택등을 해당 1세대의 소유주택이 아닌 것으로 보아
 *   「소득세법」 제89조제1항제3호를 적용한다」(MST 284389). 두 조문에 15호·13호를 적용한 직접 해석은 찾지 못했다
 *   (국세청 검색 · 계획서 §9.3 E-14a).
 *   - §98의9 — **사용자 결정 2026-10-04** 「§98의9를 13호·15호 단독 축에서도 확인된 것으로」(§99의4와 같은 문형).
 *   - §99의4 — §98의9를 여는 근거가 「§99의4와 같은 문형」이라 함께 연다(리드 판단 2026-10-04 — 사용자 명시 결정은
 *     §98의9뿐). §99의4가 소유주택에서 빠진다는 해석은 서면-2016-법령해석재산-3686(「소유주택에서 제외되므로」) 등.
 *     1호·2호(농어촌·고향)는 같은 항의 한 문장으로 효과를 받는다.
 *
 * ⚠️ **직접 해석 없이 넣은 것**(확인 필요 고지 동반 — {@link SPECIAL_ACT_15HO_INTERPRETATION_PENDING_ARTICLES}):
 * - `unsold_98` — 근거가 법률이 아니라 조특법 **시행령** §98②·⑥(「…다른 주택만을 기준으로 하여 「소득세법」
 *   제89조제1항제3호를 적용한다」)이다. 15호는 「「조세특례제한법」에 따라」라고만 한다. 직접 해석을 찾지 못했다.
 *   사용자 결정 Q-16 (a)(2026-11-08, 리뷰 US-52) — 든다고 보고 계산하되 결과에 「확인 필요」를 고지한다.
 *
 * §155⑳ 거주주택 구성 축(`RENTAL_RESIDENCE_VERIFIED_SPECIAL_ACT`)은 별도 목록이다 — 이 목록을 펼쳐 쓴다.
 */
export const SPECIAL_ACT_15HO_VERIFIED_ARTICLES: ReadonlySet<string> = new Set([
  "unsold_98",
  "unsold_98_2",
  "unsold_98_3",
  "unsold_98_5",
  "unsold_98_6",
  "unsold_98_7",
  "unsold_98_8",
  "unsold_99_2",
  "new_99",
  "new_99_3",
  "rental_97",
  "rental_97_2",
  "unsold_98_9",
  "new_99_4_rural",
  "new_99_4_hometown",
  // 조특법 §71의2① 인구감소지역주택 — 「…소유주택이 아닌 것으로 보아 …적용한다」로 §98의9와 같은 문형이다(결정 #42 하위 가 — §98의9 2026-10-04 결정 준용).
  //   이 조문에 13호·15호를 적용한 직접 해석은 찾지 못했다. 비과세는 1주택, 중과는 2주택으로 세는 고지 없는 과다과세를 피하려는 선택이다.
  "pop_decline_71_2",
]);

/**
 * 위 목록 중 **직접 해석 없이** 포함한 조문 — 결과에 「확인 필요」를 고지한다(Q-16 a · 리뷰 US-52).
 * 목록 소속(계산)과 고지(표시)를 한 곳에서 갈라 카드·엔진 경고가 같은 술어를 쓴다.
 */
export const SPECIAL_ACT_15HO_INTERPRETATION_PENDING_ARTICLES: ReadonlySet<string> = new Set(["unsold_98"]);

/** 15호·13호 해당 여부가 해석으로 확정되지 않은 조문을 계산에 넣었다는 고지 — 해당 항목이 없으면 undefined. 세액 불변. */
export function special15HoPendingNotice(detail: SpecialHouseExclusionResolution | undefined): string | undefined {
  const pending = (detail?.entries ?? []).filter((e) => e.eligible && SPECIAL_ACT_15HO_INTERPRETATION_PENDING_ARTICLES.has(e.article));
  if (pending.length === 0) return undefined;
  return (
    `확인 필요: ${[...new Set(pending.map((e) => e.articleLabel))].join("·")} 감면주택(조세특례제한법 시행령 §98②·⑥)이 ` +
    "소득세법 시행령 §167의10①15호·§167의3①13호의 「「조세특례제한법」에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 …」에 " +
    "드는 것으로 보고 중과 판정을 했습니다. 법은 소유주택 제외를 시행령에 위임했고 이 조문에 15호·13호를 직접 적용한 해석을 확인하지 못했습니다."
  );
}

/**
 * 영 §167의10①15호(·§167의3①13호) **① 요소** 판정용 세대 주택 수 (E-14).
 *
 * 비과세 E-3이 보는 값(`exemptionJudgeInput.householdHousingCount` — §155②③·조특법 제외 후)과 같다.
 * 단 **확인되지 않은 조특법 제외**(조특령 §98②·⑥ 등 — `SPECIAL_ACT_15HO_VERIFIED_ARTICLES` 밖)가 섞인 채 2 미만이
 * 되는 경우는 그 조특법 주택을 센 값을 쓴다 — 15호의 「「조세특례제한법」에 따라 … 1개의 주택을 소유하고 있는 것으로
 * 보거나」에 드는지 확인되지 않았다(확인 필요) ⇒ 그 축은 종전 동작(조특법 주택이 주택 수에 남은 채 §155 의제를
 * 판정)을 유지한다.
 *
 * E-14a — **해석으로 확인된** 조특법 제외(`verifiedSpecialActExcludedCount` — `SPECIAL_ACT_15HO_VERIFIED_ARTICLES`:
 * 보유 감면주택 같은 문형 조문(부동산납세과-1627) · §98의9·§99의4(2026-10-04))는 빼고 센다. 그래서 그 제외만으로
 * 1이 되면 1이다.
 * 생략하면 0 — 종전 동작과 같다(겸용 경로가 그렇게 부른다).
 */
export function surcharge15HouseCount(
  householdHousingCount: number,
  inheritedExcludedCount: number,
  specialActExcludedCount: number,
  verifiedSpecialActExcludedCount = 0,
): number {
  const withoutInherited = Math.max(householdHousingCount - inheritedExcludedCount, 0);
  const exemptionCount = Math.max(withoutInherited - specialActExcludedCount, 0);
  const unverified = specialActExcludedCount - verifiedSpecialActExcludedCount;
  if (unverified > 0 && exemptionCount < 2) {
    return Math.max(withoutInherited - verifiedSpecialActExcludedCount, 0);
  }
  return exemptionCount;
}

/**
 * 영 §167의10①15호(구 13호) ① 요소 — §155②③(상속주택 + 일반주택)으로 「국내에 1개의 주택을 소유하고 있는
 * 것으로 보아 제154조제1항이 적용되는 주택」인가 (E-14).
 *
 * §155②③ 제외 뒤 1주택이면 ①·④⑤·⑦ 어느 의제 분기에도 걸리지 않으므로 경로를 따로 둔다. 조특법 제외가
 * 섞이면 열지 않는다(`surcharge15HouseCount` 주석 — 확인 필요). 구 13호 신설(대통령령 제31442호) 전
 * 양도분은 경로 없음.
 *
 * 단건(`resolveSurchargeDeemedOneHouse`)과 겸용(`calcMixedUseTransferTax`, E-14d)이 **같은 술어**를 쓴다.
 */
export function inheritedGeneralHouseSurchargeBasis(p: {
  isOneHousehold: boolean;
  /** `surcharge15HouseCount`의 값 */
  houseCount: number;
  inheritedExcludedCount: number;
  specialActExcludedCount: number;
  /**
   * 그중 **해석으로 확인된** 조특법 제외 수(`SPECIAL_ACT_15HO_VERIFIED_ARTICLES`). 조특법 제외가 전부 확인된 것이면 상속 제외와
   * 섞여도 연다(#16 하위 2 · E-14a 잔여 — 상속주택 + 조특법 감면주택 보유 상태의 일반주택 양도를 비과세로 본 회신:
   * 서면-2022-부동산-1896·서면-2017-부동산-1480). 생략하면 0 — 종전 동작(섞이면 열지 않는다)과 같다.
   */
  specialActVerified15Count?: number;
  transferDate: Date;
}): DeemedOneHouseBasis | undefined {
  return p.isOneHousehold &&
    p.houseCount === 1 &&
    p.inheritedExcludedCount > 0 &&
    p.specialActExcludedCount === (p.specialActVerified15Count ?? 0) &&
    p.transferDate >= INHERITED_GENERAL_HOUSE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE
    ? "inherited_general_house"
    : undefined;
}

/**
 * 영 §167의10①15호·§167의3①13호 ① 요소 — §155②③ 상속주택 제외 또는 조특법 제외로 **2주택이 된** 세대의
 * §155⑥(문화유산 주택)·⑧(수도권 밖 부득이 주택) 1주택 의제 (#16 · G8-3).
 *
 * 비과세 E-3.6·E-3.7이 쓰는 술어(`qualifiesCulturalHeritageHouse`·`qualifiesUnavoidableOutsideCapital`)를 **그대로** 부른다 —
 * 같은 사실에서 비과세는 1주택 의제, 중과는 3주택 중과로 갈리던 불일치를 없앤다. 제외가 없는 단독 2주택은 열지 않는다:
 * 종전대로 §167의3①6호·§167의10①10호(⑥)와 §167의10①4호 슬롯(⑧)이 받는다(배제 사유 라벨 불변).
 * ②③을 동시에 제외해 세 특례가 되는 세대는 술어가 막는다(`inheritedBothPoolsExcluded`). 중과 엔진이 ② 요소
 * (§154① 충족)와 양도일 연혁(2주택 2023.2.28.~ · 3주택+ 2021.2.17.~)을 따로 건다.
 * 단건(`resolveSurchargeDeemedOneHouseDetail`)과 겸용이 같은 술어를 쓴다.
 */
export function culturalOrUnavoidableDeemingBasis(p: {
  isOneHousehold: boolean;
  /** `surcharge15HouseCount`의 값 */
  houseCount: number;
  /** 제외 전 원시 세대 주택 수 */
  rawHouseCount: number;
  inheritedExcludedCount: number;
  specialActExcludedCount: number;
  transferDate: Date;
  culturalHeritageHouse: TransferTaxInput["culturalHeritageHouse"];
  /** ⑥ 선언 행 id — 이미 주택 수에서 빠진 행이면 특례 상대방으로 쓰지 않는다(NH-12). */
  culturalHeritageHouseId?: TransferTaxInput["culturalHeritageHouseId"];
  unavoidableOutsideCapitalHouse: TransferTaxInput["unavoidableOutsideCapitalHouse"];
  /** 주택 수에서 빠진 명부 행 id(`resolveExemptionHouseCountExclusions`의 `knownHouseExclusionHouseIds`). */
  knownHouseExclusionHouseIds?: TransferTaxInput["knownHouseExclusionHouseIds"];
}): DeemedOneHouseBasis | undefined {
  if (!p.isOneHousehold || p.rawHouseCount <= p.houseCount) return undefined;
  if (p.inheritedExcludedCount + p.specialActExcludedCount <= 0) return undefined;
  const count = {
    householdHousingCount: p.houseCount,
    inheritedHouseExclusionCount: p.inheritedExcludedCount,
    knownHouseExclusionHouseIds: p.knownHouseExclusionHouseIds,
  };
  if (
    qualifiesCulturalHeritageHouse({
      ...count,
      culturalHeritageHouse: p.culturalHeritageHouse,
      culturalHeritageHouseId: p.culturalHeritageHouseId,
    })
  ) {
    return "cultural_heritage_house";
  }
  if (
    qualifiesUnavoidableOutsideCapital({
      ...count,
      transferDate: p.transferDate,
      unavoidableOutsideCapitalHouse: p.unavoidableOutsideCapitalHouse,
    })
  ) {
    return "unavoidable_outside_capital_house";
  }
  return undefined;
}

/**
 * STEP 0.9 + 0.95 실행 — 비과세 판정용 유효 주택수(exemptionJudgeInput) 산정 + step push.
 * @param steps 계산 step 배열 (in-place push)
 */
export function runHouseCountExclusionStep(
  effectiveInput: TransferTaxInput,
  steps: CalculationStep[],
  /**
   * §99의4①·§98의9①의 「취득 전에 보유하던 다른 주택」 판정용 일반주택 취득일 (D4-05).
   *
   * `effectiveInput.acquisitionDate`를 쓰면 **이월과세 시나리오 A** 재귀 계산에서
   * 증여자 취득일(`carryover.ts` `donorAcquisitionDate`)로 판정된다. 두 조문의 「보유」
   * 주체는 **1세대**이고, 소득세법 §97의2①은 취득가액만 의제할 뿐 취득시기를 의제하지
   * 않는다(보유기간 승계는 §95④·§104②의 별도 명문이며 이 요건에는 미적용).
   * STEP 0.45(중과 배제 선판정)가 이미 같은 이유로 원본 `input`을 쓴다.
   *
   * 미제공 시 `effectiveInput.acquisitionDate`로 폴백한다(비-이월과세 경로는 동일값).
   */
  generalHouseAcquisitionDate?: Date,
) {
  // STEP 0.9: §99의4·§98의9 주택수 제외 (소법 §89①3호 의제) — 각 1채씩(D4-01),
  // 비과세·12억 안분·LTHD 표2에 유효 주택수 반영. 중과는 §167의3 별개 — 원본(R-D).
  // STEP 0.95 (P5 모드 2): 보유 감면주택 N-way 주택수 제외 — 7개 조문 ② + §98 령②·⑥ + §99②.
  // 비과세(§89①3호) 판정 주택수만 차감 — 중과 주택수는 원본 유지 (R-D).
  // §155②③ 상속·공동상속주택 비과세 주택수 제외 (2-A2) — 단독(§155②)·공동소수지분(§155③) 풀 분리, 각 최대 1채.
  // 양도(일반)주택이 상속개시 2년내 피상속인 증여분이면 §155② 풀(단독상속·최대지분 공동상속)만 게이트-오프(L-11 — ③ 소수지분 풀 무관). 최대지분은 주택 수 산입을 유지하고 ② 요건으로 제외 판정(결정 #6). 중과 주택수는 불변(R-D).
  // 🔑 selling id 폴백 규칙은 `resolveInheritedHouseExclusionFromInput` 안에만 둔다 —
  //    불성립 사유 안내(`collectInheritedUnmet`)가 같은 후보 집합을 봐야 하기 때문.
  const {
    hceApplied,
    new994Detail,
    unsold989Detail,
    hceDetails,
    specialHouseExclusionDetail,
    inheritedExclusion,
    inventoryExclusion,
    knownHouseExclusionHouseIds,
    popDecline71_2Unconfirmed,
    exclusionTotal: totalExcluded,
  } = resolveExemptionHouseCountExclusions(effectiveInput, generalHouseAcquisitionDate);
  // knownHouseExclusionCount·knownHouseExclusionHouseIds — §155④⑤ 합가 전 구성 판정
  // (`resolveMergeComposition`)이 명부 행 수와 판정 주택수의 불일치를 「알려진 제외로 설명됨
  // (행까지 특정되면 그 행을 빼고 판정 · PR-3)」과 「입력 누락(불성립)」으로 가르는 echo.
  const exemptionJudgeInput = {
    ...effectiveInput,
    ...(totalExcluded > 0
      ? { householdHousingCount: Math.max(effectiveInput.householdHousingCount - totalExcluded, 0) }
      : {}),
    knownHouseExclusionCount: totalExcluded,
    inheritedHouseExclusionCount: inheritedExclusion.excludedCount,
    inheritedHouseExclusionDetail: inheritedExclusion,
    knownHouseExclusionHouseIds,
    popDecline71_2Unconfirmed,
  };
  // 둘 다 적격이면 §99의4 → §98의9 순으로 각각 1채씩 (D4-01) — 주택 수는 순차 체이닝
  let hceCursor = effectiveInput.householdHousingCount;
  for (const applied of hceApplied) {
    const after = Math.max(hceCursor - 1, 0);
    steps.push(buildHouseCountExclusionStep(applied, hceCursor, after));
    hceCursor = after;
  }
  if (specialHouseExclusionDetail.excludedCount > 0) {
    // 표시는 **증분 체이닝**이다 (D4-07) — 형제 step 둘이 지키는 규약을 감면주택 행만
    // 이탈해 `exemptionJudgeInput.householdHousingCount`(= 원본 − hce − 감면주택 − 상속)를
    // 자기 몫으로 찍고 있었다. 진입 주택수 = 원본 − hce, 나가는 값 = 그 값 − 감면주택수.
    const specialBefore = Math.max(effectiveInput.householdHousingCount - hceApplied.length, 0);
    const specialAfter = Math.max(specialBefore - specialHouseExclusionDetail.excludedCount, 0);
    steps.push({
      label: "보유 감면주택 주택수 제외 (§89①3호 의제)",
      formula: `${specialHouseExclusionDetail.entries.filter((e) => e.eligible).map((e) => e.articleLabel).join(" · ")} — 주택수 ${specialBefore} → ${specialAfter} (비과세 판정 한정 — 중과 주택수 불변)`,
      amount: 0,
      legalBasis: specialHouseExclusionDetail.entries.filter((e) => e.eligible).map((e) => e.legalBasis).join(" · "),
    });
  }
  steps.push(
    ...buildInheritedExclusionSteps(
      inheritedExclusion,
      // 상속 제외 진입 시점 주택수 = 원본 − hce − 감면주택 (단독→공동 순 체이닝은 헬퍼가 처리)
      effectiveInput.householdHousingCount -
        hceApplied.length -
        specialHouseExclusionDetail.excludedCount,
    ),
  );
  steps.push(
    ...buildInventoryExclusionSteps(
      inventoryExclusion,
      // 재고주택 제외 진입 시점 주택수 = 원본 − hce − 감면주택 − 상속(풀 순서대로 체이닝)
      Math.max(
        effectiveInput.householdHousingCount -
          hceApplied.length -
          specialHouseExclusionDetail.excludedCount -
          inheritedExclusion.excludedCount,
        0,
      ),
    ),
  );

  return {
    exemptionJudgeInput,
    new994Detail,
    unsold989Detail,
    /**
     * §99의4·§98의9 **선언 전건**(행 id 포함) — 결과 카드가 「보유 주택 N」마다 그린다(계산기 계획서 Q-6).
     * `new994Detail`·`unsold989Detail`은 각 유형의 첫 선언이라 같은 유형 두 번째 행이 보이지 않았다.
     * **추가 반환일 뿐** 계산에는 쓰이지 않는다(세액 불변).
     */
    houseCountExclusionDetails: hceDetails.length > 0 ? hceDetails : undefined,
    specialHouseExclusionDetail,
    /**
     * 판정 메뉴(P4-2)의 「주택 수 산정」 명세용 — `buildOneHouseCountBreakdown`이 읽는다.
     * 종전에는 `steps`에 문자열로만 남고 구조화 결과가 밖으로 나오지 않았다.
     * **추가 반환일 뿐** 계산에는 쓰이지 않는다(세액 불변).
     */
    houseCountExclusion: { appliedList: hceApplied, new994Detail, unsold989Detail, details: hceDetails },
    inheritedExclusion,
    /** 재고주택 제외 — 판정 메뉴 명세(`buildOneHouseCountBreakdown`)가 읽는다. 추가 반환일 뿐 세액 불변 */
    inventoryExclusion,
  };
}

/**
 * 재고주택 주택수 제외 → 비과세 판정 산식 step. 근거는 집행기준(행정해석)이라 법령 본문이 정한 것으로 단정하지 않는다.
 * `before` = 재고 제외 진입 시점 주택수(조특법·상속 제외 후).
 */
export function buildInventoryExclusionSteps(result: InventoryHouseExclusionResult, before: number): CalculationStep[] {
  if (result.excludedCount === 0) return [];
  return [
    {
      label: "재고주택 주택수 제외",
      formula:
        `재고주택 ${result.excludedCount}채(주택신축판매업자·부동산매매업자의 재고자산인 주택) — 주택수 ${before} → ${Math.max(before - result.excludedCount, 0)} ` +
        "(비과세 판정 한정 — 중과 주택수 불변)",
      amount: 0,
      legalBasis: INVENTORY_HOUSE.EXEMPTION_BASIS,
    },
  ];
}
