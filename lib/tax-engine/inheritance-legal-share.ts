/**
 * inheritance-legal-share.ts — 민법 법정상속분 산정
 *
 * 협의분할(heirAllocations) 미입력 자산을 법정상속분으로 자동 배분하기 위한
 * 정수 분자/공통 분모 계산. number ratio(0.4285…) 금지 — 정밀도 손실·정수 연산 정책.
 *
 * 법령 (KoreanLaw 검증):
 *   - 민법 §1000 상속순위: 1 직계비속 → 2 직계존속 → 3 형제자매 → 4 4촌 이내 방계
 *   - 민법 §1000② 동순위에서는 최근친이 선순위, 동친등은 공동상속 — 직계존속·4촌 이내 방계는 `Heir.kinshipDegree`로 가린다
 *   - 민법 §1003① 배우자: 1·2순위와만 공동상속, 없으면 단독 (3·4순위와는 공동 안 함)
 *   - 민법 §1009① 동순위 균분, ② 배우자는 직계비속·직계존속과 공동 시 5할 가산 (1.5:1)
 *   - 민법 §1043 · 대법원 2020그42(2023.3.23. 전원합의체) 배우자와 자녀 중 자녀 전부가 포기하면 배우자 단독상속
 *     (손자녀·직계존속이 있어도 같다 — 종래 판례 2013다48852 변경)
 *
 * 디자인: docs/02-design/features/heir-allocation-legal-share.engine.design.md §4
 */

import type { Heir } from "./types/inheritance-gift.types";
import { INH } from "./legal-codes/inheritance-gift";

export interface LegalShare {
  heirId: string;
  /** 정수 분자 (분모는 LegalShareResult.denominator 공통) */
  numerator: number;
}

export interface LegalShareResult {
  shares: LegalShare[];
  /** 공통 분모. shares가 비면 1 */
  denominator: number;
}

/**
 * 상속인 판정 (대습 포함) — legatee(수유자)·corporate(영리법인) 제외, isHeir===false 제외.
 * 단 대습상속인(substituteGroupId 보유)은 isHeir 값과 무관하게 상속인으로 취급한다.
 *   며느리·사위를 "기타"로 추가하면 isHeir:false가 자동으로 붙는데(HeirComposition),
 *   이후 대습 전환(substituteGroupId 세팅) 시 HeirEditor 토글이 숨겨져 false가 잔존한다.
 *   이 false 잔재로 대습상속인이 상속인 판정에서 탈락하면 §21② '배우자 단독상속' 오판 →
 *   일괄공제 5억이 부당 배제된다 (C-1). substituteGroupId 조건으로 방어.
 */
export function isRealHeir(h: Heir): boolean {
  return (
    h.relation !== "legatee" &&
    h.relation !== "corporate" &&
    (h.isHeir !== false || h.substituteGroupId != null) &&
    !isRenouncedHeir(h)
  );
}

/**
 * 포기를 `isHeir`로 적을 수 없는 카드 — 손자녀(세대생략 수유자)·4촌(「기타」)·대습상속인. 이 카드는 `renounced`를 쓴다.
 *   「기타」의 isHeir===false는 비상속인(며느리·사위) 뜻이고, 대습상속인의 isHeir는 관계를 바꿀 때 남은 값이라 읽지 않는다.
 */
export function usesRenouncedFlag(h: Heir): boolean {
  return (
    h.substituteGroupId != null ||
    h.relation === "other" ||
    (h.relation === "legatee" && h.isGenerationSkipBeneficiary === true && !h.isSubstituteInheritance)
  );
}

