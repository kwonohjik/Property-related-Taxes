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
import { parseISO } from "../utc-date";
import { hasSection55BookFloorRule } from "./section-55-book-floor-era";
import { accountCalcSide, evaluateAccountCalc, isAccountCalcFloorKind, type AccountCalc } from "./account-valuation";

/**
 * 자산 행의 평가 방법 (D-10 — 새 자산 행은 선택 필수).
 * - `supplementary`: 법 §60③·§66(보충적) 평가 → §55① 후단 장부가액 하한 대상
 * - `market`·`other`: 하한 없음
 * - `unset`: 화면이 새로 만든 미선택 행 → ⑧·⑫ 차단(엔진은 하한 없이 계산)
 * - 미입력(`undefined`): 이 속성 도입 전 저장 행 → 지금처럼 하한 없이 계산
 */
export type AssetValuationBasis = "supplementary" | "market" | "other" | "unset";

/** §55① 후단 단서 「장부가액보다 적은 정당한 사유」 있음/없음 (「모름」 없음 — D-11) */
export type BookFloorJustification = "justified" | "not_justified";

export interface BookFloorSpec {
  /**
   * §55① 장부가액 = 취득가액 − 감가상각누계(감가상각 대상이 아니면 취득가액). 정수 원.
   * 재무상태표 금액(`bookAmount`)과 별개다(대법원 2024.9.12. 2024두41069) — 비어 있으면 대신 쓰지 않는다.
   */
  statutoryBookAmount?: number;
  justification?: BookFloorJustification;
}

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
  /** 자산 행 평가 방법 (D-10). 부채 행에는 쓰지 않는다(⑧·⑫ 차단) */
  assetValuationBasis?: AssetValuationBasis;
  /** `assetValuationBasis === "supplementary"`인 자산 행의 §55① 후단 장부가액 하한 입력 */
  bookFloor?: BookFloorSpec;
  /**
   * 계정과목별 평가액 계산 입력. 있으면 `evaluationAmount` 입력을 무시하고 `resolveEvaluationDelta`가 도출하며,
   * 자산 행의 평가 방법(`assetValuationBasis`)도 계정 종류가 정한다(`effectiveAssetBasis`). 미입력 = 평가액 직접 입력.
   */
  calc?: AccountCalc;
  // 차액(evaluationAmount − bookAmount)은 derive — 자동 계산
}

/** 장부가액 하한 적용 echo */
interface BookFloorEcho {
  /** 장부가액 하한이 실제로 평가액을 바꾼 행 (`evaluationAmount` = §55① 장부가액) */
  bookFloorApplied?: true;
  /** 하한 적용 시 원래 평가액(사용자 입력 또는 계정 계산값) */
  enteredEvaluationAmount?: number;
  /** 계정 계산 입력이 모자라 평가액을 0으로 둔 행(표시 전용 — 엔진 strict는 throw) */
  calcIncomplete?: true;
}

/** 반환 행 — 차액 derive + 장부가액 하한 적용 echo */
export type EvaluationDeltaResultRow = EvaluationDeltaRow & BookFloorEcho & { delta: number };

/** §55① 후단 장부가액 하한 대상 행인가 — 자산 행 + 평가 방법 「보충적(§60③·§66)」 */
export function isBookFloorRow(row: Pick<EvaluationDeltaRow, "category" | "assetValuationBasis" | "calc">): boolean {
  return row.category === "asset" && effectiveAssetBasis(row) === "supplementary";
}

