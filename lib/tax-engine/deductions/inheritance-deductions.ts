/**
 * 상속공제 7종 + §24 종합한도 (상증법 §18~§23의2·§24)
 *
 * 적용 순서:
 *   배우자공제(§19) + max(기초공제(§18)+인적공제(§20①), 일괄공제(§21) 5억) + 금융공제(§22) + 재해공제(§23) + 동거주택공제(§23의2)
 *   → §24 종합한도 적용 (= 상속세 과세가액 - 상속인·수유자에 대한 사전증여재산)
 *
 * §24 종합한도: 상속공제 총액 ≤ (상속세 과세가액 - 상속인·수유자의 사전증여재산가액)
 *
 * 영농상속공제 관련 함수는 800줄 정책에 따라 inheritance-farming-deduction.ts로 분리 (2026-05-31).
 */

import type { FamilyBusinessMediumGuard } from "../types/inheritance-family-business.types";
import { INH } from "../legal-codes";
import { statutoryHeirIds } from "../inheritance-legal-share";
import { inheritanceFilingMonths } from "../inheritance-gift-filing-era";
import type {
  CalculationStep,
  EstateItem,
  InheritanceDeductionInput,
  InheritanceDeductionResult,
} from "../types/inheritance-gift.types";
import type {
  LumpSumComparisonDetail,
  SpouseDeductionDetail,
  CohabitDeductionDetail,
} from "../types/inheritance-deduction-detail.types";
import {
  calcFamilyBusinessDeductionDirect,
  familyBusinessDirectYears,
  calcFamilyBusinessDeductionLegacy,
  calcFamilyBusinessDeductionPhase2,
  resolveFamilyBusinessRequirements,
  resolveFamilyBusinessHeirId,
} from "./family-business";
import {
  calcPersonalDeductions,
} from "./personal-deduction-calc";
import {
  cohabitLandValue,
  formatCohabitPeriod,
  applyAncillaryLandLimit,
  isCohabitDeductionApplicableHouse,
  judgeCohabitHeir,
  judgeCohabitHeirShares,
  resolveCohabitShareSource,
} from "./inheritance-cohabit-helpers";

// G5·G3·G4 헬퍼 re-export (800줄 정책 — inheritance-cohabit-helpers.ts 분리)
export {
  isCohabitDeductionEligibleRelation,
  calcCohabitYears,
  applyAncillaryLandLimit,
} from "./inheritance-cohabit-helpers";


// 영농 관련 함수 re-export (분리된 모듈 — 외부 import 경로 무변경)
export {
  evaluateFarmingEligibility,
  evaluateFarmingEligibilityForHeir,
  evaluateFarmingForDeduction,
  deriveQualifiedHeirIds,
  resolveEffectiveQualifiedHeirIds,
  calcFarmingDeduction,
  isHeirIncomeTestExempt,
  farmingFraudExclusionApplies,
} from "./inheritance-farming-deduction";

// ============================================================
// §24 종합한도 — 800줄 정책으로 inheritance-deduction-limit.ts 분리 (re-export 보존)
// ============================================================

export {
  applyDeductionLimit,
  SECTION24_GIFT_DEDUCTION_THRESHOLD,
  computePriorGiftDeductionForLimit,
} from "./inheritance-deduction-limit";
import { applyDeductionLimit } from "./inheritance-deduction-limit";

// ============================================================
// 통합 공제 계산 (7종 + §24 한도)
// ============================================================

// 분리된 영농 함수들을 내부에서 사용하기 위한 import
import {
  calcFarmingDeduction as _calcFarmingDeduction,
} from "./inheritance-farming-deduction";
// §23 재해손실공제 (상속세 — §54 증여세 disasterLossDeduction과 별개)
import { calcCasualtyLossDeduction } from "./casualty-loss-deduction";

