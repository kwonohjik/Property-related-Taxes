/**
 * §73 토지수용 대체취득 면제 × 다른 감면 — 지방세특례제한법 §180 단서 순차 적용
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md D-14 · Q-6 · 사용자 결정 2026-12-17)
 *
 * §180 본문 「감면되는 세액이 큰 것 하나만을 적용한다」, 단서 「제66조제1항, 제73조, 제74조의2제1항, 제92조 및 제92조의2와
 * 다른 지방세 특례 규정이 함께 적용되는 경우에는 해당 특례 규정을 모두 적용하되, 제66조제1항, 제73조, 제74조의2제1항 및
 * 제92조 간에 중복되는 경우에는 그 중 감면되는 세액이 큰 것 하나만을 적용한다」 — 2011.1.1.(당시 §96) 이후 현행 모두 §73은
 * 다른 감면과 함께 적용한다. §73·§92 사이(§66①·§74의2①은 이 엔진에 없다)는 큰 1건만 1차 감면으로 쓴다
 * (`acquisition-calamity-primary.ts` — 계획 acquisition-veteran-calamity-29-92 D-5).
 *
 * 순서·계산 방식을 정한 해석례는 찾지 못했다(확인 필요) — §73으로 먼저 면제하고 남은 초과액 세액에만 다른 감면 1건을 건다.
 * 요건·구간 판정은 전체 가액 기준 그대로이고 **감면액만** 남은 세액에 그 감면 규칙을 다시 적용한다
 * (후보 함수를 「산출세액 = 남은 세액」으로 다시 부른다 — `acquisition-reduction-select.ts` `collectOtherCandidates`).
 *
 * | 후보 | 남은 초과액 세액(R) 적용 방식 |
 * |---|---|
 * | 생애최초 | `calcFirstHomeReductionAmount`에 산출세액 = R (전체 가액 기준 구간 · R ≤ 한도 면제 · 초과 한도 공제) |
 * | 자경농지 | 면적 비율은 유지, 경감대상 본세 = R × 한도면적/취득면적 → × 50% |
 * | 출산·양육 | 한도 비교 산출세액 = §11① 세율분을 R/본세 비율로 줄인 값(중과 없으면 R) · 감면세액 ≤ R |
 * | 전세사기 | 산출세액 = R · min(한도, R) |
 * | 민간임대 | 감면율 × R · §177의2 85% 대상 세액은 R 기준(§13①~④ 중과분 제외 세액은 비율로 줄임) · **200만원 판정은 1차 감면 전 산출세액**(「「지방세법」에 따라 산출한 취득세의 세액」 — 리뷰 AR-07 · §73 D-14·§74 D-16과 같은 축) |
 * 부가세: 지방교육세는 §73분을 뺀 남은 교육세에 감면율 · 6호 농특세는 §73분을 뺀 남은 6호·초과액 기준 과세표준에 각 감면 규칙 ·
 * 감면분 농특세는 다른 감면분만(§73분은 영 §4⑦5호 비과세).
 *
 * 1차 감면은 §73 외에 주거환경개선·재개발(§74 — 2022.12.31. 이전 취득 · 종전 §180 단서 「제73조, 제74조 및 제92조의 규정과 다른 규정은
 * 두 개의 감면규정을 모두 적용할 수 있다」)과 천재지변 피해(§92 — 현행 단서에도 있다)도 받는다 — `PrimaryReduction`으로 일반화(§73 계산은 그대로).
 */
import { ACQUISITION_REPLACEMENT } from "./legal-codes";
import { resolveNationalHousingScaleArea } from "./acquisition-rural-vacant-reduction";
import { computeReductionSurtax } from "./acquisition-reduction-surtax";
import type { ReductionSurtaxResult } from "./acquisition-reduction-surtax";
import { selfCultivationShareText } from "./acquisition-self-cultivation-reduction";
import { reductionWholeHouseValue } from "./acquisition-reduction-whole-value";
import type { ReductionCandidate, SelectArgs, StackedSelection } from "./acquisition-reduction-select";
import type { StackedReduction } from "./types/acquisition-replacement.types";
import { wholeHouseShare } from "./acquisition-reduction-whole-value";

const won = (n: number) => n.toLocaleString("ko-KR");

export const STACKED_REDUCTION_WARNING =
  `${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서로 토지수용 대체취득(§73) 면제와 다른 감면을 함께 적용했습니다 — §73 면제를 먼저 적용하고 남은 초과액 세액에 다른 감면 1건을 적용하는 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요).`;

