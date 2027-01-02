/**
 * FilingFormTable 행 정의 + 셀 포맷 헬퍼
 *
 * FilingFormTableHelpers.ts 800줄 정책 초과로 분리 (사례 37 ColumnMode 추가 시).
 * buildRows() 함수의 rowOrder 배열 + fmtCell을 담당.
 */

import { renameLthdText } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { RowDef, ColumnKey } from "./FilingFormTableHelpers";

// ── 셀 포맷 ───────────────────────────────────────────────────

export function fmtCell(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "-";
  if (typeof v === "string") return v;
  if (v === 0) return "0";
  return formatKRW(v);
}

/**
 * 세율 표시 (신고서 ⑨ 세율).
 *
 * ⚠️ `appliedRate`는 **이미 중과를 포함한 실효세율**이다 —
 * `transfer-tax-rate-calc.ts`가 `baseRate + additionalRate × ratio`로 만든다.
 * 여기에 `surchargeRate`를 더하면 중과분이 **두 번** 계상된다
 * (실측: 비사업용 토지 기본 45% + 10%p → 실효 55%인데 합산 표시는 65%).
 *
 * 세율이 0이면(집계에서 자산별 세율군이 둘 이상이라 단일 세율이 없는 경우 등)
 * 「0%」로 찍지 않고 `null`을 돌려 「-」로 비운다.
 */
export function fmtRatePct(appliedRate: number | null | undefined): string | null {
  if (appliedRate === null || appliedRate === undefined || appliedRate <= 0) return null;
  return `${(appliedRate * 100).toFixed(1).replace(/\.0$/, "")}%`;
}

// ── rowOrder 빌더 ────────────────────────────────────────────

/** NH-38 — 「농어촌특별세 가산세」 행. 값이 있을 때만 행을 낸다(단건·다건 표 공용). */
export function ruralPenaltyRow(
  v: Record<string, Record<ColumnKey, number | string | null>>,
): [string, string] | undefined {
  const total = v.ruralSurtaxPenalty?.total;
  return typeof total === "number" && total > 0 ? ["ruralSurtaxPenalty", "농어촌특별세 가산세 (납부지연)"] : undefined;
}

/**
 * 값이 있을 때만 내는 신고서 코드·감면 칸 행 — 부표1 ⑯ 장기보유특별공제 코드 · ㉑ 감면종류·감면율 · 농특세 납부계산서 ㉒ 소득세 감면세액.
 * 라벨은 PDF(`filing-head-pdf-rows.ts`)가 같은 문자열로 행을 찾는다 — 한 곳(`FILING_CODE_ROW_LABEL`)에서만 정의한다.
 */
export const FILING_CODE_ROW_LABEL = {
  lthdCode: "장기보유특별공제 코드 (부표1 ⑯)",
  reductionKind: "감면종류·감면율 (부표1 ㉑)",
  ruralReductionBase: "소득세 감면세액 (농어촌특별세 납부계산서 ㉒)",
} as const;

function optionalRow(
  v: Record<string, Record<ColumnKey, number | string | null>>,
  key: keyof typeof FILING_CODE_ROW_LABEL,
  opts?: Partial<RowDef>,
): Array<[string, string, Partial<RowDef>?]> {
  const total = v[key]?.total;
  return total === null || total === undefined || total === "" ? [] : [[key, FILING_CODE_ROW_LABEL[key], opts]];
}

/**
 * buildRows()의 rowOrder 배열 + values/roseNotes 매핑 로직을 담당.
 * FilingFormTableHelpers.ts 에서 호출됨.
 */
