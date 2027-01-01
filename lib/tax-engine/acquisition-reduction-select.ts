/**
 * 취득세 감면 후보 수집·선택 — 지방세특례제한법 §180 중복배제(감면세액 큰 1건)
 * (`acquisition-tax.ts`가 800줄 상한을 넘어 분리 — 동작은 그대로)
 *
 * 후보: 생애최초(§36의3) · 자경농지(§6) · 출산·양육(§36의5) · 전세사기피해자(§36의4) · 민간임대사업자(§31·§31의3) ·
 * 주거환경개선·재개발(§74④⑤ — 2023.1.1. 이후 취득) — 이들끼리는 큰 1건(§180 본문).
 * 주거환경개선·재개발이 2022.12.31. 이전 취득(또는 2023.1.1. 전 관리처분 인가 재개발 소유자)이면 §180 종전 단서로 §73처럼 먼저
 * 적용하고 남은 세액에 다른 감면 1건을 건다(순차 적용 — 판정이 `stackWithOthers`로 알린다).
 * 토지수용 대체취득(§73)은 §180 단서로 다른 특례와 모두 적용한다 — 후보 경쟁에 넣지 않고, §73으로 먼저 면제한 뒤
 * 남은 초과액 세액에 다른 감면 1건을 건다(순차 적용 · `acquisition-reduction-stack.ts`). §73 불성립·환매권(전액 면제)은 종전 그대로다.
 * 천재지변 피해(§92)도 §180 단서로 다른 감면과 함께 적용 — §73과 같은 1차 감면(§73·§92 간 큰 1건)이다. 국가유공자 대부금(§29①)은 §180 본문 후보(큰 1건)다.
 * 선택 뒤 감면받은 취득세의 부가세(지방교육세 감면·감면분 농특세·6호 농특세 재산정)까지 계산한다.
 */
import { ACQUISITION, ACQUISITION_AGRI, ACQUISITION_CONST, ACQUISITION_RENTAL, ACQUISITION_REPLACEMENT } from "./legal-codes";
import { ACQUISITION_VETERAN_CALAMITY } from "./legal-codes";
import { ACQUISITION_REDUCTION_NAMES } from "./acquisition-reduction-names";
import { ACQUISITION_URBAN_REDEV } from "./legal-codes";
import { calcFirstHomeReductionAmount } from "./acquisition-first-home-era";
import { collectFixedDeductionCandidates } from "./acquisition-fixed-deduction-reductions";
import { computeReductionSurtax } from "./acquisition-reduction-surtax";
import type { ReductionSurtaxResult } from "./acquisition-reduction-surtax";
import type { AdditionalTaxResult } from "./acquisition-tax-rate";
import type { assessSelfCultivationReduction } from "./acquisition-self-cultivation-reduction";
import type { ExtendedSurchargeDecision } from "./acquisition-surcharge";
import { assessPrivateRentalReduction } from "./acquisition-private-rental-reduction";
import { assessAgriFacilityReduction, assessReturnFarmerReduction } from "./acquisition-agri-reduction";
import { assessSeominHouseReduction } from "./acquisition-seomin-reduction";
import type { AgriReductionDetail } from "./types/acquisition-agri.types";
import type { SeominHouseDetail } from "./types/acquisition-seomin.types";
import { assessReplacementReduction } from "./acquisition-replacement-reduction";
import { assessVeteranLoanReduction } from "./acquisition-veteran-loan-reduction";
import { assessCalamityReduction } from "./acquisition-calamity-reduction";
import { calamityLostToUrban, lostToCalamity, resolveReplacementVsCalamity, urbanBeatsCalamity } from "./acquisition-calamity-primary";
import { legacy180Notice } from "./acquisition-reduction-unselected";
import type { ReductionWarningSource } from "./acquisition-reduction-unselected";
import type { CalamityDetail, VeteranLoanDetail } from "./types/acquisition-veteran-calamity.types";
import { collectRegionalHousingCandidates } from "./acquisition-regional-housing-candidates";
import { resolveNationalHousingScaleArea } from "./acquisition-rural-vacant-reduction";
import type { RegionalHousingDetail } from "./types/acquisition-regional-housing.types";
import { collectBusinessCandidates } from "./acquisition-business-candidates";
import type { BusinessReductionDetail } from "./types/acquisition-business.types";
import type { Limited25Params } from "./acquisition-limited-25";
import type { ReplacementRecalc } from "./acquisition-replacement-reduction";
import type { PrivateRentalDetail } from "./types/acquisition-rental.types";
import type { ReplacementDetail } from "./types/acquisition-replacement.types";
import type { StackedReduction } from "./types/acquisition-replacement.types";
import { applyStackedReduction } from "./acquisition-reduction-stack";
import { STACKED_REDUCTION_WARNING } from "./acquisition-reduction-stack";
import { URBAN_REDEV_STACKED_WARNING } from "./acquisition-reduction-stack";
import { CALAMITY_STACKED_WARNING } from "./acquisition-reduction-stack";
import type { PrimaryReduction } from "./acquisition-reduction-stack";
import type { RemainingSurtax } from "./acquisition-reduction-stack";
import { remainingAfterPrimary } from "./acquisition-reduction-stack";
import { assessUrbanRedevReduction } from "./acquisition-urban-redev-reduction";
import type { UrbanRedevDetail } from "./types/acquisition-urban-redev.types";
import { safeMultiplyThenDivide } from "./tax-utils";
import { reductionWholeHouseValue } from "./acquisition-reduction-whole-value";
import type { AcquisitionReductionType, AcquisitionTaxInput } from "./types/acquisition.types";
import { wholeHouseShare } from "./acquisition-reduction-whole-value";

