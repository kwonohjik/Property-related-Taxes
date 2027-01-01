/**
 * 비상장주식 ② 평가차액 — 계정과목별 상증법 평가액 계산 (계획서 docs/00-pm/unlisted-eval-delta-account-methods.plan.md)
 *
 * 평가차액 행(`EvaluationDeltaRow.calc`)의 입력으로 평가액을 도출하는 무의존 leaf. `resolveEvaluationDelta`가
 * 이 값으로 `evaluationAmount`를 바꾸므로 화면·별지·PDF·엔진이 같은 값을 쓴다.
 * - 던지지 않는다: 입력이 모자라면 `incomplete`(칸·문구) — ⑧·⑫·화면이 같은 문구를 쓰고, 엔진 strict만 throw한다.
 * - 장부가액 하한(§55① 후단) 대상 여부는 `isAccountCalcFloorKind` 한 곳이 정한다.
 */

import { multiplyByArea, round2 } from "../area-utils";
import { resolveReceivableDiscountRate } from "../data/gift-deemed-rates";
import { fxViolation, toKrwOrNull } from "../fx-krw";
import { VALUATION } from "../legal-codes";
import { depositLawRef } from "../inheritance-gift-2028";
import {
  discountInstallments,
  RECEIVABLE_FIVE_YEAR_START,
  resolveReceivableRecoveryYears,
  resolveReceivableThresholdYears,
} from "../property-valuation-receivable";
import { applyRateFraction, decimalizeRatio } from "../tax-utils";
import { addYears, parseISO } from "../utc-date";

export const ASSET_CALC_KINDS = [
  "deposit",
  "receivable",
  "receivable_pv",
  "land",
  "building",
  "structure",
  "presale_building",
  "presale_land",
  "intangible",
  "fx_asset",
] as const;
export const LIABILITY_CALC_KINDS = ["bond", "loan", "presale_income", "fx_liability"] as const;
export const ACCOUNT_CALC_KINDS = [...ASSET_CALC_KINDS, ...LIABILITY_CALC_KINDS] as const;
export type AccountCalcKind = (typeof ACCOUNT_CALC_KINDS)[number];

/** 계정 계산 입력 — 입력 중인 빈 칸을 허용하는 평평한 객체. 금액은 정수 원, 날짜는 YYYY-MM-DD 문자열 */
export interface AccountCalc {
  kind: AccountCalcKind;
  /** 예입총액 · 채권 원본(대손충당금 차감 전) · 차입금 원본 · 사채 액면금액 · 5년 간주 입회금·보증금 원본 */
  principal?: number;
  /** 평가기준일까지의 미수이자(부채는 미지급이자) */
  accruedInterest?: number;
  /** 예금 — 원천징수세액 상당액 */
  withholdingTax?: number;
  /** 채권 — 평가기준일 현재 회수불가능한 금액(영 §58② 단서) */
  uncollectible?: number;
  /** 장기채권 — 연도별 회수금액(원본 + 이자상당액) */
  schedule?: { recoverDate: string; amount: number }[];
  /** 장기채권 — 회수기간이 정해지지 않은 시설물이용권 입회금·보증금(5년 간주) */
  termUndetermined?: boolean;
  /** 장기채권 — 회사정리절차 등으로 채권 내용이 변경됨(회수기간과 무관하게 현재가치) */
  contentChanged?: boolean;
  /** 토지 — 소재지 지번(개별공시지가 조회용) */
  jibun?: string;
  area?: number;
  unitPrice?: number;
  /** 건물 기준시가 */
  standardValue?: number;
  /** 구축물 — 재취득가액등 산정이 어려워 지방세 시가표준액을 쓴다(영 §51④ 단서) */
  useLocalStandard?: boolean;
  localStandardValue?: number;
  replacementCost?: number;
  /** 구축물 감가상각비상당액 · 무체재산권 법인세법상 감가상각비 */
  depreciation?: number;
  /** 분양 중 건물·부수토지 분양가액 */
  saleAmount?: number;
  /** 작업진행률(%) — 소수 2자리까지 */
  progressPct?: number;
  acquisitionCost?: number;
  /** 무체재산권 — 장래의 경제적 이익 등을 고려한 평가액(법 §64 2호) */
  futureIncomeValue?: number;
  foreignAmount?: number;
  exchangeRate?: number;
  /** 익금에 산입한 분양수입금액 — 직전 사업연도까지 / 이후 평가기준일까지 */
  recognizedPrior?: number;
  recognizedCurrent?: number;
  /** 임대료 등 환산가액(법 §61⑤) — 토지·건물·구축물 */
  rentalValue?: number;
  /** 담보 채권액 등(법 §66) — 자산 계정 */
  securedAmount?: number;
}

