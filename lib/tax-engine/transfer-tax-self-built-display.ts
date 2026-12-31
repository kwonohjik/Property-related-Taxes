/**
 * 일체 주택 **본인 신축** × 「소득세법」 §114조의2 가산세(건물분) — **표시 문구 정본** (순수 함수).
 *
 * 결과 카드(`SelfBuiltPenaltyCard`)·상세명세서·신고서·PDF가 **같은 문장**을 쓰도록 한곳에 둔다.
 * 값은 전부 엔진 echo(`TransferTaxResult.selfBuiltHousingPenalty`)이고 여기서 새로 계산하지 않는다(표시 드리프트 방지).
 * 한국어 풀어쓰기 — 변수 약어·`floor()` 금지(`components/calc/CLAUDE.md`). 유불리·절감 표현을 쓰지 않는다.
 *
 * 증여자 신축 문장 정본(`transfer-tax-carryover-donor-display.ts`)을 일반화하지 않고 따로 둔다(Q-13) —
 * 증여자/본인 분기 문구가 갈라지는 지점이 많고, 일반화하면 이월과세 4뷰의 회귀 면적이 커진다.
 *
 * 계획서: docs/00-pm/self-built-housing-building-base-114-2.plan.md §7.9 · Q-7 · Q-8 · Q-13
 * 영 §164⑨ 특례 문구: docs/00-pm/self-built-housing-164-9-plan.md §5.4 · Q-6 · Q-7
 * 「건물(토지 제외)」 문구(echo `propertyKind: "building"`): docs/00-pm/donor-built-114-2-penalty-land-base.plan.md PR-1 — 「주택공시가격」 대신 「기준시가」, 고지 머리·해석례 문장만 갈린다.
 *   그 자산의 §164⑨1호 공익수용은 토지분만 낮춘다(echo `sec164_9.landPerSqm` · V-16) — 2호 공매·경락(합계를 비율로 나눔)과 문장이 갈린다.
 */
import { TRANSFER } from "./legal-codes";
import type { SelfBuiltEchoEntry, SelfBuiltHousingPenaltyEcho } from "./types/transfer-self-built-housing.types";

const won = (n: number): string => n.toLocaleString("ko-KR");

/** 정면 해석례 미확보 고지 — Q-7 초안 B. 「적용했다」는 사용자 확정 해석이라 유지하고 미확보 사실만 덧붙인다. */
const UNCONFIRMED = "일체 주택의 건물분만 기준으로 하는 정면 해석례는 확인하지 못했습니다 — 확인 필요.";

const NOTICE_HEAD = `본인이 신축한 일체 주택(토지와 건물을 함께 공시한 개별주택가격·공동주택가격)은 ${TRANSFER.BUILDING_PENALTY} 「해당 건물」의 `;

/** 영 §164⑨ 특례 이름 — echo `housingSplit.sec164_9` 가 있을 때만(불발 포함 — 결과 화면의 특례 카드와 같은 시점). 증여자 신축 표시(`transfer-tax-carryover-donor-display.ts`)도 이 문구를 쓴다 */
export const sec164_9Law = (k: "expropriation" | "auction"): string =>
  k === "expropriation" ? `${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1} 공익수용 특례` : `${TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_2} 공매·경락 특례`;

type Sec164_9Echo = NonNullable<NonNullable<SelfBuiltHousingPenaltyEcho["housingSplit"]>["sec164_9"]>;

/**
 * 양도 당시 주택공시가격이 영 §164⑨ 특례 금액임을 밝히는 한 줄 — 본인 신축·증여자 신축 표시가 같은 문장을 쓴다(값은 echo 그대로).
 * `building` — 「건물(토지 제외)」은 합계 이름이 기준시가(토지분 + 건물분)다.
 */
