/**
 * 부담부증여 취득세 — 유상/무상 분리 세액 + 부가세 (지방세법 §10의2⑥)
 *
 * 채무부담액(유상분)은 §10의3 유상승계, 잔액(무상분)은 §10의2 무상취득 과세표준.
 * 주택이면 유상분에 §13의2① 다주택 중과, 무상분에 §13의2② 증여 중과를 각각 반영하고,
 * 농특세·지방교육세도 두 부분에 각각 산출 후 합산한다.
 */

import type { AcquisitionTaxInput, BurdenedGiftBreakdown } from "./types/acquisition.types";
import { calcBurdenedGiftTax, calcTaxWithAdditional, getBasicRate, SURCHARGE_BASE_STANDARD_RATE, type AdditionalTaxResult } from "./acquisition-tax-rate";
import { isNonprofitBusinessOperatorInput } from "./acquisition-tax-rate";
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
import { isPre16855HousingRateDate } from "./acquisition-housing-rate-era";

export interface BurdenedGiftComputation {
  acquisitionTax: number;
  breakdown: BurdenedGiftBreakdown;
  additional: AdditionalTaxResult;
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
  isCorpMetro = false
): BurdenedGiftComputation {
  const { onerousTaxBase = 0, gratuitousTaxBase = 0 } = breakdown;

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
  const pre17473 = input.propertyType === "housing" && isBeforeSurcharge17473(acquisitionDate);
  // 유상분 표준세율 — 2020.1.1. 전 취득이면 종전 §11①8호(6억 초과 9억 이하 2%, 법률 제16855호 부칙 제3조)
  const pre16855HousingRate = input.propertyType === "housing" && isPre16855HousingRateDate(acquisitionDate);
  // 무상분 표준세율 — §11①2호 단서 비영리사업자(시행령 §22)면 2.8%
  const nonprofitBusinessOperator = isNonprofitBusinessOperatorInput(input);
  if (pre17473 && input.acquiredBy !== "individual" && isCorpMetro) {
    onerousPre17473CorpRate =
      getBasicRate(input.propertyType, "purchase", taxBase, { pre16855HousingRate }).rate + ACQUISITION_CONST.HEAVY_TAX_BASE_RATE * 2;
    gratuitousPre17473CorpRate = Math.max(
      0,
      getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator }).rate * ACQUISITION_CONST.METRO_CORP_MULTIPLIER -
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
      acquisitionCause: "burdened_gift", // §13의2④는 매매계약만 — 부담부증여 유상분에는 적용하지 않는다(U5)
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

    if (!lowValueExcluded && !tempTwoHouseExcluded) {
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

  const bg = calcBurdenedGiftTax(onerousTaxBase, gratuitousTaxBase, input.propertyType, taxBase, {
    onerousRate: onerousSurchargeRate ?? onerousPre17473FourHouseRate ?? onerousPre17473CorpRate,
    gratuitousRate: gratuitousSurchargeRate ?? gratuitousPre17473CorpRate,
    pre16855HousingRate,
    nonprofitBusinessOperator,
  });
  const onerousCorpSurcharged = onerousPre17473CorpRate !== undefined;
  const gratuitousCorpSurcharged = gratuitousPre17473CorpRate !== undefined;

  // [M5] 농특세·지방교육세도 유상분(매매세율)·무상분(증여세율)에 각각 산출 후 합산.
  // [R3-01/R3-02] 표준세율 기준 부가세: §13의2 중과분(유상 §13의2①·무상 §13의2②)은
  // §11①7나 4% 기준, 비중과분은 실제 적용세율(=표준세율) 기준.
  const onerousAdd = calcTaxWithAdditional(
    onerousTaxBase, bg.onerousRate, bg.onerousTax, input.propertyType, input.areaSqm,
    {
      acquisitionCause: "purchase",
      isSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged,
      // 종전 §11④2호 4%는 §11①8호 주택세율이 아니다 → §151①1 본문 (4% − 2%) × 20%
      // 종전 §13② 대도시 법인 §11①8호 주택 → §151①1가 단서 → 나목 0.4%
      surchargeType:
        onerousPre17473FourHouseRate !== undefined
          ? "pre17473_four_house"
          : onerousCorpSurcharged
          ? "pre17473_corp_metro_housing"
          : undefined,
      isRuralRegion: input.isRuralRegion,
      basicRate:
        onerousSurchargeRate !== undefined
          ? SURCHARGE_BASE_STANDARD_RATE
          : onerousCorpSurcharged
          ? getBasicRate(input.propertyType, "purchase", taxBase, { pre16855HousingRate }).rate
          : bg.onerousRate,
    }
  );
  const gratuitousAdd = calcTaxWithAdditional(
    gratuitousTaxBase, bg.gratuitousRate, bg.gratuitousTax, input.propertyType, input.areaSqm,
    {
      acquisitionCause: "gift",
      isSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged,
      // 종전 §13② 본문(무상취득 주택은 §11①8호 아님) → §151①1가 본문액 × 300%
      surchargeType: gratuitousCorpSurcharged ? "section13_gamok" : undefined,
      isRuralRegion: input.isRuralRegion,
      basicRate:
        gratuitousSurchargeRate !== undefined
          ? SURCHARGE_BASE_STANDARD_RATE
          : gratuitousCorpSurcharged
          ? getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator }).rate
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
      onerousSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged,
      gratuitousRate: bg.gratuitousRate,
      gratuitousSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged,
    },
    additional: {
      ruralSpecialTax: onerousAdd.ruralSpecialTax + gratuitousAdd.ruralSpecialTax,
      localEducationTax: onerousAdd.localEducationTax + gratuitousAdd.localEducationTax,
      ruralTaxBasis: onerousAdd.ruralTaxBasis,
      eduTaxBasis: onerousAdd.eduTaxBasis,
    },
  };
}