/** 자산 행의 평가 방법 — 계정 계산을 고른 행은 계정 종류가 정한다(저장된 `assetValuationBasis`를 보지 않는다) */
export function effectiveAssetBasis(
  row: Pick<EvaluationDeltaRow, "assetValuationBasis" | "calc">,
): AssetValuationBasis | undefined {
  if (!row.calc) return row.assetValuationBasis;
  return isAccountCalcFloorKind(row.calc.kind) ? "supplementary" : "other";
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
  /** 자산 행 (차액 derive · 장부가액 하한 echo 포함) */
  assetRows: EvaluationDeltaResultRow[];
  /** 부채 행 (차액 derive 포함) */
  liabilityRows: EvaluationDeltaResultRow[];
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
function withDelta(rows: EvaluationDeltaRow[]): EvaluationDeltaResultRow[] {
  return rows.map((row) => ({
    ...row,
    delta: row.evaluationAmount - row.bookAmount,
  }));
}

/**
 * 계정 계산을 고른 행의 `evaluationAmount`를 도출값으로 바꾼 사본 — 부채 현가·장부가액 하한보다 먼저 건다.
 * 입력이 모자라면 `strict`(엔진 계산)는 throw, 표시는 0 + `calcIncomplete`(장부가액으로 채우지 않는다).
 */
function withAccountCalc(
  rows: EvaluationDeltaRow[],
  valuationDate: Date | string | undefined,
  strict: boolean,
): Array<EvaluationDeltaRow & BookFloorEcho> {
  return rows.map((row) => {
    if (!row.calc) return row;
    const matched = accountCalcSide(row.calc.kind) === row.category;
    const out = evaluateAccountCalc(row.calc, valuationDate);
    if (matched && out.status === "computed") return { ...row, evaluationAmount: out.value };
    if (strict) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `평가차액 "${row.accountName}" — ${out.status === "incomplete" ? out.message : "계정 종류가 자산·부채 구분과 맞지 않습니다."}`,
      );
    }
    return { ...row, evaluationAmount: 0, calcIncomplete: true };
  });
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

function toEvaluationDate(v: Date | string | undefined): Date | undefined {
  if (v == null || v === "") return undefined;
  return v instanceof Date ? v : parseISO(v);
}

/**
 * 상증령 §55① 후단 — 보충적(§60③·§66) 평가 자산 행의 평가액이 §55① 장부가액보다 적고 정당한 사유가 없으면
 * 장부가액으로 바꾼 사본(`withPayablePv`와 같은 모양 — 합계·반환 행·별지 4쪽·PDF 단일 출처). 행 단위로 건다.
 * - 평가기준일 < 2004.1.1.(후단 시행 전)이면 하한 없음.
 * - §55① 장부가액 미입력: `strict`(엔진 계산)는 throw, 표시는 입력 그대로(재무상태표 금액으로 대신하지 않는다).
 * - 사유 미선택은 ⑧·⑫가 막는다 — 엔진은 「없음」과 같게 계산한다(입증은 납세자 몫).
 */
function withBookFloor(
  rows: Array<EvaluationDeltaRow & BookFloorEcho>,
  valuationDate: Date | string | undefined,
  strict: boolean,
): Array<EvaluationDeltaRow & BookFloorEcho> {
  if (!hasSection55BookFloorRule(toEvaluationDate(valuationDate))) return rows;
  return rows.map((row) => {
    if (row.calcIncomplete || !isBookFloorRow(row)) return row;
    const floor = row.bookFloor?.statutoryBookAmount;
    if (floor === undefined) {
      if (strict) {
        throw new TaxCalculationError(
          TaxErrorCode.INVALID_INPUT,
          `자산 평가차액 "${row.accountName}" — ${BOOK_FLOOR_AMOUNT_MISSING_MESSAGE}`,
        );
      }
      return row;
    }
    if (row.evaluationAmount >= floor || row.bookFloor?.justification === "justified") return row;
    return { ...row, evaluationAmount: floor, bookFloorApplied: true, enteredEvaluationAmount: row.evaluationAmount };
  });
}

export const BOOK_FLOOR_AMOUNT_MISSING_MESSAGE =
  "§55① 장부가액(취득가액 − 감가상각누계액)을 입력하세요. 재무상태표 금액과 다를 수 있습니다.";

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
  /** 평가기준일 — 부채 현가 방식 행(상증령 §58②) 도출 · 장부가액 하한(§55① 후단) 연혁 게이트 */
  valuationDate?: Date | string;
  /** true(엔진 계산): 현가 방식 행을 도출할 수 없거나 §55① 장부가액이 비면 throw. 표시용 호출은 생략 */
  strict?: boolean;
}): EvaluationDeltaResult {
  const strict = input.strict === true;
  const calculated = (rows: EvaluationDeltaRow[] | undefined) => withAccountCalc(rows ?? [], input.valuationDate, strict);
  const assetRowsRaw = withBookFloor(calculated(input.assetDeltaRows), input.valuationDate, strict);
  const liabilityRowsRaw = withPayablePv(calculated(input.liabilityDeltaRows), input.valuationDate, strict);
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