/**
 * 상속을 포기한 상속인인가.
 *   - 배우자·직계비속·직계존속·형제자매: isHeir===false. 화면에서 이 관계에 isHeir===false를 쓰는 곳은 「상속포기」 칸뿐이다 —
 *     앞 순위가 있어 상속인이 아닌 형제자매는 isHeir를 비워 두고 순위로 가린다.
 *   - 손자녀·4촌·대습상속인: `renounced`. 「기타」는 「상속인 여부」가 꺼져 있으면 포기가 아니라 비상속인이다.
 *   상증법 §2 4호: "상속인"에 「민법」 §1019①에 따라 상속을 포기한 사람을 포함한다.
 *   피대습자(사망·결격 자녀·형제자매)는 Heir로 넣지 않는 계약(`substituteGroupId` 그룹키 방식)이라
 *   isHeir===false 자녀·직계존속·형제자매는 포기자로 읽는다.
 *   쓰는 곳: §21②(배우자 단독) · §19①1호 D(포기하지 아니한 경우의 배우자 법정상속분) ·
 *   §19①1호 B·§24 1호(상속인이 아닌 자에게 유증 — 포기자는 상속인이라 빠진다).
 *   민법상 법정상속분 배분(미배분 자산)에는 쓰지 않는다 — 포기자 몫은 다른 상속인에게 귀속(민법 §1043).
 *   대습 그룹 일부가 포기하면 같은 그룹이 나눠 받는다(§1010② — 직접 판례 없음, 확인 필요).
 */
export function isRenouncedHeir(h: Heir): boolean {
  if (usesRenouncedFlag(h)) {
    return h.renounced === true && (h.substituteGroupId != null || h.relation !== "other" || h.isHeir !== false);
  }
  return (
    h.isHeir === false &&
    (h.relation === "spouse" || h.relation === "child" || h.relation === "lineal_ascendant" || h.relation === "sibling")
  );
}

/** 「상속포기」 칸을 켜고 끄는 patch — 화면 전용 */
export function renouncePatch(h: Heir, on: boolean): Partial<Heir> {
  if (!usesRenouncedFlag(h)) return { isHeir: on ? false : undefined };
  // 4촌은 「상속인 여부」를 켠 상속인만 포기한다 — 값을 비워 두면 저장 후 불러올 때 비상속인이 된다
  const cousin = h.relation === "other" && h.substituteGroupId == null;
  return { renounced: on || undefined, ...(cousin && on ? { isHeir: true } : {}) };
}

/** 포기하지 않은 것으로 되돌린 카드 */
const unrenounced = (h: Heir): Heir =>
  usesRenouncedFlag(h) ? { ...h, renounced: undefined } : { ...h, isHeir: true };

/**
 * §19①1호 D — 상속포기자를 포기하지 않은 것으로 되돌린 상속인 목록(배우자 법정상속분 산정 전용).
 */
export function heirsAsIfNotRenounced(heirs: Heir[]): Heir[] {
  return heirs.map((h) => (isRenouncedHeir(h) ? unrenounced(h) : h));
}

/** 세대생략 수유자 카드 = 손자녀·증손 (`HeirRelation`에 직계비속 값이 없다) */
const isGrandchildCard = (h: Heir) => h.relation === "legatee" && h.isGenerationSkipBeneficiary === true;

/** 「수유자 + 세대생략 + 대습상속」 손자녀 — 아직 대습상속인으로 바꾸지 않은 카드. 법정상속분이 없어 그대로 계산할 수 없다(⑧이 막는다). */
export function isSubstituteLegatee(h: Heir): boolean {
  return h.relation === "legatee" && h.isGenerationSkipBeneficiary === true && h.isSubstituteInheritance === true;
}

/**
 * 상속세법상 상속인 id — 상증법 §2 4호. 상속인 여부 판정의 단일 진실(한 사람씩 보는 판정은 `isHeirInLegalOrder`).
 *   민법 순위상 상속인(`computeLegalShares`)과 상속포기자(포기하지 않았다면 상속인이었을 사람)다. 앞 순위가 있는데 넣은
 *   형제자매·직계존속·「기타」는 빠진다. 대습상속을 켰지만 순위를 정할 수 없는 카드(원래 순위 미선택 · 수유자로 남은 옛 이력)는 입력 중
 *   값이 튀지 않게 상속인으로 둔다(⑧이 막는다).
 * 카드 한 장만 보는 `isRealHeir`는 순위를 모르므로 상속인 여부 판정에 쓰지 않는다(법정상속분 후보 걸러내기 전용).
 */
