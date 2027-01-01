/**
 * 주식 양도세 — «신고 전체에 하나»인 값 (다종목 = 하나의 양도소득과세표준 신고서).
 *
 * `carryFilingFields`는 종목을 확정할 때 한 번만 승계한다. 그 뒤에 편집기에서 바꾼 값이 확정 종목에 닿지 않으면
 * 종목마다 신고일·가산세가 갈리고, 앞 종목의 옛 값이 세액과 ⑧ 오류를 만든다. store 액션이 이 목록으로 맞춘다
 * (`useEffect` 미러링 아님).
 *
 * 불변식 — 모든 종목의 `STOCK_FILING_UNIT_SYNC_KEYS` 값이 같다. store를 직접 채우는 경로(이력 편집·합산 진입)와
 * rehydrate가 `reconcileStockFilingUnit` 또는 비우기(ST-56)로 이 불변식을 만든다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { StockTransferFormData } from "./calc-wizard-stock-form";

/** 이력 합산 진입 때 기본값으로 되돌리는 가산세 칸 (ST-56 · 국세기본법 §47의2⑤·§47의3⑥) */
export const STOCK_FILING_PENALTY_KEYS = [
  "filingViolation",
  "isFraudulent",
  "isInternationalTransaction",
  "originalFiledTax",
  "priorPaidTax",
  "interestSurcharge",
  "fraudulentPortion",
  "unpaidTax",
  "paymentDeadline",
  "actualPaymentDate",
  "lateFilingNotified",
  "filingPenaltyManual",
  "filingPenaltyManualAmount",
  "latePaymentPenaltyManual",
  "latePaymentPenaltyManualAmount",
] as const;

/** 신고 전체에 하나인 값 — 편집기에서 바꾸면 확정 종목에도 같은 값을 쓴다 */
export const STOCK_FILING_UNIT_SYNC_KEYS = [
  ...STOCK_FILING_PENALTY_KEYS,
  "filingDate",
  "filingType",
  "preliminaryPaidTax",
  "preliminaryPaidLocalTax",
] as const;

/**
 * 편집기 값을 확정 종목에 **덮어도 되는** 값(`editSavedItem`).
 * 가산세 키는 넣지 않는다 — 불변식이 깨진 옛 자료에서 편집기가 「해당 없음」이면 선언이 알림 없이 사라진다.
 */
export const STOCK_FILING_DATE_KEYS = ["filingDate", "lateFilingNotified"] as const;

type SyncValues = Partial<Pick<StockTransferFormData, (typeof STOCK_FILING_UNIT_SYNC_KEYS)[number]>>;

/** `source`에 들어 있는 `keys`(기본: 동기화 키)만 뽑는다 — 하나도 없으면 `undefined` */
export function pickStockFilingUnitSync(
  source: Partial<StockTransferFormData>,
  keys: readonly (typeof STOCK_FILING_UNIT_SYNC_KEYS)[number][] = STOCK_FILING_UNIT_SYNC_KEYS,
): SyncValues | undefined {
  const picked = Object.fromEntries(
    keys.filter((k) => source[k] !== undefined).map((k) => [k, source[k]]),
  ) as SyncValues;
  return Object.keys(picked).length > 0 ? picked : undefined;
}

export function applyStockFilingUnitSync(
  items: StockTransferFormData[],
  values: SyncValues | undefined,
): StockTransferFormData[] {
  return values ? items.map((item) => ({ ...item, ...values })) : items;
}

// ============================================================
// 옛 세션·이력 맞춤 (ST-55 — 설계 `stock-review-high-E.ui.design.md` 4절)
// ============================================================

