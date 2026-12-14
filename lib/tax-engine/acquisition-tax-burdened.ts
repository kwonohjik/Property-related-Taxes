/**
 * 부담부증여 취득세 — 유상/무상 분리 세액 + 부가세 (지방세법 §10의2⑥)
 *
 * 채무부담액(유상분)은 §10의3 유상승계, 잔액(무상분)은 §10의2 무상취득 과세표준.
 * 주택이면 유상분에 §13의2① 다주택 중과, 무상분에 §13의2② 증여 중과를 각각 반영하고,
 * 사치성 재산(§13⑤ 고급주택·골프장·고급오락장 등)이면 두 부분에 각각 사치성 중과(§13⑤·§13의2③·§13⑦)를
 * 반영하며, 농특세·지방교육세도 두 부분에 각각 산출 후 합산한다.
 */

import type { AcquisitionTaxInput, BurdenedGiftBreakdown } from "./types/acquisition.types";
import { calcBurdenedGiftTax, calcTaxWithAdditional, getBasicRate, SURCHARGE_BASE_STANDARD_RATE, type AdditionalTaxResult } from "./acquisition-tax-rate";
import type { AdditionalTaxInput } from "./acquisition-tax-rate";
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
import {
  calcLuxurySurchargeRate,
  isVillaLuxurySurchargeApplicable,
  type LuxurySurchargeResult,
  type LuxuryPropertyType,
} from "./acquisition-surcharge/luxury";
import { isPre16855HousingRateDate } from "./acquisition-housing-rate-era";

export interface BurdenedGiftComputation {
  acquisitionTax: number;
  breakdown: BurdenedGiftBreakdown;
  additional: AdditionalTaxResult;
  /** 부분별 사치성 중과(§13⑤·§13의2③·§13⑦) 판정 — 그 부분에 사치성 세율을 썼을 때만 */
  luxury?: { onerous?: LuxurySurchargeResult; gratuitous?: LuxurySurchargeResult };
}

