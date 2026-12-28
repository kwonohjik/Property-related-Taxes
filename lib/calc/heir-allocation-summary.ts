/**
 * 상속인별 상속세부담액 집계 표 — 변환 헬퍼 (Phase C1·C2·C3)
 *
 * Plan: docs/01-plan/heir-allocation-summary-table.plan.md §0.8
 * UI Design: docs/02-design/features/heir-allocation-summary-table.ui.design.md
 *
 * 화면 컴포넌트와 PDF 섹션이 동일하게 소비. 엔진 echo만 조립, 자체 산식 0.
 */

import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import type {
  Heir,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { isForProfitCorporate } from "@/lib/tax-engine/inheritance-gift-common";
import { INH } from "@/lib/tax-engine/legal-codes";
import { corporateExemptionArticleLabel } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { corporateShareholderEra } from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { buildFinalRows } from "@/lib/calc/heir-allocation-summary-final-rows";
import { buildValueRows } from "@/lib/calc/heir-allocation-summary-value-rows";

export type SummaryGroupId =
  | "asset"
  | "value"
  | "deduction"
  | "taxBase"
  | "computedTax"
  | "credit10"
  | "allocation"
  | "credit12"
  | "final";

export interface SummaryTableRow {
  rowId: string;
  groupId: SummaryGroupId;
  rowNo?: string;
  label: string;
  total: number | null;
  perHeir: Record<string, number | null>;
  isBoldFinal?: boolean;
  isHeaderGroup?: boolean;
  /** 그룹 헤더 행(⑥ 과세표준 등) — 값 칸 공란, 라벨만 표시 (이미지4 rowSpan 그룹 칼럼 복원) */
  isGroupHeader?: boolean;
  /** 그룹 헤더에 종속된 세부행(㉠직접배부 등) — 라벨 들여쓰기 */
  isGroupChild?: boolean;
}

export interface SummaryTableData {
  heirOrder: string[];
  rows: SummaryTableRow[];
  hasCorporate: boolean;
  hasGenerationSkip: boolean;
  usedLegalShareFallback: boolean;
  /**
   * 상속인별로 배부하지 못한 세액공제 합 — §29 외국납부 + §30 단기재상속.
   *  - 안분 echo가 있는 결과(2026-12-08 이후): 납세의무자 ⑬을 모두 0으로 만들어도 남은 금액(보통 0).
   *  - 안분 echo가 없는 옛 이력: §29 + §30 전액(⑬에서 빼지 않았다 — ⑬~⑮ 합계가 결정세액과 다르다).
   */
  unallocatedCreditTotal: number;
  /** §29·§30을 상속인별 납부비율(상증령 §3①)로 안분해 ⑬에서 뺀 금액 합. 안분 없으면 0 */
  otherCreditAllocatedTotal: number;
  /** 안분 몫이 ⑬을 넘거나 ⑬이 이미 0 이하라 나머지 납세의무자에게 다시 안분한 금액 합. 없으면 0 */
  otherCreditRedistributed: number;
  /** 비율대로 나누고 남아 과세표준상당액이 0원인 납세의무자의 ⑬(세대생략 할증)에서 뺀 금액 합. 없으면 0 */
  otherCreditZeroShare: number;
  /** 특례 ⑫c가 수증 상속인 세액(⑪ + 할증)을 넘어 다른 납세의무자에게 배부한 금액 합(조특법 §30의5⑩·§30의6⑤). 없으면 0 */
  priorGiftOverflowTotal: number;
  /** 위 금액 중 수증자를 고르지 않아 표에 없는 특례 증여세 공제. 없으면 0 */
  unlistedSpecialCredit: number;
  /** ⑪ 합계가 배부할 산출세액보다 커서 ⑮ 합계를 결정세액에 맞추려고 ⑬에서 뺀 금액 합. 없으면 0 */
  overDistributedTotal: number;
  /** 특례 증여세 중 남은 상속세보다 많아 공제하지 않는 금액(조특법 §30의5 「환급하지 아니한다」 · 요약 계산 echo). 없거나 옛 이력은 0 */
  specialCreditNonRefundable: number;
  /**
   * 위 금액 중 상속인별 표에서는 특례 증여세 공제(⑫c·초과분 재배부)로 빠져 있는 금액 — 간접배부가 음수인 상속인이 있어 다른 상속인의
   * ⑪이 산출세액보다 커질 때 생긴다. 이만큼 ⑬ 합계가 요약보다 적다. 없으면 0
   */
  specialCreditNonRefundableInRows: number;
  /**
   * 위 금액의 기준이 법문 「상속세 산출세액보다 많은 경우 그 차액」과 달라지는 경우의 설명 — 고지에 확인 필요를 붙인다. 같으면 null.
   */
  specialCreditBasis: string | null;
  /** 비환급이 있는데 세대생략 할증은 결정세액에 남는 결과 — 고지에 할증에서 빼지 않는다고 적는다(옛 이력은 할증까지 뺐다) */
  specialCreditKeepsSurcharge: boolean;
  /** 상속개시일(YYYY-MM-DD) — 고지의 조특법 항 번호 연혁 선택용 */
  deathDate: string;
  /** §29·§30 안분 echo(otherCreditTotal)가 있는 새 결과인지 — 옛 이력은 false(종전 고지 유지) */
  hasOtherCreditEcho: boolean;
  /**
   * 상증령 §3①1호 가목(과세표준 − 가산 증여재산 과세표준)이 음수일 때 그 값 — 이때 상속재산을 받은 상속인의
   * 간접배부·⑪이 음수가 된다. 해당 없으면 null. 배분 계산은 바꾸지 않고 고지만 낸다(음수 처리 규정 없음, 확인 필요).
   */
  negativeIndirectNumerator: number | null;
  /** 위 음수를 특례 증여가 없어 0 처리한 사람과 넘는 금액(표 열 순서 · echo clampedTaxBaseShareByHeir). 없으면 빈 배열 */
  clampedTaxBaseShares: { label: string; amount: number }[];
  /** 특례 증여와 일반 증여가 섞여 가목 음수를 문언대로 계산했는지 */
  negativeIndirectMixedSpecial: boolean;
  /** 0 처리를 하면 결정세액이 늘어나 문언 계산을 그대로 했는지(echo negativeShareKeptLiteral) */
  negativeShareKeptLiteral: boolean;
  /** 상증령 §3①1호 나목 ≤ 0 · 가목 ≠ 0일 때 나목 값(간접배부 분모 없음 — 고지만, 2026-12-09 결정 · 나목 > 0 고지와 분리). 아니면 null */
  nonPositiveIndirectBase: number | null;
  /**
   * 상증령 §3①2호 분모(과세표준 − 상속인·수유자 아닌 자의 증여 과세표준) ≤ 0인데 배부할 산출세액 > 0일 때 그 산출세액.
   * ⑪이 전부 0이라 Σ⑮ < 결정세액(계산 불변 — 고지만). 아니면(옛 이력 포함) null
   */
  unallocatableComputedTax: number | null;
  /** 상증법 §69①1호 — 상속인별 ⑭ 기준에서 뺀 §74 징수유예 몫 합. 없으면 0 */
  culturalDeferralTotal: number;
  /** 과소신고 — ⑭ 「신고분 비율」 = 신고분 기준 ÷ 결정 전체 기준 (고지용). 비율이 1이거나 과소신고가 아니거나 옛 이력이면 null */
  filingCreditReportedPortion: { base: number; total: number } | null;
  /** 징수유예 몫 중 수령 상속인 ⑬을 넘거나 비납세자가 받아 다른 납세의무자에게 다시 배부한 금액. 없으면 0 */
  culturalDeferralRedistributed: number;
  /** 납세의무자 ⑬을 모두 써도 배부하지 못한 징수유예 몫. 없으면 0 */
  culturalDeferralUnallocated: number;
  /** 공과금·채무 합산 입력을 법정상속분으로 배분한 총액(㉡ 「공과금·채무 합산 입력」 행). 없으면(옛 이력 포함) 0 */
  aggregateDebtTotal: number;
  /** 법정상속인이 없어 받은 재산의 비율로 나눈 채무·공과금·장례비 합. 없으면 0 */
  debtsByReceivedTotal: number;
  /**
   * 상속세 과세표준 0원이라 ⑥ 상속인별 칸을 0으로 둔 가산 증여재산 과세표준 합(엔진 echo priorGiftTaxBase + 수증자 미선택
   * 비상속인 증여) — 고지용. 과세표준이 양수이거나 그런 증여가 없으면 null
   */
  zeroTaxBaseGiftTaxBase: number | null;
  /**
   * 채무 등 분담이 받은 재산(사전증여 제외)을 넘어 상증령 §3①1호 다목을 0으로 본 사람과 넘는 금액(엔진 echo
   * negativeNetShareByHeir, 표 열 순서) — 고지용. 없거나 옛 이력이면 빈 배열
   */
  negativeNetShares: { label: string; amount: number }[];
  /** 위 넘는 금액을 나머지 사람에게 나눠 간접배부했는지 — 가목이 0원이면(과세표준 0원 등) 나눌 금액이 없어 false */
  negativeNetShareDistributed: boolean;
  /** 나눠 받은 사람 중 영리법인이 있는지 — 유증 몫(다목)이 양수인 영리법인. 넘는 쪽이거나 사전증여만 받은 영리법인은 아니다 */
  negativeNetShareToCorporate: boolean;
}

/**
 * heirOrder 정책 (U-10): spouse → child → ascendant → sibling → other → corporate → legatee.
 * PDF 표8 헤더 순서와 일치 — corp가 legatee 앞.
 */
const RELATION_ORDER: Record<string, number> = {
  spouse: 0,
  child: 1,
  lineal_ascendant: 2,
  sibling: 3,
  other: 4,
  corporate: 5,
  legatee: 6,
};

export function sortHeirs(heirs: Heir[]): Heir[] {
  return [...heirs].sort(
    (a, b) =>
      (RELATION_ORDER[a.relation] ?? 99) - (RELATION_ORDER[b.relation] ?? 99),
  );
}

export function labelOf(heirId: string, heirs: Heir[]): string {
  const h = heirs.find((x) => x.id === heirId);
  if (!h) return heirId;
  if (h.name) return h.name;
  switch (h.relation) {
    case "spouse":
      return "배우자";
    case "child":
      return "자녀";
    case "lineal_ascendant":
      return "직계존속";
    case "sibling":
      return "형제자매";
    case "corporate":
      return "영리법인";
    case "legatee":
      return "수유자";
    default:
      return "기타";
  }
}

export function fmt(v: number | null | undefined): string {
  // 이슈3: 값 0만 "0", 구조적 미배부(null/undefined)는 빈칸 — 대시("—") 제거.
  if (v === null || v === undefined) return "";
  if (v === 0) return "0";
  return v.toLocaleString("ko-KR");
}

/**
 * heir별 값 추출 + corp/legatee 강제 null 매핑 (UI-I-1).
 * @param accessor — heir에 대해 호출되는 값 추출 함수
 * @param allowedRelations — 허용 relation 목록 (없으면 전체)
 */
function buildPerHeir(
  heirs: Heir[],
  accessor: (h: Heir) => number | null | undefined,
  allowedRelations?: Heir["relation"][],
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const h of heirs) {
    if (allowedRelations && !allowedRelations.includes(h.relation)) {
      out[h.id] = null;
      continue;
    }
    const v = accessor(h);
    out[h.id] = v == null ? null : v;
  }
  return out;
}

