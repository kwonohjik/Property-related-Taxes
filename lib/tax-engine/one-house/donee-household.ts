/**
 * 부담부증여 — 수증자가 증여자와 **같은 세대**이면 §155①·②·④⑤ 1세대1주택 의제가 서지 않는다.
 *
 * 같은 세대원에게 넘기면 양도 뒤에도 그 세대가 여전히 2주택이다. 회신이 확인한 항:
 *   · §155① 일시적 2주택 — 서면인터넷방문상담5팀-1191(2007) · 조심2018부2152 · 서울행정법원 2012구단12276
 *   · §155④ 동거봉양 합가 — 재산세과-150(2009) · 부동산거래관리과-38(2012)
 *   · §155② 상속주택 — 부동산거래관리과-1505(2010)
 *   · 중과 배제(일시적 2주택 호) — 서면인터넷방문상담5팀-166(2008)
 * §155⑤ 혼인 합가를 직접 다룬 회신은 찾지 못했다 — ④와 같은 문형(「합침(혼인함)으로써 1세대가 2주택」)이라 함께 묶는다(사용자 결정 2026-12-30).
 * 세대의 주택이 그 한 채뿐이면 같은 세대원에게 넘겨도 비과세다(서면인터넷방문상담5팀-640) — 이 파일은 그 본칙을 건드리지 않는다.
 *
 * 그 밖의 특례(§155③·⑥·⑦·⑧·⑳ · §155의2② · §156의2 · §156의3 · 조특법 주택 수 제외)는 직접 다룬 해석을 찾지 못해
 * 계산을 그대로 두고 확인 필요만 알린다(`doneeHouseholdNotices`).
 *
 * 「모름」(미입력)은 혜택 불성립 + 확인 필요다(저장소 원칙). 화면 ⑧이 답을 요구하므로 API 직접 호출에서만 닿는다.
 */
import { TRANSFER, shortArticle } from "../legal-codes";
import { isHeirInheritedHouse, isSecondClausePoolHouse } from "../transfer-inheritance-exclusion";
import type { BurdenedGiftInfo } from "../types/transfer-burdened-gift.types";
import type { HouseInfo } from "../types/multi-house-surcharge.types";

/** 수증자의 세대 — `same` 증여자와 같은 세대 · `separate` 별도세대 · `unknown` 답하지 않음 */
export type DoneeHousehold = "same" | "separate" | "unknown";

/** 배우자는 언제나 같은 세대다(「소득세법」 §88 6호 — 1세대는 거주자와 그 배우자를 기본으로 한다). */
export function doneeHouseholdOf(info: Pick<BurdenedGiftInfo, "donorRelation" | "doneeSameHousehold">): DoneeHousehold {
  if (info.donorRelation === "spouse" || info.doneeSameHousehold === true) return "same";
  return info.doneeSameHousehold === false ? "separate" : "unknown";
}

/** §155①·②·④⑤ 의제를 막는가 — 부담부증여가 아니면(`undefined`) 막지 않는다. */
export function doneeHouseholdBlocksDeeming(d: DoneeHousehold | undefined): boolean {
  return d === "same" || d === "unknown";
}

interface DoneeGateFacts {
  doneeHousehold?: DoneeHousehold;
  temporaryTwoHouse?: unknown;
}

/**
 * 계산 입력에 수증자 세대를 싣고 §155① 사실을 뺀다(①은 비과세·중과 배제·구 8호·⑳ 중첩이 모두 `temporaryTwoHouse`를 읽는다 — 원천에서 한 번 뺀다).
 * ④⑤·②는 다른 규정(§167의3⑨ 배우자 차감 · 중과 7호 등)도 같은 사실을 읽어 빼지 않고, 의제 판정이 `doneeHousehold`를 본다.
 */
export function applyDoneeHousehold<T extends DoneeGateFacts>(input: T, info: BurdenedGiftInfo | undefined): T {
  const doneeHousehold = input.doneeHousehold ?? (info ? doneeHouseholdOf(info) : undefined);
  if (doneeHousehold === undefined) return input;
  if (!doneeHouseholdBlocksDeeming(doneeHousehold)) return { ...input, doneeHousehold };
  return { ...input, doneeHousehold, temporaryTwoHouse: undefined };
}

