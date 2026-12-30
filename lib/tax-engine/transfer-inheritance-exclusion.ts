/**
 * §155②③ 상속주택·공동상속주택 비과세 주택수 제외 산정 (Tier 2-A2 + 단서·순위 게이트 완성)
 *
 * 일반주택 양도 시, 세대가 보유한 상속주택을 비과세 판정 주택수에서 제외한다.
 * - ② 풀(§155②): isInherited && (!isCoInherited || 최대지분자) → 적격 1채이면 제외 1채.
 *   최대지분자(isLargestCoInheritedShareholder === true)는 §155③ 단서로 공동상속주택을 **소유한 것으로 보는**
 *   사람이고, 그 주택에도 ②를 적용한다(결정 #6 · 서면-2016-부동산-4022 · 서면-2022-부동산-1083). **주택 수 산입은 유지**하되
 *   ② 요건(동일세대 단서·상속개시 당시 보유·2년 내 증여·순위)으로 판정한다.
 * - ③ 풀(§155③): isInherited && isCoInherited && 최대지분자 아님(소수지분) → 적격 1채이면 제외 1채.
 * - 양도(일반)주택이 상속개시 2년내 피상속인 증여분이면 §155② 풀(단독·최대지분)만 게이트-오프(L-11 —
 *   괄호가 「이하 이 항에서 "일반주택"」으로 ②에 한정되고 §155③ 소수지분에는 없다 · 법규과-1841 2022.6.21.).
 *
 * 적격(제외 후보) 게이트 2종 — 둘 다 통과해야 상속주택으로 인정(§155③도 단서 준용):
 * - 동거봉양 단서(§155② 단서): 상속개시 당시 피상속인과 동일세대(decedentSameHouseholdAtInheritance)
 *   이면 특례 배제. 단, 동거봉양 합가+합가 전 보유(parentalCareMergeInheritedHouse)면 예외로 인정.
 * - 순위(§155②1~4호): 피상속인 2주택↑ 중 순위상 상속주택 아니면(isRankingDisqualifiedInheritedHouse)
 *   부적격. (자기선언 — 엔진은 피상속인 전체 포트폴리오를 알 수 없음.)
 *
 * 각 풀 적격 2채↑는 선순위 특정 불가 → 보수적으로 제외 0(§155②·③ 원문상 인정 상속주택은 1채이나
 * 피상속인이 다르면 엔진이 우열을 못 정함). 순위 게이트로 하위순위를 배제하면 적격 1채만 남아 제외 1채.
 */
import type { HouseInfo, PresaleRight } from "./types/multi-house-surcharge.types";
import type { CalculationStep, TransferTaxInput } from "./types/transfer.types";
import { INHERITED_HOUSE } from "./legal-codes";
import {
  isDecedentGiftExclusionApplicable,
  qualifiesAsInheritanceGeneralHouse,
  type GeneralHouseRightAtInheritance,
} from "./data/inheritance-general-house-era";

/**
 * ② 풀 소속 — 단독상속 + 최대지분 공동상속(③ 단서로 본인 소유로 보는 주택). 소수지분은 ③ 풀이다.
 * 엔진·불성립 사유·폼 게이트(`generalHouseRightAtInheritanceVisible`)가 이 술어 하나를 쓴다(손술어 사본 금지).
 */
export function isSecondClausePoolHouse(
  h: Pick<HouseInfo, "isCoInherited" | "isLargestCoInheritedShareholder">,
): boolean {
  return !h.isCoInherited || h.isLargestCoInheritedShareholder === true;
}

/**
 * 1세대1주택 상속 특례가 「상속받은 주택」으로 보는 행 — 상속인이 아닌 사람이 유증·사인증여로 받은 행은 빠진다.
 * 「법정상속인이 아닌 자가 … 유증으로 취득한 주택은 … 상속받은 주택에 해당하지 아니함」(부동산거래관리과-307 — §155②).
 * §155③ · §156의2⑤⑦ · §156의3⑤는 직접 해석이 없어 같은 낱말로 읽고 확인 필요로 밝힌다(`collectInheritedUnmet`).
 * 1주택 쪽 소비 지점과 다주택 중과 §167의3①7호(`isSurchargeExemptInherited`) · §155② 의제(구 13호) · 공동상속 소수지분이 이 술어를 쓴다.
 * 보유기간 기산(`multi-house-surcharge-holding-start.ts`)과 조특법 §71의2는 `isInherited`를 그대로 읽는다.
 * SR1225-35 — 토지 · 상가를 상속받아 출자해 완공된 주택(`inheritedAsNonHouse`)도 빠진다: 영 §155② 「상속받은 주택[조합원입주권 또는 분양권을
 * 상속받아 사업시행 완료 후 취득한 신축주택을 포함하며 …]」의 문언에 없다(「모름」도 특례를 적용하지 않는다).
 */