/** 특례 증여세 비환급액의 비교 기준 — taxCreditCap이 없는 결과는 할증까지 넣어 계산한 옛 이력(2026-12-28 전)이다 */
function specialCreditBasisOf(result: InheritanceTaxResult): string | null {
  const cap = result.creditDetail?.taxCreditCap;
  const giftCredit = result.creditDetail?.giftTaxCredit ?? 0; // 일반 §28 공제(특례는 specialTreatmentCredit 별도)
  const surcharge = (result.generationSkipSurcharge ?? 0) > 0;
  if (cap === undefined) {
    return surcharge || giftCredit > 0
      ? "상속세 산출세액에 세대생략 할증을 더하고 일반 증여세액공제를 먼저 뺀 나머지"
      : null;
  }
  const first = [
    giftCredit > 0 ? "일반 증여세액공제" : "",
    result.computedTax - giftCredit > cap ? "영리법인 사전증여의 증여세액공제" : "",
  ].filter(Boolean);
  return first.length > 0
    ? `상속세 산출세액${surcharge ? "(세대생략 할증 제외)" : ""}에서 ${first.join("·")}를 먼저 뺀 나머지`
    : null;
}

/** 유증도 받은 영리법인(수유자)의 사전증여가 배부에 들어 있는가 */
export const hasCorporateLegateeGift = (
  perHeir: Record<string, { corporateLegateeGiftTaxShare?: number } | undefined>,
): boolean => Object.values(perHeir).some((p) => p?.corporateLegateeGiftTaxShare !== undefined);