export function sec164_9HousingLine(transferHousing: number, sp: Sec164_9Echo, building = false): string {
  const l = sp.landPerSqm;
  if (l)
    return `양도 당시 기준시가의 토지분은 ${sec164_9Law(sp.kind)}에 따라 ㎡당 개별공시지가 ${won(l.standard)}·보상가액 ${won(l.compensation)}·보상산정 기초 기준시가 ${won(l.basis)} 중 가장 작은 ${won(l.chosen)}을 적용한 금액입니다 — 건물분은 줄이지 않습니다.`;
  const std = building ? "기준시가" : "개별주택가격";
  const cand =
    sp.kind === "expropriation"
      ? `${std} ${won(sp.standardHousing)}·보상액 ${won(sp.candidates.compensation ?? 0)}·보상산정 기초 기준시가 ${won(sp.candidates.basis ?? 0)} 중 가장 작은 금액`
      : `${std} ${won(sp.standardHousing)}·공매·경락가액 ${won(sp.candidates.auction ?? 0)} 중 작은 금액`;
  return `양도 당시 ${building ? "기준시가" : "주택공시가격"} ${won(transferHousing)}은 ${sec164_9Law(sp.kind)}에 따라 ${cand}입니다.`;
}

type Basis = "estimated" | "appraisal_direct" | "appraisal_apportioned";
const basisOf = (e: SelfBuiltHousingPenaltyEcho): Basis =>
  e.method === "estimated" ? "estimated" : e.appraisal?.mode === "apportioned" ? "appraisal_apportioned" : "appraisal_direct";

/** 가산세 기준액의 이름 — 신고서 각주·집계 산식·카드 제목이 같은 말을 쓴다 */
const BASIS_LABEL: Record<Basis, string> = {
  estimated: "건물분 환산취득가액",
  appraisal_direct: "건물 감정가액",
  appraisal_apportioned: "건물분 감정가액",
};

const NOTICE: Record<Basis, string> = {
  estimated: `${NOTICE_HEAD}환산취득가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 건물분은 주택공시가격을 토지 기준시가와 건물 기준시가의 비율로 나누어 구했습니다. ${UNCONFIRMED}`,
  appraisal_direct: `${NOTICE_HEAD}감정가액을 가산세 기준으로 보아 감정평가서에 구분 표시된 건물 감정가액만 적용했습니다(토지분 제외). ${UNCONFIRMED}`,
  appraisal_apportioned: `${NOTICE_HEAD}감정가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 감정평가서에 토지와 건물의 가액이 구분 표시되지 않아 감정가액 총액을 취득 당시 토지 기준시가와 건물 기준시가의 비율로 나누어 구했습니다. ${UNCONFIRMED}`,
};

/** 「건물(토지 제외)」 — 기준시가가 토지분(§99①1호 가목) + 건물분(나목)인 건물 */
const BUILDING_UNCONFIRMED = "토지와 함께 같은 날 취득한 건물에서 부수토지를 가산세 기준에서 빼는 정면 해석례는 확인하지 못했습니다 — 확인 필요.";
const BUILDING_NOTICE_HEAD = `본인이 신축해 토지와 함께 양도하는 건물(기준시가 = 토지분 + 건물분)은 ${TRANSFER.BUILDING_PENALTY} 「해당 건물」의 `;
const BUILDING_NOTICE: Record<Basis, string> = {
  estimated: `${BUILDING_NOTICE_HEAD}환산취득가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 건물분은 기준시가(토지분 + 건물분)를 토지 기준시가와 건물 기준시가의 비율로 나누어 구했습니다. ${BUILDING_UNCONFIRMED}`,
  appraisal_direct: `${BUILDING_NOTICE_HEAD}감정가액을 가산세 기준으로 보아 감정평가서에 구분 표시된 건물 감정가액만 적용했습니다(토지분 제외). ${BUILDING_UNCONFIRMED}`,
  appraisal_apportioned: `${BUILDING_NOTICE_HEAD}감정가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 감정평가서에 토지와 건물의 가액이 구분 표시되지 않아 감정가액 총액을 취득 당시 토지 기준시가와 건물 기준시가의 비율로 나누어 구했습니다. ${BUILDING_UNCONFIRMED}`,
};