export function isHeirInheritedHouse(h: Pick<HouseInfo, "isInherited" | "nonHeirBequest" | "inheritedAsNonHouse">): boolean {
  return h.isInherited === true && h.nonHeirBequest !== true && h.inheritedAsNonHouse === undefined;
}

/**
 * SR1225-35 — 토지 · 상가를 상속받아 출자한 완공 주택 고지(1주택 불성립 사유 · 다주택 중과 판정 경고가 같은 문장을 쓴다).
 * 인가일을 입력하지 않은 행(`"unknown"`)이 있으면 인가일 안내를 덧붙인다.
 */
export function inheritedAsNonHouseNotice(rows: readonly Pick<HouseInfo, "inheritedAsNonHouse">[]): string {
  const unknown = rows.some((h) => h.inheritedAsNonHouse === "unknown");
  return (
    `토지 · 상가를 상속받아 재개발 · 재건축에 출자해 완공된 주택은 상속받은 주택(${INHERITED_HOUSE.EXEMPTION_SOLE_BASIS} — 조합원입주권 · 분양권을 상속받아 완공된 주택은 포함)으로 보지 않아 ` +
    "상속주택 특례를 적용하지 않았습니다. 상속받은 토지 위에 주택이 있었거나 주택 · 조합원입주권을 상속받았다면 출자한 자산을 주택으로 입력하세요 — 확인이 필요합니다." +
    (unknown ? " 관리처분계획 인가일을 입력하면 상속받은 것이 토지 · 상가인지 조합원입주권인지 판정합니다." : "")
  );
}

/**
 * §156의2⑥⑦ · §156의3④⑤ 「상속받은 조합원입주권·분양권」으로 보는 권리 행 — 수유자 행은 빠진다(주택 행 `isHeirInheritedHouse`와 같은 선).
 * 직접 해석이 없어 §89② 판정 사유에 확인 필요로 밝힌다(`withClause2TraceNotes`). 계획서 `docs/00-pm/non-heir-bequest-followups.plan.md` §1 C.
 */
export function isHeirInheritedRight(r: Pick<PresaleRight, "isInherited" | "nonHeirBequest">): boolean {
  return r.isInherited === true && r.nonHeirBequest !== true;
}

/** UTC 달력일 키 — date-coerce 운영 경로(UTC 자정)와 같은 규약. */
const dayKey = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

