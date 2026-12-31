/**
 * §89② 배제의 **합가(동거봉양·혼인) 축** — 「소득세법 시행령」 §156의2⑧·⑨ (분양권은 §156의3⑥) + 합친 뒤 분양권 취득(7572 · 5364).
 *
 * `transfer-tax-89-2-exclusion.ts`가 915줄로 파일 크기 정책(트리거 800)을 넘어 분리했다(2026-10-11, 결정 #7·#9로 늘어난 몫).
 * 부모는 이 파일의 함수를 부르고, 이 파일은 부모를 **타입으로만** 참조한다(런타임 순환 없음).
 */
import type { Article89Clause2Input, Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import type { MergedHouseholdFirstHouse } from "./types/transfer.types";
import type { PresaleRight } from "./types/multi-house-surcharge.types";
import { isWithinDeadline } from "./civil-period";
import { TRANSFER } from "./legal-codes";
import { resolveMergeExemptionYears } from "./data/merge-exemption-era";
import { resolve1562Clause3Years } from "./data/article-156-2-completion-era";
import { acquiredOnForMerge, classifyMergeHouse, sellingAcquiredOnForMerge } from "./one-house/merge-composition";
import {
  PARENTAL_CARE_AGE_CARE_BENEFIT_NOT_IN_RIGHTS_REASON,
  PARENTAL_CARE_AGE_CONFIRM_NOTICE,
  parentalCareAgeVerdict,
} from "./one-house/parental-care-age";
import { resolveAcquiredRightTiming } from "./transfer-tax-89-2-acquired-right-timing";
import { isHeirInheritedRight } from "./transfer-inheritance-exclusion";

/**
 * 혼인으로 2주택이 된 뒤 **분양권을 취득**하고 혼인 전 보유하던 주택을 양도하는 경우 — 서면-2021-부동산-7572(부동산납세과-1014, 2022.4.21.)
 * (결정 #7 하위 1 나). 회신 요지(국세청 상세 페이지 원문): 「1주택(A)을 소유하고 있는 자와 1주택(B)을 소유하고 있는 자가 혼인함으로써
 * 1세대 2주택이 된 상태에서 종전주택(A, B주택 중 나중에 취득한 주택)을 취득한 날부터 1년 이상 지난 후 분양권을 취득하는 경우로서
 * 분양권을 취득한 날부터 3년 이내에 그리고 혼인한 날부터 5년 이내에 혼인 전 보유하던 주택을 양도할 때에는 … 영 제155조제5항 및
 * 같은 영 제156조의3제2항에 따라 이를 1세대1주택으로 보아 제154조제1항을 적용」.
 *
 * **동거봉양 합가**도 같다 — 서면-2021-부동산-5364(부동산납세과-1911, 2022.7.4.): 합가로 2주택이 된 뒤 종전주택 취득일부터 1년 이상 지나 분양권을
 * 취득하고, 분양권 취득일부터 3년 안 · 합가일부터 10년 안에 합가 전 주택을 양도하면 영 제155조제4항 및 제156조의3제2항에 따라 비과세.
 * 1년의 기산 주택만 다르다(혼인 = 나중에 취득한 주택 · 동거봉양 = 양도하는 종전주택 — 각 회신의 문언).
 *
 * 합가 전 보유 구성 선언(`mergedHouseholdFirstHouse`)과 무관하게 **명부 날짜**로 판정한다:
 *   ① 혼인·동거봉양 중 하나만 있다 · ② 권리는 분양권 1개이고 합친 날 **후** 취득(합가 당시 권리는 ⑧⑨ 구성 선언 축) · 상속 분양권 아님
 *   ③ 「먼저 양도」 · 혼인일 이후 양도 · 혼인한 날부터 N년 이내(N = 양도일 연혁 `resolveMergeExemptionYears` — 회신 당시 5년, 현행 10년)
 *   ④ 명부: 양도 주택 외 정확히 1채, 둘 다 혼인일(당일 포함) 이전 취득, 그 1채가 배우자 쪽(`mergeOrigin` counterpart_side)
 *   ⑤ 분양권 취득이 「나중에 취득한 주택」 취득 후 1년 이상 · 분양권 취득일부터 3년 이내 양도 — §156의3② 타이밍 leaf를 그대로 재사용
 * 하나라도 못 채우면(명부가 없어 나중 취득 주택을 못 가리는 경우 포함) 이 경로는 서지 않는다 — 불리하게 단정하지 않고 구성 선언 축이 판정한다.
 */
export function resolveMergeThenPresaleRight(
  input: Article89Clause2Input,
  rights: readonly PresaleRight[],
): Article89Clause2Result | undefined {
  const marriageDate = input.marriageMerge?.marriageDate;
  const parentalCareDate = input.parentalCareMerge?.mergeDate;
  const mergeDate = marriageDate ?? parentalCareDate;
  if (!mergeDate || (marriageDate && parentalCareDate)) return undefined;
  // §155④ — 직계존속 연령 요건(요양급여 갈래 포함)은 합가 특례 단독과 같은 leaf로 본다.
  if (parentalCareDate && parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "155_4", input.transferDate) !== "met") return undefined;
  if (rights.length !== 1 || rights[0].type !== "presale_right" || isHeirInheritedRight(rights[0])) return undefined;
  const right = rights[0];
  if (right.acquisitionDate.getTime() <= mergeDate.getTime()) return undefined;
  if (input.isFirstTransferredInMerge !== true || input.transferDate < mergeDate) return undefined;
  if (!isWithinDeadline(mergeDate, resolveMergeExemptionYears(marriageDate ? "marriage" : "parental_care", input.transferDate), input.transferDate)) return undefined;

  const houses = input.houses ?? [];
  const sellingId = input.sellingHouseId ?? houses[0]?.id;
  // 주택 수에서 이미 빠진 행(조특법 제외 · 재고주택)은 합가 구성 판정(`mergeRosterOthers`)처럼 세지 않는다. 상속주택(§155②③)을 뺀 세대는
  // 합가 · 분양권에 특례가 하나 더 겹치는 것이라 이 경로로 보지 않는다(세 특례 상한).
  if ((input.inheritedHouseExclusionCount ?? 0) > 0) return undefined;
  const excluded = new Set(input.knownHouseExclusionHouseIds ?? []);
  const others = houses.filter((h) => h.id !== sellingId && !excluded.has(h.id));
  if (others.length !== 1) return undefined;
  const other = others[0];
  if (sellingAcquiredOnForMerge(input) > mergeDate || classifyMergeHouse(acquiredOnForMerge(other), mergeDate, other.mergeOrigin) !== "counterpart_side") {
    return undefined;
  }
  // 헐고 다시 지은 주택은 헐기 전 취득일로 선후를 가린다(사용자 결정) — 위 합가 구성 판정과 같은 날짜
  const sellingAcquired = sellingAcquiredOnForMerge(input);
  const otherAcquired = acquiredOnForMerge(other);
  // 혼인 회신(7572)은 「나중에 취득한 주택」, 동거봉양 회신(5364)은 「종전주택」(양도 주택)의 취득일부터 1년을 센다.
  const later = marriageDate && otherAcquired > sellingAcquired ? otherAcquired : sellingAcquired;
  const timing = resolveAcquiredRightTiming(
    { ...input, acquisitionDate: later },
    right,
    marriageDate ? TRANSFER.MARRIAGE_MERGE_EXEMPT : TRANSFER.PARENTAL_CARE_MERGE_EXEMPT,
  );
  return timing.status === "exception_met" ? timing : undefined;
}