/** 신고불성실 묶음의 선택 값 — 위반을 선언한 첫 종목의 값을 쓴다 */
const FILING_CHOICE_KEYS = [
  "filingViolation",
  "isFraudulent",
  "isInternationalTransaction",
  "lateFilingNotified",
  "filingPenaltyManual",
  "filingPenaltyManualAmount",
] as const;
/** 신고불성실 묶음의 금액 — 같은 위반을 선언한 종목 중 칸마다 처음 적힌 값 */
const FILING_AMOUNT_KEYS = ["originalFiledTax", "priorPaidTax", "interestSurcharge", "fraudulentPortion"] as const;
/** 납부지연 묶음 — 한 종목의 값을 통째로 쓴다 */
const LATE_KEYS = [
  "unpaidTax",
  "paymentDeadline",
  "actualPaymentDate",
  "latePaymentPenaltyManual",
  "latePaymentPenaltyManualAmount",
] as const;

type PenaltyKey =
  | (typeof FILING_CHOICE_KEYS)[number]
  | (typeof FILING_AMOUNT_KEYS)[number]
  | (typeof LATE_KEYS)[number];

const PENALTY_LABELS: Record<PenaltyKey, string> = {
  filingViolation: "신고 위반 여부",
  isFraudulent: "부정행위 동반",
  isInternationalTransaction: "역외거래 + 부정행위",
  lateFilingNotified: "결정할 것을 미리 알고 신고",
  filingPenaltyManual: "신고불성실가산세 직접 입력",
  filingPenaltyManualAmount: "신고불성실가산세 (직접 입력)",
  originalFiledTax: "당초 신고세액",
  priorPaidTax: "기납부세액",
  interestSurcharge: "이자상당가산액",
  fraudulentPortion: "부정행위로 인한 과소신고분",
  unpaidTax: "미납·과소납부세액",
  paymentDeadline: "법정납부기한",
  actualPaymentDate: "실제 납부일",
  latePaymentPenaltyManual: "납부지연가산세 직접 입력",
  latePaymentPenaltyManualAmount: "납부지연가산세 (직접 입력)",
};
const VIOLATION_LABELS = { none: "해당 없음", under_report: "과소신고", non_report: "무신고" } as const;

/** 같은 값인지 가르는 형태 — 금액의 0·빈값은 같고, 켜지 않은 직접 입력 금액은 보지 않는다 */
function normalizedValue(f: StockTransferFormData, key: PenaltyKey): unknown {
  switch (key) {
    case "originalFiledTax":
    case "priorPaidTax":
    case "interestSurcharge":
    case "unpaidTax":
      return parseAmount(f[key] ?? "");
    case "fraudulentPortion":
      return (f[key] ?? "").trim() === "" ? "" : parseAmount(f[key]);
    case "filingPenaltyManualAmount":
      return f.filingPenaltyManual && f[key].trim() !== "" ? parseAmount(f[key]) : "";
    case "latePaymentPenaltyManualAmount":
      return f.latePaymentPenaltyManual && f[key].trim() !== "" ? parseAmount(f[key]) : "";
    default:
      return f[key];
  }
}

/** 사용자가 적었다고 볼 값 — 기본값(해당 없음·OFF·빈 금액)은 버려도 알릴 것이 없다 */
function isEntered(f: StockTransferFormData, key: PenaltyKey): boolean {
  const v = normalizedValue(f, key);
  if (key === "filingViolation") return v !== "none";
  if (key === "fraudulentPortion" || key.endsWith("ManualAmount")) return v !== "";
  return v !== 0 && v !== "" && v !== false;
}

function displayValue(f: StockTransferFormData, key: PenaltyKey): string {
  const v = normalizedValue(f, key);
  if (key === "filingViolation") return VIOLATION_LABELS[f.filingViolation] ?? VIOLATION_LABELS.none;
  if (typeof v === "boolean") return v ? "예" : "아니요";
  if (typeof v === "number") return v.toLocaleString("ko-KR");
  return v === "" ? "입력 안 함" : String(v);
}

/** 맞춘 결과를 알리는 안내 — 가산세 값(무신고면 신고일도)이 종목 사이에 달랐을 때만 만든다 */
export interface StockFilingUnitNotice {
  /** 전 종목에 적용한 값 */
  adopted: { label: string; value: string }[];
  /** 쓰지 않은 값 — 어느 종목에 있던 것인지 함께 */
  dropped: { itemName: string; label: string; value: string }[];
}

