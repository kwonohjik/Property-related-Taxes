/**
 * inheritance-legal-share.ts — 민법 법정상속분 산정
 *
 * 협의분할(heirAllocations) 미입력 자산을 법정상속분으로 자동 배분하기 위한
 * 정수 분자/공통 분모 계산. number ratio(0.4285…) 금지 — 정밀도 손실·정수 연산 정책.
 *
 * 법령 (KoreanLaw 검증):
 *   - 민법 §1000 상속순위: 1 직계비속 → 2 직계존속 → 3 형제자매 → 4 4촌 이내 방계
 *   - 민법 §1003① 배우자: 1·2순위와만 공동상속, 없으면 단독 (3·4순위와는 공동 안 함)
 *   - 민법 §1009① 동순위 균분, ② 배우자는 직계비속·직계존속과 공동 시 5할 가산 (1.5:1)
 *
 * 디자인: docs/02-design/features/heir-allocation-legal-share.engine.design.md §4
 */

import type { Heir } from "./types/inheritance-gift.types";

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
    (h.isHeir !== false || h.substituteGroupId != null)
  );
}

/**
 * 상속을 포기한 1·2순위 혈족 상속인 — 직계비속·직계존속인데 isHeir===false(대습 아님).
 *   상증법 §2 4호: "상속인"에 「민법」 §1019①에 따라 상속을 포기한 사람을 포함한다.
 *   "기타"(며느리·사위 등)의 isHeir===false는 비상속인 뜻이라 여기에 넣지 않는다.
 *   피대습자(사망·결격 자녀)는 Heir로 넣지 않는 계약(`substituteGroupId` 그룹키 방식)이라
 *   isHeir===false 자녀·직계존속은 포기자로 읽는다.
 *   쓰는 곳: §21②(배우자 단독) · §19①1호 D(포기하지 아니한 경우의 배우자 법정상속분) ·
 *   §19①1호 B·§24①1호(상속인이 아닌 자에게 유증 — 포기자는 상속인이라 빠진다).
 *   민법상 법정상속분 배분(미배분 자산)에는 쓰지 않는다 — 포기자 몫은 다른 상속인에게 귀속(민법 §1043).
 */
export function isRenouncedHeir(h: Heir): boolean {
  return (
    h.isHeir === false &&
    h.substituteGroupId == null &&
    (h.relation === "child" || h.relation === "lineal_ascendant")
  );
}

/**
 * §19①1호 D — 상속포기자를 포기하지 않은 것으로 되돌린 상속인 목록(배우자 법정상속분 산정 전용).
 */
export function heirsAsIfNotRenounced(heirs: Heir[]): Heir[] {
  return heirs.map((h) => (isRenouncedHeir(h) ? { ...h, isHeir: true } : h));
}

/**
 * §24①1호 「선순위인 상속인이 아닌 자에게 유증등을 한 재산의 가액」 — 협의분할(자산 배분) 중
 * 상속인 아닌 자(수유자·법인·isHeir===false 기타, `isRealHeir` 단일 진실)에게 배분한 금액 합.
 * 상속포기자(`isRenouncedHeir`)는 빼지 않는다 — 상증법 §2 4호가 상속인에 포함하고, §24 2호도
 * 「선순위인 상속인의 상속 포기」라고 써서 포기자를 선순위 상속인으로 부른다.
 * 강행규정이라 토글로 막지 않는다 — 명시 입력(`deductionInput.legateeAmountNonHeir`)이 없을 때의 도출값.
 * 미배분 자산은 법정상속분(상속인만)으로 가므로 0. 화면 제안(`suggestLegateeAmountNonHeir`)도 이 값을 쓴다.
 */
export function deriveLegateeAmountNonHeir(
  estateItems: ReadonlyArray<{ heirAllocations?: ReadonlyArray<{ heirId: string; amount: number }> }>,
  heirs: Heir[],
): number {
  const nonHeirIds = new Set(
    heirs.filter((h) => !isRealHeir(h) && !isRenouncedHeir(h)).map((h) => h.id),
  );
  if (nonHeirIds.size === 0) return 0;
  let total = 0;
  for (const item of estateItems) {
    for (const a of item.heirAllocations ?? []) {
      if (nonHeirIds.has(a.heirId)) total += a.amount;
    }
  }
  return total;
}

/**
 * 법정상속분 산정. legatee(수유자)·corporate(영리법인)·isHeir===false 제외.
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
  const children = eligible.filter((h) => h.relation === "child");
  const ascendants = eligible.filter((h) => h.relation === "lineal_ascendant");
  const siblings = eligible.filter((h) => h.relation === "sibling");
  const others = eligible.filter((h) => h.relation === "other");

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
 *   수유자·법인은 법정상속분이 없어 false.
 */
export function isHeirInLegalOrder(h: Heir, heirs: readonly Heir[]): boolean {
  const ranked = isRenouncedHeir(h) ? heirs.map((x) => (x.id === h.id ? { ...x, isHeir: true } : x)) : [...heirs];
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
  const survAscend = eligibleNormal.filter(
    (h) => h.relation === "lineal_ascendant",
  );
  const survSiblings = eligibleNormal.filter((h) => h.relation === "sibling");
  const survOthers = eligibleNormal.filter((h) => h.relation === "other");

  // 대습상속인 그룹 (substituteForRelation별). 대습상속인은 isHeir:false 잔재와 무관하게 편입
  //   (며느리·사위를 "기타"로 추가 시 isHeir:false가 붙는데 대습 전환 후에도 잔존 — C-1).
  const subHeirs = heirs.filter((h) => h.substituteGroupId != null);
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

  const childSlots = survChildren.length + childGroups.size;
  const siblingSlots = survSiblings.length + siblingGroups.size;

  // 활성 순위 결정 (기존 :50-63 순서 = §1000/§1003①)
  let activeSurvivors: Heir[] = [];
  let activeGroups = new Map<string, Heir[]>();
  let spouseSharesWithBlood = false;
  if (childSlots > 0) {
    activeSurvivors = survChildren;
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