/**
 * 합가(동거봉양·혼인) 축의 판정 — 「소득세법 시행령」 §156의2⑧·⑨.
 *
 * ## 네 갈래
 *
 * · `no_merge`     — 합가 사실 자체가 없다. 화면에 합가일 칸이 있으므로 **미입력은 미해당**이다.
 * · `undeclared`   — 합가는 있고 **날짜·선언 게이트를 통과**했는데 **합가 전 보유 구성**을 선언하지 않았다 ⇒ **불성립 + 확인 필요**
 *                    (결정 #7 — 모름 = 혜택 불성립, 2026-10-04 원칙 1. 종전: 판정 불가·비과세 유지). 고지는 이 배제가 결론을 가를 때만.
 * · `unmet`        — 게이트(먼저 양도 · 합가 이후 양도 · N년 기한)에서 떨어졌거나, 선언했는데 어느 호에도 해당하지 않는다
 *                    ⇒ 이 축은 결론이 났다. 게이트는 구성 판정보다 **먼저**다(S05-6 · S05-1).
 * · `met`          — 어느 호에 해당한다 ⇒ **직접 1세대1주택 의제**(타이밍 요건 없음).
 *
 * ## ⚠️ §155④⑤와 술어를 공유하지 않는다
 *
 * 재사용하는 것은 **합가일과 선양도 두 사실**까지다. §155④⑤는 주택 + 주택 조합이라 아래
 * 3·4·5호의 「합가 전 보유 구성」 요건이 아예 없다.
 */
