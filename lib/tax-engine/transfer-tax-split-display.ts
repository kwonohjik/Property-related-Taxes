/**
 * 토지·건물 별개 취득(split) **결과 표시 정본** — 순수 leaf (Phase C, 표시 전용 · 세액 불변).
 *
 * 같은 사실을 두 곳이 따로 쓰면 어긋난다 — 엔진 step 문구(`양도차익 계산`·`장기보유특별공제`)와 결과뷰
 * 상세명세서(취득가액·필요경비 행)·신고서가 모두 **이 파일의 값**을 읽는다(`summarizeSplitGain`).
 * 입력은 엔진 echo(`SplitGainResult`)뿐이고 값을 새로 계산하지 않는다 — 합은 파트 정의
 * `파트 양도차익 = 양도가 − (swap ? 0 : 취득가) − 직접경비 − 개산공제`를 그대로 더한 것이다.
 *
 * ⚠️ 문구에 곱셈 등식을 쓰지 않는 곳이 있다(보유분·거주분 — 잔액 흡수로 1원 어긋날 수 있다). 그리고 12억
 *    초과 안분은 파트별로 floor하므로 `Σ 파트 과세 양도차익`은 전체 `taxableGain`과 **1원 다를 수 있다** —
 *    어떤 문구도 「합 = 전체」를 단정하지 않는다.
 * ⚠️ 문구에는 `/`·`÷`를 쓰지 않는다 — `FormulaText`가 `숫자 / 숫자`를 분수로 치환한다.
 *
 * 설계: docs/02-design/features/transfer-split-acq-result-display.engine.design.md §4
 */
import { lthd2028EraOf } from "./data/lthd-2028-era";
import { lthdColumnDesc, lthdHoldingTerm, lthdRateAt, lthdRateFormula, lthdResidenceTerm, type LthdRate2028 } from "./lthd-rate";
import { LTHD_EXCLUSION_LABEL } from "./legal-codes/transfer-lthd-exclusion";
import { applyFairMarketRatio } from "./tax-utils";
import { applyRateFraction } from "./tax-utils";
import { lthdRemainderText } from "./lthd-same-piece";
import { TRANSFER } from "./legal-codes";
import { TRANSFER_REDUCTION_ARTICLE } from "./legal-codes/transfer";
import { LTHD_TABLE2_RESIDENCE_MIN_YEARS } from "./data/lthd-table2-era";
import type { ParcelPartLabel } from "./transfer-tax-parcel-rate-parts";
import type { SplitGainResult, SplitPartResult } from "./types/transfer-split-gain.types";

export type SplitPartKey = "land" | "building";
export type SplitAcqMode = NonNullable<SplitPartResult["acqMode"]>;

const PART_LABEL: Record<SplitPartKey, string> = { land: "토지", building: "건물" };

/**
 * 본인 신고분이 아닌 파트 열의 머리글 표지 — 결과 화면·PDF가 같은 값을 쓴다. 「토지만 양도」에서 건물을 이번 계약으로 함께 양도하지 않았으면
 * (「아니오」 · SR1225-140) 건물 소유자와 무관하게 「이번 양도 아님」이다(본인 건물일 수도 있다). 그 밖에는 「타인 소유」.
 */
export function splitNotOwnedHeaderNote(sd: Pick<SplitGainResult, "landOnlyBuildingNotSold">, key: SplitPartKey): string {
  return key === "building" && sd.landOnlyBuildingNotSold === true ? " (이번 양도 아님)" : " (타인 소유)";
}

/** 다건 통산 표에서 차손을 준 파트의 이름(`LossOffsetRow.fromPart`) — 4뷰가 같은 어휘를 쓴다. */
export const LOSS_OFFSET_PART_LABEL = { land: "토지", building: "건물", non_business_land: "배율 초과 토지" } as const;

/** 주는 파트 — 토지·건물 파트 종류이거나, 다필지면 필지 이름(「필지 1」) 그대로다. */
export type LossOffsetGiverPart = keyof typeof LOSS_OFFSET_PART_LABEL | ParcelPartLabel;
export const lossOffsetPartName = (part: LossOffsetGiverPart): string =>
  part in LOSS_OFFSET_PART_LABEL ? LOSS_OFFSET_PART_LABEL[part as keyof typeof LOSS_OFFSET_PART_LABEL] : part;

/**
 * 다건 통산 표의 주는 쪽 — 토지·건물 분리 자산의 파트이면 「a 건물」(계획서 `transfer-split-part-loss-offset-p2.plan.md` Q-3).
 * 토지·건물은 §102② 통산에서 각각의 자산이다(조세심판원 국심2007중3718).
 */
export function lossOffsetGiverText(label: string, part: LossOffsetGiverPart | undefined): string {
  return part ? `${label} ${lossOffsetPartName(part)}` : label;
}

/**
 * 산정방식 표시명 — 입력 화면 라디오(`PartAcqInputs`)·겸용 결과(`sepAcqModeLabel`)와 **같은 어휘**다
 * (결정 9: 사용자가 입력한 단어가 결과에 그대로 나와야 검증이 된다).
 */
export function splitAcqModeLabel(mode: SplitAcqMode): string {
  switch (mode) {
    case "actual":
      return "실거래가";
    case "estimated":
      return "환산취득가";
    case "appraisal":
      return "감정가액";
    case "salesCase":
      return "매매사례가액";
  }
}

export type SplitPartCause = NonNullable<SplitPartResult["acquisitionCause"]>;

/**
 * 파트 취득원인 표시명 — 입력 화면 「취득 원인」 라디오(`CompanionAcquisitionCauseSection`)와 **같은 어휘**다(D1-3).
 * 부담부증여는 라디오가 아니라 양도 유형에서 고르지만 같은 단어를 쓴다.
 */
export function splitCauseLabel(cause: SplitPartCause): string {
  switch (cause) {
    case "purchase":
      return "매매";
    case "inheritance":
      return "상속";
    case "gift":
      return "증여";
    case "carryover_gift":
      return "이월과세(증여)";
    case "newConstruction":
      return "신축(자가건축)";
    case "burdened_gift":
      return "부담부증여";
  }
}

const RATE_BASIS_RULE: Record<NonNullable<SplitPartResult["rateBasisRule"]>, { label: string; law: string }> = {
  own: { label: "취득일", law: "소득세법 §104② 본문" },
  decedent: { label: "피상속인 취득일", law: "소득세법 §104②1호" },
  donor: { label: "증여자 취득일", law: "소득세법 §104②2호" },
};

