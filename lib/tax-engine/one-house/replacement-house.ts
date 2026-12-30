/**
 * 「소득세법 시행령」 §156의2⑤ 대체주택 특례 — **요건 판정 단일 소스** (M5 · M6).
 *
 * 「국내에 1주택을 소유한 1세대가 그 주택에 대한 재개발사업 … 의 시행기간 동안 거주하기 위하여 다른 주택
 * (대체주택)을 취득한 경우로서 다음 각 호의 요건을 모두 갖추어 대체주택을 양도하는 때에는 이를 1세대1주택으로
 * 보아 제154조제1항을 적용한다」
 *   1. 사업시행인가일 이후 대체주택을 취득하여 1년 이상 거주
 *   2. 완성된 주택으로 세대전원 이사해 1년 이상 거주(자기선언 — §156의2⑬ 사후관리)
 *   3. 완성 전 또는 완성 후 N년 이내 대체주택 양도(N은 양도일 연혁 — `resolve1562DeadlineYears`)
 *
 * **세대 구성(M5)** — 대체주택 취득 당시 「국내에 1주택(재개발·재건축 대상)을 소유한 1세대」여야 한다.
 * 대체주택 취득일 전에 취득해 양도일까지 보유하는 명부 주택 + 조합원입주권이 **2개 이상이면** 부적용이다
 * (1개 = 그 사업 대상. 명부 없이 주택 수만 받는 계산기 입력은 0이라 막지 않는다 — 양도 전에 처분한 주택도 보이지 않는다). 상속주택은 ⑦(상속받은 주택과 일반주택·입주권)이 「일반주택과 … 조합원입주권을 소유하고 있는 것으로 보아
 * 제3항부터 제5항까지」를 적용하므로 세지 않는다. 그 밖의 주택(다른 일반주택 · 조세특례제한법 §99의4 농어촌주택 ·
 * 1+1 재건축으로 받은 두 번째 입주권)은 센다 — 기획재정부 재산세제과-1270(2023.10.23. — 대체주택 취득일 현재
 * 2주택 이상 → 부적용) · 서면-2018-법령해석재산-3798(1+1 재건축 입주권 2개 상태) · 사전-2019-법령해석재산-0584
 * (§99의4 농어촌주택을 먼저 취득) — 평가셋 G119·G124·G148.
 *
 * **양도일 현재 구성(S01-1)** — 대체주택 **취득 뒤**(같은 날 포함) 취득해 양도일까지 보유한 명부 주택·조합원입주권·분양권이
 * 있으면 부적용이다. 근거: 사전-2024-법규재산-0614(2024.11.21. — 대체주택 취득 후 분양권을 추가 취득하고 대체주택을 양도하면
 * 「제156조의2 제5항과 같은 법 시행령 156조의3 제2항을 중첩 적용하여 … 제154조 제1항을 적용할 수 없는 것」) · 서면-2024-법규재산-3166
 * (2025.3.24. — 0614 참조, 과세) · 조심2011중2759(2011.10.18. — 「양도당시 3주택을 소유한 것으로 나타나므로」 기각). 주택 수에서 빠지는 행
 * (§155②③ 상속주택·조특법 제외 — 엔진 제외 leaf `knownHouseExclusionHouseIds`)·양도일 당일 이후 취득 행은 세지 않는다.
 * 명부가 없는 입력(계산기 스칼라)은 제외 뒤 주택 수 3 이상이면 막는다 — 대체주택 + 재개발 대상 주택 + 1채 이상 더 있다는 뜻이라
 * 어느 쪽이든 양도일 현재 3주택이다(2주택은 대상 주택이 입주권인지 일반주택인지 알 수 없어 막지 않는다).
 *
 * **§155 특례 주택과의 겹침(2026-12-30)** — 아래 한 채는 「1주택」을 세는 데서 뺀다(취득 당시 · 양도일 현재 모두).
 *   · §155⑦ 농어촌주택 — 기획재정부 재산세제과-1470(2024.12.30.) · 서면-2024-부동산-0186(신축주택 완성 뒤 양도)
 *   · §155⑥1호 국가유산주택 · §155⑦2호 이농주택 — §156의2⑩·⑪이 「제3항 내지 제5항의 규정을 적용한다」(입주권 상태)
 *   · §155② 상속주택 — §156의2⑦. 후단의 「상속개시 당시 보유한 주택」 한정은 ③·④만 걸린다. 완성 뒤는 재산세과-2969
 *   국가유산주택 · 상속개시 뒤 취득한 대체주택의 **완성 뒤** 양도는 직접 해석이 없어 적용하고 확인 필요를 알린다
 *   (`replacementSpecialHouseUndetermined`). 특례가 둘 이상 더 겹치면 빼지 않는다(특례 3중첩 — 사전-2024-법규재산-0709).
 *   상속주택 ② + 소수지분 ③이 함께여도 3중첩이라 ⑤를 적용하지 않는다(`replacementHouseInheritedBothPools`). 하나만이면 적용(0647 · 0427).
 * **§155⑳ 장기임대주택** — 두 특례의 요건을 모두 갖춰야 한다(서면-2015-부동산-22331 · 서면-2018-부동산-3778 ·
 *   사전-2022-법규재산-0399). ⑳이 불성립이면(`rentalResidenceUnmet`) ⑤도 성립하지 않는다.
 *
 * 🔑 판정 메뉴·계산기의 비과세 분기(`checkExemption` E-5)와 §89② 배제의 예외(`resolveArticle89Clause2`)가
 *    **같은 술어**를 쓴다. 종전에는 §89②가 선언만 보고 예외를 인정해, E-5 요건이 깨지면 입주권이 주택 수에서
 *    빠진 채 일반 1주택 비과세가 났다(M6 — 평가셋 N-G125).
 */