export type MergedHouseholdVerdict =
  | { status: "no_merge" }
  | { status: "undeclared"; articles: string[] }
  | { status: "unmet"; confirmNotes?: string[]; exclusionReasons?: string[] }
  | { status: "met"; exception: string };

const fmtDay = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;

/**
 * 세대의 권리가 **합침으로써** 보유하게 된 권리가 아니면 그 사유 (2026-12-30 — 결정 #7의 「해석 미확정 · 현행 유지」를 회신에 따라 바꿨다).
 *
 * ⑧·⑨ 본문은 「세대를 합침(혼인함)으로써 1세대가 1주택과 1조합원입주권 … 등을 소유하게 되는 경우」다.
 * · 합친 뒤에 **새로 취득한** 권리 — 사전-2018-법령해석재산-0678(2019.11.29.): 1주택자와 1입주권자가 혼인한 뒤 배우자가 입주권을 하나 더 취득하고
 *   혼인 전 주택을 양도하면 §89①3호를 적용하지 않는다. 원조합원은 기존주택 취득일, 그 밖은 권리 취득일(상가·토지 원조합원은 인가일)로 본다.
 * · 합친 뒤에 주택 1채가 **입주권 2개로** 바뀐 경우 — 서면-2023-법규재산-2489(2024.3.21.) 전단. 1개로 바뀐 경우는 그대로 적용한다
 *   (같은 회신 후단 · 사전-2025-법규재산-1081 — 근거는 §155⑤지만 결론이 같다).
 * 상속받은 권리는 보지 않는다(⑥·⑦ 축 — 두 특례의 겹침을 다룬 회신은 상속주택뿐이다: 1081).
 */
function rightsNotFromMerge(rights: readonly PresaleRight[], mergeDate: Date, clause: "⑧" | "⑨"): string | undefined {
  const event = clause === "⑧" ? "세대를 합친 날" : "혼인한 날";
  const own = rights.filter((r) => !isHeirInheritedRight(r));
  const after = own.find((r) => r.acquisitionDate.getTime() > mergeDate.getTime());
  if (after) {
    const name = after.type === "presale_right" ? "분양권" : "조합원입주권";
    const what = after.memberOrigin === "original_house" ? `${name}의 기존주택` : name;
    return (
      `${event}(${fmtDay(mergeDate)}) 뒤인 ${fmtDay(after.acquisitionDate)}에 ${what}을 취득했습니다 — ` +
      `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL}${clause}은 합침으로써 주택과 권리를 함께 소유하게 된 세대에 적용하므로 적용하지 않았습니다(사전-2018-법령해석재산-0678).`
    );
  }
  const converted = own.filter(
    (r) =>
      r.type === "redevelopment_right" &&
      r.memberOrigin === "original_house" &&
      r.managementDisposalApprovalDate !== undefined &&
      r.managementDisposalApprovalDate.getTime() > mergeDate.getTime(),
  );
  if (converted.length >= 2) {
    return (
      `${event}(${fmtDay(mergeDate)}) 뒤에 보유 주택이 조합원입주권 ${converted.length}개로 바뀌었습니다 — ` +
      "주택과 입주권 2개를 보유한 상태에서 주택을 양도하면 합가 특례를 적용하지 않습니다(서면-2023-법규재산-2489)."
    );
  }
  return undefined;
}

