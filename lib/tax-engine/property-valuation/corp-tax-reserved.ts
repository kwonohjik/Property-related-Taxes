/**
 * 순자산가액 ③ 법인세법상 유보금액 — 행 단위 입력 (PR-0c · D-8)
 *
 * 근거: 「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 제2쪽 작성방법 3
 *   ③ = 「자본금과 적립금조정명세서(을)」 ⑤ 기말잔액 합계 − ㉠ − ㉡ − ㉢
 *   ㉠ 보험업법 책임준비금·비상위험준비금 부인 유보
 *   ㉡ 제충당금·제준비금 부인 유보
 *   ㉢ 상증령으로 평가한 자산의 가액에 포함된 부인 유보
 *   (훈령 — 법령 본문에는 유보 규정이 없다. 상수 `VALUATION.UNLISTED_CORP_TAX_RESERVED_DEDUCTIONS`)
 *
 * 행이 있으면 ③ = 「포함」 행 기말잔액의 합(부호 그대로 — △유보는 음수), 행이 없으면 총액
 * `corpTaxReservedAmount`를 그대로 쓴다. 행이 있는데 전부 ㉠·㉡·㉢이면 0이다(총액으로 되돌아가지 않는다).
 * 처리 미선택 행은 ⑧·⑫가 막는다 — 엔진은 방어로 합산에 넣는다(정해진 사유가 없으면 그 밖의 유보).
 *
 * 선례: 평가차액 `evaluationDeltaRows`(`resolveEvaluationDelta`·`withResolvedEvaluationDelta`).
 */

/** 부표3 제2쪽 작성방법 3 — ㉠ / ㉡ / ㉢ / 포함(그 밖의 유보) */
export type CorpTaxReservedTreatment =
  | "excluded_insurance_reserve"
  | "excluded_allowance"
  | "excluded_valued_asset"
  | "included";

export interface CorpTaxReservedRow {
  rowId: string;
  /** 과목 (제50호(을)의 과목) */
  accountName: string;
  /** 기말잔액 — 정수 원, 음수 = △유보 */
  endingBalance: number;
  /** ③에서 빼는 유보인가. 미입력은 ⑧·⑫가 막는다 */
  treatment?: CorpTaxReservedTreatment;
}

/** 화면·⑧·⑫ 공용 행 상한 (법령 상한 아님) */
export const CORP_TAX_RESERVED_ROWS_MAX = 50;

export interface CorpTaxReservedResolution {
  /** ③ 산입액 */
  amount: number;
  source: "rows" | "total";
  /** 행 합계(⑤ 기말잔액 합계) — 행 모드일 때만 의미 */
  rowsTotal: number;
  /** ㉠·㉡·㉢ 행 합계 — 행 모드일 때만 의미 */
  excludedTotal: number;
  rows: (CorpTaxReservedRow & { counted: boolean })[];
}

/** 이 행이 ③에 들어가는가 — 「포함」과 미선택(방어) */
export function isCorpTaxReservedRowCounted(row: CorpTaxReservedRow): boolean {
  return row.treatment === undefined || row.treatment === "included";
}

export function resolveCorpTaxReserved(raw: {
  corpTaxReservedAmount: number;
  corpTaxReservedRows?: readonly CorpTaxReservedRow[];
}): CorpTaxReservedResolution {
  const rows = raw.corpTaxReservedRows ?? [];
  if (rows.length === 0) {
    return { amount: raw.corpTaxReservedAmount, source: "total", rowsTotal: 0, excludedTotal: 0, rows: [] };
  }
  let rowsTotal = 0;
  let amount = 0;
  const out = rows.map((r) => {
    const counted = isCorpTaxReservedRowCounted(r);
    rowsTotal += r.endingBalance;
    if (counted) amount += r.endingBalance;
    return { ...r, counted };
  });
  return { amount, source: "rows", rowsTotal, excludedTotal: rowsTotal - amount, rows: out };
}

/**
 * 표시용 — `corpTaxReservedAmount`(③)를 행 합으로 치환한 사본. 행이 없으면 같은 참조(useMemo 안정).
 * `withResolvedEvaluationDelta`의 짝 — 화면 입력표·별지 제2쪽·PDF가 ③을 직접 읽어 생기는 이중 진실을 막는다.
 */
export function withResolvedCorpTaxReserved<
  T extends { corpTaxReservedAmount: number; corpTaxReservedRows?: readonly CorpTaxReservedRow[] },
>(raw: T): T {
  const resolved = resolveCorpTaxReserved(raw);
  if (resolved.source === "total") return raw;
  return { ...raw, corpTaxReservedAmount: resolved.amount };
}
