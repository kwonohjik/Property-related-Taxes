/**
 * 농업용 시설(지특법 §6②)·귀농인(§6④) 취득세 50% 경감 판정
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §3·§5 · 결정 Q-1~Q-4 2026-12-18)
 *
 * 감면 후보로 얹는다(D-2) — 감면액 = 산출세액 × 50%(§6④ 농지·임야는 면적 한도 초과 시 경감대상 비율만).
 * 자경농민 자격·소재지·면적은 §6① 헬퍼(`acquisition-self-cultivation-reduction.ts`)를 그대로 쓴다(D-3).
 * 필수 입력 미입력은 불성립 + 「(확인 필요)」 사유(차단은 화면 ⑧ · Zod ⑫ 몫) — 빈칸을 false·0으로 메꾸지 않는다.
 * 시점 게이트는 `acquisition-agri-era.ts` 단일 소스.
 */
import { nonFarmIncomeLimitText } from "./acquisition-2027-notices";
import { ACQUISITION, ACQUISITION_AGRI, ACQUISITION_AGRI_CONST as C } from "./legal-codes";
import { round2 } from "./area-utils";

/** 면적(소수 2자리) → 0.01㎡ 정수 — 안분을 정수로 해 부동소수 곱 뒤 floor의 1원 과소를 피한다(리뷰 AR-09 · `acquisition-calamity-reduction.ts`와 같은 방식) */
const centi = (a: number) => Math.round(round2(a) * 100);
import { acquisitionTimingToday } from "./acquisition-timing";
import {
  resolveAgriFacilityRegime, resolveReturnFarmerRegime, resolveReturnFarmPeriod,
} from "./acquisition-agri-era";
import {
  assessFarmerQualification, assessFarmlandAreaLimit, assessFarmlandLocation, NON_FARMLAND_ACQUISITION_CAUSES,
  selfCultivationShareText,
} from "./acquisition-self-cultivation-reduction";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { isRealIsoDate } from "./utc-date";
import type { AgriFacilityKind, AgriReductionDetail, AgriReductionInput } from "./types/acquisition-agri.types";
import type { AcquisitionTaxInput, SelfCultivationLandKind } from "./types/acquisition.types";

const won = (n: number) => n.toLocaleString("ko-KR");

export interface AgriArgs {
  input: AgriReductionInput & Pick<AcquisitionTaxInput,
    "acquiredBy" | "isSuccessorFarmer" | "farmingYears" | "nonFarmIncomeBelowLimit" | "farmlandOutsideUrbanArea"
    | "residesInSameOrAdjacentJurisdiction" | "farmlandLocationDistance" | "farmlandArea" | "existingFarmlandArea"
    | "selfCultivationLandKind" | "isFarmlandPromotionArea">;
  propertyType: string;
  acquisitionCause: string;
  /** §20 확정 취득일 */
  acquisitionDate: string;
  /** 중과 반영 산출 취득세 */
  acquisitionTax: number;
}

/** 영 §3④2호 단서 「소재지에 관한 제한을 받지 않는다」 — 고정식 온실(법 §6②1호)·축산 시설(2호). Q-2 (가): 주소지 거리(2호)만 면제 */
const isLocationExemptKind = (k: AgriFacilityKind | undefined) => k === "greenhouse" || k === "livestock";

const KIND_LABEL: Record<AgriFacilityKind, string> = {
  greenhouse: "고정식 온실", sericulture_mushroom: "양잠·버섯재배용 건축물", livestock: "축산 시설",
  warehouse: "창고", sorting: "농산물 선별처리시설",
};

const fail = (
  legalBasis: string[], reasons: string[], warnings: string[],
): AgriReductionDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

