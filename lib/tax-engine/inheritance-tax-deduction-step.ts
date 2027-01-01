/**
 * 상속세 — **STEP 6**: 상속공제(§18~§24) + 종합한도(§24).
 *
 * `inheritance-tax.ts`의 `calcInheritanceTax`에서 분리했다(800줄 정책).
 * **입력 5개·출력 2개**로 이음매가 좁고, 호출부가 구조분해로 받으므로 하류 참조가 바뀌지 않는다.
 *
 * ⚠️ `allBreakdown`·`allLaws`·`allWarnings`는 호출부 컬렉션을 그대로 받아 push/add한다.
 */
import { cohabitHeirDisplayName } from "./deductions/inheritance-cohabit-helpers";
import { formatCohabitPeriod } from "./deductions/inheritance-cohabit-helpers";
import { cohabitNotices } from "./deductions/cohabit-notices";
import type { InheritanceTaxInput, CalculationStep } from "./types/inheritance-gift.types";
import type {
  SpouseLegalShareTable,
  FinancialBreakdownRow,
} from "./types/inheritance-deduction-detail.types";
import type { TaxBracket } from "./types";
import { INH } from "./legal-codes";
import { isLumpSumFixedByLateFiling } from "./deductions/inheritance-deduction-items";
import {
  calcInheritanceDeductions,
  computePriorGiftDeductionForLimit,
} from "./deductions/inheritance-deductions";
import { sequentialRelationDeductions } from "./deductions/gift-deductions";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { safeMultiplyThenDivide } from "./tax-utils";
import {
  aggregatePriorGiftsForInheritance,
  calcFuneralExpenseDeduction,
} from "./inheritance-gift-common";
import { computeLegalShares } from "./inheritance-legal-share";
import { heirsAsIfNotRenounced } from "./inheritance-legal-share";
import { renunciationNotices } from "./deductions/renunciation-notices";
import { buildPhaseDFinancialRows } from "./inheritance-tax-financial-rows";
import { netOfFinancialRows } from "./inheritance-tax-financial-rows";
import { financialDeductionNotices } from "./deductions/financial-deduction-notices";
import { casualtyLossNotices } from "./deductions/casualty-loss-notices";
import { farmingNotices } from "./deductions/farming-notices";
import { computeFamilyBusinessGuards } from "./deductions/family-business-200pct-guard";
import { familyBusinessNotices } from "./deductions/family-business-notices";
import type { FamilyBusinessMediumGuard } from "./types/inheritance-family-business.types";
import { computeDefaultSpouseActualAmount } from "./deductions/spouse-actual-default";
import { computeSpouseActualBySplit } from "./deductions/spouse-actual-split";
import { spouseReceivableNet } from "./deductions/spouse-actual-split";
import { spouseTypedOverNetNotice } from "./deductions/spouse-actual-split";
import { spouseActualAssumptionNotices } from "./deductions/spouse-actual-split";
import { spouseDefaultDebtNotices } from "./deductions/spouse-actual-split";
import { spouseSplitArgsFrom } from "./deductions/spouse-actual-split";
import { unallocatedCorporateBequestNotice } from "./inheritance-bequest-recipients";
import { computeBequestAmounts } from "./deductions/section24-bequest";
import { resolveSection24Amounts } from "./deductions/section24-bequest";
import { spouseLimitBequestNotice } from "./deductions/section24-bequest";
import { heirWaiverCompositionNotice } from "./deductions/section24-bequest";
import { SPOUSE_MIN } from "./deductions/inheritance-deduction-items";
import { SPOUSE_MAX } from "./deductions/inheritance-deduction-items";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import type { runEstateValuationSteps } from "./inheritance-tax-estate-steps";

