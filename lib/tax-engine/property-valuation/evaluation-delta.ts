/**
 * PR-N — 평가차액 행 단위 헬퍼 (별지 부표3 3쪽 5.평가차액)
 *
 * 별지 부표3 3쪽은 자산·부채 계정과목별 행 단위 입력 (상증법 평가액 vs 재무상태표 차액).
 * 본 PR 엔진(`net-asset-calc.ts`)은 총액(`assetValuationDelta`)만 받으므로,
 * 본 헬퍼가 행 단위 입력을 받아 총액으로 환산한다 (3중 패턴 — 행 단위 우선, 총액 fallback).
 *
 * 법령 근거: 상증령 §55② + 상증규 §17의2 (KoreanLaw 검증 2026-05-22)
 *   "재정경제부령이 정하는 무형고정자산·준비금·충당금등 기타 자산 및 부채의 평가와 관련된
 *    금액은 이를 자산과 부채의 가액에서 각각 차감하거나 가산한다."
 *
 * 별지 양식 3쪽 산식:
 *   ① 자산 합계 = Σ(상증법 평가액 − 재무상태표 금액) for 자산 행
 *   ② 부채 합계 = Σ(상증법 평가액 − 재무상태표 금액) for 부채 행
 *   가. 평가차액 = ① − ②   → 2쪽 4.가.② 기재
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-followup.plan.md §4-3
 * Design: docs/02-design/features/inheritance-unlisted-stock-valuation-followup.design.md §6-1
 */

import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import {
  evaluatePayablePV,
  PAYABLE_BEFORE_START_MESSAGE,
  PAYABLE_NO_DATE_MESSAGE,
  type PayableInstallment,
  type PayableValuationMethod,
} from "../property-valuation-payable";

/**
 * 평가차액 입력 행 (자산 또는 부채 1개 계정과목)
 */
export interface EvaluationDeltaRow {
  /** UI key — crypto.randomUUID() 권장 */
  rowId: string;
  /** 행 종류 */
  category: "asset" | "liability";
  /** 계정과목 (예: "미수이자", "매출채권", "외화채무") */
  accountName: string;
  /** 상증법에 따른 평가액 */
  evaluationAmount: number;
  /** 재무상태표상 금액 */
  bookAmount: number;
  /**
   * 이 자산 행이 어느 「다른 비상장법인 주식 보유」 행의 주식인가 — 같은 V2 입력의
   * `otherUnlistedHoldings[].rowId`. 자산 행에서만 뜻이 있다. 미입력·`""`·목록에 없는 id(삭제된
   * 보유주식)·부채 행은 «연결 없음»으로 읽는다. 주입 대상에 연결되면 ⑧·⑫가 막는다
   * (`evaluation-delta-holding-link.ts`). 금액 계산에는 쓰지 않는다.
   */
  linkedHoldingId?: string;
  /**
   * 부채 행 평가 방식 (상증령 §58② 입회금·보증금 등 채무가액, 2010.2.18.~). 미입력 = `manual`(기존 저장값 호환).
   * `pv_schedule`·`deemed_5y`면 `evaluationAmount` 입력을 무시하고 `resolveEvaluationDelta`가 도출한다.
   */
  valuationMethod?: PayableValuationMethod;
  /** `pv_schedule` — 연도별 상환금액(원본 + 이자상당액) */
  payableSchedule?: PayableInstallment[];
  /** `deemed_5y` — 시설물이용권 입회금·보증금 원본 */
  payablePrincipal?: number;
  // 차액(evaluationAmount − bookAmount)은 derive — 자동 계산
}

/**
 * 행 단위 입력의 자산·부채 합계 도출 결과
 */
export interface EvaluationDeltaResult {
  /** ① 자산 합계 = Σ(자산 행의 evaluation − book) */
  assetDelta: number;
  /** ② 부채 합계 = Σ(부채 행의 evaluation − book) */
  liabilityDelta: number;
  /** 가. 평가차액 = ① − ②   → 2쪽 4.가.② 기재 */
  evaluationDelta: number;
  /** 행 단위 입력 사용 여부 — 총액 fallback과 구분 */
  source: "rows" | "total";
  /** 자산 행 (차액 derive 포함) */
  assetRows: Array<EvaluationDeltaRow & { delta: number }>;
  /** 부채 행 (차액 derive 포함) */
  liabilityRows: Array<EvaluationDeltaRow & { delta: number }>;
}