/**
 * 환산 × 영 §164⑨ 특례 고지 — `NOTICE.estimated` 와 같은 구조에 특례 문장을 더하되 「확인 필요」 가 **한 번만** 나오게 한 문장으로 합친다(`UNCONFIRMED` 를 덧붙이지 않는다 —
 * E2E SB-10 이 화면 전체의 「확인 필요」 출현 1회를 단언한다).
 */
const noticeEstimatedSec164_9 = (k: "expropriation" | "auction"): string =>
  `${NOTICE_HEAD}환산취득가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 건물분은 주택공시가격을 토지 기준시가와 건물 기준시가의 비율로 나누어 구했고, 양도 당시 주택공시가격은 ${sec164_9Law(k)}에 따른 금액을 같은 비율로 나누었습니다. 일체 주택의 건물분만 기준으로 하는 정면 해석례와 특례 적용 금액을 토지·건물로 나누는 정면 해석례는 확인하지 못했습니다 — 확인 필요.`;

/** 건물 고지의 특례 문장 — 1호는 토지분만 낮추고(V-16), 2호는 합계의 차감값을 비율로 나눈다. 증여자 신축 고지도 이 두 조각을 쓴다 */
export const buildingSec164_9Method = (k: "expropriation" | "auction"): string =>
  k === "expropriation"
    ? `양도 당시 기준시가는 ${sec164_9Law(k)}에 따라 토지분만 정하고 건물분은 줄이지 않았습니다`
    : `양도 당시 기준시가는 ${sec164_9Law(k)}에 따른 금액을 같은 비율로 나누었습니다`;
export const buildingSec164_9Open = (k: "expropriation" | "auction"): string =>
  k === "expropriation" ? "토지·건물을 함께 수용한 경우 특례를 토지분에만 적용하는 것" : "특례 적용 금액을 토지·건물로 나누는 것";

/** 「건물(토지 제외)」 × 환산 × 영 §164⑨ — 같은 구조, 「확인 필요」 한 번 */
const buildingNoticeEstimatedSec164_9 = (k: "expropriation" | "auction"): string =>
  `${BUILDING_NOTICE_HEAD}환산취득가액을 가산세 기준으로 보아 건물분만 적용했습니다(토지분 제외). 건물분은 기준시가(토지분 + 건물분)를 토지 기준시가와 건물 기준시가의 비율로 나누어 구했고, ${buildingSec164_9Method(k)}. 토지와 함께 같은 날 취득한 건물에서 부수토지를 가산세 기준에서 빼는 것과 ${buildingSec164_9Open(k)}에 대한 정면 해석례는 확인하지 못했습니다 — 확인 필요.`;

const noticeOf = (basis: Basis, building: boolean, k: "expropriation" | "auction" | undefined): string =>
  k ? (building ? buildingNoticeEstimatedSec164_9(k) : noticeEstimatedSec164_9(k)) : building ? BUILDING_NOTICE[basis] : NOTICE[basis];

export interface SelfBuiltPenaltyView {
  /** 카드 제목 */
  title: string;
  /** 요건·기산 설명 한 줄 */
  windowLine: string;
  /** 산식 줄들 — 앞에서부터 순서대로 읽는다. 마지막 줄이 가산세 산식이다 */
  formulaLines: string[];
  /** 고지 — 「적용했다 + 정면 해석례 미확보 — 확인 필요」 */
  notice: string;
}