/**
 * 주택 `max`의 상대편 날짜 이름 — 건물 파트 원인으로 정한다(D2-3).
 * 건물이 상속·증여면 그 날짜는 상속개시일·증여일이다(계획서 §12 D2-Q1 — 토지 앵커는 건물의 **취득일**이지
 * 건물 세율 기산일(피상속인 취득일 통산)이 아니다). 「주택 취득일」이라 쓰면 건물 행의 「피상속인 취득일」과 모순으로 읽힌다.
 */
function houseDateName(houseCause: SplitPartCause | undefined): { subject: string; from: string } {
  if (houseCause === "inheritance") return { subject: "건물 상속개시일", from: "상속개시일" };
  if (houseCause === "gift") return { subject: "건물 증여일", from: "증여일" };
  return { subject: "주택 취득일", from: "주택 취득일" };
}

/**
 * 「세율 기산일」 보조 문구 — 엔진 echo(`rateBasisRule`·두 기산일)를 그대로 읽는다(규칙을 날짜 비교로 재추론하지 않는다).
 * 법정 기산일과 적용 기산일이 다르면 주택 `max`(주택부수토지로서의 보유기간)가 적용된 것이다 — 그 사실을 밝힌다.
 * `houseCause`는 건물 파트 echo 원인이다(상대편 날짜의 이름). echo가 없는 구 결과는 `undefined`.
 */
export function splitRateBasisNote(
  p: Pick<SplitPartResult, "rateBasisRule" | "rateBasisAcquisitionDate" | "appliedRateBasisDate" | "rateHoldingAggregation">,
  houseCause: SplitPartCause | undefined,
): string | undefined {
  if (!p.rateBasisRule || !p.appliedRateBasisDate) return undefined;
  // 구주택 멸실·신축 통산(해석 (5)) — `appliedRateBasisDate`는 실제 취득일이 아니라 합산 개월을 만드는 등가 기산일이다. 「주택 취득일부터」로 읽히지 않게 구간을 밝힌다.
  const agg = p.rateHoldingAggregation;
  if (agg) {
    return `구주택 부수토지 ${agg.priorHouse.months}개월(${agg.priorHouse.from}~${agg.priorHouse.to}) + 신축주택 부수토지 ${agg.newHouse.months}개월(${agg.newHouse.from}~${agg.newHouse.to}) = ${agg.totalMonths}개월 통산 (멸실일~신축 취득일 기간 제외 · 일수 버림)`;
  }
  const { label, law } = RATE_BASIS_RULE[p.rateBasisRule];
  if (p.rateBasisAcquisitionDate && p.rateBasisAcquisitionDate !== p.appliedRateBasisDate) {
    const { subject, from } = houseDateName(houseCause);
    return `${label} ${p.rateBasisAcquisitionDate}(${law})보다 ${subject}이 늦어 ${from}부터 — 주택부수토지로서의 보유기간`;
  }
  return `${label} — ${law}`;
}

/** 「세율 기산일」 날짜 칸 값 — 통산(해석 (5))이면 합산 개월을 만드는 환산 기산일이라 「환산」을 붙여 실제 취득일과 구분한다. */
export function splitRateBasisDateText(p: Pick<SplitPartResult, "appliedRateBasisDate" | "rateHoldingAggregation">): string {
  if (!p.appliedRateBasisDate) return "-";
  return p.rateHoldingAggregation ? `환산 ${p.appliedRateBasisDate}` : p.appliedRateBasisDate;
}

/** 「세율 기산일」 항목 이름 — 통산이면 「세율 판정용 환산 기산일」(문장형 뷰: 상세명세서·신고서 각주). */
export function splitRateBasisDateTitle(p: Pick<SplitPartResult, "rateHoldingAggregation">, plain = "세율 기산일"): string {
  return p.rateHoldingAggregation ? "세율 판정용 환산 기산일" : plain;
}

/**
 * 구주택 멸실·신축 통산(해석 (5)) **표시 게이트** — 결과 4뷰(카드·상세명세서·신고서·PDF)가 통산 구간 줄과 「환산」 날짜 표기·제목을 낼지 정하는 **유일한 판정**이다.
 *
 * 통산 echo(`rateHoldingAggregation`)가 있어도 엔진이 파트별 세율 판정을 거치지 않았으면(`partRateBasisApplied !== true` — 세율 특칙·§155⑳ 특례 등
 * 으로 자산 단위 세율) 통산은 세율에 닿지 않았다. 구간을 풀어 보이면 화면이 실제 계산과 어긋난다 — 「세율 기산일」 행(`rateBasisShown`)과 같은 D1-3 규칙이다.
 * 「환산」 날짜 표기·제목(`splitRateBasisDateText`·`splitRateBasisDateTitle`)은 `rateBasisShown`(= 같은 플래그) 안에서만 불리고, 파트 요약(`summarizeSplitGain().parts`)의 통산 echo도 이 플래그로 게이트된다.
 * 다건은 자산 breakdown의 `splitDetail` 플래그가 최종 판정으로 덮이므로(`transfer-tax-aggregate-group-tax.ts`) 이 게이트가 최종 플래그를 읽는다.
 */
export function splitRebuildShown(sd: Pick<SplitGainResult, "partRateBasisApplied"> & { land: Pick<SplitPartResult, "rateHoldingAggregation"> }): boolean {
  return sd.partRateBasisApplied === true && !!sd.land.rateHoldingAggregation;
}

/** 게이트를 거친 통산 구간 안내 — 카드·PDF·상세명세서·신고서가 같은 줄을 낸다(닫혀 있으면 빈 배열). */
export function splitRateHoldingLines(sd: SplitGainResult): string[] {
  return splitRebuildShown(sd) ? splitRateHoldingAggregationLines(sd.land) : [];
}

/**
 * 토지 세율이 토지 자기 보유기간과 다른 단기 구간으로 정해진 이유 한 줄 — 결과 4뷰(카드·상세명세서·신고서 각주·PDF)가 같은 문장을 낸다.
 *
 * 취득원인이 다르면(`mixedCause`) 「세율 기산일」 행이, 파트 이월과세면 그 비교 카드가 같은 사실을 이미 말하므로 내지 않는다.
 * 엔진이 파트별로 세율을 판정했고(`partRateBasisApplied`) 두 파트를 모두 신고하며 구간이 실제로 바뀐 경우(`houseBasisShiftsRateBand`)만 낸다.
 */