export interface InheritedHouseExclusionResult {
  /** §155② 풀(단독상속 + 최대지분 공동상속) 상속주택 제외 수 (0 또는 1) */
  soleExcludedCount: number;
  /** §155③ 공동상속(소수지분) 주택 제외 수 (0 또는 1) */
  coExcludedCount: number;
  /** 합계 (0~2) */
  excludedCount: number;
  /** §155② 단서(동일세대·비동거봉양)로 제외 배제된 상속주택 수 — 표시용 */
  sameHouseholdDisqualifiedCount: number;
  /** 피상속인과 같은 세대였는지 모르거나 답하지 않아 제외 배제된 상속주택 수(#42-2 — 모름 = 불성립 + 확인 필요) — 표시용 */
  householdUnconfirmedCount: number;
  /** §155②1~4호 순위 부적격으로 제외 배제된 상속주택 수 — 표시용 */
  rankingDisqualifiedCount: number;
  /**
   * **어느 주택이** 제외됐는지 — 판정 메뉴(P4-2) 「주택 수 산정」 명세용.
   *
   * 종전에는 개수만 냈다. 개수만으로는 화면이 「3채 중 1채 제외」까지만 말할 수 있고
   * 「어느 행이 왜 빠졌는지」를 못 보여준다. **세액과 무관한 표시 축**이며,
   * `excludedCount`는 여기 길이와 항상 같다(아래에서 함께 만든다).
   */
  /** `basis` "sole" = ② 풀(단독상속·최대지분 공동상속), "co_inherited" = ③ 풀(소수지분). 최대지분 여부는 행에서 도출한다. */
  excludedHouses: Array<{ houseId: string; basis: "sole" | "co_inherited" }>;
  /**
   * 게이트 2종을 통과한 **적격** 상속주택 수 — 풀별. **표시용**이며 계산에는 쓰이지 않는다.
   *
   * 🔑 `soleExcludedCount`만으로는 「적격이 0채」와 「적격이 2채 이상이라 선순위를 특정하지
   *    못해 제외 0」을 **구별할 수 없다**. 둘은 납세자에게 전혀 다른 사실이라
   *    (앞은 해당 없음, 뒤는 「입력을 더 좁히면 제외된다」) 불성립 사유 안내가 이 값을 읽는다.
   *    여기서 내보내지 않으면 안내 쪽이 같은 필터를 다시 쓰게 되어 두 벌이 된다.
   */
  eligibleSoleCount: number;
  eligibleCoMinorityCount: number;
  /**
   * OH-12 — 양도 주택이 「상속개시 당시 보유한 주택」이 아니라서(§155② 괄호, 2013-02-15 이후 취득분)
   * 단독상속 제외가 배제된 상속주택 수. **표시용**(불성립 사유 안내) — 계산은 위 필드가 이미 반영했다.
   */
  generalHouseNotHeldCount: number;
  /**
   * 상속개시일을 몰라 §155② 괄호(「상속개시 당시 보유한 주택」)를 판정하지 못해 단독상속 제외를 배제한 상속주택 수.
   * **표시용**. 「모름」은 그 사실이 있어야 성립하는 특례를 불성립으로 본다(사용자 결정 2026-10-04). ⑧·⑫가
   * 상속개시일을 필수로 받아 route로는 도달하지 않는다 — 엔진 직접 호출 방어다.
   */
  inheritedDateUnknownCount: number;
  /**
   * D6 — 양도하는 주택도 상속주택이고 **같은 상속**(상속개시일이 같은 날 — 같은 상속 사건의 대리 지표)으로 받은
   * 상속주택 수. §155②는 「일반주택을 양도하는 경우」, §155③은 「공동상속주택 외의 다른 주택을 양도하는 때」다 —
   * 같은 상속으로 받은 두 주택 중 하나를 양도하면 다른 하나를 주택 수에서 빼지 않는다(서면-2015-부동산-1134 ·
   * 조심-2018-서-3806). 서로 다른 상속(상속개시일이 다른 날)이면 먼저 상속받은 주택을 양도해도 적용한다
   * (집행기준 89-155-9). **표시용** — 계산은 위 필드가 이미 반영했다.
   */
  sameInheritanceAsSoldCount: number;
  /**
   * 순위 부적격 선언(`rankingDisqualifiedCount`) 중 §155③ 소수지분 행 수 — **표시용**. 개정 전(2017.2.3. 전) §155③에는 순위
   * 요건이 없어서(`data/co-inherited-ranking-clause-era.ts`) 불성립 사유 문구가 조문을 가르는 데 쓴다.
   */
  rankingDisqualifiedCoMinorityCount: number;
  /**
   * 동일세대 게이트를 통과했지만 엔진이 **제외하지 않은** §155③ 소수지분 행 id — 적격이 2채 이상이라 선순위를 특정하지 못했거나
   * 순위 부적격 선언으로 빠진 행이다. **표시용**(결정 #10 양론 카드 감지의 단일 소스) — 계산은 위 필드가 이미 반영했다.
   */
  unexcludedCoMinorityHouseIds: string[];
  /**
   * 조특법으로 이미 주택 수에서 빠져(§99의4 등) 상속주택 제외 후보에서 **뺀** 행 id — 게이트 2종을 통과한 상속주택이라 이 규정이 없었다면
   * 제외 후보였을 행만 담는다. **표시용**(NH-13 — 한 주택은 한 번만 뺀다). 산식 step·판정 메뉴 명세가 「추가 차감하지 않음」을 말한다.
   */
  coveredBySpecialActHouseIds: string[];
}

/** OH-12 — §155② 괄호 「일반주택」 한정 판정에 쓰는 양도 주택 사실. 미전달이면 이 게이트를 보지 않는다. */
export interface InheritanceGeneralHouseFacts {
  acquisitionDate: Date;
  transferDate: Date;
  rightAtInheritance?: GeneralHouseRightAtInheritance;
  /** E-8 — 승계조합원 신축주택의 입주권 승계 취득일(있으면 `acquisitionDate`는 준공일). */
  successorRightAcquisitionDate?: Date;
}