export interface ReductionCandidate {
  amount: number;
  type: AcquisitionReductionType;
  legalBasis: string;
  label: string;
  /** 결과 화면 산식 (생애최초 — 구간별 면제·50%·한도) */
  formula?: string;
  /** 감면법령이 정한 취득세 감면율 — 지방교육세 연동(§151①1호 다목1)) · 정액 공제면 undefined */
  reductionRate?: number;
  /** 자경농지 면적 한도 초과 — 경감대상 비율(지특령 §3②3호) */
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
  /** 출산·양육·전세사기 정액 한도 — 6호 농특세 재산정 */
  fixedDeductionCap?: number;
  /** 토지수용 대체취득 — 초과액으로 다시 계산한 지방교육세·6호 감면(감면율 없음) */
  replacementSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number; isRepurchase: boolean };
  /** 주거환경개선·재개발 종전 소유자 — 면제분·과세분별로 구한 교육세·6호 감면(감면율 없음) */
  urbanRedevSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number };
  /** 주거환경개선·재개발 — 판정이 적용 조문·시기로 정한 감면분 농특세 비과세 근거 */
  urbanRedevRuralBasis?: readonly string[];
  /** 국가유공자 대부금(§29①)·천재지변(§92) — 초과분으로 다시 계산한 교육세·6호 감면(감면율 없음) */
  excessSurtax?: { localEducationTaxReduction: number; ruralSpecialTaxReduction: number };
  /** 25% 경감형(§75의5·§33의3④·§75의6) — 6호 농특세를 같은 규칙(한도·조례)으로 2% 치환 세액에 다시 적용한다 */
  limited25?: Limited25Params;
}

export interface ReductionSelection {
  reductionAmount: number;
  reductionType: AcquisitionReductionType | undefined;
  bestReduction: ReductionCandidate;
  reductionSurtax: ReductionSurtaxResult;
  totalTaxAfterReduction: number;
  warnings: string[];
  legalBasis: string[];
  /** 민간임대사업자 판정 — 토글을 켠 경우만 */
  privateRentalDetail?: PrivateRentalDetail;
  /** 토지수용 대체취득 판정 — 토글을 켠 경우만 */
  replacementDetail?: ReplacementDetail;
  /** 주거환경개선·재개발 판정 — 토글을 켠 경우만 */
  urbanRedevDetail?: UrbanRedevDetail;
  /** 농업용 시설(§6②)·귀농인(§6④)·서민주택(§33②) 판정 — 토글을 켠 경우만 */
  agriFacilityDetail?: AgriReductionDetail;
  returnFarmerDetail?: AgriReductionDetail;
  seominHouseDetail?: SeominHouseDetail;
  /** 국가유공자 대부금(§29①)·천재지변 피해(§92) 판정 — 토글을 켠 경우만 */
  veteranLoanDetail?: VeteranLoanDetail;
  calamityDetail?: CalamityDetail;
  /** 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 판정 — 토글을 켠 경우만 */
  popDeclineDetail?: RegionalHousingDetail;
  unsoldAptDetail?: RegionalHousingDetail;
  ruralHousingDetail?: RegionalHousingDetail;
  vacantHouseDetail?: RegionalHousingDetail;
  /** 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 판정 — 토글을 켠 경우만 */
  knowledgeCenterDetail?: BusinessReductionDetail;
  startupDetail?: BusinessReductionDetail;
  factoryRelocDetail?: BusinessReductionDetail;
  /** 먼저 적용한 감면(§73 · 종전 §74)과 함께 적용된 다른 감면(§180 단서) — 있으면 위 `reductionAmount`·`reductionSurtax`는 합계 */
  stacked?: StackedSelection;
  /** 상세 카드가 없는 후보(생애최초·출산·양육·전세사기)의 판정 고지 — §180에서 지면 결과 경고에서 뺀다(AR-08 후속) */
  sourceWarnings: ReductionWarningSource[];
  /** 생애최초 감면으로 §13의2 중과를 걷은 계산 — 다른 감면은 이 계산의 비교에서 빠졌다(AF-04 · 상세 「미적용」 사유가 다르다) */
  firstHomeLifted?: boolean;
  /** 먼저 적용한 감면(§73·§92·종전 §74) — 순차 적용 경로만 · 남은 세액 0으로 감면액 0원이 된 상세의 사유(AF-09) */
  primaryType?: PrimaryReduction["type"];
  /** 먼저 적용한 감면 뒤 남은 세액 — 0일 때만 0원 사유를 「먼저 적용한 감면 뒤」로 쓴다(AF-09 보완) */
  primaryRemaining?: number;
}

/** §73 뒤 남은 초과액 세액에 적용한 다른 감면 1건 — 결과 필드(`reduction`)와 계산 과정 표시용 부가 정보 */
export interface StackedSelection {
  reduction: StackedReduction;
  surtax: ReductionSurtaxResult;
  eligibleAreaShare?: { eligibleArea: number; totalArea: number };
  /** 합계에 들어간 먼저 적용한 감면분(§73 · 종전 §74) 지방교육세·6호 감면 */
  replacementEdu: number;
  replacementRural6: number;
  /** 계산 과정 문구 — 「대체취득 면제분」 · 「주거환경개선·재개발 감면분」 */
  primaryPartLabel: string;
  primaryNote: string;
}

export interface SelectArgs {
  input: AcquisitionTaxInput;
  /** 부담부증여 재정의 뒤 물건·원인 */
  effectiveInput: Pick<AcquisitionTaxInput, "propertyType" | "acquisitionCause">;
  /** §20 취득일 */
  acquisitionDate: string;
  taxBase: number;
  acquisitionTax: number;
  /** 출산·양육 산출세액 — §11① 세율 적용액(중과 배제) · 민간임대 §177의2 85% 대상(§13①~④ 중과분 제외) */
  baseRateTax: number;
  /** 민간임대 §177의2 — §13①~④ 법인·공장 중과 해당 · §13의2·사치성 등 그 밖의 중과 해당 */
  isCorpSurcharged13: boolean;
  isOtherSurcharged: boolean;
  firstHomeInfo: ExtendedSurchargeDecision["firstHomeReduction"];
  selfCultivResult: ReturnType<typeof assessSelfCultivationReduction>;
  /** 자경농지 판정을 세액만 바꿔 다시 부른다 — §73 뒤 남은 초과액 세액 기준 */
  assessSelfCultivation: (acquisitionTax: number) => ReturnType<typeof assessSelfCultivationReduction>;
  additional: AdditionalTaxResult;
  ruralSpecialTax: number;
  totalTax: number;
  /** 토지수용 대체취득 — 초과액 세액·부가세 재계산(중과·세율 맥락은 호출부가 닫는다) · 적용 세율 · §13의2 등 중과 여부 */
  replacementRecalc: ReplacementRecalc;
  appliedRate: number;
  isAnySurcharged: boolean;
}

