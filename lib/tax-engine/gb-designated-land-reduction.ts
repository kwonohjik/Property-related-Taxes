/**
 * 조특법 §77의3 — 개발제한구역 지정에 따른 매수대상 토지등에 대한 양도소득세 감면
 *
 * (KoreanLaw 현행 원문 확정 · 조특법 MST 280409, 시행 2026-07-01)
 *  ① 구역 내 토지 (§17 매수청구 / §20 협의매수), 2028.12.31.까지 양도:
 *     1호 지정일 이전 취득 + 취득~매수까지 소재지 거주 → 40%
 *     2호 매수(청구/협의)일부터 20년 이전 취득 + 거주    → 25%
 *  ② 해제 토지 (협의매수·수용), 2028.12.31.까지, 해제 1년(경제자유구역 5년) 내 사업인정고시 한정:
 *     1호 지정일 이전 취득 + 거주 → 40%  /  2호 고시일−20년 이전 취득 + 거주 → 25%
 *  ③ 상속 토지 = 피상속인 취득일. (§9의 §77⑨ 동형)
 *
 * §133② 종합한도(양도연도별): 2025+ 연간 2억 / 이전 1억 — getInvoluntaryTransferLimits.
 * ⚠️ sunset(2028-12-31)은 **양도일** 기준 (취득기한 아님) — period-check 재사용 금지.
 * ⚠️ 소재지 "거주"의 세부(연접 시·군 등)는 시행령 위임 → 본 엔진은 사용자 확인 boolean(MVP).
 */

import { subYears } from "./utc-date";
import { TRANSFER } from "./legal-codes";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { basicDeductionInClause, clauseReductionsOf, getInvoluntaryTransferLimits } from "./public-expropriation-reduction";
import type { ClauseReduction, ParcelReductionTier, PartClauseBasis, ReductionPartWise } from "./public-expropriation-reduction";
import type { SplitPartKey } from "./transfer-tax-split-part-key";

export const GB_DESIGNATED_LAND_SUNSET = new Date("2028-12-31T23:59:59.999Z");

/** 필지마다(다필지) 또는 토지·건물마다(`unit: "split"`) 취득일이 달라 감면율(40% · 25% · 없음)이 갈린 자산의 감면율별 묶음(감면율 오름차순). */
export interface GbParcelSlices {
  slices: { rate: 0.25 | 0.4; name: string; keys: SplitPartKey[]; income: number; clauseBasis?: PartClauseBasis }[];
  /** 감면이 없는 필지·파트 — 없으면 빈 문자열 */
  excludedName: string;
  unit?: "split";
}

export interface GbDesignatedLandInput {
  /** ①구역 내 / ②해제 후 */
  branch: "in_zone" | "released";
  /** 취득일 (상속 시 피상속인 취득일을 주입 — §77의3③) */
  acquisitionDate: Date;
  /** 개발제한구역 지정일 */
  designationDate: Date;
  /** ①매수청구·협의매수일 / ②사업인정고시일 */
  triggerDate: Date;
  /** ②해제일 (branch="released" 시 필수) */
  releasedDate?: Date;
  /** ②경제자유구역 등 지정 → 해제~고시 허용기간 5년 (기본 1년) */
  freeEconZone?: boolean;
  /** 취득일~triggerDate 소재지 거주 요건 충족 (시행령 위임 세부 — 사용자 확인) */
  residedFromAcqToTrigger: boolean;
  transferDate: Date;
  calculatedTax: number;
  /** 양도소득금액 = 양도차익 − 장기보유특별공제 (기본공제 차감 전) */
  transferIncome: number;
  /** 실제 적용된 기본공제 */
  basicDeduction: number;
  /** 과세표준 = 양도소득금액 − 기본공제 (산출세액 분모) */
  taxBase: number;
  /** 필지별 · 토지·건물별 판정(`buildParcelReductionParts` · `buildSplitReductionParts`) — 있으면 `acquisitionDate` 대신 묶음마다 정한 감면율을 쓴다 */
  parcelSlices?: GbParcelSlices;
}

export interface GbDesignatedLandResult {
  isEligible: boolean;
  reductionRate: 0 | 0.25 | 0.4;
  appliedClause?: "1호" | "2호";
  /**
   * 적용 항 echo — ①구역 내(매수청구·협의매수) / ②해제 후(협의매수·수용). 입력 `branch` 그대로(산식 불변).
   * 두 항의 감면율이 같아 세액으로는 구별되지 않으므로 결과 카드가 인용 항을 가르는 데 쓴다(R-c06-02).
   * 종전 저장 결과에는 없다.
   */
  branch?: GbDesignatedLandInput["branch"];
  /** 감면대상소득 산정 기준 = 양도소득금액 − 기본공제 (감면율 적용 전 base) — 산출과정 표시용 echo */
  taxableIncome?: number;
  /** 감면대상소득금액 = (양도소득금액 − 기본공제) × 감면율 */
  reducibleIncome: number;
  rawReductionAmount: number;
  reductionAmount: number;
  cappedByAnnualLimit: boolean;
  appliedAnnualLimit: number;
  legalBasis: string;
  warnings: string[];
  notEligibleReason?: string;
  /** 다필지 — 필지마다 감면율이 갈렸을 때만. 이때 `reductionRate`·`appliedClause`는 가장 높은 감면율의 값이다(감면율별 내역은 `parcels.tiers`). */
  partWise?: ReductionPartWise;
}