export function runInheritanceDeductionStep(
  input: InheritanceTaxInput,
  allBreakdown: CalculationStep[],
  allLaws: Set<string>,
  allWarnings: string[],
  brackets: TaxBracket[],
  preGifts: NonNullable<InheritanceTaxInput["preGiftsWithin10Years"]>,
  /** STEP 1~5 산출물 — 필요한 값만 아래에서 푼다. */
  estate: ReturnType<typeof runEstateValuationSteps>,
) {
  const {
    collateralDebts,
    cutoffFilteredGifts,
    deductedBeforeAggregation,
    exemptAmount,
    grossEstateValue,
    nonFuneralDebts,
    presumedTotal,
    priorGiftAggregated,
    taxableEstateValue,
  } = estate;
  // STEP 6: 상속공제 (§18~§24)
  // ─────────────────────────────────────────────
  // calcInheritanceDeductions가 내부에서 한도를 계산하므로 raw 금액 전달
  const { totalAmount: heirOnlyGifts } = aggregatePriorGiftsForInheritance(
    preGifts,
    input.deathDate,
    true, // 상속인만
  );

  // Phase D §19 — 배우자 법정상속분 분자 자동 계산 (PDF 책 1862 표 산식)
  //   분자 = 총상속(본래+간주+추정) + 상속인 사전증여 (영리법인·legatee 제외)
  //          − 상속외자유증 − (채무 − 장례비) − 비과세
  //   × 배우자 법정지분(1.5/3.5) − 배우자 사전증여 과세표준 = 배우자 법정상속분
  //
  // 옵트인: spouseLegalShareOverride 미입력 + (legateeAmountNonHeir > 0
  //   OR priorGiftDeductionTotal > 0 OR 영리법인 사전증여 존재) 시 자동 발동.
  //   단순 케이스(legacy)는 기존 calcSpouseDeduction 기본 법정상속분 산정 유지.
  // I-1 정밀산식 단일화 (인터뷰 2026-05-31) — 배우자 상속인 + spouseLegalShareOverride 미입력이면
  //   항상 정밀 법정상속분 산정. (기존 legatee>0·증여공제>0·영리법인 조건부 + calcLegalShareRatios 근사식 폐기)
  // §24 1호 상속인 외 유증액·2호 상속포기로 다음 순위가 받은 재산 — 명시 입력 우선, 미입력 시 협의분할 배분에서
  //   과세가액 상당액으로 도출(강행규정 — 토글로 막지 않음). §19① B도 같은 기준(section24-bequest.ts).
  const bequestAuto = computeBequestAmounts(input, estate);
  const section24 = resolveSection24Amounts(bequestAuto, {
    legatee: input.deductionInput.legateeAmountNonHeir,
    heirWaiver: input.deductionInput.heirWaiverAmount,
  });
  const resolvedLegateeNonHeir = section24.legateeForSpouse;
  if (input.deductionInput.legateeAmountNonHeir === undefined && input.heirs.some((h) => h.relation === "spouse")) {
    const notice = spouseLimitBequestNotice(bequestAuto);
    if (notice) allWarnings.push(notice);
  }
  const corporateNotice = unallocatedCorporateBequestNotice(
    input.heirs,
    input,
    input.deductionInput.legateeAmountNonHeir,
    bequestAuto.nonHeirForSpouse, // 칸 설명(채무·공과금·비과세를 뺀 금액)과 같은 기준 — 장례비는 빼기 전. 4단계 안내도 같은 값
    input.deathDate,
  );
  if (corporateNotice) allWarnings.push(corporateNotice);
  const wantsAutoSpouseLegalShare =
    input.deductionInput.spouseLegalShareOverride === undefined;

  // E7(a): Phase D closure 결과 보관 — 블록 밖 선언으로 patch 가능
  let phaseDLegalShareTable: SpouseLegalShareTable | undefined;
  let computedSpouseLegalShare: number | undefined;
  // §19①1호의 A(상속재산−비과세·공과금·채무)가 0원보다 적은 사건 — A를 0원으로 보는 읽기의 법정상속분(고지용)
  let negativeAmountA: { a: number; shareIfZero: number } | undefined;
  if (wantsAutoSpouseLegalShare) {
    const spouseHeir = input.heirs.find((h) => h.relation === "spouse");
    if (spouseHeir) {
      // 상속인 사전증여 가산가액 (영리법인·legatee 제외) — §13 cutoff 내 분만 합산 (M-1 수정)
      // STEP4.5의 cutoffFilteredGifts와 동일 기준 적용 → STEP4 과세가액 가산분과 정합.
      const heirGiftAmount = (cutoffFilteredGifts ?? []).reduce(
        (s, g) => s + (g.beneficiaryType === "heir" || (g.beneficiaryType === undefined && g.isHeir) ? g.giftAmount : 0),
        0,
      );
      // 배우자 사전증여 과세표준 — §13 cutoff 내 분만 합산 (M-1 수정)
      // giftTaxBase 명시 우선, 미설정 시 (giftAmount − §53 관계공제) 자동 도출.
      // (상속세 모드엔 giftTaxBase 입력 UI 없어 가액 fallback 시 과대 차감되던 버그 차단. 배우자 760m → 160m)
      const spouseGifts = (cutoffFilteredGifts ?? []).filter((g) => g.doneeId === spouseHeir.id);
      // §53의2③ 수증자별 합산 1억 캡 — 증여일 순(다른 호출처와 같은 헬퍼)
      const spouseMbDeductions = marriageBirthDeductionsByDate(
        spouseGifts,
        (g) => g.giftTaxBase === undefined && Boolean(g.doneeRelation),
      );
      // §53 — 과세표준이 없는 건만, 각 사전증여일의 한도로 날짜순 순차 공제
      const derivable = spouseGifts.filter((g) => g.giftTaxBase === undefined && g.doneeRelation);
      const derivedDeductions = sequentialRelationDeductions(
        derivable.map((g) => ({
          giftDate: g.giftDate,
          donorRelation: toGiftDeductionDonorRelation(g.doneeRelation!, false),
          giftAmount: g.giftAmount,
        })),
      );
      const spouseGiftTaxBase = spouseGifts.reduce((s, g, i) => {
        if (g.giftTaxBase !== undefined) return s + g.giftTaxBase;
        if (!g.doneeRelation) return s + g.giftAmount;
        const ded = derivedDeductions[derivable.indexOf(g)];
        // §53의2 (직계존속 혼인·출산) — branch 2(giftTaxBase 미설정)에서만 적용.
        // branch 1(giftTaxBase 명시)은 과세표준에 이미 반영 → 무시(이중차감 금지).
        return s + Math.max(0, g.giftAmount - ded - spouseMbDeductions[i]);
      }, 0);
      // 총상속재산 = grossEstateValue(본래+간주) + presumedTotal
      // 상속외자유증·재해손실은 deductionInput에서
      const legateeNonHeir = resolvedLegateeNonHeir;
      const numerator =
        (grossEstateValue + presumedTotal) +
        heirGiftAmount -
        legateeNonHeir -
        (deductedBeforeAggregation - 0 /* 장례비 차감 안 함: STEP 3에서 deductedBeforeAggregation은 채무+장례비 합. 분자는 채무만 차감 */) -
        exemptAmount;
      // 장례비를 다시 더해서 채무만 차감한 결과로 보정
      // STEP 3에서 deductedBeforeAggregation = funeralDeduction + nonFuneralDebts
      // 분자는 채무만 차감 (장례비 제외) → numerator + funeralDeduction
      // 그러나 funeralDeduction 변수를 STEP 3에서 closure로 캡처해야 함 → 직접 계산
      let funeralAmount = 0;
      if (input.debtItems && input.debtItems.length > 0) {
        let meal = 0, bongan = 0;
        for (const di of input.debtItems) {
          if (di.category === "funeral") {
            if (di.isBongan) bongan += di.amount;
            else meal += di.amount;
          }
        }
        funeralAmount = calcFuneralExpenseDeduction(meal, bongan, input.deathDate).deduction;
      } else {
        // legacy/simple fallback — funeralBonganExpense 우선, 없으면 boolean 호환
        const fd =
          input.funeralBonganExpense !== undefined
            ? calcFuneralExpenseDeduction(input.funeralExpense, input.funeralBonganExpense, input.deathDate)
            : calcFuneralExpenseDeduction(input.funeralExpense, input.funeralIncludesBongan, input.deathDate);
        funeralAmount = fd.deduction;
      }
      // 정확 분자: + 장례비 (deductedBeforeAggregation에서 장례비 분 환산)
      const numeratorCorrected = numerator + funeralAmount;

      // I-2 배우자 법정지분 비율 (민법 §1009) — computeLegalShares 재사용(dual-truth 해소).
      //   직접 카운트(childCount/coheirCount) 폐지 → 대습상속(§1001) 피대습 슬롯도 분모에 자동 산입.
      //   수유자·법인 제외는 computeLegalShares가 동일 적용. 상속포기자(직계비속·직계존속 isHeir===false)는
      //   §19①1호 D 「그 사람이 포기하지 아니한 경우의 배우자 법정상속분」이라 상속인으로 되돌려 센다.
      //   비대습 케이스 결과 불변: 자녀2 → 3/7 = 1.5/3.5 동일.
      const legalForSpouse = computeLegalShares(heirsAsIfNotRenounced(input.heirs));
      const spouseShareEntry = legalForSpouse.shares.find(
        (s) => s.heirId === spouseHeir.id,
      );
      const sNum = spouseShareEntry?.numerator ?? 0;
      const spouseRatio = spouseShareEntry ? sNum / legalForSpouse.denominator : 0;
      // 정수 분자·분모 연산 (float 비율 곱셈은 무한소수에서 1원 오차 — distributeByLegalShares 패턴)
      const spouseLegalShareRaw = safeMultiplyThenDivide(numeratorCorrected, sNum, legalForSpouse.denominator);
      computedSpouseLegalShare = Math.max(0, spouseLegalShareRaw - spouseGiftTaxBase);
      const amountA = numeratorCorrected - heirGiftAmount + legateeNonHeir;
      if (amountA < 0 && heirGiftAmount > 0) {
        const rest = Math.max(0, heirGiftAmount - legateeNonHeir);
        negativeAmountA = {
          a: amountA,
          shareIfZero: Math.max(0, safeMultiplyThenDivide(rest, sNum, legalForSpouse.denominator) - spouseGiftTaxBase),
        };
      }

      allBreakdown.push({
        label: "§19 배우자 법정상속분 자동 산정",
        amount: computedSpouseLegalShare,
        lawRef: INH.SPOUSE_DEDUCTION,
        note: `분자 ${numeratorCorrected.toLocaleString("ko-KR")} × ${spouseRatio.toFixed(4)} − 배우자 사전증여 과세표준 ${spouseGiftTaxBase.toLocaleString("ko-KR")}`,
      });

      // E7(a): Phase D closure 값으로 legalShareTable 조립 (7행)
      // 교재 §19①1호 분자 산식: (A−B+C) × D − E = 배우자 법정상속분
      phaseDLegalShareTable = {
        grossPlusPresumed: grossEstateValue + presumedTotal,
        heirPriorGiftAdded: heirGiftAmount,
        legateeNonHeirDeducted: legateeNonHeir,
        debtDeducted: nonFuneralDebts,    // 채무만 (장례비 제외)
        exemptDeducted: exemptAmount,
        numerator: numeratorCorrected,
        spouseRatio,
        spouseLegalShareRaw,
        spouseGiftTaxBaseDeducted: spouseGiftTaxBase,
        legalShare: computedSpouseLegalShare,
      } satisfies SpouseLegalShareTable;
    }
  }

  // E7(b): 배우자 실제 상속액 — 비워 두면 여기서 정한다(집행기준 19-17-1: 추정상속재산·사전증여 제외).
  //   나눈 것이 있으면 나눈 대로 + 나누지 않은 몫은 법정상속분, 하나도 없으면 전부 법정상속분.
  const typedSpouseActual = input.deductionInput.spouseActualAmount;
  const spouseSplitArgs = spouseSplitArgsFrom(input, estate, resolvedLegateeNonHeir);
  const splitActualAmountTable = computeSpouseActualBySplit(spouseSplitArgs);
  // 나눈 것이 없을 때의 값 — 빈칸이면 계산에 쓰고, 직접 입력이면 안내의 기준(뺀 금액)으로만 쓴다
  const undividedDefault = splitActualAmountTable
    ? undefined
    : computeDefaultSpouseActualAmount({
        heirs: input.heirs,
        estateValue: grossEstateValue,
        legateeNonHeir: resolvedLegateeNonHeir,
        debts: nonFuneralDebts,
        exempt: exemptAmount,
      });
  const defaultActualAmountTable = typedSpouseActual === undefined ? undividedDefault : undefined;
  // 직접 입력한 금액이 자동값과 다르면 자동 산출표는 계산에 쓰지 않은 값이라 싣지 않는다.
  const actualAmountTable =
    typedSpouseActual === undefined || typedSpouseActual === splitActualAmountTable?.actualAmount
      ? splitActualAmountTable
      : undefined;
  // 본 계산(PASS2)과 가업상속공제 200% 판정(PASS1)이 같은 값을 쓴다.
  const deductionInput = {
    ...input.deductionInput,
    foreignAddressHeir: input.foreignAddressHeir, // §67④ — §23·가업 임원 취임의 신고기한(200% 판정 PASS1도 같은 기한)
    lateFiledBefore2020: // §21① 단서 — 2020.1.1. 전 기한후신고
      input.filingPenalty?.filingStatus === "late" &&
      isLumpSumFixedByLateFiling(input.filingPenalty.actualFilingDate),
    spouseActualAmount:
      typedSpouseActual ?? (splitActualAmountTable ?? defaultActualAmountTable)?.actualAmount,
  };

  // E7(c): §22 금융재산 분해 rows[] 집계 — inheritance-tax-financial-rows.ts로 분리 (800줄).
  // 공제 base(suggestNetFinancialAssets)와 정합: Σ적격금융 − 금융채무 − 담보 금융저당. §22② 최대주주 제외.
  const phaseDFinancialRows: FinancialBreakdownRow[] = buildPhaseDFinancialRows(
    input.estateItems,
    input.debtItems,
    collateralDebts,
    input.deathDate,
  );

  // override가 명시되어 있으면 그대로, 없으면 자동 계산값 사용
  const resolvedSpouseLegalShareOverride =
    input.deductionInput.spouseLegalShareOverride ?? computedSpouseLegalShare;
  // 조특법 §30의5⑨ 후단(가업승계 §30의6⑤ 준용): 특례 증여는 §24 3호를 적용할 때 「상속세 과세가액에 가산한
  //   증여재산가액으로 보지 아니한다」 — 가액·공제 모두 §24 3호에서 뺀다(공제 쪽은 computePriorGiftDeductionForLimit).
  //   2006.1.1. 시행본 §30의5⑧·2008.1.1. §30의6③ 준용부터 같은 문언이라 시기 구분 없음. §19 배우자 법정상속분 분자(C)·
  //   과세가액에는 그대로 남는다(⑨ 후단은 §24 3호에만).
  const specialPriorGiftExcluded = (cutoffFilteredGifts ?? []).reduce(
    (s, g) => s + (g.specialTreatmentType !== undefined ? g.giftAmount : 0),
    0,
  );
  // Phase D §24 — 한도 분자 보정 정보 (PASS1·PASS2 공유)
  const deductionLimitParams = {
    totalPriorGiftAmount: priorGiftAggregated - specialPriorGiftExcluded,
    // §24 3호 증여재산공제: 명시 입력 우선(override), 미입력 시 사전증여 내역(§53 관계/giftTaxBase)에서 자동 도출.
    priorGiftDeductionTotal:
      input.deductionInput.priorGiftDeductionTotal ??
      computePriorGiftDeductionForLimit(preGifts, input.deathDate),
    legateeAmountNonHeir: section24.legateeForLimit,
    heirWaiverAmount: section24.heirWaiver, // §24 2호 선순위 상속포기 (H-19)
    disasterLossDeduction: input.deductionInput.disasterLossDeduction ?? 0,
  };

  // ─────────────────────────────────────────────
  // §18의2② 중견기업 200% 판정 — 가업상속공제를 뺀 공제 합계로 상속인별 배부표를 돌려 사람마다 비교한다 (상증령 §15⑥⑦)
  // ─────────────────────────────────────────────
  let mediumGuards: FamilyBusinessMediumGuard[] | undefined;
  const fbInput = input.deductionInput.familyBusiness;
  const anyMedium = [fbInput, ...(fbInput?.additionalFamilyBusinesses ?? [])].some((b) => b?.enterpriseSize === "medium");
  if (anyMedium && input.decedentType !== "non_resident") {
    const withoutFamilyBusiness = calcInheritanceDeductions(
      {
        ...deductionInput,
        deathDate: input.deathDate,
        spouseLegalShareOverride: resolvedSpouseLegalShareOverride,
        familyBusiness: undefined,
        familyBusinessValue: undefined,
        familyBusinessYears: undefined,
        familyBusinessDirectAmount: undefined,
      },
      taxableEstateValue,
      heirOnlyGifts,
      deductionLimitParams,
      { estateItems: input.estateItems },
    );
    mediumGuards = computeFamilyBusinessGuards({
      input,
      estate,
      preGifts,
      brackets,
      totalDeductionWithoutFamilyBusiness: withoutFamilyBusiness.totalDeduction,
    });
  }

  const deductionResult = calcInheritanceDeductions(
    {
      ...deductionInput,
      deathDate: input.deathDate,
      decedentType: input.decedentType, // C-12/C-13: 비거주자 공제 게이트 (§18만)
      spouseLegalShareOverride: resolvedSpouseLegalShareOverride,
    },
    taxableEstateValue,
    heirOnlyGifts,
    deductionLimitParams,
    {
      estateItems: input.estateItems,
      mediumGuards,
    },
  );

  // E7 patch: detail 필드 3종 주입 (result는 calcInheritanceDeductions가 이미 기본 조립; orchestrator가 추가 정보 보강)
  // (a) spouseDeductionDetail — legalShareTable(Phase D) + actualAmountTable(협의분할 집계) 보강
  if (deductionResult.spouseDeductionDetail) {
    deductionResult.spouseDeductionDetail.legalShareTable = phaseDLegalShareTable;
    deductionResult.spouseDeductionDetail.actualAmountTable = actualAmountTable;
    deductionResult.spouseDeductionDetail.defaultActualAmountTable = defaultActualAmountTable;
    if (typedSpouseActual !== undefined) {
      deductionResult.spouseDeductionDetail.typedActualAmount = typedSpouseActual;
    }
    // 자동 산출값을 쓴 때만 그 가정을 알린다 (비거주자·배우자 없음 제외)
    if (deductionResult.spouseDeduction > 0) {
      const net = splitActualAmountTable ? spouseReceivableNet(splitActualAmountTable) : undividedDefault?.base;
      const notices = [
        ...(actualAmountTable
          ? spouseActualAssumptionNotices(actualAmountTable, spouseSplitArgs)
          : spouseDefaultDebtNotices(defaultActualAmountTable?.debtDeducted ?? 0)),
        // 자동 산출값과 같은 입력은 위 가정 안내가 이미 설명한다
        ...(typedSpouseActual !== undefined && !actualAmountTable && net !== undefined
          ? spouseTypedOverNetNotice(typedSpouseActual, net)
          : []),
      ];
      allWarnings.push(...notices.map((n) => `배우자 실제 상속액: ${n}`));
    }
  }
  // (b) financialDeductionDetail — rows[] 주입 (estateItems/debtItems 종류별 집계)
  if (deductionResult.financialDeductionDetail) {
    deductionResult.financialDeductionDetail.rows = phaseDFinancialRows;
    // 재산·채무 카드로 구한 금액과 다르면 직접 입력한 값이다 — 별지5호 ③ ≠ ① − ②의 이유를 화면·PDF가 적는다
    const itemized = netOfFinancialRows(phaseDFinancialRows);
    const typed = input.deductionInput.netFinancialAssets;
    if (typed !== undefined && typed !== itemized) deductionResult.financialDeductionDetail.itemizedNetFinancial = itemized;
  }
  // (c) §24 3호에서 뺀 조특법 특례 증여가액 echo (표시 전용)
  if (deductionResult.deductionLimitDetail && specialPriorGiftExcluded > 0) {
    deductionResult.deductionLimitDetail.specialPriorGiftExcluded = specialPriorGiftExcluded;
  }

  const spouseDetail = deductionResult.spouseDeductionDetail;
  if (negativeAmountA && spouseDetail && deductionResult.spouseDeduction > 0) {
    const ifZero = Math.max(
      SPOUSE_MIN,
      Math.min(spouseDetail.actualAmountCapped, negativeAmountA.shareIfZero, SPOUSE_MAX),
    );
    if (ifZero !== deductionResult.spouseDeduction) {
      const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
      allWarnings.push(
        `배우자 상속공제 한도(확인 필요) — 상속재산가액에서 비과세·공과금·채무를 뺀 금액(${INH.SPOUSE_DEDUCTION}①1호 계산식의 A)이 −${won(-negativeAmountA.a)}으로 0원보다 적은데, 0원으로 바꾸지 않고 상속인 사전증여 가액(C)을 더해 법정상속분을 계산했습니다. 상증령 §17①에는 A를 0원에서 끊는 문언이 없지만, 상증법 §13① 후단(채무 등이 상속재산가액을 초과하는 금액은 없는 것으로 봄)처럼 0원으로 보는지 직접 다룬 해석례는 확인하지 못했습니다. A를 0원으로 계산하면 배우자 상속공제 계산액은 ${won(ifZero)}이고, 이 계산은 ${won(deductionResult.spouseDeduction)}입니다(공제 종합한도 적용 전).`,
      );
    }
  }
  if (input.deductionInput.heirWaiverAmount === undefined) {
    const notice = heirWaiverCompositionNotice(bequestAuto, deductionResult.deductionLimitDetail);
    if (notice) allWarnings.push(notice);
  }

  const totalDeduction = deductionResult.totalDeduction;
  allBreakdown.push(...deductionResult.breakdown);
  for (const law of deductionResult.appliedLaws) allLaws.add(law);

  // §23의2①1호 상속인별 요건 판정 — 요건을 못 갖춘 상속인의 동거주택 지분은 공제에서 제외.
  //   (일반 경로 = 동거주택 분배 행마다, 직접 입력 경로 = 상속인마다 판정한 heirJudgments)
  //   직접 입력 경로는 지분 곱셈이 없으므로 요건 충족자가 없어 공제 전체를 막은 경우에만 경고한다.
  const cohabitDetail = deductionResult.cohabitDeductionDetail;
  const isCohabitDirect = (input.deductionInput.cohabitDirectAmount ?? 0) > 0;
  for (const j of cohabitDetail?.heirJudgments ?? []) {
    const who = cohabitHeirDisplayName(j);
    if (isCohabitDirect) {
      if (cohabitDetail?.exclusionReason === "under_ten_years" && j.failReason === "under_ten_years" && j.cohabitYears) {
        allWarnings.push(
          `동거연수 ${formatCohabitPeriod(j.cohabitYears.effectiveYears, j.cohabitYears.effectiveMonths)}(${who}) — §23의2①1호 10년 요건(미성년 기간 제외) 미충족으로 동거주택 상속공제를 적용하지 않았습니다. 실제 동거기간을 확인하세요.`,
        );
      }
    } else if (j.failReason === "under_ten_years" && j.cohabitYears) {
      allWarnings.push(
        `동거연수 ${formatCohabitPeriod(j.cohabitYears.effectiveYears, j.cohabitYears.effectiveMonths)}(${who}) — §23의2①1호 10년 요건(미성년 기간 제외) 미충족으로 이 상속인의 동거주택 지분은 동거주택 상속공제에서 제외했습니다. 실제 동거기간을 확인하세요.`,
      );
    } else if (j.failReason === "relation" && j.declaredCohabitant) {
      allWarnings.push(
        `${who} — 동거주택 상속공제 대상 상속인(직계비속, 대습상속인이 된 직계비속의 배우자는 2022.1.1. 이후 상속개시분 또는 그 전 상속을 2022.1.1. 이후 결정·경정하는 경우)이 아니어서 이 상속인의 동거주택 지분을 제외했습니다.`,
      );
    }
  }
  allWarnings.push(...cohabitNotices(cohabitDetail, input));
  allWarnings.push(...familyBusinessNotices(deductionResult.familyBusinessDetail, input));
  allWarnings.push(...farmingNotices(deductionResult, input, estate.exemptionDetail?.itemResults));
  allWarnings.push(...renunciationNotices(input.heirs));
  allWarnings.push(
    ...financialDeductionNotices({
      deduction: deductionResult.financialDeduction,
      detail: deductionResult.financialDeductionDetail,
      input,
      exemptionItems: estate.exemptionDetail?.itemResults,
    }),
    ...casualtyLossNotices(deductionResult, input, exemptAmount),
  );
  return { deductionResult, totalDeduction, heirOnlyGifts };
}