import { isWithinDeadline } from "../civil-period";
import { resolve1562DeadlineYears } from "../data/article-156-2-completion-era";
import { SMALL_HOUSING_PROJECTS_INTRODUCED, SMALL_HOUSING_PROJECTS_RIGHT_START } from "../data/article-156-2-completion-era";
import { isHeirInheritedHouse, isHeirInheritedRight } from "../transfer-inheritance-exclusion";
import { isSecondClausePoolHouse, passesHouseholdGate, passesRankingGate } from "../transfer-inheritance-exclusion";
import { culturalHeritageFactFailures } from "../transfer-tax-special-house-gates";
import { inheritedBothPoolsExcluded, qualifiesRuralHouse, RURAL_HOUSE_LABEL } from "../transfer-tax-exemption-special-houses";
import { TRANSFER } from "../legal-codes";
import { acquiredOnForMerge } from "./merge-composition";
import type { TransferTaxInput } from "../types/transfer.types";
import type { OneHouseAppliedException, OneHouseUndetermined } from "./types";

export type ReplacementHouseInput = Pick<
  TransferTaxInput,
  "acquisitionDate" | "transferDate" | "replacementHouse" | "houses" | "presaleRights" | "sellingHouseId"
> &
  // 양도일 현재 구성(S01-1) — 엔진 경로는 항상 채우고, 명부·주택 수가 없는 부분 입력은 막지 않는다.
  Partial<
    Pick<
      TransferTaxInput,
      | "householdHousingCount"
      | "knownHouseExclusionHouseIds"
      | "inheritedHouseExclusionCount"
      | "ruralHouse"
      | "culturalHeritageHouse"
      | "culturalHeritageHouseId"
      | "rentalResidenceUnmet"
    >
  >;

type RosterHouse = NonNullable<ReplacementHouseInput["houses"]>[number];

/**
 * 취득 선후를 가리는 날짜 — 기존주택의 연장인 행(원조합원 기존주택·자가 재건축)은 완공일이 아니라 기존주택 취득일이다(결정 #43).
 * 그 신축주택은 대체주택 취득 당시 이미 보유한 재개발·재건축 대상이고, 대체주택 「뒤」에 취득한 주택이 아니다.
 */
const acquiredOn: (h: RosterHouse) => Date = acquiredOnForMerge;

