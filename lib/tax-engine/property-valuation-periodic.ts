/**
 * 정기금을 받을 권리 평가 (상증법 §65①·상증령 §62·상증칙 §19의2③)
 *   유기정기금(1호): Σ 각연도 정기금/(1+r)ⁿ (n=경과연수). 단 1년분×20 초과 불가
 *   무기정기금(2호): 1년분 정기금 × 20
 *   종신정기금(3호): 기대여명 연수(소수점 버림)까지 Σ (제1호 식)
 *   단서: 철회·해지·취소 일시금 > 각호 평가액 → 일시금 (Max)
 *
 * 평가기준일(periodicValuationDate, lib/calc 주입)에 따른 시기 구분:
 *   이자율 r — 2017.3.10.~ 3%(상증칙 §19의2③, 부칙 제605호 §2) / 2016.3.21.~ 3.5%(§19의2②, 부칙 제557호 §2)
 *              / 2004.1.1.~ 6.5%(§19의2② 고시 이자율 — 국세청 고시 제2004-3호·제2009-30호, 기획재정부고시 제2010-21호.
 *              값은 교재 개정연혁 표 기준, 고시 원문은 법제처 DB에 없어 미대조)
 *   일시금 단서 — 2019.2.12. 이후 상속개시·증여분 평가부터(상증령 부칙 제29533호 §10). 그 전은 각호 평가액
 *   종신 연수 — 2011.1.1. 이후 기대여명(상증령 부칙 제22579호 §2) / 그 전은 75세까지의 기간(2003.12.30. 개정 3호)
 *   2003.12.31. 이전 — 종전 §62(잔존기간별 율·연령별 연수)라 이 엔진 범위 밖(검증 단계 차단)
 *   평가기준일 미주입 — 현행(3%·일시금 단서 적용)
 *
 * ⚠️ 20배 cap은 유기정기금 전용 — 신탁수익권(§61)·무기·종신에는 미적용.
 *   매월 수령 종신정기금(재산세과-313, 2011.6.29.): 첫 1년분 단순합 + 1년 이후분 n=1..(기대여명−1) 현가합.
 *     기대여명 기준 해석이라 2011.1.1. 이후분에만 적용(그 전 75세까지 구간은 연 단위).
 *
 * property-valuation.ts에서 분리 (800줄 정책). evaluateEstateItem dispatch가 호출.
 * 잔존연수(periodicRemainingYears)는 lib/calc가 resolvePeriodicYears로 합성 주입.
 */

import { VALUATION } from "./legal-codes";
import { pvAtRate, resolveAnnuityYears, SURRENDER_PROVISO_START, type AnnualRate } from "./valuation-annuity-core";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import { LIFE_TABLE_BASIS_NOTICE, resolveLifeTable, type LifeTableData } from "./life-expectancy";
import type {
  EstateItem,
  PropertyValuationResult,
  CalculationStep,
} from "./types/inheritance-gift.types";

/** 현행 §62(2003.12.30. 개정) 적용 시작 — 그 전 평가기준일은 범위 밖 */
export const PERIODIC_CURRENT_RULE_START = "2004-01-01";
/** 종신정기금 기대여명 적용 시작 — 그 전은 75세까지 */
export const PERIODIC_LIFE_EXPECTANCY_START = "2011-01-01";

export interface PeriodicRateEra extends AnnualRate {
  from: string;
  /** 표시용 — "3%" */
  label: string;
  /** 표시용 — "1.03" */
  base: string;
  /** 근거 고시 원문 미대조 (6.5%) — 결과·입력 화면에 확인 필요 안내 */
  unverified?: boolean;
}

/** 시작일 내림차순 */
const PERIODIC_RATE_ERAS: readonly PeriodicRateEra[] = [
  { from: "2017-03-10", numer: 30, denom: 1000, label: "3%", base: "1.03" },
  { from: "2016-03-21", numer: 35, denom: 1000, label: "3.5%", base: "1.035" },
  { from: PERIODIC_CURRENT_RULE_START, numer: 65, denom: 1000, label: "6.5%", base: "1.065", unverified: true },
];