export function statutoryHeirIds(heirs: readonly Heir[]): Set<string> {
  return new Set(
    heirs
      .filter(
        (h) =>
          (h.substituteGroupId != null && h.substituteForRelation === undefined) ||
          isSubstituteLegatee(h) ||
          isHeirInLegalOrder(h, heirs),
      )
      .map((h) => h.id),
  );
}

/**
 * §21② 배우자 단독상속 — 상속인(`statutoryHeirIds`)이 배우자뿐인가. 일괄공제를 쓰지 않는다.
 * 엔진·4단계 화면이 함께 쓴다.
 */
export function isSpouseSoleHeir(heirs: readonly Heir[]): boolean {
  const ids = statutoryHeirIds(heirs);
  const realHeirs = heirs.filter((h) => ids.has(h.id));
  return realHeirs.length > 0 && realHeirs.every((h) => h.relation === "spouse");
}

/**
 * §24 2호 「선순위인 상속인의 상속 포기로 그 다음 순위의 상속인이 상속받은 재산의 가액」의 상속인 —
 * 지금 상속인 중, 포기가 없었다면 상속인이 아니었을 사람.
 */
export function nextRankHeirIds(heirs: readonly Heir[]): Set<string> {
  const all = [...heirs];
  if (!all.some(isRenouncedHeir)) return new Set();
  const before = new Set(computeLegalShares(heirsAsIfNotRenounced(all)).shares.map((s) => s.heirId));
  return new Set(computeLegalShares(all).shares.map((s) => s.heirId).filter((id) => !before.has(id)));
}

/** 동순위에서는 최근친(§1000②). 하나라도 비면 가리지 않는다 — ⑧·⑫·1단계 진행이 막는다(`kinshipDegreeMissingIssue`) */
function nearestKin(list: Heir[]): Heir[] {
  if (list.some((h) => h.kinshipDegree === undefined)) return list;
  const min = Math.min(...list.map((h) => h.kinshipDegree!));
  return list.filter((h) => h.kinshipDegree === min);
}

/** 배우자가 상속하면 가까운 촌수의 직계존속이 모두 포기해도 다음 촌수로 넘어가지 않는다(§1043 · 2020그42 취지 — 직접 판례 확인 필요) */
function ascendantRank(heirs: readonly Heir[], eligible: Heir[], hasSpouse: boolean): Heir[] {
  const isAscendant = (h: Heir) => h.relation === "lineal_ascendant" && h.substituteGroupId == null;
  return hasSpouse ? nearestKin(heirs.filter(isAscendant)).filter(isRealHeir) : nearestKin(eligible.filter(isAscendant));
}

/**
 * 같은 순위 카드가 2장 이상인데 촌수가 빈 카드가 있어 상속인·상속분을 정할 수 없으면 오류 문구 — ⑧·1단계 진행·⑫ 공용.
 * 그 그룹이 상속 순위에 들지 않으면(선순위가 상속) 묻지 않는다. 포기를 되돌린 지분도 본다(§19·§24 2호가 읽는다).
 */
export function kinshipDegreeMissingIssue(heirs: readonly Heir[]): string | null {
  const groups: [string, Heir[]][] = [
    ["직계존속", heirs.filter((h) => h.relation === "lineal_ascendant")],
    [
      "4촌 이내 방계혈족(「기타」 상속인)",
      heirs.filter((h) => h.relation === "other" && h.substituteGroupId == null && h.isHeir !== false),
    ],
    ["세대생략 손자녀·증손", heirs.filter(isGrandchildCard)],
  ];
  const ranked = [...computeLegalShares([...heirs]).shares, ...computeLegalShares(heirsAsIfNotRenounced([...heirs])).shares];
  const active = new Set(ranked.map((s) => s.heirId));
  for (const [label, group] of groups)
    if (group.length >= 2 && group.some((h) => h.kinshipDegree === undefined) && group.some((h) => active.has(h.id)))
      return `${label}이 2명 이상이면 각 카드의 「촌수」를 고르세요. 촌수가 가까운 사람이 선순위입니다 (${INH.CIVIL_NEAREST_KIN}).`;
  return null;
}

