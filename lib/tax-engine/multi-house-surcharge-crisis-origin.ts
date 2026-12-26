/**
 * 위기 취득 특례(「소득세법」 부칙(2008.12.26.) 제14조① — 2009.3.16.~2012.12.31. 취득 자산은 §104①1호 세율)의 **취득 경위 배제** — 한 곳.
 *
 * 부칙 문언은 취득기간만 정하지만 집행기준은 두 경위를 특례 세율의 대상에서 뺀다(사용자 결정 2026-12-13 — 집행기준대로 배제하고 안내를 붙인다).
 *  · 104-0-10: 2009.3.15.~2012.12.31. 기간에 **같은 세대원으로부터 증여 또는 상속**으로 취득한 주택
 *  · 104-0-9 : 2009.3.15. 이전에 소유하던 **상가**가 도시정비법 주택재건축사업으로 조합원입주권을 거쳐 2009.3.16.~2012.12.31. 중 재건축주택으로 완공된 경우
 * 반대 근거(안내문에 함께 적는다): 조세심판원은 조심 2025서0110·2025서1957(동일세대원 증여)·2024서2629(상속받은 재개발입주권이 준공된 주택)에서
 * 「쟁점부칙은 취득기간의 제한만 있을 뿐 취득 원인의 제한이 없다」며 특례를 적용했다(KoreanLaw MCP 결정문 실독 2026-12-13). 예규 조세법령운용과-1227은 배제 취지다(결정문 인용 요지 — 예규 본문은 직접 확인하지 못했다).
 *
 * 구조 — 정밀 경로(`HouseInfo`)와 명부 없는 fallback(`TransferTaxInput`)이 **같은 술어**(`resolveCrisisOriginBar`)를 읽는다. 두 어댑터가 사실을 한 모양으로 옮긴다.
 *  · 이 leaf는 창 안 날짜인 경우에만 부른다(날짜 판정 = `isCrisisAcqExempt`, 호출부). 특례를 새로 주지 않고 **빼기만** 한다.
 *  · 키 없음(직접 호출·구 저장분) = 현행 유지. 「모름」 답은 배제 + 확인 필요다(혜택 불성립 — 단 상속의 단건 토글은 꺼짐 = 별도세대다).
 *  · 판정일 종류마다 보는 경위가 다르다(SR1225-52 · 54 · 55 — `crisisOriginFactsForKind`). 지분(`share`) 판정일 행은 보지 않는다(판정일이 지분 취득일이다).
 *    주택 출자 원조합원(`original_member_house`) 행은 판정일(종전주택 취득일)이 증여일·상속개시일과 같은 날일 때만 증여·상속 경위를 본다(결정 Q-30).
 *    토지 출자 준공일은 증여·상속 경위를 보지 않고(결정 Q-31) 승계조합원 준공일은 배제하지 않고 확인 필요를 알린다(결정 Q-32).
 *  · 이월과세(§97의2): `giftHouseholdBasis`가 A·B 양쪽 입력에 같이 실려 같은 사실로 읽는다.
 *    이월과세(§97의2) 시나리오 A의 위기 취득 판정일 — 명부 있는 경로(`HouseInfo` 양도 행)는 행 취득일(증여받은 날), 명부 없는 경로(`judgeCrisisAcquisitionOfInput`)는 STEP 0.5가 바꾼 본문 취득일(증여자 취득일)로 판정한다. 명부 없는 경로는 화면에서 닿지 않는다(SR1225-92 — 값은 바꾸지 않는다).
 *  · 부담부증여 자체(증여자의 양도)·비사업용 토지·겸용주택 NBL은 대상이 아니다.
 *  · 도달 범위: 엔진은 양도 행만 판정한다. 증여·상속·이월과세(yes) 경위와 상가 원조합원 갈래(`original_member_shop`)는 계산기 UI·route까지 닿는다 — 상가 갈래는 양도 주택 취득 경위의
 *    「원조합원 — 상가를 출자해 재건축된 주택」(`sellingHouseRebuildKind`)이 양도 행 `originalMemberNonHouse`·`originalMemberApprovalDate`로 싣는다. 재개발/재건축 APT 자산 종류는 토지만 출자한 원조합원 완공APT에서만 같은 갈래를 토글로 받고 인가일은 재개발 카드(`redevApprovalDate`)를 읽는다.
 */