type SelfCultivResult = ReturnType<typeof assessSelfCultivationReduction>;

/** 후보 1~6(생애최초·자경농지·출산·양육·전세사기·민간임대·주거환경개선·재개발) 수집 — 산출세액만 바꿔 두 번(전체·먼저 적용한 감면 뒤 남은 세액) 부를 수 있다 */
function collectOtherCandidates(
  args: SelectArgs,
  ctx: { acquisitionTax: number; baseRateTax: number; selfCultivResult: SelfCultivResult; urbanRedevDetail?: UrbanRedevDetail; remainingSurtax?: RemainingSurtax },
): {
  candidates: ReductionCandidate[]; warnings: string[]; privateRentalDetail?: PrivateRentalDetail;
  agriFacilityDetail?: AgriReductionDetail; returnFarmerDetail?: AgriReductionDetail; seominHouseDetail?: SeominHouseDetail;
  veteranLoanDetail?: VeteranLoanDetail; sourceWarnings: ReductionWarningSource[];
} & Omit<ReturnType<typeof collectRegionalHousingCandidates>, "candidates" | "warnings"> & Omit<ReturnType<typeof collectBusinessCandidates>, "candidates" | "warnings"> {
  const { input, effectiveInput, taxBase, firstHomeInfo } = args;
  const { acquisitionTax, baseRateTax, selfCultivResult } = ctx;
  const warnings: string[] = [];
  const reductionCandidates: ReductionCandidate[] = [];
  const sourceWarnings: ReductionWarningSource[] = [];
  const lifted = firstHomeInfo?.liftedSurchargeRate !== undefined;
  // 후보 1: 생애최초 감면 (§36의3) — 구간·한도·금액은 `acquisition-first-home-era.ts` 단일 소스
  //   (2022.6.20. 이전 취득은 종전 ① 면제·50% · 300만원 한도는 2025.1.1. 이후 소형주택만)
  // 판정 고지(구간 미적용·종전 소득 요건·300만원 구간 전·추징 사유)는 종전에 결과에 실리지 않았다
  if (firstHomeInfo) warnings.push(...firstHomeInfo.warnings);
  if (firstHomeInfo?.isEligible && firstHomeInfo.regime) {
    const { amount, formula, reductionRate } = calcFirstHomeReductionAmount({
      regime: firstHomeInfo.regime,
      acquisitionTax,
      // 종전 ① 1.5억 면제 구간 — 공유지분은 주택 전체 가액으로 판정(조세심판원 2025지2487)
      acquisitionValue: reductionWholeHouseValue(taxBase, wholeHouseShare(input)),
      maxReductionAmount: firstHomeInfo.maxReductionAmount,
    });
    reductionCandidates.push({
      amount,
      type: "first_home",
      legalBasis: ACQUISITION.FIRST_HOME_REDUCTION,
      label: firstHomeInfo.smallTierBasis === "small_house"
        ? "생애최초 감면 (소형주택 300만 한도)"
        : firstHomeInfo.smallTierBasis === "officetel"
          ? "생애최초 감면 (오피스텔 300만 한도)"
        : firstHomeInfo.smallTierBasis === "depopulation_area"
          ? "생애최초 감면 (인구감소지역 300만 한도)"
          : firstHomeInfo.smallTierBasis === "under_40"
            ? "생애최초 감면 (40세 미만 300만 한도)"
            : "생애최초 감면",
      formula,
      reductionRate,
    });
    // 생애최초로 중과를 걷은 계산은 진 경우에도 세율에 반영돼 있어 고지를 남긴다
    if (!lifted) {
      sourceWarnings.push({ type: "first_home", isEligible: true, amount, warnings: firstHomeInfo.warnings });
    }
  }

  // 후보 2: [P2-5] 자경농지 50% 감면 (지특법 §6) — selfCultivResult는 위에서 선-계산됨.
  if (selfCultivResult.isEligible) {
    reductionCandidates.push({
      amount: selfCultivResult.reductionAmount,
      type: "self_cultivation",
      legalBasis: `${ACQUISITION.SELF_CULTIVATION_REDUCTION}①`,
      label: "자경농지 감면 (50%)",
      reductionRate: ACQUISITION_CONST.SELF_CULTIVATION_REDUCTION_RATE,
      eligibleAreaShare: selfCultivResult.eligibleAreaShare,
    });
  }

  // 후보 3·4: 출산·양육(§36의5) · 전세사기피해자(§36의4) 정액 공제 — `acquisition-fixed-deduction-reductions.ts` 단일 소스
  const fixedDeduction = collectFixedDeductionCandidates({
    isBirthChildcare: input.isBirthChildcare,
    childBirthDate: input.childBirthDate,
    birthOneHomeHousehold: input.birthOneHomeHousehold,
    isJeonseFraudVictim: input.isJeonseFraudVictim,
    propertyType: effectiveInput.propertyType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquiredBy: input.acquiredBy,
    isLuxuryProperty: input.isLuxuryProperty,
    luxuryType: input.luxuryType,
    acquisitionDate: args.acquisitionDate,
    acquisitionValue: taxBase,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
    wholeHouseShare: wholeHouseShare(input),
    baseRateTax: baseRateTax,
    acquisitionTax,
  });
  warnings.push(...fixedDeduction.warnings);
  // 생애최초 감면으로 §13의2 중과를 걷은 계산(§36의3① 괄호)에서는 기본세율 세액이 생애최초 감면을 전제로
  // 한다 — 다른 감면은 중과세율로 다시 계산한 시나리오와 견준다(`acquisition-first-home-lift.ts`).
  if (!lifted) {
    reductionCandidates.push(...fixedDeduction.candidates);
    sourceWarnings.push(...fixedDeduction.sources);
  }

  // 후보 5: 민간임대사업자(지특법 §31①②·§31의3①②) — 중과 반영 세액에 건다(Q-1) · §177의2 85%는 §13①~④ 중과분 제외 세액
  let privateRentalDetail: PrivateRentalDetail | undefined;
  if (input.isPrivateRentalReduction) {
    privateRentalDetail = assessPrivateRentalReduction({
      input,
      propertyType: effectiveInput.propertyType,
      acquisitionCause: effectiveInput.acquisitionCause,
      acquisitionDate: args.acquisitionDate,
      taxBase,
      acquisitionTax,
      minTaxBaseTax: args.isCorpSurcharged13 ? baseRateTax : acquisitionTax,
      // §177의2 200만원은 「「지방세법」에 따라 산출한 취득세의 세액」 — 순차 적용에서도 1차 감면 전 산출세액(AR-07)
      minTaxJudgeTax: args.acquisitionTax,
      isCorpSurcharged13: args.isCorpSurcharged13,
      isOtherSurcharged: args.isOtherSurcharged,
      isLuxuryProperty: input.isLuxuryProperty,
      luxuryType: input.luxuryType,
    });
    warnings.push(...privateRentalDetail.warnings, ...privateRentalDetail.ineligibleReasons.map((r) => `민간임대사업자 감면 불성립 — ${r}`));
    if (privateRentalDetail.isEligible) {
      reductionCandidates.push({
        amount: privateRentalDetail.amount,
        type: "private_rental",
        legalBasis: privateRentalDetail.provision === "sec31_3" ? ACQUISITION_RENTAL.SECTION_31_3 : ACQUISITION_RENTAL.SECTION_31,
        label: "민간임대사업자 감면",
        formula: privateRentalDetail.formula,
        reductionRate: privateRentalDetail.reductionRate,
      });
    }
  }

  // 후보 6: 주거환경개선·재개발(지특법 §74④⑤) — 판정은 호출부가 맞는 산출세액으로 해 넘긴다(고지는 호출부가 한 번만 싣는다)
  if (ctx.urbanRedevDetail?.isEligible) reductionCandidates.push(toUrbanRedevCandidate(ctx.urbanRedevDetail));

  // 후보 7~9: 농업용 시설(§6②) · 귀농인(§6④) · 서민주택(§33②) — 동액이면 기존 감면(§6①·생애최초)이 표시되도록 후보 맨 앞에 둔다(`>=`는 나중 후보가 이긴다 · Q-4)
  const agri = collectAgriSeominCandidates(args, ctx.acquisitionTax);
  warnings.push(...agri.warnings);
  // 후보 10: 국가유공자 대부금(§29①) — 순차 적용 뒤에는 남은 세액이 상한(감면액 = min(남은 세액, 산출세액 − 초과분 세액))
  let veteranLoanDetail: VeteranLoanDetail | undefined;
  if (input.isVeteranLoanReduction) {
    veteranLoanDetail = assessVeteranLoanReduction({
      input, propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause, acquisitionDate: args.acquisitionDate,
      taxBase, acquisitionTax: ctx.acquisitionTax, fullTax: args.acquisitionTax, additional: args.additional, ruralSpecialTax: args.ruralSpecialTax,
      recalc: args.replacementRecalc, isSurcharged: args.isAnySurcharged,
    });
    warnings.push(...veteranLoanDetail.warnings, ...veteranLoanDetail.ineligibleReasons.map((r) => `국가유공자 대부금 감면 불성립 — ${r}`));
    if (veteranLoanDetail.isEligible) {
      agri.candidates.push({
        amount: veteranLoanDetail.amount, type: "veteran_loan", legalBasis: ACQUISITION_VETERAN_CALAMITY.SECTION_29_1, label: "국가유공자 대부금 감면",
        formula: veteranLoanDetail.formula,
        excessSurtax: { localEducationTaxReduction: veteranLoanDetail.localEducationTaxReduction, ruralSpecialTaxReduction: veteranLoanDetail.ruralSpecialTaxReduction },
      });
    }
  }
  // 후보 11~14: 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) — 동액이면 기존 감면이 이기도록 같은 배열 앞쪽에 둔다
  const { candidates: regionalCandidates, warnings: regionalWarnings, ...regionalDetails } = collectRegionalHousingCandidates({
    input, propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: args.acquisitionDate, taxBase, acquisitionTax: ctx.acquisitionTax,
  });
  warnings.push(...regionalWarnings);
  agri.candidates.unshift(...regionalCandidates);
  // 후보 15~17: 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) — 동액이면 기존 감면이 이기도록 같은 배열 맨 앞에 둔다
  const { candidates: businessCandidates, warnings: businessWarnings, ...businessDetails } = collectBusinessCandidates({
    input, propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: args.acquisitionDate, taxBase, acquisitionTax: ctx.acquisitionTax, isSurcharged: args.isAnySurcharged,
    fullTax: args.acquisitionTax, additional: args.additional, ruralSpecialTax: args.ruralSpecialTax, recalc: args.replacementRecalc,
    // §177의2 85% 대상(§13①~④ 중과분 제외) · 200만원 판정은 1차 감면 전 산출세액(AR-07)
    minTaxBaseTax: args.isCorpSurcharged13 ? ctx.baseRateTax : ctx.acquisitionTax, minTaxJudgeTax: args.acquisitionTax,
    isCorpSurcharged13: args.isCorpSurcharged13, remainingSurtax: ctx.remainingSurtax,
  });
  warnings.push(...businessWarnings);
  agri.candidates.unshift(...businessCandidates);
  for (const n of lifted ? [] : agri.candidates) {
    const same = reductionCandidates.find((c) => c.amount === n.amount && (c.type === "first_home" || c.type === "self_cultivation"));
    if (same) {
      warnings.push(`${ACQUISITION_REDUCTION_NAMES[n.type]} 감면도 요건을 충족해 감면세액이 ${ACQUISITION_REDUCTION_NAMES[same.type]} 감면과 같습니다(${n.amount.toLocaleString("ko-KR")}원) — 지방세특례제한법 §180에 따라 1건만 적용하므로 ${ACQUISITION_REDUCTION_NAMES[same.type]} 감면을 표시했습니다. 두 감면의 사후관리(추징) 요건은 다릅니다.`);
    }
  }
  reductionCandidates.unshift(...agri.candidates);

  return {
    // 생애최초로 §13의2 중과를 걷은 계산(§36의3① 괄호)은 생애최초 감면 적용이 전제다 — 다른 감면은 중과세율로 다시 계산한
    // 시나리오(`acquisition-first-home-lift.ts`)에서 견주므로 이 계산의 §180 비교에 넣지 않는다(AF-04 · 판정 상세는 그대로 싣는다)
    candidates: lifted ? reductionCandidates.filter((c) => c.type === "first_home") : reductionCandidates, warnings, privateRentalDetail,
    agriFacilityDetail: agri.agriFacilityDetail, returnFarmerDetail: agri.returnFarmerDetail, seominHouseDetail: agri.seominHouseDetail,
    veteranLoanDetail, sourceWarnings, ...regionalDetails, ...businessDetails,
  };
}