/**
 * 세대생략 카드에 촌수를 물어야 하는가 — 2장 이상이고 그중 누가 상속 순위에 드는 사건(자녀 전원 포기). 화면 표시 조건.
 * `kinshipDegreeMissingIssue`의 「활성」 판정과 같다.
 */
export function grandchildDegreeApplies(heirs: readonly Heir[]): boolean {
  const group = heirs.filter(isGrandchildCard);
  if (group.length < 2) return false;
  const ranked = [...computeLegalShares([...heirs]).shares, ...computeLegalShares(heirsAsIfNotRenounced([...heirs])).shares];
  const active = new Set(ranked.map((s) => s.heirId));
  return group.some((h) => active.has(h.id));
}

/** 원래 상속순위를 고르지 않은 대습상속인이 있어 법정상속분을 정할 수 없으면 오류 문구 */
export function substituteRankMissingIssue(heirs: readonly Heir[]): string | null {
  return heirs.some((h) => h.substituteGroupId != null && h.substituteForRelation === undefined)
    ? "대습상속인의 원래 상속순위(사망한 자녀·형제자매)를 1단계에서 고르세요. 고르기 전에는 재산을 법정상속분으로 나눌 수 없습니다."
    : null;
}

/**
 * 법정상속분으로 나눌 상속인이 없는데 받는 사람을 고르지 않은 재산이 있으면 오류 문구 — ⑧·단계 진행·⑫가 같은 술어를 쓴다.
 * 그대로 계산하면 그 재산을 아무도 받지 않은 것이 되어 유증 차감(§24 1호) 없이 5억원이 공제된다.
 */
export function undividedWithoutHeirIssue(
  items: ReadonlyArray<{ name?: string; heirAllocations?: ReadonlyArray<unknown> }>,
  heirs: readonly Heir[],
): string | null {
  if (heirs.length === 0 || computeLegalShares([...heirs]).shares.length > 0) return null;
  const item = items.find((i) => !i.heirAllocations || i.heirAllocations.length === 0);
  if (!item) return null;
  const rankIssue = substituteRankMissingIssue(heirs);
  if (rankIssue) return rankIssue;
  // 자녀가 포기해 손자녀가 상속인이 된 사건 — 손자녀(수유자) 카드의 세대생략 표시가 꺼져 있으면 상속인으로 세지 않는다
  const grandchildHint =
    heirs.some((h) => h.relation === "child" && isRenouncedHeir(h)) && heirs.some((h) => h.relation === "legatee")
      ? " 자녀가 모두 상속을 포기해 손자녀가 상속인이면 그 손자녀(수유자) 카드에서 「세대생략 할증 대상」을 켜세요."
      : "";
  return `상속인이 없어 「${item.name?.trim() || "이름 없는 재산"}」을 법정상속분으로 나눌 수 없습니다. 재산 카드에서 받는 사람을 고르거나, 빠진 상속인을 1단계에 추가하세요.${grandchildHint}`;
}

/**
 * 자녀(대습상속인 포함) 전원이 상속을 포기한 1순위 — 배우자가 있으면 배우자 단독(대법원 2020그42. 대습상속인이 포기한 경우를
 * 직접 다룬 판례는 없어 확인 필요), 없으면 손자녀가 1순위로 상속한다(민법 §1000②). 손자녀와 증손이 함께 있으면 촌수가
 * 가까운 손자녀가 선순위다(같은 항). 손자녀도 모두 포기하면 증손, 증손도 없으면 2순위로 넘어간다.
 * @param substituteGroupCount 포기하지 않은 사람이 남은 대습 그룹 수(있으면 1순위가 남아 있다)
 */
function renouncedChildRank(
  heirs: Heir[],
  substituteGroupCount: number,
): { childrenAllRenounced: boolean; grandchildren: Heir[] } {
  const children = heirs.filter((h) => h.relation === "child" && h.substituteGroupId == null);
  const hadFirstRank =
    children.length > 0 || heirs.some((h) => h.substituteGroupId != null && h.substituteForRelation === "child");
  const childrenAllRenounced = substituteGroupCount === 0 && hadFirstRank && children.every(isRenouncedHeir);
  return {
    childrenAllRenounced,
    grandchildren: childrenAllRenounced ? nearestKin(heirs.filter((h) => isGrandchildCard(h) && !isRenouncedHeir(h))) : [],
  };
}