/**
 * 단일 행 그룹(자산 또는 부채)의 합계 계산
 */
function sumDelta(rows: EvaluationDeltaRow[]): number {
  return rows.reduce((sum, row) => sum + (row.evaluationAmount - row.bookAmount), 0);
}

/**
 * 행에 차액 derive 부착
 */
function withDelta(rows: EvaluationDeltaRow[]): Array<EvaluationDeltaRow & { delta: number }> {
  return rows.map((row) => ({
    ...row,
    delta: row.evaluationAmount - row.bookAmount,
  }));
}

/**
 * 부채 현가 방식 행의 `evaluationAmount`를 엔진 도출값으로 바꾼 사본 — 합계·반환 행(별지 4쪽·PDF 표 칸) 단일 출처.
 * 평가기준일이 없거나 2010.2.17. 이전이면: `strict`(엔진 계산)는 throw, 표시는 0(장부가로 대신 채우지 않는다).
 */
function withPayablePv(
  rows: EvaluationDeltaRow[],
  valuationDate: Date | string | undefined,
  strict: boolean,
): EvaluationDeltaRow[] {
  return rows.map((row) => {
    if (row.category !== "liability") return row;
    const out = evaluatePayablePV(row, valuationDate);
    if (out.status === "manual") return row;
    if (out.status === "computed") return { ...row, evaluationAmount: out.value };
    if (strict) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `부채 평가차액 "${row.accountName}" — ${out.status === "no_date" ? PAYABLE_NO_DATE_MESSAGE : PAYABLE_BEFORE_START_MESSAGE}`,
      );
    }
    return { ...row, evaluationAmount: 0 };
  });
}

/**
 * 평가차액 행 단위 입력 → 총액 환산 (3중 패턴)
 *
 * - 행 단위 입력이 있으면(둘 중 하나라도 길이 > 0) 행 단위 우선
 * - 행 단위 미입력 시 총액 fallback (`assetEvaluationDeltaTotal` / `liabilityEvaluationDeltaTotal`)
 *
 * @example PDF 사례 6 (3쪽)
 *   자산 8행 합계 = 444,770 + 515,500 + (−2,000,000) + (−5,500,000) + 24,667,500
 *                  + (−5,370,150) + 70,050,000 + 24,516,530 = 107,324,150
 *   부채 3행 합계 = (−15,224,200) + 26,000,000 + 5,000,000 = 15,775,800
 *   평가차액 가 = 107,324,150 − 15,775,800 = 91,548,350   → 2쪽 4.가.② 기재
 */
export function resolveEvaluationDelta(input: {
  assetDeltaRows?: EvaluationDeltaRow[];
  liabilityDeltaRows?: EvaluationDeltaRow[];
  assetEvaluationDeltaTotal?: number;
  liabilityEvaluationDeltaTotal?: number;
  /** 평가기준일 — 부채 현가 방식 행(상증령 §58②) 도출용 */
  valuationDate?: Date | string;
  /** true(엔진 계산): 현가 방식 행을 도출할 수 없으면 throw. 표시용 호출은 생략(0으로 표시) */
  strict?: boolean;
}): EvaluationDeltaResult {
  const assetRowsRaw = input.assetDeltaRows ?? [];
  const liabilityRowsRaw = withPayablePv(input.liabilityDeltaRows ?? [], input.valuationDate, input.strict === true);
  const hasRows = assetRowsRaw.length > 0 || liabilityRowsRaw.length > 0;

  if (hasRows) {
    const assetDelta = sumDelta(assetRowsRaw);
    const liabilityDelta = sumDelta(liabilityRowsRaw);
    return {
      assetDelta,
      liabilityDelta,
      evaluationDelta: assetDelta - liabilityDelta,
      source: "rows",
      assetRows: withDelta(assetRowsRaw),
      liabilityRows: withDelta(liabilityRowsRaw),
    };
  }

  // 총액 fallback
  const assetDelta = input.assetEvaluationDeltaTotal ?? 0;
  const liabilityDelta = input.liabilityEvaluationDeltaTotal ?? 0;
  return {
    assetDelta,
    liabilityDelta,
    evaluationDelta: assetDelta - liabilityDelta,
    source: "total",
    assetRows: [],
    liabilityRows: [],
  };
}

