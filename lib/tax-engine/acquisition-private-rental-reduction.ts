/**
 * 민간임대사업자 취득세 감면 판정 — 지방세특례제한법 §31①②(~2024.12.31.) · §31의3①②(2025.1.1.~) · §177의2①
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §3·§5 · 결정 Q-1~Q-3 2026-12-16)
 *
 * 경로: new_construction → 건축(①) · purchase → 건축주로부터 최초 분양·유상거래(②) · 토지 + purchase → ① 가목 토지.
 * 그 밖의 취득원인은 불성립. 필수 입력 미입력도 불성립 + 사유(차단은 화면 ⑧ · Zod ⑫ 몫).
 * 감면은 **중과 반영 세액**(`acquisitionTax`)에 건다(Q-1) — §13의2 등이 함께 걸리면 확인 필요 고지.
 * 시점 게이트는 `acquisition-private-rental-era.ts` 단일 소스. 날짜는 문자열 비교(`new Date` 직접 호출 금지).
 */
import { rentalTenantExceptionText } from "./acquisition-2027-notices";
import { ACQUISITION_RENTAL, ACQUISITION_RENTAL_CONST as C } from "./legal-codes";
import { resolveRentalRegime } from "./acquisition-private-rental-era";
import { calcMinTax177_2 } from "./acquisition-min-tax-177-2";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { applyRate } from "./tax-utils";
import { reductionWholeHouseValue, reductionWholeHouseValueNotice } from "./acquisition-reduction-whole-value";
import { addDays, addMonths, format, parseISO } from "./utc-date";
import { wholeHouseShare } from "./acquisition-reduction-whole-value";
import type {
  PrivateRentalDetail,
  RentalReductionInput,
  RentalReductionPath,
  RentalReductionTier,
  RentalUnitKind,
} from "./types/acquisition-rental.types";

const won = (n: number) => n.toLocaleString("ko-KR");
const plusDays = (iso: string, n: number) => format(addDays(parseISO(iso), n), "yyyy-MM-dd");
const plusMonths = (iso: string, n: number) => format(addMonths(parseISO(iso), n), "yyyy-MM-dd");

/** 물건 유형별로 허용하는 건축물·시설 구분 */
export const RENTAL_UNIT_KINDS_BY_PROPERTY: Record<string, readonly RentalUnitKind[]> = {
  housing: ["apartment", "other_multi_unit"],
  building: ["officetel", "dormitory"],
  land: ["apartment", "other_multi_unit", "dormitory"],
};

/** 감면 경로 — 화면(④ `buildRentalReductionBody`)과 같은 단일 소스 */
export function resolveRentalPath(propertyType: string, cause: string): RentalReductionPath | undefined {
  if (propertyType === "land") return cause === "purchase" ? "land" : undefined;
  if (cause === "new_construction") return "build";
  if (cause === "purchase") return "presale";
  return undefined;
}

export interface PrivateRentalArgs {
  input: RentalReductionInput & { areaSqm?: number; isMetropolitanRegion?: boolean; acquisitionOwnershipShare?: number };
  propertyType: string;
  acquisitionCause: string;
  /** §20 확정 취득일 */
  acquisitionDate: string;
  /** 지방세법 §10 취득 당시의 가액 — 3억·6억 한도 판정 */
  taxBase: number;
  /** 중과 반영 산출 취득세(Q-1) */
  acquisitionTax: number;
  /** §177의2 85%를 거는 세액 — §13①~④ 중과분을 뺀 세액(`baseRateTax`). 법인 중과가 없으면 `acquisitionTax`와 같다 */
  minTaxBaseTax: number;
  /** §177의2 200만원 판정 세액 — 「「지방세법」에 따라 산출한 취득세의 세액」(순차 적용이면 1차 감면 전 · AR-07). 없으면 `acquisitionTax` */
  minTaxJudgeTax?: number;
  /** §13①~④(과밀억제권역 본점·공장·대도시 법인) 중과가 걸렸는가 */
  isCorpSurcharged13: boolean;
  /** §13의2 다주택·사치성(§13⑤) 등 그 밖의 중과가 걸렸는가 — Q-1 고지 */
  isOtherSurcharged: boolean;
  isLuxuryProperty?: boolean;
  luxuryType?: string;
}