/**
 * 법정상속분 산정. legatee(수유자)·corporate(영리법인)·isHeir===false·상속포기자 제외.
 * 반환 비율은 Σnumerator === denominator (자가검증 대상).
 */
export function computeLegalShares(heirs: Heir[]): LegalShareResult {
  // isRealHeir: 대습상속인(substituteGroupId 보유)은 isHeir:false 잔재와 무관하게 상속인으로 편입.
  //   §21²(realHeirs)과 동일 단일 진실 — 미통일 시 대습 며느리가 §19 배우자 법정지분에서 탈락해
  //   배우자 지분 과대(60%→100%)·배우자공제 한도 과대·세액 과소가 발생 (C-1 dual-truth).
  const eligible = heirs.filter(isRealHeir);

  // 대습상속(민법 §1001) 입력이 있으면 확장 경로. 없으면 기존 단순 경로(회귀 0).
  if (heirs.some((h) => h.substituteGroupId != null)) {
    return computeLegalSharesWithSubstitute(heirs, eligible);
  }

  const spouse = eligible.find((h) => h.relation === "spouse");
  const { childrenAllRenounced, grandchildren } = renouncedChildRank(heirs, 0);
  if (spouse && childrenAllRenounced) return { shares: [{ heirId: spouse.id, numerator: 1 }], denominator: 1 };
  const living = eligible.filter((h) => h.relation === "child");
  const children = living.length > 0 ? living : grandchildren;
  const ascendants = ascendantRank(heirs, eligible, !!spouse);
  const siblings = eligible.filter((h) => h.relation === "sibling");
  const others = nearestKin(eligible.filter((h) => h.relation === "other"));

  // 최선순위 혈족 그룹(배우자 제외) + 배우자 공동상속 여부
  let blood: Heir[] = [];
  let spouseSharesWithBlood = false; // §1009② 5할 가산 대상(1·2순위)
  if (children.length > 0) {
    blood = children;
    spouseSharesWithBlood = true;
  } else if (ascendants.length > 0) {
    blood = ascendants;
    spouseSharesWithBlood = true;
  } else if (spouse) {
    // 배우자 있고 1·2순위 없음 → 배우자 단독 (§1003① — 3·4순위와 공동 안 함)
    blood = [];
  } else if (siblings.length > 0) {
    blood = siblings;
  } else if (others.length > 0) {
    blood = others;
  }

  const shares: LegalShare[] = [];

  if (spouse && spouseSharesWithBlood) {
    // 배우자 3 : 각 혈족 2 (§1009② 1.5:1)
    const n = blood.length;
    const denominator = 2 * n + 3;
    shares.push({ heirId: spouse.id, numerator: 3 });
    for (const b of blood) shares.push({ heirId: b.id, numerator: 2 });
    return { shares, denominator };
  }

  if (spouse) {
    // 배우자 단독 (혈족 없음 또는 3·4순위만 — §1003①)
    shares.push({ heirId: spouse.id, numerator: 1 });
    return { shares, denominator: 1 };
  }

  if (blood.length > 0) {
    // 배우자 없음 — 혈족 균분 (§1009①)
    for (const b of blood) shares.push({ heirId: b.id, numerator: 1 });
    return { shares, denominator: blood.length };
  }

  // 배부 가능 상속인 없음 (legatee·corporate만)
  return { shares: [], denominator: 1 };
}

/**
 * 상증법 §2 4호 「상속인」인가 — 민법 순위에 들어 실제 상속하는 사람(`computeLegalShares` 멤버)과 그 순위에서 상속을 포기한 사람.
 *   선순위 상속인이 있는 직계존속·형제자매·4촌은 상속인이 아니다(§13①2호 — 사전증여 5년 합산).
 *   포기자는 자기만 포기하지 않은 것으로 되돌려 순위를 본다 — 자녀가 상속하면 직계존속은 포기 여부와 관계없이 상속인이 아니다.
 *   수유자·법인은 법정상속분이 없어 false. 다만 자녀 전원의 포기로 상속인이 된 손자녀(세대생략 수유자 카드)는 true.
 */