// ─── 개별 공제 계산기 — inheritance-deduction-items.ts로 분리 (800줄 정책, 재export 호환) ───
//     방향은 한쪽뿐이다: 이 파일(오케스트레이터)이 그것들을 **쓰고**, 그쪽은 여기를 참조하지 않는다.
export {
  calcBasicDeduction,
  calcSpouseDeduction,
  calcFinancialDeduction,
  calcCohabitationDeduction,
} from "./inheritance-deduction-items";
import {
  LUMP_SUM_DEDUCTION,
  SPOUSE_MAX,
  cohabitRateAndCap,
  calcBasicDeduction,
  calcSpouseDeduction,
  calcFinancialDeduction,
  calcCohabitationDeduction,
} from "./inheritance-deduction-items";

/**
 * 상속공제 전체 계산
 *
 * E6: lumpSumComparisonDetail 조립 + financial/cohabit/limit detail을 result에 주입 + rawTotalDeduction 노출.
 *
 * @param input 공제 입력
 * @param taxableEstateValue 상속세 과세가액 (배우자 법정상속분·§24 한도 계산에 사용)
 * @param priorGiftToHeirTotal 상속인에 대한 사전증여재산가액 합계 (§24 한도)
 */
export function calcInheritanceDeductions(
  input: InheritanceDeductionInput,
  taxableEstateValue: number,
  priorGiftToHeirTotal: number,
  limitParams?: {
    totalPriorGiftAmount?: number;
    priorGiftDeductionTotal?: number;
    legateeAmountNonHeir?: number;
    heirWaiverAmount?: number;
    disasterLossDeduction?: number;
  },
  familyBusinessAux?: {
    /** §18의2② 중견기업 200% 판정 결과 — 가업상속인마다 1건(family-business-200pct-guard.ts) */
    mediumGuards?: FamilyBusinessMediumGuard[];
    /** EstateItem.familyBusinessCategory 자동 합산용. 동거주택공제(§23의2) 지분(heirAllocations)도 여기서 읽는다. */
    estateItems?: EstateItem[];
  },
): InheritanceDeductionResult {
  // 인적공제(미성년자·연로자·장애인)는 상속개시일 현재 나이 기준 (상증법 §20).
  // deathDate가 제공된 경우 해당 날짜를, 없으면 오늘로 fallback.
  const baseDate = input.deathDate ?? new Date().toISOString().slice(0, 10);

  // ① 기초공제 (§18) — 거주자·비거주자 모두 2억 (§18 "거주자나 비거주자의 사망으로")
  const basicDeduction = calcBasicDeduction();

  // 비거주자 게이트 (C-12) — §18 기초공제만 적용, 나머지 공제는 전부 "거주자의 사망으로" 한정이라 배제.
  //   §19 배우자·§20 인적·§21 일괄(5억)·§22 금융·§23 재해·§23의2 동거주택·§18의2 가업·§18의3 영농.
  const isNonResident = input.decedentType === "non_resident";

  // ② 배우자공제 (Phase D: spouseLegalShareOverride 우선)
  const spouseResult = calcSpouseDeduction(
    input.spouseActualAmount,
    taxableEstateValue,
    input.heirs,
    input.spouseLegalShareOverride,
  );
  const spouseDeduction = isNonResident ? 0 : spouseResult.deduction; // §19 거주자 전용

  // ③ 인적공제 (4종 합산)
  const personalResult = calcPersonalDeductions(
    input.heirs,
    baseDate,
    input.cohabitantDependents,
  );
  const personalDeductionTotal = isNonResident ? 0 : personalResult.total; // §20 거주자 전용

  // ④ 일괄공제 vs 기초+인적 — §21① "큰 금액으로 공제받을 수 있다" 자동 적용.
  //    일괄공제(§21) = max(기초공제§18 + 그 밖의 인적공제§20①, 5억). 배우자공제(§19)는 비교 대상 아님.
  //    합리적 납세자는 항상 큰 금액을 선택하므로 토글 없이 자동 max (2026-05-31 preferLumpSum 토글 제거).
  //    기초+인적이 5억을 초과(인적공제 다수)하는 경우만 항목별이 자동 선택됨.
  const itemizedTotal = basicDeduction + personalDeductionTotal;
  // §21② 배우자가 단독으로 상속받는 경우 → 일괄공제 배제, 기초+인적공제만 적용.
  //    상속인이 배우자 1인(다른 순위 상속인·공동상속인 부존재)인 경우.
  //    상속포기자(직계비속·직계존속 isHeir===false)는 상속인에 포함한다 — 상증법 §2 4호
  //    「상속을 포기한 사람을 포함」 · 재삼46014-2305(1997.9.29.) 「상속포기·유증 등으로 배우자가
  //    단독으로 상속받은 경우는 일괄공제 적용」. 포기로 배우자 혼자 받아도 일괄공제 배제 안 함.
  //    주 근거는 §2 4호 법문이다. 2305 회신 본문은 기준을 「민법 §1003 단독상속인」으로 두는데,
  //    대법원 2023.3.23. 2020그42 전원합의체(자녀 전원 포기 → 배우자 단독상속인) 이후의 해석례는
  //    찾지 못했다 — 확인 필요.
  //    수유자·법인·비상속인 "기타"·앞 순위가 있는 뒤 순위 친족(배우자가 있을 때 형제자매 등)은 상속인이 아니므로
  //    빼고 판정한다(statutoryHeirIds 단일 진실 — 대습상속인·상속포기자 포함).
  const statutoryIds = statutoryHeirIds(input.heirs);
  const realHeirs = input.heirs.filter((h) => statutoryIds.has(h.id));
  const isSpouseSoleHeir =
    realHeirs.length > 0 && realHeirs.every((h) => h.relation === "spouse");
  // §21① 단서: 정기신고(§67)·기한후신고(국기법 §45의3) 모두 없는 완전 무신고 시 일괄공제 5억 고정.
  //   (기초+인적이 5억을 초과해도 5억만. 2020.1.1. 이후 기한후신고는 단서 미해당 → 본문 max 유지,
  //   그 전 기한후신고는 당시 단서가 §67 신고만 적어 5억 고정 — LUMP_SUM_LATE_FILING_MAX_FROM.)
  //   우선순위 §21②(배우자단독) > §21①단서 > 본문 max. KoreanLaw mst 276123 §21①.
  const isUnfiled = input.isUnfiled === true;
  const lateFiledBefore2020 = input.lateFiledBefore2020 === true;
  const chosenMethod: "lump_sum" | "itemized" = isNonResident
    ? "itemized" // C-12: 비거주자는 §21 일괄공제(5억) 배제 → 기초공제(§18)만 (personalTotal=0이라 itemized=2억)
    : isSpouseSoleHeir
    ? "itemized" // §21② 최우선 — 일괄공제(단서 5억 포함) 배제
    : isUnfiled || lateFiledBefore2020
      ? "lump_sum" // §21① 단서 — 5억 고정
      : LUMP_SUM_DEDUCTION >= itemizedTotal
        ? "lump_sum" // 본문 max
        : "itemized";
  const lumpSumForcedByUnfiled = !isSpouseSoleHeir && isUnfiled;
  const forcedByPre2020LateFiling = !isSpouseSoleHeir && !isUnfiled && lateFiledBefore2020;
  const chosenBasicPersonal =
    chosenMethod === "lump_sum" ? LUMP_SUM_DEDUCTION : itemizedTotal;

  // E6: lumpSumComparisonDetail 조립
  const lumpSumComparisonDetail: LumpSumComparisonDetail = {
    basicDeduction,
    personalDeductionTotal,
    itemizedSubtotal: itemizedTotal,
    lumpSumAmount: LUMP_SUM_DEDUCTION,
    selectedAmount: chosenBasicPersonal,
    selectedMethod: chosenMethod,
    spouseSoleHeirExclusion: isSpouseSoleHeir,
    forcedByUnfiled: lumpSumForcedByUnfiled,
    forcedByPre2020LateFiling,
  };

  // ⑤ 금융재산공제
  const financialResult = calcFinancialDeduction(input.netFinancialAssets ?? 0);
  const financialDeduction = isNonResident ? 0 : financialResult.deduction; // §22 거주자 전용

  // ⑥ 동거주택공제 (Phase E: 직접 입력 모드)

  // G4: §23의2① 주택부수토지 면적한도 차감 — 다섯 칸을 모두 입력했을 때만(일부만이면 ⑧·⑫가 막는다).
  //   초과분은 주택 평가액 중 토지 몫(토지·건물 기준시가 비율)에서 뺀다.
  const landStd = input.ancillaryLandStdPrice;
  const buildingStd = input.ancillaryBuildingStdPrice;
  const housePrice = input.cohabitHouseStdPrice ?? 0;
  const ancillaryLimitResult = applyAncillaryLandLimit(
    input.buildingFootprintArea,
    input.ancillaryLandArea,
    input.ancillaryLandRegion,
    housePrice,
    landStd !== undefined && buildingStd !== undefined ? cohabitLandValue(housePrice, landStd, buildingStd) : undefined,
    baseDate, // §154⑦ 배율 시행일
  );
  // G4 차감 후 실질 공시가격 (directAmount 모드는 사용자가 이미 반영한 금액이므로 적용 안 함)
  const adjustedCohabitHouseStdPrice = ancillaryLimitResult.adjustedHousePrice;
  // G4 사용 여부: 다섯 칸 전부 입력 시에만 number(0 포함), 미입력 시 undefined
  // 0 = 한도 이내(차감 없음), >0 = 초과 차감액, undefined = G4 미사용
  const g4Used =
    input.ancillaryLandArea !== undefined &&
    input.buildingFootprintArea !== undefined &&
    input.ancillaryLandRegion !== undefined &&
    landStd !== undefined &&
    buildingStd !== undefined;
  const ancillaryLandLimitReduction = g4Used
    ? ancillaryLimitResult.limitReductionAmount
    : undefined;

  let cohabitDeductionDetail: CohabitDeductionDetail;
  let cohabitResult: { deduction: number; breakdown: CalculationStep[] };
  // §23의2 자산유형 미적용 게이트 — 1+1 입주권·분양권 (조심 2021중6665 / §23의2① 주택 문언).
  // ★엔진 단일 게이트: general·directAmount 양 경로 진입 직전 차단 (lib/calc 사각지대 회피).
  const cohabitGate = isCohabitDeductionApplicableHouse(input.cohabitHouseRightType);
  // 직접 입력 모드 10년 게이트(상속인 순서 무관): 상속인마다 요건 판정 → 요건 충족자 0명 ∧
  //   10년 미달 동거 선언 상속인 ≥1명이면 직접 입력 공제도 0. 동거 선언 상속인이 없으면 직접 입력값 그대로.
  //   판정·echo는 동거를 선언한 상속인만 — 미선언 상속인은 요건 충족도 10년 미달도 될 수 없어 게이트에 영향이 없고,
  //   echo하면 결과 카드에 「동거 미선언」 행만 늘어난다(직접 입력은 요건 판정 생략 모드).
  const directAmount = input.cohabitDirectAmount ?? 0;
  const isDirectMode = directAmount > 0;
  const directJudgments = isDirectMode
    ? input.heirs
        .filter((h) => h.isCohabitant === true)
        .map((h) => judgeCohabitHeir(h.id, h, 0, baseDate, statutoryIds))
    : [];
  const directTenYearFailed =
    !directJudgments.some((j) => j.qualified) &&
    directJudgments.some((j) => j.failReason === "under_ten_years");
  if (!cohabitGate.applicable) {
    cohabitResult = {
      deduction: 0,
      breakdown: [
        {
          label: `동거주택공제 미적용 — ${cohabitGate.reason}`,
          amount: 0,
          lawRef: INH.COHABIT_DEDUCTION,
        },
      ],
    };
    cohabitDeductionDetail = {
      housingValue: adjustedCohabitHouseStdPrice,
      securedDebt: 0,
      base: 0,
      rate: 0,
      rawDeduction: 0,
      cap: 0,
      cappedDeduction: 0,
      isExcluded: true,
      exclusionReason: input.cohabitHouseRightType as
        | "one_plus_one_right"
        | "sale_right",
    };
  } else if (isDirectMode && directTenYearFailed) {
    // §23의2①1호 동거 10년 미충족(미성년 기간 제외) — 요건 충족 상속인이 없어 직접 입력 공제도 0
    const failed = directJudgments.find((j) => j.failReason === "under_ten_years")!;
    cohabitResult = {
      deduction: 0,
      breakdown: [
        {
          label: `동거주택공제 미적용 — 동거기간 ${formatCohabitPeriod(failed.cohabitYears!.effectiveYears, failed.cohabitYears!.effectiveMonths)} < 10년 (§23의2①1호, 미성년 기간 제외)`,
          amount: 0,
          lawRef: INH.COHABIT_DEDUCTION,
        },
      ],
    };
    cohabitDeductionDetail = {
      isDirectInput: true,
      housingValue: directAmount,
      securedDebt: 0,
      base: 0,
      rate: 0,
      rawDeduction: 0,
      cap: 0,
      cappedDeduction: 0,
      heirJudgments: directJudgments,
      isExcluded: true,
      exclusionReason: "under_ten_years",
    };
  } else if (isDirectMode) {
    // directAmount 모드: 사용자가 율·차감 적용한 최종액 입력 → rate 미적용, 상속개시일 기준 한도만 적용.
    // G4: directAmount는 사용자가 이미 면적한도를 반영한 금액으로 간주 — 추가 차감 없음.
    const { cap } = cohabitRateAndCap(baseDate);
    const capped = Math.min(directAmount, cap);
    cohabitResult = {
      deduction: capped,
      breakdown: [
        {
          label: `동거주택공제 (직접 입력, 한도 ${cap / 100_000_000}억)`,
          amount: capped,
          lawRef: INH.COHABIT_DEDUCTION,
        },
      ],
    };
    // directAmount 모드: 내부 산식은 단순 — housingValue=directAmount, securedDebt=0, base=directAmount, rate=1.0
    cohabitDeductionDetail = {
      isDirectInput: true,
      housingValue: directAmount,
      securedDebt: 0,
      base: directAmount,
      rate: 1.0,
      rawDeduction: directAmount,
      cap,
      cappedDeduction: capped,
      ...(directJudgments.length > 0 ? { heirJudgments: directJudgments } : {}),
      // directAmount 모드에서는 G4 차감이 이미 사용자 입력에 포함된 것으로 간주
    };
  } else {
    // §23의2① 담보채무(저당) 차감 — buildInput이 deriveCohabitHouseStdPrice로 cohabitSecuredDebt 주입.
    // G4 차감 후 adjustedCohabitHouseStdPrice 사용 (미입력 시 원가 그대로). 지분은 G4 차감 뒤 가액에 곱한다.
    // 지분: 동거주택 heirAllocations 금액 비율 — 「공제요건을 충족하는 상속인의 지분 상당액」(재산세과-97).
    const src = resolveCohabitShareSource(familyBusinessAux?.estateItems, input);
    if (src.status === "not_claimed") {
      const cohabitFull = calcCohabitationDeduction(
        adjustedCohabitHouseStdPrice,
        input.cohabitSecuredDebt ?? 0,
        baseDate,
        undefined,
        ancillaryLandLimitReduction,
      );
      cohabitResult = { deduction: cohabitFull.deduction, breakdown: cohabitFull.breakdown };
      cohabitDeductionDetail = cohabitFull.detail;
    } else if (src.status !== "ok") {
      // 지분 미입력(동거주택 미지정·복수 지정·협의분할 없음) — 자동 안분 없이 0. ⑧·⑫가 같은 술어로 차단.
      cohabitResult = {
        deduction: 0,
        breakdown: [
          {
            label: "동거주택공제 미적용 — 동거주택 상속인별 지분(협의분할) 미입력",
            amount: 0,
            lawRef: INH.COHABIT_DEDUCTION,
          },
        ],
      };
      cohabitDeductionDetail = {
        housingValue: adjustedCohabitHouseStdPrice,
        securedDebt: 0,
        base: 0,
        rate: 0,
        rawDeduction: 0,
        cap: 0,
        cappedDeduction: 0,
        isExcluded: true,
        exclusionReason: "share_missing",
        ancillaryLandLimitReduction,
      };
    } else {
      const j = judgeCohabitHeirShares(src.house.heirAllocations!, input.heirs, baseDate);
      if (j.qualifiedAllocationTotal === 0) {
        cohabitResult = {
          deduction: 0,
          breakdown: [
            {
              label: "동거주택공제 미적용 — 공제요건을 충족하는 상속인의 동거주택 지분 없음",
              amount: 0,
              lawRef: INH.COHABIT_DEDUCTION,
            },
          ],
        };
        cohabitDeductionDetail = {
          housingValue: adjustedCohabitHouseStdPrice,
          securedDebt: 0,
          base: 0,
          rate: 0,
          rawDeduction: 0,
          cap: 0,
          cappedDeduction: 0,
          heirJudgments: j.heirJudgments,
          qualifiedAllocationTotal: 0,
          allocationTotal: j.allocationTotal,
          isExcluded: true,
          exclusionReason: "no_qualified_share",
          ancillaryLandLimitReduction,
        };
      } else {
        const cohabitFull = calcCohabitationDeduction(
          adjustedCohabitHouseStdPrice,
          input.cohabitSecuredDebt ?? 0,
          baseDate,
          undefined,
          ancillaryLandLimitReduction,
          { qualified: j.qualifiedAllocationTotal, total: j.allocationTotal },
        );
        cohabitResult = { deduction: cohabitFull.deduction, breakdown: cohabitFull.breakdown };
        cohabitDeductionDetail = { ...cohabitFull.detail, heirJudgments: j.heirJudgments };
      }
    }
  }
  const cohabitationDeduction = isNonResident ? 0 : cohabitResult.deduction; // §23의2 거주자 전용

  // ⑦ 영농공제 (§18의3 + 시행령 §16, 2026-05-21 정밀화 + v4.1.1 D8 residence echo)
  const farmingResult = _calcFarmingDeduction(
    input.farmingAssetValue ?? 0,
    input.farming,
    familyBusinessAux?.estateItems,
    input.deathDate,
    input.heirs,
  );
  const farmingDeduction = isNonResident ? 0 : farmingResult.deduction; // §18의3 거주자 전용
  const farmingDetail = farmingResult.detail;

  // ⑧ 가업상속공제 (§18의2 + 상증령 §15, 2026-05-21 정밀화)
  //    분기 우선순위: Phase E directAmount > Phase B familyBusiness 객체 > legacy familyBusinessValue+Years
  const filingMonths = inheritanceFilingMonths({ decedentType: input.decedentType, foreignAddressHeir: input.foreignAddressHeir });
  const bizPhaseResult = (() => {
    if (input.familyBusinessDirectAmount !== undefined && input.familyBusinessDirectAmount > 0) {
      return calcFamilyBusinessDeductionDirect(
        input.familyBusinessDirectAmount,
        INH.FAMILY_BUSINESS_DEDUCTION,
        familyBusinessDirectYears(input),
        input.deathDate,
      );
    }
    if (input.familyBusiness) {
      // 요건 자동판정(Phase 1): 가업상속인 birthDate를 heirs[heirId]에서 도출(없으면 familyBusiness.heirBirthDate).
      //   heirs·baseDate(상속개시일) 모두 스코프 내 → 스레딩 불필요. (eligibility-autoderive.engine.design.md)
      //   H-3 fix: heirId가 undefined일 때 자연인 1명이면 자동선택 fallback (resolveFamilyBusinessHeirId).
      //   UI display fallback(FamilyBusinessHeirSelector effectiveHeirId)과 동일 규칙 — 3중 패턴.
      const resolvedHeirId = resolveFamilyBusinessHeirId(
        input.heirs,
        input.familyBusiness.heirId,
      );
      const heirBirthDate =
        input.heirs.find((h) => h.id === resolvedHeirId)?.birthDate ??
        input.familyBusiness.heirBirthDate;
      const resolved = resolveFamilyBusinessRequirements(
        // C-13: 비거주자 요건(§18의2①)을 eligibility에 전달 (resolvedInput이 ...input spread)
        {
          ...input.familyBusiness,
          decedentType: input.decedentType,
          heirIsStatutory: resolvedHeirId === undefined ? undefined : statutoryIds.has(resolvedHeirId),
        },
        heirBirthDate,
        baseDate,
        filingMonths,
      );
      return calcFamilyBusinessDeductionPhase2({
        input: resolved.resolvedInput,
        estateItems: familyBusinessAux?.estateItems,
        familyBusinessValueOverride: input.familyBusinessValue,
        heirs: input.heirs,
        mediumGuards: familyBusinessAux?.mediumGuards,
        lawRef: INH.FAMILY_BUSINESS_DEDUCTION,
        resolvedMeta: {
          filingDeadline: resolved.filingDeadline,
          source: resolved.source,
          ...(resolved.ceoHalfDependsOnUnit ? { ceoHalfDependsOnUnit: true } : {}),
          ...(resolved.ceoFiveYearsDependsOnMethod ? { ceoFiveYearsDependsOnMethod: true } : {}),
        },
      });
    }
    return calcFamilyBusinessDeductionLegacy(
      input.familyBusinessValue ?? 0,
      input.familyBusinessYears,
      INH.FAMILY_BUSINESS_DEDUCTION,
      input.deathDate, // 개정연혁 한도 (계획서 §5-6) — 미입력 시 현행본
    );
  })();
  const familyBusinessDeduction = isNonResident ? 0 : bizPhaseResult.deduction; // §18의2 거주자 전용 (C-13)
  const familyBusinessDetail = bizPhaseResult.detail;
  const bizResult = { deduction: familyBusinessDeduction, breakdown: bizPhaseResult.detail.breakdown };

  // §23 재해손실공제 (상속공제 7종 중 하나 — §23의2 동거주택 앞, 조문 순서)
  const casualtyResult = calcCasualtyLossDeduction(input.casualtyLoss, baseDate, filingMonths);
  const casualtyLossDeduction = isNonResident ? 0 : casualtyResult.deduction; // §23 거주자 전용

  // 배우자 + 기초/일괄 + 나머지 합계
  const rawTotal =
    spouseDeduction +
    chosenBasicPersonal +
    financialDeduction +
    casualtyLossDeduction +
    cohabitationDeduction +
    farmingDeduction +
    familyBusinessDeduction;

  // §24 종합한도 적용 — Phase D 분자 보정 (limitParams) 우선
  const limitResult = applyDeductionLimit(
    rawTotal,
    taxableEstateValue,
    priorGiftToHeirTotal,
    limitParams,
    input.deathDate, // §24 단서(과세가액 5억원)는 2016.1.1. 이후 개시분
  );
  const { limitedDeduction, ceiling, wasCapped, ceilingDetail } = limitResult;

  // breakdown 구성 — 비거주자는 §18 기초공제만 (거주자 전용 공제 전부 배제)
  const breakdown: CalculationStep[] = [
    ...(isNonResident
      ? [
          { label: `기초공제 (${INH.BASIC_DEDUCTION})`, amount: basicDeduction, lawRef: INH.BASIC_DEDUCTION },
          { label: "비거주자 — 배우자·인적·일괄·금융재산·재해·동거주택·가업·영농 공제 배제 (전부 §18 외 거주자 전용)", amount: 0, lawRef: INH.BASIC_DEDUCTION },
        ]
      : [
          ...(chosenMethod === "lump_sum"
            ? [{ label: lumpSumForcedByUnfiled ? `일괄공제 — 무신고 5억 고정 (${INH.LUMP_SUM} 단서)` : forcedByPre2020LateFiling ? `일괄공제 — 2020.1.1. 전 기한후신고 5억 고정 (${INH.LUMP_SUM} 단서)` : `일괄공제 (${INH.LUMP_SUM})`, amount: LUMP_SUM_DEDUCTION, lawRef: INH.LUMP_SUM }]
            : [
                { label: `기초공제 (${INH.BASIC_DEDUCTION})`, amount: basicDeduction, lawRef: INH.BASIC_DEDUCTION },
                ...personalResult.breakdown.slice(0, -1), // 합계 행 제외
              ]),
          ...spouseResult.breakdown,
          ...financialResult.breakdown,
          ...(casualtyLossDeduction > 0
            ? [{ label: `재해손실공제 (${INH.DISASTER_DEDUCTION})`, amount: casualtyLossDeduction, lawRef: INH.DISASTER_DEDUCTION }]
            : []),
          ...cohabitResult.breakdown,
          ...farmingResult.breakdown,
          ...bizResult.breakdown,
        ]),
    { label: "공제 소계", amount: rawTotal },
    {
      // 라벨 항목 = 실제 차감액(ceilingDetail) — 0인 호는 생략. 사전증여는 증여재산공제 등 차감 후·§24 단서(5억 이하 미차감) 반영값.
      label: `§24 종합한도 (${[
        `과세가액 ${taxableEstateValue.toLocaleString("ko-KR")}`,
        ...(ceilingDetail.legateeAmountNonHeir > 0 ? [`상속인 외 유증 ${ceilingDetail.legateeAmountNonHeir.toLocaleString("ko-KR")}`] : []),
        ...(ceilingDetail.heirWaiverAmount > 0 ? [`상속포기로 후순위가 받은 재산 ${ceilingDetail.heirWaiverAmount.toLocaleString("ko-KR")}`] : []),
        ...(ceilingDetail.netPriorGiftDeducted > 0 ? [`사전증여(증여재산공제 등 차감 후) ${ceilingDetail.netPriorGiftDeducted.toLocaleString("ko-KR")}`] : []),
      ].join(" - ")})`,
      amount: ceiling,
      lawRef: INH.DEDUCTION_LIMIT,
    },
    ...(wasCapped
      ? [{ label: "한도 초과 — 종합한도 적용", amount: limitedDeduction, lawRef: INH.DEDUCTION_LIMIT }]
      : []),
    { label: "최종 상속공제액", amount: limitedDeduction },
  ];

  // E6: spouseDeductionDetail 기본 조립 (legalShareTable·actualAmountTable은 orchestrator patch)
  const spouseDeductionDetail: SpouseDeductionDetail = {
    legalShareTable: undefined, // orchestrator(Phase D)가 채움
    actualAmountTable: undefined, // orchestrator가 estateItems/debtItems 집계 후 채움
    capAmount: SPOUSE_MAX,
    legalShareCapped: spouseResult.legalShareCapped,
    actualAmountCapped: spouseResult.actualAmountCapped,
    baseBeforeFloor: spouseResult.baseBeforeFloor,
    floorApplied: spouseResult.floorApplied,
    deduction: spouseDeduction,
  };

  return {
    basicDeduction:
      chosenMethod === "itemized" ? basicDeduction : 0,
    spouseDeduction,
    personalDeductionTotal:
      chosenMethod === "itemized" ? personalDeductionTotal : 0,
    lumpSumDeduction: chosenMethod === "lump_sum" ? LUMP_SUM_DEDUCTION : 0,
    financialDeduction,
    casualtyLossDeduction,
    casualtyLossDeductionDetail: casualtyResult.detail,
    cohabitationDeduction,
    farmingDeduction,
    farmingDetail,
    familyBusinessDeduction,
    familyBusinessDetail,
    totalDeduction: limitedDeduction,
    chosenMethod,
    lumpSumExcludedBySpouseSoleHeir: isSpouseSoleHeir,
    lumpSumForcedByUnfiled,
    breakdown,
    appliedLaws: [
      INH.BASIC_DEDUCTION,
      INH.SPOUSE_DEDUCTION,
      INH.PERSONAL_DEDUCTION,
      INH.LUMP_SUM,
      INH.FINANCIAL_DEDUCTION,
      ...(casualtyLossDeduction > 0 ? [INH.DISASTER_DEDUCTION] : []),
      INH.COHABIT_DEDUCTION,
      INH.FARMING_DEDUCTION,
      INH.FAMILY_BUSINESS_DEDUCTION,
      INH.DEDUCTION_LIMIT,
    ],
    // E6 detail 노출
    lumpSumComparisonDetail,
    spouseDeductionDetail,
    financialDeductionDetail: financialResult.detail,
    cohabitDeductionDetail,
    deductionLimitDetail: ceilingDetail,
    rawTotalDeduction: rawTotal,
    // G7 — §20 인적공제 4종 분해 echo (결과 화면 펼침용)
    personalDeductionDetail: personalResult.detail,
  };
}