/** §6②·§6④·§33② 후보 — 산출세액만 바꿔 두 번(전체·먼저 적용한 감면 뒤 남은 세액) 부를 수 있다 */
function collectAgriSeominCandidates(args: SelectArgs, acquisitionTax: number): {
  candidates: ReductionCandidate[]; warnings: string[];
  agriFacilityDetail?: AgriReductionDetail; returnFarmerDetail?: AgriReductionDetail; seominHouseDetail?: SeominHouseDetail;
} {
  const { input, effectiveInput } = args;
  const candidates: ReductionCandidate[] = [];
  const warnings: string[] = [];
  const common = { propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause, acquisitionDate: args.acquisitionDate, acquisitionTax };
  let agriFacilityDetail: AgriReductionDetail | undefined;
  let returnFarmerDetail: AgriReductionDetail | undefined;
  let seominHouseDetail: SeominHouseDetail | undefined;
  if (input.isAgriFacilityReduction) {
    agriFacilityDetail = assessAgriFacilityReduction({ input, ...common });
    warnings.push(...agriFacilityDetail.warnings, ...agriFacilityDetail.ineligibleReasons.map((r) => `농업용 시설 감면 불성립 — ${r}`));
    if (agriFacilityDetail.isEligible) {
      candidates.push({
        amount: agriFacilityDetail.amount, type: "agri_facility", legalBasis: ACQUISITION_AGRI.SECTION_6_2, label: "농업용 시설 감면 (50%)",
        formula: agriFacilityDetail.formula, reductionRate: agriFacilityDetail.reductionRate,
      });
    }
  }
  if (input.isReturnFarmerReduction) {
    returnFarmerDetail = assessReturnFarmerReduction({ input, ...common });
    warnings.push(...returnFarmerDetail.warnings, ...returnFarmerDetail.ineligibleReasons.map((r) => `귀농인 감면 불성립 — ${r}`));
    if (returnFarmerDetail.isEligible) {
      candidates.push({
        amount: returnFarmerDetail.amount, type: "return_farmer", legalBasis: ACQUISITION_AGRI.SECTION_6_4, label: "귀농인 감면 (50%)",
        formula: returnFarmerDetail.formula, reductionRate: returnFarmerDetail.reductionRate, eligibleAreaShare: returnFarmerDetail.eligibleAreaShare,
      });
    }
  }
  if (input.isSeominHouseReduction) {
    seominHouseDetail = assessSeominHouseReduction({ input, ...common, taxBase: args.taxBase });
    warnings.push(...seominHouseDetail.warnings, ...seominHouseDetail.ineligibleReasons.map((r) => `서민주택 면제 불성립 — ${r}`));
    if (seominHouseDetail.isEligible) {
      candidates.push({
        amount: seominHouseDetail.amount, type: "seomin_house", legalBasis: ACQUISITION_AGRI.SECTION_33_2, label: "서민주택 면제",
        formula: seominHouseDetail.formula, reductionRate: seominHouseDetail.reductionRate,
      });
    }
  }
  return { candidates, warnings, agriFacilityDetail, returnFarmerDetail, seominHouseDetail };
}

