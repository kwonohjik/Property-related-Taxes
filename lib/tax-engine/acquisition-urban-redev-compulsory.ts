/**
 * 재개발 시행자의 협의·수용·매도청구 취득 감면 — 지방세특례제한법 §74⑥ (법률 제22178호 · 2027.1.1. 시행 · 부칙 제12조)
 *
 * 2027년 취득 100%(면제 → §177의2 85%) · 2028년 75% · 2029년 50%. 시점 게이트(관리처분 인가 2026.8.13. 이후 · 2020.1.1. 전 사업시행계획 인가
 * 겹침)는 `acquisition-urban-redev-era.ts`의 `compulsory`가 정하고, 여기는 「apply」일 때만 부른다.
 * 감면분 농특세: 농특세령 §4④은 「제74조제4항ㆍ제5항」만 열거해 ⑥은 서민주택(§4 9호)이 아니면 과세(사용자 결정 Q-4).
 */
import { ACQUISITION } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV as U } from "./legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as C } from "./legal-codes";
import { exemptWithMinTax, won, type UrbanRedevCtx } from "./acquisition-urban-redev-common";
import { isNationalHousingScale } from "./acquisition-tax-rate";
import { applyRate } from "./tax-utils";
import type { UrbanRedevDetail } from "./types/acquisition-urban-redev.types";

export function assessCompulsoryUrbanRedev(ctx: UrbanRedevCtx): UrbanRedevDetail {
  const { args, warnings, reasons, legalBasis, base, fail } = ctx;
  const { acquisitionTax, acquisitionDate } = args;
  if (args.acquisitionCause !== "purchase") {
    reasons.push(`협의·수용재결·매도청구로 취득하는 부동산은 이미 있는 과세대상의 유상 취득이므로 취득 원인이 매매여야 합니다(${U.ACQ_DEF_6_1} — 수용재결 취득은 원시취득에서 제외).`);
    return fail();
  }

  const year = acquisitionDate.slice(0, 4);
  const rate = C.RATE_74_6[year as keyof typeof C.RATE_74_6];
  let amount: number;
  let reductionRate: number;
  let minTaxApplied = false;
  let minTaxJudgedTax: number | undefined;
  let formula: string;
  if (rate === 1) {
    const ex = exemptWithMinTax(ctx, { exemptAmount: acquisitionTax, minTaxBaseTax: args.minTaxBaseTax });
    if (!ex) return fail();
    ({ amount, rate: reductionRate, minTaxApplied, minTaxJudgedTax } = ex);
    formula = `⑥1호 ${year}년 취득 100분의 100 감면 — ${ex.formula}`;
  } else {
    amount = applyRate(acquisitionTax, rate);
    reductionRate = rate;
    formula = `⑥ ${year}년 취득 — 산출세액 ${won(acquisitionTax)}원 × 감면율 ${rate * 100}% = 감면액 ${won(amount)}원`;
  }

  // 서민주택(일부만 해당해도)만 §4 9호 비과세 근거 — 빈 배열이면 `computeReductionSurtax`가 감면세액의 20%를 과세한다
  const seomin = args.additional.natHousingScope?.mode === "partial"
    || isNationalHousingScale({ propertyType: args.propertyType, areaSqm: args.input.areaSqm, isRuralRegion: args.input.isRuralRegion });
  const ruralExemptBasis: string[] = seomin ? [ACQUISITION.RURAL_EXEMPT_SEOMIN_REDUCTION] : [];
  if (!seomin) {
    warnings.push(`${U.RURAL_EXEMPT_URBAN_REDEV}은 「제74조제4항ㆍ제5항」 감면분만 비과세로 정하고 제6항이 없어, ${U.SECTION_74_6} 감면분 농어촌특별세(감면세액의 100분의 20)를 과세로 계산했습니다.`);
  }
  warnings.push("추징 사유: 취득일부터 2년 이내에 착공하지 않으면 감면된 취득세를 추징합니다(계산에 반영하지 않음).");
  return {
    ...base, isEligible: true, amount, reductionRate, minTaxApplied, minTaxJudgedTax, formula,
    ruralExemptBasis, reductionSection: U.SECTION_74_6, warnings, ineligibleReasons: [], legalBasis,
  };
}
