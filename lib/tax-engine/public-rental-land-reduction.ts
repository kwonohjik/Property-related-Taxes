/**
 * 조특법 §97의10 — 공공매입임대주택 건설을 목적으로 양도한 토지 감면 (세액감면형 · 소득세법 §90① 산식)
 *
 * 연혁(KoreanLaw 원문 대조 2026-12-24): 2021.3.16. §97의9로 신설(법률 제17926호 · MST 230151) → 2026.1.1. §97의10으로 이동(MST 280409).
 *  - 종전 규정: 100분의 10. 기한은 2022.12.31. → 2024.12.31.(MST 247473) → 2027.12.31.(MST 267555)로 끊김 없이 연장됐다.
 *  - 개정규정(법률 제22152호 · MST 292831): 100분의 15, 2028.12.31.까지.
 *  - 부칙 §59①: 2027.1.1. 전에 양도한 토지는 종전 규정. ②: 2026.8.13.~12.31. 양도로서 2027.1.1. 이후 예정신고 · 확정신고하면 개정규정을 «적용받을 수 있다»(선택).
 *  - §133②: 개정규정 적용분만 §77 계열과 합쳐 연 2억원 · 5개 과세기간 3억원(부칙 §35①). 종전 규정 감면세액은 5년 합산에서 뺀다(부칙 §35③).
 *    ⇒ 두 규정을 **다른 유형 id**로 발행한다. 한도군 · 이력이 id로 갈리므로 같은 해에 둘이 섞여도 종전분이 한도에 들어가지 않는다.
 *
 * 감면 대상은 «토지를 양도함으로써 발생하는 소득»이라 건물분은 뺀다 — 건물 카드 제외는 `general-building-route-cards.ts` `reductionsForCard`,
 * 자산 종류 게이트는 `asset-kind-gate.ts`.
 */
import { safeMultiplyThenDivide, applyRate } from "./tax-utils";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import { getInvoluntaryTransferLimits } from "./public-expropriation-reduction";

/** 개정규정(15%) 적용분 — §133② 한도군 */
export const PUBLIC_RENTAL_LAND = "public_rental_land";
/** 종전 규정(10%) 적용분 — 종합한도 없음. 결과 유형으로만 쓰고 입력 유형은 `public_rental_land` 하나다. */
export const PUBLIC_RENTAL_LAND_PRIOR = "public_rental_land_prior";

const FROM = Date.UTC(2021, 2, 16);
/** §97의9 → §97의10 이동(법률 제21223호) */
const MOVED_FROM = Date.UTC(2026, 0, 1);
const AMENDED_FROM = Date.UTC(2027, 0, 1);
const RETRO_FROM = Date.UTC(2026, 7, 13);
const END_EXCLUSIVE = Date.UTC(2029, 0, 1);

type Answer = "yes" | "no" | "unknown";

/** 부칙 §59② — 2026.8.13.~12.31. 양도(신고 시기와 선택을 묻는 구간) */
export function isPublicRentalLandRetroPeriod(transferDate: Date): boolean {
  const t = transferDate.getTime();
  return t >= RETRO_FROM && t < AMENDED_FROM;
}

export interface PublicRentalLandFacts {
  /** 양수인이 공공주택사업자와 약정한 건설사업자이고, 그 주택을 지을 토지이며, 양도인이 거주자인가 */
  buyerQualified: Answer;
  /** 2027.1.1. 이후 예정신고 · 확정신고 여부 — 신고 단위 값(`filedFrom2027`)을 route 매퍼가 싣는다. 2026.8.13.~12.31. 양도에서만 읽는다. */
  filedFrom2027?: Answer;
  /** 부칙 §59② 선택 — true: 개정규정(15%), false: 종전 규정(10%) */
  applyAmended?: boolean;
}

export interface PublicRentalLandInput extends PublicRentalLandFacts {
  transferDate: Date;
  calculatedTax: number;
  /** 양도소득금액(기본공제 전) */
  transferIncome: number;
  basicDeduction: number;
  taxBase: number;
}

export interface PublicRentalLandResult {
  isEligible: boolean;
  /** 적용 규정 — 개정규정(15%) / 종전 규정(10%) */
  rule?: "amended" | "prior";
  /** 개정규정을 고를 수 있는데(부칙 §59②) 고르지 않아 종전 규정으로 계산했다 */
  amendedNotChosen?: true;
  reductionRate: 0 | 0.1 | 0.15;
  /** 양도소득금액 − 기본공제 (감면율 적용 전 — 표시용) */
  taxableIncome?: number;
  /** (양도소득금액 − 기본공제) × 감면율 */
  reducibleIncome: number;
  rawReductionAmount: number;
  reductionAmount: number;
  cappedByAnnualLimit: boolean;
  /** §133② 연간 한도 — 종전 규정 적용분은 한도가 없어 undefined */
  appliedAnnualLimit?: number;
  legalBasis: string;
  warnings: string[];
  notEligibleReason?: string;
}