/** 주거환경개선·재개발 감면 후보 — 감면율이 하나면 감면율 경로, 면제분·과세분이 갈리면(종전 소유자) 판정이 구한 교육세·6호 감면 */
function toUrbanRedevCandidate(d: UrbanRedevDetail): ReductionCandidate {
  const isHI = d.project === "housing_improvement";
  return {
    amount: d.amount,
    type: "urban_redev",
    legalBasis: d.reductionSection ?? (isHI ? ACQUISITION_URBAN_REDEV.SECTION_74_4 : ACQUISITION_URBAN_REDEV.SECTION_74_5),
    label: "주거환경개선·재개발 감면",
    formula: d.formula,
    reductionRate: d.reductionRate,
    urbanRedevSurtax: d.reductionRate === undefined
      ? { localEducationTaxReduction: d.localEducationTaxReduction ?? 0, ruralSpecialTaxReduction: d.ruralSpecialTaxReduction ?? 0 }
      : undefined,
    urbanRedevRuralBasis: d.ruralExemptBasis,
  };
}

/** 토지수용 대체취득(§73) 감면 후보 — 단독 적용(환매권 등 순차 적용 아님)일 때 §180 큰 1건 경쟁에 넣는다 */
function toReplacementCandidate(d: ReplacementDetail): ReductionCandidate {
  return {
    amount: d.amount,
    type: "replacement",
    legalBasis: d.path === "repurchase" ? ACQUISITION_REPLACEMENT.SECTION_73_3 : ACQUISITION_REPLACEMENT.SECTION_73,
    label: "토지수용 대체취득 감면",
    formula: d.formula,
    replacementSurtax: {
      localEducationTaxReduction: d.localEducationTaxReduction,
      ruralSpecialTaxReduction: d.ruralSpecialTaxReduction,
      isRepurchase: d.path === "repurchase",
    },
  };
}

/** 천재지변 피해(§92) 1차 감면 후보 */
function toCalamityCandidate(d: CalamityDetail): ReductionCandidate {
  return {
    amount: d.amount,
    type: "calamity",
    legalBasis: d.path === "bereaved" ? ACQUISITION_VETERAN_CALAMITY.SECTION_92_5 : ACQUISITION_VETERAN_CALAMITY.SECTION_92_1,
    label: "천재지변 피해 감면",
    formula: d.formula,
    excessSurtax: { localEducationTaxReduction: d.localEducationTaxReduction, ruralSpecialTaxReduction: d.ruralSpecialTaxReduction },
  };
}