/**
 * 2004.1.1.~2016.3.20. 고시 이자율 6.5% — 교재 개정연혁 표 값으로 계산하되, 고시 원문을 대조하지 못했음을 알린다
 * (2026-12-06 법제처 행정규칙·조세심판원·판례 검색에서 원문 미발견 — 사용자 결정 2026-12-07: 안내 후 계산).
 * 엔진 warnings(결과 화면)와 입력 카드가 같은 문구를 쓴다.
 */
export const PERIODIC_RATE_UNVERIFIED_NOTICE =
  "확인 필요: 2004.1.1.~2016.3.20. 상속·증여분 이자율 연 6.5%는 교재 개정연혁 표의 값입니다. 근거 고시(국세청 고시 제2004-3호·제2009-30호, 기획재정부고시 제2010-21호) 원문은 확인하지 못했습니다.";

/** 평가기준일(YYYY-MM-DD) → 이자율. 미입력=현행 3%. 2003.12.31. 이전=null(범위 밖) */
export function resolvePeriodicRate(valuationDateISO?: string): PeriodicRateEra | null {
  if (!valuationDateISO) return PERIODIC_RATE_ERAS[0];
  const date = valuationDateISO.slice(0, 10);
  return PERIODIC_RATE_ERAS.find((e) => date >= e.from) ?? null;
}

function toISODate(v: Date | string | undefined): string | undefined {
  if (!v) return undefined;
  return (v instanceof Date ? v.toISOString() : v).slice(0, 10);
}

/**
 * §62 연수 — 종신 & 2011.1.1. 전 평가기준일이면 75세까지(75 − 나이, 75세 이상 0 — 재산세과-274),
 * 그 밖은 resolveAnnuityYears(무기 20·종신 기대여명 floor·유기 만기−평가기준일). override 최우선.
 */
export function resolvePeriodicYears(item: EstateItem, valuationDateISO?: string): number {
  const kind = item.periodicAnnuityType ?? "finite";
  const date = valuationDateISO?.slice(0, 10);
  if (
    kind === "lifetime" &&
    item.periodicRemainingYearsOverride == null &&
    date &&
    date < PERIODIC_LIFE_EXPECTANCY_START
  ) {
    const age = item.periodicBeneficiaryAge;
    return age == null ? 0 : Math.max(0, Math.floor(75 - age));
  }
  return resolveAnnuityYears({
    kind,
    override: item.periodicRemainingYearsOverride,
    maturityDate: item.periodicMaturityDate,
    valuationDate: valuationDateISO,
    gender: item.periodicBeneficiaryGender,
    age: item.periodicBeneficiaryAge,
  });
}

