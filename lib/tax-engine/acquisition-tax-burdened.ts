/**
 * 부담부증여 취득세 — 유상/무상 분리 세액 + 부가세 (지방세법 §10의2⑥)
 *
 * 채무부담액(유상분)은 §10의3 유상승계, 잔액(무상분)은 §10의2 무상취득 과세표준.
 * 주택이면 유상분에 §13의2① 다주택 중과, 무상분에 §13의2② 증여 중과를 각각 반영하고,
 * 사치성 재산(§13⑤ 고급주택·골프장·고급오락장 등)이면 두 부분에 각각 사치성 중과(§13⑤·§13의2③·§13⑦)를
 * 반영하며, 법인이면 §13①②⑥ 법인·공장 중과도 두 부분의 표준세율로 각각 판정해 높은 세율을 쓴다(§16⑤).
 * 농특세·지방교육세도 두 부분에 각각 산출 후 합산한다.
 */

import type { AcquisitionTaxInput, BurdenedGiftBreakdown } from "./types/acquisition.types";
import { calcBurdenedGiftTax, calcTaxWithAdditional, getBasicRate, SURCHARGE_BASE_STANDARD_RATE, type AdditionalTaxResult } from "./acquisition-tax-rate";
import type { AdditionalTaxInput } from "./acquisition-tax-rate";
import { isNonprofitBusinessOperatorInput } from "./acquisition-tax-rate";
import { corpOnerousHousingEduType } from "./acquisition-tax-rate";
import { assessCorpSurcharge, CORP_SURCHARGE_TYPE_LABELS, type CorpSurchargeResult } from "./acquisition-corp-surcharge";
import {
  assessMultiHouseSurcharge,
  assessGiftSurcharge,
  resolveRegulatedAreaStatus,
  assessTemporaryTwoHouse,
  isCorporateHouseAcquirer,
  isExemptFromSurcharge_LowValueV2,
} from "./acquisition-tax-surcharge";
import {
  isBeforeSurcharge17473,
  isPre17473FourHouseRuleInForce,
  countHousesForPre17473,
} from "./acquisition-surcharge/transitional-17473";
import { ACQUISITION_CONST } from "./legal-codes";
import { natHousingScopeForBurdened, type NatHousingScope } from "./acquisition-nat-housing-scope";
import {
  calcLuxurySurchargeRate,
  isVillaLuxurySurchargeApplicable,
  type LuxurySurchargeResult,
  type LuxuryPropertyType,
} from "./acquisition-surcharge/luxury";
import { isPre16855HousingRateDate } from "./acquisition-housing-rate-era";
import { assessAcquiredHouseExclusion } from "./acquisition-surcharge/acquired-house-exclusion";

export interface BurdenedGiftComputation {
  acquisitionTax: number;
  breakdown: BurdenedGiftBreakdown;
  additional: AdditionalTaxResult;
  /** 부분별 사치성 중과(§13⑤·§13의2③·§13⑦) 판정 — 그 부분에 사치성 세율을 썼을 때만 */
  luxury?: { onerous?: LuxurySurchargeResult; gratuitous?: LuxurySurchargeResult };
  /** 부분별 법인·공장 중과(§13①②⑥) 판정 — 그 부분에 그 세율을 썼을 때만 */
  corp?: { onerous?: CorpSurchargeResult; gratuitous?: CorpSurchargeResult };
  /** 부분별 부가세(계산 과정 표시용 echo) — 지방교육세 유형은 산식 문구를 고른다 */
  parts: { onerous: BurdenedPartAdditional; gratuitous: BurdenedPartAdditional };
}

export interface BurdenedPartAdditional {
  ruralSpecialTax: number;
  localEducationTax: number;
  eduSurchargeType: AdditionalTaxInput["surchargeType"];
}

