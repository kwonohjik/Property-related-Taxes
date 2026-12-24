/**
 * 주거환경개선·재개발 감면 판정의 공용 입력 타입·헬퍼 — 현행 ④⑤(`acquisition-urban-redev-reduction.ts`)와
 * 종전 규정(`acquisition-urban-redev-legacy.ts`)이 같이 쓴다
 */
import { ACQUISITION_RENTAL } from "./legal-codes";
import { ACQUISITION_RENTAL_CONST as RC } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as UC } from "./legal-codes";
import { calcMinTax177_2 } from "./acquisition-min-tax-177-2";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import type { UrbanRedevDetail, UrbanRedevReductionInput } from "./types/acquisition-urban-redev.types";
import type { UrbanRedevRegime } from "./acquisition-urban-redev-era";
import { urbanRedevRuralBasis } from "./acquisition-urban-redev-era";
import { isNationalHousingScale } from "./acquisition-tax-rate";

export const won = (n: number) => n.toLocaleString("ko-KR");

/** 초과액·청산금 과세분에 부과하는 취득세·부가세 재계산 — 호출부(`acquisition-tax.ts`)가 중과·세율 맥락을 닫아서 넘긴다 */
export type UrbanRedevRecalc = (taxable: number) => { tax: number; additional: AdditionalTaxResult };

export interface UrbanRedevArgs {
  input: UrbanRedevReductionInput & { areaSqm?: number; minTaxSameOwnerPriorTax?: number; isLuxuryProperty?: boolean; luxuryType?: string; isRuralRegion?: boolean };
  propertyType: string;
  acquisitionCause: string;
  /** §20 확정 취득일 */
  acquisitionDate: string;
  /** 지방세법 §10 취득세 과세표준 */
  taxBase: number;
  /** 중과 반영 산출 취득세(Q-3) — 이 세액에 감면율을 건다 */
  acquisitionTax: number;
  /** §177의2 85%를 거는 세액 — §13①~④ 중과분을 뺀 세액. 법인 중과가 없으면 `acquisitionTax`와 같다 */
  minTaxBaseTax: number;
  /** §177의2 200만원 판정 세액 — 「「지방세법」에 따라 산출한 취득세의 세액」(순차 적용이면 1차 감면 전 · AR-07). 없으면 `acquisitionTax` */
  minTaxJudgeTax?: number;
  isCorpSurcharged13: boolean;
  isOtherSurcharged: boolean;
  /** 청산금·초과액 과세분의 세액·부가세 재계산 */
  recalc: UrbanRedevRecalc;
  /** 감면 전 부가세(종전 ① 소유자 면제분·과세분 나눔에 쓴다) */
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  /** §73 대체취득 감면이 성립했는가 — 종전 §180 단서 「큰 것 하나」 충돌 판정 */
  replacementEligible: boolean;
  /** §73 면제 뒤 남은 세액 맥락 — 면제분·과세분이 갈리는 계산은 지원하지 않는다 */
  inStack: boolean;
}

export interface UrbanRedevCtx {
  args: UrbanRedevArgs;
  regime: UrbanRedevRegime;
  warnings: string[];
  reasons: string[];
  legalBasis: string[];
  /** 감면 전용 정상 결과 틀 — route·project·clause·stackWithOthers 고정 */
  base: Pick<UrbanRedevDetail, "route" | "project" | "clause" | "stackWithOthers">;
  fail: () => UrbanRedevDetail;
}

/**
 * 감면분 농특세 비과세 근거 — 적용한 조문(`legacy74_1` 종전 §74① 면제분 · `list8` 현행 ④⑤·종전 ③·종전 ⑤3호 경감분) × 취득일.
 * 법률 제19232호 부칙 §11①(관리처분 인가 2023.1.1. 전 재개발 소유자의 2023.1.1. 이후 취득 = 경로 ⓑ · V-10 겹침)이면 2024.2.29. 이후에도
 * 영 제34275호 부칙 제2조②로 종전 규정. 경로 ⓒ(2020~2022 취득)는 그 부칙 밖이라 부칙 제2조① 확인 필요 고지 대상이다. 고지는 warnings에 싣는다
 */
