/**
 * 감면주택 다주택 중과 배제의 근거 조문 — 세대 구성에 따라 달라진다(leaf: 엔진·결과 카드가 같은 값을 읽는다).
 * 순환 import 방지를 위해 legal-codes만 의존한다.
 */
import { MULTI_HOUSE } from "./legal-codes";

/** 중과 판정이 확정한 세대 구성 — 배제 근거 조문을 가르는 두 축(US-85). */
export interface SurchargeHousehold {
  /** 산입 조합원입주권·분양권 수(법 §104⑦2호·4호) */
  countedRightCount: number;
  /** 산입 주택·권리를 합한 유효 수(`MultiHouseSurchargeResult.effectiveHouseCount`) */
  effectiveHouseCount: number;
}

/**
 * 감면주택 중과 배제의 근거 조문 — 세대 구성에 따라 배제를 정하는 조항이 달라진다(소득세법 §104⑦ · US-85 · NH-82).
 * 감면주택의 정의 조항은 §98이 §167의3①3호, 나머지가 ①5호다.
 *   주택만 · 3 이상    → §167의3① 각 호 **직접**
 *   주택만 · 2주택     → §167의10①2호 **준용**(세대 구성을 모르는 기본값)
 *   주택 1 + 권리 1    → §167의11①2호 준용
 *   주택 + 권리 합 3 이상 → §167의4③2호 준용
 * 단일 소스: STEP 0.45 근거(`buildSurchargeExclusionStep`)와 결과 카드 문구가 모두 이 값을 읽는다.
 */
export function surchargeExclusionBasis(id: string | undefined, household?: SurchargeHousehold): string {
  const def = id === "unsold_98" ? MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS : MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS;
  const rights = household?.countedRightCount ?? 0;
  const threePlus = (household?.effectiveHouseCount ?? 0) >= 3;
  if (rights === 0 && threePlus) return def;
  const regime =
    rights > 0
      ? threePlus
        ? MULTI_HOUSE.HOUSE_RIGHT_3PLUS_REFERENCE_BASIS
        : MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_REFERENCE_BASIS
      : MULTI_HOUSE.TWO_HOUSE_167_3_REFERENCE_BASIS;
  return `${def}·${regime.replace(DECREE_PREFIX, "")}`;
}
const DECREE_PREFIX = "소득세법 시행령 ";

/**
 * MHS2612-MS-38 — 양도 주택 **자체**가 1호(지방 기준시가 3억 이하)일 때의 중과 배제 근거. 세대 구성(권리 수 × 유효 수)과 양도일로 고른다.
 *   주택만 · 3 이상 §167의3①1호 · 2주택 §167의10①1호 · 주택+권리 각 1 §167의11①3호·②(2024-02-29. 이후 ②1호) · 합 3+ §167의4③1호·②(이후 ②1호).
 * 시기 분기는 §167의4②·§167의11②의 「각 호」 재편(2024.2.29.)이다 — 그 전 판은 ② 본문 하나라 「1호」가 없다.
 * @param transferYmd 양도일(yyyy-MM-dd)
 */
export function lowPriceSelfBasis(hh: SurchargeHousehold, transferYmd: string): string {
  const split = transferYmd >= MULTI_HOUSE.LOW_PRICE_SELF_ITEM_SPLIT_FROM;
  const threePlus = hh.effectiveHouseCount >= 3;
  if (hh.countedRightCount > 0) {
    return threePlus
      ? split
        ? MULTI_HOUSE.LOW_PRICE_SELF_HOUSE_RIGHT_3PLUS_BASIS
        : MULTI_HOUSE.LOW_PRICE_SELF_HOUSE_RIGHT_3PLUS_BASIS_PRE_ITEM_SPLIT
      : split
        ? MULTI_HOUSE.LOW_PRICE_SELF_HOUSE_RIGHT_ONE_EACH_BASIS_ITEM_SPLIT
        : MULTI_HOUSE.LOW_PRICE_SELF_HOUSE_RIGHT_ONE_EACH_BASIS;
  }
  return threePlus ? MULTI_HOUSE.LOW_PRICE_SELF_THREE_HOUSE_BASIS : MULTI_HOUSE.LOW_PRICE_SELF_TWO_HOUSE_BASIS;
}

// MHS2612-MS-41 — 양도 주택 자신의 배제·2주택 전용 호를 세대 구성(권리 수 × 유효 수)으로 고른다. 권리 수는 호출부의 지역 변수를 넘긴다
// (배제 경로 결과 객체에는 `countedRightCount`가 실리지 않는다).
// 두 형식을 일부러 둔다(결정 D-6): 감면주택(`surchargeExclusionBasis`)은 정의 조항이 감면 종류를 가르므로 「정의·준용」으로 잇고,
// 2~8호의2 자기 배제는 detail 문장이 사유를 이미 말하므로 1+1은 준용 조항 단독(§167의10①2호 꼴과 같다), 합 3 이상은 정의 조항에 준용 조항을 붙인다.

