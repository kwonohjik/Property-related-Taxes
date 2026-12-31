/**
 * 가업상속공제 미충족 사유 문구 — 입력 화면 미리보기와 결과 카드가 함께 쓴다.
 * 지분·매출 기준은 상속개시일 시기별 값(엔진 판정과 같은 함수)에서 만든다.
 */
import {
  getMediumRevenueThresholdByDate,
  getShareThresholdByDate,
  usesPriorYearRevenue,
  hasMediumRevenueWordingGap,
  smeAssetBasis,
  PRIOR_YEAR_REVENUE_BASIS,
} from "@/lib/tax-engine/deductions/family-business";
import { familyBusinessIndustryText } from "@/lib/tax-engine/deductions/family-business-industry-era";
import { ratePercent } from "@/lib/tax-engine/tax-utils";
import type { FamilyBusinessIneligibleReason } from "@/lib/tax-engine/types/inheritance-gift.types";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { INH } from "@/lib/tax-engine/legal-codes";

/** 「5천억」 — 기준 금액은 모두 백억 단위라 천억·백억으로 떨어진다 */
export function thresholdLabel(won: number): string {
  const eok = won / 100_000_000;
  const thousands = Math.floor(eok / 1000);
  const hundreds = (eok % 1000) / 100;
  return `${thousands > 0 ? `${thousands}천` : ""}${hundreds > 0 ? `${hundreds}백` : ""}억`;
}

export { PRIOR_YEAR_REVENUE_BASIS };

/** 3개년 평균 구간의 근거 — 2017.1.1.~2.6. 상속에는 §15②3호가 아직 없어 법만 적는다 */
export function averageRevenueBasis(deathDate: string | undefined): string {
  return hasMediumRevenueWordingGap(deathDate) ? INH.FAMILY_BUSINESS_DEDUCTION_PRE2023 : "상증령 §15②3호";
}

export function familyBusinessShareThresholds(deathDate: string | undefined): { unlisted: number; listed: number } {
  const at = deathDate || "9999-12-31";
  return { unlisted: ratePercent(getShareThresholdByDate(at, false)), listed: ratePercent(getShareThresholdByDate(at, true)) };
}

export function familyBusinessReasonLabel(
  reason: FamilyBusinessIneligibleReason,
  ctx: { deathDate?: string; isMedium?: boolean } = {},
): string {
  const share = familyBusinessShareThresholds(ctx.deathDate);
  const articles = inheritanceDeductionArticles(ctx.deathDate);
  const revenueLimit = thresholdLabel(getMediumRevenueThresholdByDate(ctx.deathDate || undefined));
  const labels: Record<FamilyBusinessIneligibleReason, string> = {
    operating_years_below_10: `영위 10년 미만 (${shortArticle(articles.familyDefinition)} 가업 정의 미충족)`,
    enterprise_size_exceeded: !ctx.isMedium
      ? `자산총액이 5천억원 이상 (${smeAssetBasis(ctx.deathDate)})`
      : usesPriorYearRevenue(ctx.deathDate)
        ? `직전 사업연도 매출액이 ${revenueLimit}원 이상 (${PRIOR_YEAR_REVENUE_BASIS})`
        : `직전 3개 사업연도 평균 매출액이 ${revenueLimit}원 이상 (${averageRevenueBasis(ctx.deathDate)})`,
    scale_up_from_sme_unconfirmed:
      `중견기업 — 「규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업」인지 확인되지 않음 (${INH.FAMILY_BUSINESS_DEDUCTION_PRE2023} · 2016년 상속)`,
    industry_not_eligible: familyBusinessIndustryText(ctx.deathDate).reasonLabel,
    decedent_ceo_requirement_failed: `피상속인 대표이사 재직 요건 미충족 (${familyBusinessRequirementCitation("ceo", ctx.deathDate)})`,
    decedent_majority_share_failed: `피상속인·특수관계인 지분 ${share.unlisted}%(상장 ${share.listed}%) 이상 10년 보유 요건 미충족 (${familyBusinessRequirementCitation("share", ctx.deathDate)})`,
    heir_not_adult: `상속인 18세 미만 (${familyBusinessRequirementCitation("heirAdult", ctx.deathDate)})`,
    heir_engagement_short: `상속인 2년 가업 종사 요건 미충족 (${familyBusinessRequirementCitation("heirEngagement", ctx.deathDate)})`,
    heir_officer_not_appointed: `신고기한 내 임원 미취임 (${familyBusinessRequirementCitation("heirOfficer", ctx.deathDate)})`,
    heir_ceo_not_scheduled: `신고기한 후 2년 내 대표이사 미취임 (${familyBusinessRequirementCitation("heirCeo", ctx.deathDate)})`,
    medium_other_estate_exceeds_200pct: `중견기업 — 가업상속재산 외의 상속재산이 가업상속인 부담 상속세의 200%를 초과 (${shortArticle(articles.mediumGuard)})`,
    tax_fraud_conviction: `조세포탈·회계부정 형 확정 (${shortArticle(articles.familyFraud)})`,
    heir_not_designated: `가업상속인을 고르지 않음 (${familyBusinessRequirementCitation("heir", ctx.deathDate)})`,
    heir_received_nothing: "가업상속인이 받은 가업재산이 없음 (상증령 §15⑤)",
    heir_not_sole_successor:
      "2016.2.5. 전 상속 — 상속인 1명이 가업 전부를 상속해야 합니다(구 상증령 §15④2호). 유류분으로 나뉘었으면 가액을 직접 입력하세요",
    heir_not_statutory: `가업상속인이 상속인이 아님 — 수유자·뒤 순위 친족은 대상이 아닙니다 (${familyBusinessRequirementCitation("heir", ctx.deathDate)})`,
    decedent_non_resident: `피상속인 비거주자 (${shortArticle(articles.familyDefinition)} — 거주자 사망만 적용)`,
  };
  return labels[reason];
}
