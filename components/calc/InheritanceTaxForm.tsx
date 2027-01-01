"use client";

/**
 * InheritanceTaxForm — 상속세 계산 5단계 마법사 (#26)
 *
 * Step 0: 피상속인 기본 정보 (거주자 여부, 사망일)
 * Step 1: 상속재산 평가 (부동산·금융·주식)
 * Step 2: 비과세·장례비·채무
 * Step 3: 사전증여재산 (§13)
 * Step 4: 상속인 구성 + 공제 입력
 * Step 5: 세액공제 입력 → 결과
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { NavButton, CtaButton, WizardBackNav } from "@/components/calc/shared/WizardNav";
import { StepIndicator, type StepStatus } from "@/components/calc/StepIndicator";
import { ResetButton } from "@/components/calc/shared/ResetButton";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { InheritanceSidebar } from "@/components/calc/inheritance/InheritanceSidebar";
import { InheritanceMobileSummaryBar } from "@/components/calc/inheritance/InheritanceMobileSummaryBar";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { buildCasualtyLossInput } from "@/lib/calc/casualty-loss-form";
import { SaveButton } from "@/components/calc/shared/SaveButton";
import { SaveToast, type SaveToastMessage } from "@/components/calc/shared/SaveToast";
import {
  runInheritanceManualSave,
  formatInheritanceSaveMessage,
  buildInheritanceAutoSaveToast,
  isInheritanceFormEmpty,
  useRecordCount,
} from "@/components/calc/inheritance-tax-save-handler";
import type {
  AncillaryLandRegion,
  InheritanceTaxInput,
  InheritanceTaxResult,
  InheritanceDeductionInput,
  InheritanceTaxCreditInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
// 🔴 IG-157: 종전엔 lib/calc/inheritance-api의 «일반» 포매터를 별칭 import해 실제 오류 표시에
// 썼고(Zod path를 `iss.path.join(".")` 원문 그대로 출력), 아래에서 별도로 import하는 상속세
// «특화» 포매터는 어디서도 호출되지 않았다(eslint는 warning이라 게이트를 통과했다).
// 형제인 증여세는 `gift-api-error-format`을 실제로 호출한다 — 상속세만 관례에서 이탈해 있었다.
import { callInheritanceTaxAPI } from "@/lib/calc/inheritance-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { validateInheritanceSplitPaymentForResult } from "@/lib/calc/inheritance-validate";
import { buildLegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { buildInheritanceEngineItems } from "@/lib/calc/inheritance-engine-items";
import { buildAppraisalFee } from "@/lib/calc/appraisal-fee-form";
import {
  buildFilingPenaltyInput,
  validateLatePaymentFields,
} from "@/lib/calc/inheritance-gift-filing-penalty-input";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceFilingAddressOf } from "@/lib/calc/inheritance-gift-filing-deadline";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { suggestSpouseActualAmount } from "@/lib/calc/spouse-actual-suggest";
import { suggestSection24Amounts } from "@/lib/calc/section24-suggest";
import { priorGiftsForFiling } from "@/lib/calc/inheritance-reported-filing";
import { reportedTaxBaseInput } from "@/lib/calc/inheritance-reported-filing";
import {
  suggestNetFinancialAssets,
  suggestFarmingAssetValue,
  deriveCohabitHouseStdPrice,
} from "@/lib/calc/inheritance-deduction-suggest";
import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business";
import { withoutHiddenCohabitPeriods } from "@/lib/calc/inheritance-required-inputs";
import { shortTermReinheritAssetsInput } from "@/lib/calc/inheritance-required-inputs";
import { shortTermReinheritExtraPriorsInput } from "@/lib/calc/short-term-reinherit-input";
import { isCohabitHouseItem } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { isManualItemActive } from "@/lib/calc/inheritance-deduction-checklist";
import { buildInstallmentFbSelection } from "@/lib/calc/inheritance-installment-family-business";
import { isShortTermReinheritPre2020Regime } from "@/lib/tax-engine/credits/short-term-reinheritance";
import {
  type FormState,
  INITIAL_FORM,
  STEPS,
  pruneOrphanHeirReferences,
  migrateLegacyOtherHeirs,
  resolveInheritanceFilingStatus,
} from "@/components/calc/inheritance/shared";
import { applyRestoredInheritanceForm } from "@/components/calc/inheritance/shared";
import { normalizeRestoredFormDates } from "@/components/calc/inheritance/normalize-restored-form-dates";
import { legacyGlobalGenerationSkipError } from "@/lib/calc/inheritance-legacy-generation-skip";
import {
  Step0,
  Step1,
  Step2,
  Step3,
  Step4,
} from "@/components/calc/inheritance/steps";
// ─── 단계 오류 수집·문구 — InheritanceTaxFormErrors.ts로 분리 (800줄 정책) ───
import { collectStepErrors, formatStepErrors, formatInheritanceApiError } from "./InheritanceTaxFormErrors";

const INPUT_CHANGED_WHILE_CALCULATING =
  "계산하는 동안 입력이 바뀌어 결과를 표시하지 않았습니다. 바뀐 입력으로 다시 계산하세요.";

export function InheritanceTaxForm() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<InheritanceTaxResult | null>(null);
  // 지금 화면의 입력 — 계산 응답이 왔을 때 요청한 입력과 같은지 본다(handleCalculate)
  const latestFormRef = useRef(form);
  useEffect(() => {
    latestFormRef.current = form;
  }, [form]);
  // 오류 박스 — 표시될 때 시야로 스크롤(긴 Step4에서 하단 오류를 놓치지 않도록)
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [error]);

  const { activeClientId } = useProfessionalStore();

  // 이력 "수정" hydration — 마운트 시 1회만 실행, sessionStorage 키 즉시 소비.
  // 증여세(giftTaxResumeInput)와 동일 패턴. 누락 시 상속개시일·상속인·상속재산이
  // 모두 빈 폼으로 떠서 사용자 입력 데이터가 복원되지 않음.
  useEffect(() => {
    const raw = sessionStorage.getItem("inheritanceTaxResumeInput");
    if (!raw) return;
    sessionStorage.removeItem("inheritanceTaxResumeInput");
    try {
      const parsed = JSON.parse(raw) as Partial<FormState>;
      // H-5: JSON.parse 후 Date 필드가 ISO 문자열로 역직렬화됨.
      // normalizeRestoredFormDates로 V2 비상장주식의 Date 필드를 Date 객체로 복원.
      // (validateUnlistedStockV2의 instanceof Date 검사가 string에서 false → 진행 불가 버그 방지)
      const normalized = normalizeRestoredFormDates(parsed);
      // 과거 저장된 "기타(other)" 상속인(isHeir 미설정)을 비상속인(false)으로 정규화 —
      // 신규 추가 기본값과 일치(§13①2호 5년). 대습·명시값은 보존(4촌 방계는 토글 ON 복구).
      const migrated = migrateLegacyOtherHeirs(normalized);
      // 저장된 이력에 삭제된 상속인을 참조하는 고아 협의분할·doneeId가 남아 있을 수
      // 있으므로 복원 직후 정리(연쇄 삭제 미적용 시기에 저장된 레코드 healing).
      // 주민번호는 있는데 생년월일이 지워진 채 저장된 상속인 healing — 채운 생년월일로 사전증여 자동 기납부도 다시 계산
      setForm((prev) => applyRestoredInheritanceForm(prev, migrated));
      setStep(0);
    } catch {
      // JSON 파싱 실패 시 무시 (빈 폼 유지)
    }
  }, []);

  // 로컬 이력 자동 저장 — v4 draft 승격 통합
  const autoSave = useAutoSaveCalculation({
    taxType: "inheritance",
    inputData: form as unknown as Record<string, unknown>,
    resultData: result ? (result as unknown as Record<string, unknown>) : null,
    taxLawVersion: form.deathDate || new Date().toISOString().split("T")[0],
    clientId: activeClientId,
  });
  const recordCount = useRecordCount(autoSave.savedId);
  // useMemo로 참조 안정화 — buildInheritanceAutoSaveToast는 매 렌더 새 객체를 반환하므로
  // 그대로 useEffect 의존성에 넣으면 status="saved" 안정 상태에서도 매 렌더 재실행 →
  // setSaveMessage(새 객체) → 재렌더 무한 루프 (Maximum update depth). 원시값 의존으로 차단.
  const autoSaveToast = useMemo(
    () =>
      buildInheritanceAutoSaveToast({
        status: autoSave.status,
        savedId: autoSave.savedId,
        created: autoSave.created,
        promotedDraftCount: autoSave.promotedDraftCount ?? 0,
        count: recordCount,
      }),
    [
      autoSave.status,
      autoSave.savedId,
      autoSave.created,
      autoSave.promotedDraftCount,
      recordCount,
    ],
  );
  const [saveMessage, setSaveMessage] = useState<SaveToastMessage | null>(null);
  useEffect(() => { if (autoSaveToast) setSaveMessage(autoSaveToast); }, [autoSaveToast]);

  const handleManualSaveForForm = async () => {
    setSaveMessage(null);
    try {
      const outcome = await runInheritanceManualSave({
        form: form as unknown as Record<string, unknown> & { deathDate?: string; assets?: unknown[]; heirs?: unknown[] },
        result,
        clientId: activeClientId ?? null,
      });
      setSaveMessage(formatInheritanceSaveMessage(outcome, recordCount));
    } catch (e) {
      setSaveMessage(formatInheritanceSaveMessage(e instanceof Error ? e : new Error(String(e)), recordCount));
    }
  };
  const isEmpty = isInheritanceFormEmpty(form as unknown as { deathDate?: string; assets?: unknown[]; heirs?: unknown[] });

  const set = (patch: Partial<FormState>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  // 상속인 변경 전용 — 삭제 시 그 상속인을 참조하던 협의분할·doneeId·영농 자격자를
  // 연쇄 정리하여 고아 참조(validateHeirReferences 차단)를 사전 차단.
  const setHeirs = (heirs: FormState["heirs"]) =>
    setForm((prev) => pruneOrphanHeirReferences({ ...prev, heirs }, prev.heirs));

  const handleNext = () => {
    const errs = collectStepErrors(step, form);
    if (errs.length > 0) {
      setError(formatStepErrors(errs));
      return;
    }
    setError(null);
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      handleCalculate();
    }
  };

  // 단계별 완료/주의 배지 — 오류 0건이면 complete(✓), 지나친 단계에 오류 있으면 attention(!),
  // 아직 도달 전이면 neutral(번호). collectStepErrors와 동일 규칙으로 handleNext 차단과 일관.
  const stepStatuses = useMemo<StepStatus[]>(
    () =>
      STEPS.map((_, i) => {
        const hasError = collectStepErrors(i, form).length > 0;
        if (hasError) return i < step ? "attention" : "neutral";
        return i <= step ? "complete" : "neutral";
      }),
    [form, step],
  );

  const handleBack = () => {
    setError(null);
    if (step === 0) {
      window.history.back();
    } else {
      setStep(step - 1);
    }
  };

  // 추가공제 자동 도출값 — display fallback(Step4)과 API autoOrManual(buildInput)이 공유(3중 일치).
  const autoAllItems = useMemo(
    () =>
      [...form.estateItems, ...form.stockItems].map(resolveActiveUnlistedValuation),
    [form.estateItems, form.stockItems],
  );
  // 배우자 실제 상속액 — 칸을 비우면 보내지 않고 엔진이 정한다. 화면은 같은 함수로 그 금액을 미리 보인다.
  const typedLegatee =
    isManualItemActive(form, "legatee") && form.legateeAmountNonHeir !== ""
      ? parseAmount(form.legateeAmountNonHeir)
      : undefined;
  const typedHeirWaiver =
    isManualItemActive(form, "heirWaiver") && form.heirWaiverAmount !== ""
      ? parseAmount(form.heirWaiverAmount)
      : undefined;
  const [spouseAuto, section24Auto] = useMemo(() => {
    const items = [...form.estateItems, ...form.stockItems];
    const extra = {
      deathDate: form.deathDate || undefined,
      decedentType: form.decedentType,
      foreignAddressHeir: inheritanceFilingAddressOf({
        deathDate: form.deathDate,
        decedentType: form.decedentType,
        foreignAddressHeir: form.foreignAddressHeir,
      }).foreignAddressHeir,
      aggregateDebt: parseAmount(form.debts),
      exemptions: form.exemptionItems,
      presumedItems: form.presumedItems,
      funeralExpense: parseAmount(form.funeralExpense),
      funeralBonganExpense: parseAmount(form.funeralBonganExpense),
    };
    return [
      suggestSpouseActualAmount(items, form.heirs, form.debtItems, { ...extra, legateeAmountNonHeir: typedLegatee }),
      suggestSection24Amounts(items, form.heirs, form.debtItems, { ...extra, priorGifts: form.priorGifts }, typedHeirWaiver),
    ] as const;
  }, [form.estateItems, form.stockItems, form.heirs, form.debtItems, form.deathDate, form.decedentType, form.foreignAddressHeir, form.debts, form.exemptionItems, form.presumedItems, form.funeralExpense, form.funeralBonganExpense, form.priorGifts, typedLegatee, typedHeirWaiver]);
  const autos = useMemo(
    () => ({
      spouse: spouseAuto,
      netFin: suggestNetFinancialAssets(autoAllItems, form.debtItems, form.deathDate || undefined, {
        aggregateDebt: parseAmount(form.debts),
        exemptions: form.exemptionItems,
        decedentType: form.decedentType,
      }),
      cohabit: deriveCohabitHouseStdPrice(autoAllItems, form.heirs, form.deathDate || undefined),
      farming: suggestFarmingAssetValue(autoAllItems, form.farming, form.deathDate, form.heirs, {
        decedentType: form.decedentType,
        typedValue: form.farmingAssetValue === "" ? undefined : parseAmount(form.farmingAssetValue),
      }),
      legatee: section24Auto.legatee,
      legateeAllocated: section24Auto.legateeAllocated,
      heirWaiver: section24Auto.heirWaiver,
    }),
    [spouseAuto, section24Auto, autoAllItems, form.heirs, form.debtItems, form.farming, form.deathDate, form.debts, form.exemptionItems, form.decedentType, form.farmingAssetValue],
  );

  const buildInput = (): InheritanceTaxInput => {
    const allItems = buildInheritanceEngineItems(
      [...form.estateItems, ...form.stockItems],
      form.deathDate || undefined,
    );
    // 자동 도출 (mirror, R4): 빈 문자열(미입력)일 때만 자산·협의분할 기반 자동, "0"·명시값 우선.
    // store는 불변(form 그대로) — useEffect→store 미러링 아님. UI는 자동값을 display fallback으로 표시.
    // autos는 component-scope useMemo와 동일 산식(3중 일치 — display ↔ API autoOrManual).
    const autoOrManual = (raw: string, auto: number): number | undefined =>
      raw === "" ? (auto > 0 ? auto : undefined) : parseAmount(raw);
    const netFinAuto = autos.netFin.value;
    const heirs = withoutHiddenCohabitPeriods(form.heirs, form.deathDate || undefined);
    const deductionInput: InheritanceDeductionInput = {
      heirs,
      // §20 P1 동거가족 — 별도 배열(옵션 B). inheritance-api.ts:82 deductionInput spread 자동.
      cohabitantDependents: form.cohabitantDependents,
      // 빈칸은 보내지 않는다 — 엔진이 협의분할에서 정한다(자동값 0도 0으로 계산). 명시 "0"은 0 → §19④ 5억.
      spouseActualAmount:
        form.spouseActualAmount === "" ? undefined : parseAmount(form.spouseActualAmount),
      netFinancialAssets: autoOrManual(form.netFinancialAssets, netFinAuto),
      cohabitHouseStdPrice: autoOrManual(form.cohabitHouseStdPrice, autos.cohabit.value),
      cohabitSecuredDebt: autoOrManual(form.cohabitSecuredDebt, autos.cohabit.securedDebt),
      cohabitLeaseDeposit: form.cohabitLeaseDeposit === "" ? undefined : parseAmount(form.cohabitLeaseDeposit),
      // §23의2 자산유형(입주권·분양권) — 미적용 게이트(엔진). 동거주택 단일 자산에서 도출.
      cohabitHouseRightType: form.estateItems.find(isCohabitHouseItem)?.cohabitHouseRightType,
      farmingAssetValue: autoOrManual(form.farmingAssetValue, autos.farming.value),
      farmingWholeReceiptConfirmed: form.farmingWholeReceiptConfirmed || undefined,
      // ④ 체크리스트 게이팅 — isManualItemActive(form, key) false이면 undefined (값 보존, 계산 제외)
      // 자동 항목(spouse/financial/cohabit/farming)은 게이트 없음(법정 강행 공제)
      familyBusinessValue: isManualItemActive(form, "familyBusiness")
        ? parseAmount(form.familyBusinessValue) || undefined
        : undefined,
      familyBusinessYears:
        isManualItemActive(form, "familyBusiness") && form.familyBusinessYears
          ? parseInt(form.familyBusinessYears, 10)
          : undefined,
      // Phase D·E 신규 — 종합사례 PDF
      familyBusinessDirectAmount: isManualItemActive(form, "familyBusiness")
        ? parseAmount(form.familyBusinessDirectAmount) || undefined
        : undefined,
      cohabitDirectAmount: parseAmount(form.cohabitDirectAmount) || undefined,
      // §24 1호·2호 — 빈칸이면 보내지 않고 엔진이 협의분할·상속포기에서 정한다(section24-bequest.ts). 명시 0은 0
      legateeAmountNonHeir: typedLegatee,
      heirWaiverAmount: typedHeirWaiver,
      // §24 3호 공제 합계 — 명시 0은 0원(사용자 결정 2026-12-25), 빈칸이면 엔진이 사전증여 행에서 정한다
      priorGiftDeductionTotal:
        isManualItemActive(form, "priorGiftDeduction") && form.priorGiftDeductionTotal !== ""
          ? parseAmount(form.priorGiftDeductionTotal)
          : undefined,
      disasterLossDeduction: isManualItemActive(form, "disasterAdjust")
        ? parseAmount(form.disasterLossDeduction) || undefined
        : undefined,
      // ④⑬ §23 재해손실공제 — 토글 OFF → undefined (3-state, feedback_three_state_optional_mode_toggle)
      // casualtyLoss는 casualtyLossEnabled 단일 진실 (isManualItemActive("casualtyLoss") = casualtyLossEnabled)
      casualtyLoss: buildCasualtyLossInput(form),
      deathDate: form.deathDate || undefined,
      // 영농상속공제 정밀화 (2026-05-21, §18의3 + 시행령 §16)
      // form.farming: undefined(legacy) | FarmingInheritanceInput(활성)
      farming: form.farming,
      // 가업상속공제 요건 입력 (2026-05-21, §18의2 + 상증령 §15)
      // H-3 fix: heirId=undefined 시 자연인 1명이면 자동선택 fallback (resolveFamilyBusinessHeirId).
      //   UI display fallback(FamilyBusinessHeirSelector effectiveHeirId)과 동일 규칙 — 3중 패턴.
      familyBusiness:
        isManualItemActive(form, "familyBusiness") && form.familyBusiness
          ? {
              ...form.familyBusiness,
              heirId: resolveFamilyBusinessHeirId(form.heirs, form.familyBusiness.heirId),
            }
          : undefined,
      // §21① 단서 — 완전 무신고 시 일괄공제 5억 고정 (2026-06-07)
      isUnfiled: form.isUnfiled || undefined,
      // G4 §23의2① 주택부수토지 면적한도 차감 (다섯 칸 전부 또는 전무)
      ancillaryLandArea:
        parseDecimal(form.ancillaryLandArea) > 0
          ? parseDecimal(form.ancillaryLandArea)
          : undefined,
      buildingFootprintArea:
        parseDecimal(form.buildingFootprintArea) > 0
          ? parseDecimal(form.buildingFootprintArea)
          : undefined,
      ancillaryLandRegion: form.ancillaryLandRegion
        ? (form.ancillaryLandRegion as AncillaryLandRegion)
        : undefined,
      ancillaryLandStdPrice: parseAmount(form.ancillaryLandStdPrice) || undefined,
      ancillaryBuildingStdPrice: parseAmount(form.ancillaryBuildingStdPrice) || undefined,
    };
    // 영리법인 §3의2② 산출세액 상당액 진입 fallback (phase2-후속): cgct 미설정 + 가액 → autoCompute.
    // 표시 fallback(GiftRowEditor)과 동일 산식 — mirror 3중 single-source. store는 불변(엔진 전달용 정제).
    // 특례 행에 남은 예전 일반 산식 자동값 → 증여일 시행본 특례 자동값 (결정 2-2 ② — 표시 GiftRowEditor·AggregationSummary와 같은 헬퍼)
    // 결과 화면·PDF(아래 InheritanceTaxResultView priorGifts)도 같은 정제본을 읽는다 — 명세의 기납부 칸 = 엔진 공제 입력.
    const filingStatus = resolveInheritanceFilingStatus(form);
    const normalizedPriorGifts = priorGiftsForFiling(filingStatus, form.isUnderReported, normalizeInheritancePriorGifts(form.priorGifts, form.heirs));
    // ④ creditInput — 수동 항목은 isManualItemActive 게이팅 (⑧ validate와 동기화).
    // foreignTax / shortTermReinherit 비활성 시 해당 필드 undefined → validate §29·§30 검증 통과.
    // validate.ts의 if(foreignCreditInput) / if(shortTermCreditInput) 분기가 undefined를 무시하므로
    // UI 통과 ↔ validate 차단 모순 없음 (CLAUDE.md ⑧ 3중 패턴 충족).
    const creditInput: InheritanceTaxCreditInput = {
      priorGifts: normalizedPriorGifts,
      // §29 외국납부세액공제 — 체크리스트 "foreignTax" 비활성 시 undefined
      foreignTaxPaid: isManualItemActive(form, "foreignTax")
        ? parseAmount(form.foreignTaxPaid) || undefined
        : undefined,
      foreignInheritanceTaxBase: isManualItemActive(form, "foreignTax")
        ? parseAmount(form.foreignInheritanceTaxBase) || undefined
        : undefined,
      // §30 단기재상속 — 체크리스트 "shortTermReinherit" 비활성 시 undefined
      // §30 banding 자동 도출 — 1차 상속개시일 (2차 = deathDate)
      shortTermReinheritPriorDeathDate: isManualItemActive(form, "shortTermReinherit")
        ? form.shortTermReinheritPriorDeathDate || undefined
        : undefined,
      // §30 재상속분 재산 배열 — 빈 행만 제외(이름만 적은 행은 ⑧이 막는다)
      shortTermReinheritAssets: isManualItemActive(form, "shortTermReinherit")
        ? shortTermReinheritAssetsInput(form.shortTermReinheritAssets)
        : undefined,
      shortTermReinheritExtraPriors: isManualItemActive(form, "shortTermReinherit")
        ? shortTermReinheritExtraPriorsInput(form.shortTermReinheritExtraPriors, form.deathDate)
        : undefined,
      shortTermReinheritYears:
        isManualItemActive(form, "shortTermReinherit") && form.shortTermReinheritYears
          ? parseInt(form.shortTermReinheritYears, 10)
          : undefined,
      shortTermReinheritTaxPaid: isManualItemActive(form, "shortTermReinherit")
        ? parseAmount(form.shortTermReinheritTaxPaid) || undefined
        : undefined,
      shortTermReinheritAssetValue: isManualItemActive(form, "shortTermReinherit")
        ? parseAmount(form.shortTermReinheritAssetValue) || undefined
        : undefined,
      shortTermReinheritPriorEstateValue: isManualItemActive(form, "shortTermReinherit")
        ? parseAmount(form.shortTermReinheritPriorEstateValue) || undefined
        : undefined,
      shortTermReinheritPriorTaxableValue: isManualItemActive(form, "shortTermReinherit")
        ? parseAmount(form.shortTermReinheritPriorTaxableValue) || undefined
        : undefined,
      // 구 §30③ — 상속개시일 2003.1.1.~2019.12.31.일 때만 전송. 0 허용(물납 등), 빈 값=미입력.
      shortTermReinheritPriorTaxEquivalent:
        isManualItemActive(form, "shortTermReinherit") &&
        isShortTermReinheritPre2020Regime(form.deathDate) &&
        form.shortTermReinheritPriorTaxEquivalent.trim() !== ""
          ? parseAmount(form.shortTermReinheritPriorTaxEquivalent)
          : undefined,
      isFiledOnTime: form.isFiledOnTime,
      ...reportedTaxBaseInput(filingStatus, form),
    };
    // 종합사례 PDF — debtItems 입력 시 legacy debts·funeralExpense는 0으로 (엔진 분기 통일)
    // 방안 C 3-state: undefined / [] / [...]. ON 모드 == debtItems !== undefined
    const usesDebtItems = form.debtItems !== undefined && form.debtItems.length > 0;
    // 기본 모드 장례비·「공과금+채무」 — 부표3(화면·PDF)과 같은 단일 소스. §9②2호 봉안 빈칸이면 undefined(legacy boolean 경로 유지)
    const legacyFuneralDebt = buildLegacyFuneralDebtInput(form);
    return {
      decedentType: form.decedentType,
      foreignAddressHeir: inheritanceFilingAddressOf(form).foreignAddressHeir || undefined,
      deathDate: form.deathDate,
      estateItems: allItems,
      funeralExpense: legacyFuneralDebt?.funeralExpense ?? 0,
      funeralBonganExpense: legacyFuneralDebt?.funeralBonganExpense,
      funeralIncludesBongan: legacyFuneralDebt?.funeralIncludesBongan ?? false,
      debts: legacyFuneralDebt?.debts ?? 0,
      debtItems: usesDebtItems ? form.debtItems : undefined,
      presumedItems: form.presumedItems.length > 0 ? form.presumedItems : undefined,
      exemptions: form.exemptionItems.length > 0 ? form.exemptionItems : undefined,
      preGiftsWithin10Years: normalizedPriorGifts,
      heirs,
      deductionInput,
      creditInput,
      isGenerationSkip: form.isGenerationSkip || undefined,
      isMinorHeir: form.isGenerationSkip && form.isMinorHeir ? true : undefined,
      generationSkipAssetAmount:
        form.isGenerationSkip && form.generationSkipAssetAmount
          ? parseAmount(form.generationSkipAssetAmount) || undefined
          : undefined,
      // 감정평가수수료 공제 (§25①2호·시행령 §20의3)
      // 🔴 IG-038: 감정평가수수료는 **수동 항목**이다(AUTO_KEYS 4개에 없다). 게이트 없이 폼 값을
      // 그대로 읽으면, 칩을 해제해 ⑤UI 섹션이 숨고 칩이 「입력값이 있으나 계산에서 제외됩니다」를
      // 표시하는데도 실제로는 과세표준에서 공제돼 화면 안내와 계산이 정반대가 된다.
      // 같은 파일의 다른 수동 항목(legatee·priorGiftDeduction·disasterAdjust·foreignTax·
      // shortTermReinherit)과 동일하게 isManualItemActive로 게이트한다.
      appraisalFee: isManualItemActive(form, "appraisalFee") ? buildAppraisalFee(form) : undefined,
      // 🔴 G-07 B1 — 신고불성실가산세 (「국세기본법」 §47의2·§47의3).
      //   게이팅은 증여와 공용 leaf. 여기서 넘기는 것은 **상속 고유의 법정신고기한**뿐 —
      //   §67① 상속개시일이 속한 달의 말일 + 6개월, §67④ 비거주자·외국 주소 상속인 9개월.
      ...buildFilingPenaltyInput(
        filingStatus,
        form,
        getInheritanceFilingDueDates(form.deathDate, inheritanceFilingAddressOf(form)).filing || undefined,
      ),
    };
  };

  const handleCalculate = async () => {
    const requestedForm = form;
    setLoading(true);
    setError(null);
    try {
      const input = buildInput();
      // 클라이언트 전체 검증 — API 왕복 전 1차 차단 (지점 ⑧)
      //
      // 🔑 납부지연 축은 **폼**에서 먼저 본다 — 토글(`applyLatePaymentPenalty`)이 엔진
      //    input 에 없어서 `validateInheritanceTaxInput`이 볼 수 없는 축이다. 켜 두고 칸을
      //    비우면 ④가 키를 빼고 엔진이 `LATE_PAYMENT_ZERO`를 돌려줘 조용히 0원이 된다.
      //    조건·문구는 증여와 공용 leaf (2026-09-11 별건 정리).
      //    옛 이력의 세대생략 할증 전역 입력도 폼에서 본다 — 화면에 칸이 없고 엔진 전역 경로는 API 직접 호출용으로 남긴다(1단계 단계 오류와 같은 술어).
      const preErr =
        legacyGlobalGenerationSkipError(form) ?? validateLatePaymentFields(form) ?? validateInheritanceTaxInput(input);
      if (preErr) {
        setError(preErr);
        setLoading(false);
        return;
      }
      // lib/calc/inheritance-api 단일 진입점 — body spread 신규 필드 누락 차단 (지점 ④⑬)
      const res = await callInheritanceTaxAPI(input);
      // 응답을 기다리는 동안 입력이 바뀌었으면 버린다 — 결과 화면·신고서·이력은 지금 폼으로 그려서 옛 세액과 섞인다.
      if (latestFormRef.current !== requestedForm) {
        if (latestFormRef.current !== INITIAL_FORM) setError(INPUT_CHANGED_WHILE_CALCULATING); // 초기화했으면 안내 없이 버린다
        return;
      }
      if (!res.ok || !("success" in res.data) || !res.data.success) {
        setError(
          "error" in res.data || "issues" in res.data
            ? formatInheritanceApiError(res.data)
            : "계산 요청 처리에 실패했습니다.",
        );
        return;
      }
      // ⑧ 분납 희망액 한도(§70②·상증령 §66②) — 한도가 «결정세액 − §74 징수유예 − 물납 신청액(㊸)»에 달려 있어
      //    엔진 결과를 받은 뒤 막는다. 분납 카드·별지9호 ㊹와 같은 기준·calcInstallmentSplit(inheritance-split-payment.ts).
      //    ㊸은 결과 화면과 같은 자산 목록(autoAllItems = 화면 estateItems 변환과 같음)으로 계산한다.
      const splitErr = validateInheritanceSplitPaymentForResult(res.data.result, { ...form, ...inheritanceFilingAddressOf(form) }, autoAllItems);
      if (splitErr) {
        setError(splitErr);
        return;
      }
      setResult(res.data.result);
      setStep(STEPS.length);
    } catch {
      setError("네트워크 오류가 발생했습니다. 잠시 후 다시 시도하세요.");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setResult(null);
    setStep(0);
    setError(null);
  };

  // 결과 화면
  if (result) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <SaveButton onSave={handleManualSaveForForm} />
        </div>
        <InheritanceTaxResultView
          result={result}
          onReset={handleReset}
          onBack={() => { setResult(null); setStep(STEPS.length - 1); }}
          onGoToFirst={() => { setResult(null); setStep(0); }}
          onEditStep={(s) => { setResult(null); setStep(s); }}
          heirs={form.heirs}
          debtItems={form.debtItems}
          estateItems={[...form.estateItems, ...form.stockItems]}
          priorGifts={normalizeInheritancePriorGifts(form.priorGifts, form.heirs)}
          exemptions={form.exemptionItems}
          deathDate={form.deathDate}
          presumedItems={form.presumedItems}
          familyBusinessInput={form.familyBusiness}
          farmingInput={form.farming}
          decedentName={form.decedentName}
          decedentResidentNumber={form.decedentResidentNumber}
          decedentAddress={form.decedentAddress}
          savedId={autoSave.savedId ?? undefined}
          installmentEnabled={form.installmentEnabled}
          installmentYears={form.installmentYears}
          installmentFb={buildInstallmentFbSelection(form)}
          installmentFutureRate={form.installmentFutureRate}
          installmentPermitDate={form.installmentPermitDate}
          installmentCollateral={form.installmentCollateral}
          installmentElect2020={form.installmentElect2020}
          installmentOptOut2023={form.installmentOptOut2023}
          splitPaymentEnabled={form.splitPaymentEnabled}
          splitPaymentAmount={form.splitPaymentAmount}
          paymentInKindEnabled={form.paymentInKindEnabled}
          paymentInKindIneligibleAmount={form.paymentInKindIneligibleAmount}
          paymentInKindLaterIneligibleAmount={form.paymentInKindLaterIneligibleAmount}
          paymentInKindRequestedAmount={form.paymentInKindRequestedAmount}
          paymentInKindApplicationDate={form.paymentInKindApplicationDate}
          lateFilingDate={form.lateFilingDate}
          isUnfiled={form.isUnfiled}
          paymentInKindSecurities={{
            enabled: form.paymentInKindSecEnabled,
            itemId: form.paymentInKindSecItemId,
            applicationDate: form.paymentInKindApplicationDate,
            noticeUnitValue: form.paymentInKindSecNoticeUnitValue,
            declineReasonApplies: form.paymentInKindSecDeclineReason,
            otherEstateValue: form.paymentInKindSecOtherEstateValue,
            capitalChanges: form.paymentInKindSecCapitalChangeEnabled
              ? form.paymentInKindSecCapitalChanges
              : [],
            currentShares: form.paymentInKindSecCurrentShares,
          }}
          decedentType={form.decedentType}
          legacyFuneralDebt={buildLegacyFuneralDebtInput(form)}
        />
        <div className="flex justify-end">
          <SaveButton variant="primary" onSave={handleManualSaveForForm} />
        </div>
        <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />
      </div>
    );
  }

  const isLastStep = step === STEPS.length - 1;

  return (
    <div className="space-y-6">
      {/* 홈으로 · 초기화 — 내비게이션 바 위쪽 우측 */}
      <div className="flex items-center justify-end gap-2">
        <HomeButton confirmMessage="홈으로 이동하면 현재 입력 중인 값이 유지된 채 페이지를 떠납니다.&#10;계속하시겠습니까?" />
        {step > 0 && (
          <NavButton direction="prev" label="이전" onClick={handleBack} aria-label="이전 단계로 이동" />
        )}
        <SaveButton onSave={handleManualSaveForForm} disabled={isEmpty} disabledReason="한 가지 이상 입력 후 저장해주세요." />
        <ResetButton
          onReset={() => {
            setForm(INITIAL_FORM);
            setStep(0);
            setResult(null);
            setError(null);
          }}
        />
      </div>

      {/* StepIndicator — 헤더 바로 아래 sticky (인쇄 시 일반 흐름).
          모바일 합계 미니바(⑧)를 같은 sticky 컨테이너에 넣어 단일 sticky 요소로 처리. */}
      <div className="sticky top-14 z-30 -mx-4 px-4 py-3 bg-background/95 backdrop-blur border-b border-border/60 mb-4 print:static print:bg-transparent print:backdrop-blur-0 print:border-0">
        <StepIndicator
          steps={[...STEPS]}
          current={step}
          onStepClick={(i) => setStep(i)}
          stepStatus={stepStatuses}
          className="!mb-0"
        />
        {/* 모바일 전용 접이식 합계 미니바 — 데스크톱은 좌측 사이드바가 담당.
            (이 렌더 경로는 result===null 입력 모드에서만 도달) */}
        <InheritanceMobileSummaryBar
          form={{ ...form, valuationDate: form.deathDate || undefined }}
          result={result}
        />
      </div>

      {/* 그리드: 데스크톱 좌(사이드바) · 우(입력) / 인쇄 단일 컬럼 (모바일은 미니바가 대체) */}
      <div className="grid grid-cols-1 lg:grid-cols-[180px_1fr] gap-6 items-start print:block">
        {/* 사이드바 합계 (지점 ⑥) — 좌측 sticky (데스크톱) / 인쇄 표시 / 모바일 숨김(미니바 대체) */}
        <aside className="hidden lg:block lg:sticky lg:top-36 self-start max-h-[calc(100vh-9rem)] overflow-y-auto print:block print:static print:max-h-none print:overflow-visible">
          <InheritanceSidebar form={{ ...form, valuationDate: form.deathDate || undefined }} result={result} />
        </aside>

        <div className="min-h-[300px]">
          {step === 0 && (
            <Step0
              form={form}
              set={set}
              setHeirs={setHeirs}
            />
          )}
          {step === 1 && <Step1 form={form} set={set} />}
          {step === 2 && <Step2 form={form} set={set} netFinancialAuto={autos.netFin.value} />}
          {step === 3 && <Step3 form={form} set={set} />}
          {step === 4 && <Step4 form={form} set={set} autos={autos} />}
        </div>
      </div>

      {error && (
        <div
          ref={errorRef}
          data-testid="inheritance-step-error"
          className="rounded-md bg-destructive/10 border border-destructive/30 px-4 py-2.5 text-sm text-destructive whitespace-pre-line"
        >
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <WizardBackNav isFirstStep={step === 0} onBack={handleBack} />
        <div className="flex items-center gap-2">
          <SaveButton variant="primary" onSave={handleManualSaveForForm} disabled={isEmpty} disabledReason="한 가지 이상 입력 후 저장해주세요." />
          {isLastStep ? (
            <CtaButton onClick={handleNext} disabled={loading}>
              {loading ? "계산 중..." : "계산하기"}
            </CtaButton>
          ) : (
            <NavButton direction="next" label="다음" onClick={handleNext} disabled={loading} />
          )}
        </div>
      </div>
      <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />
    </div>
  );
}