/** 사치성 판정 결과 → 지방교육세·농특세 surchargeType (메인 경로 `surchargeTypeForEdu`와 같은 매핑) */
function luxuryAdditionalType(
  r: LuxurySurchargeResult,
  isProvisoHousing: boolean
): AdditionalTaxInput["surchargeType"] {
  if (r.appliedBranch === "luxury_solo") return "luxury_solo";
  if (r.appliedBranch === "luxury_multi") return "luxury_multi";
  // §13⑦ 본문(비주택·§11①8호 외 주택) → §151①1가. 단서(§11①8호 주택)는 메인 경로와 같이 본문 유지.
  if (r.appliedBranch === "luxury_corp") return isProvisoHousing ? undefined : "section13_gamok";
  return undefined;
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

  // §13⑤ 사치성 중과 — 유상분은 유상거래(주택이면 §11①8호 → §13⑦ 단서), 무상분은 무상취득(§13⑦ 본문)으로
  //   각각 판정한다. 같은 부분에 §13의2①·②가 해당하면 §13의2③(그 세율 + 8%p). 사치성은 법률 제17473호
  //   부칙 대상이 아니어서 2020.8.12. 전 취득에도 적용하며, 종전 §13② 대도시 법인 세율과는 높은 세율이다
  //   (메인 경로 `finalRate`의 max와 같다). 별장은 2023.3.14. 이후 취득분부터 중과 폐지.
  const isHousing = input.propertyType === "housing";
  const onerousBasicRate =
    onerousPre17473FourHouseRate ?? getBasicRate(input.propertyType, "purchase", taxBase, { pre16855HousingRate }).rate;
  const gratuitousBasicRate = getBasicRate(input.propertyType, "gift", taxBase, { nonprofitBusinessOperator }).rate;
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

  const bg = calcBurdenedGiftTax(onerousTaxBase, gratuitousTaxBase, input.propertyType, taxBase, {
    onerousRate: onerousLuxury?.surchargeRate ?? onerousSurchargeRate ?? onerousPre17473FourHouseRate ?? onerousPre17473CorpRate,
    gratuitousRate: gratuitousLuxury?.surchargeRate ?? gratuitousSurchargeRate ?? gratuitousPre17473CorpRate,
    pre16855HousingRate,
    nonprofitBusinessOperator,
  });
  const onerousCorpSurcharged = onerousPre17473CorpRate !== undefined && !onerousLuxury;
  const gratuitousCorpSurcharged = gratuitousPre17473CorpRate !== undefined && !gratuitousLuxury;

  // [M5] 농특세·지방교육세도 유상분(매매세율)·무상분(증여세율)에 각각 산출 후 합산.
  // [R3-01/R3-02] 표준세율 기준 부가세: §13의2 중과분(유상 §13의2①·무상 §13의2②)은
  // §11①7나 4% 기준, 비중과분은 실제 적용세율(=표준세율) 기준.
  const onerousAdd = calcTaxWithAdditional(
    onerousTaxBase, bg.onerousRate, bg.onerousTax, input.propertyType, input.areaSqm,
    {
      acquisitionCause: "purchase",
      isSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged || !!onerousLuxury,
      // 종전 §11④2호 4%는 §11①8호 주택세율이 아니다 → §151①1 본문 (4% − 2%) × 20%
      // 종전 §13② 대도시 법인 §11①8호 주택 → §151①1가 단서 → 나목 0.4%
      // 사치성 → 메인 경로와 같은 매핑(종전 규정 유형이 먼저 — 메인 `surchargeTypeForEdu` 순서)
      surchargeType:
        onerousPre17473FourHouseRate !== undefined
          ? "pre17473_four_house"
          : onerousPre17473CorpRate !== undefined
          ? "pre17473_corp_metro_housing"
          : onerousLuxury
          ? luxuryAdditionalType(onerousLuxury, isHousing)
          : undefined,
      isRuralRegion: input.isRuralRegion,
      basicRate: onerousLuxury
        ? onerousBasicRate
        : onerousSurchargeRate !== undefined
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
      isSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged || !!gratuitousLuxury,
      // 종전 §13② 본문(무상취득 주택은 §11①8호 아님) → §151①1가 본문액 × 300%
      surchargeType: gratuitousPre17473CorpRate !== undefined
        ? "section13_gamok"
        : gratuitousLuxury
        ? luxuryAdditionalType(gratuitousLuxury, false)
        : undefined,
      isRuralRegion: input.isRuralRegion,
      basicRate: gratuitousLuxury
        ? gratuitousBasicRate
        : gratuitousSurchargeRate !== undefined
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
      onerousSurcharged: onerousSurchargeRate !== undefined || onerousCorpSurcharged || !!onerousLuxury,
      gratuitousRate: bg.gratuitousRate,
      gratuitousSurcharged: gratuitousSurchargeRate !== undefined || gratuitousCorpSurcharged || !!gratuitousLuxury,
    },
    additional: {
      ruralSpecialTax: onerousAdd.ruralSpecialTax + gratuitousAdd.ruralSpecialTax,
      localEducationTax: onerousAdd.localEducationTax + gratuitousAdd.localEducationTax,
      ruralTaxBasis: onerousAdd.ruralTaxBasis,
      eduTaxBasis: onerousAdd.eduTaxBasis,
    },
    ...(onerousLuxury || gratuitousLuxury ? { luxury: { onerous: onerousLuxury, gratuitous: gratuitousLuxury } } : {}),
  };
}

/** 부담부증여 부분별 중과 사유 — 중과된 부분이 없으면 undefined */
export function describeBurdenedSurcharge(
  b: BurdenedGiftBreakdown | undefined,
  /** 2020.8.12. 전 취득 — 중과는 §13의2가 아니라 종전 §13②(대도시 법인)뿐이다 */
  isPre17473 = false,
  /** 부분별 사치성 중과 — 그 부분은 사치성 분기 이름으로 적는다 */
  luxury?: BurdenedGiftComputation["luxury"]
): string | undefined {
  if (!b || (!b.onerousSurcharged && !b.gratuitousSurcharged)) return undefined;
  const pct = (r: number | undefined) => `${Math.floor((r ?? 0) * 100000) / 1000}%`;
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
    parts.push(`유상분 ${luxuryLabel(luxury?.onerous?.appliedBranch) ?? (isPre17473 ? "대도시 법인 중과(종전 §13②)" : "다주택 중과")} ${pct(b.onerousRate)}`);
  if (b.gratuitousSurcharged)
    parts.push(`무상분 ${luxuryLabel(luxury?.gratuitous?.appliedBranch) ?? (isPre17473 ? "대도시 법인 중과(종전 §13② 본문)" : "증여 중과")} ${pct(b.gratuitousRate)}`);
  return `부담부증여 — ${parts.join(" · ")} (부분별 분리 계산)`;
}