export function assessPrivateRentalReduction(args: PrivateRentalArgs): PrivateRentalDetail {
  const { input, acquisitionDate, taxBase, acquisitionTax } = args;
  const regime = resolveRentalRegime(acquisitionDate);
  const legalBasis: string[] = [regime.provision === "sec31_3" ? ACQUISITION_RENTAL.SECTION_31_3 : ACQUISITION_RENTAL.SECTION_31];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const path = resolveRentalPath(args.propertyType, args.acquisitionCause);
  const fail = (): PrivateRentalDetail => ({
    isEligible: false, path, provision: regime.provision, amount: 0, minTaxApplied: false, warnings, ineligibleReasons: reasons, legalBasis,
  });

  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acquisitionDate})이 2011.1.1. 전입니다 — 이 계산기는 지방세특례제한법 §31 시행(2011.1.1.) 이후 취득분만 판정합니다(확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`취득일(${acquisitionDate})이 감면 기한(2027.12.31.) 뒤입니다 — ${ACQUISITION_RENTAL.SECTION_31_3} 「2027년 12월 31일까지」 일몰.`);
    return fail();
  }
  if (!path) {
    reasons.push("취득 원인이 신축(건축)·매매(최초 분양·유상거래)가 아니면 민간임대사업자 감면 대상이 아닙니다(증여·부담부증여·상속·경매 등 제외).");
    return fail();
  }
  if (isLuxuryReductionExcluded(args, acquisitionDate)) {
    reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
    return fail();
  }

  const kind = input.rentalUnitKind;
  const type = input.rentalRegistrationType;
  if (!type) reasons.push("임대사업자 등록 유형을 선택해야 합니다.");
  if (!input.rentalRegistrationDate) reasons.push("임대사업자 등록일을 입력해야 합니다.");
  if (!kind) reasons.push("대상 구분(공동주택·오피스텔·임대형기숙사)을 선택해야 합니다.");
  else if (!RENTAL_UNIT_KINDS_BY_PROPERTY[args.propertyType]?.includes(kind)) reasons.push("물건 유형과 대상 구분이 맞지 않습니다.");
  if (reasons.length > 0) return fail();

  // 시점별 허용 대상
  if (kind === "officetel" && !regime.officetelAllowed) reasons.push(`오피스텔 분양은 2012.4.27. 이후 취득부터 감면 대상입니다(취득일 ${acquisitionDate}).`);
  if (kind === "officetel" && path !== "presale") reasons.push("오피스텔은 건축주로부터 최초 분양·유상거래로 취득하는 경우만 감면 대상입니다.");
  if (kind === "dormitory" && !regime.dormitoryAllowed) reasons.push(`임대형기숙사는 2025.1.1. 이후 취득부터 감면 대상입니다(취득일 ${acquisitionDate}).`);
  if (path === "land" && !regime.landAllowed) {
    reasons.push(`토지(건축할 토지)는 2022.1.1. 이후 취득분만 감면 판정합니다(취득일 ${acquisitionDate}) — 그 전 취득은 확인 필요.`);
  }

  // 등록 유형 — 2022.1.1. 이후 취득 제외(등록 괄호)
  if (regime.exclusionApplies) {
    if (type === "short_term" || type === "short_converted") {
      reasons.push(`2022.1.1. 이후 취득은 단기민간임대주택(단기에서 2020.7.11. 이후 변경 신고한 주택 포함) 등록이 감면 대상에서 제외됩니다 — ${ACQUISITION_RENTAL.SECTION_31}·${ACQUISITION_RENTAL.SECTION_31_3} 등록 괄호.`);
    } else if (type === "long_general" && kind === "apartment" && path === "presale") {
      if (!input.rentalRegistrationApplyDate) reasons.push("장기일반민간임대주택 아파트(민간매입임대)는 임대사업자등록 신청일을 입력해야 합니다.");
      else if (input.rentalRegistrationApplyDate >= C.REGISTRATION_APPLY_FROM) {
        reasons.push("2020.7.11. 이후 등록 신청한 장기일반민간임대주택 중 아파트를 임대하는 민간매입임대주택은 감면 대상에서 제외됩니다.");
      }
    }
  }

  // 등록 기한 — 날짜로 판정(D-3)
  const regDate = input.rentalRegistrationDate!;
  if (path === "land") {
    if (regime.landAllowed) {
      if (!input.rentalPermitDate) reasons.push("토지는 사업계획승인(주택법 §15) 또는 건축허가(건축법 §11)를 받은 날을 입력해야 합니다.");
      else {
        const byPermit = plusDays(input.rentalPermitDate, C.LAND_REGISTRATION_DAYS);
        const byLand = plusMonths(acquisitionDate, C.LAND_REGISTRATION_MONTHS);
        if (regDate > byPermit || regDate > byLand) {
          reasons.push(`임대사업자 등록일(${regDate})이 토지 등록 기한을 넘었습니다 — 사업계획승인·건축허가일부터 60일(${byPermit}) 이내이고 토지 취득일부터 1년 6개월(${byLand}) 이내여야 합니다.`);
        }
      }
    }
  } else {
    const byAcq = plusDays(acquisitionDate, regime.registrationDays);
    if (regDate > byAcq) {
      reasons.push(`임대사업자 등록일(${regDate})이 취득일부터 ${regime.registrationDays}일(${byAcq}) 기한을 넘었습니다.`);
    }
  }

  // ② 분양 경로 요건
  if (path === "presale") {
    if (!input.rentalFirstFromBuilder) {
      reasons.push(regime.provision === "sec31_3"
        ? `건축주로부터 실제 입주한 사실${rentalTenantExceptionText(acquisitionDate)}이 없는 임대형기숙사·공동주택·오피스텔을 최초로 유상거래(부담부증여 제외)로 취득한 경우만 감면 대상입니다.`
        : "건축주로부터 최초로 분양받은 경우만 감면 대상입니다.");
    }
    if (regime.housingTradeReportExcluded) {
      if (input.rentalInHousingTradeReportArea === undefined) reasons.push("2015.7.24. 전 취득은 주택거래신고지역 소재 여부를 입력해야 합니다.");
      else if (input.rentalInHousingTradeReportArea) reasons.push("주택거래신고지역에 있는 공동주택·오피스텔은 2015.7.24. 전 취득분에서 감면 대상이 아닙니다.");
    }
    if (regime.priceCapApplies && kind !== "dormitory") {
      const metro = input.isMetropolitanRegion;
      // 공유지분은 주택 전체 가액으로 판정(조세심판원 2025지2487 유추 · Q-2)
      const wholeValue = reductionWholeHouseValue(taxBase, wholeHouseShare(input));
      const shareNotice = reductionWholeHouseValueNotice({
        reductionName: "민간임대사업자 감면", legalBasis: `${ACQUISITION_RENTAL.SECTION_31_3}②`, shareValue: taxBase, share: wholeHouseShare(input), byAnalogy: true,
      });
      if (shareNotice) warnings.push(shareNotice);
      if (wholeValue > C.PRICE_CAP) {
        if (metro === undefined) reasons.push("취득 당시의 가액이 3억원을 넘으면 수도권 소재 여부를 입력해야 합니다(수도권은 6억원 한도).");
        else if (wholeValue > (metro ? C.PRICE_CAP_METRO : C.PRICE_CAP)) {
          reasons.push(`취득 당시의 가액(${won(wholeValue)}원${shareNotice ? " — 주택 전체" : ""})이 ${metro ? "6억원(수도권)" : "3억원"}을 초과하는 공동주택·오피스텔은 감면 대상에서 제외됩니다(2020.8.12. 이후 취득).`);
        }
      }
    }
  }

  // 감면율 — 면적·장기임대
  const area = input.areaSqm;
  let tier: RentalReductionTier | undefined;
  let rate = 0;
  if (kind === "dormitory") {
    tier = "exempt"; rate = 1;
  } else if (area === undefined) {
    reasons.push("전용면적을 입력해야 감면율(60㎡ 이하 면제 · 60㎡ 초과 85㎡ 이하 장기임대 경감)을 판정할 수 있습니다.");
  } else if (area <= 60) {
    tier = "exempt"; rate = 1;
  } else if (area <= 85) {
    const longTermOk = regime.longTermRate === C.LONG_TERM_RATE_BEFORE || type === "public_support" || type === "long_general";
    if (!input.rentalLongTerm20Units) reasons.push("전용면적 60㎡ 초과 85㎡ 이하는 장기임대주택을 20호 이상 취득·보유한 경우만 감면 대상입니다.");
    else if (!longTermOk) reasons.push("전용면적 60㎡ 초과 85㎡ 이하 경감은 10년 이상 장기임대(공공지원·장기일반) 등록만 해당합니다.");
    else {
      rate = regime.longTermRate;
      tier = rate === C.LONG_TERM_RATE ? "half" : "quarter";
    }
  } else {
    reasons.push("전용면적 85㎡를 초과하는 주택은 감면 대상이 아닙니다.");
  }
  if (reasons.length > 0 || !tier) return fail();

  // §177의2 — 면제는 100분의 85 감면 · 200만원 이하는 면제 유지 (2018.1.1. 이후 취득)
  let amount = applyRate(acquisitionTax, rate);
  let minTaxApplied = false;
  let minTaxJudgedTax: number | undefined;
  let formula: string;
  if (tier === "exempt" && regime.minTaxApplies) {
    const prior = regime.minTaxAggregation ? input.minTaxSameOwnerPriorTax : 0;
    if (prior === undefined && (args.minTaxJudgeTax ?? acquisitionTax) <= C.MIN_TAX_CAP) {
      reasons.push("2022.1.1. 이후 취득은 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계(없으면 0)를 입력해야 최소납부(200만원) 판정을 할 수 있습니다.");
      return fail();
    }
    const minTax = calcMinTax177_2({ acquisitionTax, judgeTax: args.minTaxJudgeTax, priorTax: prior ?? 0, minTaxBaseTax: args.minTaxBaseTax, exemptAmount: amount });
    minTaxJudgedTax = minTax.judgedTax;
    legalBasis.push(ACQUISITION_RENTAL.MIN_TAX);
    if (minTax.applied) {
      minTaxApplied = true;
      tier = "exempt_min_tax";
      rate = C.MIN_TAX_RATE;
      amount = minTax.amount;
      formula = `산출세액 ${won(minTaxJudgedTax)}원 > ${won(C.MIN_TAX_CAP)}원 — 최소납부 100분의 85 감면 = ${won(args.minTaxBaseTax)} × 85% = ${won(amount)}`;
      if (args.isCorpSurcharged13) {
        legalBasis.push(ACQUISITION_RENTAL.SURCHARGE_13);
        warnings.push(`지방세법 §13①~④ 중과가 함께 걸려 85% 감면율은 중과분을 뺀 세액(${won(args.minTaxBaseTax)}원)에 적용했습니다(「제13조제1항부터 제4항까지의 세율은 적용하지 아니한 감면율」). 지방교육세 연동은 확인 필요.`);
      }
    } else {
      formula = `산출세액 ${won(minTaxJudgedTax)}원 ≤ ${won(C.MIN_TAX_CAP)}원 — 취득세 면제 유지 = ${won(amount)}`;
    }
  } else if (tier === "exempt") {
    formula = `취득세 면제 = ${won(amount)}`;
  } else {
    formula = `장기임대 ${rate * 100}% 경감 = ${won(acquisitionTax)} × ${rate * 100}% = ${won(amount)}`;
  }

  if (args.isOtherSurcharged) {
    warnings.push("다주택 중과(§13의2) 등이 함께 적용되었습니다 — 감면은 중과 반영 세액에 적용했습니다(확인 필요).");
  }
  if (path === "land") {
    // 계획서 V-5 — §31의3①은 토지 감면율을 「…을 건축하기 위하여 토지를 취득하는 경우」로 명시 · §31①(2022~2024)은 토지 각 호가 없다
    warnings.push(regime.provision === "sec31_3"
      ? "토지는 건축할 임대형기숙사·공동주택의 전용면적으로 감면율을 판정했습니다(§31의3①1호 가목·2호 가목 「…을 건축하기 위하여 토지를 취득하는 경우」). 전용면적이 여러 구간에 걸치는 주택을 함께 지으면 토지를 나누는 방법은 확인 필요."
      : "토지는 건축할 공동주택의 전용면적으로 감면율을 판정했습니다 — §31①은 토지의 감면율을 따로 정하지 않아 확인 필요(조세심판원 2024지2062 사건의 처분청은 60㎡ 이하 공동주택을 지을 토지에 100분의 85 감면을 적용 — 그 사건의 쟁점은 아님).");
  }
  // 계획서 V-6 — 문언 「(추가로 취득한 결과로 20호 이상을 보유하게 되었을 때에는 그 20호부터 초과분까지를 포함한다)」
  if (tier === "half" || tier === "quarter") warnings.push("「20호 이상」 — 한 번에 20호 이상 취득하거나 20호 이상 보유한 임대사업자가 추가 취득하는 경우입니다. 추가 취득으로 20호 이상이 되었으면 20호째부터 초과분까지만 경감 대상입니다.");
  warnings.push(
    path === "land"
      ? "추징 사유: 토지 취득일부터 2년 내 미착공 · 임대의무기간 중 임대 외 용도 사용·매각·증여 · 임대사업자 등록 말소(계산에 반영하지 않음)."
      : "추징 사유: 임대의무기간 중 임대 외 용도 사용·매각·증여 · 임대사업자 등록 말소(계산에 반영하지 않음).",
  );

  return {
    isEligible: true, path, tier, reductionRate: rate, provision: regime.provision, amount, minTaxApplied, minTaxJudgedTax,
    formula, warnings, ineligibleReasons: [], legalBasis,
  };
}
