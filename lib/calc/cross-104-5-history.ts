/**
 * §104⑤ 크로스 — **이력 후보 선별** 순수 함수 (C-3c)
 *
 * 계획서: `docs/00-pm/cross-104-5-c3-ui-design.plan.md` §4.2
 *
 * 화면은 IndexedDB에서 이력을 통째로 받아 이 함수들로 **연도별 후보**를 만든다.
 * 계산·네트워크는 하지 않는다 — 테스트 가능성을 위해 선별만 분리했다.
 */
import type { CalculationRecord } from "@/lib/storage/types";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { effectiveTransferDate } from "./stock-effective-transfer-date";
import { stockFormPreliminaryDeadline } from "./stock-form-deadline";
import { isOtherAssetGroup } from "./stock-other-asset-scope";
import { parseAmount } from "./number-parse";
import {
  extractRealEstateSide,
  extractOtherAssetSide,
  type CrossExtract,
} from "./cross-104-5-adapter";

/** 화면이 다루는 후보 1건 */
export interface CrossCandidate {
  record: CalculationRecord;
  /** 과세연도(YYYY) — 못 뽑으면 null이라 후보에서 빠진다 */
  taxYear: number | null;
  /** 어댑터 추출 결과 — `ok:false`면 「다시 계산」 안내 대상 */
  extract: CrossExtract;
  /** 다종목 주식 이력에서 고를 수 있는 기타자산 종목(비과세 제외) — 단건 이력에는 없다 */
  items?: OtherAssetItem[];
}

export interface OtherAssetItem {
  /** 저장된 종목 배열에서의 순번(0부터) — `selectOtherAssetItems`에 넘긴다 */
  index: number;
  /** 종목명, 없으면 「종목 n」 */
  label: string;
  /** 엔진에 보내는 양도일 — 분할 양도는 첫 매도일, 과점주주(다목)는 누적 양도가 50% 이상이 된 날 */
  transferDate: string;
}

/**
 * 이력 1건의 **과세연도**.
 *
 * 세 경로가 서로 다른 자리에 연도를 둔다(실측 — O-3):
 * - 부동산 **다자산**: `inputData.taxYear`(number, `__multiTransfer` 플래그 동반)
 * - 부동산 **단건**: `inputData.transferDate`("YYYY-MM-DD")
 * - **주식**: `stockRecordTransferDate` — 엔진에 보내는 양도일
 */
export function extractTaxYear(rec: CalculationRecord): number | null {
  const input = rec.inputData ?? {};

  if (typeof input.taxYear === "number" && Number.isFinite(input.taxYear)) {
    return input.taxYear;
  }
  if (rec.taxType === "stock_transfer") {
    const y = Number.parseInt(stockRecordTransferDate(rec), 10);
    return Number.isFinite(y) ? y : null;
  }
  if (typeof input.transferDate === "string" && input.transferDate.length >= 4) {
    const y = Number(input.transferDate.slice(0, 4));
    return Number.isFinite(y) ? y : null;
  }
  // 최후 수단 — 다자산은 `taxLawVersion = String(taxYear)`로 저장한다.
  const v = Number(rec.taxLawVersion?.slice(0, 4));
  return Number.isFinite(v) ? v : null;
}

/**
 * 주식 이력의 양도일 — 엔진에 보내는 날짜와 같은 leaf. 다종목은 대표(첫 종목). 없으면 빈 문자열.
 * 이력 제목의 날짜(`extractStockTransferDate` — 마지막 매도 건)와 다를 수 있다: 과점주주(다목)의 분할 양도는 50% 도달일이다.
 */
export function stockRecordTransferDate(record: CalculationRecord): string {
  const form = stockFormsOf(record)[0];
  return form ? effectiveTransferDate(form) : "";
}

