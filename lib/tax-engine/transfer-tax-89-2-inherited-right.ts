/**
 * §89② 배제의 **상속받은 권리·주택 축** — 「소득세법 시행령」 §156의2⑥·⑦ · §156의3④·⑤ 의 「상속개시 당시 보유한 주택」 날짜 판정(결정 #8)과,
 * 최종 결과가 배제(`excluded`)일 때 사유·확인 필요를 결과에 싣는 래퍼(`withClause2TraceNotes`).
 *
 * `transfer-tax-89-2-exclusion.ts` 분리(2026-10-11, 파일 크기 정책). 부모를 **타입으로만** 참조한다(런타임 순환 없음).
 */
import type { Article89Clause2Input, Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import type { PresaleRight } from "./types/multi-house-surcharge.types";
import { INHERITED_HOUSE, TRANSFER } from "./legal-codes";
import {
  isDecedentGiftExclusionApplicable,
  qualifiesAsInheritanceGeneralHouse,
} from "./data/inheritance-general-house-era";
import { isHeirInheritedHouse, isSecondClausePoolHouse } from "./transfer-inheritance-exclusion";
import { replacementHouseOriginReason, type ReplacementHouseOriginBlock } from "./one-house/replacement-house";
import { ARTICLE_89_2_GENERAL_EXCLUSION_LABEL } from "./transfer-tax-89-2-right-timing-core";
import { sellingOldHouseDate } from "./transfer-tax-89-2-acquired-right-timing";

/**
 * 「상속개시 당시 보유한 주택」(§156의2⑥·⑦ · §156의3④·⑤ 후단) 요건이 날짜로 깨졌거나(`after`) 날짜를 몰라(`unknown`)
 * 상속 예외를 적용하지 않은 사실 — 최종 결과가 `excluded`일 때만 사유·확인 필요로 옮긴다(`withClause2TraceNotes`).
 * 다른 예외(③ 타이밍 등)로 `exception_met`이 되면 이 사실은 결론에 영향이 없어 버린다.
 */
export type Article89Clause2Trace = {
  /** 합가(혼인) 전 보유 구성 미선언 — 불성립 + 확인 필요(결정 #7). 최종 결과가 `excluded`일 때만 `undeclaredMergeArticles`로 옮긴다. */
  mergeUndeclared?: string[];
  /** ⑧ 직계존속 연령 요건 미선택(모름) 확인 필요 / 요양급여 갈래가 이 경로에 없다는 사유(결정 #9). */
  mergeConfirmNotes?: string[];
  mergeExclusionReasons?: string[];
  rights?: { kind: "after" | "unknown"; right: PresaleRight; newBuildAllowed: boolean; inheritedDate?: Date };
  /** 피상속인과 같은 세대였는지 모르거나 답하지 않아 상속 예외를 적용하지 않은 권리 종류 — 불성립 + 확인 필요(주택 축 `isHouseholdUnconfirmed`와 같은 규약). */
  householdUnconfirmed?: PresaleRight["type"][];
  /** 상속인이 아닌 사람이 유증·사인증여로 받은 권리 종류 — 상속받은 권리로 보지 않았다(`isHeirInheritedRight`) · 확인 필요. */
  nonHeirRights?: PresaleRight["type"][];
  houses?: { kind: "after" | "unknown"; rightTypes: PresaleRight["type"][] };
  /** 상속받은 주택 1채가 상속 뒤 조합원입주권 여러 개로 바뀌어 상속주택 특례를 적용하지 않은 권리 수(4203). */
  inheritedHouseSplit?: number;
  /** 상속받은 주택이 입주권으로 바뀐 것인지 — 관리처분계획 인가일이 없어 가리지 못했다(모름 = 불성립 + 확인 필요). */
  inheritedHouseApprovalUnknown?: boolean;
  /** §156의2⑤ 대체주택을 선언했으나 입주권 승계취득(또는 경위 모름)으로 불성립(N-02) — 일반 배제 사유·확인 필요로 옮긴다. */
  replacementHouseOrigin?: ReplacementHouseOriginBlock;
};

export function withClause2TraceNotes(r: Article89Clause2Result, trace: Article89Clause2Trace): Article89Clause2Result {
  if (r.status !== "excluded") return r;
  const reasons: string[] = [];
  const confirm: string[] = [];
  let basis: string | undefined;
  if (trace.rights) {
    const { kind, right, newBuildAllowed, inheritedDate } = trace.rights;
    const clause = right.type === "redevelopment_right" ? `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑥·⑦` : `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ④·⑤`;
    const name = right.type === "redevelopment_right" ? "조합원입주권" : "분양권";
    basis = clause;
    const general = newBuildAllowed
      ? "「상속개시 당시 보유한 주택」(또는 그때 보유한 권리로 사업시행 완료 후 취득한 신축주택)"
      : "「상속개시 당시 보유한 주택」";
    if (kind === "after") {
      reasons.push(
        `양도하는 주택을 상속받은 ${name}의 상속개시일(${inheritedDate ? isoDay(inheritedDate) : "미상"})보다 뒤에 취득했습니다 — ${clause}의 일반주택은 ${general}만 해당하므로 상속받은 ${name}의 특례를 적용하지 않고 일반 권리로 판정했습니다.`,
      );
    } else {
      confirm.push(
        `상속받은 ${name}의 상속개시일이 없어 양도하는 주택이 ${general}인지 판정하지 못했고 ${clause}를 적용하지 않았습니다(확인 필요) — 상속개시일을 입력하면 판정합니다.`,
      );
    }
  }
  if (trace.householdUnconfirmed && trace.householdUnconfirmed.length > 0) {
    const redev = trace.householdUnconfirmed.includes("redevelopment_right");
    const presale = trace.householdUnconfirmed.includes("presale_right");
    const clause = [redev && `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑥ 단서`, presale && `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ④ 단서`]
      .filter(Boolean)
      .join("·");
    const name = [redev && "조합원입주권", presale && "분양권"].filter(Boolean).join("·");
    basis ??= redev ? `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑥` : `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ④`;
    confirm.push(
      `상속받은 ${name}을 받을 때 피상속인과 같은 세대였는지 모르거나 답하지 않아 ${clause}의 상속 예외를 적용하지 않았습니다(확인 필요) — ` +
        "「분양권·입주권」 입력에서 별도세대·동일세대를 고르면 판정합니다.",
    );
  }
  if (trace.nonHeirRights && trace.nonHeirRights.length > 0) {
    const redev = trace.nonHeirRights.includes("redevelopment_right");
    const presale = trace.nonHeirRights.includes("presale_right");
    const clause = [redev && `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑥·⑦`, presale && `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ④·⑤`]
      .filter(Boolean)
      .join("·");
    const name = [redev && "조합원입주권", presale && "분양권"].filter(Boolean).join("·");
    basis ??= redev ? `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑥` : `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ④`;
    confirm.push(
      `상속인이 아닌 사람이 유증·사인증여로 받은 ${name}은 상속받은 권리로 보지 않아 ${clause}의 상속 특례를 적용하지 않았습니다(확인 필요) — ` +
        "이 특례에 대한 직접 해석은 없고, 같은 낱말(「상속받은」)을 상속인으로 읽은 해석(부동산거래관리과-307 · 조심2013중2654)을 따랐습니다.",
    );
  }
  if (trace.houses) {
    // 세대가 가진 권리 종류의 조문만 말한다(입주권 → §156의2⑦1호, 분양권 → §156의3⑤1호) — 확인해도 소용없는 조문을 가리키지 않는다.
    const redev = trace.houses.rightTypes.includes("redevelopment_right");
    const presale = trace.houses.rightTypes.includes("presale_right");
    const clause = [redev && `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑦1호`, presale && `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ⑤1호`]
      .filter(Boolean)
      .join("·");
    basis ??= redev ? `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑦` : `${TRANSFER.PRESALE_ONE_HOUSE_SPECIAL} ⑤`;
    if (trace.houses.kind === "after") {
      reasons.push(
        `양도하는 주택을 상속개시 뒤에 취득했습니다 — ${clause} 후단의 일반주택은 「상속개시 당시 보유한 주택」만 해당하고(상속개시 당시 보유한 권리로 완공된 신축주택은 포함하는 문구가 없습니다) 상속받은 주택을 이용한 특례를 적용하지 않았습니다.`,
      );
    } else {
      confirm.push(
        `상속주택의 상속개시일이 없어 양도하는 주택이 「상속개시 당시 보유한 주택」인지 판정하지 못했고 ${clause}를 적용하지 않았습니다(확인 필요) — 상속개시일을 입력하면 판정합니다.`,
      );
    }
  }
  if (trace.inheritedHouseSplit) {
    basis ??= INHERITED_HOUSE.EXEMPTION_SOLE_BASIS;
    reasons.push(
      `상속받은 주택이 상속 뒤 조합원입주권 ${trace.inheritedHouseSplit}개로 바뀌었습니다 — 1주택과 입주권 2개 이상을 보유한 상태에서 양도하는 주택에는 ` +
        `상속주택 특례(${INHERITED_HOUSE.EXEMPTION_SOLE_BASIS})를 적용하지 않습니다(서면-2022-법규재산-4203).`,
    );
  }
  if (trace.inheritedHouseApprovalUnknown) {
    basis ??= INHERITED_HOUSE.EXEMPTION_SOLE_BASIS;
    confirm.push(
      `상속받은 주택이 상속 뒤 조합원입주권으로 바뀐 것이면 상속주택 특례(${INHERITED_HOUSE.EXEMPTION_SOLE_BASIS})를 적용할 수 있습니다(재산세과-1723). ` +
        "관리처분계획 인가일이 없어 판정하지 않았습니다(확인 필요) — 인가일을 입력하면 판정합니다.",
    );
  }
  const undeclaredMerge = trace.mergeUndeclared;
  confirm.push(...(trace.mergeConfirmNotes ?? []));
  reasons.push(...(trace.mergeExclusionReasons ?? []));
  basis ??= trace.mergeExclusionReasons?.length ? TRANSFER.RIGHT_ONE_HOUSE_SPECIAL : undefined;
  // N-02 — 대체주택 경위 불성립은 상속 축이 아니라 일반 배제 사유다(일반 배제 카드 라벨 · 상속 축 사유가 함께 있으면 상속 카드가 우선).
  const generalReasons: string[] = [];
  if (trace.replacementHouseOrigin) {
    const text = replacementHouseOriginReason(trace.replacementHouseOrigin);
    if (trace.replacementHouseOrigin.kind === "successor") generalReasons.push(text);
    else confirm.push(text);
  }
  if (reasons.length === 0 && generalReasons.length === 0 && confirm.length === 0 && !undeclaredMerge) return r;
  return {
    ...r,
    ...(undeclaredMerge ? { undeclaredMergeArticles: undeclaredMerge } : {}),
    // 상속 축 사유가 있으면 상속 카드(종전 id·라벨)가 우선이다 — 일반 배제 라벨(D-47)을 거둔다.
    ...(reasons.length > 0
      ? { exclusionReasons: [...(r.exclusionReasons ?? []), ...reasons, ...generalReasons], exclusionBasis: basis ?? r.exclusionBasis, exclusionLabel: undefined }
      : generalReasons.length > 0
        ? {
            exclusionReasons: [...(r.exclusionReasons ?? []), ...generalReasons],
            exclusionBasis: r.exclusionBasis ? `${r.exclusionBasis} · ${TRANSFER.REPLACEMENT_HOUSE_156_2_5}` : TRANSFER.REPLACEMENT_HOUSE_156_2_5,
            exclusionLabel: r.exclusionLabel ?? ARTICLE_89_2_GENERAL_EXCLUSION_LABEL,
          }
        : {}),
    ...(confirm.length > 0 ? { confirmNotes: [...(r.confirmNotes ?? []), ...confirm] } : {}),
  };
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * 세대가 **양도 대상이 아닌 상속받은 주택**을 보유하는가 — §156의2⑦1호·§156의3⑤1호의 전제.
 * 양도 주택 식별은 `transfer-tax-house-exclusion-step.ts`의 §155②③ 제외와 **같은 규약**이다
 * (`sellingHouseId` 미지정 시 첫 항목).
 */
export function hasInheritedHouseOtherThanSelling(input: Article89Clause2Input): boolean {
  const houses = input.houses ?? [];
  const sellingId = input.sellingHouseId ?? houses[0]?.id;
  return houses.some((h) => isSeventhClauseInheritedHouse(h) && h.id !== sellingId);
}

/**
 * §156의2⑦1호 · §156의3⑤1호의 「상속받은 주택」 — **② 풀**(단독상속 · 공동상속 최대지분)만이다(D-42 · 결정 Q-16 (A)).
 * 공동상속 소수지분(③ 풀)은 §155③이 「해당 거주자의 주택으로 보지 아니한다」라 주택 수에서 빠지고(보유 시점 괄호 없음),
 * ⑦에는 공동상속주택 호가 없어 §156의2③④를 직접 적용한다(부동산거래관리과-128 · 2439·0109·법규과-1661도 ⑦을 거치지 않는다).
 * 소수지분에 ⑦ 후단(「상속개시 당시 보유한 주택」 한정)을 건 해석은 없고, 상속 뒤 취득 사안의 2013년 이후 정면 해석도 없다 —
 * 그 독법이면 결론이 갈리는 경우만 확인 필요를 단다(`coInheritedMinorityReadingNote`).
 */
function isSeventhClauseInheritedHouse(h: Parameters<typeof isHeirInheritedHouse>[0] & Parameters<typeof isSecondClausePoolHouse>[0]): boolean {
  return isHeirInheritedHouse(h) && isSecondClausePoolHouse(h);
}

/**
 * D-42 — 공동상속 소수지분을 ⑦1호로 세는 반대 독법(결정 Q-16 (B))이면 ⑦ 후단의 일반주택 한정이 깨져 배제였을 사안인가.
 * 그럴 때만(결론을 가를 때만) 적용한 독법과 해석 공백을 알린다.
 */
export function coInheritedMinorityReadingNote(input: Article89Clause2Input, result: Article89Clause2Result): string | undefined {
  if (result.status !== "exception_met") return undefined;
  const houses = input.houses ?? [];
  const sellingId = input.sellingHouseId ?? houses[0]?.id;
  const minority = houses.filter((h) => isHeirInheritedHouse(h) && !isSecondClausePoolHouse(h) && h.id !== sellingId);
  if (minority.length === 0) return undefined;
  const altVerdicts = minority.map((h) =>
    qualifiesAsInheritanceGeneralHouse({
      generalHouseAcquisitionDate: sellingOldHouseDate(input),
      inheritedDate: h.inheritedDate,
      transferDate: input.transferDate,
    }),
  );
  if (altVerdicts.every((v) => v === "yes")) return undefined;
  return (
    `공동상속주택 소수지분은 ${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑦1호의 「상속받은 주택」으로 세지 않고 주택 수에서 빼(§155③) ` +
    `${result.exception ?? TRANSFER.RIGHT_ONE_HOUSE_SPECIAL}를 적용했습니다(부동산거래관리과-128). 소수지분에 ⑦ 후단(「상속개시 당시 보유한 주택」 한정)을 ` +
    "거는 독법이면 상속개시 뒤 취득한 이 주택은 특례를 받지 못하는데, 2013년 ⑦ 후단 신설 뒤 이 모양을 정면으로 다룬 해석은 확인하지 못했습니다(확인 필요)."
  );
}

/**
 * §156의2⑦ 후단 · §156의3⑤ — 「제3항 및 제4항의 규정을 적용받는 일반주택은 상속개시 당시 보유한 주택으로 한정한다」가
 * **성립하는가** (OH-12b · 결정 #8).
 *
 * 선언 토글(`generalHouseHeldAtInheritance`)은 폐지했다 — 보유 여부는 날짜로 정해지는 사실이다. §155② 경로와 **같은 leaf**
 * (`qualifiesAsInheritanceGeneralHouse`)로 모든 상속주택을 판정한다:
 *   · `yes`     — 2013-02-15 전 취득 일반주택(제24356호 부칙 제20조 — 한정 없음)이거나 상속개시 전 취득이 날짜로 확인된다.
 *   · `no`      — 상속개시 뒤 취득. ⑦ 후단에는 「상속개시 당시 보유한 권리로 완공된 신축주택」을 포함하는 문구가 없으므로
 *                 신축주택 갈래(`generalHouseRightAtInheritance`)를 넘기지 **않는다**(⑥·④ 본문 괄호와 다르다).
 *   · `unknown` — 상속개시일을 모른다 → 불성립 + 확인 필요.
 */
export function inheritedHousesHeldVerdict(input: Article89Clause2Input): "yes" | "no" | "unknown" {
  const houses = input.houses ?? [];
  const sellingId = input.sellingHouseId ?? houses[0]?.id;
  const verdicts = houses
    .filter((h) => isSeventhClauseInheritedHouse(h) && h.id !== sellingId)
    .map((h) =>
      qualifiesAsInheritanceGeneralHouse({
        generalHouseAcquisitionDate: sellingOldHouseDate(input),
        inheritedDate: h.inheritedDate,
        transferDate: input.transferDate,
      }),
    );
  if (verdicts.includes("no")) return "no";
  if (verdicts.includes("unknown")) return "unknown";
  return "yes";
}

/**
 * 상속받은 것이 권리가 아니라 **주택**이었는가 — 상속개시일 뒤에 관리처분계획이 인가된 기존주택 원조합원 입주권이다.
 *
 * 그 세대가 일반주택을 양도하면 §156의2⑥이 아니라 §155② 상속주택 특례를 적용한다(서면인터넷방문상담4팀-164 · 재산세과-1723).
 * 상속·일반주택 요건(「상속개시 당시 보유」 · 순위 · 동일세대 단서)은 두 조문의 문언이 같아 같은 함수로 본다. 다른 점은 ⑥ 본문 괄호의
 * 「피상속인이 상속개시 당시 주택 또는 분양권을 소유하지 않은 경우」뿐이다 — 상속받은 그 주택이 있으므로 걸지 않는다.
 */
export function wasHouseAtInheritance(
  right: Pick<PresaleRight, "type" | "memberOrigin" | "inheritedDate" | "managementDisposalApprovalDate">,
): boolean {
  return (
    right.type === "redevelopment_right" &&
    right.memberOrigin === "original_house" &&
    right.inheritedDate !== undefined &&
    right.managementDisposalApprovalDate !== undefined &&
    right.managementDisposalApprovalDate.getTime() > right.inheritedDate.getTime()
  );
}

/**
 * 상속받은 권리가 §156의2⑥(입주권)·§156의3④(분양권)의 「상속받은 권리」로 **인정되는가**.
 *
 * ## 두 갈래로 답한다
 *
 * · `qualified`    — 요건을 모두 충족. ⑥(단독) 또는 ⑦(상속 외 권리 1개 동반)로 간다.
 * · `disqualified` — 요건 중 하나가 깨졌다(명시 선언 또는 **날짜**). 그 권리는 「상속받은 것」이 아니라
 *                    **일반 권리**로 취급되어 ③④ 타이밍 판정을 탄다. 일반주택 요건이 날짜로 깨졌거나 날짜를 몰라서
 *                    떨어졌으면 `trace`에 사실을 남겨 최종 결과가 배제일 때 사유·확인 필요로 옮긴다.
 *
 * ## 부정 선언은 `!== true` 규약을 따른다
 *
 * 순위 부적격·공동상속 소수지분·동일세대 등은 **체크박스가 화면에 있으므로** 미체크를 「아님」으로
 * 읽는다 — 주택 축(`transfer-inheritance-exclusion.ts`)이 §155②③에서 쓰는 것과 같은 규약이다.
 */
export function qualifyInheritedRight(
  right: PresaleRight,
  input: Article89Clause2Input,
  newBuildAllowed: boolean,
  trace: Article89Clause2Trace,
): "qualified" | "undetermined" | "disqualified" {
  // ── ⑥ 본문 괄호 ①: 피상속인이 상속개시 당시 **주택**을 소유하지 않았을 것 ──
  //    ⚠️ ⑮·⑫ 선택으로도 **면제되지 않는다**(⑮ 본문이 「주택은 소유하지 않고」를 전제로 건다).
  //    상속받은 것이 주택이었으면(§155②) 이 괄호와 아래 ②를 걸지 않는다 — 상속 외 권리가 함께 있는 ⑦ 모양은 종전대로다.
  const asHouse = newBuildAllowed && wasHouseAtInheritance(right);
  if (right.decedentOwnedHouseAtDeath === true && !asHouse) {
    if (newBuildAllowed && right.memberOrigin === "original_house" && right.managementDisposalApprovalDate === undefined) {
      trace.inheritedHouseApprovalUnknown = true;
    }
    return "disqualified";
  }

  // ── ⑥ 본문 괄호 ②: 피상속인이 **다른 종류의 권리**를 소유하지 않았을 것 ──
  //    §156의2⑮ · §156의3⑫ 선택이 이 요건**만** 면제한다.
  const article15Applied = input.inheritedRightChoiceWhenBothHeld === right.type;
  if (right.decedentOwnedOtherRightTypeAtDeath === true && !article15Applied && !asHouse) {
    return "disqualified";
  }

  // ── ⑥1~3호 / §156의3④1~2호 순위 ──
  if (right.isRankingDisqualifiedInheritedRight === true) return "disqualified";

  // ── 공동상속: ⑦3호가목 / ⑤5호가목 — 최대지분 상속인이 소유한 것으로 본다 ──
  if (right.isCoInherited === true && right.isLargestCoInheritedShareholder !== true) {
    return "disqualified";
  }

  // ── 피상속인 세대를 모르거나 답하지 않았다 — 모름 = 혜택 불성립 + 확인 필요(2026-10-04 원칙 1, 주택 행 §155②와 같은 규약).
  //    답은 한 칸의 3상태다. 미답이 별도세대로 읽혀 특례가 조용히 적용되던 것을 막는다.
  if (right.decedentSameHouseholdAtInheritance === undefined && right.decedentHouseholdUnconfirmed === true) {
    trace.householdUnconfirmed = [...(trace.householdUnconfirmed ?? []), right.type];
    return "disqualified";
  }

  // ── ⑥ 단서: 상속개시 당시 상속인·피상속인이 1세대였으면 원칙 배제 ──
  if (
    right.decedentSameHouseholdAtInheritance === true &&
    right.parentalCareMergeInheritedRight !== true
  ) {
    return "disqualified";
  }

  // ── 일반주택 요건: 상속개시일 소급 2년 내 피상속인 증여분이면 배제 ──
  //    OH-12c — 2018-02-13 이후 증여분부터(대통령령 제28637호 부칙 제16조 — ⑥·⑦ 함께 적용).
  if (
    isDecedentGiftExclusionApplicable({
      gifted: input.generalHouseGiftedFromDecedentWithin2yr,
      giftDate: input.generalHouseGiftDate,
    })
  ) {
    return "disqualified";
  }

  // ── 일반주택 요건: 「상속개시 당시 보유한 주택」 — **날짜로 판정**한다 (결정 #8) ──
  //    OH-12b — 2013-02-15 전 취득 일반주택에는 이 한정이 없다(제24356호 부칙 제20조 — §155②·§156의2⑥·⑦에 대한 부칙이고
  //    §156의3은 2021 신설이라 대상이 아니지만, 상속 분양권은 상속개시가 2021 이후라 2013 전 취득 주택은 어차피 보유다).
  //    상속개시일은 **행에 입력한 원값**이다 — 분양권은 `acquisitionDate`(상속개시일), 입주권은 `inheritedDate`.
  //    ⚠️ `presaleRightDefinitionAcquisitionDate`(정의일)를 쓰면 안 된다: 동일세대 상속은 피상속인 취득일로 바뀌어
  //       피상속인 취득일~상속개시일 사이에 산 주택이 「미보유」로 잘못 과세된다.
  const inheritedDate = right.type === "presale_right" ? right.acquisitionDate : right.inheritedDate;
  const held = qualifiesAsInheritanceGeneralHouse({
    // 헐고 다시 지은 주택은 헐기 전 주택을 보유한 것도 「상속개시 당시 보유」다(결론이 갈리면 확인 필요 — `withPredecessorSplitNote`)
    generalHouseAcquisitionDate: sellingOldHouseDate(input),
    inheritedDate,
    transferDate: input.transferDate,
    // 신축주택 갈래는 ⑥·④ 모양에서만(⑦·⑤ 후단에는 포함 문구가 없다).
    rightAtInheritance: newBuildAllowed ? input.generalHouseRightAtInheritance : undefined,
    // #12 — 재개발 신축주택(승계조합원 · 토지 출자 원조합원)은 「상속개시 당시 보유한 조합원입주권」을 선언이 아니라
    //   그 입주권의 취득일(승계일 · 인가일)로 정한다 — §155② 경로(`resolveInheritedHouseExclusionFromInput`)와 같은 규칙.
    //   종전에는 선언만 읽었고 화면은 이 경우 선언 칸을 열지 않아, 상속개시 당시 입주권을 보유했는데도 과세됐다.
    successorRightAcquisitionDate: newBuildAllowed ? input.newBuildRightAcquisitionDate : undefined,
  });
  if (held !== "yes") {
    // 모름 = 혜택 불성립 + 확인 필요(2026-10-04 원칙 1). 날짜로 확정된 `no`는 확정 불성립이다.
    trace.rights = { kind: held === "no" ? "after" : "unknown", right, newBuildAllowed, inheritedDate };
    return "disqualified";
  }

  return "qualified";
}