/** ⑤와 겹쳐 「1주택」에서 빼는 §155 특례 주택 한 채. `rowId`가 없으면 명부 행에 연결되지 않은 선언이다. */
export type ReplacementSpecialHouse = { kind: "cultural_heritage" | "rural" | "inherited"; rowId?: string };

/**
 * ⑤와 겹쳐 인정하는 §155 특례 주택 — 정확히 한 채일 때만(머리 주석 「§155 특례 주택과의 겹침」).
 * 주택 수에서 이미 빠진 상속주택(§155②③)이 있으면 그것이 겹치는 특례 하나라, 다른 특례 주택은 더 빼지 않는다.
 */
export function replacementHouseSpecialHouse(input: ReplacementHouseInput): ReplacementSpecialHouse | undefined {
  if ((input.inheritedHouseExclusionCount ?? 0) > 0) return undefined;
  const found: ReplacementSpecialHouse[] = [];
  if (input.culturalHeritageHouse === true && culturalHeritageFactFailures(input).length === 0) {
    found.push({ kind: "cultural_heritage", ...(input.culturalHeritageHouseId ? { rowId: input.culturalHeritageHouseId } : {}) });
  }
  // 요건은 ⑦ 단독과 같은 술어로 본다 — 「각각 1개씩」은 대체주택·재건축 대상을 뺀 2주택 기준이다.
  if (input.ruralHouse && qualifiesRuralHouse({ ...input, householdHousingCount: 2 })) {
    found.push({ kind: "rural", ...(input.ruralHouse.houseId ? { rowId: input.ruralHouse.houseId } : {}) });
  }
  // §156의2⑦1호 상속주택 — 대체주택을 상속개시 뒤에 취득해 §155②로는 빠지지 않은 행. 농어촌주택으로도 선언한 행은 한 번만 센다.
  const excluded = new Set(input.knownHouseExclusionHouseIds ?? []);
  for (const h of input.houses ?? []) {
    if (h.id === input.sellingHouseId || excluded.has(h.id) || found.some((f) => f.rowId === h.id)) continue;
    if (isHeirInheritedHouse(h) && isSecondClausePoolHouse(h) && passesHouseholdGate(h) && passesRankingGate(h)) {
      found.push({ kind: "inherited", rowId: h.id });
    }
  }
  return found.length === 1 ? found[0] : undefined;
}

/** 대체주택 취득 당시 보유한 명부 주택 중 재개발·재건축 대상으로 세는 행 — 상속주택과 겹쳐 인정한 특례 주택은 뺀다 */
export function replacementHouseTargetRows(input: ReplacementHouseInput): RosterHouse[] {
  const acq = input.acquisitionDate.getTime();
  const special = replacementHouseSpecialHouse(input)?.rowId;
  return (input.houses ?? []).filter(
    (h) => h.id !== input.sellingHouseId && h.id !== special && !isHeirInheritedHouse(h) && acquiredOn(h).getTime() < acq,
  );
}

/** 대체주택 취득 당시 세대가 보유한 재개발·재건축 대상(명부 주택 + 조합원입주권) 수 — 상속주택 · 겹쳐 인정한 특례 주택 제외 */
export function replacementHouseHeldUnits(input: ReplacementHouseInput): number {
  const acq = input.acquisitionDate.getTime();
  const houses = replacementHouseTargetRows(input).length;
  const rights = (input.presaleRights ?? []).filter(
    (r) => r.type === "redevelopment_right" && r.acquisitionDate.getTime() < acq,
  ).length;
  return houses + rights;
}

/**
 * 대체주택 취득 **뒤**(같은 날 포함) 취득해 양도일 현재 보유하는 명부 주택·조합원입주권·분양권 수 (S01-1).
 * 대체주택 취득 당시에는 「소유한」 주택이 아니라 위 술어에 들지 않지만 양도일 현재 세대 구성에는 든다.
 *
 * 빼는 것: 양도 주택(대체주택 자신) · 주택 수 제외 행(엔진 STEP 0.9가 정한 `knownHouseExclusionHouseIds`) ·
 * 양도일 당일 이후 취득(「동일자 취득 = 양도 후 취득」) · 상속받은 권리(§156의2⑦ — 불리하게 세지 않는다).
 */