/** 부동산 후보 — `taxType === "transfer"` */
export function buildRealEstateCandidates(records: CalculationRecord[]): CrossCandidate[] {
  return records
    .filter((r) => r.taxType === "transfer")
    .map((record) => ({
      record,
      taxYear: extractTaxYear(record),
      extract: extractRealEstateSide(record.resultData ?? {}),
    }));
}

/** 다종목 주식 이력의 종목 폼(저장된 그대로). 단건 이력이면 null */
function multiStockForms(inputData: Record<string, unknown> | null | undefined): Record<string, unknown>[] | null {
  if (inputData?.__multiStock !== true) return null;
  return Array.isArray(inputData.items) ? (inputData.items as Record<string, unknown>[]) : [];
}

/** 주식 이력의 종목 폼 — 단건은 한 개, 저장된 입력이 없으면 빈 배열. 나중에 생긴 칸은 기본값으로 채운다 */
export function stockFormsOf(record: CalculationRecord): StockTransferFormData[] {
  const input = record.inputData;
  if (!input || typeof input !== "object") return [];
  return (multiStockForms(input) ?? [input]).map((f) => normalizeStockFormData(f));
}

/**
 * 기타자산(§94①4호 · §94②)인가 — §104⑤ 본문이 드는 자산이다.
 * 저장된 엔진 분류를 먼저 보고, 그 값이 없는 옛 결과는 예정신고 호(1호 = 기타자산)로 가른다.
 */
function isOtherAssetItem(form: Record<string, unknown>, result: Partial<StockTransferResult> | undefined): boolean {
  if (form.marketType === "foreign_stock" || form.marketType === "exit_tax") return false;
  if (result?.basicDeductionGroup) return result.basicDeductionGroup === "real_estate_and_other_asset";
  return stockFormPreliminaryDeadline(normalizeStockFormData(form))?.clause === "105-1-1";
}

/**
 * 기타자산 후보 — `taxType === "stock_transfer"` 중 **§104⑤ 대상만**.
 *
 * 🔒 주식(§94①3호)·국외주식·국외전출세는 본문이 열거하지 않아 **후보 목록에서 아예 제외**한다 — 「다시 계산하면
 *   된다」가 아니기 때문이다. 다종목 이력은 종목마다 판정해 기타자산이 하나라도 있으면 그 종목들만 고르게 한다.
 */
export function buildOtherAssetCandidates(records: CalculationRecord[]): CrossCandidate[] {
  return records.flatMap((record): CrossCandidate[] => {
    if (record.taxType !== "stock_transfer") return [];
    const input = record.inputData ?? {};
    const result = (record.resultData ?? {}) as Partial<StockTransferResult> & { items?: Partial<StockTransferResult>[] };
    const taxYear = extractTaxYear(record);

    const forms = multiStockForms(input);
    if (!forms) {
      return isOtherAssetItem(input, result)
        ? [{ record, taxYear, extract: extractOtherAssetSide(record.resultData ?? {}) }]
        : [];
    }
    const items = forms.flatMap((form, index): OtherAssetItem[] => {
      const itemResult = result.items?.[index];
      if (itemResult?.isExempt || !isOtherAssetItem(form, itemResult)) return [];
      const name = typeof form.securityName === "string" ? form.securityName.trim() : "";
      return [{ index, label: name || `종목 ${index + 1}`, transferDate: effectiveTransferDate(normalizeStockFormData(form)) }];
    });
    if (items.length === 0) return [];
    return [{
      record,
      taxYear,
      items,
      extract: {
        ok: false,
        needsRecalc: true,
        reason: "여러 종목을 함께 계산한 이력입니다. 합산할 기타자산 종목을 고르고 「다시 계산」을 누르세요.",
      },
    }];
  });
}

/**
 * 다종목 이력에서 고른 종목(`OtherAssetItem.index`)만 남긴 사본 — 다시 계산·배분·기사용 공제 읽기가 이 사본을 받는다.
 *
 * 기사용 기본공제는 신고 단위 값이라 뺀 종목에만 적혀 있어도 남긴다. 합산 엔진과 같이 최댓값을 쓰고, ④가 보내지 않는
 * 주식 종목의 값(화면에 칸이 없다)은 읽지 않는다.
 */