export function isHeirInLegalOrder(h: Heir, heirs: readonly Heir[]): boolean {
  const ranked = isRenouncedHeir(h) ? heirs.map((x) => (x.id === h.id ? unrenounced(x) : x)) : [...heirs];
  return computeLegalShares(ranked).shares.some((s) => s.heirId === h.id);
}

// ============================================================
// 대습상속 확장 (민법 §1001·§1003②·§1010) — 2026-06-09
// ============================================================

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    [x, y] = [y, x % y];
  }
  return x || 1;
}

/**
 * 대습상속인을 실제 상속인으로 편입한 법정상속분 산정.
 *
 * 알고리즘 (설계 §B):
 *  1. substituteGroupId 보유 heir는 normal 그룹에서 제외(4촌 others falling 차단).
 *  2. 피대습 슬롯 = 대습 그룹 1개 = 1슬롯(생존자와 동일 numerator).
 *  3. 활성 순위(§1000/§1003①) 결정 → base 분모·슬롯 numerator(배우자공동 1·2순위=2 / 균분=1).
 *  4. §1010② 그룹 내부 재분배: 통일 가중치 spouse=3·descendant=2, S_g=Σweight.
 *     commonExtra=Π(S_g). 멤버 numerator = perSlotNum × weight × (commonExtra / S_g).
 *     비대습(생존·배우자·base) numerator ×= commonExtra. 최종 GCD 약분.
 */