/**
 * 합친 뒤 **조합원입주권**을 취득해 3년 안에 합가 전 주택을 양도한 2주택 세대 — 같은 모양의 분양권 회신(서면-2021-부동산-7572 · 5364)은 비과세지만
 * 입주권을 다룬 해석은 확인하지 못했다. 과세로 두고 확인 필요를 남긴다.
 */
function rightAfterMergeConfirmNote(input: Article89Clause2Input, rights: readonly PresaleRight[]): string | undefined {
  const [right] = rights;
  if (rights.length !== 1 || right.type !== "redevelopment_right" || input.householdHousingCount !== 2) return undefined;
  if (input.marriageMerge?.marriageDate && input.parentalCareMerge?.mergeDate) return undefined;
  if (!isWithinDeadline(right.acquisitionDate, resolve1562Clause3Years(input.transferDate), input.transferDate)) return undefined;
  return (
    "혼인·동거봉양 합가로 2주택이 된 뒤 분양권을 취득한 세대는 분양권 취득일부터 3년 안에 합가 전 주택을 양도하면 비과세한다는 회신이 있습니다" +
    "(서면-2021-부동산-7572 · 서면-2021-부동산-5364). 조합원입주권을 취득한 경우를 다룬 해석은 확인하지 못해 적용하지 않았습니다(확인 필요)."
  );
}

/**
 * **일시적 2주택자**가 권리 1개만 가진 사람과 합친 세대 — 서면-2022-부동산-5519(부동산납세과-751, 2023.3.20. · 혼인 · 분양권) ·
 * 서면-2018-부동산-1263(2019.1.25. · 동거봉양 · 입주권): 신규 주택을 취득한 날부터 §155① 허용기간 안에 종전주택을 양도하면 비과세한다.
 *
 * 선언(`temporary_two_house`)은 「그 권리가 상대방의 것」이라는 사실만 받는다. 양도자 쪽이 합치기 전에 신규 주택 1채를 가졌는지는 명부로 확인하고,
 * 기간·보유·거주는 본체 판정(§155① · §154①)이 본다. 상대방이 주택까지 가졌으면 3주택이라 여기 오지 않는다(0418).
 * @returns 요건을 갖추면 `undefined`, 아니면 불성립 사유
 */
function temporaryTwoHouseMergeFailure(input: Article89Clause2Input, rights: readonly PresaleRight[], mergeDate: Date): string | undefined {
  const sellingId = input.sellingHouseId ?? input.houses?.[0]?.id;
  const excluded = new Set(input.knownHouseExclusionHouseIds ?? []);
  const others = (input.houses ?? []).filter((h) => h.id !== sellingId && !excluded.has(h.id));
  const newHouseDate = input.temporaryTwoHouse?.newAcquisitionDate.getTime();
  const [newHouse] = others;
  const holds =
    rights.length === 1 &&
    !isHeirInheritedRight(rights[0]) &&
    // 상속주택(§155②③)까지 뺀 세대는 특례가 하나 더 겹친다(세 특례 상한)
    (input.inheritedHouseExclusionCount ?? 0) === 0 &&
    others.length === 1 &&
    sellingAcquiredOnForMerge(input) <= mergeDate &&
    classifyMergeHouse(acquiredOnForMerge(newHouse), mergeDate, newHouse.mergeOrigin) === "seller_side" &&
    newHouseDate !== undefined &&
    (newHouseDate === newHouse.acquisitionDate.getTime() || newHouseDate === acquiredOnForMerge(newHouse).getTime());
  if (holds) return undefined;
  return (
    "합가 전 보유 구성을 「주택 2채(일시적 2주택)」로 골랐지만 적용하지 않았습니다 — 합치기 전에 양도자 쪽이 종전 주택과 신규 주택 1채를 갖고 있었고, " +
    "상대방이 가진 조합원입주권·분양권 1개와 합쳐 2주택과 권리 1개가 된 세대여야 합니다(서면-2022-부동산-5519 · 서면-2018-부동산-1263)."
  );
}