export function selectOtherAssetItems(record: CalculationRecord, indices: readonly number[]): CalculationRecord {
  const forms = multiStockForms(record.inputData) ?? [];
  const used = Math.max(
    0,
    ...stockFormsOf(record).filter(isOtherAssetGroup).map((f) => parseAmount(f.realEstateGroupBasicDeductionUsed)),
  );
  const items = forms
    .filter((_, i) => indices.includes(i))
    .map((f) => ({ ...f, realEstateGroupBasicDeductionUsed: String(used) }));
  return { ...record, inputData: { __multiStock: true, items } };
}

/** 양쪽에 **후보가 하나씩이라도 있는** 과세연도만 — 내림차순 */
export function crossableYears(
  realEstate: CrossCandidate[],
  otherAsset: CrossCandidate[],
): number[] {
  const reYears = new Set(realEstate.map((c) => c.taxYear).filter((y): y is number => y !== null));
  const oaYears = otherAsset.map((c) => c.taxYear).filter((y): y is number => y !== null);
  return [...new Set(oaYears.filter((y) => reYears.has(y)))].sort((a, b) => b - a);
}

/**
 * §103① 기본공제 **중복 감지**(R-2).
 *
 * 부동산과 기타자산은 **같은 §103①1호 그룹**이라 250만원은 합쳐서 1회다. 두 계산이 각각
 * 썼으면 합계가 한도를 넘는다.
 *
 * ⚠️ **감지만 한다.** 해소는 재계산이며 어느 쪽에 몰아줄지는 화면이 2안을 비교해 정한다(U-1).
 */
export const BASIC_DEDUCTION_LIMIT = 2_500_000;

/** 부동산 결과의 기본공제 중 장기거주주택 초과분(§103① 단서) — 단건은 판정 echo, 다건은 신고 합계. 옛 이력에는 없다(0). */
export function longResidenceExcessOf(result: Record<string, unknown>): number {
  const single = (result.longResidenceDeduction as { amount?: number } | undefined)?.amount;
  const filing = result.longResidenceBasicDeduction;
  return single ?? (typeof filing === "number" ? filing : 0);
}

export function detectBasicDeductionOverlap(args: {
  realEstateBasicDeduction: number;
  otherAssetBasicDeduction: number;
  /** 두 계산 밖에서 이미 쓴 일반분(`resolveOutsideBasicDeduction`) */
  outsideUsed?: number;
}): { total: number; exceeded: boolean; excess: number } {
  const total = args.realEstateBasicDeduction + args.otherAssetBasicDeduction + (args.outsideUsed ?? 0);
  const excess = Math.max(0, total - BASIC_DEDUCTION_LIMIT);
  return { total, exceeded: excess > 0, excess };
}

/** 결과에서 두 계산이 나눠 쓰는 일반분 — 장기거주주택 초과분(§103① 단서)은 그 주택에서만 빼는 금액이라 뺀다. */
export function generalBasicDeductionOf(resultData: object | null | undefined): number {
  const v = (resultData ?? {}) as Record<string, unknown>;
  const inner = (v.aggregated ?? v) as Record<string, unknown>;
  // 주식 다종목 합산 — 부동산과 한 그룹(§103①1호)인 기타자산분만
  const byGroup = inner.basicDeductionByGroup as Partial<Record<StockTransferResult["basicDeductionGroup"], number>> | undefined;
  if (byGroup) return byGroup.real_estate_and_other_asset ?? 0;
  if (typeof inner.basicDeduction !== "number") return 0;
  return inner.basicDeduction - longResidenceExcessOf(inner);
}

/** 두 이력의 입력 칸에 저장된 「기사용 기본공제」 */
export interface SavedBasicDeductionUsed {
  realEstate: number;
  otherAsset: number;
}