/** 막은 의제가 있는지 보는 사실 — 단건·겸용이 각자의 입력에서 옮긴다. */
export interface DoneeWithheldFacts {
  temporaryTwoHouse?: unknown;
  marriageMerge?: unknown;
  parentalCareMerge?: unknown;
  houses?: readonly HouseInfo[];
}

/** 막힌 의제의 이름 — 사실이 입력된 것만. */
function withheldLabels(f: DoneeWithheldFacts): string[] {
  const out: string[] = [];
  if (f.temporaryTwoHouse) out.push(`일시적 2주택(${shortArticle(TRANSFER.TEMPORARY_TWO_HOUSE)}①)`);
  if (f.parentalCareMerge) out.push(`동거봉양 합가(${shortArticle(TRANSFER.PARENTAL_CARE_MERGE_EXEMPT)})`);
  if (f.marriageMerge) out.push(`혼인 합가(${shortArticle(TRANSFER.MARRIAGE_MERGE_EXEMPT)})`);
  if (f.houses?.some((h) => isHeirInheritedHouse(h) && isSecondClausePoolHouse(h)))
    out.push(`상속주택(${shortArticle(TRANSFER.TEMPORARY_TWO_HOUSE)}②)`);
  return out;
}

const AUTHORITIES =
  "서면인터넷방문상담5팀-1191 · 재산세과-150 · 부동산거래관리과-1505 · 서면인터넷방문상담5팀-166";

/** 의제를 막아 세액이 달라졌을 때의 고지. */
export function doneeWithheldNotice(d: DoneeHousehold, labels: readonly string[]): string {
  const list = labels.join(" · ");
  return d === "same"
    ? `수증자가 증여자와 같은 세대라 ${list} 특례와 그에 따른 다주택 중과 배제를 적용하지 않았습니다 — 같은 세대원에게 넘기면 양도 뒤에도 그 세대가 여러 채를 보유합니다(${AUTHORITIES}).`
    : `확인 필요: 수증자가 증여자와 같은 세대인지 입력되지 않아 ${list} 특례와 그에 따른 다주택 중과 배제를 적용하지 않았습니다. 같은 세대원에게 넘기면 적용되지 않는 특례입니다(${AUTHORITIES}).`;
}

/** 직접 해석이 없는 다른 특례로 비과세가 선 결과의 고지. */
export function doneeOtherExceptionNotice(d: DoneeHousehold): string {
  return (
    `확인 필요: 증여자 세대에 다른 주택이나 권리가 있는데도 특례로 1세대1주택 비과세를 적용한 결과입니다. ` +
    (d === "same" ? "수증자가 증여자와 같은 세대입니다" : "수증자가 증여자와 같은 세대인지 입력되지 않았습니다") +
    ` — 같은 세대원에게 부담부증여하면 ${shortArticle(TRANSFER.TEMPORARY_TWO_HOUSE)}①·②·④ 특례를 적용하지 않는다는 회신이 있으나(${AUTHORITIES}), ` +
    "이 특례에도 같은지 직접 다룬 해석은 찾지 못했습니다."
  );
}

/**
 * 결과 고지 — 단건·겸용 공용. 막은 의제는 **세액(결정세액 + 지방소득세)이 달라질 때만** 알린다(별도세대로 본 같은 계산을 한 번 더 돌려 비교한다).
 *
 * @param d 이 계산이 쓴 수증자 세대
 * @param facts 막기 **전** 입력의 특례 사실
 * @param taxOf 결과의 결정세액 + 지방소득세
 * @param exemptWithOthers 비과세(고가주택 부분 비과세 포함)인데 세대에 다른 주택·권리가 있는가
 */
export function doneeHouseholdNotices<R>(p: {
  d: DoneeHousehold | undefined;
  facts: DoneeWithheldFacts;
  result: R;
  recomputeSeparate: () => R;
  taxOf: (r: R) => number;
  exemptWithOthers: boolean;
}): string[] {
  if (!p.d || !doneeHouseholdBlocksDeeming(p.d)) return [];
  const labels = withheldLabels(p.facts);
  if (labels.length > 0 && p.taxOf(p.recomputeSeparate()) !== p.taxOf(p.result)) return [doneeWithheldNotice(p.d, labels)];
  return p.exemptWithOthers ? [doneeOtherExceptionNotice(p.d)] : [];
}