/** 사치성 판정 결과 → 지방교육세·농특세 surchargeType (메인 경로 `surchargeTypeForEdu`와 같은 매핑) */
function luxuryAdditionalType(
  r: LuxurySurchargeResult,
  isProvisoHousing: boolean,
  acquisitionDate: string
): AdditionalTaxInput["surchargeType"] {
  if (r.appliedBranch === "luxury_solo") return "luxury_solo";
  if (r.appliedBranch === "luxury_multi") return "luxury_multi";
  // §13⑦ 본문(비주택·§11①8호 외 주택) → §151①1가. 단서(법인 §11①8호 주택)는 §151①1가 단서 → 나목(2020.8.12.~).
  if (r.appliedBranch === "luxury_corp") return isProvisoHousing ? corpOnerousHousingEduType(acquisitionDate) : "section13_gamok";
  return undefined;
}

/** 법인·공장 중과 → 지방교육세 유형 (메인 경로 `surchargeTypeForEdu`와 같은 매핑: §13②·§13⑥은 §11①8호 주택 외 가목) */
function corpAdditionalType(r: CorpSurchargeResult, isOnerousHousing: boolean): AdditionalTaxInput["surchargeType"] {
  return !isOnerousHousing && (r.surchargeType === "metro_corp_5yr" || r.surchargeType === "headquarters_metro_combined")
    ? "section13_gamok"
    : undefined;
}

/**
 * 부담부증여 세액·부가세 계산 (오케스트레이터 Step 7에서 호출)
 *
 * @param input           엔진 입력 (물건·취득자·조정지역·증여자 관계 등)
 * @param breakdown       과세표준 분리 결과 (유상분·무상분)
 * @param taxBase         전체 과세표준 (세율 구간 판정 기준)
 * @param resolvedHouseCount 취득 후 주택 수 (§13의2① 판정)
 * @param acquisitionDate 취득일 (§28의2 1호 저가주택 한도 연혁 — 대통령령 제35477호 부칙 제2조)
 * @param isCorpMetro     대도시 법인 중과 문맥(§13②) — 2020.8.12. 전 취득의 종전 §13② 분리 적용에 쓴다
 */
