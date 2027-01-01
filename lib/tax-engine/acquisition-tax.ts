/**
 * 취득세 계산 메인 통합 엔진
 *
 * 2-레이어 아키텍처:
 *   Layer 2 (Pure Engine) — DB 직접 호출 없음
 *   모든 외부 데이터는 매개변수로 전달
 *
 * 호출 순서:
 * 1. 과세 대상 판정 (acquisition-object.ts)
 * 2. 간주취득 판정 (acquisition-deemed.ts)
 * 3. 취득 시기 확정 (acquisition-timing.ts)
 * 4. 과세표준 결정 (acquisition-tax-base.ts)
 * 5. 세율 결정 (acquisition-tax-rate.ts)
 * 5a. [P2-1] §15 세율특례 적용
 * 5b. [P2-2] §13①② 법인·공장 중과 적용
 * 6. 중과세 판정 (acquisition-tax-surcharge.ts)
 * 7. 최종 세액 계산 (취득세 + 농특세 + 지방교육세)
 * 8. 감면 적용 — 생애최초 + [P2-5] 자경농지 50% 감면 (중복배제 패턴)
 */

import { determineTaxableObject } from "./acquisition-object";
import { isRealtyProperty, nonRealtyNotices } from "./acquisition-non-realty-rate";
import { assembleAcquisitionResult } from "./acquisition-tax-result";
import { applyRate, safeMultiplyThenDivide } from "./tax-utils";
import { computeDeemedBucketResult } from "./acquisition-deemed-bucket-tax";
import { selectAcquisitionReduction } from "./acquisition-reduction-select";
// 800줄 정책 분리(2026-09-12) — 간주취득 Step 2 + 결과 빌더 2종
import {
  runDeemedAcquisitionStep,
  buildZeroResult,
  withDeemedRateBasis,
} from "./acquisition-tax-helpers";
import { determineAcquisitionTiming } from "./acquisition-timing";
import { resolveHousingRateEra } from "./acquisition-housing-rate-era";
import { determineTaxBase } from "./acquisition-tax-base";
import { guardInstallmentEraSplit } from "./acquisition-installment-era-split";
import {
  decideTaxRate,
  calcLinearInterpolationTax,
  housingShareRateBasis,
  housingShareRateBasisWarning,
  calcTaxWithAdditional,
  isNonprofitBusinessOperatorInput,
  type AdditionalTaxResult,
} from "./acquisition-tax-rate";
import { assessSurcharge, resolveFinalRate } from "./acquisition-tax-surcharge";
import { resolveBurdenedGiftRelation } from "./acquisition-surcharge/corp-house";
import { resolveFamilyBurdenedGift } from "./acquisition-burdened-family";
import { applyFamilySale, FAMILY_SALE_SPLIT_LABEL } from "./acquisition-family-sale";
import { burdenedGiftSpecialRateIssue, burdenedGiftWholeSpecialRate, BURDENED_GIFT_WHOLE_SPECIAL_RATE_NOTICE } from "./acquisition-burdened-special-rate";
import { chooseFirstHomeLiftScenario } from "./acquisition-first-home-lift";
import { appliesFirstHome } from "./acquisition-first-home-lift";
import { computeBurdenedGiftResult, type BurdenedGiftComputation } from "./acquisition-tax-burdened";
import { burdenedPartNotices } from "./acquisition-tax-burdened";
import { resolveSurchargeTypeForEdu } from "./acquisition-tax-edu-type";
import { eduSurchargeOverlapNotice } from "./acquisition-tax-edu-type";
import {
  applySpecialRate,
  isValidSpecialRateType,
  resolveInheritanceSpecialRateGate,
} from "./acquisition-tax-rate-special";
import {
  assessCorpSurcharge,
} from "./acquisition-corp-surcharge";
import { demoteOutrankedCorpSurcharge } from "./acquisition-corp-surcharge";
import { DIVORCE_DIVISION_GRATUITOUS_NOTICE, isOnerousDivorceDivision } from "./acquisition-divorce-division";
import { resolveMergerDivisionRate } from "./acquisition-merger-division";
import { withMergerTaxBase } from "./acquisition-merger-division";
import { ACQUISITION_MERGER } from "./legal-codes/acquisition-merger";
import { resolveHouseLandRate } from "./acquisition-house-land-rate";
import { ACQUISITION_HOUSE_LAND } from "./legal-codes/acquisition-house-land";
import { applySection15ProvisoToCorp, isLuxuryOutrankingSpecial, resolveCoOwnershipSplitMetroException, section15LuxuryOutrankNotice } from "./acquisition-corp-special-rate";
import { annotateOutrankedProvisoMessage, section15ProvisoRuralNotice } from "./acquisition-corp-special-rate";
import {
  assessSelfCultivationReduction,
} from "./acquisition-self-cultivation-reduction";
import { ACQUISITION, ACQUISITION_CONST } from "./legal-codes";
import { resolveNationalHousingScaleArea } from "./acquisition-rural-vacant-reduction";
import { sec177ClawbackNotice, sincereFilingCreditNotice } from "./acquisition-2027-notices";
import { mergerSpecialRateFollowUpNotice } from "./acquisition-2027-notices";
import { resolveNatHousingScope, natHousingScopeForExcess } from "./acquisition-nat-housing-scope";
import { resolveHouseCount } from "./house-count/index";
import {
  resolveTransitional17473,
  resolvePre17473Rate,
  applyPre17473CorpRate,
  countHousesForPre17473,
} from "./acquisition-surcharge/transitional-17473";
import type {
  AcquisitionTaxInput,
  AcquisitionTaxResult,
  AcquisitionCalculationStep,
  BurdenedGiftBreakdown,
} from "./types/acquisition.types";
import type { HouseCountResult } from "./house-count/types";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { judgeInheritedVehicleExempt } from "./acquisition-inherited-vehicle-exempt";

// ============================================================
// 메인 계산 함수
// ============================================================

/**
 * 취득세 종합 계산
 *
 * @param input 취득세 계산 입력 데이터
 * @returns 취득세 계산 결과 (취득세 본세 + 농특세 + 지방교육세 + 감면)
 */
export function calcAcquisitionTax(input: AcquisitionTaxInput): AcquisitionTaxResult {
  // 연부 — 회차 지급일 사이에 세율 구분·감면율이 달라지면 계산 불가(조심 2016지0555 · 지방세운영과-208)
  return guardInstallmentEraSplit(input, calcWithFirstHomeLift(input), calcWithFirstHomeLift);
}