/**
 * 동거봉양 단서(§155② 단서) 게이트 — 별도세대이거나 동거봉양 합가 전 보유분이면 통과.
 * 연혁: 단서는 2010.2.18.(대통령령 제22034호) 신설·부칙 제3조 양도분부터지만 **그 전 양도분에도 연혁 없이 적용한다** —
 * 조세심판관합동회의 조심2009서2497(2010.3.10. — 2009.4.30. 양도, 동일세대원 상속은 상속 이전부터 이미 1세대 2주택이라
 * §155② 대상 아님) · 대법원 2009두9772(2009.9.10. 심리불속행), 제22034호 개정이유도 「불분명한 점 … 분명히 함」.
 * 합동회의 전 반대 심판례(국심2005서4430 · 조심2009서2646)는 따르지 않는다(사용자 결정 2026-10-07, 평가셋 `T001-era`).
 * D17 — 별도세대에서 받은 상속주택을 동일세대원이 재상속했으면 상속주택 지위를 이어받아 통과한다(해석 5건 —
 * `HouseInfo.reInheritedFromSeparateHousehold`). 재상속이면 일반주택 「상속개시 당시 보유」 괄호의 기준일이 최초 상속인지
 * 재상속인지는 확인되지 않아 입력된 상속개시일(재상속일)로 보고 판정 보류를 고지한다(`era-undetermined.ts`).
 * 중과 7호(「제155조제2항에 해당하는 상속받은 주택」)도 이 게이트를 쓴다 — 단일 소스(D16).
 * §155⑦1호 상속 농어촌주택도 같다(단서 괄호 「이하 제3항, 제7항제1호 … 에서 같다」 — D7, `qualifiesRuralHouse`).
 */
export function passesHouseholdGate(
  h: Pick<
    HouseInfo,
    "decedentSameHouseholdAtInheritance" | "decedentHouseholdUnconfirmed" | "parentalCareMergeInheritedHouse" | "reInheritedFromSeparateHousehold"
  >,
): boolean {
  // 피상속인 세대를 모르거나 답하지 않았으면 불성립(#42-2 — 모름 = 불성립 + 확인 필요). 답이 있으면 그 답이 우선한다.
  if (isHouseholdUnconfirmed(h)) return false;
  return (
    h.decedentSameHouseholdAtInheritance !== true ||
    h.parentalCareMergeInheritedHouse === true ||
    h.reInheritedFromSeparateHousehold === true
  );
}

/** 피상속인과 같은 세대였는지 확인되지 않은 행인가 — 답(`decedentSameHouseholdAtInheritance`)이 없고 ④가 「모름·미답」으로 표시했다. */
export function isHouseholdUnconfirmed(h: Pick<HouseInfo, "decedentSameHouseholdAtInheritance" | "decedentHouseholdUnconfirmed">): boolean {
  return h.decedentSameHouseholdAtInheritance === undefined && h.decedentHouseholdUnconfirmed === true;
}

/** 순위(§155②1~4호) 게이트 — 순위 부적격 선언이 없으면 통과. 중과 7호도 공용(D16). */
export function passesRankingGate(h: HouseInfo): boolean {
  return h.isRankingDisqualifiedInheritedHouse !== true;
}