export function computeBurdenedGiftResult(
  input: AcquisitionTaxInput,
  breakdown: { onerousTaxBase?: number; gratuitousTaxBase?: number },
  taxBase: number,
  resolvedHouseCount: number,
  acquisitionDate: string,
  isCorpMetro = false,
  /** 농특세 서민주택 scope(전체 과세표준 기준) — partial이면 유상분·무상분 몫(사용자 입력)으로 나눠 부분별 6호에 건다 */
  natScope?: NatHousingScope,
  /** 배우자·직계존비속 매매의 유상·증여 분리(§7⑪) — 유상분이 채무 인수가 아니라 매매계약이다 */
  familySale?: { rateBasisValue: number; pre17473: boolean },
  /** 주택의 부속토지만 취득 — 구간 판정 가액 · 건물 소유자 예외(§11④)는 유상분에만 걸린다 */
  houseLand?: { rateBasis?: number; buildingOwner: boolean },
): BurdenedGiftComputation {
  const { onerousTaxBase = 0, gratuitousTaxBase = 0 } = breakdown;
  const onerousCause = familySale ? "purchase" : "burdened_gift";
  // 유상분 주택 세율 구간 — 지분 매매는 전체 주택 가액(§11①8호 후단)
  if (familySale) taxBase = familySale.rateBasisValue;
  else if (houseLand?.rateBasis !== undefined) taxBase = houseLand.rateBasis;
  const onerousRateBook = houseLand?.buildingOwner ? "building" : input.propertyType;
  const natParts = natHousingScopeForBurdened(natScope, input, onerousTaxBase, gratuitousTaxBase);

  // [H5] 주택이면 유상분에 §13의2① 다주택 중과, 무상분에 §13의2② 증여 중과를 각각 반영.
  // (기존에는 두 부분 모두 표준세율만 적용해 다주택자 부담부증여 중과가 통째 누락됐음.)
  let onerousSurchargeRate: number | undefined;
  let gratuitousSurchargeRate: number | undefined;
  // 2020.8.12. 전 취득(법률 제17473호 부칙 제2조)에는 §13의2①②가 없다 — 유상분은 종전 §11④2호
  // (2020.1.1.~ 개인 4주택 이상 4%)만, 무상분은 §11①2호 표준세율.
  // 대도시 법인이면 종전 §13② — 유상분(§11①8호 주택)은 괄호·단서 「표준세율 + 중과기준세율×200%」,
  // 무상분은 본문 「표준세율×300% − 중과기준세율×200%」.
  let onerousPre17473FourHouseRate: number | undefined;
  let onerousPre17473CorpRate: number | undefined;
  let gratuitousPre17473CorpRate: number | undefined;
  const pre17473 = input.propertyType === "housing" && (isBeforeSurcharge17473(acquisitionDate) || familySale?.pre17473 === true);
  // 유상분 표준세율 — 2020.1.1. 전 취득이면 종전 §11①8호(6억 초과 9억 이하 2%, 법률 제16855호 부칙 제3조)
  const pre16855HousingRate = input.propertyType === "housing" && isPre16855HousingRateDate(acquisitionDate);
  // 무상분 표준세율 — §11①2호 단서 비영리사업자(시행령 §22)면 2.8%
  const nonprofitBusinessOperator = isNonprofitBusinessOperatorInput(input);
  const nonRealtyKind = input.nonRealtyKind;
  if (pre17473 && input.acquiredBy !== "individual" && isCorpMetro) {
    onerousPre17473CorpRate =
      getBasicRate(onerousRateBook, "purchase", taxBase, { pre16855HousingRate, nonRealtyKind }).rate + ACQUISITION_CONST.HEAVY_TAX_BASE_RATE * 2;
    gratuitousPre17473CorpRate = Math.max(
      0,
      getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator, nonRealtyKind }).rate * ACQUISITION_CONST.METRO_CORP_MULTIPLIER -
        ACQUISITION_CONST.METRO_CORP_DEDUCTION
    );
  } else if (pre17473) {
    if (
      input.acquiredBy === "individual" &&
      isPre17473FourHouseRuleInForce(acquisitionDate) &&
      countHousesForPre17473(input.houseCountInput, input.houseCountAfter).count >=
        ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_COUNT
    ) {
      onerousPre17473FourHouseRate = ACQUISITION_CONST.PRE_17473_FOUR_HOUSE_RATE;
    }
  } else if (input.propertyType === "housing") {
    // [C-1] 유상분 §13의2① 다주택 중과에도 메인 assessSurcharge와 동일한 중과배제를 적용:
    //   §13의2④ 지정 전 계약(조정지역 재정의) · §28의2 1호 저가주택 · §28의5 일시적 2주택.
    //   (기존에는 assessMultiHouseSurcharge 직접 호출로 배제로직을 우회해 배제 대상도 8/12% 부과.)
    const effectiveIsRegulatedArea = resolveRegulatedAreaStatus(input.isRegulatedArea, {
      contractDateBeforeRegulation: input.contractDateBeforeRegulation,
      hasContractDepositProof: input.hasContractDepositProof,
      acquisitionCause: onerousCause, // §13의2④는 매매계약만 — 부담부증여 유상분에는 적용하지 않는다(U5)
    });
    const stdValue = input.wholeHouseStandardValue ?? 0;
    const lowValueExcluded =
      stdValue > 0 &&
      isExemptFromSurcharge_LowValueV2(
        stdValue,
        input.isMetropolitanRegion ?? false,
        input.isUrbanRegenerationArea ?? false,
        acquisitionDate
      );
    const tempTwoHouseExcluded = assessTemporaryTwoHouse({
      houseCount: resolvedHouseCount,
      isTemporaryTwoHouse: input.isTemporaryTwoHouse && !isCorporateHouseAcquirer(input.acquiredBy),
      balanceDate: acquisitionDate, // §28의5① 「신규 주택을 추가로 취득한 후」 — §20 취득일
      previousHouseRegion: input.previousHouseRegion,
      newHouseRegion: input.newHouseRegion,
    }).isExcluded;

    // §28의2 2~16·18호 — 유상분도 §13의2①이라 같은 예외(안내 문구는 메인 assessSurcharge가 낸다)
    const acquiredExcluded = assessAcquiredHouseExclusion({
      code: input.acquiredHouseExclusion,
      acquisitionCause: onerousCause,
      acquisitionDate,
      areaSqm: input.areaSqm,
      isMetropolitanRegion: input.isMetropolitanRegion,
      wholeStdValue: input.wholeHouseStandardValue ?? input.standardValue,
      specialRateType: input.specialRateType,
    }).excluded;

    if (!lowValueExcluded && !tempTwoHouseExcluded && !acquiredExcluded) {
      const multi = assessMultiHouseSurcharge({
        acquiredBy: input.acquiredBy,
        isHousing: true,
        isRegulatedArea: effectiveIsRegulatedArea,
        houseCount: resolvedHouseCount,
        isOnerousAcquisition: true, // 유상분(채무인수)은 유상거래로 판정
      });
      if (multi.isSurcharged && multi.surchargeRate !== undefined) {
        onerousSurchargeRate = multi.surchargeRate;
      }
    }
    const gift = assessGiftSurcharge({
      isHousing: true,
      isRegulatedArea: input.isRegulatedArea ?? false,
      // R3-03: 단일주택 부담부증여 무상분도 wholeHouseStandardValue 미입력 시
      // 해당 주택 시가표준액으로 §13의2② 3억 임계 판정.
      wholeStdValue: input.wholeHouseStandardValue ?? input.standardValue ?? 0,
      giftorIs1HHHolder: input.giftorIs1HHHolder,
      giftorRelation: input.giftorRelation,
      specialRateType: input.specialRateType,
    });
    if (gift.isSurcharged && gift.surchargeRate !== undefined) {
      gratuitousSurchargeRate = gift.surchargeRate;
    }
  }

  // §13⑤ 사치성 중과 — 유상분은 유상거래(주택이면 §11①8호 → §13⑦ 단서), 무상분은 무상취득(§13⑦ 본문)으로
  //   각각 판정한다. 같은 부분에 §13의2①·②가 해당하면 §13의2③(그 세율 + 8%p). 사치성은 법률 제17473호
  //   부칙 대상이 아니어서 2020.8.12. 전 취득에도 적용하며, 종전 §13② 대도시 법인 세율과는 높은 세율이다
  //   (메인 경로 `finalRate`의 max와 같다). 별장은 2023.3.14. 이후 취득분부터 중과 폐지.
  const isHousing = input.propertyType === "housing";
  const onerousBasicRate =
    onerousPre17473FourHouseRate ?? getBasicRate(onerousRateBook, "purchase", taxBase, { pre16855HousingRate, nonRealtyKind }).rate;
  const gratuitousBasicRate = getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator, nonRealtyKind }).rate;
  const luxuryApplies =
    input.isLuxuryProperty === true &&
    !(input.luxuryType === "villa" && !isVillaLuxurySurchargeApplicable(acquisitionDate));
  const luxuryOf = (basicRate: number, multiHouseRate: number | undefined, isOnerousHousing: boolean) =>
    luxuryApplies
      ? calcLuxurySurchargeRate({
          basicRate,
          multiHouseRate,
          isCorpMetroSurcharge: isCorpMetro,
          isHousing,
          isOnerousHousing,
          luxuryType: input.luxuryType as LuxuryPropertyType | undefined,
          acquisitionDate,
        })
      : undefined;
  const rawOnerousLuxury = luxuryOf(onerousBasicRate, onerousSurchargeRate, isHousing);
  const rawGratuitousLuxury = luxuryOf(gratuitousBasicRate, gratuitousSurchargeRate, false);
  // 종전 §13② 대도시 법인 세율이 더 높으면 그 세율(사치성 판정은 버린다)
  const onerousLuxury =
    rawOnerousLuxury?.surchargeRate !== undefined && rawOnerousLuxury.surchargeRate > (onerousPre17473CorpRate ?? 0)
      ? rawOnerousLuxury
      : undefined;
  const gratuitousLuxury =
    rawGratuitousLuxury?.surchargeRate !== undefined && rawGratuitousLuxury.surchargeRate > (gratuitousPre17473CorpRate ?? 0)
      ? rawGratuitousLuxury
      : undefined;

  // §13①②⑥ 법인·공장 중과 — 메인 경로 `assessCorpSurcharge`와 같은 입력을 부분별 표준세율로 판정하고, 다른
  //   중과와는 높은 세율(메인 `finalRate`의 max · §16⑤). 유상분 주택(§11①8호)은 이 판정이 중과하지 않고(§13의2①·
  //   종전 §13② 괄호가 맡는다), 무상분 주택은 §11①8호가 아니어서 §13② 본문이다.
  const corpOf = (basicRate: number, acquisitionCause: "purchase" | "gift") => {
    const r = assessCorpSurcharge({
      basicRate,
      acquiredBy: input.acquiredBy,
      isMetropolitanCongestion: input.isMetropolitanCongestion,
      isHeadquarterNewBuild: input.isHeadquarterNewBuild,
      isNonUrbanFactory: input.isNonUrbanFactory,
      factoryComponent: input.factoryComponent,
      isWithin5YearsOfEstablishment: input.isWithin5YearsOfEstablishment,
      excludedBusinessType: input.excludedBusinessType,
      isDormantCorpAcquisition: input.isDormantCorpAcquisition,
      propertyType: input.propertyType,
      acquisitionCause,
    });
    return r.isSurcharged && r.surchargeRate !== undefined ? r : undefined;
  };
  const onerousOtherRate = onerousLuxury?.surchargeRate ?? onerousSurchargeRate ?? onerousPre17473FourHouseRate ?? onerousPre17473CorpRate;
  const gratuitousOtherRate = gratuitousLuxury?.surchargeRate ?? gratuitousSurchargeRate ?? gratuitousPre17473CorpRate;
  const rawOnerousCorp = corpOf(onerousBasicRate, "purchase");
  const rawGratuitousCorp = corpOf(gratuitousBasicRate, "gift");
  const onerousCorp =
    rawOnerousCorp && rawOnerousCorp.surchargeRate! > (onerousOtherRate ?? onerousBasicRate) ? rawOnerousCorp : undefined;
  const gratuitousCorp =
    rawGratuitousCorp && rawGratuitousCorp.surchargeRate! > (gratuitousOtherRate ?? gratuitousBasicRate) ? rawGratuitousCorp : undefined;
  // 법인 중과가 이긴 부분은 사치성 판정을 버린다(그 부분의 세율·사유·부가세 유형은 법인 중과다)
  const onerousLuxuryApplied = onerousCorp ? undefined : onerousLuxury;
  const gratuitousLuxuryApplied = gratuitousCorp ? undefined : gratuitousLuxury;

  const bg = calcBurdenedGiftTax(onerousTaxBase, gratuitousTaxBase, input.propertyType, taxBase, {
    onerousRate: onerousCorp?.surchargeRate ?? onerousOtherRate ?? (houseLand?.buildingOwner ? onerousBasicRate : undefined),
    gratuitousRate: gratuitousCorp?.surchargeRate ?? gratuitousOtherRate,
    pre16855HousingRate,
    nonprofitBusinessOperator,
    nonRealtyKind,
  });
  const onerousCorpSurcharged = onerousPre17473CorpRate !== undefined && !onerousLuxuryApplied;
  const gratuitousCorpSurcharged = gratuitousPre17473CorpRate !== undefined && !gratuitousLuxuryApplied;

  // [M5] 농특세·지방교육세도 유상분(매매세율)·무상분(증여세율)에 각각 산출 후 합산.
  // [R3-01/R3-02] 표준세율 기준 부가세: §13의2 중과분(유상 §13의2①·무상 §13의2②)은
  // §11①7나 4% 기준, 비중과분은 실제 적용세율(=표준세율) 기준.
  // 종전 §11④2호 4%는 §11①8호 주택세율이 아니다 → §151①1 본문 (4% − 2%) × 20%
  // 종전 §13② 대도시 법인 §11①8호 주택 → §151①1가(2020.8.12. 전 취득이라 단서 없음 — 본문액 × 300%)
  // 법인 중과·사치성 → 메인 경로와 같은 매핑(종전 규정 유형이 먼저 — 메인 `surchargeTypeForEdu` 순서)
  const onerousEduType: AdditionalTaxInput["surchargeType"] =
    onerousPre17473FourHouseRate !== undefined
      ? "pre17473_four_house"
      : onerousPre17473CorpRate !== undefined
      ? corpOnerousHousingEduType(acquisitionDate)
      : onerousCorp
      ? corpAdditionalType(onerousCorp, isHousing)
      : onerousLuxuryApplied
      ? luxuryAdditionalType(onerousLuxuryApplied, isHousing, acquisitionDate)
      : undefined;
  // 종전 §13② 본문(무상취득 주택은 §11①8호 아님) → §151①1가 본문액 × 300%
  const gratuitousEduType: AdditionalTaxInput["surchargeType"] =
    gratuitousPre17473CorpRate !== undefined
      ? "section13_gamok"
      : gratuitousCorp
      ? corpAdditionalType(gratuitousCorp, false)
      : gratuitousLuxuryApplied
      ? luxuryAdditionalType(gratuitousLuxuryApplied, false, acquisitionDate)
      : undefined;
  const onerousAdd = calcTaxWithAdditional(
    onerousTaxBase, bg.onerousRate, bg.onerousTax, input.propertyType, input.areaSqm,
    {
      acquisitionCause: "purchase",
      isCoOwnershipSplit: houseLand?.buildingOwner === true,
      isSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged || !!onerousLuxuryApplied || !!onerousCorp,
      surchargeType: onerousEduType,
      isRuralRegion: input.isRuralRegion,
      nonRealtyKind,
      natHousingScope: natParts.onerous,
      basicRate: onerousLuxuryApplied || onerousCorp
        ? onerousBasicRate
        : onerousSurchargeRate !== undefined
          ? SURCHARGE_BASE_STANDARD_RATE
          : onerousCorpSurcharged
          ? getBasicRate(onerousRateBook, "purchase", taxBase, { pre16855HousingRate, nonRealtyKind }).rate
          : bg.onerousRate,
    }
  );
  const gratuitousAdd = calcTaxWithAdditional(
    gratuitousTaxBase, bg.gratuitousRate, bg.gratuitousTax, input.propertyType, input.areaSqm,
    {
      acquisitionCause: "gift",
      isSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged || !!gratuitousLuxuryApplied || !!gratuitousCorp,
      surchargeType: gratuitousEduType,
      isRuralRegion: input.isRuralRegion,
      nonRealtyKind,
      natHousingScope: natParts.gratuitous,
      basicRate: gratuitousLuxuryApplied || gratuitousCorp
        ? gratuitousBasicRate
        : gratuitousSurchargeRate !== undefined
          ? SURCHARGE_BASE_STANDARD_RATE
          : gratuitousCorpSurcharged
          ? getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator, nonRealtyKind }).rate
          : bg.gratuitousRate,
    }
  );

  return {
    acquisitionTax: bg.onerousTax + bg.gratuitousTax,
    breakdown: {
      onerousTaxBase,
      onerousTax: bg.onerousTax,
      gratuitousTaxBase,
      gratuitousTax: bg.gratuitousTax,
      // echo — 결과 화면이 부분별 세율·중과를 표시한다(최상위 appliedRate는 분리 전 단일 판정이다)
      onerousRate: bg.onerousRate,
      onerousSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged || !!onerousLuxuryApplied || !!onerousCorp,
      gratuitousRate: bg.gratuitousRate,
      gratuitousSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged || !!gratuitousLuxuryApplied || !!gratuitousCorp,
    },
    additional: {
      ruralSpecialTax: onerousAdd.ruralSpecialTax + gratuitousAdd.ruralSpecialTax,
      localEducationTax: onerousAdd.localEducationTax + gratuitousAdd.localEducationTax,
      ruralTaxBasis: onerousAdd.ruralTaxBasis,
      eduTaxBasis: onerousAdd.eduTaxBasis,
    },
    ...(onerousLuxuryApplied || gratuitousLuxuryApplied ? { luxury: { onerous: onerousLuxuryApplied, gratuitous: gratuitousLuxuryApplied } } : {}),
    ...(onerousCorp || gratuitousCorp ? { corp: { onerous: onerousCorp, gratuitous: gratuitousCorp } } : {}),
    parts: {
      onerous: { ruralSpecialTax: onerousAdd.ruralSpecialTax, localEducationTax: onerousAdd.localEducationTax, eduSurchargeType: onerousEduType },
      gratuitous: { ruralSpecialTax: gratuitousAdd.ruralSpecialTax, localEducationTax: gratuitousAdd.localEducationTax, eduSurchargeType: gratuitousEduType },
    },
  };
}