/** 영 §3④ 시설 소재지 요건 — 도시지역 밖(1호) + 주소지 거리(2호, 온실·축산은 면제 Q-2). 사유·고지 */
function assessFacilityLocation(args: {
  input: AgriArgs["input"]; acquisitionDate: string; kind: AgriFacilityKind | undefined; criteriaApplies: boolean;
}): { reasons: string[]; warnings: string[] } {
  const { input, acquisitionDate, kind, criteriaApplies } = args;
  if (!criteriaApplies) return { reasons: [], warnings: [] };
  const exempt = isLocationExemptKind(kind);
  const reasons = assessFarmlandLocation({
    acquisitionDate,
    outsideUrbanArea: input.farmlandOutsideUrbanArea,
    residesInSameOrAdjacentJurisdiction: input.residesInSameOrAdjacentJurisdiction,
    distanceKm: input.farmlandLocationDistance,
    subject: "시설",
    clauseRef: `${ACQUISITION.SELF_CULTIVATION_CRITERIA}④`,
    requireResidence: !exempt,
  });
  const warnings: string[] = [];
  if (exempt) {
    warnings.push(
      `${ACQUISITION.SELF_CULTIVATION_CRITERIA}④2호 단서는 고정식 온실·축산 시설에 「소재지에 관한 제한을 받지 않는다」고 정합니다. 주소지 거리(2호)만 면제하고 소재지가 도시지역 밖일 것(1호)은 요구해 계산했습니다 — 단서가 1호까지 면제하는지 해석례를 찾지 못했습니다(확인 필요).`,
    );
  }
  return { reasons, warnings };
}

/** §6② — 자경농민이 농업용으로 직접 사용하기 위하여 취득하는 시설 50% 경감 */
export function assessAgriFacilityReduction(args: AgriArgs): AgriReductionDetail {
  const { input, acquisitionDate, acquisitionTax } = args;
  const L = ACQUISITION_AGRI.SECTION_6_2;
  const legalBasis: string[] = [L];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const acq = acquisitionDate.slice(0, 10);
  const regime = resolveAgriFacilityRegime(acq);

  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acq})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(확인 필요).`);
    return fail(legalBasis, reasons, warnings);
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L}는 2029년 12월 31일까지 취득하는 시설에 적용합니다 (취득일 ${acq})`);
  }
  if (input.acquiredBy !== undefined && input.acquiredBy !== "individual") {
    reasons.push(`${L}는 자경농민(개인)이 취득하는 경우에 적용합니다.`);
  }
  if (args.propertyType !== "building") {
    reasons.push(`${L}는 건축물인 시설이 대상입니다 — 물건 유형 「건물」로 계산해야 합니다(시설의 부지인 토지는 감면 대상이 아닙니다).`);
  }
  if (args.acquisitionCause.startsWith("deemed_")) {
    reasons.push(`${L}는 시설을 취득하는 경우에 적용합니다 — 간주취득(과점주주·지목변경·개수)은 대상이 아닙니다.`);
  }
  if (!input.agriFacilityKind) {
    reasons.push("(확인 필요) 시설 종류가 선택되지 않았습니다 — 양잠·버섯재배용 건축물, 고정식 온실, 축산 시설, 창고, 농산물 선별처리시설 중 하나여야 합니다.");
  }
  const qualification = assessFarmerQualification({
    isSuccessorFarmer: input.isSuccessorFarmer,
    farmingYears: input.farmingYears,
    nonFarmIncomeBelowLimit: input.nonFarmIncomeBelowLimit,
    acquisitionDate: acq,
  });
  reasons.push(...qualification.ineligibleReasons);
  warnings.push(...qualification.warnings);
  if (input.farmerResidesNearOwnFarmland !== true) {
    reasons.push(`(확인 필요) 본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내에 거주하는지 확인되지 않았습니다 (${ACQUISITION.SELF_CULTIVATION_CRITERIA}①2호)`);
  }
  const loc = assessFacilityLocation({ input, acquisitionDate: acq, kind: input.agriFacilityKind, criteriaApplies: regime.criteriaApplies });
  reasons.push(...loc.reasons);
  warnings.push(...loc.warnings);
  if (regime.criteriaApplies) legalBasis.push(ACQUISITION_AGRI.DECREE_3_4);
  else warnings.push("2019.1.1. 전 취득 — 시설 소재지·주소지 기준(영 §3④)은 2019.1.1. 이후 취득분부터 적용되어 보지 않았습니다.");
  if (input.agriFacilityKind === "livestock") legalBasis.push(ACQUISITION_AGRI.DECREE_3_5);

  if (reasons.length > 0) return fail(legalBasis, reasons, warnings);

  if (args.acquisitionCause === "inheritance" || args.acquisitionCause === "inheritance_farmland" || args.acquisitionCause === "gift" || args.acquisitionCause === "burdened_gift") {
    warnings.push(`상속·증여로 취득한 시설도 「농업용으로 직접 사용하기 위하여 취득」하는 경우로 보아 계산했습니다 — 취득자가 직접 사용할 목적인지는 확인 필요입니다(해석례 미확인).`);
  }
  warnings.push(
    `농업용 시설 감면 적용 — ${L}(${KIND_LABEL[input.agriFacilityKind as AgriFacilityKind]}). 시설의 부지인 토지에는 적용하지 않습니다. 취득 후 농업용으로 직접 사용하지 않거나 다른 용도로 쓰면 「지방세특례제한법」 §178에 따라 추징될 수 있습니다.`,
  );
  const amount = applyRate(acquisitionTax, C.RATE_50);
  return {
    isEligible: true,
    amount,
    reductionRate: C.RATE_50,
    formula: `취득세 본세 ${won(acquisitionTax)} × 감면율 50% = ${won(amount)} (${L})`,
    warnings,
    ineligibleReasons: [],
    legalBasis,
  };
}