/** echo → 표시. `undefined`(이 축이 base 를 정하지 않음)면 undefined. echo 는 적용됐을 때만 실린다. */
export function selfBuiltPenaltyView(e: SelfBuiltHousingPenaltyEcho | undefined): SelfBuiltPenaltyView | undefined {
  if (!e) return undefined;
  const basis = basisOf(e);
  const building = e.propertyKind === "building";
  /** 합계 기준시가의 이름 — 주택은 주택공시가격, 건물은 기준시가(토지분 + 건물분) */
  const total = building ? "기준시가" : "주택공시가격";
  const lines: string[] = [];
  if (basis === "estimated") {
    const f = e.formula;
    const h = e.housingSplit;
    if (f && h && building) {
      lines.push(
        `${BASIS_LABEL.estimated} ${won(e.base)} = 건물분 양도가액 ${won(f.multiplicand)} × (취득 당시 건물분 기준시가 ${won(f.numerator)}) ÷ (양도 당시 건물분 기준시가 ${won(f.denominator)})`,
      );
      lines.push(`취득 당시 ${total} ${won(h.acquisitionHousing)} = 토지분 ${won(h.acquisitionLand)} + 건물분 ${won(h.acquisitionBuilding)}`);
      const sp = h.sec164_9;
      if (sp) lines.push(sec164_9HousingLine(h.transferHousing, sp, true));
      lines.push(`양도 당시 ${total} ${won(h.transferHousing)} = 토지분 ${won(h.transferLand)} + 건물분 ${won(h.transferBuilding)}`);
      lines.push(
        `건물분 기준시가는 기준시가${sp ? (sp.landPerSqm ? "(양도 당시는 특례 적용 전 금액)" : "(특례 적용 금액)") : ""}를 토지 기준시가(소득세법 §99①1호 가목)와 건물 기준시가(같은 호 나목)의 비율로 나눈 값입니다(합계가 토지분 + 건물분과 같으면 건물 기준시가 그대로) — 토지분은 가산세 대상에서 제외합니다 (시행령 §166⑥).`,
      );
    } else if (f && h) {
      // `× (분자) ÷ (분모)` — 결과뷰는 `FormulaText`가 분수로 그린다(괄호 피연산자 규약, 평문 매체 PDF는 그대로 읽힌다)
      lines.push(
        `${BASIS_LABEL.estimated} ${won(e.base)} = 건물분 양도가액 ${won(f.multiplicand)} × (취득 당시 건물분 기준시가 ${won(f.numerator)}) ÷ (양도 당시 건물분 기준시가 ${won(f.denominator)})`,
      );
      lines.push(`취득 당시 주택공시가격 ${won(h.acquisitionHousing)} = 토지분 ${won(h.acquisitionLand)} + 건물분 ${won(h.acquisitionBuilding)}`);
      const sp = h.sec164_9;
      if (sp) lines.push(sec164_9HousingLine(h.transferHousing, sp));
      lines.push(`양도 당시 주택공시가격 ${won(h.transferHousing)} = 토지분 ${won(h.transferLand)} + 건물분 ${won(h.transferBuilding)}`);
      lines.push(
        `건물분 기준시가는 주택공시가격${sp ? "(특례 적용 금액)" : ""}을 토지 기준시가와 건물 기준시가의 비율로 나눈 값입니다 — 토지분은 가산세 대상에서 제외합니다 (소득세법 §99①1호, 시행령 §166⑥).`,
      );
    } else {
      lines.push(`가산세 기준액 = ${BASIS_LABEL.estimated} ${won(e.base)}`);
    }
  } else if (basis === "appraisal_apportioned" && e.appraisal) {
    const a = e.appraisal;
    lines.push(
      `${BASIS_LABEL.appraisal_apportioned} ${won(e.base)} = 감정가액 총액 ${won(a.totalAppraisal ?? 0)} × (취득 당시 건물 기준시가 ${won(a.buildingStdPriceAtAcquisition ?? 0)}) ÷ (취득 당시 토지 기준시가 ${won(a.landStdPriceAtAcquisition ?? 0)} + 건물 기준시가 ${won(a.buildingStdPriceAtAcquisition ?? 0)})`,
    );
    lines.push("감정평가서에 토지와 건물의 가액이 구분 표시되지 않아 감정가액 총액을 취득 당시 토지 기준시가와 건물 기준시가의 비율로 나눈 값입니다 — 토지분은 가산세 대상에서 제외합니다 (소득세법 §100②, 시행령 §166⑥의 안분 체계).");
  } else {
    lines.push(`${BASIS_LABEL[basis]} ${won(e.base)} (감정평가서에 구분 표시된 건물 감정가액 — 토지분을 안분하지 않습니다)`);
  }
  lines.push(`가산세 ${won(e.penalty)} = ${won(e.base)} × 5%`);
  return {
    title: `본인 신축 건물 ${e.method === "estimated" ? "환산취득가액" : "감정가액"} 가산세 (${TRANSFER.BUILDING_PENALTY})`,
    windowLine: `신축 취득일 ${e.constructionDate}부터 5년이 되는 날(${e.fifthAnniversary})까지 양도하는 경우입니다.`,
    formulaLines: lines,
    notice: noticeOf(basis, building, basis === "estimated" ? e.housingSplit?.sec164_9?.kind : undefined),
  };
}