export function splitHouseBasisRateNote(sd: SplitGainResult): string | undefined {
  const { land, building } = sd;
  if (sd.partRateBasisApplied !== true || (sd.selfOwns ?? "both") !== "both" || sd.carryoverEvent) return undefined;
  if (!land.houseBasisShiftsRateBand || !land.rateBasisRule || !land.rateBasisAcquisitionDate || !land.appliedRateBasisDate) return undefined;
  if (summarizeSplitGain(sd).mixedCause) return undefined;
  const { subject } = houseDateName(building.acquisitionCause);
  // 재산세제과-1354·조심 2024인3140은 «토지를 먼저 취득하고 주택을 신축»한 사안이다 — 건물이 상속·증여면 인용하지 않는다.
  const rulings = building.acquisitionCause === "purchase" || building.acquisitionCause === "newConstruction" ? " · 기획재정부 재산세제과-1354 · 조심 2024인3140" : "";
  return (
    `토지 세율은 토지 ${RATE_BASIS_RULE[land.rateBasisRule].label}(${land.rateBasisAcquisitionDate})이 아니라 ${subject}(${land.appliedRateBasisDate})부터 센 ` +
    `주택부수토지로서의 보유기간으로 정했습니다 (소득세법 §104①2호 괄호 · ${TRANSFER.SHORT_TERM_APPURTENANT_LAND}${rulings})`
  );
}

/** 양도가액 안분 산식 — 화면 카드(분수)와 문장형 뷰(상세명세서 각주·PDF)가 함께 읽는 값. */
export interface SaleApportionView {
  /** 「기준시가」 / 「감정평가가액」 */
  basisName: string;
  law: string;
  total: number;
  landBasis: number;
  buildingBasis: number;
  land: number;
  building: number;
}

/**
 * 구분 기재 없이 안분한 양도가액의 산식 — 엔진 echo(`saleApportionBasis`)만 읽는다. echo가 없으면(구분 기재 · §164⑦ 3-시점 · 구 이력) `undefined`.
 * 소유자 분리(토지만·건물만)도 내지 않는다 — 산식이 타인 소유 파트의 금액을 드러낸다(그 칸은 PDF에서 «-»로 비운다).
 * 파트 양도가액 합이 안분한 총액과 다르면(뒤 단계가 파트 양도가액을 바꾼 결과) 등식이 서지 않으므로 내지 않는다.
 */
export function splitSaleApportionView(sd: SplitGainResult): SaleApportionView | undefined {
  const b = sd.saleApportionBasis;
  if (!b || !sd.saleApportionBasisKind || (sd.selfOwns ?? "both") !== "both" || sd.land.transferPrice + sd.building.transferPrice !== b.total) return undefined;
  const appraisal = sd.saleApportionBasisKind === "appraisal";
  return {
    basisName: appraisal ? "감정평가가액" : "기준시가",
    law: appraisal ? `${TRANSFER.BUNDLED_APPORTIONMENT} · 부가가치세법 시행령 §64①1호 단서` : TRANSFER.BUNDLED_APPORTIONMENT,
    total: b.total,
    landBasis: b.land,
    buildingBasis: b.building,
    land: sd.land.transferPrice,
    building: sd.building.transferPrice,
  };
}

/** 위 산식의 문장형 — 상세명세서 각주·PDF. 두 곳 다 `FormulaText`를 거치지 않아 `÷`가 분수로 치환되지 않는다. */
export function splitSaleApportionLines(sd: SplitGainResult): string[] {
  const v = splitSaleApportionView(sd);
  if (!v) return [];
  const f = (n: number) => n.toLocaleString("ko-KR");
  return [
    `양도 당시 토지·건물 ${v.basisName} 비율로 안분 (${v.law})`,
    `토지 = ${f(v.total)} × 토지 ${v.basisName} ${f(v.landBasis)} ÷ (토지 ${f(v.landBasis)} + 건물 ${f(v.buildingBasis)}) = ${f(v.land)}`,
    `건물 = ${f(v.total)} − 토지 ${f(v.land)} = ${f(v.building)}`,
  ];
}

/**
 * 구주택 멸실·신축 통산(해석 (5)) 구간 안내 — 엔진 echo를 그대로 풀어 쓴다(값을 새로 계산하지 않는다). 통산이 없으면 빈 배열.
 * 카드·PDF·상세명세서가 같은 줄을 낸다. 문구에 `/`·`÷`를 쓰지 않는다(`FormulaText`가 분수로 치환한다).
 */
export function splitRateHoldingAggregationLines(p: Pick<SplitPartResult, "rateHoldingAggregation">): string[] {
  const agg = p.rateHoldingAggregation;
  if (!agg) return [];
  return [
    `구주택 부수토지 기간 ${agg.priorHouse.from}~${agg.priorHouse.to} (${agg.priorHouse.months}개월${agg.startRule === "input_date" ? " · 입력한 구주택 취득일부터" : " · 토지 법정 기산일부터"})`,
    `신축주택 부수토지 기간 ${agg.newHouse.from}~${agg.newHouse.to} (${agg.newHouse.months}개월)`,
    `세율 판정 보유기간 ${agg.priorHouse.months}개월 + ${agg.newHouse.months}개월 = ${agg.totalMonths}개월 — 멸실일부터 신축 취득일까지의 기간은 제외하고 각 구간의 일수는 버림`,
    `세율 판정용 환산 기산일 ${agg.equivalentBasisDate} — 위 ${agg.totalMonths}개월을 만드는 날짜이며 실제 취득일이 아님`,
  ];
}

/**
 * 상속·증여 파트 가액의 이름 — 토지·건물 공용(파트 방향 중립, D2-3 개명 — 종전 이름은 토지 전용처럼 읽혔다).
 * 입력 화면(`LAND_CAUSE_META.valueLabel` · `BUILDING_CAUSE_META.priceLabel`)과 같은 어휘다(사용자가 입력한 단어가 결과에 그대로 나와야 검증이 된다).
 */
export const SPLIT_CAUSE_VALUE_LABEL = { inheritance: "상속개시일 평가액", gift: "증여 신고가액" } as const;

/** ② 가액의 이름 — 1990.8.30. 전 토지는 개별공시지가가 없어 토지등급으로 환산한다(영 §164④). */
export const SPLIT_SEC164_VALUE_LABEL = "영 §164④ 가액";

/** 건물 파트 ② 가액의 이름 — 2005.4.30. 전 상속·증여 건물은 영 §164⑦로 환산한 주택가격을 건물 몫으로 안분한다(D2-4). */
export const SPLIT_SEC164_BUILDING_VALUE_LABEL = "영 §164⑦ 가액의 건물 몫";

/** 토지 파트 ② 가액의 이름(D1-H) — 1990.8.30.~2005.4.29. 상속·증여 주택 부수토지는 영 §164⑦로 환산한 주택가격을 토지 몫으로 안분한다. */
export const SPLIT_SEC164_HOUSE_LAND_VALUE_LABEL = "영 §164⑦ 가액의 토지 몫";

