/**
 * filing-form-9-data — 별지 제9호서식(앞쪽) 데이터 어댑터 (Option A · 엔진 변경 0)
 *
 * 단일 진실 게이트웨이: `InheritanceTaxResult` + `buildSummaryTable`(이미지2 조립) 만 읽어
 * 양식 칸별 값(values)·계산 표 행(FilingFormRow[])·식별정보 도출(신고인·신고기한)을 산출.
 * 화면(`FilingForm9CoverSection`)·PDF가 이 함수 결과만 소비 → 재계산 0, dual-truth 0.
 *
 * 칸 번호는 별지 제9호서식 2026.3.20. 개정본(계획서 inheritance-filing-form-9-2026-renumber.plan.md).
 * V-2 해소(엔진 inheritance-tax.ts STEP 12):
 *   finalTax = computedTax + 세대생략가산 − corporateExemption − totalTaxCredit = ㉕ − ㉘
 *   → ㉘ = totalTaxCredit + corporateExemption. 영리법인 **사전증여분**(§28 증여세액공제)은 배부표 ⑩c → ㉚ §28.
 *   영리법인 **유증분** 면제(⑩d)는 증여세액공제가 아니므로 ㉟ 그 밖의 공제에 둔다 — ㊲ 산식(㉕ + ㉖ − ㉗ − ㉘ + ㊱)에서
 *   면제세액이 빠질 수 있는 칸은 ㉘ 안의 ㉟뿐이다(V-4, 계획서 inheritance-corporate-bequest-exemption.plan.md §14).
 * 영리법인 면제 블록: 「유증 등 재산가액」·「면제세액」은 번호 없는 줄, ㊱ = 면제분 납부세액(합계액) = Σ 부표 5 ⑪.
 *   ㊶ = ㊲ − ㊳ + ㊴ + ㊵.
 *
 * Plan: docs/00-pm/inheritance-filing-form-9-replica.plan.md §2
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md §3
 */

import { format, parseISO } from "@/lib/tax-engine/utc-date";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import type {
  FilingFormRow,
  Heir,
  HeirRelation,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildSummaryTable, sortHeirs } from "@/lib/calc/heir-allocation-summary";
import { FF9_CALC_LABELS, FF9_LAW_REFS } from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";
import type { AddressValue } from "@/components/ui/address-search";

/** ⑤ 피상속인과의 관계 라벨 (이미지1 child="자" 표기 우선). labelOf(name 우선)는 부적합. */
export const HEIR_RELATION_TO_DECLARANT_LABEL: Record<HeirRelation, string> = {
  spouse: "배우자",
  child: "자",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
  other: "기타",
  legatee: "수유자",
  corporate: "영리법인",
};

export interface FilingForm9Data {
  /** 박스번호("⑱")→금액. anchor bNN = values["box"]. rows는 이로부터 빌드 */
  values: Record<string, number>;
  /** 계산 표 좌측(⑱~㉟) · 우측(영리법인 면제~㊺) — 공용 BesshiColumn 소비 */
  leftRows: FilingFormRow[];
  rightRows: FilingFormRow[];
  /** 신고인 도출 (대표상속인 = sortHeirs[0]) */
  declarant: { name: string; relationLabel: string; residentNumber: string } | null;
  /** ⑧ 피상속인 성명 (Step1 입력, 미입력 "") */
  decedentName: string;
  /** ⑨ 피상속인 주민등록번호 (Step1 입력, 미입력 "") */
  decedentResidentNumber: string;
  /** ⑪ 피상속인 주소 (도로명+상세, 미입력 "") */
  decedentAddressText: string;
  /** ⑬ 상속개시일 YYYY-MM-DD (없으면 "") */
  deathDate: string;
  /** ⑫ 상속원인 기본 사망 */
  inheritanceCause: "death";
  /** ㊺ 신고기한 (말일+6개월, 상증법 §67①) — deathDate 없으면 "" */
  filingDueDate: string;
  /** ㊹ 분납기한 (신고기한+2개월, 상증법 §70②) */
  installmentDueDate: string;
  /** C-4 영리법인 유증 면제 발동 여부 */
  hasCorporateExemption: boolean;
  /** 영리법인 유증등 재산가액 (C-4) — 유증분 면제가 있는 영리법인의 배분액 합 */
  corporateBequestValue?: number;
}