/** 집계·상세명세서 자산별 줄 — 「가산세 N (건물분 환산취득가액 B × 5%)」의 괄호 안 */
export function selfBuiltPenaltyBasisFormula(e: SelfBuiltHousingPenaltyEcho | undefined): string | undefined {
  return e ? `${BASIS_LABEL[basisOf(e)]} ${won(e.base)} × 5%${sec164_9Suffix(e)}` : undefined;
}

/** 환산식 뒤 한 마디 — 특례를 쓴 환산만. 신고서 각주·상세명세서 자산별 줄 */
const sec164_9Suffix = (e: SelfBuiltHousingPenaltyEcho): string => {
  const k = e.housingSplit?.sec164_9?.kind;
  return k ? ` · ${sec164_9Law(k)} 적용` : "";
};

/** 신고서 «가산세액» 칸 각주 — 값은 echo 그대로, 한 문장 */
export function selfBuiltPenaltyFilingNote(e: SelfBuiltHousingPenaltyEcho | undefined): string | undefined {
  if (!e) return undefined;
  const head = `${TRANSFER.BUILDING_PENALTY} 본인 신축 건물 가산세 ${won(e.penalty)} (= ${BASIS_LABEL[basisOf(e)]} ${won(e.base)} × 5%)`;
  const f = e.formula;
  if (e.method === "estimated" && f) {
    return `${head} · 건물분 양도가액 ${won(f.multiplicand)} × (취득 당시 건물분 기준시가 ${won(f.numerator)}) ÷ (양도 당시 건물분 기준시가 ${won(f.denominator)})${sec164_9Suffix(e)}`;
  }
  return head;
}

/**
 * 결과 4뷰가 읽는 **카드별 echo 목록** — 집계 어댑터 result(`selfBuiltPenaltyEchoes`)면 그 목록(자산 라벨 포함),
 * 단건·건별 result 면 `selfBuiltHousingPenalty` 하나를 라벨 없이 담는다. 4뷰가 각자 경로를 읽으면 한쪽 뷰만 놓친다(표시 드리프트).
 */
export function resultSelfBuiltEchoes(
  r: { selfBuiltHousingPenalty?: SelfBuiltHousingPenaltyEcho; selfBuiltPenaltyEchoes?: SelfBuiltEchoEntry[] } | undefined,
): Array<{ label?: string; echo: SelfBuiltHousingPenaltyEcho }> {
  if (r?.selfBuiltPenaltyEchoes) return r.selfBuiltPenaltyEchoes;
  return r?.selfBuiltHousingPenalty ? [{ echo: r.selfBuiltHousingPenalty }] : [];
}

/** 집계(함께 양도·다건) 어댑터가 카드(자산)별 echo 를 모으는 **단일 수집 지점** */
export function selfBuiltResultEchoes(
  properties: ReadonlyArray<{ propertyId: string; propertyLabel?: string; selfBuiltHousingPenalty?: SelfBuiltHousingPenaltyEcho }>,
): SelfBuiltEchoEntry[] {
  return properties.flatMap((p) => (p.selfBuiltHousingPenalty ? [{ label: p.propertyLabel ?? p.propertyId, echo: p.selfBuiltHousingPenalty }] : []));
}
