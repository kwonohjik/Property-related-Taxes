/**
 * filing-form-9-data — 별지 제9호서식(앞쪽) 데이터 어댑터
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

import { eraBasisNote } from "@/lib/tax-engine/inheritance-gift-penalty-era";
import { format, parseISO } from "@/lib/tax-engine/utc-date";
import { bequestExemptedPayableTotal } from "@/lib/tax-engine/inheritance-corporate-exemption";
import { isInheritanceTaxPayer } from "@/lib/tax-engine/inheritance-gift-common";
import { netTaxAfterCulturalDeferral } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { culturalContributionDeductionNote } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { culturalCorporateExclusionNote } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { belowTaxBaseMinimumNote } from "@/lib/tax-engine/tax-base-minimum";
import { INH } from "@/lib/tax-engine/legal-codes";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceNineMonthReason } from "@/lib/calc/inheritance-gift-filing-deadline";
import type { InheritanceFilingAddress } from "@/lib/tax-engine/inheritance-gift-filing-era";
import type {
  FilingFormRow,
  Heir,
  HeirRelation,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildSummaryTable, sortHeirs } from "@/lib/calc/heir-allocation-summary";
import { FF9_CALC_LABELS } from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";
import { FF9_NO_DECLARANT_NOTE } from "@/components/calc/inheritance/filing-form-9/filing-form-9-constants";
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
  /** 신고인 = 상속세 납부의무가 있고 받은 몫이 있는 첫 사람(sortHeirs 순). 없으면 영리법인 면제분을 내는 주주 상속인. 그도 없으면 null */
  declarant: { name: string; relationLabel: string; residentNumber: string } | null;
  /** ①②⑤를 비운 이유 — 서식 밖 「신고서 항목 주석」. 신고인이 있으면 undefined */
  declarantNote?: string;
  /** 머리의 신고 구분 — 정기신고·기한후신고만(엔진 echo). 그 밖은 undefined */
  filingReportKind?: InheritanceTaxResult["filingReportKind"];
  /** ⑩ 거주구분(엔진 echo). 옛 이력은 undefined */
  decedentType?: InheritanceTaxResult["decedentType"];
  /** ⑦ 외국에 주소를 둔 상속인 「있음」 — false는 「없음」이 아니라 표시하지 않음(1단계 토글을 켜지 않았다) */
  foreignAddressHeir: boolean;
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
  /** ㊺ 신고기한 (말일+6개월, 상증법 §67① · 9개월 §67④) — deathDate 없으면 "". 서명란에는 찍지 않는다 */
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
  opts?: { forceAmount?: boolean },
): FilingFormRow {
  return {
    number: num,
    label: FF9_CALC_LABELS[num] ?? num,
    amount,
    display: opts?.forceAmount || amount > 0 ? "amount" : "dash",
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
  return bequestExemptedPayableTotal(result.corporateExemption, result.heirAllocationResult?.perHeir);
}

/**
 * 별지 9호 ㊶ 납부할 세액(합계액) = max(0, 결정세액 − ㉗ 징수유예) + ㊱ 면제분 납부세액 − ㊳(0) + ㊴ + ㊵.
 * 신고서·화면 과세 요약·PDF 과세 요약이 같은 값을 쓰도록 단일 소스로 둔다(RO2612 view-inheritance-01).
 */
export function inheritanceForm9TotalPayable(result: InheritanceTaxResult): number {
  return (
    netTaxAfterCulturalDeferral(result.finalTax, result.culturalHeritageDeferredTax) +
    bequestCorporateExemptedPayable(result) +
    (result.underreportPenalty ?? 0) +
    (result.latePaymentPenalty ?? 0)
  );
}

/**
 * §25② 과세최저한 안내 — 과세표준이 최저한 미만이라 0으로 둔 경우만(엔진 echo `belowTaxBaseMinimum`).
 * 별지9호 ㉑ 「신고서 항목 주석」·화면 과세 요약·PDF 계산 내역이 같은 문구를 쓰도록 단일 소스로 둔다.
 */
export function inheritanceTaxBaseMinimumNote(result: InheritanceTaxResult): string | undefined {
  const b = result.belowTaxBaseMinimum;
  return b ? `${INH.TAX_BASE_MINIMUM} 과세최저한 ${belowTaxBaseMinimumNote(b.rawTaxBase, b.minimum)}` : undefined;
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
  /** ㊸ 신고서 항목 주석 — 비상장주식 한도(상증령 §73④)가 금액을 정했을 때 (`inheritancePaymentInKindFiling`) */
  paymentInKindNote?: string,
  /** ㊷ 연부연납 신청세액 = 신고기한 납부분을 뺀 허가 총세액 (`inheritanceInstallmentFilingAmount`) */
  installmentFilingAmount?: number,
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
  // ㉚ §28 = ⑩c(영리법인 사전증여분 §28) + ⑫c(상속인분) − ⑫c 중 조특법 특례분(㉛에 따로 적는다 — 이중 계상 방지)
  //   ⑫c는 일반 §28 공제 + 특례 증여세(§28② 후단 한도 없음)를 합한 값이다.
  const specialInTwelveC = Object.values(result.heirAllocationResult?.perHeir ?? {}).reduce(
    (sum, p) => (p.isTaxPayer === false ? sum : sum + (p.priorGiftSpecialCredit ?? 0)),
    0,
  );
  //   상속인별 배부표가 없는 구성(수유자·비영리법인만 등)은 합계열이 비므로 엔진이 공제한 값을 직접 읽는다.
  const b30 = result.heirAllocationResult
    ? rowTotal("row-10c-corpCredit") + rowTotal("row-12c-credit") - specialInTwelveC
    : result.creditDetail.giftTaxCredit + (result.corporateExemption?.priorGiftCreditAmount ?? 0);
  // ㉛ 조특법 §30의5·§30의6 특례 증여세액공제 — 엔진이 상속세 산출세액에서 직접 공제한 값(작성방법 13: 구분하여 각각)
  const b31 = result.creditDetail.specialTreatmentCredit ?? 0;
  const b29 = b30 + b31; // ㉙ 소계 = ㉚ + ㉛
  // ㉜ §29 외국납부·㉝ §30 단기재상속은 별지 제9호서식에 상속인별 칸이 없어(전체 1건) creditDetail 직접 참조 (M-49).
  //    상속인별 배부표에는 납부비율 안분 행(row-other-credit-alloc)이 있지만 이 칸의 값은 안분 전 합계다.
  const b32 = result.creditDetail.foreignTaxCredit;
  const b33 = result.creditDetail.shortTermReinheritCredit;
  // ㉞ §69 신고세액공제 — 엔진이 결정세액에서 뺀 값(creditDetail) = 총액 × 율 원 미만 반올림(교재 책 1867).
  //    배부표 ⑭는 같은 총액을 상속인별로 1원 단위 배분한 값이라, 두 기준(Σ⑬ = 요약 §69 기준)이 같으면 Σ⑭ = ㉞이다
  //    (inheritance-summary-reconcile). 다르면 요약 값을 유지한다(RO2612 pdf-besshi-inheritance-02).
  const b34 = result.creditDetail.filingCredit;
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
  const contributionDeducted = result.culturalHeritageDeferralDetail?.contributionDeductedValue;
  const corporateExcluded = result.culturalHeritageDeferralDetail?.corporateExcludedValue;
  const culturalNote = [
    contributionDeducted ? culturalContributionDeductionNote(contributionDeducted) : "",
    corporateExcluded ? culturalCorporateExclusionNote(corporateExcluded) : "",
  ]
    .filter(Boolean)
    .join(" ");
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
  // 납부방법 — ㊷ 연부연납 · ㊸ 물납 · ㊹ 분납, ㊺ 신고납부 = ㊶ − ㊷ − ㊸ − ㊹ (작성방법 20 「신고를 할 때 납부할 세액」)
  const b42 = installmentFilingAmount ?? 0;
  const b43 = paymentInKindAmount ?? 0;
  const b44 = splitPaymentAmount ?? 0;
  const b45 = Math.max(0, b41 - b42 - b43 - b44);

  const values: Record<string, number> = {
    "⑱": b18, "⑲": b19, "⑳": b20, "㉑": b21, "㉒": b22Rate,
    "㉓": b23, "㉔": b24, "㉕": b25, "㉖": 0, "㉗": b27,
    "㉘": b28, "㉙": b29, "㉚": b30, "㉛": b31, "㉜": b32, "㉝": b33, "㉞": b34, "㉟": b35,
    "㊱": b36, "㊲": b37, "㊳": b38, "㊴": b39, "㊵": b40, "㊶": b41,
    "㊷": b42, "㊸": b43, "㊹": b44, "㊺": b45,
  };

  // ── 좌측 행 ──
  const rateLabel = `${Math.round(b22Rate * 1000) / 10}%`; // 0.5 → "50%"
  const leftRows: FilingFormRow[] = [
    amtRow("⑱", b18, "left", { forceAmount: true }),
    amtRow("⑲", b19, "left", { forceAmount: true }),
    amtRow("⑳", b20, "left"),
    // ㉑ — §25② 과세최저한 미만이면 0. 사유는 서식 밖 「신고서 항목 주석」(`note`)으로
    {
      ...amtRow("㉑", b21, "left", { forceAmount: true }),
      ...(result.belowTaxBaseMinimum ? { note: inheritanceTaxBaseMinimumNote(result) } : {}),
    },
    {
      number: "㉒",
      label: FF9_CALC_LABELS["㉒"],
      amount: 0,
      display: "rate",
      formula: rateLabel,
      column: "left",
    },
    amtRow("㉓", b23, "left", { forceAmount: true }),
    amtRow("㉔", b24, "left"),
    amtRow("㉕", b25, "left", { forceAmount: true }),
    amtRow("㉖", 0, "left"),
    {
      ...amtRow("㉗", b27, "left"),
      ...(culturalNote ? { note: culturalNote } : {}),
    },
    amtRow("㉘", b28, "left", { forceAmount: true }),
    amtRow("㉙", b29, "left"),
    amtRow("㉚", b30, "left"),
    amtRow("㉛", b31, "left"),
    amtRow("㉜", b32, "left"),
    amtRow("㉝", b33, "left"),
    amtRow("㉞", b34, "left"),
    amtRow("㉟", b35, "left"),
  ];

  // ── 우측 행 ──
  const filingAddress: InheritanceFilingAddress = {
    decedentType: result.decedentType,
    foreignAddressHeir: result.foreignAddressHeir,
  };
  const dueDates = deriveDueDates(deathDateInput, filingAddress);
  const nineMonthReason = inheritanceNineMonthReason(deathDateInput, filingAddress);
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
    amtRow("㊱", b36, "right"),
    amtRow("㊲", b37, "right", { forceAmount: true }),
    amtRow("㊳", b38, "right"),
    {
      ...amtRow("㊴", b39, "right"),
      ...(result.filingPenaltyDetail?.eraBasis
        ? { note: eraBasisNote(result.filingPenaltyDetail.eraBasis, result.filingPenaltyDetail.penaltyBase) }
        : {}),
    },
    amtRow("㊵", b40, "right"),
    amtRow("㊶", b41, "right", { forceAmount: true }),
    headerRow(FF9_CALC_LABELS.paymentMethodTitle, "right"),
    amtRow("㊷", b42, "right"),
    { ...amtRow("㊸", b43, "right"), ...(paymentInKindNote ? { note: paymentInKindNote } : {}) },
    {
      ...amtRow("㊹", b44, "right"),
      // 기한은 서식 칸이 아니다 — 신고서 양식 밖 「신고서 항목 주석」(`note`)으로(2026-12-18 · 신고서 양식은 항목명·금액만).
      // 연부연납을 신청한 신고서는 분납할 수 없으므로(§70② 단서) 분납기한을 적지 않는다
      ...(dueDates.installmentDueDate && b42 === 0
        ? { note: `분납기한 ${displayDueDate(dueDates.installmentDueDate)}` }
        : {}),
    },
    {
      ...amtRow("㊺", b45, "right", { forceAmount: true }),
      ...(dueDates.filingDueDate
        ? { note: `신고기한 ${displayDueDate(dueDates.filingDueDate)}${nineMonthReason ? ` — ${nineMonthReason}` : ""}` }
        : {}),
    },
  ];

  // ── 신고인 도출 ──
  const payers = sortHeirs(heirs).filter((h) => isInheritanceTaxPayer(h, heirs));
  // 재산을 받은 사람이 없어도 영리법인 면제분 지분상당액(§3의2②)을 내는 상속인은 신고의무가 있다(§67① · 사용자 결정 2026-12-26)
  const shareholderPayerIds = shareholderHeirPayerIds(result, heirs);
  const head = payers.find((h) => receivedShare(result, h.id)) ?? payers.find((h) => shareholderPayerIds.has(h.id));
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
    ...(declarant ? {} : { declarantNote: FF9_NO_DECLARANT_NOTE }),
    filingReportKind: result.filingReportKind,
    decedentType: result.decedentType,
    foreignAddressHeir: result.foreignAddressHeir === true,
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
 * 면제분 납부세액(부표 5 ⑪)이 있는 주주 중 상속인 본인의 id.
 * 연결 칸(heirRef)이 없는 옛 이력은 성명이 같은 상속인으로 본다 — 주주 칸 화면(CorporateHeirFields)과 같은 규칙.
 */
function shareholderHeirPayerIds(result: InheritanceTaxResult, heirs: Heir[]): Set<string> {
  const paidByCorp = new Map(
    (result.corporateExemption?.perCorporateBreakdown ?? []).map((d) => [
      d.corporateId,
      new Set(d.shareholderPayments.filter((p) => p.paymentAmount > 0).map((p) => p.shareholderId)),
    ]),
  );
  const ids = heirs.flatMap((corp) =>
    (corp.shareholders ?? [])
      .filter((sh) => sh.relation === "heir" && paidByCorp.get(corp.id)?.has(sh.id))
      .map((sh) => sh.heirRef ?? heirs.find((h) => !!sh.name && h.name?.trim() === sh.name.trim())?.id),
  );
  return new Set(ids.filter((id): id is string => !!id));
}

/** 재산(상속·추정·사전증여)을 받았는가 — 배부표가 있으면 그 금액, 없으면 엔진 echo의 받은 사람 목록 */
function receivedShare(result: InheritanceTaxResult, heirId: string): boolean {
  const allocation = result.heirAllocationResult;
  if (!allocation) return result.unallocatedReceiverIds?.includes(heirId) ?? false;
  const p = allocation.perHeir[heirId];
  return !!p && p.directEstateAmount + p.presumedAmount + p.priorGiftAmount > 0;
}

/**
 * 상속개시일 → 신고기한(§67①)·분납기한(§70②) 도출.
 *
 * §67①: "상속개시일이 속하는 달의 말일부터 6개월 이내"
 * 국세기본법 §4 → 민법 준용.
 *
 * 산식: 상속개시월 말일 다음날(다음 달 1일)부터 6개월(§67④ 9개월) = 만료 월의 말일
 * (민법 §157·§160① — `monthEndPeriodEnd`). 예: 3/15 사망 → 9/30, 4/10 사망 → 10/31, 2/29 사망 → 8/31.
 * 2026-12-07 정정: 종전 `addMonths(말일, 6)`은 30·28일 달에서 1~3일 짧았다(종전 「실무 표준」 주석은 근거 없음).
 * §67④ 피상속인·상속인 외국주소 시 9개월 — 공용 헬퍼가 두 값으로 분기 (M-17 · N-06).
 */
function deriveDueDates(
  deathDate: string | undefined,
  address: InheritanceFilingAddress,
): {
  filingDueDate: string;
  installmentDueDate: string;
} {
  const d = getInheritanceFilingDueDates(deathDate, address);
  return { filingDueDate: d.filing, installmentDueDate: d.installment };
}

function toIsoDate(d: string): string {
  const parsed = parseISO(d);
  return isNaN(parsed.getTime()) ? d : format(parsed, "yyyy-MM-dd");
}