/** 4개 지역·주택 감면(§75의5·§33의3④·§16·§75의6) 판정 상세 — 후보 수집 결과에서 그대로 싣는다 */
function regionalOf(o: Pick<ReductionSelection, "popDeclineDetail" | "unsoldAptDetail" | "ruralHousingDetail" | "vacantHouseDetail">): Pick<ReductionSelection, "popDeclineDetail" | "unsoldAptDetail" | "ruralHousingDetail" | "vacantHouseDetail"> {
  return { popDeclineDetail: o.popDeclineDetail, unsoldAptDetail: o.unsoldAptDetail, ruralHousingDetail: o.ruralHousingDetail, vacantHouseDetail: o.vacantHouseDetail };
}

/** 선택된 감면이 §6②·§6④·§33②면 그 판정의 근거 조문 */
function agriLegalBasis(
  type: AcquisitionReductionType | StackedReduction["type"] | undefined,
  d: { agriFacilityDetail?: AgriReductionDetail; returnFarmerDetail?: AgriReductionDetail; seominHouseDetail?: SeominHouseDetail; veteranLoanDetail?: VeteranLoanDetail } & Pick<ReductionSelection, "popDeclineDetail" | "unsoldAptDetail" | "ruralHousingDetail" | "vacantHouseDetail" | "knowledgeCenterDetail" | "startupDetail" | "factoryRelocDetail">,
): string[] {
  if (type === "veteran_loan") return d.veteranLoanDetail?.legalBasis ?? [];
  if (type === "agri_facility") return d.agriFacilityDetail?.legalBasis ?? [];
  if (type === "return_farmer") return d.returnFarmerDetail?.legalBasis ?? [];
  if (type === "seomin_house") return d.seominHouseDetail?.legalBasis ?? [];
  if (type === "population_decline") return d.popDeclineDetail?.legalBasis ?? [];
  if (type === "unsold_apt") return d.unsoldAptDetail?.legalBasis ?? [];
  if (type === "rural_housing") return d.ruralHousingDetail?.legalBasis ?? [];
  if (type === "vacant_house") return d.vacantHouseDetail?.legalBasis ?? [];
  if (type === "knowledge_center") return d.knowledgeCenterDetail?.legalBasis ?? [];
  if (type === "startup") return d.startupDetail?.legalBasis ?? [];
  if (type === "factory_relocation") return d.factoryRelocDetail?.legalBasis ?? [];
  return [];
}

/** 사업용 3종(§58의2·§58의3·§80) 판정 상세 — 후보 수집 결과에서 그대로 싣는다 */
function businessOf(o: Pick<ReductionSelection, "knowledgeCenterDetail" | "startupDetail" | "factoryRelocDetail">): Pick<ReductionSelection, "knowledgeCenterDetail" | "startupDetail" | "factoryRelocDetail"> {
  return { knowledgeCenterDetail: o.knowledgeCenterDetail, startupDetail: o.startupDetail, factoryRelocDetail: o.factoryRelocDetail };
}