export function resolveInheritedHouseExclusion(
  houses: HouseInfo[] | undefined,
  sellingHouseId: string | undefined,
  generalHouseGiftedFromDecedentWithin2yr: boolean | undefined,
  generalHouse?: InheritanceGeneralHouseFacts,
  /**
   * 조특법(§99의4·§98의9·보유 감면주택 선언)으로 **이미 주택 수에서 빠진** 명부 행 id (NH-13 · Q-1 A · Q-10 a).
   * 같은 행을 두 번 빼지 않도록 ② 적격 판정 집합에서 이 행들을 뺀다 — 조특법 §99의4①이 그 주택을 「소유주택이 아닌 것으로 보아」
   * 소득세법 §89①3호를 적용하므로, 소유가 의제로 부정된 주택은 ②의 「상속받은 주택」 자리에 서지 않는다. 그 행을 뺀 나머지 상속주택이
   * 정확히 1채이면 그 행을 뺀다(서로 다른 피상속인에게서 받은 R1(§99의4)·R2 — 서면-2022-부동산-1896 · 서면-2023-법규재산-3507과 같은 순서).
   * 불성립 사유 후보(`inheritedOthers`·게이트별 부적격 수)는 바꾸지 않는다 — 단 「적격 N채라 선순위 특정 불가」 고지가 읽는 적격 수
   * (`eligibleSoleCount`·`eligibleCoMinorityCount`)는 제외 판정에 실제로 쓴 집합(조특법 행을 뺀 나머지)을 세어야 고지가 사실과 맞는다
   * (V-15 실측). 생략하면 종전과 같다.
   */
  specialActHouseIds?: ReadonlySet<string>,
): InheritedHouseExclusionResult {
  const empty: InheritedHouseExclusionResult = {
    soleExcludedCount: 0,
    coExcludedCount: 0,
    excludedCount: 0,
    sameHouseholdDisqualifiedCount: 0,
    householdUnconfirmedCount: 0,
    rankingDisqualifiedCount: 0,
    excludedHouses: [],
    eligibleSoleCount: 0,
    eligibleCoMinorityCount: 0,
    generalHouseNotHeldCount: 0,
    inheritedDateUnknownCount: 0,
    sameInheritanceAsSoldCount: 0,
    rankingDisqualifiedCoMinorityCount: 0,
    unexcludedCoMinorityHouseIds: [],
    coveredBySpecialActHouseIds: [],
  };
  if (!houses) return empty;

  /**
   * OH-12 — §155② 괄호 「그 밖의 주택(상속개시 당시 보유한 주택 … 만 해당)」은 **② 풀(단독상속·최대지분 공동상속)** 의 요건이다
   * (§155③ 소수지분 조문에는 이 괄호가 없다). 상속주택마다 상속개시일이 다르므로 행별로 본다.
   * 상속개시일을 모르면(`unknown`) 「상속개시 당시 보유」가 확인되지 않은 것이다 — 그 사실이 있어야 성립하는
   * 특례이므로 **불성립**으로 본다(사용자 결정 2026-10-04 「모름은 납세자에게 불리하게」 · §156의2⑦ 후단
   * `generalHouseHeldAtInheritanceEstablished`도 같은 leaf에서 `yes`만 성립으로 본다).
   */
  const heldVerdict = (h: HouseInfo) =>
    !generalHouse
      ? "yes"
      : qualifiesAsInheritanceGeneralHouse({
          generalHouseAcquisitionDate: generalHouse.acquisitionDate,
          inheritedDate: h.inheritedDate,
          transferDate: generalHouse.transferDate,
          rightAtInheritance: generalHouse.rightAtInheritance,
          successorRightAcquisitionDate: generalHouse.successorRightAcquisitionDate,
        });
  const heldForSole = (h: HouseInfo) => heldVerdict(h) === "yes";

  /**
   * L-11 — 「상속개시일부터 소급하여 2년 이내에 피상속인으로부터 증여받은 주택 … 은 제외한다. **이하 이 항에서**
   * "일반주택"이라 한다」는 §155②의 괄호다. §155③(공동상속주택)에는 이 괄호가 없고, 같은 항 단서처럼
   * 「이하 제3항 … 에서 같다」는 연결도 없다 ⇒ 증여 게이트는 **② 풀**(단독상속·최대지분)만 비운다. ③ 풀은 그대로 판정한다
   * (종전에는 두 풀을 모두 비워 ③ 특례를 근거 없이 껐다). 형제 선례: 위 `heldForSole`(보유 괄호)도 ② 풀에만.
   * 최대지분 공동상속주택은 ③ 단서로 본인 소유로 보는 주택이라 ② 풀이다(결정 #6) — 두 괄호 모두 받는다.
   */
  const sold = houses.find((h) => h.id === sellingHouseId);
  const soldInheritedKey = sold?.isInherited && sold.inheritedDate ? dayKey(sold.inheritedDate) : undefined;
  // D6 — 같은 상속(상속개시일 같은 날)으로 받은 상속주택은 양도 주택이 「일반주택」이 아니어서 제외하지 않는다.
  const fromSameInheritance = (h: HouseInfo) =>
    soldInheritedKey !== undefined && h.inheritedDate !== undefined && dayKey(h.inheritedDate) === soldInheritedKey;
  const otherInherited = houses.filter((h) => isHeirInheritedHouse(h) && h.id !== sellingHouseId);
  const sameInheritanceAsSoldCount = otherInherited.filter(fromSameInheritance).length;
  const inheritedOthers = otherInherited.filter(
    (h) => !fromSameInheritance(h) && !(generalHouseGiftedFromDecedentWithin2yr && isSecondClausePoolHouse(h)),
  );

  // 표시용 부적격 카운트 — 제외 후보(② 풀 or ③ 소수지분) 전부 대상. household 사유 우선.
  let sameHouseholdDisqualifiedCount = 0;
  let householdUnconfirmedCount = 0;
  let rankingDisqualifiedCount = 0;
  let rankingDisqualifiedCoMinorityCount = 0;
  for (const h of inheritedOthers) {
    if (isHouseholdUnconfirmed(h)) householdUnconfirmedCount++;
    else if (!passesHouseholdGate(h)) sameHouseholdDisqualifiedCount++;
    else if (!passesRankingGate(h)) {
      rankingDisqualifiedCount++;
      if (!isSecondClausePoolHouse(h)) rankingDisqualifiedCoMinorityCount++;
    }
  }

  const gatesPassed = inheritedOthers.filter((h) => passesHouseholdGate(h) && passesRankingGate(h));
  const generalHouseNotHeldCount = gatesPassed.filter((h) => isSecondClausePoolHouse(h) && heldVerdict(h) === "no").length;
  const inheritedDateUnknownCount = gatesPassed.filter(
    (h) => isSecondClausePoolHouse(h) && heldVerdict(h) === "unknown",
  ).length;
  const eligibleBeforeSpecialAct = gatesPassed.filter((h) => !isSecondClausePoolHouse(h) || heldForSole(h));
  const coveredBySpecialAct = (h: HouseInfo) => specialActHouseIds?.has(h.id) === true;
  const eligible = eligibleBeforeSpecialAct.filter((h) => !coveredBySpecialAct(h));
  const coveredBySpecialActHouseIds = eligibleBeforeSpecialAct.filter(coveredBySpecialAct).map((h) => h.id);
  const soleCount = eligible.filter(isSecondClausePoolHouse).length;
  const coMinorityCount = eligible.filter((h) => !isSecondClausePoolHouse(h)).length;
  const soleExcludedCount = soleCount === 1 ? 1 : 0;
  const coExcludedCount = coMinorityCount === 1 ? 1 : 0;
  // 🔑 제외 판정은 「적격이 **정확히 1채**일 때만」이므로, 그 1채가 곧 제외 대상이다
  //    (2채 이상이면 선순위를 특정할 수 없어 제외 0 — 위 주석). 같은 필터를 다시 쓴다.
  const excludedHouses: InheritedHouseExclusionResult["excludedHouses"] = [];
  if (soleExcludedCount === 1) {
    const h = eligible.find(isSecondClausePoolHouse);
    if (h) excludedHouses.push({ houseId: h.id, basis: "sole" });
  }
  if (coExcludedCount === 1) {
    const h = eligible.find((x) => !isSecondClausePoolHouse(x));
    if (h) excludedHouses.push({ houseId: h.id, basis: "co_inherited" });
  }
  const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
  const unexcludedCoMinorityHouseIds = inheritedOthers
    .filter((h) => !isSecondClausePoolHouse(h) && passesHouseholdGate(h) && !excludedIds.has(h.id) && !coveredBySpecialAct(h))
    .map((h) => h.id);
  return {
    soleExcludedCount,
    coExcludedCount,
    excludedCount: soleExcludedCount + coExcludedCount,
    sameHouseholdDisqualifiedCount,
    householdUnconfirmedCount,
    rankingDisqualifiedCount,
    excludedHouses,
    eligibleSoleCount: soleCount,
    eligibleCoMinorityCount: coMinorityCount,
    generalHouseNotHeldCount,
    inheritedDateUnknownCount,
    sameInheritanceAsSoldCount,
    rankingDisqualifiedCoMinorityCount,
    unexcludedCoMinorityHouseIds,
    coveredBySpecialActHouseIds,
  };
}