export function savedBasicDeductionUsed(
  realEstateRecord: CalculationRecord,
  otherAssetRecord: CalculationRecord,
): SavedBasicDeductionUsed {
  const read = (input: Record<string, unknown> | null | undefined, key: string) => parseAmount(String(input?.[key] ?? "0"));
  // 다종목은 종목마다 같은 연간 기사용액을 적는 칸이라 더하지 않고 가장 큰 값을 쓴다(엔진과 같은 규칙)
  const otherAssetForms = multiStockForms(otherAssetRecord.inputData) ?? [otherAssetRecord.inputData];
  return {
    realEstate: read(realEstateRecord.inputData, "annualBasicDeductionUsed"),
    otherAsset: Math.max(0, ...otherAssetForms.map((f) => read(f, "realEstateGroupBasicDeductionUsed"))),
  };
}

export interface OutsideBasicDeduction {
  /** 두 계산 밖에서 이미 쓴 일반분(0 ~ 250만원) */
  used: number;
  saved: SavedBasicDeductionUsed;
  /** 저장값이 아래 세 해석 중 하나와 맞는가 — 아니면 `used`를 쓰지 않고 직접 입력받는다 */
  consistent: boolean;
}

/**
 * **두 계산 밖에서 이미 쓴 일반분** — 각 칸에는 「밖에서 쓴 금액」을 적었거나, 거기에 지금 합치는 다른 계산의 공제를 더해 적었다.
 *
 * ① 두 칸 모두 밖의 금액 ② 부동산 칸이 기타자산 공제를 포함 ③ 기타자산 칸이 부동산 공제를 포함 — 맞는 해석이 여럿이어도 값은 같다.
 * 어느 것과도 맞지 않으면(한쪽을 비움 등) `consistent: false`다. 이때 `used`는 **계산에 쓰지 않는다** — 추측하지 않고
 * 화면에서 직접 입력받는다(자동 안분 fallback 금지와 같은 원칙 · `pickBestAllocation`은 입력이 없으면 던진다).
 *
 * 각 칸이 «상대 계산의 공제액»과 똑같고 합이 250만원 이하면, 서로를 적은 것(밖에서 0)과 밖에서 쓴 것이 같은 숫자라 가르지 않는다.
 *
 * ⚠️ 맞는 것처럼 보여도 가를 수 없는 조합이 남는다 — 밖에서 쓰고 한쪽 칸을 비운 입력이 ②·③과 같은 숫자일 수 있다.
 *   그래서 화면의 입력칸은 언제나 고칠 수 있다.
 */
export function resolveOutsideBasicDeduction(args: {
  saved: SavedBasicDeductionUsed;
  realEstateGeneral: number;
  otherAssetGeneral: number;
}): OutsideBasicDeduction {
  const { saved, realEstateGeneral, otherAssetGeneral } = args;
  const clamp = (n: number) => Math.min(BASIC_DEDUCTION_LIMIT, n);
  const re = clamp(saved.realEstate);
  const oa = clamp(saved.otherAsset);
  // ②는 자르기 «전» 부동산 값에서 뺀다 — 250만원을 넘는 칸은 장기거주주택 초과분까지 담은 합계다.
  // 서로를 적은 입력과 구분되지 않는다 — 묻는다
  const mutual =
    re > 0 && oa > 0 && saved.realEstate === otherAssetGeneral && saved.otherAsset === realEstateGeneral &&
    realEstateGeneral + otherAssetGeneral <= BASIC_DEDUCTION_LIMIT;
  const used =
    mutual ? null
    : re === oa ? re
    : clamp(saved.realEstate - otherAssetGeneral) === oa ? oa
    : clamp(re + realEstateGeneral) === oa ? re
    : null;
  return { used: used ?? Math.max(re, oa), saved, consistent: used !== null };
}