export function resolveMergedHouseholdVerdict(
  input: Article89Clause2Input,
  /** §89②의 권리(`isClause2Right`를 지난 것) */
  rights: readonly PresaleRight[],
): MergedHouseholdVerdict {
  const parentalCareDate = input.parentalCareMerge?.mergeDate;
  const marriageDate = input.marriageMerge?.marriageDate;
  if (!parentalCareDate && !marriageDate) return { status: "no_merge" };

  /**
   * 🔑 **게이트 순서** — 날짜·선언 게이트(먼저 양도 → 합가 이후 양도 → N년 기한)를 **합가 전 구성 판정보다 먼저** 본다
   * (S05-6 순서 정정 · S05-1). 날짜가 안 맞으면 「모름」을 말할 자리가 없다 — 구성을 몰라서가 아니라 그 합가 축 자체가
   * 불성립이다(형제 §155④⑤ `matchMergeGateAndComposition`이 같은 순서다). 종전에는 구성 미선언이면 기한이 지났거나
   * 「먼저 양도」가 아니어도 판정 보류(비과세 종전 동작)로 새서, 불성립이 확정된 세대까지 비과세로 나왔다.
   * 미선언을 어떻게 처리할지(보류 vs 불성립)는 이 순서와 **별개 결정**이다 — 게이트를 통과한 뒤의 미선언은 종전대로 판정 보류다.
   */
  // ⑧·⑨ 본문 공통 — 「합친 날부터 N년 이내에 **먼저 양도하는 주택**」.
  if (input.isFirstTransferredInMerge !== true) return { status: "unmet" };
  // ⑧·⑨ 본문은 「2주택과 2조합원입주권 등」까지다 — 합가로 3주택과 권리를 가진 세대에는 적용하지 않는다(사전-2025-법규재산-0418, 2025.6.26.).
  if (input.householdHousingCount >= 3) {
    return {
      status: "unmet",
      exclusionReasons: [
        `주택 ${input.householdHousingCount}채와 조합원입주권·분양권을 보유한 세대라 합가 특례(${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL} ⑧·⑨ · 분양권은 ${TRANSFER.PRESALE_MERGE_156_3_6})를 적용하지 않았습니다` +
          "(사전-2025-법규재산-0418).",
      ],
    };
  }

  const axes: { date: Date | undefined; clause: "⑧" | "⑨" }[] = [
    { date: parentalCareDate, clause: "⑧" },
    { date: marriageDate, clause: "⑨" },
  ];
  const confirmNotes: string[] = [];
  const exclusionReasons: string[] = [];
  const alive = axes.filter((axis): axis is { date: Date; clause: "⑧" | "⑨" } => {
    if (!axis.date) return false;
    // 「합친 날(혼인한 날)부터」 — 합가(혼인) **전** 양도는 「합침으로써 … 소유하게 되는 경우」가 아직 성립하지 않았다(S05-1).
    // 같은 날 양도는 포함한다(`merge-deeming.ts` `matchMergeGateAndComposition`과 같은 경계).
    if (input.transferDate < axis.date) return false;
    // N = 양도일 연혁.
    const years = resolveMergeExemptionYears(axis.clause === "⑧" ? "parental_care" : "marriage", input.transferDate);
    if (!isWithinDeadline(axis.date, years, input.transferDate)) return false;
    // ⑧2호 「60세 이상의 직계존속」 — 요양급여 갈래는 없다(결정 #9). 연령 칸을 비우면 모름 = 불성립 + 확인 필요.
    if (axis.clause === "⑧") {
      const age = parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "156_2_8", input.transferDate);
      if (age === "unknown") confirmNotes.push(PARENTAL_CARE_AGE_CONFIRM_NOTICE);
      if (age === "unmet" && input.parentalCareMerge?.parentAge === "care_benefit") {
        exclusionReasons.push(PARENTAL_CARE_AGE_CARE_BENEFIT_NOT_IN_RIGHTS_REASON);
      }
      if (age !== "met") return false;
    }
    // 「합침으로써 … 소유하게 되는 경우」 — 합친 뒤 생긴 권리면 보유 구성을 물을 자리가 없다.
    const notFromMerge = rightsNotFromMerge(rights, axis.date, axis.clause);
    if (notFromMerge) {
      exclusionReasons.push(notFromMerge);
      const confirm = rightAfterMergeConfirmNote(input, rights);
      if (confirm) confirmNotes.push(confirm);
      return false;
    }
    return true;
  });
  if (alive.length === 0) {
    return {
      status: "unmet",
      ...(confirmNotes.length ? { confirmNotes: [...new Set(confirmNotes)] } : {}),
      ...(exclusionReasons.length ? { exclusionReasons: [...new Set(exclusionReasons)] } : {}),
    };
  }

  const declared = input.mergedHouseholdFirstHouse;
  if (declared === undefined) {
    return {
      status: "undeclared",
      articles: alive.map(({ clause }) => `소득세법 시행령 §156의2 ${clause}`),
    };
  }

  if (declared.kind === "temporary_two_house") {
    const failures: string[] = [];
    for (const { date, clause } of alive) {
      const failure = temporaryTwoHouseMergeFailure(input, rights, date);
      if (!failure) return { status: "met", exception: `소득세법 시행령 §156의2 ${clause}` };
      failures.push(failure);
    }
    return { status: "unmet", exclusionReasons: [...new Set(failures)] };
  }

  for (const { date, clause } of alive) {
    const item = matchMergedHouseholdClause(declared, {
      mergeDate: date,
      // ⑧·⑨ 「합친 날 이전에 소유하던 주택」 — 헐고 다시 지은 주택은 헐기 전 취득일
      houseAcquisitionDate: sellingAcquiredOnForMerge(input),
      completionDate: input.acquisitionDate,
      isParentalCare: clause === "⑧",
    });
    if (item) return { status: "met", exception: `소득세법 시행령 §156의2 ${clause}${item}` };
  }
  return { status: "unmet" };
}