const LEGAL_BASIS = TRANSFER_AMENDMENT_2027.PUBLIC_RENTAL_LAND;

function ineligible(reason: string): PublicRentalLandResult {
  return {
    isEligible: false,
    reductionRate: 0,
    reducibleIncome: 0,
    rawReductionAmount: 0,
    reductionAmount: 0,
    cappedByAnnualLimit: false,
    legalBasis: LEGAL_BASIS,
    warnings: [],
    notEligibleReason: reason,
  };
}

function resolveRule(input: PublicRentalLandInput): { rule: "amended" | "prior"; amendedNotChosen?: true; warning?: string } {
  if (input.transferDate.getTime() >= AMENDED_FROM) return { rule: "amended" };
  if (!isPublicRentalLandRetroPeriod(input.transferDate) || input.filedFrom2027 === "no") return { rule: "prior" };
  if (input.filedFrom2027 === "yes") {
    if (input.applyAmended === true) return { rule: "amended" };
    if (input.applyAmended === false) return { rule: "prior" };
    return {
      rule: "prior",
      amendedNotChosen: true,
      warning: "2027.1.1. 이후 예정신고 또는 확정신고를 하면 개정규정(15%)을 선택할 수 있습니다(법률 제22152호 부칙 제59조 ②). 선택하지 않아 종전 규정(10%)으로 계산했습니다 — 확인 필요",
    };
  }
  return {
    rule: "prior",
    warning: "2027.1.1. 이후에 예정신고 또는 확정신고를 하는지 확인하지 못해 종전 규정(10%)으로 계산했습니다. 그렇게 신고하면 개정규정(15%)을 선택할 수 있습니다(법률 제22152호 부칙 제59조 ②) — 확인 필요",
  };
}

export function calculatePublicRentalLandReduction(input: PublicRentalLandInput): PublicRentalLandResult {
  const t = input.transferDate.getTime();
  if (t < FROM) return ineligible("2021.3.16. 전에 양도한 토지에는 이 감면이 없습니다(법률 제17926호로 신설)");
  if (t >= END_EXCLUSIVE) return ineligible("양도일이 2028.12.31. 후입니다 — 감면 기한이 지났습니다");
  if (input.buyerQualified === "no")
    return ineligible("양수인이 공공주택사업자와 약정한 공공매입임대주택 건설사업자가 아니거나, 주택 건설을 위한 토지가 아니거나, 양도인이 거주자가 아닙니다");
  if (input.buyerQualified !== "yes")
    return ineligible("양수인이 공공주택사업자와 약정한 공공매입임대주택 건설사업자인지 확인하지 못해 감면하지 않았습니다 — 확인 필요");
  if (input.calculatedTax <= 0 || input.transferIncome <= 0 || input.taxBase <= 0) return ineligible("산출세액 또는 양도소득금액이 0 이하입니다");

  const { rule, amendedNotChosen, warning } = resolveRule(input);
  const reductionRate = rule === "amended" ? 0.15 : 0.1;
  const taxableIncome = Math.max(0, input.transferIncome - Math.max(0, input.basicDeduction));
  const reducibleIncome = applyRate(taxableIncome, reductionRate);
  // 소득세법 §90① — 산출세액 × (감면대상소득 − 기본공제) ÷ 과세표준 × 감면율
  const rawReductionAmount = safeMultiplyThenDivide(input.calculatedTax, reducibleIncome, input.taxBase);
  const annualLimit = rule === "amended" ? getInvoluntaryTransferLimits(input.transferDate.getUTCFullYear()).annual : undefined;
  const cappedByAnnualLimit = annualLimit !== undefined && rawReductionAmount > annualLimit;
  const warnings = warning ? [warning] : [];
  if (t < MOVED_FROM) warnings.push("양도 당시 이 규정은 조특법 §97의9였습니다(2026.1.1. §97의10으로 옮김)");
  if (cappedByAnnualLimit) warnings.push(`감면세액이 연간 한도 ${annualLimit.toLocaleString("ko-KR")}원을 초과하여 한도로 제한되었습니다 (조특법 §133②)`);

  return {
    isEligible: true,
    rule,
    ...(amendedNotChosen ? { amendedNotChosen } : {}),
    reductionRate,
    taxableIncome,
    reducibleIncome,
    rawReductionAmount,
    reductionAmount: Math.min(rawReductionAmount, annualLimit ?? Infinity, input.calculatedTax),
    cappedByAnnualLimit,
    ...(annualLimit !== undefined ? { appliedAnnualLimit: annualLimit } : {}),
    legalBasis: LEGAL_BASIS,
    warnings,
  };
}