export function replacementHouseHeldAfterAcquisitionUnits(input: ReplacementHouseInput): number {
  const acq = input.acquisitionDate.getTime();
  const transfer = input.transferDate.getTime();
  const excluded = new Set(input.knownHouseExclusionHouseIds ?? []);
  const special = replacementHouseSpecialHouse(input)?.rowId;
  if (special) excluded.add(special);
  const heldAfter = (d: Date) => d.getTime() >= acq && d.getTime() < transfer;
  const houses = (input.houses ?? []).filter(
    (h) =>
      h.id !== input.sellingHouseId &&
      !excluded.has(h.id) &&
      acquiredOn(h).getTime() >= acq &&
      h.acquisitionDate.getTime() < transfer,
  ).length;
  const rights = (input.presaleRights ?? []).filter((r) => !isHeirInheritedRight(r) && heldAfter(r.acquisitionDate)).length;
  return houses + rights;
}

/**
 * 취득 경위(N-02 · 2026-12-22 리뷰) — 본문은 「국내에 1주택을 소유한 1세대가 **그 주택에 대한** 재개발사업 … 시행기간 동안 거주하기 위하여」다.
 * 대체주택 취득 전에 보유한 조합원입주권을 **승계취득**했으면 세대가 소유하던 주택이 재개발된 것이 아니다 —
 * 사전-2023-법규재산-0102(법규과-1195, 2023.5.9.): 승계취득 후 다른 주택을 취득하면 「대체주택 특례를 적용받을 수 없는 것」.
 * 같은 조 ⑧4호·⑨3호 가·나목도 최초 조합원입주권과 승계취득을 나눠 적는다.
 *
 * - 경위 미입력(모름)은 원조합원·승계취득의 결론이 갈리므로 불성립 + 확인 필요다(`memberOrigin` 규약 — 화면은 ⑧이 입력을 강제한다).
 * - 상가·토지 원조합원(`original_non_house`)은 해석 확인 전이라 막지 않고 「확인 필요」를 고지한다(`replacementNonHouseOriginUndetermined` · 결정 Q-7).
 * - 상속받은 권리는 경위 판정에서 뺀다. §156의2⑦은 상속 입주권과 **상속 외** 입주권이 함께 있는 세대만 정하므로, 상속 입주권만 있는 세대
 *   (특히 별도세대 상속)에 ⑤가 서는지는 해석 확인 전이다 — 종전 동작(경위를 보지 않음)을 유지한다(사용자 결정 대기).
 * - 같은 세대원에게서 넘겨받은 입주권(배우자 증여 등)은 세대 단위로 보아 원조합원으로 입력하는 규약이다(평가셋 G123 — 사유 문장이 이 규약을 밝힌다).
 */
export type ReplacementHouseOriginBlock = { kind: "successor" | "unknown"; rightAcquisitionDate: Date };

export function replacementHouseOriginBlock(input: ReplacementHouseInput): ReplacementHouseOriginBlock | undefined {
  const acq = input.acquisitionDate.getTime();
  const held = (input.presaleRights ?? []).filter(
    (r) => r.type === "redevelopment_right" && !isHeirInheritedRight(r) && r.acquisitionDate.getTime() < acq,
  );
  const successor = held.find((r) => r.memberOrigin === "successor");
  if (successor) return { kind: "successor", rightAcquisitionDate: successor.acquisitionDate };
  const unknown = held.find((r) => r.memberOrigin === undefined);
  if (unknown) return { kind: "unknown", rightAcquisitionDate: unknown.acquisitionDate };
  return undefined;
}

const fmtDay = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;

