/**
 * 주식 — 가산세의 **신고 단위** 규칙 (국세기본법 §47의2~§47의4 · 순수 함수)
 *
 * 설계 `docs/02-design/features/stock-review-high-E.engine.design.md` 2절 (ST-55 · Q-12).
 * 가산세는 종목이 아니라 신고서 1건에 한 번 걸리므로 ① 종목 배열에서 신고 축을 만드는 법,
 * ② 직접 API의 종목 간 상충, ③ 직접 입력 금액 덮어쓰기를 여기 한 곳에 둔다.
 *
 * 축은 두 묶음이다 — §47의4①1호 납부지연은 §47의2·§47의3 선언을 요건으로 하지 않아
 * 신고불성실과 **다른 종목**에서 올 수 있다. 한 묶음 안에서는 종목 값을 섞지 않는다.
 */
import type { FraudPortionSplit } from "../transfer-tax-penalty";
import { floorTen } from "./stock-transfer-helpers";
import type { StockLateFilingEcho } from "./stock-late-filing";
import type { FilingAxisFields } from "./stock-transfer-finalize";

/** 신고불성실 묶음 — 무신고면 감면율에 닿는 `filingDate`·`lateFilingNotified`도 여기에 든다 */
export const STOCK_FILING_GROUP_FIELDS = [
  "filingViolation",
  "isFraudulent",
  "isInternationalTransaction",
  "originalFiledTax",
  "priorPaidTax",
  "interestSurcharge",
  "fraudulentPortion",
  "manualFilingPenalty",
] as const;
const NON_REPORT_FIELDS = ["filingDate", "lateFilingNotified"] as const;
/** 납부지연 묶음 */
export const STOCK_LATE_GROUP_FIELDS = [
  "unpaidTax",
  "paymentDeadline",
  "actualPaymentDate",
  "manualLatePaymentPenalty",
] as const;

export const STOCK_MANUAL_PENALTY_EXEMPT_NOTICE =
  "비과세로 계산돼 직접 입력한 가산세를 반영하지 않았습니다";
export const STOCK_MANUAL_PENALTY_NOT_LIABLE_NOTICE =
  "납세의무 대상이 아니어서 직접 입력한 가산세를 반영하지 않았습니다";

/**
 * 직접 입력한 항목의 **자동 계산 결과** — 적용 금액은 결과의 가산세 필드에 있고, 자동 계산의
 * 기준금액·조문·고지는 직접 입력 금액 옆에 붙지 않도록 여기에만 둔다.
 */
export type StockManualPenaltyEcho = {
  manualPenalty?: {
    filing?: {
      autoAmount: number;
      penaltyBase?: number;
      ruleRef?: string;
      fraudSplit?: FraudPortionSplit;
      eraNotice?: string;
      lateFiling?: StockLateFilingEcho;
    };
    late?: {
      /** 미납세액·기한이 없어 계산하지 않았으면 생략(0으로 적지 않는다) */
      autoAmount?: number;
      periodNotice?: string;
    };
  };
};

const declares = (i: FilingAxisFields) => i.filingViolation !== undefined && i.filingViolation !== "none";
const hasLateAxis = (i: FilingAxisFields) =>
  i.manualLatePaymentPenalty !== undefined || ((i.unpaidTax ?? 0) > 0 && i.paymentDeadline !== undefined);