/** 부분별 중과 사유·근거 — 그 부분에 쓴 법인 중과 또는 사치성 판정(분리 전 단일 판정 대신 싣는다) */
export function burdenedPartNotices(c: BurdenedGiftComputation, splitLabel = "부담부증여"): { warnings: string[]; legalBasis: string[] } {
  const warnings: string[] = [];
  const legalBasis: string[] = [];
  for (const [label, r] of [
    ["유상분", c.corp?.onerous ?? c.luxury?.onerous],
    ["무상분", c.corp?.gratuitous ?? c.luxury?.gratuitous],
  ] as const) {
    if (!r) continue;
    warnings.push(`${splitLabel} ${label} — ${r.reason}`);
    legalBasis.push(...r.legalBasis);
  }
  return { warnings, legalBasis };
}

/** 부담부증여 부분별 중과 사유 — 중과된 부분이 없으면 undefined */
export function describeBurdenedSurcharge(
  b: BurdenedGiftBreakdown | undefined,
  /** 2020.8.12. 전 취득 — 중과는 §13의2가 아니라 종전 §13②(대도시 법인)뿐이다 */
  isPre17473 = false,
  /** 부분별 사치성 중과 — 그 부분은 사치성 분기 이름으로 적는다 */
  luxury?: BurdenedGiftComputation["luxury"],
  /** 부분별 법인·공장 중과 — 그 부분은 중과 유형 이름으로 적는다 */
  corp?: BurdenedGiftComputation["corp"],
  splitLabel = "부담부증여"
): string | undefined {
  if (!b || (!b.onerousSurcharged && !b.gratuitousSurcharged)) return undefined;
  // 표시 전용 — §13② 세율(표준세율×3 − 4%p)은 부동소수로 0.07999…가 되어 내림하면 7.999%로 보인다
  const pct = (r: number | undefined) => `${Number(((r ?? 0) * 100).toFixed(3))}%`;
  const corpLabel = (r: CorpSurchargeResult | undefined) =>
    r ? `법인 중과(${CORP_SURCHARGE_TYPE_LABELS[r.surchargeType]} — ${r.legalBasis.join("·")})` : undefined;
  const luxuryLabel = (branch: string | undefined) =>
    branch === "luxury_multi"
      ? "사치성 중과(§13의2③)"
      : branch === "luxury_corp"
      ? "사치성 + 대도시 법인 중과(§13⑦)"
      : branch === "luxury_solo"
      ? "사치성 중과(§13⑤)"
      : undefined;
  const parts: string[] = [];
  if (b.onerousSurcharged)
    parts.push(`유상분 ${corpLabel(corp?.onerous) ?? luxuryLabel(luxury?.onerous?.appliedBranch) ?? (isPre17473 ? "대도시 법인 중과(종전 §13②)" : "다주택 중과")} ${pct(b.onerousRate)}`);
  if (b.gratuitousSurcharged)
    parts.push(`무상분 ${corpLabel(corp?.gratuitous) ?? luxuryLabel(luxury?.gratuitous?.appliedBranch) ?? (isPre17473 ? "대도시 법인 중과(종전 §13② 본문)" : "증여 중과")} ${pct(b.gratuitousRate)}`);
  return `${splitLabel} — ${parts.join(" · ")} (부분별 분리 계산)`;
}