/**
 * 최초양도주택이 ⑧3·4·5호(⑨2·3·4호) 중 어디에 해당하는가 — 해당 호·목 표기를 돌려준다.
 *
 * ## 🔑 ⑨는 **호 번호가 하나씩 당겨진다**
 *
 * ⑨에는 「60세 이상 직계존속」인 제2호가 없어 제1호 하나뿐이다 ⇒ **2호 = ⑧3호 · 3호 = ⑧4호 ·
 * 4호 = ⑧5호**. 인용 문자열을 상수로 묶으면 조용히 틀린다.
 *
 * ## 🔑 3·4호와 5호는 취득 시점의 방향이 **반대**다
 *
 * 3·4호는 「합친 날 이전에 … **소유하던** 주택」이고, 5호는 합가 전 권리에 의하여 「합친 날
 * **이후에 취득하는** 주택」이다. 한 조건으로 묶을 수 없다.
 */
function matchMergedHouseholdClause(
  declared: Exclude<MergedHouseholdFirstHouse, { kind: "temporary_two_house" }>,
  p: { mergeDate: Date; houseAcquisitionDate: Date; completionDate: Date; isParentalCare: boolean },
): string | undefined {
  /** ⑧ 기준 호 번호 → ⑨는 하나 당겨진다. */
  const no = (parentalCareNo: number) => (p.isParentalCare ? parentalCareNo : parentalCareNo - 1);
  const ownedBeforeMerge = p.houseAcquisitionDate <= p.mergeDate;
  // 5호 「합친 날 이후에 취득하는 주택」은 권리로 새로 받은 주택이라 「취득일」(완공일) 그대로다
  const acquiredAfterMerge = p.completionDate > p.mergeDate;

  switch (declared.kind) {
    case "house_only":
      return ownedBeforeMerge ? `${no(3)}호` : undefined;
    case "initial_right":
      // 가목은 요건이 **둘**이다 — 「인가일 이후 취득」 그리고 「취득 후 1년 이상 거주」.
      return ownedBeforeMerge && declared.acquiredAfterApproval && declared.residedOneYear
        ? `${no(4)}호가목`
        : undefined;
    case "succeeded_right":
      return ownedBeforeMerge && declared.ownedBeforeRight ? `${no(4)}호나목` : undefined;
    case "presale_right":
      return ownedBeforeMerge && declared.ownedBeforeRight ? `${no(4)}호다목` : undefined;
    case "right_only":
      return acquiredAfterMerge ? `${no(5)}호` : undefined;
    case "none":
      return undefined;
  }
}