/** 금액 행 — 0이면 "—"(dash), 그 외 금액 표시 */
function amtRow(
  num: string,
  amount: number,
  column: "left" | "right",
  opts?: { forceAmount?: boolean; lawRef?: string },
): FilingFormRow {
  return {
    number: num,
    label: FF9_CALC_LABELS[num] ?? num,
    amount,
    display: opts?.forceAmount || amount > 0 ? "amount" : "dash",
    lawRef: opts?.lawRef ?? FF9_LAW_REFS[num],
    column,
  };
}

function headerRow(label: string, column: "left" | "right"): FilingFormRow {
  return { number: "", label, amount: 0, display: "header", column };
}

/**
 * 별지 제9호서식 데이터 조립 — 엔진 result + buildSummaryTable 합계열만 읽음.
 */
/**
 * 피상속인 주소 → 별지9호 ⑪칸 표시 문자열.
 * 도로명+상세주소 우선. 도로명 없으면 지번 fallback.
 */
export function buildDecedentAddressText(addr?: AddressValue): string {
  if (!addr) return "";
  const road = addr.road?.trim() ?? "";
  const detail = addr.detail?.trim() ?? "";
  const jibun = addr.jibun?.trim() ?? "";
  if (road) return [road, detail].filter(Boolean).join(" ");
  if (jibun) return [jibun, detail].filter(Boolean).join(" ");
  return detail;
}

/**
 * 별지 9호 ㊱ 면제분 납부세액(합계액) = Σ 부표 5 ⑪ — **유증분 면제가 있는 영리법인만**
 * (서식 작성방법: 「유증 등」 재산가액·면제세액 기준. 사전증여 전용 영리법인은 제외 — 계획서 §10).
 * 신고서 ㊶과 결과 카드 「납부할 세액 (별지9호 ㊶)」이 같은 값을 쓰도록 단일 소스로 둔다(IG-082).
 */
export function bequestCorporateExemptedPayable(result: InheritanceTaxResult): number {
  const perHeir = result.heirAllocationResult?.perHeir ?? {};
  return (result.corporateExemption?.perCorporateBreakdown ?? [])
    .filter((d) => (perHeir[d.corporateId]?.corporateBequestExemption ?? 0) > 0)
    .reduce((s, d) => s + d.shareholderPayments.reduce((t, x) => t + x.paymentAmount, 0), 0);
}