export interface StockFilingUnitState {
  formData: StockTransferFormData;
  savedItems: StockTransferFormData[];
  notice: StockFilingUnitNotice | null;
}

const pick = <K extends keyof StockTransferFormData>(
  f: StockTransferFormData,
  keys: readonly K[],
): Pick<StockTransferFormData, K> =>
  Object.fromEntries(keys.map((k) => [k, f[k]])) as Pick<StockTransferFormData, K>;

/**
 * 저장분(sessionStorage·이력)의 종목마다 다른 신고 값을 하나로 맞춘다. 우선순위는 `[편집기, ...확정 종목]`.
 * 위반 선언이나 완전한 납부지연 입력이 한 종목에라도 있으면 남는다 — 가산세가 알림 없이 0이 되지 않는다.
 */
export function reconcileStockFilingUnit(
  savedItems: StockTransferFormData[],
  formData: StockTransferFormData,
): StockFilingUnitState {
  if (savedItems.length === 0) return { formData, savedItems, notice: null };
  const items = [formData, ...savedItems];

  const declared = items.find((f) => f.filingViolation !== "none") ?? formData;
  const sameViolation = items.filter((f) => f.filingViolation === declared.filingViolation);
  const amounts = Object.fromEntries(
    FILING_AMOUNT_KEYS.map((k) => [k, (sameViolation.find((f) => isEntered(f, k)) ?? declared)[k]]),
  ) as Pick<StockTransferFormData, (typeof FILING_AMOUNT_KEYS)[number]>;

  const late =
    items.find((f) => f.latePaymentPenaltyManual || (parseAmount(f.unpaidTax) > 0 && !!f.paymentDeadline)) ??
    items.find((f) => LATE_KEYS.some((k) => isEntered(f, k))) ??
    formData;

  // 무신고 감면율은 신고일로 정해진다 — 무신고를 선언한 종목의 신고일을 먼저 쓴다(국세기본법 §48②)
  const isNonReport = declared.filingViolation === "non_report";
  const filingDate = (isNonReport && declared.filingDate) || (items.find((f) => f.filingDate)?.filingDate ?? "");
  const filingDateDiffers = isNonReport && items.some((f) => f.filingDate && f.filingDate !== filingDate);

  const values = {
    ...pick(declared, FILING_CHOICE_KEYS),
    ...amounts,
    ...pick(late, LATE_KEYS),
    ...pick(formData, ["filingType", "preliminaryPaidTax", "preliminaryPaidLocalTax"]),
    filingDate,
  };
  const aligned = { ...formData, ...values };

  const differing = [...FILING_CHOICE_KEYS, ...FILING_AMOUNT_KEYS, ...LATE_KEYS].filter(
    (k) => new Set(items.map((f) => normalizedValue(f, k))).size > 1,
  );
  // 화면 순번은 확정 종목이 앞(1번부터), 편집기(`items[0]`)가 마지막이다
  const names = items.map((f, i) => f.securityName?.trim() || `${i === 0 ? items.length : i}번째 종목`);
  const notice: StockFilingUnitNotice | null =
    differing.length === 0 && !filingDateDiffers
      ? null
      : {
          adopted: [
            ...differing.map((k) => ({ label: PENALTY_LABELS[k], value: displayValue(aligned, k) })),
            ...(filingDateDiffers ? [{ label: "신고일", value: filingDate }] : []),
          ],
          dropped: items.flatMap((f, i) => [
            ...differing
              .filter((k) => isEntered(f, k) && normalizedValue(f, k) !== normalizedValue(aligned, k))
              .map((k) => ({ itemName: names[i], label: PENALTY_LABELS[k], value: displayValue(f, k) })),
            ...(filingDateDiffers && f.filingDate && f.filingDate !== filingDate
              ? [{ itemName: names[i], label: "신고일", value: f.filingDate }]
              : []),
          ]),
        };

  return { formData: aligned, savedItems: savedItems.map((item) => ({ ...item, ...values })), notice };
}