function ineligible(
  reason: string,
  annualLimit: number,
): GbDesignatedLandResult {
  return {
    isEligible: false,
    reductionRate: 0,
    reducibleIncome: 0,
    rawReductionAmount: 0,
    reductionAmount: 0,
    cappedByAnnualLimit: false,
    appliedAnnualLimit: annualLimit,
    legalBasis: TRANSFER.REDUCTION_GB_DESIGNATED_LAND,
    warnings: [],
    notEligibleReason: reason,
  };
}

/** 취득일과 무관한 요건(일몰 · 해제 후 고시 기한 · 거주)을 못 채운 사유. 채웠으면 `undefined`. */
export function gbDesignatedLandGateReason(
  input: Pick<GbDesignatedLandInput, "branch" | "triggerDate" | "releasedDate" | "freeEconZone" | "residedFromAcqToTrigger" | "transferDate">,
): string | undefined {
  if (input.transferDate > GB_DESIGNATED_LAND_SUNSET) {
    return "양도일이 2028-12-31 이후입니다 (§77의3 일몰)";
  }
  // ②항 해제 게이트: 해제일부터 1년(경제자유구역 5년) 내 사업인정고시
  if (input.branch === "released") {
    if (!input.releasedDate) {
      return "해제분은 해제일 입력이 필요합니다";
    }
    const allowedYears = input.freeEconZone ? 5 : 1;
    const cutoff = subYears(input.triggerDate, allowedYears);
    /**
     * §77의3② 단서는 **양방향 창**이다 (CA-05).
     *
     * 「다만, 개발제한구역 **해제일부터** 1년(… 경제자유구역의 지정 등 … 5년) **이내에**
     *  … 사업인정고시가 된 경우에 한정한다」
     *   ⇒ `해제일 ≤ 사업인정고시일 ≤ 해제일 + N년`
     *
     * 종전에는 뒤쪽 경계(`releasedDate < cutoff` = 고시일 ≤ 해제일 + N년)만 봤다.
     * 앞쪽 경계가 없어 **고시가 해제보다 앞선** 입력(`releasedDate > triggerDate`)이 그대로
     * 통과했다 — 실측: 해제 2026-06-01 · 고시 2025-01-01 → 40% 감면(산출세액 1억 기준
     * 40,000,000원)이 부당하게 적용됐다.
     * 조특령 §74②는 5년 창이 열리는 **지역 목록만** 정할 뿐 창의 기산점·방향을 바꾸지 않는다.
     */
    if (input.releasedDate > input.triggerDate) {
      return `사업인정고시일이 해제일보다 앞섭니다 — §77의3② 단서는 해제일부터 ${allowedYears}년 이내 고시된 경우에 한정합니다`;
    }
    if (input.releasedDate < cutoff) {
      return `해제일부터 ${allowedYears}년 이내 사업인정고시 요건 미충족 (§77의3②)`;
    }
  }
  if (!input.residedFromAcqToTrigger) {
    return "취득일~매수/고시일 소재지 거주 요건 미충족";
  }
  return undefined;
}

/** 취득일로 정하는 감면율 — 40%(1호) 우선 → 25%(2호) → 0%. */
export function gbRateByAcquisitionDate(input: Pick<GbDesignatedLandInput, "acquisitionDate" | "designationDate" | "triggerDate">): {
  rate: 0 | 0.25 | 0.4;
  clause?: "1호" | "2호";
  reason?: string;
} {
  // 1호 우선: 지정일 이전 취득 → 40%. 「이전」은 지정일 당일을 포함한다(사용자 확인 2026-12-25 — 종전에는 당일 취득을 뺐다).
  if (input.acquisitionDate <= input.designationDate) {
    return { rate: 0.4, clause: "1호" };
  }
  // 2호: 매수/고시일부터 20년 이전 취득 → 25%
  if (input.acquisitionDate <= subYears(input.triggerDate, 20)) {
    return { rate: 0.25, clause: "2호" };
  }
  return {
    rate: 0,
    reason: "지정일 뒤에 취득했고 매수/고시일부터 20년 이내에 취득한 토지입니다 (비적격)",
  };
}