export function buildFilingForm9Data(
  result: InheritanceTaxResult,
  heirs: Heir[],
  deathDateInput?: string,
  decedentName?: string,
  decedentResidentNumber?: string,
  /** ㊹ 분납액 (§70②) — 미입력 시 0 (display dash) */
  splitPaymentAmount?: number,
  /** ㊸ 물납액 (§73) — min(희망액, 허용한도). 미입력 시 0 (display dash) */
  paymentInKindAmount?: number,
  /** ⑪ 피상속인 주소 (Vworld AddressValue) — 선택 입력 */
  decedentAddress?: AddressValue,
): FilingForm9Data {
  const summary = buildSummaryTable(result, heirs);
  const rowTotal = (rowId: string): number =>
    summary.rows.find((r) => r.rowId === rowId)?.total ?? 0;

  // ── 좌측 계산값 (result 직접) — 2026.3.20. 개정 번호 ──
  const b18 = result.taxableEstateValue;
  const b19 = result.totalDeduction;
  const b20 = result.appraisalFeeDeduction ?? 0; // ⑳ 감정평가수수료 (§25①2호·시행령 §20의3)
  const b21 = result.taxBase;
  const b22Rate = result.computedTaxAppliedRate ?? 0; // 0.5
  const b23 = result.computedTax;
  const b24 = result.generationSkipSurcharge;
  const b25 = b23 + b24;
  // ㉚ §28 = ⑩c(영리법인 사전증여분 §28) + ⑫c(상속인분)
  const b30 = rowTotal("row-10c-corpCredit") + rowTotal("row-12c-credit");
  const b29 = b30; // ㉙ 소계 = ㉚ + ㉛(0)
  // ㉜ §29 외국납부·㉝ §30 단기재상속은 상속인별 배부표에 행이 없어(전체 1건) creditDetail 직접 참조 (M-49)
  const b32 = result.creditDetail.foreignTaxCredit;
  const b33 = result.creditDetail.shortTermReinheritCredit;
  const b34 = rowTotal("row-14-filingCredit"); // ㉞ §69 = ⑭
  // ㉟ 그 밖의 공제 = 영리법인 유증분 §3의2② 면제(⑩d) — ㊲ 산식상 면제세액이 빠지는 유일한 칸(V-4)
  const b35 = rowTotal("row-10d-corpBequest");
  const b28 = b29 + b32 + b33 + b34 + b35; // ㉘ 계 = ㉙ + ㉜ + ㉝ + ㉞ + ㉟

  // 영리법인 면제 블록 — 유증분이 있는 영리법인만 (작성방법 14: 「영리법인이 유증받은 재산의 가액」)
  const bequestCorpRows = Object.entries(result.heirAllocationResult?.perHeir ?? {}).filter(
    ([, p]) => (p.corporateBequestExemption ?? 0) > 0,
  );
  const bequestValue = bequestCorpRows.reduce(
    (s, [, p]) => s + p.directEstateAmount + p.presumedAmount,
    0,
  );

  // ── 우측 ──
  // ㊱ 면제분 납부세액(합계액) = Σ 부표 5 ⑪ (유증 영리법인의 상속인 등 주주 지분상당액)
  const b36 = bequestCorporateExemptedPayable(result);
  // ㉗ §74 징수유예세액 — 납부세액에서 차감(결정세액 finalTax는 불변, 재결례 940708)
  const b27 = result.culturalHeritageDeferredTax ?? 0;
  // ㊲ 공제·면제 후 납부할 세액 = ㉕ + ㉖ − ㉗ − ㉘ + ㊱ (finalTax = ㉕ − ㉘).
  //    🔑 0 하한은 ㊱·가산세 가산 **전**에 건다 — 징수유예(산출세액 기준) > 결정세액이어도
  //       면제분 납부세액·가산세는 그대로 납부해야 하므로 하한이 그것을 삼키면 안 된다.
  const b37 = Math.max(0, result.finalTax - b27) + b36;
  // ㊳ 가업상속 납부유예 세액(§72의2) — 엔진 미지원(입력 없음) → 0 · dash
  const b38 = 0;
  // ㊴ 신고불성실가산세 (「국세기본법」 §47의2·§47의3) — 🔴 G-07 B1. 신고 **단위** 1회(상속인별 안분 아님).
  const b39 = result.underreportPenalty ?? 0;
  // ㊵ 납부지연가산세 (「국세기본법」 §47의4) — 🔴 G-07 B3. ㊴와 같이 신고 단위 1회.
  const b40 = result.latePaymentPenalty ?? 0;
  // ㊶ 납부할 세액(합계액) = ㊲ − ㊳ + ㊴ + ㊵
  const b41 = b37 - b38 + b39 + b40;

  const values: Record<string, number> = {
    "⑱": b18, "⑲": b19, "⑳": b20, "㉑": b21, "㉒": b22Rate,
    "㉓": b23, "㉔": b24, "㉕": b25, "㉖": 0, "㉗": b27,
    "㉘": b28, "㉙": b29, "㉚": b30, "㉛": 0, "㉜": b32, "㉝": b33, "㉞": b34, "㉟": b35,
    "㊱": b36, "㊲": b37, "㊳": b38, "㊴": b39, "㊵": b40, "㊶": b41,
  };

  // ── 좌측 행 ──
  const rateLabel = `${Math.round(b22Rate * 1000) / 10}%`; // 0.5 → "50%"
  const leftRows: FilingFormRow[] = [
    amtRow("⑱", b18, "left", { forceAmount: true }),
    amtRow("⑲", b19, "left", { forceAmount: true }),
    amtRow("⑳", b20, "left"),
    amtRow("㉑", b21, "left", { forceAmount: true }),
    {
      number: "㉒",
      label: FF9_CALC_LABELS["㉒"],
      amount: 0,
      display: "rate",
      formula: rateLabel,
      column: "left",
    },
    amtRow("㉓", b23, "left", { forceAmount: true }),
    amtRow("㉔", b24, "left", { lawRef: FF9_LAW_REFS["㉔"] }),
    amtRow("㉕", b25, "left", { forceAmount: true }),
    amtRow("㉖", 0, "left"),
    amtRow("㉗", b27, "left"),
    amtRow("㉘", b28, "left", { forceAmount: true }),
    amtRow("㉙", b29, "left"),
    amtRow("㉚", b30, "left"),
    amtRow("㉛", 0, "left"),
    amtRow("㉜", b32, "left"),
    amtRow("㉝", b33, "left"),
    amtRow("㉞", b34, "left"),
    amtRow("㉟", b35, "left"),
  ];

  // ── 우측 행 ──
  const dueDates = deriveDueDates(deathDateInput, result.decedentType);
  const rightRows: FilingFormRow[] = [
    headerRow(FF9_CALC_LABELS.corporateExemptionTitle, "right"),
    {
      number: "",
      label: FF9_CALC_LABELS.bequestValue,
      amount: bequestValue,
      display: bequestValue > 0 ? "amount" : "dash",
      column: "right",
    },
    {
      number: "",
      label: FF9_CALC_LABELS.exemptionAmount,
      amount: b35,
      display: b35 > 0 ? "amount" : "dash",
      column: "right",
    },
    amtRow("㊱", b36, "right", { lawRef: FF9_LAW_REFS["㊱"] }),
    amtRow("㊲", b37, "right", { forceAmount: true }),
    amtRow("㊳", b38, "right", { lawRef: FF9_LAW_REFS["㊳"] }),
    amtRow("㊴", b39, "right"),
    amtRow("㊵", b40, "right"),
    amtRow("㊶", b41, "right", { forceAmount: true }),
    headerRow(FF9_CALC_LABELS.paymentMethodTitle, "right"),
    amtRow("㊷", 0, "right"),
    amtRow("㊸", paymentInKindAmount ?? 0, "right"),
    {
      number: "㊹",
      label: FF9_CALC_LABELS["㊹"],
      amount: splitPaymentAmount ?? 0,
      display: splitPaymentAmount && splitPaymentAmount > 0 ? "amount" : "dash",
      formula: dueDates.installmentDueDate ? `분납기한 ${dueDates.installmentDueDate}` : undefined,
      column: "right",
    },
    {
      number: "㊺",
      label: FF9_CALC_LABELS["㊺"],
      amount: 0,
      display: "dash",
      formula: dueDates.filingDueDate ? `신고기한 ${dueDates.filingDueDate}` : undefined,
      column: "right",
    },
  ];

  // ── 신고인 도출 ──
  const sorted = sortHeirs(heirs);
  const head = sorted[0];
  const declarant = head
    ? {
        name: head.name?.trim() ?? "",
        relationLabel: HEIR_RELATION_TO_DECLARANT_LABEL[head.relation] ?? "",
        residentNumber: head.residentNumber?.trim() ?? "",
      }
    : null;

  return {
    values,
    leftRows,
    rightRows,
    declarant,
    decedentName: decedentName?.trim() ?? "",
    decedentResidentNumber: decedentResidentNumber?.trim() ?? "",
    decedentAddressText: buildDecedentAddressText(decedentAddress),
    deathDate: deathDateInput ? toIsoDate(deathDateInput) : "",
    inheritanceCause: "death",
    filingDueDate: dueDates.filingDueDate,
    installmentDueDate: dueDates.installmentDueDate,
    hasCorporateExemption: (result.corporateExemption?.amount ?? 0) > 0,
    corporateBequestValue: bequestValue,
  };
}