/** 위 경위 불성립의 사유 문장 — 판정 메뉴 「적용되지 않은 특례」·§89② 배제 사유·계산기 경고가 같은 문장을 쓴다. */
export function replacementHouseOriginReason(block: ReplacementHouseOriginBlock): string {
  if (block.kind === "successor") {
    return (
      `대체주택 취득 전에 보유한 조합원입주권(${fmtDay(block.rightAcquisitionDate)} 취득)을 승계취득했습니다 — ` +
      `${TRANSFER.REPLACEMENT_HOUSE_156_2_5}는 1주택을 소유한 1세대가 「그 주택에 대한」 재개발·재건축 기간에 거주하려고 취득한 대체주택에만 적용하므로 ` +
      "대체주택 특례를 적용하지 않았습니다(사전-2023-법규재산-0102). 같은 세대원이 원조합원으로 받은 입주권을 넘겨받은 것이면 취득 경위를 원조합원으로 선택하세요."
    );
  }
  return (
    `대체주택 취득 전에 보유한 조합원입주권(${fmtDay(block.rightAcquisitionDate)} 취득)의 취득 경위(원조합원·승계취득)가 입력되지 않아 ` +
    "대체주택 특례를 적용하지 않았습니다(확인 필요) — 승계취득이면 적용되지 않으므로(사전-2023-법규재산-0102) 분양권·입주권 목록에서 취득 경위를 선택하세요."
  );
}

/** 「선언했는데 왜 적용되지 않았나」 — 경위 불성립만 말한다(판정 메뉴 `unmetExceptions` · 계산기 경고 `CALC_WARNING_UNMET_IDS`). */
export const REPLACEMENT_HOUSE_ORIGIN_UNMET_ID = "156-2-5-replacement-house-origin";

export function collectReplacementHouseOriginUnmet(
  input: ReplacementHouseInput,
): { id: string; label: string; legalBasis: string; reasons: string[]; notice: string }[] {
  if (!input.replacementHouse) return [];
  const block = replacementHouseOriginBlock(input);
  if (!block) return [];
  return [
    {
      id: REPLACEMENT_HOUSE_ORIGIN_UNMET_ID,
      label: "재개발·재건축 대체주택 특례",
      legalBasis: TRANSFER.REPLACEMENT_HOUSE_156_2_5,
      reasons: [replacementHouseOriginReason(block)],
      // 계산기 경고는 사유 문장 그대로 — 「{label}을 적용하지 않았습니다 — 사유」 조립은 같은 결론을 두 번 말한다.
      notice: replacementHouseOriginReason(block),
    },
  ];
}

export const REPLACEMENT_NON_HOUSE_ORIGIN_ID = "156-2-5-non-house-origin-unverified";

export const REPLACEMENT_NON_HOUSE_ORIGIN_NOTICE =
  `대체주택 취득 전에 보유한 조합원입주권이 상가·토지 등 주택이 아닌 부동산을 제공한 원조합원의 것입니다 — ${TRANSFER.REPLACEMENT_HOUSE_156_2_5}는 ` +
  "「1주택을 소유한 1세대가 그 주택에 대한」 재개발·재건축을 전제하는데, 이 경우를 정면으로 다룬 해석은 확인되지 않았습니다. 특례를 적용해 판정했습니다(확인 필요).";

/** Q-7 — 대체주택 특례로 비과세가 섰고 그 전제 입주권이 상가·토지 원조합원분이면 확인 필요(결론은 그대로). */
export function replacementNonHouseOriginUndetermined(
  input: ReplacementHouseInput,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  if (!settled || !appliedExceptions.some((e) => e.id === "156-2-5-replacement-house")) return [];
  const acq = input.acquisitionDate.getTime();
  const relies = (input.presaleRights ?? []).some(
    (r) => r.type === "redevelopment_right" && r.memberOrigin === "original_non_house" && r.acquisitionDate.getTime() < acq,
  );
  return relies ? [{ id: REPLACEMENT_NON_HOUSE_ORIGIN_ID, reason: REPLACEMENT_NON_HOUSE_ORIGIN_NOTICE }] : [];
}

export const REPLACEMENT_SMALL_PROJECT_ERA_ID = "156-2-5-small-project-era-unverified";