export function ruralExemptBasisOf(ctx: UrbanRedevCtx, parts: { legacy74_1: boolean; list8: boolean }): string[] {
  const { args, regime } = ctx;
  const seominPartial = args.additional.natHousingScope?.mode === "partial";
  const r = urbanRedevRuralBasis(args.acquisitionDate, {
    ...parts,
    addendum11: (regime.route === "legacy_bc" && args.acquisitionDate.slice(0, 10) >= UC.MGMT_PLAN_FROM) || regime.overlapV10,
    overlapV10: regime.overlapV10,
    // 일부만 서민주택(partial)이면 서민주택 부분이 있어 9호 근거를 세운다 — 감면분 농특세 비율은 `computeReductionSurtax`가 건다
    seominScale: seominPartial
      || isNationalHousingScale({ propertyType: args.propertyType, areaSqm: args.input.areaSqm, isRuralRegion: args.input.isRuralRegion }),
    seominPartial,
  });
  if (r.notice) ctx.warnings.push(r.notice);
  return r.basis;
}

/** 취득 원인 — 신축(원시취득)·매매(분양·체비지 매수)만(계획서 Q-4) */
export const URBAN_REDEV_CAUSES: readonly string[] = ["new_construction", "purchase"];

/**
 * §177의2①1호 합산분 — 2022.1.1. 이후 취득은 1년 이내 동일 소유자·연접 부동산 산출 취득세 합계(없으면 0)를 입력해야 한다.
 * 산출세액이 이미 200만원을 넘으면 합산분과 무관하게 85% 적용이라 입력을 요구하지 않는다.
 */
export function resolveMinTaxPrior(args: UrbanRedevArgs): { prior: number } | { missing: string } {
  const aggregate = args.acquisitionDate.slice(0, 10) >= RC.MIN_TAX_AGGREGATION_FROM;
  const prior = aggregate ? args.input.minTaxSameOwnerPriorTax : 0;
  if (prior === undefined && (args.minTaxJudgeTax ?? args.acquisitionTax) <= RC.MIN_TAX_CAP) {
    return { missing: "2022.1.1. 이후 취득은 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계(없으면 0)를 입력해야 최소납부(200만원) 판정을 할 수 있습니다." };
  }
  return { prior: prior ?? 0 };
}

export interface ExemptResult {
  amount: number;
  /** 지방교육세 연동 감면율 — 면제 1 · §177의2 85% */
  rate: number;
  minTaxApplied: boolean;
  minTaxJudgedTax: number;
  formula: string;
}

/**
 * 면제 감면의 §177의2 최소납부 — 산출세액(+합산분)이 200만원을 넘으면 면제 대신 100분의 85 감면
 * (입력이 모자라면 사유를 쌓고 undefined — 호출부가 불성립 처리)
 */
export function exemptWithMinTax(ctx: UrbanRedevCtx, a: { exemptAmount: number; minTaxBaseTax: number }): ExemptResult | undefined {
  const pr = resolveMinTaxPrior(ctx.args);
  if ("missing" in pr) {
    ctx.reasons.push(pr.missing);
    return undefined;
  }
  const r = calcMinTax177_2({ acquisitionTax: ctx.args.acquisitionTax, judgeTax: ctx.args.minTaxJudgeTax, priorTax: pr.prior, minTaxBaseTax: a.minTaxBaseTax, exemptAmount: a.exemptAmount });
  ctx.legalBasis.push(ACQUISITION_RENTAL.MIN_TAX);
  if (!r.applied) {
    return {
      amount: r.amount, rate: 1, minTaxApplied: false, minTaxJudgedTax: r.judgedTax,
      formula: `산출세액 ${won(r.judgedTax)}원 ≤ ${won(RC.MIN_TAX_CAP)}원 — 취득세 면제 유지 = ${won(r.amount)}원`,
    };
  }
  if (ctx.args.isCorpSurcharged13) {
    ctx.legalBasis.push(ACQUISITION_RENTAL.SURCHARGE_13);
    ctx.warnings.push(`지방세법 §13①~④ 중과가 함께 걸려 85% 감면율은 중과분을 뺀 세액(${won(a.minTaxBaseTax)}원)에 적용했습니다(「제13조제1항부터 제4항까지의 세율은 적용하지 아니한 감면율」). 지방교육세 연동은 확인 필요.`);
  }
  return {
    amount: r.amount, rate: RC.MIN_TAX_RATE, minTaxApplied: true, minTaxJudgedTax: r.judgedTax,
    formula: `산출세액 ${won(r.judgedTax)}원이 ${won(RC.MIN_TAX_CAP)}원을 넘어 면제 대신 100분의 85 감면(${ACQUISITION_RENTAL.MIN_TAX}) = ${won(a.minTaxBaseTax)}원 × 85% = ${won(r.amount)}원`,
  };
}