/**
 * 상속개시일 → 신고기한(§67①)·분납기한(§70②) 도출.
 *
 * §67①: "상속개시일이 속하는 달의 말일부터 6개월 이내"
 * 국세기본법 §4 → 민법 준용.
 *
 * 산식: endOfMonth(사망일) → addMonths(+6, 비거주자 +9) → 해당 월 말일 없으면 date-fns 자동 보정.
 * 세무행정 실무 표준 (예: 3/15 사망 → 3/31 기산 → 9/30 신고기한).
 *
 * 민법 §160②·③ 엄격 해석("기산일에 해당한 날의 전일")과는 edge에서 하루 차이가 있을 수 있으나,
 * 국세청 실무 및 기존 anchor(FB-07~09)와 일치하므로 현행 유지.
 * §67④ 피상속인·상속인 외국주소 시 9개월 — 공용 헬퍼가 decedentType으로 분기 (M-17).
 */
function deriveDueDates(
  deathDate?: string,
  decedentType?: "resident" | "non_resident",
): {
  filingDueDate: string;
  installmentDueDate: string;
} {
  const d = getInheritanceFilingDueDates(deathDate, decedentType);
  return { filingDueDate: d.filing, installmentDueDate: d.installment };
}

function toIsoDate(d: string): string {
  const parsed = parseISO(d);
  return isNaN(parsed.getTime()) ? d : format(parsed, "yyyy-MM-dd");
}