/**
 * 사업 종류 연혁 — 가로주택정비·자율주택정비·소규모재개발은 2022.1.1. 이후 취득한 입주권부터 ⑤의 대상이다(제32420호 부칙 제9조).
 * 사업 종류는 입력받지 않으므로 결론은 두고 확인 필요만 알린다(사용자 결정 2026-12-29).
 *
 * 🔑 이 세 사업은 관리처분계획 인가가 따로 없다 — 소득세법 §88 9호 「…특례법 제29조에 따른 **사업시행계획인가**로 인하여 취득한 입주자로 선정된 지위」라
 *    원조합원의 입주권 취득일 = 필수 입력인 사업시행인가일이다(명부 권리 행의 취득일은 원조합원이면 기존주택 취득일이라 쓰지 않는다 ·
 *    승계취득은 위 경위 판정이 이미 막는다).
 */
export function replacementSmallProjectUndetermined(
  input: ReplacementHouseInput,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  const approval = input.replacementHouse?.businessApprovalDate;
  if (!settled || !approval || !appliedExceptions.some((e) => e.id === "156-2-5-replacement-house")) return [];
  if (approval.getTime() >= SMALL_HOUSING_PROJECTS_RIGHT_START.getTime()) return [];
  if (approval.getTime() < SMALL_HOUSING_PROJECTS_INTRODUCED.getTime()) return []; // 세 사업이 생기기 전 인가 — 해당할 수 없다
  return [
    {
      id: REPLACEMENT_SMALL_PROJECT_ERA_ID,
      reason:
        `가로주택정비·자율주택정비·소규모재개발사업은 ${fmtDay(SMALL_HOUSING_PROJECTS_RIGHT_START)} 이후 취득한 조합원입주권부터 대체주택 특례(${TRANSFER.REPLACEMENT_HOUSE_156_2_5})의 대상입니다(대통령령 제32420호 부칙 제9조). ` +
        `입력한 사업시행인가일(${fmtDay(approval)})이 그 전이라, 사업이 이 세 가지 중 하나이면 특례가 적용되지 않습니다. ` +
        "재개발·재건축·소규모재건축사업인지 확인하세요(확인 필요).",
    },
  ];
}