/** ③ 이름 — 1985.1.1. 전 상속·증여 토지 파트(3자 max · 계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §13). */
export const SPLIT_CONVERTED_VALUE_LABEL = "환산취득가액(영 §176조의2④)";

/** D2 1985.1.1. 전 건물 파트 — ③을 비교하지 않았다는 고지(Q-9 a). 문구에 `/`·`÷`를 쓰지 않는다. */
export const SPLIT_PRE_DEEMED_UNCOMPARED_NOTE =
  "1985.1.1. 전 상속·증여 건물은 환산취득가액과 비교하지 않았습니다(개별주택가격 기준 가액과 양도시 건물 기준시가의 척도가 달라 이 계산에서 지원하지 않음 — 확인 필요)";

/** 비교 규칙별 파트·② 이름·근거 — 엔진 echo `rule`이 단일 키다(호출부가 파트·조문을 하드코딩하지 않는다). */
const SPLIT_ACQ_BASIS_RULE = {
  sec163_9_1: { partLabel: "토지", sec164Label: SPLIT_SEC164_VALUE_LABEL, legalBasis: "소득세법 시행령 §163조 제9항 단서 1호" },
  sec163_9_2: { partLabel: "건물", sec164Label: SPLIT_SEC164_BUILDING_VALUE_LABEL, legalBasis: "소득세법 시행령 §163조 제9항 단서 2호" },
  sec163_9_2_land: { partLabel: "토지", sec164Label: SPLIT_SEC164_HOUSE_LAND_VALUE_LABEL, legalBasis: "소득세법 시행령 §163조 제9항 단서 2호" },
} as const satisfies Record<NonNullable<SplitPartResult["acquisitionBasis"]>["rule"], { partLabel: string; sec164Label: string; legalBasis: string }>;

export interface SplitAcqBasisView {
  /** 「토지」·「건물」 — 비교가 적용된 파트 */
  partLabel: string;
  /** 「소득세법 시행령 §163조 제9항 단서 1호」·「…단서 2호」 */
  legalBasis: string;
  /** 「상속개시일 평가액」·「증여 신고가액」 */
  reportedLabel: string;
  sec164Label: string;
  reported: number;
  sec164: number;
  /** ③ — 1985.1.1. 전 토지 파트만 */
  converted?: number;
  convertedLabel: string;
  adopted: "reported" | "sec164" | "converted";
  /** D2 1985.1.1. 전 건물 — ③ 미비교 고지(있으면 표시) */
  uncomparedNote?: string;
  /** 채택된 쪽 이름 */
  adoptedLabel: string;
  /** 채택된 금액 */
  adoptedValue: number;
}

/**
 * 영 §163⑨ 단서 1호·2호 「평가액 vs 영 §164④ 가액(토지)·영 §164⑦ 가액의 건물 몫(건물) → 많은 금액」 표시 정본(D1-4·D2-4)
 * — 카드·상세명세서·신고서·PDF가 같은 문장을 쓴다. 파트·② 이름·근거는 echo `rule`에서 파생한다.
 * 엔진 echo(`acquisitionBasis`)를 그대로 읽고 값을 새로 계산하지 않는다. echo가 없으면(구 이력·단서 밖) `undefined`.
 * 채택 금액은 echo의 `adopted`가 가리키는 쪽이다 — `max`를 다시 쓰지 않는다(동점 = 평가액은 엔진 규약).
 */
export function splitAcqBasisView(
  p: Pick<SplitPartResult, "acquisitionBasis" | "acquisitionCause">,
): SplitAcqBasisView | undefined {
  const b = p.acquisitionBasis;
  if (!b) return undefined;
  const reportedLabel = p.acquisitionCause === "gift" ? SPLIT_CAUSE_VALUE_LABEL.gift : SPLIT_CAUSE_VALUE_LABEL.inheritance;
  const { partLabel, sec164Label, legalBasis } = SPLIT_ACQ_BASIS_RULE[b.rule];
  const [adoptedLabel, adoptedValue] =
    b.adopted === "reported"
      ? [reportedLabel, b.reported]
      : b.adopted === "sec164"
        ? [sec164Label, b.sec164]
        : [SPLIT_CONVERTED_VALUE_LABEL, b.converted ?? 0];
  return {
    partLabel,
    // ③이 있으면 근거에 §176조의2④를 더한다(①②는 §163⑨ 단서 1호).
    legalBasis: b.converted !== undefined ? `${legalBasis} · 같은 영 §176조의2④` : legalBasis,
    reportedLabel,
    sec164Label,
    reported: b.reported,
    sec164: b.sec164,
    ...(b.converted !== undefined ? { converted: b.converted } : {}),
    convertedLabel: SPLIT_CONVERTED_VALUE_LABEL,
    adopted: b.adopted,
    ...(b.preDeemedUncompared ? { uncomparedNote: SPLIT_PRE_DEEMED_UNCOMPARED_NOTE } : {}),
    adoptedLabel,
    adoptedValue,
  };
}

/**
 * `토지 취득가액 = 많은 금액(상속개시일 평가액 A, 영 §164④ 가액 B) = C` — 숫자 `/`·`÷` 없음(분수 치환 방지). 건물(단서 2호)도 같은 모양.
 * 1985.1.1. 전 토지 파트는 ③을 더한 3자(`…, 환산취득가액(영 §176조의2④) D) = E`), D2 1985 전 건물은 미비교 고지를 붙인다.
 */
export function splitAcqBasisFormula(v: SplitAcqBasisView): string {
  const f = (n: number) => n.toLocaleString("ko-KR"); // PDF 산출근거에도 실린다 — 브라우저 로케일 무관 (RO2612 r2-pdf-robust-01)
  const third = v.converted !== undefined ? `, ${v.convertedLabel} ${f(v.converted)}` : "";
  const note = v.uncomparedNote ? ` — ${v.uncomparedNote}` : "";
  return `${v.partLabel} 취득가액 = 많은 금액(${v.reportedLabel} ${f(v.reported)}, ${v.sec164Label} ${f(v.sec164)}${third}) = ${f(v.adoptedValue)}${note}`;
}