function pickFields<K extends keyof FilingAxisFields>(
  source: FilingAxisFields | undefined,
  keys: readonly K[],
): Pick<FilingAxisFields, K> {
  const out = {} as Pick<FilingAxisFields, K>;
  if (!source) return out;
  for (const key of keys) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/**
 * 신고 1건의 가산세 축 — 신고불성실은 위반을 선언한 첫 종목, 납부지연은 그 입력을 든 첫 종목.
 * 둘 다 없으면 `undefined`(가산세 0).
 */
export function mergeStockFilingAxis(inputs: readonly FilingAxisFields[]): FilingAxisFields | undefined {
  const filing = inputs.find(declares);
  const late = inputs.find(hasLateAxis);
  if (!filing && !late) return undefined;
  return {
    ...pickFields(filing, [...STOCK_FILING_GROUP_FIELDS, ...NON_REPORT_FIELDS]),
    ...pickFields(late, STOCK_LATE_GROUP_FIELDS),
  };
}

/** 비교용 값 — 생략과 0이 같은 칸, 다른 칸, 불리언, 날짜를 가른다 */
function comparable(item: FilingAxisFields, field: keyof FilingAxisFields): unknown {
  const v: unknown = item[field];
  switch (field) {
    case "originalFiledTax":
    case "priorPaidTax":
    case "interestSurcharge":
    case "unpaidTax":
      return v ?? 0;
    case "isFraudulent":
    case "isInternationalTransaction":
    case "lateFilingNotified":
      return v ?? false;
    case "filingDate":
    case "paymentDeadline":
    case "actualPaymentDate":
      // ⑫ 출력은 문자열, 엔진 입력은 Date — 같은 날이면 같다
      if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
      return typeof v === "string" ? v.slice(0, 10) : "";
    default:
      return v;
  }
}

/**
 * 직접 API의 상충 — 같은 신고서에 서로 다른 가산세 값이 실린 종목과 칸.
 * `none`·생략 종목이 섞이는 것은 상충이 아니다.
 */
export function stockFilingUnitConflicts(
  items: readonly FilingAxisFields[],
): { index: number; field: keyof FilingAxisFields }[] {
  const out: { index: number; field: keyof FilingAxisFields }[] = [];
  const compare = (
    participates: (i: FilingAxisFields) => boolean,
    fieldsOf: (first: FilingAxisFields, other: FilingAxisFields) => readonly (keyof FilingAxisFields)[],
  ) => {
    const first = items.findIndex(participates);
    if (first < 0) return;
    items.forEach((item, index) => {
      if (index <= first || !participates(item)) return;
      for (const field of fieldsOf(items[first], item)) {
        if (comparable(item, field) !== comparable(items[first], field)) out.push({ index, field });
      }
    });
  };
  compare(declares, (first, other) =>
    first.filingViolation === "non_report" || other.filingViolation === "non_report"
      ? [...STOCK_FILING_GROUP_FIELDS, ...NON_REPORT_FIELDS]
      : STOCK_FILING_GROUP_FIELDS,
  );
  compare(
    (i) => (i.unpaidTax ?? 0) > 0 || i.manualLatePaymentPenalty !== undefined,
    () => STOCK_LATE_GROUP_FIELDS,
  );
  return out;
}

/** 자동 계산을 끝까지 한 결과 — 직접 입력은 이 위에 덮는다 */
export interface StockAutoPenalty {
  filing: number;
  late: number;
  penaltyBase?: number;
  ruleRef: string;
  fraudSplit?: FraudPortionSplit;
  lateFilingEcho?: StockLateFilingEcho;
}

export type StockAppliedPenalty = StockAutoPenalty & StockManualPenaltyEcho;

/**
 * 직접 입력 덮어쓰기. 값이 있으면 `0`도 값이고 10원 미만은 버린다(국고금 관리법 §47①).
 * 신고불성실은 위반 선언이 있어야 적용하고, 납부지연은 미납세액·기한이 없어도 적용한다.
 */
export function applyStockManualPenalty(
  axis: FilingAxisFields,
  auto: StockAutoPenalty,
): StockAppliedPenalty {
  const manualFiling = declares(axis) ? axis.manualFilingPenalty : undefined;
  const manualLate = axis.manualLatePaymentPenalty;
  if (manualFiling === undefined && manualLate === undefined) return auto;

  const manualPenalty: NonNullable<StockManualPenaltyEcho["manualPenalty"]> = {};
  const applied: StockAppliedPenalty = { ...auto, manualPenalty };

  if (manualFiling !== undefined) {
    applied.filing = floorTen(manualFiling);
    applied.ruleRef = "";
    delete applied.penaltyBase;
    delete applied.fraudSplit;
    delete applied.lateFilingEcho;
    manualPenalty.filing = {
      autoAmount: auto.filing,
      ...(auto.penaltyBase ? { penaltyBase: auto.penaltyBase } : {}),
      ...(auto.ruleRef ? { ruleRef: auto.ruleRef } : {}),
      ...(auto.fraudSplit ? { fraudSplit: auto.fraudSplit } : {}),
      ...(auto.lateFilingEcho ? { lateFiling: auto.lateFilingEcho } : {}),
    };
  }
  if (manualLate !== undefined) {
    applied.late = floorTen(manualLate);
    const computable = (axis.unpaidTax ?? 0) > 0 && axis.paymentDeadline !== undefined;
    manualPenalty.late = computable ? { autoAmount: auto.late } : {};
  }
  return applied;
}

/**
 * 시기·기간 고지의 자리 — 직접 입력한 항목의 고지는 `manualPenalty` 안으로 옮기고, 아니면 최상위에 둔다.
 * `eraNotice`는 **자동 금액** 기준으로 만든 것을 넘긴다.
 */
export function routeStockPenaltyNotices(
  manualPenalty: StockManualPenaltyEcho["manualPenalty"],
  notices: { eraNotice?: string; periodNotice?: string },
): StockManualPenaltyEcho & { eraNotice?: string; periodNotice?: string } {
  const { eraNotice, periodNotice } = notices;
  const filing = manualPenalty?.filing;
  const late = manualPenalty?.late;
  return {
    ...(manualPenalty
      ? {
          manualPenalty: {
            ...(filing ? { filing: { ...filing, ...(eraNotice ? { eraNotice } : {}) } } : {}),
            ...(late ? { late: { ...late, ...(periodNotice ? { periodNotice } : {}) } } : {}),
          },
        }
      : {}),
    ...(!filing && eraNotice ? { eraNotice } : {}),
    ...(!late && periodNotice ? { periodNotice } : {}),
  };
}