/** §6④ — 귀농인이 귀농일부터 3년 이내(또는 취득일부터 60일 이내 귀농) 취득하는 농지·임야·농업용 시설 50% 경감 */
export function assessReturnFarmerReduction(args: AgriArgs): AgriReductionDetail {
  const { input, acquisitionDate, acquisitionTax } = args;
  const L = ACQUISITION_AGRI.SECTION_6_4;
  const legalBasis: string[] = [L];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const acq = acquisitionDate.slice(0, 10);
  const farmDate = input.returnFarmDate && input.returnFarmDate !== "" ? input.returnFarmDate.slice(0, 10) : undefined;
  const regime = resolveReturnFarmerRegime(acq, farmDate);

  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acq})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(확인 필요).`);
    return fail(legalBasis, reasons, warnings);
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L}는 2027년 12월 31일까지 취득하는 경우에 적용합니다 (취득일 ${acq})`);
  }
  if (input.acquiredBy !== undefined && input.acquiredBy !== "individual") {
    reasons.push(`${L}는 귀농인(개인)이 취득하는 경우에 적용합니다.`);
  }

  // 대상 종류(D-4) — 농지 / 농지 조성 임야 / 농업용 시설(2022.1.1.~)
  type Target = "farmland" | "forest" | "facility";
  let target: Target | undefined;
  let kind: SelfCultivationLandKind | undefined;
  if (args.propertyType === "building") {
    if (!regime.facilityAllowed) reasons.push(`${L}의 대상에 농업용 시설이 들어간 것은 2022.1.1. 이후 취득분부터입니다 — 그 전 취득 건축물은 대상이 아닙니다.`);
    else target = "facility";
  } else if (args.propertyType === "land_farmland") {
    kind = input.selfCultivationLandKind === "pasture" ? "pasture" : input.selfCultivationLandKind === "forest" ? "forest" : "field";
    if (kind === "forest") reasons.push(`임야는 물건 유형 「토지」로 계산합니다 — 지방세법 시행령 §21의 농지가 아닙니다 (${L})`);
    else target = "farmland";
  } else if (args.propertyType === "land" && input.selfCultivationLandKind === "forest") {
    target = "forest";
    kind = "forest";
  } else {
    reasons.push("취득 물건이 농지·농지 조성용 임야·농업용 시설이 아님");
  }
  if (args.acquisitionCause.startsWith("deemed_")) {
    reasons.push(`${L}는 농지·임야·시설을 취득하는 경우에 적용합니다 — 간주취득은 대상이 아닙니다 (현재 원인: ${args.acquisitionCause})`);
  } else if (target !== "facility" && NON_FARMLAND_ACQUISITION_CAUSES.includes(args.acquisitionCause)) {
    reasons.push(`귀농인 감면은 농지·임야를 취득하는 경우에 적용 (현재 원인: ${args.acquisitionCause})`);
  }

  // 귀농일·기간
  if (farmDate === undefined) {
    reasons.push("(확인 필요) 귀농일(새로 이주한 농촌에 전입신고를 하고 거주를 시작한 날)이 입력되지 않았습니다.");
  } else if (!isRealIsoDate(farmDate)) {
    reasons.push(`귀농일(${farmDate})이 달력에 없는 날짜입니다.`);
  } else {
    const period = resolveReturnFarmPeriod(acq, farmDate, regime.parenthesisApplies);
    if (period.kind === "outside") {
      reasons.push(
        farmDate <= acq
          ? `귀농일(${farmDate})부터 3년이 지난 뒤(${period.threeYearEnd} 이후) 취득했습니다 — 「귀농일부터 3년 이내에 취득」 요건 미충족 (${L})`
          : regime.parenthesisApplies
            ? `귀농일(${farmDate})이 취득일(${acq})부터 60일을 넘어 늦습니다 — 「취득일부터 60일 이내에 귀농인이 되는 경우」 요건 미충족 (${L})`
            : `귀농일(${farmDate})이 취득일(${acq}) 뒤입니다 — 2022.1.1. 전 취득·귀농은 귀농일 전에 취득한 농지로서 감면요건을 충족하지 못한 것으로 봅니다(조세심판원 2013지0463·2021지2317).`,
      );
    } else if (period.kind === "within_60d") {
      warnings.push(`귀농일이 취득일 ${period.days}일 뒤 — 「취득일부터 60일 이내에 귀농인이 되는 경우」(${L} 괄호)로 계산했습니다. 60일 안에 귀농(전입신고·거주)이 실제로 이뤄졌는지 확인해야 합니다(확인 필요).`);
      if (acq < C.RETURN_FARMER_2022_FROM) {
        warnings.push("취득일이 2022.1.1. 전이고 귀농일이 2022.1.1. 이후입니다 — 법률 제18656호 부칙 제3조②에 따라 60일 괄호를 적용했으나 이 경계의 해석례는 찾지 못했습니다(확인 필요).");
      }
    } else if (period.kind === "within_3y" && farmDate > acquisitionTimingToday()) {
      warnings.push("귀농일이 오늘 이후입니다 — 예정일 기준으로 계산했습니다(확인 필요).");
    }
  }
  if (input.returnFarmerPriorResidence !== true) {
    reasons.push(`(확인 필요) 농촌 외의 지역에서 귀농일 1년 이전부터 전입신고를 하고 계속 실제 거주했는지 확인되지 않았습니다 (${ACQUISITION_AGRI.DECREE_3_6}1호)`);
  }
  if (input.returnFarmerNoFarming1yr !== true) {
    reasons.push(`(확인 필요) 귀농일 전까지 계속하여 1년 이상 농업에 종사하지 않았는지 확인되지 않았습니다 (${ACQUISITION_AGRI.DECREE_3_6}2호)`);
  }
  if (input.returnFarmerRuralResidence !== true) {
    reasons.push(`(확인 필요) 농촌에 전입신고를 하고 실제 거주하는지 확인되지 않았습니다 (${ACQUISITION_AGRI.DECREE_3_6}3호)`);
  }
  legalBasis.push(ACQUISITION_AGRI.DECREE_3_6, ACQUISITION_AGRI.DECREE_3_7);

  // 영 §3② 기준(농지·임야) / 영 §3④ 기준(시설) — 2022.1.1. 이후 취득
  let areaShare: { eligibleArea: number; totalArea: number } | undefined;
  let eligibleBaseTax = acquisitionTax;
  if (regime.criteriaApplies && target === "facility") {
    if (!input.agriFacilityKind) reasons.push("(확인 필요) 시설 종류가 선택되지 않았습니다.");
    const loc = assessFacilityLocation({ input, acquisitionDate: acq, kind: input.agriFacilityKind, criteriaApplies: true });
    reasons.push(...loc.reasons);
    warnings.push(...loc.warnings);
    legalBasis.push(ACQUISITION_AGRI.DECREE_3_4);
  } else if (regime.criteriaApplies && (target === "farmland" || target === "forest")) {
    reasons.push(...assessFarmlandLocation({
      acquisitionDate: acq,
      outsideUrbanArea: input.farmlandOutsideUrbanArea,
      residesInSameOrAdjacentJurisdiction: input.residesInSameOrAdjacentJurisdiction,
      distanceKm: input.farmlandLocationDistance,
      subject: "농지",
      clauseRef: `${ACQUISITION.SELF_CULTIVATION_CRITERIA}②`,
    }));
    const limit = assessFarmlandAreaLimit({
      kind, farmlandArea: input.farmlandArea, existingArea: input.existingFarmlandArea, isFarmlandPromotionArea: input.isFarmlandPromotionArea,
    });
    reasons.push(...limit.ineligibleReasons);
    legalBasis.push(ACQUISITION.SELF_CULTIVATION_CRITERIA);
    if (reasons.length === 0) {
      const newArea = input.farmlandArea as number;
      const eligibleArea = Math.min(newArea, round2(limit.maxArea - (input.existingFarmlandArea as number)));
      if (eligibleArea < newArea) {
        areaShare = { eligibleArea, totalArea: newArea };
        eligibleBaseTax = safeMultiplyThenDivide(acquisitionTax, centi(eligibleArea), centi(newArea));
        warnings.push(
          `이미 소유한 ${limit.kindLabel} ${(input.existingFarmlandArea as number).toLocaleString("ko-KR")}㎡와 취득 ${limit.kindLabel} ${newArea.toLocaleString("ko-KR")}㎡의 합계가 ${limit.kindLabel} 한도 ${limit.maxArea.toLocaleString("ko-KR")}㎡ 초과 — ` +
          `초과분은 경감대상에서 제외되어 경감대상 면적 ${eligibleArea.toLocaleString("ko-KR")}㎡분만 감면 적용 (${ACQUISITION.SELF_CULTIVATION_CRITERIA}②3호).`,
        );
      }
    }
  } else if (!regime.criteriaApplies) {
    warnings.push("2022.1.1. 전 취득 — 소재지·주소지·면적 기준(영 §3②)은 2022.1.1. 이후 취득분부터 귀농인에게 적용되어 보지 않았습니다.");
  }

  if (reasons.length > 0) return fail(legalBasis, reasons, warnings);

  if (args.acquisitionCause === "inheritance" || args.acquisitionCause === "inheritance_farmland" || args.acquisitionCause === "gift" || args.acquisitionCause === "burdened_gift") {
    warnings.push("상속·증여로 취득한 경우도 「직접 경작 또는 직접 사용할 목적으로 … 취득」하는 경우로 보아 계산했습니다 — 취득자가 직접 경작·사용할 목적인지는 확인 필요입니다(해석례 미확인).");
  }
  warnings.push(
    `귀농인 감면 적용 — ${L}. 귀농일부터 3년 이내 주민등록 주소지를 농지·임야 소재지 시·군·구(연접) 또는 30km 밖으로 이전하거나, 농업 외 소득(영 §3⑧⑨ ${nonFarmIncomeLimitText(acquisitionDate)})이 3년 안에 기준 이상이거나, 농지는 2년 내 미경작·임야는 2년 내 농지 미조성·시설은 1년 내 미사용, 직접 경작·사용 3년 미만 매각·증여·다른 용도 사용이면 경감된 취득세를 추징합니다.`,
  );
  const amount = applyRate(eligibleBaseTax, C.RATE_50);
  return {
    isEligible: true,
    amount,
    reductionRate: C.RATE_50,
    eligibleAreaShare: areaShare,
    formula: areaShare
      ? `취득세 본세 ${won(acquisitionTax)} 중 경감대상(${selfCultivationShareText(areaShare)}) × 감면율 50% = ${won(amount)} (${L})`
      : `취득세 본세 ${won(acquisitionTax)} × 감면율 50% = ${won(amount)} (${L})`,
    warnings,
    ineligibleReasons: [],
    legalBasis,
  };
}