export interface SplitGainPartSummary {
  key: SplitPartKey;
  /** 「토지」·「건물」 */
  label: string;
  /** 원값 — 라벨은 호출부가 `splitAcqModeLabel`로 만든다(어휘 단일). 구 결과에는 `undefined`. */
  mode: SplitAcqMode | undefined;
  transferPrice: number;
  /** 입력·산정된 취득가액(§97②2호 단서 swap이면 차감되지 않는 값) */
  acquisitionPrice: number;
  /** 엔진이 **실제로 차감한** 취득가액 = `swapApplied ? 0 : acquisitionPrice` */
  acquisitionDeducted: number;
  directExpenses: number;
  appraisalDeduction: number;
  swapApplied: boolean;
  gain: number;
  /** 엔진 echo 그대로(D1-3) — 구 결과에는 `undefined` */
  acquisitionCause: SplitPartResult["acquisitionCause"];
  acquisitionDate: string | undefined;
  rateBasisAcquisitionDate: string | undefined;
  rateBasisRule: SplitPartResult["rateBasisRule"];
  appliedRateBasisDate: string | undefined;
  /** 구주택 멸실·신축 통산 echo(해석 (5)) — 통산이 적용된 토지 파트만, 엔진이 파트별 세율 판정을 거친 경우(`partRateBasisApplied`)만(표시 게이트 `splitRebuildShown`). 있으면 `appliedRateBasisDate`는 실제 취득일이 아니라 환산 기산일이다 */
  rateHoldingAggregation: SplitPartResult["rateHoldingAggregation"];
  /** 영 §163⑨ 단서 1호·2호 비교 echo 그대로(D1-4·D2-4) — 비교가 적용된 파트만, 구 결과·단서 밖은 `undefined` */
  acquisitionBasis: SplitPartResult["acquisitionBasis"];
}

export interface SplitGainSummary {
  /** 소유 파트의 양도가 합 */
  transferPrice: number;
  /** 소유 파트의 **차감된** 취득가 합(swap 파트는 0) */
  acquisitionDeducted: number;
  /** 소유 파트의 필요경비 합 = Σ(직접경비 + 개산공제) */
  necessaryExpense: number;
  /** Σ 파트 양도차익 = `양도가 − 취득가 − 필요경비` */
  gain: number;
  /** 소유 파트만 — 토지 → 건물 순서 */
  parts: SplitGainPartSummary[];
  /**
   * 토지·건물 취득원인이 다른가 — 소유 파트 **둘 다** 원인 echo가 있고 서로 다를 때만 `true`.
   * 4뷰가 「취득 원인」·「세율 기산일」 행을 낼지 정하는 **유일한 근거**다(같으면 행을 내지 않아 기존 화면 diff 0).
   */
  mixedCause: boolean;
  /**
   * 「세율 기산일」 행을 낼 수 있는가 = `mixedCause` ∧ 엔진이 파트별 기산일로 세율을 판정했다(`partRateBasisApplied`).
   * 결손·세율 특칙 등으로 자산 단위 세율이 쓰였으면 파트 기산일은 계산에 쓰이지 않았다 — 원인 행만 남긴다.
   */
  rateBasisShown: boolean;
}

/** 소유 파트(`selfOwns`)만 토지 → 건물 순서로. */
function ownedParts(sd: SplitGainResult): Array<[SplitPartKey, SplitPartResult]> {
  const owns = sd.selfOwns ?? "both";
  const out: Array<[SplitPartKey, SplitPartResult]> = [];
  if (owns !== "building_only") out.push(["land", sd.land]);
  if (owns !== "land_only") out.push(["building", sd.building]);
  return out;
}

/**
 * 파트 하나의 **차감된** 취득가액 — §97②2호 단서 swap 파트는 0. 신고서 열별 셀(비소유 파트 포함)이 같은 정의를 읽도록
 * 합계(`summarizeSplitGain`)와 한 곳에서 낸다.
 */
export function splitPartAcquisitionDeducted(p: SplitPartResult): number {
  return p.swapApplied === true ? 0 : p.acquisitionPrice;
}

/** 취득가액·필요경비·양도차익의 **정본 합** — 엔진 문구와 결과뷰가 같은 정의를 쓴다. */
export function summarizeSplitGain(sd: SplitGainResult): SplitGainSummary {
  const parts: SplitGainPartSummary[] = ownedParts(sd).map(([key, p]) => {
    const swapApplied = p.swapApplied === true;
    return {
      key,
      label: PART_LABEL[key],
      mode: p.acqMode,
      transferPrice: p.transferPrice,
      acquisitionPrice: p.acquisitionPrice,
      acquisitionDeducted: splitPartAcquisitionDeducted(p),
      directExpenses: p.directExpenses,
      appraisalDeduction: p.appraisalDeduction,
      swapApplied,
      gain: p.gain,
      acquisitionCause: p.acquisitionCause,
      acquisitionDate: p.acquisitionDate,
      rateBasisAcquisitionDate: p.rateBasisAcquisitionDate,
      rateBasisRule: p.rateBasisRule,
      appliedRateBasisDate: p.appliedRateBasisDate,
      rateHoldingAggregation: sd.partRateBasisApplied === true ? p.rateHoldingAggregation : undefined,
      acquisitionBasis: p.acquisitionBasis,
    };
  });
  const sum = (f: (p: SplitGainPartSummary) => number) => parts.reduce((s, p) => s + f(p), 0);
  const [a, b] = parts;
  const mixedCause =
    parts.length === 2 && !!a.acquisitionCause && !!b.acquisitionCause && a.acquisitionCause !== b.acquisitionCause;
  return {
    mixedCause,
    rateBasisShown: mixedCause && sd.partRateBasisApplied === true,
    transferPrice: sum((p) => p.transferPrice),
    acquisitionDeducted: sum((p) => p.acquisitionDeducted),
    necessaryExpense: sum((p) => p.directExpenses + p.appraisalDeduction),
    gain: sum((p) => p.gain),
    parts,
  };
}

const won = (n: number) => n.toLocaleString("ko-KR"); // 브라우저 로케일 무관 (RO2612 r2-pdf-robust-01)
const joinOrZero = (xs: string[]) => (xs.length ? xs.join(" + ") : "0");

/**
 * 「양도차익 계산」 step 문구 — 파트 합 기준.
 *
 * `양도가(토지 X + 건물 Y) - 취득가(토지 실거래가 A + 건물 환산취득가 B) - 경비(건물 개산공제 C)`
 * 글자 그대로 계산하면 단계 amount가 나온다. 파트 모드가 없거나(구 결과) 항등식이 깨지면 `null` —
 * 호출부가 종전 문구로 후퇴한다(거짓말보다 종전이 낫다).
 */