function computeLegalSharesWithSubstitute(
  heirs: Heir[],
  eligible: Heir[],
): LegalShareResult {
  const eligibleNormal = eligible.filter((h) => h.substituteGroupId == null);

  const spouse = eligibleNormal.find((h) => h.relation === "spouse");
  const survChildren = eligibleNormal.filter((h) => h.relation === "child");
  const survAscend = ascendantRank(heirs, eligible, !!spouse);
  const survSiblings = eligibleNormal.filter((h) => h.relation === "sibling");
  const survOthers = nearestKin(eligibleNormal.filter((h) => h.relation === "other"));

  // 대습상속인 그룹 (substituteForRelation별). 대습상속인은 isHeir:false 잔재와 무관하게 편입
  //   (며느리·사위를 "기타"로 추가 시 isHeir:false가 붙는데 대습 전환 후에도 잔존 — C-1).
  //   포기자는 뺀다 — 같은 그룹에 남은 사람이 그 몫을 나누고, 그룹 전원이 빠지면 슬롯이 없어진다.
  const subHeirs = heirs.filter((h) => h.substituteGroupId != null && !isRenouncedHeir(h));
  const groupsByRel = (rel: "child" | "sibling"): Map<string, Heir[]> => {
    const m = new Map<string, Heir[]>();
    for (const h of subHeirs) {
      if (h.substituteForRelation !== rel) continue;
      const arr = m.get(h.substituteGroupId!) ?? [];
      arr.push(h);
      m.set(h.substituteGroupId!, arr);
    }
    return m;
  };
  const childGroups = groupsByRel("child");
  const siblingGroups = groupsByRel("sibling");

  const { childrenAllRenounced, grandchildren } = renouncedChildRank(heirs, childGroups.size);
  if (spouse && childrenAllRenounced) return { shares: [{ heirId: spouse.id, numerator: 1 }], denominator: 1 };
  const firstRank = survChildren.length > 0 ? survChildren : grandchildren;
  const childSlots = firstRank.length + childGroups.size;
  const siblingSlots = survSiblings.length + siblingGroups.size;

  // 활성 순위 결정 (기존 :50-63 순서 = §1000/§1003①)
  let activeSurvivors: Heir[] = [];
  let activeGroups = new Map<string, Heir[]>();
  let spouseSharesWithBlood = false;
  if (childSlots > 0) {
    activeSurvivors = firstRank;
    activeGroups = childGroups;
    spouseSharesWithBlood = true;
  } else if (survAscend.length > 0) {
    activeSurvivors = survAscend;
    spouseSharesWithBlood = true; // 직계존속은 대습 없음(2순위)
  } else if (spouse) {
    // 배우자 단독 (1·2순위 없음 — 3·4순위와 비공동 §1003①)
    return { shares: [{ heirId: spouse.id, numerator: 1 }], denominator: 1 };
  } else if (siblingSlots > 0) {
    activeSurvivors = survSiblings;
    activeGroups = siblingGroups;
  } else if (survOthers.length > 0) {
    activeSurvivors = survOthers;
  }

  const slotCount = activeSurvivors.length + activeGroups.size;
  if (slotCount === 0) {
    return spouse
      ? { shares: [{ heirId: spouse.id, numerator: 1 }], denominator: 1 }
      : { shares: [], denominator: 1 };
  }

  // base 분모·슬롯 numerator
  let baseDenom: number;
  let spouseNum: number;
  let perSlotNum: number;
  if (spouse && spouseSharesWithBlood) {
    baseDenom = 2 * slotCount + 3; // 배우자 3 : 슬롯 2씩
    spouseNum = 3;
    perSlotNum = 2;
  } else {
    baseDenom = slotCount; // 혈족 균분 §1009①
    spouseNum = 0;
    perSlotNum = 1;
  }

  // §1010② 그룹 내부 가중치 S_g + commonExtra
  const groupS = new Map<string, number>();
  for (const [gid, members] of activeGroups) {
    let s = 0;
    for (const m of members) s += m.substituteRole === "spouse" ? 3 : 2;
    groupS.set(gid, s);
  }
  let commonExtra = 1;
  for (const s of groupS.values()) commonExtra *= s;

  const denominator = baseDenom * commonExtra;
  const shares: LegalShare[] = [];
  if (spouse && spouseNum > 0) {
    shares.push({ heirId: spouse.id, numerator: spouseNum * commonExtra });
  }
  for (const surv of activeSurvivors) {
    shares.push({ heirId: surv.id, numerator: perSlotNum * commonExtra });
  }
  for (const [gid, members] of activeGroups) {
    const s = groupS.get(gid)!;
    for (const m of members) {
      const w = m.substituteRole === "spouse" ? 3 : 2;
      shares.push({
        heirId: m.id,
        numerator: perSlotNum * w * (commonExtra / s),
      });
    }
  }

  // GCD 약분
  const g = shares.reduce((acc, sh) => gcd(acc, sh.numerator), denominator);
  if (g > 1) {
    for (const sh of shares) sh.numerator /= g;
    return { shares, denominator: denominator / g };
  }
  return { shares, denominator };
}

/**
 * 금액을 법정상속분으로 배분. floor 안분 + 마지막(최다 분자) 상속인 잔액 흡수.
 * @returns Map<heirId, amount>
 */
export function distributeByLegalShares(
  amount: number,
  legal: LegalShareResult,
): Map<string, number> {
  const result = new Map<string, number>();
  if (legal.shares.length === 0 || legal.denominator <= 0 || amount <= 0) {
    return result;
  }
  let allocated = 0;
  // 잔액 흡수 대상 = 분자 최대(동률이면 마지막) 상속인
  let absorbIdx = 0;
  for (let i = 0; i < legal.shares.length; i++) {
    if (legal.shares[i].numerator >= legal.shares[absorbIdx].numerator) {
      absorbIdx = i;
    }
  }
  legal.shares.forEach((s, i) => {
    if (i === absorbIdx) return; // 잔액 흡수자는 마지막에
    const portion = Math.floor((amount * s.numerator) / legal.denominator);
    result.set(s.heirId, (result.get(s.heirId) ?? 0) + portion);
    allocated += portion;
  });
  const absorber = legal.shares[absorbIdx];
  result.set(
    absorber.heirId,
    (result.get(absorber.heirId) ?? 0) + (amount - allocated),
  );
  return result;
}