export const CALAMITY_STACKED_WARNING =
  `${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서로 천재지변 피해(§92) 면제와 다른 감면을 함께 적용했습니다 — §92 면제를 먼저 적용하고 남은 초과분 세액에 다른 감면 1건을 적용하는 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요).`;

export const URBAN_REDEV_STACKED_WARNING =
  `${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 종전 단서로 주거환경개선·재개발(§74) 감면과 다른 감면을 함께 적용했습니다 — §74 감면을 먼저 적용하고 남은 세액에 다른 감면 1건을 적용하는 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요).`;

/** 먼저 적용하는 감면(1차) — 성립했고 감면액 > 0 */
export interface PrimaryReduction {
  type: "replacement" | "urban_redev" | "calamity";
  candidate: ReductionCandidate;
  amount: number;
  /** 1차 감면의 부가세 계산 인자(감면율·초과액 재계산 교육세·6호 등) — 전체 세액 기준 */
  surtaxArgs: Partial<Parameters<typeof computeReductionSurtax>[0]>;
  /** 1차 감면 뒤 남은 세액 기준 6호 과세표준 — 다른 감면의 6호 재계산에 쓴다 */
  remainingRuralBase: number | undefined;
  /** 순차 적용 고지 · 계산 과정 문구 */
  stackedWarning: string;
  partLabel: string;
  note: string;
}

/** 1차 감면분 부가세 — §73은 초과액으로 다시 계산한 교육세·6호 차이(감면분 농특세 비과세), §74는 감면율 경로 */
function primaryReductionSurtax(args: SelectArgs, primary: PrimaryReduction): ReductionSurtaxResult {
  return computeReductionSurtax({
    reductionType: primary.type,
    reductionAmount: primary.amount,
    localEducationTax: args.additional.localEducationTax,
    propertyType: args.input.propertyType,
    acquisitionDate: args.acquisitionDate,
    natHousingScope: args.additional.natHousingScope,
    ...primary.surtaxArgs,
  });
}

/** 1차 감면 뒤 남은 교육세·6호·6호 과세표준 — 다른 감면 부가세의 상한·기준(§80 초과액 경로도 이 값으로 상한 뒤 율 · 후속 리뷰 AF-05) */
export interface RemainingSurtax { localEducationTax: number; ruralSpecialTax: number; ruralSpecialTaxBase: number | undefined }

export function remainingAfterPrimary(args: SelectArgs, primary: PrimaryReduction, repSurtax = primaryReductionSurtax(args, primary)): RemainingSurtax {
  return {
    localEducationTax: Math.max(0, args.additional.localEducationTax - repSurtax.localEducationTaxReduction),
    ruralSpecialTax: Math.max(0, args.ruralSpecialTax - repSurtax.ruralSpecialTaxReduction),
    ruralSpecialTaxBase: primary.remainingRuralBase,
  };
}