/** 양도 주택 자신의 §167의3①2~8·8의2호 배제 근거 */
export function selfExclusionBasis(threeHouse: string, hh: SurchargeHousehold): string {
  const threePlus = hh.effectiveHouseCount >= 3;
  if (hh.countedRightCount > 0) {
    return threePlus
      ? `${threeHouse}·${MULTI_HOUSE.HOUSE_RIGHT_3PLUS_REFERENCE_BASIS.replace(DECREE_PREFIX, "")}`
      : MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_REFERENCE_BASIS;
  }
  return threePlus ? threeHouse : MULTI_HOUSE.TWO_HOUSE_167_3_REFERENCE_BASIS;
}

/** 2주택 전용 호(§167의10①3·4·7·9호)와 짝인 주택·권리 각 1개 세대의 호(§167의11①4·5·8·9호) */
export function twoRegimeBasis(
  kind: "unavoidable" | "outside_capital" | "litigation" | "small_house",
  hh: SurchargeHousehold,
): string {
  const rights = hh.countedRightCount > 0;
  switch (kind) {
    case "unavoidable":
      return rights ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_UNAVOIDABLE : MULTI_HOUSE.TWO_HOUSE_UNAVOIDABLE;
    case "outside_capital":
      return rights ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_OUTSIDE_CAPITAL : MULTI_HOUSE.TWO_HOUSE_OUTSIDE_CAPITAL;
    case "litigation":
      return rights ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_LITIGATION : MULTI_HOUSE.TWO_HOUSE_LITIGATION;
    case "small_house":
      return rights ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE : MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE;
  }
}

/** 유일한 일반주택 근거 — 주택만 §167의3①10호, 권리 세대 §167의4③4호 */
export function soleGeneralHouseBasis(hh: SurchargeHousehold): string {
  return hh.countedRightCount > 0 ? MULTI_HOUSE.HOUSE_RIGHT_3PLUS_ONLY_GENERAL : MULTI_HOUSE.THREE_HOUSE_EXCLUSION_SOLE;
}

/** 2주택 전용 배제 문구의 세대 표기 */
export function twoRegimeLabel(hh: SurchargeHousehold): string {
  return hh.countedRightCount > 0 ? "주택과 조합원입주권·분양권 각 1개 세대 중과배제" : "2주택 중과배제";
}

// MHS2612-P06-V3 — 주택·권리 각 1개 세대에서 **다른 주택**이 2주택 3·7·10호 사유에 해당하는 경로(양도 주택이 주택 수에서 빠진 세대 —
//   예: 공동상속주택 소수지분 양도). §167의11①에는 §167의10①10호(「제1호부터 제7호까지의 규정에 해당하는 주택을 제외하고 1개의 주택만」)에
//   대응하는 호가 없다. 사용자 결정 2026-12-08 (다)→(가): 직접 해석례를 찾지 못해 결론(중과 배제)은 유지하고, 근거를 2주택 조문 유추로 밝히며
//   확인 필요(`HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE`)를 싣는다. 조사 기록: docs/00-pm/multi-house-surcharge-menu-review-fixes/notes/p06-v3-ruling-search.md

/** 다른 주택 경로의 근거 — `twoHouseClause`는 다른 주택이 해당하는 2주택 호(3호·7호). 10호 단독(`only_general_two_house`)은 생략한다. */
export function houseRightOtherHouseAnalogyBasis(twoHouseClause?: string): string {
  const clauses = twoHouseClause ? `${twoHouseClause}·${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL}` : MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL;
  return `${clauses} 유추 — ${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS}에 대응 호 없음`;
}

/** 다른 주택 경로의 세대 표기 */
export const HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_LABEL = "주택과 조합원입주권·분양권 각 1개 세대 — 2주택 중과배제 유추";

/** 다른 주택 경로가 닿으면 결과 `warnings`에 싣는 확인 필요 — 판정 메뉴 「확인 필요」(narrative checks)와 계산기 중과 카드 경고가 함께 그린다. */
export const HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE =
  "주택과 조합원입주권·분양권을 각각 1개씩 보유한 세대에서 다른 주택이 소송·부득이한 사유·장기임대주택 등에 해당하는지에 따라 중과 배제 여부를 판정합니다. " +
  `이 세대의 중과 배제 조문(${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS})에는 그 주택을 제외하고 1개의 주택만 소유하는 경우의 호가 없어 ` +
  `2주택 세대의 조문(${MULTI_HOUSE.TWO_HOUSE_ONLY_GENERAL})을 유추 적용했습니다. ` +
  "국세청·기획재정부 해석례와 조세심판원 결정례를 찾아보았으나(2026.12.8. 검색) 이 세대 구성을 직접 다룬 사례는 확인하지 못했습니다 — 확인 필요.";

/** STEP 0.45 배제 단계 라벨 — 결과 카드가 이 단계의 근거(`legalBasis`)를 읽는 키(US-85). */
export const SURCHARGE_EXCLUSION_STEP_LABEL = "감면주택 다주택 중과 배제";

/** 결과 steps에서 STEP 0.45 근거를 꺼낸다 — 없으면(배제 안 됨·합산 경로) undefined. */
export function findSurchargeExclusionBasis(
  steps: ReadonlyArray<{ label: string; legalBasis?: string }> | undefined,
): string | undefined {
  return steps?.find((s) => s.label === SURCHARGE_EXCLUSION_STEP_LABEL)?.legalBasis || undefined;
}