export function buildSplitGainFormula(sd: SplitGainResult): string | null {
  const s = summarizeSplitGain(sd);
  if (s.parts.length === 0 || s.parts.some((p) => p.mode === undefined)) return null;
  if (s.transferPrice - s.acquisitionDeducted - s.necessaryExpense !== s.gain) return null;

  const transferItems = s.parts.map((p) => `${p.label} ${won(p.transferPrice)}`);
  // §97②2호 단서 swap 파트는 취득가를 차감하지 않는다 — 취득가 항에서 뺀다.
  const acquisitionItems = s.parts
    .filter((p) => !p.swapApplied)
    .map((p) => `${p.label} ${splitAcqModeLabel(p.mode!)} ${won(p.acquisitionPrice)}`);
  // 파트당 한 갈래만 나온다 — 실거래가는 직접경비만, 비실가 비swap은 개산공제만, swap은 직접경비만.
  const expenseItems: string[] = [];
  for (const p of s.parts) {
    if (p.directExpenses > 0) {
      expenseItems.push(
        p.swapApplied
          ? `${p.label} 자본적지출·양도비 ${won(p.directExpenses)} — 환산취득가액·개산공제 대신 적용`
          : `${p.label} 자본적지출·양도비 ${won(p.directExpenses)}`,
      );
    }
    if (p.appraisalDeduction > 0) expenseItems.push(`${p.label} 개산공제 ${won(p.appraisalDeduction)}`);
  }
  return `양도가(${joinOrZero(transferItems)}) - 취득가(${joinOrZero(acquisitionItems)}) - 경비(${joinOrZero(expenseItems)})`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 장기보유특별공제 — 파트별 보유·거주 분해
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 파트 공제액의 보유분·거주분 분해(E-1) — 정수 % 단위로 나눈 뒤 분수로 되돌린다.
 *
 * `holdingOnlyRate`는 거주 0으로 부른 공제율(`calcLongTermRate(y, 0, …)`)이라 보유분만이다.
 * 거주분 율 = 총율 − 보유분 율을 **정수 %로 환산한 뒤** 뺀다(`0.68 − 0.4` 같은 double 뺄셈 금지).
 * 거주분 금액 = `floor(공제액 × 거주% ÷ 총%)`, 보유분 = 공제액 − 거주분(잔액 흡수 — 합 = 공제액).
 */
export function deriveSplitLthdEcho(args: {
  totalRate: number;
  holdingOnlyRate: number;
  deduction: number;
}): Pick<
  SplitPartResult,
  "holdingDeductionRate" | "residenceDeductionRate" | "holdingDeductionAmount" | "residenceDeductionAmount"
> {
  const totalPct = Math.round(args.totalRate * 100);
  const holdPct = Math.min(Math.round(args.holdingOnlyRate * 100), totalPct);
  const resPct = totalPct - holdPct;
  const residenceDeductionAmount = totalPct > 0 && resPct > 0 ? applyRateFraction(args.deduction, resPct, totalPct) : 0;
  return {
    holdingDeductionRate: holdPct / 100,
    residenceDeductionRate: resPct / 100,
    holdingDeductionAmount: args.deduction - residenceDeductionAmount,
    residenceDeductionAmount,
  };
}

export interface SplitLthdDisplayArgs {
  sd: SplitGainResult;
  /** 확정된 장기보유특별공제 총액(§98의2 특칙 재할당 후) */
  longTermHoldingDeduction: number;
  /** 표2(1세대1주택) 대상인가 — 표시 계층이 이미 계산 축과 같은 술어로 판정한 값 */
  isTable2: boolean;
  /** 2009~2020 양도분 표2 단일축(보유 연 8%) */
  singleAxis: boolean;
  /** 실거주 연수 */
  residenceYears: number;
  /** 양도일 — 2028.1.1. 이후는 2028·2029 표로 풀어 쓴다 */
  transferDate: Date;
}

const pct = (rate: number) => Math.round(rate * 100);

/** 표2 거주분 문구 — 거주기간 열은 2년 이상부터라(§95② 표2) 2년 미만은 「N년×4%」로 쓰지 않는다. */
function residenceTerm(residenceYears: number, residencePct: number, eq = "="): string {
  return residenceYears >= LTHD_TABLE2_RESIDENCE_MIN_YEARS
    ? `거주 ${residenceYears}년×4%${eq}${residencePct}%`
    : `거주 ${residenceYears}년(2년 미만 — 거주기간 공제 없음)${eq}${residencePct}%`;
}

/** 2028.1.1. 이후 주택 파트의 표(표1·표2) — 그 전 양도 · §95⑤ 등은 undefined */
function part2028(a: SplitLthdDisplayArgs, years: number, residenceYears: number): LthdRate2028 | undefined {
  const era = lthd2028EraOf(a.transferDate);
  return era ? lthdRateAt({ era, table: a.isTable2 ? "t2" : "t1", holdingYears: years, residenceYears }) : undefined;
}

/** 기본통칙 95-0…1 — 표1(토지 전체 보유기간)·표2(주택 부수토지로서의 보유기간) 후보와 큰 쪽(엔진 echo를 그대로 읽는다). */
function appurtenantCandidates(p: SplitPartResult, ap: NonNullable<SplitPartResult["appurtenantLthd"]>, a: SplitLthdDisplayArgs): string {
  // 2028.1.1. 이후 표1은 보유율·거주율 중 높은 것이라 「보유×2%」로 쓰지 않는다.
  const table1Years = lthd2028EraOf(a.transferDate) ? `${p.holdingYears}년 → ` : `${p.holdingYears}년×2% = `;
  return (
    `기본통칙 95-0…1: 표1(토지 전체 보유 ${table1Years}${pct(ap.table1Rate)}%)과 ` +
    `표2(주택 부수토지로서의 보유 ${ap.houseHoldingYears}년 + 거주 = ${pct(ap.table2Rate)}%) 중 큰 공제율`
  );
}

/** 조특법 §98의2①1호 — 표2 보유기간별 공제율만 쓴 파트 */
function unsold982Reason(p: SplitPartResult): string {
  const { perYearPct, capPct } = p.unsold982Lthd!;
  return `${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}①1호 — 표2 보유 ${p.holdingYears}년×${perYearPct}% = ${pct(p.longTermRate)}%, ${capPct}% 한도`;
}

function partReason(p: SplitPartResult, a: SplitLthdDisplayArgs): string {
  const years = p.holdingYears;
  if (years < 3) return `보유 ${years}년 — 3년 미만은 공제 없음`;
  if (p.longTermRate === 0) return LTHD_EXCLUSION_LABEL.non_business_land_2028; // 3년 이상 분리 파트의 0%는 §95④3호 배제뿐이다
  const total = pct(p.longTermRate);
  if (p.unsold982Lthd) return unsold982Reason(p);
  if (p.appurtenantLthd) return `${appurtenantCandidates(p, p.appurtenantLthd, a)} ${total}%`;
  if (a.singleAxis) return `표2 보유 ${years}년×8% = ${total}%, 80% 한도 — 2020.12.31. 이전 양도분`;
  const residence = p.residenceYears ?? a.residenceYears;
  const x = part2028(a, years, residence);
  if (x) return lthdRateFormula(x, years, residence);
  if (a.isTable2) {
    return `보유 ${years}년×4%=${pct(p.holdingDeductionRate!)}% + ${residenceTerm(p.residenceYears ?? a.residenceYears, pct(p.residenceDeductionRate!))}`;
  }
  return `보유 ${years}년×2% = ${total}%, 30% 한도`;
}

function nbReason(years: number, rate: number): string {
  // 3년 이상인데 0%인 배율 초과분은 2028.1.1. 이후 §95④3호 배제다.
  if (years >= 3 && rate === 0) return LTHD_EXCLUSION_LABEL.non_business_land_2028;
  return `표1 보유 ${years}년×2% = ${pct(rate)}%, 30% 한도`;
}

/**
 * 호출 전 가드 — 아래 중 하나라도 거짓이면 `false`(호출부가 종전 문구로 후퇴).
 *   ① 소유 파트 전부에 분해 echo가 있다(구 결과·장특 배제 경로는 없다)
 *   ② Σ(소유 파트 공제액) + 배율초과분 = 확정 공제 총액 — §98의2 특칙 재할당 등 총액이 달라진 경우를 거른다
 *   ③ Σ 분해(보유분 + 거주분) + 배율초과분 = 총액
 */
function guardOk(a: Pick<SplitLthdDisplayArgs, "sd" | "longTermHoldingDeduction">): boolean {
  const owned = ownedParts(a.sd);
  if (owned.length === 0) return false;
  let partSum = 0;
  let echoSum = 0;
  for (const [, p] of owned) {
    if (
      p.holdingDeductionRate === undefined ||
      p.residenceDeductionRate === undefined ||
      p.holdingDeductionAmount === undefined ||
      p.residenceDeductionAmount === undefined
    ) {
      return false;
    }
    partSum += p.longTermDeduction;
    echoSum += p.holdingDeductionAmount + p.residenceDeductionAmount;
  }
  const nbDed = a.sd.nonBusinessLandPart?.longTermDeduction ?? 0;
  return partSum + nbDed === a.longTermHoldingDeduction && echoSum + nbDed === a.longTermHoldingDeduction;
}

/**
 * 파트 하나의 장특 산식(「= 공제액」까지) — 조특법 §97의3·§97의4를 적용한 파트는 두 항(임대기간 분·그 밖) 또는 가산율로 푼다.
 * 단건 step·다건 명세서 자산 행이 함께 쓴다(혼합율 하나로 적으면 산식이 공제액을 만들지 못한다).
 */
export function splitPartLthdExpr(p: Pick<SplitPartResult, "gain" | "taxableGainAfterProration" | "longTermRate" | "longTermDeduction" | "rental97Lthd" | "nblExcludedGain">): string {
  const whole = Math.max(p.taxableGainAfterProration ?? p.gain, 0);
  const base = whole - (p.nblExcludedGain ?? 0); // §95④3호 — 비사업용 몫은 공제 대상이 아니다
  const baseText = p.nblExcludedGain ? `(${won(whole)} − 비사업용분 ${won(p.nblExcludedGain)})` : won(base);
  const r = p.rental97Lthd;
  if (r?.kind === "special") {
    const special = applyFairMarketRatio(r.rentalGain, r.rate);
    const rest = applyFairMarketRatio(r.nonRentalGain, p.longTermRate);
    const remainder = p.longTermDeduction - special - rest; // 같은 공제율 파트끼리 절사 잔액을 뒤 파트가 받는다(`lthd-same-piece.ts`)
    return (
      `(임대기간 분 양도차익 ${won(r.rentalGain)} × ${pct(r.rate)}%` +
      (r.nonRentalGain > 0 ? ` + 그 밖의 양도차익 ${won(r.nonRentalGain)} × ${pct(p.longTermRate)}%` : "") +
      (remainder > 0 ? ` + 절사 잔액 ${won(remainder)}` : "") +
      `) = ${won(p.longTermDeduction)}`
    );
  }
  const ratePct = pct(p.longTermRate) + (r?.kind === "additional" ? pct(r.rate) : 0);
  return `${baseText} × ${ratePct}%${lthdRemainderText(base, ratePct, p.longTermDeduction)} = ${won(p.longTermDeduction)}`;
}

/** 「장특공제율」 칸 — 임대 특례를 적용한 파트는 율이 하나가 아니다. */
export function splitPartLthdRateText(p: Pick<SplitPartResult, "longTermRate" | "rental97Lthd">): string {
  const r = p.rental97Lthd;
  if (r?.kind === "special") return `임대분 ${pct(r.rate)}%` + (r.nonRentalGain > 0 ? ` · 그 밖 ${pct(p.longTermRate)}%` : "");
  return `${pct(p.longTermRate) + (r?.kind === "additional" ? pct(r.rate) : 0)}%`;
}

/** 임대 특례를 적용한 파트의 공제율 근거 꼬리 — 없으면 일반 근거 그대로다. */
function rental97Reason(p: SplitPartResult, base: string): string {
  const r = p.rental97Lthd;
  if (r?.kind === "special") {
    return `${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례` + (r.nonRentalGain > 0 ? ` — 그 밖의 양도차익의 일반 공제율: ${base}` : "");
  }
  return r?.kind === "additional" ? `${base} + ${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_4} 추가공제율 ${pct(r.rate)}%` : base;
}

/**
 * 「장기보유특별공제」 step 문구 — 파트별 `과세 양도차익 × 공제율 = 공제액`의 합.
 * 종전의 `× 0%`·건물 보유연수 하나(`보유기간 N년 M개월`) 꼬리는 쓰지 않는다. 가드 실패 시 `null`.
 */
export function buildSplitLthdFormula(a: SplitLthdDisplayArgs): string | null {
  if (!guardOk(a)) return null;
  const items = ownedParts(a.sd).map(([key, p]) => {
    return `${PART_LABEL[key]}분 ${splitPartLthdExpr(p)} (${rental97Reason(p, partReason(p, a))})`;
  });
  const nb = a.sd.nonBusinessLandPart;
  if (nb) {
    items.push(
      `배율초과 부수토지분 ${won(Math.max(nb.taxableGainAfterProration ?? nb.gain, 0))} × ${pct(nb.longTermRate)}% = ${won(nb.longTermDeduction)} (${nbReason(nb.holdingYears, nb.longTermRate)})`,
    );
  }
  return items.join(" + ");
}

/**
 * 분리 자산의 **보유 기간분·거주 기간분 장특 합계** — 소유 파트의 엔진 echo 합(+ 배율초과 부수토지분은 보유분).
 *
 * 합산 상세명세서 자산별·합계 행이 이 값을 읽는다 — 종전에는 공제 총액을 폼값(거주 개월)으로 다시 안분(`splitLtDeduction`)해
 * 신고서·단건 step 문구와 다른 숫자를 냈다. `holdingAmount + residenceAmount = longTermHoldingDeduction`이 성립할 때만 값을 낸다
 * (구 이력·장특 배제 경로는 echo가 없고, §98의2 특칙 재할당 등으로 총액이 달라진 경우도 거른다) — 아니면 `null`(호출부가 종전 재안분).
 */
export function sumSplitLthdAmounts(
  sd: SplitGainResult,
  longTermHoldingDeduction: number,
): { holdingAmount: number; residenceAmount: number } | null {
  if (!guardOk({ sd, longTermHoldingDeduction })) return null;
  let holdingAmount = 0;
  let residenceAmount = 0;
  for (const [, p] of ownedParts(sd)) {
    holdingAmount += p.holdingDeductionAmount!;
    residenceAmount += p.residenceDeductionAmount!;
  }
  holdingAmount += sd.nonBusinessLandPart?.longTermDeduction ?? 0;
  return { holdingAmount, residenceAmount };
}

export interface SplitLthdSubFormula {
  formula: string;
  amount: number;
}

/**
 * 표2 「보유 기간분 장특」·「거주 기간분 장특」 sub-step — **Σ 파트별 분해**.
 * 배율초과 부수토지분(표1 보유)은 보유분에 들어간다 — 합 = 총 공제액 불변식을 지킨다. 가드 실패 시 `null`.
 */
export function buildSplitLthdSubFormulas(
  a: SplitLthdDisplayArgs,
): { holding: SplitLthdSubFormula; residence: SplitLthdSubFormula } | null {
  if (!guardOk(a)) return null;
  const owned = ownedParts(a.sd);
  const residenceText = (p: SplitPartResult): string => {
    const years = p.residenceYears ?? a.residenceYears;
    const x = part2028(a, p.holdingYears, years);
    return x
      ? lthdColumnDesc(x, "residence", lthdResidenceTerm(x, p.holdingYears, years))
      : residenceTerm(years, pct(p.residenceDeductionRate!), " = ");
  };
  const holdItems: string[] = [];
  const resItems: string[] = [];
  let holdAmount = 0;
  let resAmount = 0;
  for (const [key, p] of owned) {
    const label = `${PART_LABEL[key]}분`;
    const hold = p.holdingDeductionAmount!;
    const res = p.residenceDeductionAmount!;
    holdAmount += hold;
    resAmount += res;
    const ap = p.appurtenantLthd;
    const r97 = p.rental97Lthd?.kind === "special" ? p.rental97Lthd : undefined;
    if (r97) {
      // §97의3 특례율은 거주기간별 공제율이 아니다 — 임대기간 분은 전부 보유분, 거주분은 그 밖의 양도차익 몫만(엔진 `splitLthdEchoWithRental97`).
      const law = TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3;
      holdItems.push(`${label} ${won(hold)} (임대기간 분 ${won(r97.rentalGain)} × ${pct(r97.rate)}% — ${law} 특례` +
        (r97.nonRentalGain > 0 ? `, 그 밖의 양도차익 ${won(r97.nonRentalGain)}은 보유기간 공제율 ${pct(p.holdingDeductionRate!)}%)` : ")"));
      resItems.push(`${label} ${won(res)} (` +
        (r97.nonRentalGain > 0 ? `그 밖의 양도차익만 — 거주기간 공제율 ${pct(p.residenceDeductionRate!)}%)` : `${law} 특례 공제율만 적용)`));
    } else if (p.holdingYears < 3) {
      const why = `보유 ${p.holdingYears}년 — 3년 미만은 공제 없음`;
      holdItems.push(`${label} ${won(hold)} (${why})`);
      resItems.push(`${label} ${won(res)} (${why})`);
    } else if (p.unsold982Lthd) {
      holdItems.push(`${label} ${won(hold)} (${unsold982Reason(p)})`);
      resItems.push(`${label} ${won(res)} (${TRANSFER_REDUCTION_ARTICLE.UNSOLD_98_2}①1호 — 보유기간별 공제율만 적용)`);
    } else if (ap) {
      // 통칙 95-0…1 — 표1이 이기면 전부 보유분(거주분 없음), 표2가 이기면 보유분은 **건물 보유연수** 기준이다.
      holdItems.push(
        `${label} ${won(hold)} (${appurtenantCandidates(p, ap, a)} — ` +
          `${ap.table1Applied ? `표1 ${pct(ap.table1Rate)}% 적용` : `표2 보유 ${ap.houseHoldingYears}년 = ${pct(p.holdingDeductionRate!)}% 적용`})`,
      );
      resItems.push(
        `${label} ${won(res)} (${ap.table1Applied ? (res > 0 ? "표1 적용 — 거주기간별 공제율" : "표1 적용 — 거주기간 공제 없음") : residenceText(p)})`,
      );
    } else if (a.singleAxis) {
      holdItems.push(`${label} ${won(hold)} (${partReason(p, a)})`);
      resItems.push(`${label} ${won(res)} (2020.12.31. 이전 양도분 표2는 거주기간별 공제율이 없음)`);
    } else {
      const x = part2028(a, p.holdingYears, p.residenceYears ?? a.residenceYears);
      holdItems.push(`${label} ${won(hold)} (${x ? lthdColumnDesc(x, "holding", lthdHoldingTerm(x, p.holdingYears)) : `보유 ${p.holdingYears}년×4% = ${pct(p.holdingDeductionRate!)}%`})`);
      resItems.push(`${label} ${won(res)} (${residenceText(p)})`);
    }
  }
  const nb = a.sd.nonBusinessLandPart;
  if (nb) {
    holdAmount += nb.longTermDeduction;
    holdItems.push(`배율초과 부수토지분 ${won(nb.longTermDeduction)} (${nbReason(nb.holdingYears, nb.longTermRate)})`);
  }
  return {
    holding: { formula: holdItems.join(" + "), amount: holdAmount },
    residence: { formula: resItems.join(" + "), amount: resAmount },
  };
}