export function applyStackedReduction(a: {
  args: SelectArgs;
  primary: PrimaryReduction;
  /** 남은 초과액 세액 기준으로 다시 산출한 다른 감면 후보들(이들끼리는 §180 본문 큰 1건) */
  otherCandidates: ReductionCandidate[];
  remainingTax: number;
  /** 중과가 함께 걸려 기본세율분을 비율로 줄여 쓴 경우 — 확인 필요 고지 */
  baseRateProrated: boolean;
}): {
  reductionAmount: number;
  bestReduction: ReductionCandidate;
  reductionSurtax: ReductionSurtaxResult;
  totalTaxAfterReduction: number;
  stacked?: StackedSelection;
  warnings: string[];
  legalBasis: string[];
} {
  const { args, primary, remainingTax } = a;
  const replacementCandidate = primary.candidate;
  const warnings: string[] = [];
  const legalBasis: string[] = [];

  const repSurtax = primaryReductionSurtax(args, primary);
  const remaining = remainingAfterPrimary(args, primary, repSurtax);
  legalBasis.push(...repSurtax.legalBasis);

  // 다른 감면 1건 — §180 본문 큰 1건(동액이면 나중에 push한 후보)
  const best = a.otherCandidates.reduce<ReductionCandidate | undefined>(
    (cur, c) => (c.amount > 0 && (!cur || c.amount >= cur.amount) ? c : cur),
    undefined,
  );

  const totalWithout = (reductionAmount: number, edu: number, rural6: number, ruralAdd: number) =>
    Math.max(0, args.totalTax - reductionAmount - edu - rural6 + ruralAdd);

  if (!best) {
    return {
      reductionAmount: primary.amount,
      bestReduction: replacementCandidate,
      reductionSurtax: repSurtax,
      totalTaxAfterReduction: totalWithout(primary.amount, repSurtax.localEducationTaxReduction, repSurtax.ruralSpecialTaxReduction, 0),
      warnings,
      legalBasis,
    };
  }

  // 다른 감면분 부가세 — §73 뒤 남은 교육세·6호, 초과액 기준 6호 과세표준
  const st = computeReductionSurtax({
    reductionType: best.type,
    reductionAmount: best.amount,
    reductionRate: best.reductionRate,
    eligibleAreaShare: best.eligibleAreaShare,
    fixedDeductionCap: best.fixedDeductionCap,
    excessSurtax: best.excessSurtax,
    urbanRedevRuralBasis: best.urbanRedevRuralBasis,
    limited25: best.limited25,
    acquisitionDate: args.acquisitionDate,
    localEducationTax: remaining.localEducationTax,
    propertyType: args.input.propertyType,
    areaSqm: resolveNationalHousingScaleArea(args.input).areaSqm,
    isRuralRegion: args.input.isRuralRegion,
    natHousingScope: args.additional.natHousingScope,
    ruralSpecialTax: remaining.ruralSpecialTax,
    ruralSpecialTaxBase: remaining.ruralSpecialTaxBase,
    // 종전 ① 1.5억 면제 구간 — 단독 경로와 같이 공유지분은 주택 전체 가액(조세심판원 2025지2487 · 후속 리뷰 X-04)
    firstHome: best.type === "first_home" && args.firstHomeInfo?.regime
      ? { regime: args.firstHomeInfo.regime, acquisitionValue: reductionWholeHouseValue(args.taxBase, wholeHouseShare(args.input)), maxReductionAmount: args.firstHomeInfo.maxReductionAmount }
      : undefined,
  });
  warnings.push(...st.warnings, primary.stackedWarning);
  if (a.baseRateProrated) {
    warnings.push("중과가 함께 걸려 출산·양육의 §11① 세율분·민간임대 §177의2 85% 대상 세액은 본세 대비 남은 세액의 비율로 줄여 계산했습니다(확인 필요).");
  }
  legalBasis.push(ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180, best.legalBasis, ...st.legalBasis);

  const formula = best.type === "self_cultivation"
    ? best.eligibleAreaShare
      ? `남은 초과액 세액 ${won(remainingTax)} 중 경감대상(${selfCultivationShareText(best.eligibleAreaShare)}) × 50% = ${won(best.amount)}`
      : `남은 초과액 세액 ${won(remainingTax)} × 50% = ${won(best.amount)}`
    : best.formula;
  const reduction: StackedReduction = {
    type: best.type as StackedReduction["type"],
    label: best.label,
    legalBasis: best.legalBasis,
    amount: best.amount,
    remainingTax,
    formula,
    localEducationTaxReduction: st.localEducationTaxReduction,
    ruralSpecialTaxReduction: st.ruralSpecialTaxReduction,
    ruralSpecialTaxOnReduction: st.ruralSpecialTaxOnReduction,
  };
  const edu = repSurtax.localEducationTaxReduction + st.localEducationTaxReduction;
  const rural6 = repSurtax.ruralSpecialTaxReduction + st.ruralSpecialTaxReduction;
  const reductionSurtax: ReductionSurtaxResult = {
    localEducationTaxReduction: edu,
    ruralSpecialTaxOnReduction: st.ruralSpecialTaxOnReduction,
    ruralSpecialTaxReduction: rural6,
    natHousingShareApplied: repSurtax.natHousingShareApplied === true || st.natHousingShareApplied === true,
    warnings: [...repSurtax.warnings, ...st.warnings],
    legalBasis: [...repSurtax.legalBasis, ...st.legalBasis],
  };
  const reductionAmount = primary.amount + best.amount;
  return {
    reductionAmount,
    bestReduction: replacementCandidate,
    reductionSurtax,
    totalTaxAfterReduction: totalWithout(reductionAmount, edu, rural6, st.ruralSpecialTaxOnReduction),
    stacked: {
      reduction,
      surtax: st,
      eligibleAreaShare: best.eligibleAreaShare,
      replacementEdu: repSurtax.localEducationTaxReduction,
      replacementRural6: repSurtax.ruralSpecialTaxReduction,
      primaryPartLabel: primary.partLabel,
      primaryNote: primary.note,
    },
    warnings,
    legalBasis,
  };
}