/** 과세 요약(화면·PDF)의 ⑩e 행 이름 */
export const LEGATEE_GIFT_EXCESS_LABEL =
  "유증받은 영리법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액 (납부의무 없음 · 확인 필요)";

/**
 * 33행 매트릭스 조립 — corp 행 셀별 정책(U-11) 준수.
 */
export function buildSummaryTable(
  result: InheritanceTaxResult,
  heirs: Heir[],
): SummaryTableData {
  const sorted = sortHeirs(heirs);
  const heirOrder = sorted.map((h) => h.id);
  const perHeirEngine = result.heirAllocationResult?.perHeir ?? {};
  const summary = result.summaryTable;
  const hasCorporate = sorted.some((h) => h.relation === "corporate");
  const hasGenerationSkip = sorted.some(
    (h) => h.isGenerationSkipBeneficiary === true,
  );
  const usedLegalShareFallback =
    result.heirAllocationResult?.usedLegalShareFallback ?? false;

  const get = (id: string) => perHeirEngine[id];
  // 비납세의무자(§3의2① — 영리법인·후순위 비상속인 자연인, isTaxPayer===false) 셀은 null.
  //   ⑪·⑫·*1~*4·소계·⑬⑭⑮ 공통 가드(*5는 쓰지 않는다 — 영리법인 유증분 비율을 싣는다). 비상속인 없는 케이스는 모두 true → 동작 불변.
  const payerOnly =
    (accessor: (h: Heir) => number | null | undefined) =>
    (h: Heir): number | null =>
      perHeirEngine[h.id]?.isTaxPayer === false ? null : accessor(h) ?? null;

  // null 셀 헬퍼 — 합계행 (상속인 셀 모두 null)
  const headerOnly = (): Record<string, number | null> => {
    const r: Record<string, number | null> = {};
    for (const id of heirOrder) r[id] = null;
    return r;
  };

  const rows: SummaryTableRow[] = [];

  // 자산 4분류 · ① · ㉠ · ㉡ · ② · ③ · 넘는 금액 · ④ — heir-allocation-summary-value-rows.ts
  rows.push(...buildValueRows({ result, perHeirOf: (accessor) => buildPerHeir(sorted, accessor), get, hasStatutoryHeir: computeLegalShares(heirs).shares.length > 0 }));

  // *1 distributableTaxBase
  rows.push({
    rowId: "row-s1-distributableBase",
    groupId: "value",
    rowNo: "*1",
    label: "과세표준 배부대상 과세가액",
    total: summary?.distributableTaxBase ?? null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => {
        const p = get(h.id);
        if (!p) return null;
        // 상속인별 *1 = 과세가액상당액 − 본인 사전증여가액
        return p.taxableValueShare - p.priorGiftAmount;
      }),
    ),
  });

  // *2 surchargeTargetTaxableValue
  rows.push({
    rowId: "row-s2-surchargeTarget",
    groupId: "value",
    rowNo: "*2",
    label: "할증과세 대상 과세가액",
    total: summary?.surchargeTargetTaxableValue ?? null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => get(h.id)?.taxableValueShare),
    ),
  });

  // ⑤ 상속공제 — 합계만
  rows.push({
    rowId: "row-5-deduction",
    groupId: "deduction",
    rowNo: "⑤",
    label: "상속공제",
    total: result.totalDeduction ?? null,
    perHeir: headerOnly(),
  });

  // ⑥ 과세표준 — 그룹 헤더 행 (이미지4 rowSpan 그룹 칼럼 복원)
  rows.push({
    rowId: "row-6-group",
    groupId: "taxBase",
    rowNo: "⑥",
    label: "과세표준",
    isGroupHeader: true,
    total: null,
    perHeir: headerOnly(),
  });

  // 수증자를 고르지 않은 비상속인 증여(상속인 열 없음) — ⑥㉠·⑩a·⑩b·⑩c 합계에 더하고 합계만 있는 행으로 밝힌다(사용자 결정 2026-12-17)
  const manualNonHeir = result.heirAllocationResult?.manualNonHeirGifts;
  const manualNonHeirLabel = `수증자 미선택 비상속인 증여 ${manualNonHeir?.count ?? 0}건`;
  // 과세표준 0원이면 배부할 과세표준이 없어 ㉠도 0 — 엔진 상속인 열(directTaxBaseShare)과 같은 규칙(사용자 결정 2026-12-20)
  const manualNonHeirDirect = result.taxBase > 0 ? (manualNonHeir?.giftTaxBase ?? 0) : 0;
  // ⑥ ㉠ 직접배부
  const directTotal =
    Object.values(perHeirEngine).reduce((s, p) => s + (p?.directTaxBaseShare ?? 0), 0) + manualNonHeirDirect;
  rows.push({
    rowId: "row-6a-direct",
    groupId: "taxBase",
    rowNo: "㉠",
    label: "직접배부",
    isGroupChild: true,
    total: directTotal || null,
    perHeir: buildPerHeir(sorted, (h) => get(h.id)?.directTaxBaseShare),
  });
  if (manualNonHeir) {
    rows.push({
      rowId: "row-6a-manualNonHeir",
      groupId: "taxBase",
      label: `㉠ 중 ${manualNonHeirLabel}`,
      isGroupChild: true,
      total: manualNonHeirDirect,
      perHeir: headerOnly(),
    });
  }

  // ⑥ ㉡ 간접배부
  const indirectTotal = Object.values(perHeirEngine).reduce(
    (s, p) => s + (p?.indirectTaxBaseShare ?? 0),
    0,
  );
  rows.push({
    rowId: "row-6b-indirect",
    groupId: "taxBase",
    rowNo: "㉡",
    label: "간접배부",
    isGroupChild: true,
    total: indirectTotal || null,
    perHeir: buildPerHeir(sorted, (h) => get(h.id)?.indirectTaxBaseShare),
  });

  // ⑥ ㉢ 과세표준상당액 계
  rows.push({
    rowId: "row-6c-total",
    groupId: "taxBase",
    rowNo: "㉢",
    label: "과세표준상당액 계",
    isHeaderGroup: true,
    isGroupChild: true,
    total: result.taxBase ?? null,
    perHeir: buildPerHeir(sorted, (h) => get(h.id)?.taxBaseShare),
  });

  // *3
  rows.push({
    rowId: "row-s3-afterCorpGifts",
    groupId: "taxBase",
    rowNo: "*3",
    label: "상속인등 과세표준상당액 (영리법인 제외)",
    total: summary?.distributableTaxBaseAfterGifts ?? null,
    perHeir: buildPerHeir(sorted, payerOnly((h) => get(h.id)?.taxBaseShare)),
  });

  // ⑦ 산출세액
  rows.push({
    rowId: "row-7-computedTax",
    groupId: "computedTax",
    rowNo: "⑦",
    label: "산출세액",
    total: result.computedTax ?? null,
    perHeir: headerOnly(),
  });

  // ⑧ 세대생략가산
  rows.push({
    rowId: "row-8-generationSkip",
    groupId: "computedTax",
    rowNo: "⑧",
    label: "세대생략가산액",
    total: result.generationSkipSurcharge || null,
    perHeir: headerOnly(),
  });

  // ⑨ 소계
  rows.push({
    rowId: "row-9-computedTaxSum",
    groupId: "computedTax",
    rowNo: "⑨",
    label: "산출세액 소계 (⑦ + ⑧)",
    isHeaderGroup: true,
    total:
      (result.computedTax ?? 0) + (result.generationSkipSurcharge ?? 0) || null,
    perHeir: headerOnly(),
  });

  // ⑩ 상속인(수유자)외 증여세액공제 — 그룹 헤더 행
  rows.push({
    rowId: "row-10-group",
    groupId: "credit10",
    rowNo: "⑩",
    // 유증도 받은 영리법인은 수유자지만 납부의무가 없어 ⑫가 아니라 이 묶음에 둔다
    label: hasCorporateLegateeGift(perHeirEngine)
      ? "상속인(수유자)외 증여세액공제 — 유증받은 영리법인 포함"
      : "상속인(수유자)외 증여세액공제",
    isGroupHeader: true,
    total: null,
    perHeir: headerOnly(),
  });

  // ⑩a/b/c — 상속인·수유자 외(영리법인 사전증여 + 비상속인 자연인) §28② 전단 증여세액공제
  //   (영리법인 사전증여도 §28 — 상속증여세과-544, 계획서 inheritance-corporate-prior-gift-section28.plan.md).
  //   isNonPayer = isTaxPayer===false (영리법인 ∪ 후순위 비상속인 자연인).
  const isNonPayer = (id: string) => perHeirEngine[id]?.isTaxPayer === false;
  // 비상속인 자연인 합 (corp는 nonHeirGiftCredit*=undefined → 0)
  const nonPayerNaturalLimitSum =
    Object.values(perHeirEngine).reduce((s, p) => s + (p?.nonHeirGiftCreditLimit ?? 0), 0) +
    (manualNonHeir?.creditLimit ?? 0);
  const nonPayerNaturalCreditSum =
    Object.values(perHeirEngine).reduce((s, p) => s + (p?.nonHeirGiftCredit ?? 0), 0) + (manualNonHeir?.credit ?? 0);
  // §28① 단서 — 공제하지 않은 사유를 ⑩c·⑫c 라벨에 밝힌다(a 칸은 서식대로 가산 증여 전체의 증여세)
  const provisoNote =
    result.heirAllocationResult?.giftCreditExcludedByThreshold
      ? ` — 상속세 과세가액 5억원 이하라 공제 없음(${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`
      : Object.values(perHeirEngine).some((p) => (p?.priorGiftTimeBarredTax ?? 0) > 0) ||
          (manualNonHeir?.timeBarredTax ?? 0) > 0
        ? ` — a 중 증여세 부과제척기간 만료분은 공제 제외(${TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)`
        : "";
  rows.push({
    rowId: "row-10a-corpGiftTax",
    groupId: "credit10",
    rowNo: "a",
    label: "증여세 산출세액",
    isGroupChild: true,
    total:
      Object.values(perHeirEngine).reduce(
        (s, p) => (p?.isTaxPayer === false ? s + (p?.priorGiftComputedTax ?? 0) : s),
        0,
      ) + (manualNonHeir?.giftTax ?? 0) || null,
    perHeir: buildPerHeir(sorted, (h) =>
      isNonPayer(h.id) ? get(h.id)?.priorGiftComputedTax : null,
    ),
  });
  rows.push({
    rowId: "row-10b-corpLimit",
    groupId: "credit10",
    rowNo: "b",
    label: "공제 한도",
    isGroupChild: true,
    total:
      (summary?.corporateExemptionLimitDisplay ?? 0) + nonPayerNaturalLimitSum ||
      null,
    perHeir: buildPerHeir(sorted, (h) => {
      const p = get(h.id);
      if (p?.isTaxPayer !== false) return null;
      // 자연인 비상속인 / 영리법인 사전증여 — §28② 전단 한도(유증도 받은 영리법인은 수유자라 후단 한도)
      return p.nonHeirGiftCreditLimit ?? p.priorGiftCreditLimit ?? null;
    }),
  });
  // 영리법인 유증분 §3의2② 면제(perHeir.corporateBequestExemption)는 증여세액공제가 아니다 —
  //   ⑩c에는 사전증여분 §28 공제(priorGiftCreditAmount)만, 유증분은 ⑩d로.
  const bequestOf = (id: string) => perHeirEngine[id]?.corporateBequestExemption ?? 0;
  const bequestExemptionTotal = Object.values(perHeirEngine).reduce(
    (s, p) => s + (p?.corporateBequestExemption ?? 0),
    0,
  );
  rows.push({
    rowId: "row-10c-corpCredit",
    groupId: "credit10",
    rowNo: "c",
    label: `공제할 증여세액 = Min(a, b)${provisoNote}`,
    isGroupChild: true,
    total:
      (result.corporateExemption?.priorGiftCreditAmount ?? 0) + nonPayerNaturalCreditSum ||
      null,
    perHeir: buildPerHeir(sorted, (h) => {
      const p = get(h.id);
      if (p?.isTaxPayer !== false) return null;
      // 상속인·수유자가 아닌 사람(유증 없이 사전증여만 받은 비영리법인 포함) — §28② 본문 공제액
      if (p.nonHeirGiftCredit !== undefined) return p.nonHeirGiftCredit;
      if (h.relation === "corporate") {
        // GAP-2: 다수 영리법인 시 법인별 §28 공제액. doneeId 매핑이 없으면 집계 공제액 fallback.
        const byCorporate = result.corporateExemption?.priorGiftCreditByCorporate;
        return byCorporate
          ? (byCorporate[h.id] ?? 0)
          : (result.corporateExemption?.priorGiftCreditAmount ?? 0);
      }
      return null;
    }),
  });
  if (manualNonHeir) {
    rows.push({
      rowId: "row-10-manualNonHeir",
      groupId: "credit10",
      label: `c 중 ${manualNonHeirLabel} (a ${fmt(manualNonHeir.giftTax)}${
        manualNonHeir.timeBarredTax ? ` 중 제척기간 만료 ${fmt(manualNonHeir.timeBarredTax)} 제외` : ""
      } · b ${fmt(manualNonHeir.creditLimit)})`,
      isGroupChild: true,
      total: manualNonHeir.credit,
      perHeir: headerOnly(),
    });
  }

  if (bequestExemptionTotal > 0) {
    const { ratioDecree } = corporateShareholderEra(result.appliedLawDate);
    rows.push({
      rowId: "row-10d-corpBequest",
      groupId: "credit10",
      rowNo: "d",
      label: `영리법인 유증분 면제세액 (${corporateExemptionArticleLabel(result.appliedLawDate)}${ratioDecree ? `, ${ratioDecree} 비율` : ""})`,
      isGroupChild: true,
      total: bequestExemptionTotal,
      perHeir: buildPerHeir(sorted, (h) => (bequestOf(h.id) > 0 ? bequestOf(h.id) : null)),
    });
  }

  const legateeGiftExcess = result.corporateExemption?.legateeGiftExcess ?? 0;
  if (legateeGiftExcess > 0) {
    rows.push({
      rowId: "row-10e-corpLegateeGiftExcess",
      groupId: "credit10",
      rowNo: "e",
      label: `유증받은 영리법인의 사전증여분 산출세액 중 c를 넘는 금액 (${INH.TAXPAYER_SHARE} 납부의무 없음 — 확인 필요)`,
      isGroupChild: true,
      total: legateeGiftExcess,
      perHeir: buildPerHeir(sorted, (h) => get(h.id)?.corporateLegateeGiftExcess || null),
    });
  }

  // ⑪ 산출세액 배부 — 비납세의무자(영리법인·비상속인 자연인) 제외
  const taxAllocTotal = Object.values(perHeirEngine).reduce(
    (s, p) => (p?.isTaxPayer === false ? s : s + (p?.computedTaxShare ?? 0)),
    0,
  );
  rows.push({
    rowId: "row-11-allocation",
    groupId: "allocation",
    rowNo: "⑪",
    label: "상속인등 산출세액 배부",
    total: taxAllocTotal || null,
    perHeir: buildPerHeir(sorted, payerOnly((h) => get(h.id)?.computedTaxShare)),
  });

  // *4 세대생략가산
  rows.push({
    rowId: "row-s4-genSkip",
    groupId: "allocation",
    rowNo: "*4",
    label: "세대생략가산액",
    total: result.generationSkipSurcharge || null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => get(h.id)?.generationSkipSurcharge),
    ),
  });

  // *5 부담비율 — 합계 1.0은 분모(과세표준 − 영리법인·비상속인 자연인 사전증여 과세표준)가 있을 때만.
  //   분모가 0 이하면(과세표준 0원, 또는 영리법인·비상속인 자연인 증여 과세표준이 과세표준 이상) 엔진이 상속인별 *5를 모두 0으로
  //   두므로 합계도 0(⑥ 열 0 사용자 결정 2026-12-20과 같은 축 — 과세표준 양수·분모 0이면 unallocatable-computed-tax-note가 함께 뜬다).
  rows.push({
    rowId: "row-s5-burdenRatio",
    groupId: "allocation",
    rowNo: "*5",
    label: "상속인등 상속세부담 비율",
    total: (result.heirAllocationResult?.computedTaxShareDenominator ?? 0) > 0 ? 1.0 : 0,
    // 유증받은 영리법인 비율도 싣는다(엔진 echo — 령 §3① 비율, 사전증여도 받았으면 그 몫 포함). 사전증여만 받은 영리법인·비상속인 자연인은 echo가 없어 빈칸.
    perHeir: buildPerHeir(sorted, (h) => get(h.id)?.burdenRatio ?? null),
  });

  // 소계
  rows.push({
    rowId: "row-allocation-subtotal",
    groupId: "allocation",
    label: "소계 (⑪ + *4)",
    isHeaderGroup: true,
    total:
      taxAllocTotal + (result.generationSkipSurcharge ?? 0) || null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => {
        const p = get(h.id);
        if (!p) return null;
        return p.computedTaxShare + p.generationSkipSurcharge;
      }),
    ),
  });

  // ⑫a/b/c (납세의무자만 — 영리법인·비상속인 자연인 제외)
  const sumByHeirNoCorp = (
    getter: (id: string) => number | undefined,
  ): number => {
    let s = 0;
    for (const h of sorted) {
      if (perHeirEngine[h.id]?.isTaxPayer === false) continue;
      s += getter(h.id) ?? 0;
    }
    return s;
  };
  // ⑫ 상속인등의 증여세액공제 — 그룹 헤더 행
  rows.push({
    rowId: "row-12-group",
    groupId: "credit12",
    rowNo: "⑫",
    label: "상속인등의 증여세액공제",
    isGroupHeader: true,
    total: null,
    perHeir: headerOnly(),
  });
  rows.push({
    rowId: "row-12a-priorGiftTax",
    groupId: "credit12",
    rowNo: "a",
    label: "증여세 산출세액",
    isGroupChild: true,
    total:
      sumByHeirNoCorp((id) => get(id)?.priorGiftComputedTax) || null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => get(h.id)?.priorGiftComputedTax),
    ),
  });
  rows.push({
    rowId: "row-12b-limit",
    groupId: "credit12",
    rowNo: "b",
    // 2001.1.1. 전 상속개시분은 구 §28② 재산가액 비율(엔진 echo giftCreditValueRatio)
    label: result.heirAllocationResult?.giftCreditValueRatio
      ? "공제 한도 (산출세액 × 증여재산가액 비율 + *4 몫 — 2001.1.1. 전 상속개시분, 분모 구성 확인 필요)"
      : "공제 한도 ((⑪ + *4) × 증여 과세표준 비율)",
    isGroupChild: true,
    total: sumByHeirNoCorp((id) => get(id)?.priorGiftCreditLimit) || null,
    perHeir: buildPerHeir(
      sorted,
      payerOnly((h) => get(h.id)?.priorGiftCreditLimit),
    ),
  });
  // 조특법 특례 증여세(창업자금·가업승계)는 §28② 후단 한도 없이 공제 — 있으면 ⑫c 라벨에 밝힌다.
  //   ⑫a(증여세 산출세액)에는 특례분도 들어 있어 일반분은 a − 특례, 특례분이 수증 상속인 ⑪ + 할증을 넘어 잘렸으면 그 한도까지.
  const hasSpecialCredit = sumByHeirNoCorp((id) => get(id)?.priorGiftSpecialCredit) > 0;
  const hasSpecialCut = sumByHeirNoCorp((id) => get(id)?.priorGiftSpecialCut) > 0;
  const hasSpecialNonRefundable = sumByHeirNoCorp((id) => get(id)?.priorGiftSpecialNonRefundable) > 0;
  rows.push({
    rowId: "row-12c-credit",
    groupId: "credit12",
    rowNo: "c",
    label: `${
      hasSpecialCredit
        ? hasSpecialCut
          ? `사전증여세액공제 = Min(a − 특례, b) + 특례 증여세(한도 없음 — 수증 상속인 ⑪ + *4까지${
              hasSpecialNonRefundable ? ", 공제할 산출세액이 남지 않은 금액 제외" : ""
            })`
          : "사전증여세액공제 = Min(a − 특례, b) + 특례 증여세(한도 없음)"
        : "사전증여세액공제 = Min(a, b)"
    }${provisoNote}`,
    isGroupChild: true,
    total: sumByHeirNoCorp((id) => get(id)?.priorGiftCredit) || null,
    perHeir: buildPerHeir(sorted, payerOnly((h) => get(h.id)?.priorGiftCredit)),
  });

  // ⑫c 초과분 재배부 · §29·§30 안분 · ⑬ · 징수유예(§69①1호) · ⑭ · ⑮ — heir-allocation-summary-final-rows.ts
  const final = buildFinalRows({
    result,
    sumByHeirNoCorp,
    perHeirOf: (accessor) => buildPerHeir(sorted, payerOnly((h) => accessor(h.id))),
    get,
  });
  rows.push(...final.rows);
  const { priorGiftOverflowShareTotal, otherCreditAllocatedTotal } = final;
  // 나목 ≤ 0 · 가목 ≠ 0 — 옛 이력(나목 echo 없음)은 해당 없음
  const indirectBase = result.heirAllocationResult?.indirectDistributionBase;
  const nonPositiveIndirect =
    indirectBase !== undefined &&
    indirectBase <= 0 &&
    (result.heirAllocationResult?.indirectNumerator ?? 0) !== 0;
  const zeroBaseGiftTaxBase =
    result.taxBase > 0
      ? 0
      : Object.values(perHeirEngine).reduce((s, p) => s + (p?.priorGiftTaxBase ?? 0), 0) +
        (manualNonHeir?.giftTaxBase ?? 0);
  // 비환급 고지 금액은 요약 기준 — 배부 echo는 ⑬에 못 넣고 남은 금액이라 배분 형태에 따라 적거나 없다
  const specialCreditNonRefundable = result.creditDetail?.specialTreatmentNonRefundable ?? 0;
  // 표에 실제로 들어 있는 특례 공제(⑫c + 초과분 재배부)가 요약 공제액보다 많은 만큼만 — 수증자를 고르지 않은 특례 행은 표에 없다
  const specialCreditInRows =
    Object.values(perHeirEngine).reduce((s, p) => (p?.isTaxPayer === false ? s : s + (p?.priorGiftSpecialCredit ?? 0)), 0) +
    priorGiftOverflowShareTotal;

  return {
    heirOrder,
    rows,
    hasCorporate,
    hasGenerationSkip,
    usedLegalShareFallback,
    // 안분 echo(otherCreditTotal)가 있으면 안분하지 못한 잔액만, 옛 이력(echo 없음)은 종전대로 §29+§30 전액
    unallocatedCreditTotal:
      result.heirAllocationResult?.otherCreditTotal !== undefined
        ? (result.heirAllocationResult.otherCreditUnallocated ?? 0)
        : (result.creditDetail?.foreignTaxCredit ?? 0) +
          (result.creditDetail?.shortTermReinheritCredit ?? 0),
    otherCreditAllocatedTotal,
    otherCreditRedistributed: result.heirAllocationResult?.otherCreditRedistributed ?? 0,
    otherCreditZeroShare: result.heirAllocationResult?.otherCreditZeroShare ?? 0,
    priorGiftOverflowTotal: priorGiftOverflowShareTotal,
    unlistedSpecialCredit: result.heirAllocationResult?.unlistedSpecialCredit ?? 0,
    overDistributedTotal: final.overDistributedTotal,
    specialCreditNonRefundable,
    specialCreditNonRefundableInRows: Math.max(
      0,
      Math.min(
        specialCreditNonRefundable - (result.heirAllocationResult?.specialCreditNonRefundable ?? 0),
        specialCreditInRows - (result.creditDetail?.specialTreatmentCredit ?? 0),
      ),
    ),
    specialCreditBasis: specialCreditBasisOf(result),
    specialCreditKeepsSurcharge:
      result.creditDetail?.taxCreditCap !== undefined && (result.generationSkipSurcharge ?? 0) > 0,
    deathDate: result.appliedLawDate,
    hasOtherCreditEcho: result.heirAllocationResult?.otherCreditTotal !== undefined,
    culturalDeferralTotal: final.culturalDeferralTotal,
    filingCreditReportedPortion: final.filingCreditReportedPortion,
    culturalDeferralRedistributed: result.heirAllocationResult?.culturalDeferralRedistributed ?? 0,
    culturalDeferralUnallocated: result.heirAllocationResult?.culturalDeferralUnallocated ?? 0,
    aggregateDebtTotal: result.heirAllocationResult?.aggregateDebtTotal ?? 0,
    debtsByReceivedTotal: result.heirAllocationResult?.debtsByReceivedTotal ?? 0,
    negativeIndirectNumerator:
      (result.heirAllocationResult?.indirectNumerator ?? 0) < 0 && !nonPositiveIndirect
        ? result.heirAllocationResult!.indirectNumerator
        : null,
    clampedTaxBaseShares: heirOrder.flatMap((id) => {
      const amount = result.heirAllocationResult?.clampedTaxBaseShareByHeir?.[id];
      return amount ? [{ label: labelOf(id, heirs), amount }] : [];
    }),
    negativeIndirectMixedSpecial: result.heirAllocationResult?.negativeIndirectMixedSpecial === true,
    negativeShareKeptLiteral: result.heirAllocationResult?.negativeShareKeptLiteral === true,
    nonPositiveIndirectBase: nonPositiveIndirect
      ? result.heirAllocationResult!.indirectDistributionBase
      : null,
    unallocatableComputedTax:
      (result.heirAllocationResult?.distributableTax ?? 0) > 0 &&
      (result.heirAllocationResult?.computedTaxShareDenominator ?? 1) <= 0
        ? result.heirAllocationResult!.distributableTax
        : null,
    zeroTaxBaseGiftTaxBase: zeroBaseGiftTaxBase > 0 ? zeroBaseGiftTaxBase : null,
    negativeNetShares: heirOrder
      .map((id) => ({
        label: labelOf(id, heirs),
        amount: result.heirAllocationResult?.negativeNetShareByHeir?.[id] ?? 0,
      }))
      .filter((x) => x.amount > 0),
    negativeNetShareDistributed: (result.heirAllocationResult?.indirectNumerator ?? 0) !== 0,
    negativeNetShareToCorporate: sorted.some((h) => {
      const p = isForProfitCorporate(h) ? get(h.id) : undefined;
      return p !== undefined && p.taxableValueShare > p.priorGiftAmount;
    }),
  };
}