export function buildRowsFromOrder(
  v: Record<string, Record<ColumnKey, number | string | null>>,
  roseNotesMap: Record<string, Record<ColumnKey, string>>,
  acqDateRowLabel: string,
  singleTaxNotes: Record<ColumnKey, string> | undefined,
  /** B1 — 겸용 별개 취득 파트 모델의 취득가액 행 열별 주석(열마다 산정방식). 행을 추가하지 않는다(별지 서식 행 구성 보존). */
  acqNotes?: Record<ColumnKey, string>,
  /** 취득일자 행 열별 주석 — 의제취득일 전 매수의 실제 취득일(V-6) */
  acqDateNotes?: Record<ColumnKey, string>,
  /** 상세명세서 본문에 같은 문장이 있는 rose 주석 칸(행 키 → 열) — `RowDef.notesInStatement` */
  roseInStatement: Record<string, ColumnKey[]> = {},
  /** 2028.1.1. 이후 양도의 공제 이름(`result.lthdName`) — 있으면 항목명을 새 이름으로 바꾼다 */
  lthdName?: string,
): RowDef[] {
  // 겸용주택은 합계 열 없이 주택 열에만 코드가 있을 수 있다(조특법 §97의3·§97의4는 주택부분에만 적용)
  const lthdCodeRow: Array<[string, string, Partial<RowDef>?]> = Object.values(v.lthdCode ?? {}).some((x) => x)
    ? [["lthdCode", FILING_CODE_ROW_LABEL.lthdCode, { separatorAfter: true }]]
    : [];
  const rowOrder: Array<[string, string, Partial<RowDef>?]> = [
    ["transferDate", "양도일자"],
    ["acquisitionDate", acqDateRowLabel, acqDateNotes ? { notes: acqDateNotes } : undefined],
    ["holdingPeriod", "보유기간"],
    ["moveOut", "퇴거일"],
    ["moveIn", "입주일"],
    ["residencePeriod", "거주기간", { separatorAfter: true }],
    ["transferPrice", "양도가액"],
    ["acquisitionPrice", "취득가액", acqNotes ? { notes: acqNotes, notesInStatement: { notes: true } } : undefined],
    ["expenses", "필요경비", { separatorAfter: true }],
    ["transferGain", "전체 양도차익"],
    ["exemptGain", "비과세 양도차익"],
    ["taxableGain", "과세대상 양도차익", { separatorAfter: true }],
    ["ltDeduction", "장기보유특별공제"],
    ["ltHoldingPart", " 보유 기간분 장특", { indent: true }],
    ["ltResidencePart", " 거주 기간분 장특", { indent: true, separatorAfter: lthdCodeRow.length === 0 }],
    ...lthdCodeRow,
    ["incomeAmount", "양도소득금액"],
    // 신고서 양식은 항목명만 — 「(소령 §161①)」 같은 조문 괄호는 상세명세서 라벨이 맡는다(2026-12-18 사용자 결정 Q-2).
    ["nontaxableIncome", "비과세 양도소득금액", { indent: true }],
    ["reductionTargetIncome", "세액감면대상금액"],
    ["reductionTargetIncome2", "소득금액 감면대상"],
    ...optionalRow(v, "reductionKind"),
    ["incomeAmountAfter", "감면후 소득금액"],
    ["priorIncomeAmount", "기신고 양도소득금액"],
    ["basicDeduction", "기본공제", { separatorAfter: true }],
    ["taxBase", "과세표준", { highlight: true }],
    // 신고서 정본(별지 제84호서식) ⑧과세표준 → ⑨세율 → ⑩산출세액 순서를 따른다.
    // ③세율구분 코드는 정본에서 표 머리에 있으나, 이 표는 자산별 열 구조라
    // 세율과 붙여 두는 편이 읽기 쉽다(값의 출처는 같은 판정이다).
    ["rateCode", "세율구분 코드"],
    ["taxRate", "세율"],
    ["calculatedTax", "산출세액", singleTaxNotes ? { notes: singleTaxNotes, notesInStatement: { notes: true } } : undefined],
    ["reductionTax", "감면세액"],
    ["determinedTax", "결정세액", { highlight: true }],
    ["penaltyTax", "가산세액"],
    ["totalDeterminedTax", "총결정세액", { highlight: true, separatorAfter: true }],
    ["ruralSurtax", "농어촌특별세"],
    ...optionalRow(v, "ruralReductionBase", { indent: true }),
    // NH-38 — 농특세 미납분 납부지연가산세(별지 제84호서식 농어촌특별세 납부계산서의 가산세 칸 · 소득세 가산세와 별도). 있을 때만.
    ...(ruralPenaltyRow(v) ? [ruralPenaltyRow(v)!] : []),
    ["localCalculatedTax", "지방소득세 산출세액"],
    ["localReduction", "지방세 감면세액"],
    ["localDeterminedTax", "지방세 결정세액", { highlight: true }],
  ];

  return rowOrder.map(([key, label, opts]) => ({
    label: lthdName ? renameLthdText(label) : label,
    values: v[key] ?? {},
    ...(opts ?? {}),
    ...(roseNotesMap[key] ? { roseNotes: roseNotesMap[key] } : {}),
    ...(roseInStatement[key]
      ? { notesInStatement: { ...opts?.notesInStatement, roseNotes: roseInStatement[key] } }
      : {}),
  }));
}