/** ⑤로 비과세가 섰을 때 「적용된 특례」에 함께 싣는 겹친 특례 — id는 그 특례 단독 경로와 같다. */
export function replacementHouseOverlapException(input: ReplacementHouseInput): OneHouseAppliedException | undefined {
  const special = replacementHouseSpecialHouse(input);
  if (special?.kind === "cultural_heritage") {
    return { id: "155-6-1ho-cultural-heritage", label: "문화유산 주택", legalBasis: TRANSFER.CULTURAL_HERITAGE_HOUSE };
  }
  if (special?.kind === "rural" && input.ruralHouse) {
    const kind = input.ruralHouse.kind;
    return { id: `155-7-rural:${kind}`, label: `농어촌주택 (${RURAL_HOUSE_LABEL[kind]})`, legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦` };
  }
  return undefined;
}

export const REPLACEMENT_SPECIAL_HOUSE_COMPLETED_ID = "156-2-5-special-house-completed-unverified";

/**
 * 신축주택이 **완성된 뒤** 대체주택을 양도했고 국가유산주택·상속주택을 빼야 비과세인 경우 — 조문(§156의2⑦·⑩)은 조합원입주권을 보유한 세대를
 * 말하고, 완성 뒤를 인정한 회신은 농어촌주택(0186)과 상속주택의 2008년 회신(2969)뿐이다. 결론은 두고 확인 필요만 알린다.
 */
export function replacementSpecialHouseUndetermined(
  input: ReplacementHouseInput,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  if (!settled || !appliedExceptions.some((e) => e.id === "156-2-5-replacement-house")) return [];
  const special = replacementHouseSpecialHouse(input);
  if (!special || special.kind === "rural") return [];
  const targetIsRight = (input.presaleRights ?? []).some(
    (r) => r.type === "redevelopment_right" && r.acquisitionDate.getTime() < input.acquisitionDate.getTime(),
  );
  if (targetIsRight) return [];
  const name = special.kind === "cultural_heritage" ? "국가유산주택" : "대체주택보다 먼저 상속받은 주택";
  const clause = special.kind === "cultural_heritage" ? "⑩" : "⑦";
  return [
    {
      id: REPLACEMENT_SPECIAL_HOUSE_COMPLETED_ID,
      reason:
        `${name}을 주택 수에서 빼고 대체주택 특례(${TRANSFER.REPLACEMENT_HOUSE_156_2_5})를 적용했습니다. 재개발·재건축 주택이 완성되기 전이면 ` +
        `${TRANSFER.RIGHT_ONE_HOUSE_SPECIAL}${clause}이 정하지만, 완성된 뒤에 대체주택을 양도한 경우를 현행 규정으로 직접 다룬 해석은 확인하지 못했습니다 — 확인이 필요합니다.`,
    },
  ];
}

export const REPLACEMENT_INVENTORY_HOUSE_ID = "156-2-5-inventory-house-unverified";

/**
 * 재고주택(집행기준 89-154-5)만 아니면 ⑤가 섰을 세대 — 재고주택은 1세대1주택 비과세의 주택 수에서 빼지만, ⑤의 「1주택을 소유한 1세대」에도
 * 빼는지 다룬 해석이 없다. 과세 결론은 두고 결론을 가를 때만 확인 필요를 알린다(사용자 결정 2026-12-30).
 */
export function replacementInventoryHouseUndetermined<T extends ReplacementHouseInput>(
  input: T,
  settled: boolean,
  /** 재고주택 행을 뺀 입력이면 비과세·부분 비과세인가 — `checkExemption`의 반사실 판정(미등기 등 다른 사유의 과세에는 알리지 않는다) */
  wouldPass: (without: T) => boolean,
): OneHouseUndetermined[] {
  if (settled || !input.replacementHouse) return [];
  const without = (input.houses ?? []).filter((h) => h.isInventoryHouse !== true || h.id === input.sellingHouseId);
  if (without.length === (input.houses ?? []).length) return [];
  if (meetsReplacementHouse(input) || !meetsReplacementHouse({ ...input, houses: without }) || !wouldPass({ ...input, houses: without })) return [];
  return [
    {
      id: REPLACEMENT_INVENTORY_HOUSE_ID,
      reason:
        `재고주택을 보유한 세대라 대체주택 특례(${TRANSFER.REPLACEMENT_HOUSE_156_2_5})를 적용하지 않았습니다. 재고주택은 1세대1주택 비과세 판정의 주택 수에서 빼지만, ` +
        "대체주택 특례의 「1주택을 소유한 1세대」를 판정할 때도 빼는지 다룬 해석은 확인하지 못했습니다 — 확인이 필요합니다.",
    },
  ];
}

/**
 * ⑤ + §155② 상속주택 + §155③ 공동상속 소수지분 = 세 특례(사용자 결정 2026-12-30 — 「세 특례 불허 + 확인 필요」).
 * ②는 `inheritedHouseExclusionCount`로 빠지기도 하고(상속개시가 대체주택 취득 뒤) §156의2⑦로 ⑤ 안에서 세지 않기도 해서,
 * 제외 수만 보면 상속 시점·양도 단계에 따라 결론이 갈린다 — 명부의 두 풀을 직접 본다.
 */
export function replacementHouseInheritedBothPools(input: ReplacementHouseInput): boolean {
  if (inheritedBothPoolsExcluded(input)) return true;
  const rows = (input.houses ?? []).filter(
    (h) => h.id !== input.sellingHouseId && isHeirInheritedHouse(h) && passesHouseholdGate(h) && passesRankingGate(h),
  );
  return rows.some((h) => isSecondClausePoolHouse(h)) && rows.some((h) => !isSecondClausePoolHouse(h));
}

/** 세대 구성(주택 수)을 뺀 ⑤ 자체 요건 — 인가 후 취득·1년 거주·양도 시기·이사 예정·취득 경위·⑳ */
function meetsReplacementOwnRequirements(input: ReplacementHouseInput): boolean {
  const rh = input.replacementHouse;
  if (!rh) return false;
  // §155⑳ 장기임대주택을 보유했는데 ⑳이 불성립이면 두 특례를 함께 갖추지 못했다(22331 · 3778 · 0399).
  if (input.rentalResidenceUnmet === true) return false;
  const meetsAcquisition =
    input.acquisitionDate >= rh.businessApprovalDate && Math.floor(rh.replacementResidenceMonths / 12) >= 1;
  // 3호 「완성되기 전 또는 완성된 후 N년 이내」 — 전단은 완성 전 양도 **선언**이면 완성일 비교가 없다(S15-4). 완성일도 선언도 없으면 불성립.
  const meetsTransferTiming =
    rh.soldBeforeCompletion === true ||
    (rh.completionDate !== undefined &&
      (input.transferDate < rh.completionDate ||
        isWithinDeadline(rh.completionDate, resolve1562DeadlineYears(input.transferDate), input.transferDate)));
  return (
    meetsAcquisition && meetsTransferTiming && rh.willResideNewHouse === true && replacementHouseOriginBlock(input) === undefined
  );
}

/** §156의2⑤ 요건을 모두 갖췄는가 — 선언이 없으면 false */
export function meetsReplacementHouse(input: ReplacementHouseInput): boolean {
  // 명부가 없는 입력(계산기 — 주택 수만 입력)은 0이다. 2개 이상이 **보일 때만** 막는다.
  // S01-1 — 양도일 현재 구성: 대체주택 뒤 취득분이 있거나 제외 뒤 주택 수가 3 이상이면 막는다. 겹쳐 인정한 특례 주택은 그 수에 들어 있어 한 채를 더 준다.
  const maxCount = replacementHouseSpecialHouse(input) ? 3 : 2;
  return (
    meetsReplacementOwnRequirements(input) &&
    !replacementHouseInheritedBothPools(input) &&
    replacementHouseHeldUnits(input) <= 1 &&
    replacementHouseHeldAfterAcquisitionUnits(input) === 0 &&
    (input.householdHousingCount ?? 0) <= maxCount
  );
}

export const REPLACEMENT_INHERITED_BOTH_POOLS_ID = "156-2-5-inherited-both-pools";

/**
 * 공동상속 소수지분(③)이 없었으면 비과세였을 세대 — 직접 해석이 없는 세 특례 불허라, 결론을 가를 때만 확인 필요를 알린다.
 * 반사실은 「② 하나만 겹친 세대」다: ③ 행을 빼고, 그 행이 주택 수에 남아 있던 만큼만 주택 수를 줄인다.
 */
export function replacementInheritedBothPoolsUndetermined<T extends ReplacementHouseInput>(
  input: T,
  settled: boolean,
  wouldPass: (without: T) => boolean,
): OneHouseUndetermined[] {
  if (settled || !input.replacementHouse || !replacementHouseInheritedBothPools(input)) return [];
  const minority = new Set(
    (input.houses ?? []).filter((h) => h.id !== input.sellingHouseId && isHeirInheritedHouse(h) && !isSecondClausePoolHouse(h)).map((h) => h.id),
  );
  const excluded = input.knownHouseExclusionHouseIds ?? [];
  const excludedMinority = excluded.filter((id) => minority.has(id)).length;
  const without: T = {
    ...input,
    houses: (input.houses ?? []).filter((h) => !minority.has(h.id)),
    knownHouseExclusionHouseIds: excluded.filter((id) => !minority.has(id)),
    inheritedHouseExclusionCount: Math.max((input.inheritedHouseExclusionCount ?? 0) - excludedMinority, 0),
    householdHousingCount:
      input.householdHousingCount === undefined ? undefined : input.householdHousingCount - (minority.size - excludedMinority),
  };
  if (!meetsReplacementHouse(without) || !wouldPass(without)) return [];
  return [
    {
      id: REPLACEMENT_INHERITED_BOTH_POOLS_ID,
      reason:
        `상속주택(§155②)과 공동상속주택 소수지분(§155③)을 함께 보유해 대체주택 특례(${TRANSFER.REPLACEMENT_HOUSE_156_2_5})를 적용하지 않았습니다. ` +
        "세 특례가 겹치는 경우를 인정한 해석은 확인되지 않고, 상속주택 두 가지와 일시적 2주택을 겹친 경우는 불허 회신(사전-2023-법규재산-0209)이 있습니다 — 확인이 필요합니다.",
    },
  ];
}