export function calculateGbDesignatedLandReduction(
  input: GbDesignatedLandInput,
): GbDesignatedLandResult {
  const annualLimit = getInvoluntaryTransferLimits(
    input.transferDate.getUTCFullYear(),
  ).annual;

  if (
    input.calculatedTax <= 0 ||
    input.transferIncome <= 0 ||
    input.taxBase <= 0
  ) {
    return ineligible(
      input.calculatedTax <= 0
        ? "산출세액이 0 이하입니다"
        : input.transferIncome <= 0
          ? "양도소득금액이 0 이하입니다"
          : "과세표준이 0 이하입니다",
      annualLimit,
    );
  }

  const gateReason = gbDesignatedLandGateReason(input);
  if (gateReason) return ineligible(gateReason, annualLimit);
  const top = input.parcelSlices?.slices.at(-1);
  const { rate, clause, reason } = top
    ? { rate: top.rate, clause: top.rate === 0.4 ? ("1호" as const) : ("2호" as const), reason: undefined }
    : gbRateByAcquisitionDate(input);
  if (rate === 0) {
    return ineligible(reason ?? "감면 요건 미충족", annualLimit);
  }

  const warnings: string[] = [];
  // 감면대상소득금액 = (양도소득금액 − 기본공제) × 감면율. 감면세액 = 산출세액 × 감면대상소득금액 / 과세표준 (원 미만 절사)
  const byParcel = input.parcelSlices && reduceByParcelSlices(input, input.parcelSlices);
  const taxableIncome = byParcel?.taxableIncome ?? Math.max(0, input.transferIncome - Math.max(0, input.basicDeduction));
  const reducibleIncome = byParcel?.reducibleIncome ?? applyRate(taxableIncome, rate);
  const rawReductionAmount = byParcel?.amount ?? safeMultiplyThenDivide(input.calculatedTax, reducibleIncome, input.taxBase);

  const cappedByAnnualLimit = rawReductionAmount > annualLimit;
  const reductionAmount = Math.min(rawReductionAmount, annualLimit, input.calculatedTax);
  if (cappedByAnnualLimit) {
    warnings.push(
      `감면세액이 연간 한도 ${annualLimit.toLocaleString("ko-KR")}원을 초과하여 한도로 제한되었습니다 (조특법 §133②)`,
    );
  }

  return {
    isEligible: true,
    reductionRate: rate,
    appliedClause: clause,
    branch: input.branch,
    taxableIncome,
    reducibleIncome,
    rawReductionAmount,
    reductionAmount,
    cappedByAnnualLimit,
    appliedAnnualLimit: annualLimit,
    legalBasis: TRANSFER.REDUCTION_GB_DESIGNATED_LAND,
    warnings,
    ...(byParcel ? { partWise: byParcel.partWise } : {}),
  };
}

/**
 * 감면율별 필지 묶음의 감면 — 기본공제는 감면이 없는 필지, 감면율이 낮은 필지 순으로 받는다(「소득세법」 §103② · 부동산거래관리과-0893).
 * 감면 필지의 호가 따로 있으면 묶음마다 그 호의 산출세액·과세표준으로 산정하고(재산세과-3820), 아니면 자산 전체의 값으로 한 번에 산정한다.
 */
function reduceByParcelSlices(input: GbDesignatedLandInput, parcels: GbParcelSlices) {
  let room = input.transferIncome;
  const incomes = parcels.slices.map((s) => {
    const income = Math.min(Math.max(0, s.income), room);
    room -= income;
    return income;
  });
  const basicDeduction = Math.max(0, input.basicDeduction);
  let left = basicDeduction - Math.min(basicDeduction, room);
  const clauseRows: ClauseReduction[] = [];
  const tiers = parcels.slices.map((s, i): ParcelReductionTier => {
    const income = incomes[i];
    const basis = s.clauseBasis && s.clauseBasis.taxBase > 0 ? s.clauseBasis : undefined;
    const basic = s.clauseBasis ? basicDeductionInClause(s.clauseBasis, income) : Math.min(left, income); // 호별 산정이면 세액 계산이 실제로 준 기본공제(한도 때문에 순서가 바뀔 수 있다)
    left -= Math.min(left, basic);
    const reducibleIncome = applyRate(income - basic, s.rate);
    if (basis) {
      const { calculatedTax, taxBase } = basis;
      clauseRows.push(...(clauseReductionsOf(basis, s.rate) ?? [{ calculatedTax, taxBase, reducibleIncome, amount: safeMultiplyThenDivide(calculatedTax, reducibleIncome, taxBase) }]));
    }
    return { rate: s.rate, name: s.name, keys: s.keys, income, basicDeduction: basic, reducibleIncome };
  });
  const sum = (pick: (t: ParcelReductionTier) => number) => tiers.reduce((s, t) => s + pick(t), 0);
  const reducibleIncome = sum((t) => t.reducibleIncome);
  const partWise: ReductionPartWise = {
    eligiblePart: parcels.unit ?? "parcels",
    parcels: { eligibleKeys: tiers.flatMap((t) => t.keys), eligibleName: tiers.map((t) => t.name).join(", "), excludedName: parcels.excludedName, tiers },
    eligibleIncome: sum((t) => t.income),
    excludedIncome: room,
    basicDeductionOnExcluded: Math.max(0, basicDeduction - sum((t) => t.basicDeduction)),
    ...(clauseRows.length > 0 ? { clauseReductions: clauseRows } : {}),
  };
  return {
    taxableIncome: sum((t) => t.income - t.basicDeduction),
    reducibleIncome,
    amount: clauseRows.length > 0 ? clauseRows.reduce((s, c) => s + c.amount, 0) : safeMultiplyThenDivide(input.calculatedTax, reducibleIncome, input.taxBase),
    partWise,
  };
}