/**
 * 엔진 ②평가차액 주입액의 보유관계별 내역 — 평가대상이 10% 초과 보유한 다른 비상장주식(상호출자 포함).
 * `CrossHoldingReflectionResult.appliedHoldings`의 부분집합(주입액 = Σ(적용액 − 장부가액), `cross-holding-equations.ts`).
 */
export interface CrossHoldingDeltaSource {
  rowId: string;
  issuerCorpName: string;
  bookValue: number;
  appliedValue: number;
}

/**
 * 별지 제4쪽 5.평가차액 표시용 — 사용자 입력(행 또는 총액)에 엔진이 주입한 10% 초과 보유주식 평가차액을
 * 자산 행(평가액 = 적용액, 재무상태표상 금액 = 장부가액)으로 더한다. ①·가에 주입액이 들어가
 * 엔진(`unlisted-orchestrator` STEP 6 — evaluationDelta + 주입액)과 같은 ②가 된다(U-13).
 */
export function resolveBesshiEvaluationDelta(
  raw: { assetValuationDelta: number; evaluationDeltaRows?: EvaluationDeltaRow[] },
  crossHolding?: readonly CrossHoldingDeltaSource[],
  valuationDate?: Date | string,
): EvaluationDeltaResult {
  const base = resolveEvaluationDelta({
    assetDeltaRows: raw.evaluationDeltaRows?.filter((r) => r.category === "asset"),
    liabilityDeltaRows: raw.evaluationDeltaRows?.filter((r) => r.category === "liability"),
    assetEvaluationDeltaTotal: raw.assetValuationDelta,
    valuationDate,
  });
  const holdingRows = withDelta(
    (crossHolding ?? []).map((h) => ({
      rowId: `cross-holding-${h.rowId}`,
      category: "asset" as const,
      accountName: `${h.issuerCorpName || "다른 비상장법인"} 주식`,
      evaluationAmount: h.appliedValue,
      bookAmount: h.bookValue,
    })),
  );
  if (holdingRows.length === 0) return base;
  const injection = sumDelta(holdingRows);
  return {
    ...base,
    assetDelta: base.assetDelta + injection,
    evaluationDelta: base.evaluationDelta + injection,
    assetRows: [...base.assetRows, ...holdingRows],
  };
}

/**
 * 순자산가액 표(별지 2쪽 4.가.②) 표시용 — `assetValuationDelta`(②)를 행 단위 입력 시
 * `resolveEvaluationDelta` 결과(자산 합 − 부채 합)로 치환한 사본을 반환한다.
 *
 * 화면 입력폼(`NetAssetCalculationTable`)·별지 화면 제2쪽(`Page2NetAssetTable`)·
 * PDF 제2쪽(`UnlistedStockBesshiPdfDocument`)이 `raw.assetValuationDelta`를 직접 읽어
 * 행 모드에서 ②=0 stale가 되던 dual-truth 버그를 단일 진실로 해소한다.
 * (엔진 `unlisted-orchestrator`는 이미 동일 보정을 적용 — 최종 세액은 영향 없음, 표시만 정정)
 *
 * - `crossHolding`(결과 `crossHoldingReflection.appliedHoldings`)이 있으면 그 평가차액도 ②에 더한다(U-13).
 * - 행 입력 있음 또는 주입 내역 있음: `assetValuationDelta`를 보정값으로 치환한 **새 객체** 반환.
 * - 둘 다 없음: 원본을 **그대로** 반환(참조 동일 — useMemo 안정).
 *
 * category 자산/부채 행 분리 필터를 본 헬퍼가 단일 처리한다(소비처 중복 제거).
 */
export function withResolvedEvaluationDelta<
  T extends { assetValuationDelta: number; evaluationDeltaRows?: EvaluationDeltaRow[] },
>(raw: T, crossHolding?: readonly CrossHoldingDeltaSource[], valuationDate?: Date | string): T {
  const resolved = resolveBesshiEvaluationDelta(raw, crossHolding, valuationDate);
  if (resolved.source === "total" && !crossHolding?.length) return raw;
  return { ...raw, assetValuationDelta: resolved.evaluationDelta };
}