export function selectAcquisitionReduction(args: SelectArgs): ReductionSelection {
  const { input, effectiveInput, taxBase, acquisitionTax, firstHomeInfo, additional, ruralSpecialTax } = args;
  const warnings: string[] = [];
  const legalBasis: string[] = [];

  // 토지수용 대체취득(지특법 §73) 판정 — §180 단서로 다른 감면과 함께 적용하므로 후보 경쟁보다 먼저 판정한다
  let replacementDetail: ReplacementDetail | undefined;
  if (input.isReplacementReduction) {
    replacementDetail = assessReplacementReduction({
      input,
      propertyType: effectiveInput.propertyType,
      acquisitionCause: effectiveInput.acquisitionCause,
      acquisitionDate: args.acquisitionDate,
      taxBase,
      acquisitionTax,
      appliedRate: args.appliedRate,
      additional,
      ruralSpecialTax,
      recalc: args.replacementRecalc,
      isSurcharged: args.isAnySurcharged,
    });
  }
  // 천재지변 피해(지특법 §92) 판정 — §73과 같이 §180 단서로 다른 감면과 함께 적용 · §73·§92 간에는 큰 1건
  let calamityDetail: CalamityDetail | undefined;
  if (input.isCalamityReduction) {
    calamityDetail = assessCalamityReduction({
      input, propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause, acquisitionDate: args.acquisitionDate,
      taxBase, acquisitionTax, additional, ruralSpecialTax, recalc: args.replacementRecalc, isSurcharged: args.isAnySurcharged,
    });
    const arb = resolveReplacementVsCalamity(replacementDetail, calamityDetail);
    replacementDetail = arb.replacement;
    calamityDetail = arb.calamity;
  }
  // 순차 적용 대상 — 대체취득(§73①)이 성립해 초과액에 부과가 남는 경우. 환매권(§73③ 전액 면제)·불성립·감면액 0은 종전 그대로
  const replacementRemaining =
    replacementDetail?.isEligible && replacementDetail.path === "replacement" && replacementDetail.amount > 0
      ? Math.max(0, acquisitionTax - replacementDetail.amount)
      : undefined;

  // 주거환경개선·재개발(지특법 §74④⑤) 판정 — 세액이 달라지는 맥락마다 판정한다(전체 · §73 뒤 남은 세액)
  const assessUrban = (tax: number, baseTax: number, inStack: boolean): UrbanRedevDetail => assessUrbanRedevReduction({
    input,
    propertyType: effectiveInput.propertyType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: args.acquisitionDate,
    taxBase,
    acquisitionTax: tax,
    minTaxBaseTax: args.isCorpSurcharged13 ? baseTax : tax,
    // §177의2 200만원 판정 — 순차 적용(§73·§92 뒤)에서도 1차 감면 전 산출세액(AR-07)
    minTaxJudgeTax: acquisitionTax,
    isCorpSurcharged13: args.isCorpSurcharged13,
    isOtherSurcharged: args.isOtherSurcharged,
    recalc: args.replacementRecalc,
    additional,
    ruralSpecialTax,
    replacementEligible: replacementDetail?.isEligible === true,
    inStack,
  });
  let calamityRemaining =
    calamityDetail?.isEligible && calamityDetail.amount > 0 ? Math.max(0, acquisitionTax - calamityDetail.amount) : undefined;
  const stackedBaseOf = (remaining: number) => safeMultiplyThenDivide(args.baseRateTax, remaining, acquisitionTax);
  let urbanDetail: UrbanRedevDetail | undefined;
  let urbanPrimaryRemaining: number | undefined;
  if (input.isUrbanRedevReduction) {
    // 종전 §180 단서 — §74(2022.12.31. 이전 취득 등)와 §92가 함께 성립하면 큰 1건(§73은 §74 판정이 따로 막는다)
    const probe = calamityRemaining !== undefined ? assessUrban(acquisitionTax, args.baseRateTax, false) : undefined;
    const clash = probe !== undefined && calamityDetail !== undefined && probe.isEligible && probe.stackWithOthers && probe.amount > 0;
    if (clash && urbanBeatsCalamity(probe, calamityDetail!)) {
      calamityDetail = calamityLostToUrban(calamityDetail!, probe.amount);
      calamityRemaining = undefined;
    }
    urbanDetail = clash && calamityRemaining !== undefined
      ? lostToCalamity(probe!, calamityDetail!.amount)
      : replacementRemaining === undefined && (calamityRemaining === undefined || clash)
        ? (probe ?? assessUrban(acquisitionTax, args.baseRateTax, false))
        : assessUrban((replacementRemaining ?? calamityRemaining)!, stackedBaseOf((replacementRemaining ?? calamityRemaining)!), true);
    warnings.push(...urbanDetail.warnings, ...urbanDetail.ineligibleReasons.map((r) => `주거환경개선·재개발 감면 불성립 — ${r}`));
    // §180 종전 단서 — 2022.12.31. 이전 취득 등은 §74 감면을 먼저 적용하고 남은 세액에 다른 감면 1건(§73과 같은 순차 적용)
    if (replacementRemaining === undefined && calamityRemaining === undefined && urbanDetail.isEligible && urbanDetail.stackWithOthers && urbanDetail.amount > 0) {
      urbanPrimaryRemaining = Math.max(0, acquisitionTax - urbanDetail.amount);
    }
  }
  const stackRemaining = replacementRemaining ?? calamityRemaining ?? urbanPrimaryRemaining;

  // 먼저 적용하는 감면(1차) — §73 초과액 또는 종전 §74. 이 뒤 남은 세액에 다른 감면 1건을 건다
  let primary: PrimaryReduction | undefined;
  if (replacementDetail && replacementRemaining !== undefined) {
    const cand = toReplacementCandidate(replacementDetail);
    primary = {
      type: "replacement", candidate: cand, amount: replacementDetail.amount,
      surtaxArgs: { replacementSurtax: cand.replacementSurtax },
      remainingRuralBase: args.replacementRecalc(replacementDetail.excess ?? 0).additional.ruralSpecialTaxBase,
      stackedWarning: STACKED_REDUCTION_WARNING, partLabel: "대체취득 면제분", note: "§73 면제 뒤 남은 초과액 세액에 적용",
    };
  } else if (calamityDetail && calamityRemaining !== undefined) {
    const cand = toCalamityCandidate(calamityDetail);
    primary = {
      type: "calamity", candidate: cand, amount: calamityDetail.amount,
      surtaxArgs: { excessSurtax: cand.excessSurtax, ruralSpecialTax },
      remainingRuralBase: args.replacementRecalc(calamityDetail.excess ?? 0).additional.ruralSpecialTaxBase,
      stackedWarning: CALAMITY_STACKED_WARNING, partLabel: "천재지변 면제분", note: "§92 면제 뒤 남은 초과분 세액에 적용",
    };
  } else if (urbanDetail && urbanPrimaryRemaining !== undefined) {
    const cand = toUrbanRedevCandidate(urbanDetail);
    primary = {
      type: "urban_redev", candidate: cand, amount: urbanDetail.amount,
      surtaxArgs: {
        reductionRate: cand.reductionRate, urbanRedevSurtax: cand.urbanRedevSurtax, urbanRedevRuralBasis: cand.urbanRedevRuralBasis, areaSqm: resolveNationalHousingScaleArea(input).areaSqm, isRuralRegion: input.isRuralRegion,
        ruralSpecialTax, ruralSpecialTaxBase: additional.ruralSpecialTaxBase,
      },
      remainingRuralBase: additional.ruralSpecialTaxBase === undefined ? undefined : safeMultiplyThenDivide(additional.ruralSpecialTaxBase, urbanPrimaryRemaining, acquisitionTax),
      stackedWarning: URBAN_REDEV_STACKED_WARNING, partLabel: "주거환경개선·재개발 감면분", note: "§74 감면 뒤 남은 세액에 적용",
    };
  }

  // 남은 세액 기준 산출세액 — 출산·양육 §11① 세율분·민간임대 §177의2 85% 대상(중과분 제외)은 같은 비율로 줄인다(확인 필요)
  const stackedBaseRateTax = stackRemaining === undefined ? args.baseRateTax : stackedBaseOf(stackRemaining);
  const others = collectOtherCandidates(
    args,
    stackRemaining === undefined
      ? { acquisitionTax, baseRateTax: args.baseRateTax, selfCultivResult: args.selfCultivResult, urbanRedevDetail: urbanDetail }
      : { acquisitionTax: stackRemaining, baseRateTax: stackedBaseRateTax, selfCultivResult: args.assessSelfCultivation(stackRemaining),
          urbanRedevDetail: urbanPrimaryRemaining === undefined ? urbanDetail : undefined,
          remainingSurtax: primary ? remainingAfterPrimary(args, primary) : undefined },
  );
  warnings.push(...others.warnings);
  if (calamityDetail) {
    warnings.push(...calamityDetail.warnings, ...calamityDetail.ineligibleReasons.map((r) => `천재지변 피해 감면 불성립 — ${r}`));
  }
  if (replacementDetail) {
    warnings.push(...replacementDetail.warnings, ...replacementDetail.ineligibleReasons.map((r) => `토지수용 대체취득 감면 불성립 — ${r}`));
  }

  if (primary && stackRemaining !== undefined) {
    const legacyStacked = others.candidates.filter((c) => c.amount > 0).length >= 2 ? legacy180Notice(args.acquisitionDate) : undefined;
    if (legacyStacked) warnings.push(legacyStacked);
    const stacked = applyStackedReduction({
      args,
      primary,
      otherCandidates: others.candidates,
      remainingTax: stackRemaining,
      baseRateProrated: stackedBaseRateTax !== stackRemaining && args.baseRateTax !== acquisitionTax,
    });
    warnings.push(...stacked.warnings);
    legalBasis.push(...stacked.legalBasis);
    if (stacked.stacked?.reduction.type === "private_rental" && others.privateRentalDetail) legalBasis.push(...others.privateRentalDetail.legalBasis);
    legalBasis.push(...agriLegalBasis(stacked.stacked?.reduction.type, others));
    if (replacementDetail && primary.type === "replacement") legalBasis.push(...replacementDetail.legalBasis);
    if (calamityDetail && primary.type === "calamity") legalBasis.push(...calamityDetail.legalBasis);
    if (urbanDetail && (primary.type === "urban_redev" || stacked.stacked?.reduction.type === "urban_redev")) legalBasis.push(...urbanDetail.legalBasis);
    return {
      reductionAmount: stacked.reductionAmount,
      reductionType: primary.type,
      bestReduction: stacked.bestReduction,
      reductionSurtax: stacked.reductionSurtax,
      totalTaxAfterReduction: stacked.totalTaxAfterReduction,
      warnings,
      legalBasis,
      privateRentalDetail: others.privateRentalDetail,
      replacementDetail,
      urbanRedevDetail: urbanDetail,
      agriFacilityDetail: others.agriFacilityDetail,
      returnFarmerDetail: others.returnFarmerDetail,
      seominHouseDetail: others.seominHouseDetail,
      veteranLoanDetail: others.veteranLoanDetail,
      calamityDetail,
      ...regionalOf(others), ...businessOf(others),
      stacked: stacked.stacked,
      sourceWarnings: others.sourceWarnings,
      firstHomeLifted: firstHomeInfo?.liftedSurchargeRate !== undefined,
      primaryType: primary.type,
      primaryRemaining: stackRemaining,
    };
  }

  const reductionCandidates = [...others.candidates];
  // 후보 6: 토지수용 대체취득(지특법 §73) — 동액이면 나중에 push한 후보가 이긴다(`>=`)
  if (replacementDetail?.isEligible) reductionCandidates.push(toReplacementCandidate(replacementDetail));
  const privateRentalDetail = others.privateRentalDetail;

  // 감면되는 세액이 큰 1건 선택 (지방세특례제한법 §180)
  const bestReduction = reductionCandidates.reduce(
    (best, c) => (c.amount >= best.amount ? c : best),
    { amount: 0, type: "first_home" as AcquisitionReductionType, legalBasis: "", label: "" } as ReductionCandidate
  );

  const reductionAmount = bestReduction.amount;
  const reductionType = reductionAmount > 0 ? bestReduction.type : undefined;
  // 종전 §180 「감면율이 높은 것」(2022.12.31. 이전 성립) — 둘 이상 겨루면 비교 방식 확인 필요(Q-3)
  const legacy = reductionCandidates.filter((c) => c.amount > 0).length >= 2 ? legacy180Notice(args.acquisitionDate) : undefined;
  if (legacy) warnings.push(legacy);
  // 감면받은 취득세의 부가세 — 지방교육세 감면(§151①1호 다목1)) · 감면분 농특세(농특세법 §5①1호)
  const reductionSurtax = computeReductionSurtax({
    reductionType,
    reductionAmount,
    reductionRate: bestReduction.reductionRate,
    eligibleAreaShare: bestReduction.eligibleAreaShare,
    fixedDeductionCap: bestReduction.fixedDeductionCap,
    replacementSurtax: bestReduction.replacementSurtax,
    urbanRedevSurtax: bestReduction.urbanRedevSurtax,
    urbanRedevRuralBasis: bestReduction.urbanRedevRuralBasis,
    excessSurtax: bestReduction.excessSurtax,
    limited25: bestReduction.limited25,
    acquisitionDate: args.acquisitionDate,
    localEducationTax: additional.localEducationTax,
    propertyType: input.propertyType,
    areaSqm: resolveNationalHousingScaleArea(input).areaSqm,
    isRuralRegion: input.isRuralRegion,
    natHousingScope: additional.natHousingScope,
    ruralSpecialTax,
    ruralSpecialTaxBase: additional.ruralSpecialTaxBase,
    firstHome: reductionType === "first_home" && firstHomeInfo?.regime
      ? { regime: firstHomeInfo.regime, acquisitionValue: reductionWholeHouseValue(taxBase, wholeHouseShare(input)), maxReductionAmount: firstHomeInfo.maxReductionAmount }
      : undefined,
  });
  warnings.push(...reductionSurtax.warnings);
  if (reductionType) legalBasis.push(...reductionSurtax.legalBasis);
  if (reductionType === "private_rental" && privateRentalDetail) legalBasis.push(...privateRentalDetail.legalBasis);
  if (reductionType === "replacement" && replacementDetail) legalBasis.push(...replacementDetail.legalBasis);
  if (reductionType === "urban_redev" && urbanDetail) legalBasis.push(...urbanDetail.legalBasis);
  legalBasis.push(...agriLegalBasis(reductionType, others));
  const totalTaxAfterReduction = Math.max(
    0,
    args.totalTax - reductionAmount - reductionSurtax.localEducationTaxReduction - reductionSurtax.ruralSpecialTaxReduction
      + reductionSurtax.ruralSpecialTaxOnReduction,
  );


  return {
    reductionAmount, reductionType, bestReduction, reductionSurtax, totalTaxAfterReduction, warnings, legalBasis, privateRentalDetail, replacementDetail, urbanRedevDetail: urbanDetail,
    agriFacilityDetail: others.agriFacilityDetail, returnFarmerDetail: others.returnFarmerDetail, seominHouseDetail: others.seominHouseDetail,
    veteranLoanDetail: others.veteranLoanDetail, calamityDetail, ...regionalOf(others), ...businessOf(others), sourceWarnings: others.sourceWarnings,
    firstHomeLifted: firstHomeInfo?.liftedSurchargeRate !== undefined,
  };
}