export function evaluatePeriodicPayment(item: EstateItem): PropertyValuationResult {
  if (item.category !== "periodic_payment") {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "evaluatePeriodicPayment: 정기금받을권리 자산이 아닙니다.",
    );
  }

  const valuationISO = toISODate(item.periodicValuationDate);
  const rate = resolvePeriodicRate(valuationISO);
  if (!rate) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      "2003.12.31. 이전 상속·증여분 정기금은 종전 상증령 §62(잔존기간별 율·연령별 연수)로 평가하며 이 계산기는 지원하지 않습니다.",
    );
  }

  const type = item.periodicAnnuityType ?? "finite";
  const annual = Math.max(0, item.periodicAnnualAmount ?? 0);
  const cap = annual * 20; // §62 1호 단서·2호 — 1년분 × 20

  const breakdown: CalculationStep[] = [
    { label: "1년분 정기금액", amount: annual, lawRef: VALUATION.PERIODIC_PAYMENT },
  ];

  let body: number;
  let lifeTableUsed: LifeTableData | null = null;
  if (type === "perpetual") {
    // §62 2호 무기정기금 = 1년분 × 20
    body = cap;
    breakdown.push({ label: "무기정기금 평가 (1년분 × 20, §62 2호)", amount: body, lawRef: VALUATION.PERIODIC_PAYMENT });
  } else {
    // 유기(finite)·종신(lifetime) — ordinary annuity n=1..N 현가합
    const N = Math.max(0, Math.floor(item.periodicRemainingYears ?? 0));
    // 재산세과-313(2011.6.29.)은 기대여명(2011.1.1.~) 기준 해석 — 75세까지 구간(그 전)에는 근거가 없어 연 단위로 본다
    const lifeExpectancyEra = !valuationISO || valuationISO >= PERIODIC_LIFE_EXPECTANCY_START;
    const monthly = type === "lifetime" && lifeExpectancyEra && item.periodicPaymentFrequency === "monthly";
    let pv = 0;
    let lastN = N;
    if (monthly && N > 0) {
      // 재산세과-313: 첫 회 수령일부터 1년 미만 기간분 단순합 + 1년 이후분 경과연수 n=1..(기대여명−1)
      pv += annual;
      lastN = N - 1;
      breakdown.push({
        label: "첫 회 수령일부터 1년 안에 받을 금액 (단순 합계, 매월 수령 — 재산세과-313)",
        amount: annual,
        lawRef: VALUATION.PERIODIC_PAYMENT,
      });
    }
    for (let n = 1; n <= lastN; n++) {
      const term = pvAtRate(annual, n, rate);
      pv += term;
      breakdown.push({
        label: `${n}년차 정기금 현재가치 (정기금 ÷ ${rate.base}의 ${n}제곱)`,
        amount: term,
        lawRef: VALUATION.ANNUITY_RATE,
      });
    }
    if (type === "finite") {
      // §62 1호 단서 — 1년분 × 20 한도
      const capped = Math.min(pv, cap);
      breakdown.push({
        label:
          capped < pv
            ? `유기정기금 평가 (이자율 연 ${rate.label} 현가합 ${pv.toLocaleString("ko-KR")} → 1년분×20 한도 적용, §62 1호 단서)`
            : `유기정기금 평가 (이자율 연 ${rate.label} 현가합, §62 1호)`,
        amount: capped,
        lawRef: VALUATION.PERIODIC_PAYMENT,
      });
      body = capped;
    } else {
      // 종신(§62 3호) — 기대여명(2011.1.1. 전 75세까지) 현가합, 20배 cap 미적용
      const pre2011 = !!valuationISO && valuationISO < PERIODIC_LIFE_EXPECTANCY_START;
      // 직접 입력 없이 생명표로 연수를 정했으면 어느 해 표인지 밝힌다
      lifeTableUsed = !pre2011 && item.periodicRemainingYearsOverride == null ? resolveLifeTable(valuationISO) : null;
      const yearsBasis = pre2011
        ? "75세까지"
        : lifeTableUsed
          ? `기대여명(${lifeTableUsed.year}년 생명표)`
          : "기대여명(직접 입력)";
      breakdown.push({
        label: `종신정기금 평가 (${yearsBasis} ${N}년 · 이자율 연 ${rate.label} 현가합, §62 3호)`,
        amount: pv,
        lawRef: VALUATION.PERIODIC_PAYMENT,
      });
      body = pv;
    }
  }

  const surrender = Math.max(0, item.periodicSurrenderValue ?? 0);
  const surrenderInForce = !valuationISO || valuationISO >= SURRENDER_PROVISO_START;
  const surrenderApplied = surrenderInForce && surrender > body;
  const valuatedAmount = surrenderApplied ? surrender : body;
  const warnings: string[] = [];
  if (surrenderApplied) {
    breakdown.push({
      label: "해지·철회 일시금 (§62 본문 단서 — 평가액보다 큼)",
      amount: surrender,
      lawRef: VALUATION.PERIODIC_PAYMENT,
    });
    warnings.push("해지일시금이 평가액보다 커 일시금 적용(§62 본문 단서)");
  } else if (!surrenderInForce && surrender > body) {
    warnings.push(
      "2019.2.12. 전 상속·증여분이라 해지·철회 일시금 단서(§62 본문 단서)를 적용하지 않았습니다(상증령 부칙 제29533호 §10).",
    );
  }
  // 무기정기금(1년분×20)은 이자율을 쓰지 않는다
  if (rate.unverified && type !== "perpetual") warnings.push(PERIODIC_RATE_UNVERIFIED_NOTICE);
  if (lifeTableUsed) warnings.push(LIFE_TABLE_BASIS_NOTICE);

  return {
    estateItemId: item.id,
    method: "standard_price",
    valuatedAmount,
    breakdown,
    warnings,
  };
}