import { CRISIS_ACQ_EXCLUSION_WINDOW, CRISIS_ACQ_PRE_WINDOW_LAST_DAY, CRISIS_ACQ_SOURCES, isCrisisAcqExempt } from "./legal-codes";
import { resolveSurchargeCrisisAcquisition, type SurchargeCrisisKind } from "./multi-house-surcharge-holding-start";
import { CRISIS_HOUSE_CONTRIBUTED_NOTICE, CRISIS_SELF_REBUILD_NOTICE, HOLDING_START_NOTICES } from "./multi-house-surcharge-holding-start";
import { isHouseholdUnconfirmed } from "./transfer-inheritance-exclusion";
import type { HouseInfo, MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import type { TransferTaxInput } from "./types/transfer.types";

export type CrisisOriginBarEcho = NonNullable<MultiHouseSurchargeResult["crisisOriginBar"]>;
export type CrisisOriginKind = CrisisOriginBarEcho["kind"];

/** 두 경로가 같은 모양으로 옮기는 취득 경위 사실 — 키 없음 = 해당 경위 아님·모름 입력 없음 */
export interface CrisisOriginFacts {
  /** 상속 — same = 상속개시 당시 피상속인과 동일세대 · unknown = 모름·미답 */
  inheritance?: "same" | "unknown";
  /** 증여 — 증여 당시 증여자와 같은 세대였는가 */
  gift?: "same" | "separate" | "unknown";
  /** 상가·토지 출자 원조합원 — 관리처분계획 인가일(없으면 상가 취득일을 입력으로 알 수 없다) */
  shop?: { approvalDate?: Date };
}

const ymdOf = (d: Date): string => d.toISOString().slice(0, 10);

/** 술어 — 사실이 특례를 막는가. 확정(confirmed)이 모름보다 앞선다. */
export function resolveCrisisOriginBar(facts: CrisisOriginFacts | undefined): { kind: CrisisOriginKind; confirmed: boolean } | undefined {
  if (!facts) return undefined;
  if (facts.inheritance === "same") return { kind: "same_household_inheritance", confirmed: true };
  if (facts.gift === "same") return { kind: "same_household_gift", confirmed: true };
  if (facts.shop?.approvalDate && ymdOf(facts.shop.approvalDate) <= CRISIS_ACQ_PRE_WINDOW_LAST_DAY) {
    return { kind: "original_member_shop", confirmed: true };
  }
  if (facts.inheritance === "unknown") return { kind: "same_household_inheritance", confirmed: false };
  if (facts.gift === "unknown") return { kind: "same_household_gift", confirmed: false };
  if (facts.shop) return { kind: "original_member_shop", confirmed: false };
  return undefined;
}

/** 정밀 경로 어댑터 — `HouseInfo` → 사실. 상속은 §155② 단서 게이트와 같은 「모름」 술어(`isHouseholdUnconfirmed`)를 쓴다. */
export function crisisOriginFactsOfHouse(h: HouseInfo): CrisisOriginFacts | undefined {
  const facts: CrisisOriginFacts = {};
  if (h.isInherited) {
    if (h.decedentSameHouseholdAtInheritance === true) facts.inheritance = "same";
    else if (isHouseholdUnconfirmed(h)) facts.inheritance = "unknown";
  }
  if (h.giftDonorHouseholdAtGift) facts.gift = h.giftDonorHouseholdAtGift;
  // SR1225-56 — 「상가·토지 등 출자」 보유 행은 상가로 확정되지 않아 104-0-9 사실을 만들지 않는다(결정 Q-33 — 특례 유지 + 확인 필요 `CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE`)
  if (h.originalMemberNonHouse === true && h.originalMemberContributionUnspecified !== true) facts.shop = { approvalDate: h.originalMemberApprovalDate };
  return Object.keys(facts).length > 0 ? facts : undefined;
}

type InputFactsSource = Pick<TransferTaxInput, "acquisitionCause" | "decedentSameHouseholdBeforeInheritance" | "giftHouseholdBasis" | "giftDonorHouseholdAtGift">;

/**
 * fallback 어댑터 — `TransferTaxInput` → 사실. 증여는 「증여일부터 양도일까지 계속 같은 세대」(`continuousSameHousehold === true`)면 증여 당시도 같은 세대라 확정이다.
 * 단건 상속은 칸이 토글(꺼짐 = 별도세대)이라 「모름」이 없다. 상가 원조합원은 단건에서 표현할 수 없어(재개발 `originalAssetType`은 land·housing뿐) 싣지 않는다.
 */
export function crisisOriginFactsOfInput(input: InputFactsSource): CrisisOriginFacts | undefined {
  const facts: CrisisOriginFacts = {};
  if (input.acquisitionCause === "inheritance" && input.decedentSameHouseholdBeforeInheritance === true) facts.inheritance = "same";
  if (input.giftHouseholdBasis?.continuousSameHousehold === true) facts.gift = "same";
  else if (input.giftDonorHouseholdAtGift) facts.gift = input.giftDonorHouseholdAtGift;
  return Object.keys(facts).length > 0 ? facts : undefined;
}

export interface CrisisAcquisitionJudgment {
  /** 위기 취득 세율 배제(`rateSurchargeStatutoryExcluded`)가 성립하는가 — 창 안 + 경위가 막지 않음 */
  excluded: boolean;
  /** 창 안인데 경위가 막은 경우 */
  bar?: CrisisOriginBarEcho;
  /** SR1225-55 — 승계조합원이 같은 세대원에게서 입주권을 받았다(또는 모름) — 배제하지 않고 확인 필요(`CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE`) */
  successorRightOrigin?: true;
  /** SR1225-56 — 「상가·토지 등 출자」 행이라 상가 출자 배제를 확정하지 않고 특례를 적용했다(`CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE`) */
  contributionUnspecified?: true;
  /** SR1225-52 · 추가 결정 10 — 원조합원 행이 판정일 ≠ 증여일·상속개시일이라 같은 세대 경위를 보지 않았다(K-2) — 자가 재건축 행과 결론이 갈린다(`CRISIS_MEMBER_ORIGIN_DATE_SPLIT_NOTICE`) */
  memberOriginDateSplit?: true;
}

/**
 * SR1225-52 · SR1225-54 · SR1225-55 — 판정일 종류마다 보는 경위(계획서 F §3.2 표).
 *  · 행 취득일(`acquisition`·종류 없음): 증여·상속·상가 출자 모두 본다.
 *  · 지분 취득일(`share`): 보지 않는다.
 *  · 주택 출자 원조합원 종전주택 취득일(`original_member_house`): 판정일이 증여일·상속개시일과 같은 날일 때만 그 경위를 본다(결정 Q-30). 상가 출자는 보지 않는다.
 *  · 자가 재건축 종전주택 취득일(`self_rebuild_house` · SR1225-144): 증여·상속 경위는 날짜가 달라도 본다. 상가 출자는 보지 않는다.
 *  · 토지 출자 준공일(`redev_land_completion`): 증여·상속은 보지 않는다(결정 Q-31 — 집행기준은 「주택」을 받은 경우다). 상가 출자는 본다.
 *  · 승계조합원 준공일(`redev_successor_completion`): 여기서는 아무것도 보지 않는다 — 증여·상속은 `successorRightOrigin`으로 따로 알린다(결정 Q-32).
 */
export function crisisOriginFactsForKind(
  facts: CrisisOriginFacts | undefined,
  kind: SurchargeCrisisKind | undefined,
  sameDay: { gift: boolean; inheritance: boolean } = { gift: false, inheritance: false },
): CrisisOriginFacts | undefined {
  if (!facts) return undefined;
  const pick = (f: CrisisOriginFacts): CrisisOriginFacts | undefined => (f.gift || f.inheritance || f.shop ? f : undefined);
  switch (kind) {
    case "share":
    case "redev_successor_completion":
      return undefined;
    case "original_member_house":
      return pick({ gift: sameDay.gift ? facts.gift : undefined, inheritance: sameDay.inheritance ? facts.inheritance : undefined });
    case "self_rebuild_house":
      // SR1225-144 — 헐고 다시 지은 사람이 종전주택을 같은 세대원에게서 받았다면 그 증여·상속이 곧 종전주택의 취득이다 — 날짜가 달라도 본다(계획서 F §3.2 교차 검토 정정).
      return pick({ gift: facts.gift, inheritance: facts.inheritance });
    case "redev_land_completion":
      return pick({ shop: facts.shop });
    default:
      return facts;
  }
}

/** 승계조합원 갈래 — 증여·상속 경위가 있었다면 막았을 것인가(배제는 하지 않는다 — 결정 Q-32) */
const successorRightOriginOf = (kind: SurchargeCrisisKind | undefined, facts: CrisisOriginFacts | undefined): { successorRightOrigin?: true } =>
  kind === "redev_successor_completion" && resolveCrisisOriginBar(facts && { gift: facts.gift, inheritance: facts.inheritance }) ? { successorRightOrigin: true } : {};

const sameYmd = (a: Date | undefined, b: Date): boolean => !!a && ymdOf(a) === ymdOf(b);

/** 원조합원 행이 날짜가 달라 보지 않은 같은 세대 경위가 있는가 — 자가 재건축 규칙(날짜 무관)이면 막았을 것 */
const memberOriginDateSplitOf = (kind: SurchargeCrisisKind, facts: CrisisOriginFacts | undefined): { memberOriginDateSplit?: true } =>
  kind === "original_member_house" && resolveCrisisOriginBar(crisisOriginFactsForKind(facts, "self_rebuild_house")) ? { memberOriginDateSplit: true } : {};

/** 정밀 경로 판정 — 양도 주택 행의 위기 취득 판정일(재개발 준공일 · 주택 출자 종전주택 · 지분 · 행 취득일)이 창 안이면 경위를 본다. 조정대상지역 여부는 호출부가 가른다. */
export function judgeCrisisAcquisitionOfHouse(h: HouseInfo): CrisisAcquisitionJudgment {
  const { date, kind } = resolveSurchargeCrisisAcquisition(h);
  if (!isCrisisAcqExempt(date)) return { excluded: false };
  // SR1225-52 — 엔진 행에는 증여일 칸이 따로 없다: 증여일 = 행 취득일, 상속개시일 = `inheritedDate`(없으면 행 취득일)
  const sameDay = { gift: sameYmd(h.acquisitionDate, date), inheritance: sameYmd(h.inheritedDate ?? h.acquisitionDate, date) };
  const facts = crisisOriginFactsOfHouse(h);
  const bar = resolveCrisisOriginBar(crisisOriginFactsForKind(facts, kind, sameDay));
  if (bar) return { excluded: false, bar: { ...bar, date: ymdOf(date) } };
  const unspecified = h.originalMemberNonHouse === true && h.originalMemberContributionUnspecified === true && (kind === "acquisition" || kind === "redev_land_completion");
  return { excluded: true, ...successorRightOriginOf(kind, facts), ...memberOriginDateSplitOf(kind, facts), ...(unspecified ? { contributionUnspecified: true as const } : {}) };
}

/** fallback 판정 — 판정일(`date`)과 그 종류(`kind` — 재개발 준공일만 · 없으면 입력 취득일)는 호출부가 정한다. */
export function judgeCrisisAcquisitionOfInput(input: InputFactsSource, date: Date | undefined, kind?: SurchargeCrisisKind): CrisisAcquisitionJudgment {
  if (!date || !isCrisisAcqExempt(date)) return { excluded: false };
  const facts = crisisOriginFactsOfInput(input);
  const bar = resolveCrisisOriginBar(crisisOriginFactsForKind(facts, kind));
  return bar ? { excluded: false, bar: { ...bar, date: ymdOf(date) } } : { excluded: true, ...successorRightOriginOf(kind, facts) };
}

/** SR1225-56 (결정 Q-33) — 「상가·토지 등 출자」 보유 행. 상가를 출자했다면 집행기준 104-0-9로 특례가 적용되지 않는다 — 양도 행(상가만 고르는 칸)으로 바꿔 판정하게 한다. */
export const CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE =
  "상가 · 토지 등을 출자한 원조합원 주택이라 위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 적용했습니다. 상가를 출자한 재건축이면 특례가 적용되지 않습니다(소득세 집행기준 104-0-9) — " +
  "양도 예정 주택으로 바꿔 판정하세요(확인 필요).";

/**
 * SR1225-52 · 추가 결정 10 — 이전 결정 K-2(원조합원 행은 판정일이 증여일·상속개시일과 다르면 특례 적용)를 유지하되, 자가 재건축 행(SR1225-144 — 날짜가 달라도
 * 취득 경위를 본다)과 결론이 갈린다는 사실을 알린다.
 */
export const CRISIS_MEMBER_ORIGIN_DATE_SPLIT_NOTICE =
  "증여 · 상속으로 취득한 원조합원 신축주택입니다. 위기 취득 특례 판정일(종전주택 취득일)이 증여일 · 상속개시일과 달라 같은 세대원 취득 경위(소득세 집행기준 104-0-10)를 보지 않고 특례를 적용했습니다. " +
  "헐고 다시 지은 주택(자가 재건축)은 날짜가 달라도 취득 경위를 보아 같은 사실에서 결론이 갈립니다 — 확인이 필요합니다.";

/**
 * SR1225-55 — 승계조합원이 같은 세대원에게서 조합원입주권을 받아 완공된 주택(결정 Q-32). 「주택」을 받은 경우의 배제(집행기준 104-0-10)는 그대로다.
 * 근거 자료: 상속받은 재개발입주권이 준공된 주택에 특례를 적용한 조세심판원 결정(`CRISIS_ACQ_SOURCES.TRIBUNAL_INHERITANCE`).
 */
export const CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE =
  "같은 세대원에게서 조합원입주권을 받아 완공된 주택입니다. 같은 세대원에게서 「주택」을 받은 경우 위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 적용하지 않는다는 집행기준은 있으나 " +
  `입주권을 받은 경우를 정한 해석은 찾지 못했습니다. 특례를 적용했습니다 — 확인이 필요합니다(${CRISIS_ACQ_SOURCES.TRIBUNAL_INHERITANCE} 참고).`;

const WINDOW = `${CRISIS_ACQ_EXCLUSION_WINDOW.start}부터 ${CRISIS_ACQ_EXCLUSION_WINDOW.end}까지`;

/** 근거 충돌 꼬리 — 증여·상속 경위(집행기준 104-0-10 대 조세심판원 3건) */
export const CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE =
  `조세심판원은 부칙 제14조①이 취득기간만 정하고 취득 원인의 제한은 두고 있지 않다고 보아 이 특례를 적용한 결정이 있습니다(${CRISIS_ACQ_SOURCES.TRIBUNAL_GIFT}, ${CRISIS_ACQ_SOURCES.TRIBUNAL_INHERITANCE}). ` +
  `${CRISIS_ACQ_SOURCES.EXEC_RULING}와 집행기준은 적용하지 않는 취지입니다 — 확인이 필요합니다.`;

/** 근거 꼬리 — 상가 원조합원(집행기준 104-0-9). 위 결정 3건은 증여·상속을 다룬 것이라 이 경위에는 붙이지 않는다. */
export const CRISIS_ORIGIN_SHOP_CONFLICT_NOTICE = "관할 세무서 또는 세무사의 확인이 필요합니다.";

/** 설명문 출처(`sources`) — 법령 배지가 아니라 일반 텍스트다(`CRISIS_ACQ_SOURCES` 머리 주석). */
export function crisisOriginSources(kind: CrisisOriginKind): string[] {
  return kind === "original_member_shop"
    ? [CRISIS_ACQ_SOURCES.ADDENDUM, CRISIS_ACQ_SOURCES.EXEC_SHOP]
    : [
        CRISIS_ACQ_SOURCES.ADDENDUM,
        CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD,
        CRISIS_ACQ_SOURCES.EXEC_RULING,
        CRISIS_ACQ_SOURCES.RULING_SAME_HOUSEHOLD_2010, // SR1225-119
        CRISIS_ACQ_SOURCES.TRIBUNAL_GIFT,
        CRISIS_ACQ_SOURCES.TRIBUNAL_INHERITANCE,
      ];
}

/** 확인 필요 안내 — `date`는 판정일(YYYY-MM-DD). 모름(`confirmed === false`)이면 모른 사실과 그렇게 읽은 방향을 한 문장 더한다. */
export function crisisOriginNotice(bar: CrisisOriginBarEcho): string {
  switch (bar.kind) {
    case "same_household_inheritance":
      return (
        `양도 주택을 ${WINDOW} 취득(${bar.date})했지만 같은 세대원(피상속인)으로부터 상속받은 주택이라 ${CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD}에 따라 이 특례의 기본세율을 적용하지 않고 다주택 중과세율을 적용했습니다. ` +
        (bar.confirmed ? "" : "상속개시 당시 피상속인과 같은 세대였는지 알 수 없어(모름) 같은 세대로 보았습니다. ") +
        CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE
      );
    case "same_household_gift":
      return (
        `양도 주택을 ${WINDOW} 취득(${bar.date})했지만 같은 세대원(증여자)으로부터 증여받은 주택이라 ${CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD}에 따라 이 특례의 기본세율을 적용하지 않고 다주택 중과세율을 적용했습니다. ` +
        (bar.confirmed ? "" : "증여를 받은 당시 증여자와 같은 세대였는지 알 수 없어(모름) 같은 세대로 보았습니다. ") +
        CRISIS_ORIGIN_HOUSEHOLD_CONFLICT_NOTICE
      );
    case "original_member_shop":
      return (
        `양도 주택은 상가를 출자한 원조합원(재건축)의 완공 주택(${bar.date})으로 ${WINDOW} 취득에 해당하지만, ${CRISIS_ACQ_PRE_WINDOW_LAST_DAY} 이전에 소유하던 상가가 재건축조합원입주권을 거쳐 완공된 경우라 ` +
        `${CRISIS_ACQ_SOURCES.EXEC_SHOP}에 따라 이 특례의 기본세율을 적용하지 않고 다주택 중과세율을 적용했습니다. ` +
        (bar.confirmed
          ? ""
          : `관리처분계획 인가일이 ${CRISIS_ACQ_PRE_WINDOW_LAST_DAY} 이전이 아니거나 입력되지 않아 상가를 그 이전에 소유했는지 알 수 없어(모름) 이전에 소유한 것으로 보았습니다. `) +
        CRISIS_ORIGIN_SHOP_CONFLICT_NOTICE
      );
  }
}

/**
 * SR1225-56 — 판정 메뉴 표 ⑤ 줄(`SurchargeHouseTable`)이 행 결과 `warnings`에서 골라 그리는 문장. 보유기간 기산 문장(`HOLDING_START_NOTICES`)만 그리던 것을
 * 위기 취득 판정일 · 취득 경위 문장까지 넓혔다(같은 세대 상속 행도 사유가 표에 나오지 않았다). 경위 문장은 그 행의 `crisisOriginBar`로 만든 문장과 글자까지 같을 때만 고른다.
 */
export function surchargeRowTableNotices(result: Pick<MultiHouseSurchargeResult, "warnings" | "crisisOriginBar">): string[] {
  const fixed: readonly string[] = [
    ...HOLDING_START_NOTICES,
    CRISIS_HOUSE_CONTRIBUTED_NOTICE,
    CRISIS_SELF_REBUILD_NOTICE,
    CRISIS_MEMBER_ORIGIN_DATE_SPLIT_NOTICE,
    CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE,
    CRISIS_CONTRIBUTION_UNSPECIFIED_NOTICE,
  ];
  const origin = result.crisisOriginBar ? crisisOriginNotice(result.crisisOriginBar) : undefined;
  return (result.warnings ?? []).filter((w) => fixed.includes(w) || w === origin);
}