export interface AccountCalcLine {
  label: string;
  amount: number;
}

export type AccountCalcOutcome =
  | { status: "computed"; value: number; lines: AccountCalcLine[]; lawRef: string }
  | { status: "incomplete"; field: keyof AccountCalc; message: string };

const FLOOR_KINDS: ReadonlySet<AccountCalcKind> = new Set(["land", "building", "structure", "fx_asset"]);

/**
 * §55① 후단 장부가액 하한을 따지는 계정인가.
 * - 예금·장기채권: 평가액이 장부가액보다 적어도 정당한 사유가 있는 것으로 본다(서면4팀-133, 2004.2.25.).
 * - 채권: 회수불가능분을 빼지 않으면 원본이 장부가액 이상이고, 빼는 것은 영 §58② 단서가 정한다.
 * - 무체재산권: 평가액이 「취득가액 − 감가상각비」 이상이다(법 §64). 분양 중 자산: 시가 평가라 후단 대상이 아니다.
 */
export function isAccountCalcFloorKind(kind: AccountCalcKind): boolean {
  return FLOOR_KINDS.has(kind);
}

export function accountCalcSide(kind: AccountCalcKind): "asset" | "liability" {
  return (ASSET_CALC_KINDS as readonly string[]).includes(kind) ? "asset" : "liability";
}