function calcWithFirstHomeLift(input: AcquisitionTaxInput): AcquisitionTaxResult {
  const result = calcAcquisitionTaxOnce(input);
  // 지특법 §36의3① 괄호(§13의2 중과 배제) × 다른 감면 — 생애최초 없이(중과세율) 다시 계산해 견준다(AF-04)
  if (!input.isFirstHome || !appliesFirstHome(result)) return result;
  return chooseFirstHomeLiftScenario(result, calcAcquisitionTaxOnce({ ...input, isFirstHome: false }));
}

function calcAcquisitionTaxOnce(rawInput: AcquisitionTaxInput): AcquisitionTaxResult {
  const warnings: string[] = [];
  // 부담부증여와 함께 성립하지 않는 §15① 특례는 빼고 계산한다(화면·API는 같은 술어로 막는다)
  const burdenedSpecialIssue = burdenedGiftSpecialRateIssue(rawInput);
  let input = burdenedSpecialIssue ? { ...rawInput, specialRateType: undefined } : rawInput;
  if (burdenedSpecialIssue) warnings.push(burdenedSpecialIssue);
  const legalBasis: string[] = [];
  const steps: AcquisitionCalculationStep[] = [];
  const targetDate = input.targetDate ?? new Date().toISOString().slice(0, 10);

  // ── Step 1: 과세 대상 판정 ──
  const vehicleExempt = judgeInheritedVehicleExempt(input, targetDate);
  const taxableResult = determineTaxableObject({
    propertyType: input.propertyType,
    acquisitionCause: input.acquisitionCause,
    acquiredBy: input.acquiredBy,
    isTrustReturn: false,
    isTemporaryBuilding: false,
    isUnusableInheritedVehicle: vehicleExempt?.isExempt,
  });

  if (!taxableResult.isSubjectToTax) {
    return buildZeroResult(input, targetDate, taxableResult.warnings, "열거주의 과세 대상 아님");
  }

  if (taxableResult.isExempt) {
    return buildZeroResult(
      input,
      targetDate,
      [...taxableResult.warnings, ...(taxableResult.exemptionType === "inherited_vehicle" ? vehicleExempt?.warnings ?? [] : [])],
      undefined,
      taxableResult.exemptionType
    );
  }

  legalBasis.push(taxableResult.legalBasis);
  if (vehicleExempt) warnings.push(...vehicleExempt.warnings);

  // ── Step 2: 간주취득 판정 ──
  let effectiveInput = { ...input };

  // [P1-6] 부담부증여 — 배우자·직계존비속 간 채무인수는 전체 무상으로 처리 (지법 §7⑫ 단서 → §7⑪)
  // 후속 단계(과세표준·세율·중과)가 일반 gift 흐름을 따르도록 cause 자체를 변환.
  // 취득자의 채무 상환능력이 증명되면(§7⑪4호) 변환하지 않고 유상·무상으로 나눈다.
  const burdenedGiftRelation = resolveBurdenedGiftRelation(input); // U1: 증여자 신분 단일 소스
  const familyBurdened = resolveFamilyBurdenedGift(input, input.contractDate ?? input.balancePaymentDate);
  const burdenedWholeSpecial = burdenedGiftWholeSpecialRate(input);
  if (burdenedWholeSpecial) {
    // 재산분할·벌채용 입목 — 채무 부분을 나누지 않고 전체를 한 세율로 계산(`acquisition-burdened-special-rate.ts`)
    effectiveInput = { ...effectiveInput, acquisitionCause: "gift" };
    warnings.push(BURDENED_GIFT_WHOLE_SPECIAL_RATE_NOTICE[burdenedWholeSpecial]);
  } else if (familyBurdened) {
    if (familyBurdened.whole) effectiveInput = { ...effectiveInput, acquisitionCause: "gift" };
    warnings.push(...familyBurdened.warnings);
    legalBasis.push(...familyBurdened.legalBasis);
  }

  const deemedStep = runDeemedAcquisitionStep(input, effectiveInput, targetDate, warnings, legalBasis);
  if (deemedStep.kind === "zero") return deemedStep.result;
  effectiveInput = deemedStep.effectiveInput;
  let deemedDetailResult = deemedStep.deemedDetail;

  // ── Step 3: 취득 시기 확정 ──
  const timingResult = determineAcquisitionTiming({
    acquisitionCause: input.acquisitionCause,
    balancePaymentDate: input.balancePaymentDate,
    registrationDate: input.registrationDate,
    contractDate: input.contractDate,
    usageApprovalDate: input.usageApprovalDate,
    actualUsageDate: input.actualUsageDate,
    deemedAcquisitionDate: input.balancePaymentDate, // 간주취득은 해당 완료일 사용
    installments: input.installments,               // 연부취득 회차별 신고기한 계산용
    hasOverseasHeir: input.hasOverseasHeir,         // 상속 신고기한 9개월 (§20①)
    hasOverseasDecedent: input.hasOverseasDecedent,
  });

  warnings.push(...timingResult.warnings);
  legalBasis.push(timingResult.legalBasis);

  // ── Step 4: 과세표준 결정 ──
  // 배우자·직계존비속 매매(§7⑪) — 취득일로 갈리는 증여·분리·유상을 정하고 이후 단계의 취득원인·증여자·과세표준을 바꾼다
  const familySale = applyFamilySale(input, effectiveInput, timingResult.acquisitionDate);
  if (familySale) {
    ({ input, effectiveInput } = familySale);
    warnings.push(...familySale.warnings);
    legalBasis.push(...familySale.legalBasis);
  }
  // 법인 합병·분할(§11⑤) — 표준세율이 §11①7호다. 주택도 §11①8호(지분 후단·종전 2% 포함)가 아니다
  const merger = resolveMergerDivisionRate({ ...input, ...effectiveInput }, timingResult.acquisitionDate);
  warnings.push(...(merger?.warnings ?? []));
  legalBasis.push(...(merger?.legalBasis ?? []));
  const taxBaseResult = withMergerTaxBase(familySale?.taxBase ?? determineTaxBase(effectiveInput, timingResult.acquisitionDate), merger);
  warnings.push(...taxBaseResult.warnings);
  legalBasis.push(taxBaseResult.legalBasis);

  const taxBase = taxBaseResult.taxBase;

  // 이혼 재산분할(§15①6호)은 유상 원인으로 입력해도 무상취득 — 과세표준·취득시기를 정한 뒤 세율·중과 단계부터 「증여」 경로를 탄다
  if (isOnerousDivorceDivision(effectiveInput.propertyType, effectiveInput.acquisitionCause, input.specialRateType)) {
    effectiveInput = { ...effectiveInput, acquisitionCause: "gift" };
    warnings.push(DIVORCE_DIVISION_GRATUITOUS_NOTICE);
  }

  // ── Step 4.5: [P3] 주택 수 자동 산정 ──
  // houseCountInput 제공 시 6차원 매트릭스로 자동 산정 후 houseCountAfter를 대체.
  // 미제공 시 기존 houseCountAfter 직접 입력 값 사용.
  let houseCountDetail: HouseCountResult | undefined;
  let resolvedHouseCount = input.houseCountAfter ?? 0;

  if (input.houseCountInput) {
    /**
     * 주택 수 산정일 = **§20 확정 취득일**(E-5). 영 §28의4①은 「주택 취득일 현재」로 세고, 저가주택
     * 한도 연혁(부칙<제35477호> 제2조 「2025년 1월 2일 이후 취득하는 주택」)은 §28의2 1호(중과 배제 —
     * 아래 `assessSurcharge`가 `timingResult.acquisitionDate`로 판정)와 §28의4⑥1호가목(이 경로)이
     * **한 조항을 공유**한다. 종전에는 ④가 만든 잔금일→계약일을 그대로 써서, 등기가 잔금보다 앞선
     * 경우(§20⑭) 같은 신고서의 두 경로가 다른 날로 한도 연혁을 골랐다.
     * 입주권·분양권 소급(§28의4① 후단)은 `getHouseCountReferenceDate`가 이 값 대신 권리취득일을 쓴다.
     */
    const houseCountInput = {
      ...input.houseCountInput,
      referenceDate: timingResult.acquisitionDate,
    } as Parameters<typeof resolveHouseCount>[0];
    const houseCountRes = resolveHouseCount(houseCountInput, input.houseCountAfter);
    resolvedHouseCount = houseCountRes.effectiveCount;
    houseCountDetail = houseCountRes.detail;

    if (houseCountDetail) {
      warnings.push(...houseCountDetail.warnings);
      legalBasis.push(...houseCountDetail.legalBasis);
    }
  }

  // ── Step 4.6: [E-6] 법률 제17473호 부칙 제6조 — 2020.7.10. 이전 매매계약 경과조치 ──
  const transitional17473 = resolveTransitional17473({
    propertyType: effectiveInput.propertyType,
    acquisitionCause: familySale ? "purchase" : effectiveInput.acquisitionCause, // 부칙 제6조는 매매계약 기준
    acquiredBy: input.acquiredBy,
    acquisitionDate: timingResult.acquisitionDate,
    saleContractDate: input.saleContractDate,
    hasContractDepositProof: input.hasContractDepositProof,
    ownedHouseAtSaleContract: input.ownedHouseAtSaleContract,
  });
  warnings.push(...transitional17473.warnings);

  const isFamilySaleSplit = familySale?.outcome === "split";
  // 주택의 부속토지만 유상취득 — 구간은 전체 주택 가액, 건물 소유자 예외(§11④)면 §11①8호가 아니다
  const houseLand = merger?.rate !== undefined ? undefined : resolveHouseLandRate({ ...input, ...effectiveInput }, {
    acquisitionCause: isFamilySaleSplit ? "purchase" : effectiveInput.acquisitionCause,
    acquisitionDate: timingResult.acquisitionDate,
    taxBase,
  });
  warnings.push(...(houseLand?.warnings ?? []));
  legalBasis.push(...(houseLand?.legalBasis ?? []));
  const rateBookType = merger?.rate !== undefined || houseLand?.buildingOwner ? "building" : effectiveInput.propertyType;

  // ── Step 5: 기본세율 결정 ──
  // P1-6 적용 시 effectiveInput.acquisitionCause = "gift"로 fallback되어 일반 무상취득 흐름.
  // §11①8호 후단 — 지분 취득 주택은 전체 주택의 취득당시가액(지분 가액 ÷ 지분율)으로 세율 판정 (교재 대조 T6)
  const shareRateBasis = houseLand ? houseLand.rateBasis : housingShareRateBasis({
    propertyType: rateBookType,
    acquisitionCause: isFamilySaleSplit ? "purchase" : effectiveInput.acquisitionCause,
    taxBase,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
    acquisitionDate: timingResult.acquisitionDate,
  });
  if (shareRateBasis !== undefined && !houseLand) {
    warnings.push(housingShareRateBasisWarning(shareRateBasis, input.acquisitionOwnershipShare ?? 1, effectiveInput.acquisitionCause));
    legalBasis.push(ACQUISITION.HOUSING_SHARE_RATE_BASIS);
  }
  // §11①8호 연혁 — 2020.1.1. 전 취득·법률 제16855호 부칙 제14조면 6억 초과 9억 이하 2% (PR-3)
  const housingRateEra = resolveHousingRateEra({
    propertyType: rateBookType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: timingResult.acquisitionDate,
    rateBasisValue: shareRateBasis ?? taxBase,
    saleContractDate: input.saleContractDate,
    isApartmentPresaleContract: input.isApartmentPresaleContract,
  });
  warnings.push(...housingRateEra.warnings);
  legalBasis.push(...housingRateEra.legalBasis);
  // §11①8호 후단(지분 → 전체가액 기준)은 2015.7.24. 이후 취득분부터 — 그 전 지분 취득은 지분 가액으로 판정
  const shareBasisIfInForce = housingShareRateBasis({
    propertyType: rateBookType,
    acquisitionCause: isFamilySaleSplit ? "purchase" : effectiveInput.acquisitionCause,
    taxBase,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
  });
  if (shareBasisIfInForce !== undefined && shareRateBasis === undefined && !houseLand) {
    warnings.push(
      `취득일(${timingResult.acquisitionDate})이 2015.7.24. 전입니다 — 지분 취득 주택을 전체 주택 가액으로 세율 판정하는 §11①8호 후단은 ${ACQUISITION.HOUSING_SHARE_BASIS_13427_APPLICATION}에 따라 그 뒤 취득분부터라 지분 가액으로 판정했습니다.`
    );
    legalBasis.push(ACQUISITION.HOUSING_SHARE_BASIS_13427_APPLICATION);
  }
  const decidedBasicRate = decideTaxRate({
    propertyType: rateBookType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionValue: taxBase,
    rateBasisValue: shareRateBasis,
    pre16855HousingRate: housingRateEra.era !== undefined,
    nonprofitBusinessOperator: isNonprofitBusinessOperatorInput(input),
    nonRealtyKind: input.nonRealtyKind,
  });
  // 공유물·합유물 분할(§15①4호)의 표준세율은 §11①5호·6호 1천분의 23 — 매매 표준세율(4% 등)이 아니다(사용자 결정 2026-12-24).
  // 부담부증여 분리 경로·간주취득은 §15① 특례를 적용하지 않으므로 그대로 둔다. 주택도 5호다 — §11①8호는 「제7호나목에도 불구하고」라
  // 7호나목만 밀어내고 5호를 밀어내지 않는다. §13의2도 적용하지 않는다(`acquisition-surcharge/co-ownership-split.ts`).
  const isCoSplitStandardRate = input.specialRateType === "co_ownership_split"
    && !(effectiveInput.acquisitionCause === "burdened_gift" && taxBaseResult.breakdown)
    && !effectiveInput.acquisitionCause.startsWith("deemed_")
    && isRealtyProperty(effectiveInput.propertyType); // §11①은 부동산 세율 — 그 밖의 물건은 §12①
  const rawBasicRateDecision = isCoSplitStandardRate
    ? { ...decidedBasicRate, appliedRate: ACQUISITION_CONST.CO_OWNERSHIP_SPLIT_RATE, rateType: "basic" as const, legalBasis: ACQUISITION.RATE_CO_OWNERSHIP_SPLIT }
    : merger?.rate !== undefined
      ? { ...decidedBasicRate, appliedRate: merger.rate, rateType: "basic" as const, legalBasis: ACQUISITION_MERGER.STANDARD_RATE }
      : houseLand?.buildingOwner
        ? { ...decidedBasicRate, legalBasis: ACQUISITION_HOUSE_LAND.BUILDING_OWNER_EXCLUSION }
        : decidedBasicRate;
  const nonRealty = nonRealtyNotices({ propertyType: effectiveInput.propertyType, acquisitionCause: effectiveInput.acquisitionCause, nonRealtyKind: input.nonRealtyKind });
  warnings.push(...nonRealty.warnings);
  legalBasis.push(...nonRealty.legalBasis);
  if (isCoSplitStandardRate) legalBasis.push(ACQUISITION.RATE_CO_OWNERSHIP_SPLIT, ACQUISITION.RATE_JOINT_OWNERSHIP_SPLIT);
  if (rawBasicRateDecision.legalBasis === ACQUISITION.NONPROFIT_GRATUITOUS_RATE) {
    legalBasis.push(ACQUISITION.NONPROFIT_GRATUITOUS_RATE, ACQUISITION.NONPROFIT_BUSINESS_SCOPE);
  }

  // ── Step 5a: [P2-2] §13①② 법인·공장 중과 판정 ──
  // §13①②는 §13의2(다주택 중과)와 별개의 중과 체계.
  // corp-surcharge 결과가 있으면 surchargeDecision 전 finalRate 결정에 우선 반영.
  let corpSurchargeResult = assessCorpSurcharge({
    basicRate: rawBasicRateDecision.appliedRate,
    acquiredBy: input.acquiredBy,
    isMetropolitanCongestion: input.isMetropolitanCongestion,
    isHeadquarterNewBuild: input.isHeadquarterNewBuild,
    isNonUrbanFactory: input.isNonUrbanFactory,
    factoryComponent: input.factoryComponent,
    isWithin5YearsOfEstablishment: input.isWithin5YearsOfEstablishment,
    excludedBusinessType: input.excludedBusinessType,
    isDormantCorpAcquisition: input.isDormantCorpAcquisition,
    propertyType: effectiveInput.propertyType,
    // 부담부증여는 유상분·무상분을 `acquisition-tax-burdened`가 따로 판정한다 — 전체 판정은 유상분 기준
    acquisitionCause: effectiveInput.acquisitionCause === "burdened_gift" ? "purchase" : effectiveInput.acquisitionCause,
  });

  if (corpSurchargeResult.warnings.length > 0) {
    warnings.push(...corpSurchargeResult.warnings);
  }

  // 부담부증여는 유상분·무상분 법인 중과를 `acquisition-tax-burdened`가 따로 판정하고 §15 특례를 반영하지 않는다 —
  // 아래 §15① 단서·운영 예규 정리는 단일 세율 경로에서만 한다(고지·적용 세율이 실제 세액과 어긋나지 않게).
  const isSingleRatePath = !(effectiveInput.acquisitionCause === "burdened_gift" && taxBaseResult.breakdown);
  // 공유물분할(§15①4호) × §13② — 운영 예규 법13-5 2호로 §13② 비해당(세율특례 판정·종전 §13②·§13⑦ 판단보다 먼저)
  const coSplitException = isSingleRatePath && (input.acquiredBy === "corporation" || corpSurchargeResult.surchargeType === "factory_metro_combined")
    ? resolveCoOwnershipSplitMetroException(corpSurchargeResult, input.specialRateType, {
        userMarkedCorpMetro: input.isCorpMetroSurcharge,
        luxuryApplies: isLuxuryReductionExcluded(input, timingResult.acquisitionDate),
      })
    : { corp: corpSurchargeResult };
  corpSurchargeResult = coSplitException.corp;
  if (coSplitException.notice) warnings.push(coSplitException.notice);

  // §13① 적용 시: isCorpMetroSurcharge는 §13② 기준이므로 별도 판단
  // corpSurchargeResult.isCorpMetroContext가 true이면 §15 특례 시 (basicRate - 2%) × 3 산식
  const effectiveCorpMetro =
    // §13②·§13⑦은 부동산만 — 고급선박 등 §12 물건에 남은 선택은 쓰지 않는다
    (coSplitException.ignoreUserMetro || !isRealtyProperty(effectiveInput.propertyType) ? false : input.isCorpMetroSurcharge) || corpSurchargeResult.isCorpMetroContext;
  const effectiveHqSurcharge = corpSurchargeResult.excludesSpecialRate;

  // [E-6] 부칙 제6조 적용 시 종전 세율 — 개인 4주택 이상 4%(종전 §11④2호) · 대도시 법인 주택
  //   표준세율 + 중과기준세율×200%(종전 §13② 괄호). §13의2는 아래 assessSurcharge가 건너뛴다.
  const pre17473 = transitional17473.applies && transitional17473.regime
    ? resolvePre17473Rate({
        regime: transitional17473.regime,
        acquiredBy: input.acquiredBy,
        acquisitionCause: effectiveInput.acquisitionCause,
        acquisitionDate: timingResult.acquisitionDate,
        basicRate: rawBasicRateDecision.appliedRate,
        saleContractDate: input.saleContractDate ?? "",
        houseCount: countHousesForPre17473(input.houseCountInput, input.houseCountAfter),
        isCorpMetro: effectiveCorpMetro === true,
        isCoOwnershipSplit: isCoSplitStandardRate,
      })
    : undefined;
  if (pre17473) {
    warnings.push(...pre17473.warnings);
    legalBasis.push(...pre17473.legalBasis);
  }
  const basicRateDecision =
    pre17473?.fourHouseRate !== undefined
      ? { ...rawBasicRateDecision, appliedRate: pre17473.fourHouseRate, rateType: "basic" as const, legalBasis: ACQUISITION.PRE_17473_FOUR_HOUSE_RATE }
      : rawBasicRateDecision;
  corpSurchargeResult = applyPre17473CorpRate(corpSurchargeResult, pre17473);

  // ── Step 5b: [P2-1] §15 세율특례 적용 ──
  // §13①(본점·공장) 중과 대상이면 §15 배제.
  // §13②(대도시 법인) + §15 동시 적용 시 (basicRate - 2%) × 3.
  const rawSpecialRateType = isValidSpecialRateType(input.specialRateType)
    ? input.specialRateType
    : undefined;

  // [C-2] §15①2호 상속특례 요건 게이트(가목 1가구1주택 / 나목 §6① 감면농지) — 헬퍼 위임.
  const inheritanceGate = resolveInheritanceSpecialRateGate(rawSpecialRateType, input);
  const specialRateType = inheritanceGate.eligible ? rawSpecialRateType : undefined;
  if (inheritanceGate.warning) warnings.push(inheritanceGate.warning);

  // §11①8 유상거래 주택 여부 — 세율특례 시 (표준−2%)가 아니라 해당세율 × 50% (§15① 단서).
  // §15① 특례 중 유상거래 주택(§11①8)은 환매(§15①1호)뿐 — 재산분할·공유물분할·상속특례·
  // 건축물이전·합병은 유상거래가 아니므로 §11①8 미해당(그대로 basicRate−2%).
  const isOnerousHousingForSpecial =
    specialRateType === "redemption" && input.propertyType === "housing" && !houseLand?.buildingOwner;

  const specialRateResult = applySpecialRate(
    basicRateDecision.appliedRate,
    specialRateType,
    {
      isCorpMetro: effectiveCorpMetro,
      isHeadquarterOrFactorySurcharge: effectiveHqSurcharge,
      isOnerousHousing: isOnerousHousingForSpecial,
    }
  );

  if (specialRateResult.isApplied) {
    legalBasis.push(specialRateResult.legalBasis);
    warnings.push(specialRateResult.message);
    if (input.specialRateType === "corp_merger") warnings.push(mergerSpecialRateFollowUpNotice(timingResult.acquisitionDate));
  }

  // §15 세율특례가 적용된 경우 basicRate 보정.
  // 법인 §13①② 중과는 corp 세율로 여기서 덮지 않는다 — effectiveBasicRate는
  // (1) 사치성 §13⑦ 산식의 '표준세율' 기준, (2) 비중과 최종세율의 기준이므로
  // 표준세율이어야 한다. 법인 중과와의 경합은 아래 finalRate에서 max로 반영한다.
  const effectiveBasicRate = (() => {
    if (specialRateResult.isApplied) {
      return specialRateResult.appliedRate;
    }
    return basicRateDecision.appliedRate;
  })();

  // ── Step 6: 중과세 판정 (§13의2 다주택·사치성 등) ──
  // §13①② 법인 중과가 이미 적용된 경우 §13의2 다주택 중과는 중복 적용 안 됨.
  // 사치성 재산 중과(§13⑤⑥⑦)는 corpSurchargeResult와 별도로 luxury.ts에서 처리됨.
  const surchargeDecision = assessSurcharge({
    propertyType: effectiveInput.propertyType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionValue: taxBase,
    acquiredBy: input.acquiredBy,
    // [P3] 자동 산정 결과 우선, 없으면 직접 입력값 사용
    houseCountAfter: resolvedHouseCount,
    isRegulatedArea: input.isRegulatedArea,
    isLuxuryProperty: input.isLuxuryProperty,
    luxuryType: input.luxuryType,
    // §13⑤·⑦의 기준은 언제나 §11·§12 표준세율 — §15① 특례·단서 세율을 넣지 않는다(사용자 결정 2026-12-24).
    // 특례 세율과의 비교는 아래 최종 세율에서 §16⑤ 높은 세율로 한다.
    basicRate: basicRateDecision.appliedRate,
    isFirstHome: input.isFirstHome,
    isMetropolitan: input.isMetropolitan,
    // 지특법 §36의3 연혁 — 종전 ①(2022.6.20. 이전 취득) 소득 요건 · ①1호 300만원(2025.1.1.~)
    firstHomeIncomeWithin70M: input.firstHomeIncomeWithin70M,
    isSmallHouseFirstHome: input.isSmallHouseFirstHome,
    isDepopulationAreaFirstHome: input.isDepopulationAreaFirstHome,
    acquisitionOwnershipShare: input.acquisitionOwnershipShare,
    // [P1-0] 별장 폐지 판단용 잔금일
    balanceDate: input.balancePaymentDate,
    // §28의2 1호 저가주택 한도 연혁(대통령령 제35477호 부칙 제2조) — 취득하는 주택의 §20 취득일
    acquisitionDate: timingResult.acquisitionDate,
    // [P1-3 v4 M4] 무상취득 단서
    giftorRelation: input.giftorRelation,
    giftorIs1HHHolder: input.giftorIs1HHHolder,
    // [P1-4] 시가표준액 1억/2억 이중 기준 + 정비구역
    wholeHouseStandardValue: input.wholeHouseStandardValue,
    isHouseLandOnly: input.isHouseLandOnly,
    // R3-03: §13의2② 3억 임계 fallback — wholeHouseStandardValue 미입력(단일주택 증여 등)
    // 시 해당 주택 시가표준액으로 12% 중과 발동 판정 (미전달 시 fallback이 죽어 항상 0).
    standardValue: input.standardValue,
    isMetropolitanRegion: input.isMetropolitanRegion,
    isUrbanRegenerationArea: input.isUrbanRegenerationArea,
    isUnsoldApt17ho: input.isHansiBenefitUnsoldApt, acquiredHouseExclusion: input.acquiredHouseExclusion, // §28의2 17호 · 2~16·18·19호
    areaSqm: input.areaSqm,
    // [P1-5] 일시적 2주택
    isTemporaryTwoHouse: input.isTemporaryTwoHouse,
    previousHouseRegion: input.previousHouseRegion,
    newHouseRegion: input.newHouseRegion,
    saleContractDate: input.saleContractDate, // §28의5① 2026 개정 부칙 제2조②
    // [P1-6] 부담부증여 배우자·직계존비속 배제 (지법 §7⑫ 단서 → §7⑪)
    giftRelation: burdenedGiftRelation, giftDebtRepaymentProven: input.giftDebtRepaymentProven,
    // [P1-6.5] §13의2④ 지정 전 매매계약 보호
    contractDateBeforeRegulation: input.contractDateBeforeRegulation,
    hasContractDepositProof: input.hasContractDepositProof,
    regulationDesignationDate: input.regulationDesignationDate,
    // [§13⑦] 사치성 + 대도시 법인 중복
    isCorpMetroSurcharge: effectiveCorpMetro,
    // [P2-1] 세율특례 사유 (무상취득 단서 배제 판단에 사용)
    specialRateType: input.specialRateType,
    // [E-6] 법률 제17473호 부칙 제6조 — §13의2 대신 종전 규정
    pre17473Exception: pre17473?.exception,
    pre17473Regime: pre17473 ? transitional17473.regime : undefined,
  });

  warnings.push(...surchargeDecision.warnings);
  legalBasis.push(...surchargeDecision.legalBasis);
  // 6~9억 주택 선형보간 세율(§11①8호 나목)이 그대로 최종 세율일 때만 근거로 싣는다
  // (중과·세율특례면 그 근거가 대신한다 — 본세 step 근거 분기와 같은 조건).
  if (
    basicRateDecision.rateType === "linear_interpolation" &&
    !corpSurchargeResult.isSurcharged &&
    !surchargeDecision.isSurcharged &&
    !specialRateResult.isApplied
  ) {
    legalBasis.push(ACQUISITION.LINEAR_RATE);
  }

  // §13①② 법인·공장 중과와 §13의2 다주택·§13⑤⑦ 사치성 중과가 경합하면
  // 더 높은 세율을 최종 세율로 적용한다(중복 적용이 아니라 max).
  // (기존 코드는 corp 세율을 무조건 우선해 §13의2①(법인주택 12%)·§13⑦(사치성) 등
  //  더 높은 중과를 침묵 override하는 결함이 있었음.)
  // §15① 단서 — 세율특례 + 순수 §13②는 본문 계산 세율 × 300%(§16⑤ 높은 세율로 §13② 본문 세율을 고르지 않는다)
  if (isSingleRatePath) corpSurchargeResult = applySection15ProvisoToCorp(corpSurchargeResult, specialRateResult);
  const nonCorpRate = resolveFinalRate(effectiveBasicRate, surchargeDecision);
  corpSurchargeResult = demoteOutrankedCorpSurcharge(corpSurchargeResult, nonCorpRate);
  const finalRate =
    corpSurchargeResult.isSurcharged && corpSurchargeResult.surchargeRate !== undefined
      ? corpSurchargeResult.surchargeRate
      : nonCorpRate;
  // 밀어내기 뒤에도 단서 세율이 최종일 때만 농특세 고지 · 더 높은 중과가 최종이면 특례 문구에 그 세율을 덧붙인다
  const provisoRuralNotice = section15ProvisoRuralNotice(corpSurchargeResult, specialRateType);
  if (provisoRuralNotice) warnings.push(provisoRuralNotice);
  const shownSpecialRate = isSingleRatePath ? annotateOutrankedProvisoMessage(warnings, specialRateResult, finalRate) : specialRateResult;
  // §15① 세율특례 × 사치성(§13⑤·⑦) — §13⑤·⑦ 세율(표준세율 기준)이 §15① 세율보다 높아 §16⑤로 최종 세율이 된 경우의 고지
  const luxuryOutranksSpecial = isSingleRatePath && isLuxuryOutrankingSpecial(specialRateResult, surchargeDecision, finalRate);
  if (luxuryOutranksSpecial) {
    warnings.push(section15LuxuryOutrankNotice({
      standardRate: basicRateDecision.appliedRate, specialRate: specialRateResult.appliedRate, finalRate,
      isLuxuryCorp: surchargeDecision.appliedBranch === "luxury_corp", specialType: specialRateType,
    }));
    legalBasis.push(ACQUISITION.RATE_APPLICATION_HIGHEST);
  }

  // 농특세 서민주택 scope(시행령 §4⑤) — 한 번만 정하고 본세 경로·감면 선택에는 전달만 한다.
  // 국민주택 규모 판정 면적 — §16 증축은 증축 후 전체 연면적(Q-1)
  const scaleArea = resolveNationalHousingScaleArea(input);
  if (scaleArea.notice) warnings.push(scaleArea.notice);
  const natResolution = resolveNatHousingScope(input, taxBase, scaleArea.areaSqm, timingResult.acquisitionDate);
  warnings.push(...natResolution.notices);

  // ── Step 7: 세액 계산 ──
  let acquisitionTax: number;
  let burdenedGiftBreakdown: BurdenedGiftBreakdown | undefined;
  // [M5] 부담부증여는 부가세도 유상/무상 분리 계산 → 여기에 담아 아래 additional 대체
  let burdenedAdditional: AdditionalTaxResult | undefined;
  // 부담부증여 부분별 사치성·법인 중과 — 있으면 최상위 중과 사유를 부분별 서술로 바꾼다
  let burdenedLuxury: BurdenedGiftComputation["luxury"];
  let burdenedCorp: BurdenedGiftComputation["corp"];
  let burdenedParts: BurdenedGiftComputation["parts"] | undefined;
  // 과점주주 §15② 단서 물건별 구분 — 부담부증여와 같은 「분리 계산 후 합산」 구조
  let deemedBucketAdditional: AdditionalTaxResult | undefined;
  const deemedBuckets = deemedDetailResult?.buckets;

  // P1-6 적용 시 effectiveInput.acquisitionCause === "gift"로 변환되어 분기 미진입.
  if (deemedBuckets && deemedBuckets.length > 0) {
    /**
     * 과점주주 물건별 구분 — §15② 단서가 「취득**물건이**」 기준이라 버킷마다 세율이 갈린다.
     * 단일 세율(`finalRate`) 경로로는 「전부 10%」 or 「전부 2%」밖에 없어 둘 다 틀린다.
     * ④(`acquisition-tax-api.ts`)가 버킷 모드에서 `isLuxuryProperty`를 strip 하므로
     * 최상위 사치성 중과와 이중 적용되지 않는다.
     */
    const bucketResult = computeDeemedBucketResult(deemedBuckets, effectiveInput.propertyType, {
      acquisitionCause: effectiveInput.acquisitionCause,
      areaSqm: input.areaSqm,
      isRuralRegion: input.isRuralRegion,
      acquisitionDate: timingResult.acquisitionDate,
    });
    warnings.push(...bucketResult.warnings);
    acquisitionTax = bucketResult.acquisitionTax;
    deemedBucketAdditional = bucketResult.additional;
    deemedDetailResult = { ...deemedDetailResult!, buckets: bucketResult.buckets };
  } else if (effectiveInput.acquisitionCause === "burdened_gift" && taxBaseResult.breakdown) {
    // 부담부증여: 유상/무상 분리 계산 (§13의2 중과 + 부가세 분리는 헬퍼에 위임)
    const bgResult = computeBurdenedGiftResult(
      input,
      taxBaseResult.breakdown,
      shareRateBasis ?? taxBase, // 세율 구간 판정 가액 — 지분·부속토지만 취득이면 전체 주택 가액
      resolvedHouseCount,
      timingResult.acquisitionDate,
      effectiveCorpMetro === true,
      natResolution.scope,
      isFamilySaleSplit ? { pre17473: pre17473 !== undefined } : undefined,
      houseLand,
    );
    acquisitionTax = bgResult.acquisitionTax;
    burdenedGiftBreakdown = bgResult.breakdown;
    burdenedAdditional = bgResult.additional; // [M5] 유상/무상 분리 부가세
    burdenedLuxury = bgResult.luxury;
    burdenedCorp = bgResult.corp;
    burdenedParts = bgResult.parts;
    if (burdenedLuxury) {
      // 분리 전 단일 판정(전체를 한 세율로 본 사치성 사유)은 실제 부분별 세율과 다르다 → 부분별 사유로 교체
      const wholeReasonAt = surchargeDecision.surchargeReason ? warnings.indexOf(surchargeDecision.surchargeReason) : -1;
      if (wholeReasonAt >= 0) warnings.splice(wholeReasonAt, 1);
    }
    const notices = burdenedPartNotices(bgResult, isFamilySaleSplit ? FAMILY_SALE_SPLIT_LABEL : undefined);
    warnings.push(...notices.warnings);
    legalBasis.push(...notices.legalBasis);
    if (isNonprofitBusinessOperatorInput(input) && bgResult.breakdown.gratuitousRate === 0.028) {
      legalBasis.push(ACQUISITION.NONPROFIT_GRATUITOUS_RATE, ACQUISITION.NONPROFIT_BUSINESS_SCOPE);
    }
  } else if (
    basicRateDecision.rateType === "linear_interpolation" &&
    !surchargeDecision.isSurcharged &&
    !specialRateResult.isApplied &&
    !corpSurchargeResult.isSurcharged
  ) {
    // 선형보간 구간 세액 (BigInt 계산) — 세율특례·법인중과 미적용 시에만
    acquisitionTax = calcLinearInterpolationTax(taxBase, shareRateBasis);
  } else {
    // 일반 세액: 과세표준 × 세율 (원 미만 절사) — 선형보간 세율 ± 중과·특례 가감은 double로 정수 경계
    // 바로 아래에 떨어져(0.0233 + 0.04 = 0.06329999…) `Math.floor` 곱이 1원 과소였다.
    acquisitionTax = applyRate(taxBase, finalRate);
  }

  // 간주취득 세율 근거 확정 (「지방세법」 §15② 본문/단서 — 실제 산출 세율에서 역으로 읽는다)
  deemedDetailResult = withDeemedRateBasis(deemedDetailResult, deemedBuckets, finalRate);

  // ── 부가세 계산 ──
  // [P4-2] 사치성 교육세 매트릭스 분기 — surchargeDecision의 appliedBranch 사용
  const surchargeTypeForEdu = resolveSurchargeTypeForEdu({
    pre17473, corpSurchargeResult, surchargeDecision, acquisitionDate: timingResult.acquisitionDate,
    propertyType: input.propertyType, effectiveCause: effectiveInput.acquisitionCause,
  });

  // [P2-5] 자경농지 50% 감면 판정 (지특법 §6①) — R3-09 농특세 §4 10호 비과세 선행 판단.
  const assessSelfCultivation = (tax: number) => assessSelfCultivationReduction({
    isSelfCultivatedFarmer: input.isSelfCultivatedFarmer,
    farmingYears: input.farmingYears,
    farmlandArea: input.farmlandArea,
    farmlandLocationDistance: input.farmlandLocationDistance,
    residesInSameOrAdjacentJurisdiction: input.residesInSameOrAdjacentJurisdiction,
    isSuccessorFarmer: input.isSuccessorFarmer,
    nonFarmIncomeBelowLimit: input.nonFarmIncomeBelowLimit,
    farmlandOutsideUrbanArea: input.farmlandOutsideUrbanArea,
    selfCultivationLandKind: input.selfCultivationLandKind,
    existingFarmlandArea: input.existingFarmlandArea,
    isFarmlandPromotionArea: input.isFarmlandPromotionArea,
    acquisitionTax: tax,
    propertyType: effectiveInput.propertyType,
    acquisitionCause: effectiveInput.acquisitionCause,
    acquisitionDate: timingResult.acquisitionDate,
  });
  const selfCultivResult = assessSelfCultivation(acquisitionTax);

  const additionalOptions = {
    acquisitionCause: effectiveInput.acquisitionCause,
    isSurcharged: surchargeDecision.isSurcharged || corpSurchargeResult.isSurcharged,
    surchargeType: surchargeTypeForEdu,
    isRuralRegion: input.isRuralRegion,
    // [R3-01/R3-02] 부가세 산정 기준 표준세율(중과 전). 사치성=물건 표준율 기준·
    // §13의2=4% 기준 판정에 사용. 법인 §13② 비주택은 default(basicRate) — R3-05 별도.
    // §15① 특례는 특례 전 §11·§12 세율 — §151①1호 본문의 기준이 §11·§12 세율이다.
    basicRate: specialRateResult.isApplied ? specialRateResult.basicRate : effectiveBasicRate,
    isSpecialRate: specialRateResult.isApplied,
    isCoOwnershipSplit: isCoSplitStandardRate || merger?.rate !== undefined || houseLand?.buildingOwner === true,
    nonRealtyKind: input.nonRealtyKind,
  };
  const mainAdditional = burdenedAdditional ?? deemedBucketAdditional ?? calcTaxWithAdditional(
    taxBase,
    finalRate,
    acquisitionTax,
    input.propertyType,
    scaleArea.areaSqm,
    { ...additionalOptions, natHousingScope: natResolution.scope }
  );
  // 부담부증여는 부분별로 계산해 합쳐 scope가 안 실린다 — 감면분 9호·6호 감면이 읽을 전체 기준 scope를 붙인다
  const additional = burdenedAdditional && natResolution.scope.mode === "partial"
    ? { ...mainAdditional, natHousingScope: natResolution.scope }
    : mainAdditional;

  // [R3-09] 농특세법 §4 10호: 지특법 §6① 적용대상 농지·임야 취득세는 농특세 비과세.
  //   자경농지 감면 요건 충족 시 농특세를 0으로 처리(감면이 아니라 비과세 — totalTax에서 제외).
  // 농특세법 §4 10호의4: 지방세법 §15①1호~3호(환매·상속 특례·적격합병) 취득세는 농특세 비과세.
  //   더 높은 중과 세율(§13의2·§13⑤⑦)이 §16⑤로 최종 세율이어도 특례 대상 취득이면 그대로 비과세(사치성 경로는 확인 필요 고지).
  const isRuralExemptSpecialRate =
    specialRateResult.isApplied &&
    (specialRateType === "redemption" ||
      specialRateType === "inheritance_one_house" ||
      specialRateType === "corp_merger");
  if (isRuralExemptSpecialRate) legalBasis.push(ACQUISITION.RURAL_EXEMPT_SPECIAL_RATE_15_1_1_TO_3);
  const ruralSpecialTax =
    selfCultivResult.isEligible || isRuralExemptSpecialRate ? 0 : additional.ruralSpecialTax;
  // 리뷰 Q-4 결정 — 면적 한도 초과분도 「§6①의 적용대상이 되는 농지」의 취득세로 보아 비과세 유지 + 확인 필요
  const farmShare = selfCultivResult.isEligible ? selfCultivResult.eligibleAreaShare : undefined;
  if (farmShare && additional.ruralSpecialTax > 0) {
    const excessRural = safeMultiplyThenDivide(additional.ruralSpecialTax, farmShare.totalArea - farmShare.eligibleArea, farmShare.totalArea);
    warnings.push(`자경농지 면적 한도를 넘는 부분도 ${ACQUISITION.RURAL_EXEMPT_FARMLAND}(「「지방세특례제한법」 제6조제1항의 적용대상이 되는 농지 및 임야에 대한 취득세」)로 보아 농어촌특별세를 비과세했습니다 — 「적용대상」을 경감 대상 면적으로 한정해 읽으면 초과 부분 농어촌특별세 약 ${excessRural.toLocaleString("ko-KR")}원이 과세될 수 있습니다(확인 필요).`);
  }

  const totalTax = acquisitionTax + ruralSpecialTax + additional.localEducationTax;

  // ── Step 8: 감면 적용 — 중복배제 패턴 (지방세특례제한법 §180) ──
  // 후보 수집·선택·부가세는 `acquisition-reduction-select.ts` (감면세액 큰 1건 — 취득세·재산세 중복배제 근거는 지특법 §180)
  // 출산·양육 산출세액 = §11① 세율 적용액(중과 배제) — 중과·세율특례가 없으면 본세와 같다
  const baseRateTax =
    surchargeDecision.isSurcharged || corpSurchargeResult.isSurcharged || specialRateResult.isApplied
      ? basicRateDecision.rateType === "linear_interpolation"
        ? calcLinearInterpolationTax(taxBase, shareRateBasis)
        : applyRate(taxBase, basicRateDecision.appliedRate)
      : acquisitionTax;
  // §73 초과액 세액·부가세 — 본세와 같은 경로(선형보간 구간은 전체가액 기준 세율 · Q-1, 중과는 finalRate · Q-2)
  const isPlainLinear = basicRateDecision.rateType === "linear_interpolation" && !surchargeDecision.isSurcharged && !specialRateResult.isApplied && !corpSurchargeResult.isSurcharged;
  const recalcOnExcess = (excess: number) => {
    const tax = isPlainLinear ? calcLinearInterpolationTax(excess, shareRateBasis ?? taxBase) : applyRate(excess, finalRate);
    // 서민주택 scope는 초과액 몫으로 나눠 넘긴다(Q4 (가) · 반증 R-1 — 본세 scope를 그대로 물려받으면 초과액·0원 재계산도 「비서민 전액」이 된다)
    return { tax, additional: calcTaxWithAdditional(excess, finalRate, tax, input.propertyType, scaleArea.areaSqm, { ...additionalOptions, natHousingScope: natHousingScopeForExcess(natResolution.scope, excess) }) };
  };
  const reduction = selectAcquisitionReduction({
    input,
    effectiveInput,
    acquisitionDate: timingResult.acquisitionDate,
    taxBase,
    acquisitionTax,
    baseRateTax,
    isCorpSurcharged13: corpSurchargeResult.isSurcharged,
    isOtherSurcharged: surchargeDecision.isSurcharged,
    firstHomeInfo: surchargeDecision.firstHomeReduction,
    selfCultivResult,
    assessSelfCultivation,
    additional,
    ruralSpecialTax,
    totalTax,
    replacementRecalc: recalcOnExcess,
    appliedRate: finalRate,
    isAnySurcharged: surchargeDecision.isSurcharged || corpSurchargeResult.isSurcharged,
  });
  const { bestReduction, reductionSurtax, stacked } = reduction;
  warnings.push(...reduction.warnings);
  legalBasis.push(...reduction.legalBasis);
  const clawback = sec177ClawbackNotice(timingResult.acquisitionDate, reduction, warnings);
  if (clawback) warnings.push(clawback);
  const sincereCredit = sincereFilingCreditNotice(timingResult.acquisitionDate, acquisitionTax);
  if (sincereCredit) warnings.push(sincereCredit);
  const eduOverlap = eduSurchargeOverlapNotice(surchargeTypeForEdu, stacked ? undefined : bestReduction.reductionRate, reductionSurtax.localEducationTaxReduction);
  if (eduOverlap) warnings.push(eduOverlap);

  // 자경농지 감면 경고 반영
  if (selfCultivResult.isEligible) {
    warnings.push(...selfCultivResult.warnings);
  }

  // ── 계산 과정 정리 · P2 상세 결과 구성 · 반환 객체 (acquisition-tax-result.ts) ──
  return assembleAcquisitionResult({
    input, effectiveInput, targetDate, steps, warnings, legalBasis, taxBaseResult, taxBase, basicRateDecision,
    corpSurchargeResult, surchargeDecision, specialRateResult: shownSpecialRate, specialRateType, selfCultivResult, shareRateBasis, houseLand,
    finalRate, acquisitionTax, ruralSpecialTax, additional, totalTax, surchargeTypeForEdu, reduction, timingResult,
    housingRateEra, transitional17473, pre17473, resolvedHouseCount, houseCountDetail,
    deemedDetailResult, burdenedGiftBreakdown, burdenedParts, burdenedLuxury, burdenedCorp, natHousingEcho: natResolution.echo,
    familySaleOutcome: familySale?.outcome,
  });
}