/**
 * 입력에서 §155②③ 제외를 판정하는 **단일 진입점**.
 *
 * 🔴 양도(일반)주택 id의 **폴백 규칙**(`sellingHouseId ?? houses[0].id`)이 이 함수 안에만 있다.
 *    `runHouseCountExclusionStep`이 인라인으로 갖고 있던 것을 끌어올린 것이다 — 불성립 사유
 *    안내(`collectInheritedUnmet`)가 같은 판정을 해야 하는데, 폴백을 두 곳에 적으면
 *    `sellingHouseId` 미입력 케이스에서만 답이 갈린다(제외 대상 주택이 달라진다).
 */
export function resolveInheritedHouseExclusionFromInput(
  input: Pick<
    TransferTaxInput,
    | "houses"
    | "sellingHouseId"
    | "generalHouseGiftedFromDecedentWithin2yr"
    | "generalHouseGiftDate"
    | "generalHouseRightAtInheritance"
    | "acquisitionDate"
    | "transferDate"
  > &
    Partial<Pick<TransferTaxInput, "redevelopment" | "doneeHousehold">>,
  /** 조특법으로 이미 주택 수에서 빠진 행 id — `resolveInheritedHouseExclusion`의 `specialActHouseIds`. */
  specialActHouseIds?: ReadonlySet<string>,
): InheritedHouseExclusionResult {
  /**
   * E-8 — 승계조합원 신축주택(완공APT)은 종전주택을 보유한 적이 없어 `acquisitionDate`(입주권 승계일)가
   * 주택 취득일이 아니다. 신축주택 취득일 = 준공일(소득세법 시행령 §162①4호 — 비과세 보유기간
   * `judgeRedevAptOneHouseExemption`과 같은 축). 원조합원은 종전주택의 연장이라 `acquisitionDate` 그대로
   * (서면-2021-부동산-5845 「기존주택의 취득일을 일반주택의 취득일로 보아 … 제155조제2항을 적용」).
   */
  const redev = input.redevelopment;
  const successorNewBuild =
    redev?.subject === "apt" && redev.isSuccessorMember === true && redev.completionDate !== undefined;
  /**
   * #12 — 토지만 출자한 원조합원 신축주택도 취득시기는 사용승인서 교부일이고(영 §162①4호), 「상속개시 당시 보유한 조합원입주권」의
   * 입주권 취득일은 **관리처분계획 인가일**이다. 인가 전, 곧 토지만 보유한 상태에서 상속이 개시됐다면 입주권을 보유한 것이 아니다.
   */
  const landContributedNewBuild =
    !successorNewBuild &&
    redev?.subject === "apt" &&
    redev.isSuccessorMember !== true &&
    redev.originalAssetType === "land" &&
    redev.completionDate !== undefined;
  return resolveInheritedHouseExclusion(
    input.houses,
    resolveInheritedSellingHouseId(input),
    // OH-12c — 소급 2년 내 증여주택 제외는 2018-02-13 이후 증여분부터(제28637호 부칙 제16조).
    // 부담부증여 수증자가 같은 세대(또는 모름)면 ② 풀을 비운다(부동산거래관리과-1505 · `donee-household.ts`) — 같은 인자가 ② 풀만 비운다. ③은 직접 해석이 없어 그대로 둔다.
    input.doneeHousehold === "same" || input.doneeHousehold === "unknown" ||
    isDecedentGiftExclusionApplicable({
      gifted: input.generalHouseGiftedFromDecedentWithin2yr,
      giftDate: input.generalHouseGiftDate,
    }),
    // OH-12 — 양도 주택(일반주택)의 취득일이 「상속개시 당시 보유」 판정의 기준이다.
    successorNewBuild
      ? {
          acquisitionDate: redev!.completionDate!,
          transferDate: input.transferDate,
          successorRightAcquisitionDate: input.acquisitionDate,
        }
      : landContributedNewBuild
        ? {
            acquisitionDate: redev!.completionDate!,
            transferDate: input.transferDate,
            successorRightAcquisitionDate: redev!.approvalDate,
          }
      : {
          acquisitionDate: predecessorAcquisitionDate(input) ?? input.acquisitionDate,
          transferDate: input.transferDate,
          rightAtInheritance: input.generalHouseRightAtInheritance,
        },
    specialActHouseIds,
  );
}