/** 임대료 등 환산가액(법 §61⑤)을 비교하는 계정 */
export function hasRentalComparison(kind: AccountCalcKind): boolean {
  return kind === "land" || kind === "building" || kind === "structure";
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const incomplete = (field: keyof AccountCalc, message: string): AccountCalcOutcome => ({ status: "incomplete", field, message });

function toISO(v: Date | string | null | undefined): string | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : parseISO(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** 계정 1건의 상증법 평가액 */
export function evaluateAccountCalc(calc: AccountCalc, valuationDate: Date | string | null | undefined): AccountCalcOutcome {
  const base = evaluateBase(calc, toISO(valuationDate));
  if (base.status !== "computed" || accountCalcSide(calc.kind) !== "asset") return base;
  let { value } = base;
  const lines = [...base.lines];
  const compare = (label: string, amount: number | undefined) => {
    if (!amount) return;
    lines.push({ label, amount });
    value = Math.max(value, amount);
  };
  if (hasRentalComparison(calc.kind)) compare("임대료 등 환산가액 (상증법 §61⑤) — 큰 금액 적용", calc.rentalValue);
  compare("담보 채권액 등 (상증법 §66) — 큰 금액 적용", calc.securedAmount);
  return { ...base, value, lines };
}

function evaluateBase(calc: AccountCalc, valISO: string | null): AccountCalcOutcome {
  const interest = calc.accruedInterest ?? 0;
  switch (calc.kind) {
    case "deposit": {
      if (!calc.principal) return incomplete("principal", "예입총액을 입력하세요.");
      const tax = calc.withholdingTax ?? 0;
      if (tax > interest) return incomplete("withholdingTax", "원천징수세액이 미수이자보다 큽니다.");
      return {
        status: "computed",
        value: calc.principal + interest - tax,
        lines: [
          { label: "예입총액", amount: calc.principal },
          { label: "(+) 미수이자", amount: interest },
          { label: "(−) 원천징수세액", amount: -tax },
        ],
        lawRef: depositLawRef(valISO ?? undefined),
      };
    }
    case "receivable": {
      if (!calc.principal) return incomplete("principal", "채권 원본(대손충당금을 빼기 전 금액)을 입력하세요.");
      const bad = calc.uncollectible ?? 0;
      if (bad > calc.principal) return incomplete("uncollectible", "회수불가능한 금액이 채권 원본보다 큽니다.");
      return {
        status: "computed",
        value: calc.principal - bad + interest,
        lines: [
          { label: "채권 원본 (대손충당금 차감 전)", amount: calc.principal },
          { label: "(−) 회수불가능한 금액", amount: -bad },
          { label: "(+) 미수이자", amount: interest },
        ],
        lawRef: VALUATION.RECEIVABLE,
      };
    }
    case "receivable_pv":
      return evaluateReceivablePv(calc, valISO);
    case "land": {
      if (!calc.area) return incomplete("area", "토지 면적을 입력하세요.");
      if (!calc.unitPrice) return incomplete("unitPrice", "개별공시지가를 입력하세요.");
      const value = multiplyByArea(calc.unitPrice, round2(calc.area));
      return {
        status: "computed",
        value,
        lines: [{ label: `개별공시지가 ${won(calc.unitPrice)} × 면적 ${round2(calc.area)}㎡`, amount: value }],
        lawRef: VALUATION.REAL_ESTATE_SUPP,
      };
    }
    case "building":
      if (!calc.standardValue) return incomplete("standardValue", "건물 기준시가를 입력하세요.");
      return {
        status: "computed",
        value: calc.standardValue,
        lines: [{ label: "건물 기준시가", amount: calc.standardValue }],
        lawRef: VALUATION.REAL_ESTATE_SUPP,
      };
    case "structure": {
      if (calc.useLocalStandard) {
        if (!calc.localStandardValue) return incomplete("localStandardValue", "지방세 시가표준액을 입력하세요.");
        return {
          status: "computed",
          value: calc.localStandardValue,
          lines: [{ label: "지방세 시가표준액 (재취득가액등 산정이 어려운 경우)", amount: calc.localStandardValue }],
          lawRef: VALUATION.STRUCTURE,
        };
      }
      if (!calc.replacementCost) return incomplete("replacementCost", "재취득가액등을 입력하세요.");
      const dep = calc.depreciation ?? 0;
      if (dep > calc.replacementCost) return incomplete("depreciation", "감가상각비상당액이 재취득가액등보다 큽니다.");
      return {
        status: "computed",
        value: calc.replacementCost - dep,
        lines: [
          { label: "재취득가액등", amount: calc.replacementCost },
          { label: "(−) 설치일부터 평가기준일까지 감가상각비상당액", amount: -dep },
        ],
        lawRef: VALUATION.STRUCTURE,
      };
    }
    case "presale_building": {
      if (!calc.saleAmount) return incomplete("saleAmount", "건물 분양가액을 입력하세요.");
      const pct = calc.progressPct;
      const dec = pct ? decimalizeRatio(pct) : null;
      if (!pct || !dec) return incomplete("progressPct", "작업진행률을 입력하세요.");
      if (pct > 100) return incomplete("progressPct", "작업진행률은 100% 이하여야 합니다.");
      if (dec.k > 2) return incomplete("progressPct", "작업진행률은 소수 2자리까지 입력할 수 있습니다.");
      const value = applyRateFraction(calc.saleAmount, Number(dec.n), 100 * 10 ** dec.k);
      return {
        status: "computed",
        value,
        lines: [{ label: `건물 분양가액 ${won(calc.saleAmount)} × 작업진행률 ${pct}%`, amount: value }],
        lawRef: VALUATION.MARKET_VALUE_RANGE,
      };
    }
    case "presale_land":
      if (!calc.saleAmount) return incomplete("saleAmount", "부수토지 분양가액을 입력하세요.");
      return {
        status: "computed",
        value: calc.saleAmount,
        lines: [{ label: "부수토지 분양가액", amount: calc.saleAmount }],
        lawRef: VALUATION.MARKET_VALUE_RANGE,
      };
    case "intangible": {
      if (!calc.acquisitionCost) return incomplete("acquisitionCost", "취득가액을 입력하세요.");
      const dep = calc.depreciation ?? 0;
      if (dep > calc.acquisitionCost) return incomplete("depreciation", "감가상각비가 취득가액보다 큽니다.");
      const net = calc.acquisitionCost - dep;
      const lines: AccountCalcLine[] = [
        { label: "취득가액", amount: calc.acquisitionCost },
        { label: "(−) 취득일부터 평가기준일까지 법인세법상 감가상각비", amount: -dep },
      ];
      if (calc.futureIncomeValue) {
        lines.push({ label: "장래의 경제적 이익 등을 고려한 평가액 — 큰 금액 적용", amount: calc.futureIncomeValue });
      }
      return { status: "computed", value: Math.max(net, calc.futureIncomeValue ?? 0), lines, lawRef: VALUATION.INTANGIBLE_IP };
    }
    case "fx_asset":
    case "fx_liability": {
      if (!calc.foreignAmount) return incomplete("foreignAmount", "외화 금액을 입력하세요.");
      if (!calc.exchangeRate) return incomplete("exchangeRate", "평가기준일의 기준환율 또는 재정환율을 입력하세요.");
      const violation = fxViolation(calc.foreignAmount, calc.exchangeRate);
      const value = toKrwOrNull(calc.foreignAmount, calc.exchangeRate);
      if (violation || value === null) {
        const isRate = violation?.target === "rate";
        return incomplete(isRate ? "exchangeRate" : "foreignAmount", `${isRate ? "환율" : "외화 금액"}: ${violation?.reason ?? "환산할 수 없습니다"}.`);
      }
      return {
        status: "computed",
        value,
        lines: [{ label: `외화 ${calc.foreignAmount.toLocaleString("ko-KR", { maximumFractionDigits: 4 })} × 환율 ${calc.exchangeRate.toLocaleString("ko-KR", { maximumFractionDigits: 4 })}원`, amount: value }],
        lawRef: VALUATION.FOREIGN_CURRENCY,
      };
    }
    case "loan":
    case "bond": {
      const isBond = calc.kind === "bond";
      if (!calc.principal) return incomplete("principal", isBond ? "사채 액면금액을 입력하세요." : "차입금 원본을 입력하세요.");
      return {
        status: "computed",
        value: calc.principal + interest,
        lines: [
          { label: isBond ? "사채 액면금액 (사채할인·할증발행차금 가감 안 함)" : "차입금 원본", amount: calc.principal },
          { label: "(+) 미지급이자", amount: interest },
        ],
        lawRef: isBond ? VALUATION.UNLISTED_NET_ASSET_FORMULA : VALUATION.RECEIVABLE,
      };
    }
    case "presale_income": {
      const prior = calc.recognizedPrior ?? 0;
      const current = calc.recognizedCurrent ?? 0;
      if (prior + current === 0) return incomplete("recognizedPrior", "익금에 산입한 분양수입금액을 입력하세요.");
      return {
        status: "computed",
        value: prior + current,
        lines: [
          { label: "직전 사업연도까지 익금에 산입한 분양수입금액", amount: prior },
          { label: "(+) 이후 평가기준일까지 익금에 산입할 분양수입금액", amount: current },
        ],
        lawRef: VALUATION.UNLISTED_NET_ASSET_FORMULA,
      };
    }
  }
}

/** 장기·변경 채권 — 연도별 회수금액의 현재가치 합계(상증칙 §18의2②1호). 회수기간 요건을 여기서 판정한다 */
function evaluateReceivablePv(calc: AccountCalc, valISO: string | null): AccountCalcOutcome {
  if (!valISO) return incomplete("schedule", "현재가치 할인에는 평가기준일이 필요합니다 — 평가기준일을 먼저 입력하세요.");
  const threshold = resolveReceivableThresholdYears(valISO);
  if (threshold === null) {
    return incomplete("schedule", "2000.12.31. 이전 상속·증여분은 채권을 현재가치로 할인하는 규정이 없습니다 — 「매출채권·대여금 등」으로 계산하세요.");
  }
  const valDate = parseISO(valISO);
  let schedule: { recoverDate: Date | string; amount: number }[];
  if (calc.termUndetermined) {
    if (valISO < RECEIVABLE_FIVE_YEAR_START) {
      return incomplete("termUndetermined", "입회금·보증금 회수기간 5년 간주는 2004.1.1. 이후 상속·증여분부터 적용됩니다.");
    }
    if (!calc.principal) return incomplete("principal", "입회금·보증금 원본을 입력하세요.");
    schedule = [{ recoverDate: addYears(valDate, 5), amount: calc.principal }];
  } else {
    schedule = calc.schedule ?? [];
    if (schedule.length === 0) return incomplete("schedule", "연도별 회수금액을 1건 이상 입력하세요.");
    if (schedule.some((s) => !toISO(s.recoverDate) || !(s.amount > 0))) {
      return incomplete("schedule", "회수 일정마다 회수일과 회수금액(1원 이상)을 입력하세요.");
    }
    if (!calc.contentChanged && resolveReceivableRecoveryYears(schedule, valDate) <= threshold) {
      return incomplete(
        "schedule",
        `회수기간이 ${threshold}년을 넘지 않으면 현재가치로 할인하지 않습니다 — 「매출채권·대여금 등」으로 바꾸거나, 회사정리 등으로 내용이 변경된 채권이면 그 항목을 켜세요.`,
      );
    }
  }
  const rate = resolveReceivableDiscountRate(valISO);
  const pct = (rate.numer * 100) / rate.denom;
  const out = discountInstallments(schedule.map((s) => ({ date: s.recoverDate, amount: s.amount })), valDate, rate);
  return {
    status: "computed",
    value: out.total,
    lines: out.lines.map((l) => ({ label: `${l.dateISO} 회수 ${won(l.amount)} — 할인율 ${pct}%, ${l.n}년`, amount: l.pv })),
    lawRef: VALUATION.RECEIVABLE_DISCOUNT,
  };
}
