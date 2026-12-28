/**
 * §89② 단서 — 권리를 **취득함으로써** 1주택 + 1권리가 된 세대의 타이밍 예외(800줄 정책 분리).
 *
 * · §156의2③·④ — 조합원입주권(승계취득 — 원조합원은 `one-house/original-member-right.ts`)
 * · §156의3②·③ — 분양권
 *
 * 부모 `transfer-tax-89-2-exclusion.ts`가 진입 조건(권리 1개 · 상속 ⑥ · 합가 ⑧⑨ · 대체주택 ⑤)을 모두 거른 뒤 부른다.
 * 이 파일은 부모를 **타입으로만** 참조한다(런타임 순환 없음).
 */
import type { PresaleRight } from "./types/multi-house-surcharge.types";
import type { Article89Clause2Input, Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import { presaleRightDefinitionAcquisitionDate } from "./presale-right-definition-date";
import { waivesPriorHouseOneYearGap } from "./transfer-tax-exemption-requirements";
import { rightTimingCore } from "./transfer-tax-89-2-right-timing-core";
import { TRANSFER } from "./legal-codes";

/** 동일세대 상속 분양권을 피상속인 취득일로 셌는데 상속개시일로 세면 예외가 성립하는 경우의 확인 필요 문구. */
export const INHERITED_PRESALE_RIGHT_TIMING_START_NOTE =
  "동일세대원으로부터 상속받은 분양권은 피상속인이 취득한 날을 분양권 취득일로 보아 「종전주택 취득 후 1년」·" +
  "「분양권 취득일부터 3년」을 판정했습니다(동일세대 안의 상속은 새로운 취득이 아니라고 본 사전-2023-법규재산-0464 · " +
  "기획재정부 재산세제과-1033과 같은 기준). 분양권을 직접 다룬 해석은 확인되지 않았고 상속개시일로 세면 특례가 " +
  "적용되므로 확인이 필요합니다.";

/**
 * 헐고 다시 지은 주택의 **헐기 전 주택** — 영 §156의2·§156의3 일시적 특례의 «종전주택 취득일»(사용자 결정).
 * 보유기간·장기보유특별공제·세율의 취득일(`input.acquisitionDate`)은 바꾸지 않는다.
 */
export interface PredecessorHouse {
  date: Date;
  kind: "original_member_house" | "self_rebuild";
}

/** 명부의 양도 행(④가 싣는 원조합원 · 자가 재건축 날짜)에서 읽는다. 취득일보다 늦거나 같은 날짜는 버린다(직접 호출 방어). */
export function sellingPredecessorHouseOf(
  input: Pick<Article89Clause2Input, "houses" | "sellingHouseId" | "acquisitionDate">,
): PredecessorHouse | undefined {
  const row = input.houses?.find((h) => h.id === input.sellingHouseId);
  const date = row?.originalMemberHouseAcquisitionDate ?? row?.selfRebuildHouseAcquisitionDate;
  if (!date || date.getTime() >= input.acquisitionDate.getTime()) return undefined;
  return { date, kind: row?.originalMemberHouseAcquisitionDate ? "original_member_house" : "self_rebuild" };
}

/**
 * 헐기 전 날짜로만 예외가 서는 결과의 확인 필요 문구.
 * 직접 해석(서면-2020-부동산-6134)은 원조합원 **재건축** × 조합원입주권 §156의2④뿐이다. 원조합원 갈래는 재개발 · 재건축을 함께 담고 입력으로
 * 가를 수 없어, 그 칸(`reconstructionReadingCell`)에서도 해석의 범위를 적어 재개발이면 확인이 필요하다고 말한다.
 */
export function predecessorTimingNote(
  predecessor: PredecessorHouse,
  completionDate: Date,
  reconstructionReadingCell: boolean,
  rightType: PresaleRight["type"],
): string {
  const appliedArticle = rightType === "redevelopment_right" ? TRANSFER.RIGHT_ONE_HOUSE_SPECIAL : TRANSFER.PRESALE_ONE_HOUSE_SPECIAL;
  const house = predecessor.kind === "self_rebuild" ? "자가 재건축(헐고 다시 지은) 주택" : "원조합원 신축주택";
  const basis = reconstructionReadingCell
    ? `이 경우의 직접 해석은 원조합원 재건축 주택에 관한 것입니다(조합원입주권의 ${TRANSFER.RIGHT_3YR_EXCEPTION_156_2_4} — ` +
      "서면-2020-부동산-6134). 재개발로 지은 주택이면 직접 다룬 해석이 확인되지 않아 확인이 필요합니다."
    : `${house}의 이 경우를 직접 다룬 해석은 확인되지 않아 확인이 필요합니다(직접 해석은 원조합원 재건축 주택과 ` +
      `조합원입주권의 ${TRANSFER.RIGHT_3YR_EXCEPTION_156_2_4} — 서면-2020-부동산-6134).`;
  return (
    `종전주택 취득일을 헐기 전 주택 취득일(${dotted(predecessor.date)})로 보아 ${appliedArticle}의 일시적 특례를 적용했습니다. ` +
    `「취득일」 칸의 날짜(${dotted(completionDate)})를 종전주택 취득일로 보면 ` +
    `적용되지 않습니다. ${basis}`
  );
}

const dotted = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;

/**
 * 권리를 **취득함으로써** 1주택 + 1권리가 된 세대의 타이밍 예외 — §156의2③·④(승계취득 입주권) · §156의3②·③(분양권).
 *
 * 권리 취득일은 `presaleRightDefinitionAcquisitionDate` — 동일세대 상속 분양권이면 피상속인 취득일이다
 * (§89② 대상 여부와 같은 leaf · 사용자 결정 2026-10-09). 상속개시일로 세면 예외가 성립하는데 피상속인 취득일로는
 * 성립하지 않으면 확인 필요를 얹는다(`confirmNotes`).
 *
 * @param predecessor 헐고 다시 지은 주택이면 종전주택 취득일로 쓸 헐기 전 주택. 「취득일」로 보면 결론이 갈리면 `readingNotes`에 확인 필요를
 *   얹는다(직접 해석의 범위는 `predecessorTimingNote`).
 */
export function resolveAcquiredRightTiming(
  input: Article89Clause2Input,
  right: PresaleRight,
  viaArticle: string | undefined,
  predecessor?: PredecessorHouse,
): Article89Clause2Result {
  const result = timingWithInheritedStart(input, right, viaArticle, predecessor);
  if (!predecessor || result.status !== "exception_met") return result;
  if (timingWithInheritedStart(input, right, viaArticle).status === "exception_met") return result;
  const reconstructionReadingCell =
    predecessor.kind === "original_member_house" &&
    viaArticle === undefined &&
    result.exception === TRANSFER.RIGHT_3YR_EXCEPTION_156_2_4;
  const note = predecessorTimingNote(predecessor, input.acquisitionDate, reconstructionReadingCell, right.type);
  return { ...result, readingNotes: [...(result.readingNotes ?? []), note] };
}

function timingWithInheritedStart(
  input: Article89Clause2Input,
  right: PresaleRight,
  viaArticle: string | undefined,
  predecessor?: PredecessorHouse,
): Article89Clause2Result {
  const householdAcq = presaleRightDefinitionAcquisitionDate(right);
  const result = timingFrom(input, right, householdAcq, viaArticle, predecessor);
  if (householdAcq.getTime() === right.acquisitionDate.getTime() || result.status === "exception_met") return result;
  if (timingFrom(input, right, right.acquisitionDate, viaArticle, predecessor).status !== "exception_met") return result;
  return { ...result, confirmNotes: [...(result.confirmNotes ?? []), INHERITED_PRESALE_RIGHT_TIMING_START_NOTE] };
}

function timingFrom(
  input: Article89Clause2Input,
  right: PresaleRight,
  rightAcq: Date,
  viaArticle: string | undefined,
  predecessor: PredecessorHouse | undefined,
): Article89Clause2Result {
  // §154① 단서의 1년 면제는 종전대로 원래 입력으로 가린다 — 종전주택 취득일만 바꾼다.
  const oneYearWaived = waivesPriorHouseOneYearGap(input);
  return predecessor
    ? rightTimingCore({ ...input, acquisitionDate: predecessor.date }, oneYearWaived, right, rightAcq, viaArticle, "헐기 전 주택 취득일")
    : rightTimingCore(input, oneYearWaived, right, rightAcq, viaArticle);
}