/**
 * 헐고 다시 지은 「주택」(「취득일」 = 사용승인일 · 헐기 전 취득일 별도 — 양도 행)의 일반주택 취득일. 서면-2021-부동산-5845 「일반주택을 멸실하고
 * 재건축한 경우에는 기존주택의 취득일을 일반주택의 취득일로 보아 … 제155조제2항을 적용」 — 자가 재건축(상속받은 뒤 헐고 신축한 사안) · 원조합원 모두.
 * 상속개시가 자가 재건축의 공사 중인 경우는 직접 해석을 확보하지 못해 같은 날짜로 보고 「확인 필요」를 낸다(`rebuildInheritedGapNotice`).
 */
function predecessorAcquisitionDate(
  input: Pick<TransferTaxInput, "houses" | "sellingHouseId" | "acquisitionDate">,
): Date | undefined {
  const sellingId = resolveInheritedSellingHouseId(input);
  const row = input.houses?.find((h) => h.id === sellingId);
  const date = row?.originalMemberHouseAcquisitionDate ?? row?.selfRebuildHouseAcquisitionDate;
  return date && date <= input.acquisitionDate ? date : undefined;
}

/**
 * 판정 **서브트리**(불성립 사유 · 판정 보류)용 §155②③ 제외 결과 — STEP 0.95가 이미 낸 결과(`inheritedHouseExclusionDetail`
 * echo)가 있으면 **그대로 이어받고**, 없을 때만 입력으로 정본을 부른다(S07-11).
 *
 * 🔴 서브트리 입력은 STEP 0.95 입력과 **같지 않을 수 있다** — 재개발 신축주택(`judgeRedevAptOneHouseExemption`)은 취득일을
 *    준공일로 치환하고 `redevelopment`를 strip한 입력으로 서브트리를 부른다. 그 입력으로 정본을 다시 부르면
 *    「승계조합원 신축주택」 분기(E-8)를 타지 못해 STEP 0.95가 뺀 상속주택을 「상속개시 후 취득이라 빼지 않는다」고 안내한다.
 */
export function resolveInheritedHouseExclusionForJudgment(
  input: Parameters<typeof resolveInheritedHouseExclusionFromInput>[0] &
    Pick<TransferTaxInput, "inheritedHouseExclusionDetail">,
): InheritedHouseExclusionResult {
  return input.inheritedHouseExclusionDetail ?? resolveInheritedHouseExclusionFromInput(input);
}

/**
 * 양도(일반)주택으로 볼 명부 행 id — `sellingHouseId` 미입력 시 **첫 행**으로 폴백한다.
 *
 * 제외 후보는 「상속주택이면서 **양도 대상이 아닌** 행」이므로, 불성립 사유 안내도 이 id를
 * 같은 규칙으로 정해야 후보 집합이 어긋나지 않는다.
 */
export function resolveInheritedSellingHouseId(
  input: Pick<TransferTaxInput, "houses" | "sellingHouseId">,
): string | undefined {
  return input.sellingHouseId ?? input.houses?.[0]?.id;
}

/**
 * 상속·공동상속주택 주택수 제외 결과 → 비과세 판정 산식 step (단독 §155②·공동 §155③ 별도 행).
 * `before` = 상속 제외 진입 시점 주택수(hce·감면주택 제외 후). 단독→공동 순으로 per-step 델타를 체이닝해
 * 각 행이 실제 −1을 표시(두 행이 동일 range를 중복 표기하지 않도록 — feedback_engine_result_display_drift).
 */
export function buildInheritedExclusionSteps(
  result: InheritedHouseExclusionResult,
  before: number,
): CalculationStep[] {
  const steps: CalculationStep[] = [];
  const suffix = "(비과세 판정 한정 — 중과 주택수 불변)";
  const afterSole = before - result.soleExcludedCount;
  if (result.soleExcludedCount > 0) {
    steps.push({
      label: "상속주택 주택수 제외 (§155② 일반주택 양도)",
      formula: `상속주택 1채 — 주택수 ${before} → ${afterSole} ${suffix}`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  if (result.coExcludedCount > 0) {
    steps.push({
      label: "공동상속주택(소수지분) 주택수 제외 (§155③)",
      formula: `공동상속주택 1채(소수지분) — 주택수 ${afterSole} → ${afterSole - result.coExcludedCount} ${suffix}`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_CO_INHERITED_BASIS,
    });
  }
  // NH-13 — 조특법(§99의4 등)으로 이미 뺀 주택이 상속주택이기도 하면 한 번만 뺀다. 주택수 불변, 산식 투명성용.
  if (result.coveredBySpecialActHouseIds.length > 0) {
    steps.push({
      label: "조특법으로 이미 뺀 상속주택 — 상속주택으로 추가 차감하지 않음 (§155②③)",
      formula: `상속주택 ${result.coveredBySpecialActHouseIds.length}채는 조특법으로 이미 주택 수에서 뺐습니다 — 상속주택(소득세법 시행령 §155②③)으로 추가 차감하지 않습니다(한 주택은 한 번만 뺍니다)`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  // 부적격 상속주택 안내(제외 대상 아님) — 주택수 불변, 산식 투명성용.
  if (result.sameHouseholdDisqualifiedCount > 0) {
    steps.push({
      label: "동일세대 상속주택 — 주택수 제외 배제 (§155② 단서)",
      formula: `상속개시 당시 피상속인과 동일세대(동거봉양 합가 아님) ${result.sameHouseholdDisqualifiedCount}채 — 주택수 제외 대상 아님`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  if (result.householdUnconfirmedCount > 0) {
    steps.push({
      label: "피상속인 세대 미확인 상속주택 — 주택수 제외 배제 (§155② 단서) · 확인 필요",
      formula: `상속개시 당시 피상속인과 같은 세대였는지 모르거나 답하지 않았습니다 — 상속주택 ${result.householdUnconfirmedCount}채 주택수 제외 대상 아님(「상속 정보」에서 별도세대·동일세대를 고르면 판정합니다)`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  if (result.generalHouseNotHeldCount > 0) {
    steps.push({
      label: "상속개시 후 취득한 일반주택 — 주택수 제외 배제 (§155② 괄호)",
      formula: `양도 주택은 상속개시 당시 보유한 주택이 아닙니다(2013.2.15. 이후 취득분 한정 — 대통령령 제24356호 부칙 제20조) — 상속주택 ${result.generalHouseNotHeldCount}채 주택수 제외 대상 아님`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  if (result.inheritedDateUnknownCount > 0) {
    steps.push({
      label: "상속개시일 미확인 상속주택 — 주택수 제외 배제 (§155② 괄호)",
      formula: `상속개시일이 없어 양도 주택이 상속개시 당시 보유한 주택인지 확인되지 않습니다 — 상속주택 ${result.inheritedDateUnknownCount}채 주택수 제외 대상 아님(상속개시일을 입력하면 판정합니다)`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  if (result.rankingDisqualifiedCount > 0) {
    steps.push({
      label: "순위 부적격 상속주택 — 주택수 제외 배제 (§155②1~4호)",
      formula: `피상속인 2주택 이상 중 순위상 상속주택 아님 ${result.rankingDisqualifiedCount}채 — 주택수 제외 대상 아님`,
      amount: 0,
      legalBasis: INHERITED_HOUSE.EXEMPTION_SOLE_BASIS,
    });
  }
  return steps;
}
