"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useResetOnNewParam } from "@/lib/hooks/use-reset-on-new-param";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import { buyerPaidTaxOn } from "@/lib/stores/calc-wizard-asset-buyer-paid-tax";
import { useMultiTransferStore, multiStoreHasUserWork } from "@/lib/stores/multi-transfer-tax-store";
import { StepIndicator } from "@/components/calc/StepIndicator";
import { WizardSidebar, type WizardSidebarStep } from "@/components/calc/shared/WizardSidebar";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import type { TransferTaxPenaltyResult } from "@/lib/tax-engine/transfer-tax-penalty";
import { collectStepWarnings, type ValidationIssue } from "@/lib/calc/transfer-tax-validate";
import { collectWizardStepIssues, filingUnitCorrectionOf } from "@/lib/calc/filing-unit-correction";
import { StepWarningBanner } from "@/components/calc/transfer/StepWarningBanner";
import { ValidationIssuePanel } from "@/components/calc/transfer/ValidationIssuePanel";
import { jumpToIssueField } from "@/components/calc/transfer/validation-jump";
import { redevSettlementServerIssues } from "@/lib/calc/redev-settlement-server-issue";
import type { StepStatus } from "@/components/calc/StepIndicator";
import { penaltyPatchOnFormChange } from "@/lib/calc/filing-deadline";
import { derivedHouseCountPatch } from "@/lib/calc/household-house-count";
import { householdFactsKindOf } from "@/lib/calc/household-facts-asset";
import { ResetButton } from "@/components/calc/shared/ResetButton";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { runTransferManualSave, formatTransferSaveMessage, transferTaxLawVersion } from "@/components/calc/transfer-tax-save-handler";
import { useRecordCount } from "@/components/calc/shared/save-handler-builders";
import { SaveButton } from "@/components/calc/shared/SaveButton";
import { SaveToast, type SaveToastMessage } from "@/components/calc/shared/SaveToast";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { NavButton, CtaButton, WizardBackNav } from "@/components/calc/shared/WizardNav";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Step1Entry } from "./steps/Step1Entry";
import { Step4 } from "./steps/Step4";
import { Step5 } from "./steps/Step5";
import { Step6 } from "./steps/Step6";
import { CorrectionModeBanner } from "@/components/calc/transfer/CorrectionModeBanner";
import { GiftResaleDonorBasisToggle } from "@/components/calc/transfer/GiftResaleDonorBasisToggle";
import { isGiftResaleDonorBasisEntry } from "@/lib/calc/gift-resale-101-2-donor-basis";
import type { TransferTaxCalculatorProps } from "./transfer-calculator-meta";
import { foreignWizardMeta } from "./transfer-foreign-wizard-meta";
import { callForeignRealEstateAPI, ForeignCalcError } from "@/lib/calc/transfer-foreign-call";
import { computeForeignRealEstateSummary } from "@/lib/stores/transfer-foreign-summary";
import { ForeignRealEstateResultView } from "@/components/calc/results/foreign-realestate/ForeignRealEstateResultView";
import { ForeignSidebarSummary } from "./ForeignSidebarSummary";
import { patchInvalidatesDeterminedTax } from "./transfer-penalty-invalidation";
import { TransferSidebarSummary } from "./TransferSidebarSummary";
import { backupSingleToMulti, continueToMulti, runPenaltyCalc } from "./transfer-calc-actions";
import { filledUnpaidTaxMode } from "@/lib/calc/transfer-unpaid-tax-mode";

// ============================================================
// 메인 컴포넌트
// ============================================================
export default function TransferTaxCalculator({
  onSaveAndAddNext,
  onSaveAndGoToSettings,
  onBackToList,
}: TransferTaxCalculatorProps = {}) {
  const router = useRouter();
  const pathname = usePathname();
  // 다건 양도 편집 모드 내 임베딩 여부
  const isEmbeddedInMulti = pathname?.includes("/multi") ?? false;
  // 다건 신고서 단위 수정신고·경정청구 — 상태가 자산 폼이 아니라 다건 폼에 있다
  const filingUnitCorrection = useMultiTransferStore((s) => filingUnitCorrectionOf(isEmbeddedInMulti, s.form));
  const { currentStep, formData, result, setStep, updateFormData, setResult, clearResult, reset } =
    useCalcWizardStore();
  // 국내 4단계 / 국외 1단계 — 단계 배열·제목을 쓰는 곳은 전부 이 값 하나를 쓴다(단건/다건 공통, 가산세는 자산별 입력)
  const { isForeign, steps: STEPS, titles: STEP_TITLES } = foreignWizardMeta(formData);
  // 홈 카드(?new=1) 진입 = 새 계산 → 빈 폼으로 초기화 (작업 중 새로고침은 보존)
  //   판정 화면 2호 카드에서 온 진입(`&basis=101-2-donor`)이면 초기화 직후 증여자 기준 표지를 켠다 — 이력 분리.
  const resetOnNew = useCallback(() => {
    reset();
    if (isGiftResaleDonorBasisEntry(window.location.search)) updateFormData({ giftResaleDonorBasis: true });
  }, [reset, updateFormData]);
  useResetOnNewParam(resetOnNew);
  // API·계산 오류 (단건 메시지). 검증 오류는 issues 배열로 일괄 표시.
  const [error, setError] = useState<string | null>(null);
  // 검증에 실패한 단계 — 목록 자체는 저장하지 않고 formData에서 **파생**한다.
  // 고친 항목은 즉시 사라지고 0건이면 패널이 닫힌다(계획서 D-5 Q-1=A).
  // seq는 패널 key — 새 실패마다 접힘 상태를 펼침으로 되돌린다.
  const [failed, setFailed] = useState<{ step: number; seq: number } | null>(null);
  const issues = useMemo(
    () => (failed ? collectWizardStepIssues(failed.step, formData, filingUnitCorrection, isEmbeddedInMulti) : []),
    [failed, formData, filingUnitCorrection, isEmbeddedInMulti],
  );
  // 자산 카드 인라인 배너 — 오류가 있는 **모든** 자산 카드에 그 카드의 첫 오류(계획서 D-5).
  //   배너가 걸린 카드는 섹션이 전부 펼쳐져(`CompanionAssetCard` forceOpenAll) 입력칸으로 갈 수 있다.
  const assetErrors = useMemo(() => {
    const m: Record<number, string> = {};
    for (const it of issues) if (it.assetIndex != null && m[it.assetIndex] == null) m[it.assetIndex] = it.message;
    return m;
  }, [issues]);
  // ④ 국외 계산 400 응답의 `fieldErrors` → 입력칸 앵커 이슈. 입력이 바뀌면(updateFormAndInvalidate) 낡으므로 비운다.
  const [serverIssues, setServerIssues] = useState<ValidationIssue[]>([]);
  const panelIssues = useMemo(() => (serverIssues.length > 0 ? [...issues, ...serverIssues] : issues), [issues, serverIssues]);
  const [isLoading, setIsLoading] = useState(false);
  const [penaltyResult, setPenaltyResult] = useState<TransferTaxPenaltyResult | null>(null);
  const [isPenaltyLoading, setIsPenaltyLoading] = useState(false);
  /** 가산세 계산하기로 얻은 결정세액 — unpaidTax 자동 계산용 */
  const [calcDeterminedTax, setCalcDeterminedTax] = useState<number | null>(null);
  /**
   * Q28 — 이 세션이 만든 「단건 자동 백업」의 propertyId.
   *
   * 다건 store에 들어 있는 1건이 **사용자가 다건에서 직접 만든 것**인지, 직전 단건 계산이
   * 자동으로 넣어 둔 백업인지 가르는 유일한 신호다. 새로고침하면 ref가 비므로 그 뒤로는
   * 덮어쓰지 않는다 — 안전측(사용자 입력 보존)으로 기운다.
   */
  const autoBackupPropertyIdRef = useRef<string | null>(null);

  /** 다건 store에 **사용자 실입력**이 들어 있는가 (덮어쓰면 데이터 손실이 나는가). */
  const multiHasUserWork = useCallback(
    () =>
      multiStoreHasUserWork(
        useMultiTransferStore.getState().form.properties,
        autoBackupPropertyIdRef.current,
      ),
    [],
  );

  /** 「동일연도 다른 양도건」이 다건 작업을 지우기 전 폐기 확인 (Q28) */
  const [discardMultiOpen, setDiscardMultiOpen] = useState(false);

  const perAssetSummary = useMemo(
    () => computeTransferPerAssetSummary(formData, result),
    // 🔴 `formData.transferDate`가 빠져 있었다 — `previewStdPriceAtTransfer`
    //    (`transfer-per-asset-summary.ts:293·555`)가 §164⑧ 동일조정기간 판정에 이 날짜를 쓰므로,
    //    양도일을 바꿔도 사이드바 환산취득가액 프리뷰가 옛 값에 머물렀다(2026-09-07 대장 재대조).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formData.assets, formData.contractTotalPrice, formData.bundledSaleMode, formData.transferDate, result]
  );

  // ⑥ 국외 사이드바 합계 — 계산 전 입력 환산 / 계산 후 엔진 값. useMemo 필수(새 객체 → 무한 루프 방지)
  const foreignSummary = useMemo(
    () => computeForeignRealEstateSummary({ foreignAssets: formData.foreignAssets }, result?.mode === "foreign" ? result.result : null),
    [formData.foreignAssets, result],
  );

  // ⛔ 로그인 상태 구독을 되살리지 말 것 (2026-09-05 · Q30) — 이 화면에서 로그인 여부로
  //    갈리는 동작이 **하나도 없다**. 유일한 소비처였던 결과 화면 로그인 안내 배너를 제거하면서
  //    함께 지웠다(이력은 로컬 IndexedDB, PDF는 클라이언트 생성 — 배너 문구가 사실과 달랐다).

  const totalSteps = STEPS.length;
  const isLastStep = currentStep === totalSteps - 1;
  const isResult = result !== null && currentStep === totalSteps;

  const { activeClientId } = useProfessionalStore();

  // 로컬 이력 자동 저장 — 결과 화면 진입 시 1회
  // v2: pendingEditId·saveAsUpdate·saveAsNew API 폐기 — saveOrUpdateByContent 자동 dedup
  const autoSave = useAutoSaveCalculation({
    taxType: "transfer",
    inputData: formData as unknown as Record<string, unknown>,
    resultData: isResult ? (result as unknown as Record<string, unknown>) : null,
    // 국외는 폼 전역 양도일이 없다 — 자산별 양도일 중 가장 늦은 날(결과의 appliedLawDate와 같다)
    taxLawVersion: transferTaxLawVersion(formData) || new Date().toISOString().split("T")[0],
    clientId: activeClientId,
  });

  // 수동 저장 — 자동저장과 별개로 사용자가 원할 때 즉시 이력 저장(갱신)
  const [saveMessage, setSaveMessage] = useState<SaveToastMessage | null>(null);
  const recordCount = useRecordCount(result);
  const handleManualSave = async () => {
    setSaveMessage(null);
    try {
      const outcome = await runTransferManualSave({
        form: formData as unknown as Record<string, unknown>,
        result,
        clientId: activeClientId ?? null,
      });
      setSaveMessage(formatTransferSaveMessage(outcome, recordCount));
    } catch (e) {
      setSaveMessage(
        formatTransferSaveMessage(e instanceof Error ? e : new Error(String(e)), recordCount),
      );
    }
  };

  // 잘못된 step 상태 복구: currentStep >= totalSteps인데 result가 없으면 step 0으로 리셋
  useEffect(() => {
    if (currentStep >= totalSteps && !result) {
      setStep(0);
    }
  }, [currentStep, totalSteps, result, setStep]);

  // 신고일·양도일 변경 시 가산세 필드 cross-field 파생.
  // memory `feedback_useeffect_store_mirror_forbidden` — useEffect→store 미러링 금지.
  // onChange 핸들러에서 직접 파생(아래 handleFormChange). 로드 시점 보정은 migrateLegacyForm에서 처리.
  // assets 패치도 본다 — transferType(부담부증여) 변경 시 신고기한이 2↔3개월로 바뀜 (§105①3호).
  // 다른 자산 입력은 빈 패치다 — 사용자가 정한 가산세 ON·OFF를 건드리지 않는다.
  const updateFormAndInvalidate = useCallback(
    (patch: Partial<typeof formData>) => {
      if (patchInvalidatesDeterminedTax(patch)) setCalcDeterminedTax(null);
      // 가산세 결과는 어느 쪽이 바뀌어도 낡는다 — 결정세액·가산세 입력 둘 다 반영하므로.
      setPenaltyResult(null);
      setServerIssues([]);
      // 계산 결과도 낡는다 — 남겨 두면 사이드바가 옛 엔진 값을 보이고(첫 자산 삭제 시엔 지운 자산의 값이 새 첫 행에 붙는다 — 결과의
      // 첫 행은 assetId가 아니라 "primary"로 매칭), 「저장」이 고친 입력 + 옛 결과를 최종본으로 남긴다. 결과 화면은 「계산하기」로만
      // 열리고 매번 다시 계산하므로 잃는 값은 없다. 계획서 first-asset-removal-primary-reindex.plan.md §4-3(Q-3 B).
      clearResult();
      updateFormData(patch);
    },
    [updateFormData, clearResult],
  );

  const handleFormChange = useCallback(
    (patch: Partial<typeof formData>) => {
      if ("transferDate" in patch || "filingDate" in patch || "assets" in patch) {
        const nextTransferDate = patch.transferDate ?? formData.transferDate;
        const nextAssets = patch.assets ?? formData.assets;
        const penaltyPatch = penaltyPatchOnFormChange(formData, patch);
        // 양도일을 옮기면 같은 명부 행이 양도일 현재 보유 ↔ 미보유로 바뀐다 — 파생 주택 수 스칼라를 같은 patch에 싣는다.
        // 명부 편집(`HousesListSection.patchHouses`)과 같은 leaf다. onChange 동시 갱신이지 useEffect 미러링이 아니다.
        const rosterPatch =
          "transferDate" in patch
            ? derivedHouseCountPatch(
                patch.houses ?? formData.houses,
                householdFactsKindOf(nextAssets, patch.assetSplitMode ?? formData.assetSplitMode),
                patch.legacyHouseCountPrecedence ?? formData.legacyHouseCountPrecedence ?? false,
                nextTransferDate,
              )
            : {};
        updateFormAndInvalidate({ ...rosterPatch, ...patch, ...penaltyPatch });
      } else {
        updateFormAndInvalidate(patch);
      }
    },
    [formData, updateFormAndInvalidate],
  );

  // 검증 실패 적용 — 오류 목록 일괄 표시 + 첫 오류 입력칸으로 이동(계획서 Q-2=a).
  //   입력칸을 못 찾으면 종전처럼 첫 자산 오류 카드로 후퇴한다.
  function failWithIssues(step: number, list: ValidationIssue[]) {
    setFailed((f) => ({ step, seq: (f?.seq ?? 0) + 1 }));
    const firstAsset = list.find((it) => it.assetIndex != null && it.step === 0);
    if (list[0]) jumpToIssue(list[0], firstAsset?.assetIndex);
  }

  // 입력칸(field) → 없으면 자산 카드 → 없으면 그대로(계획서 D-4).
  // setStep·카드 펼침(D-5) 리렌더 후 대상이 표시되도록 한 틱 뒤에 찾는다.
  function jumpToIssue(issue: ValidationIssue, fallbackAssetIndex = issue.assetIndex) {
    setTimeout(() => {
      if (jumpToIssueField(issue)) return;
      if (fallbackAssetIndex == null) return;
      document
        .querySelector(`[data-asset-card-index="${fallbackAssetIndex}"]`)
        // start — 카드 머리의 오류 배너가 보이도록(`center`는 전부 펼친 긴 카드의 배너를 잘랐다).
        //   카드 루트 `scroll-mt-24`가 sticky 앱 헤더 높이를 비켜 준다.
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  /** 계산 오류 표시 — 서버 400이 입력칸을 짚으면 목록 항목으로 옮겨 그 칸으로 이동한다(첫 칸은 바로 이동). */
  function showCalcError(e: unknown, fallback: string) {
    const redev = redevSettlementServerIssues(e);
    const found = redev.length > 0 ? redev : e instanceof ForeignCalcError ? e.issues : [];
    // 청산금 차단은 목록 항목이 같은 문장을 내므로 문구를 따로 두지 않는다
    setError(redev.length > 0 ? null : e instanceof Error ? e.message : fallback);
    if (found.length === 0) return;
    setServerIssues(found);
    if (redev.length > 0) setStep(found[0].step);
    jumpToIssue(found[0]);
  }

  function clearError() {
    setError(null);
    setFailed(null);
    setServerIssues([]);
  }

  // 스텝 이동 시 새 단계의 맨 위(①번 카드)가 기본으로 보이도록 최상단 스크롤.
  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleNext() {
    const list = collectWizardStepIssues(currentStep, formData, filingUnitCorrection, isEmbeddedInMulti);
    if (list.length > 0) { failWithIssues(currentStep, list); return; }
    clearError();
    setStep(currentStep + 1);
    scrollToTop();
  }

  function handleBack() {
    clearError();
    // step 0에서는 `WizardBackNav`가 `onBack`을 부르지 않는다 — `WizardNav.tsx:56`이
    // HomeButton을 직접 렌더한다(anchor: `__tests__/components/wizard-nav.test.tsx:46`).
    // 종전의 `router.push("/")`는 그래서 **도달하지 않는 홈 이동**이었다 — 읽는 사람에게
    // 「step 0 뒤로가기 = 홈」이라 오독시켰다. 경계 가드만 남긴다.
    // 임베드 가드(`!isEmbeddedInMulti`)도 같은 이유로 도달하지 않았다 — 다건 step 0은
    // `:637`이 「자산 목록으로」 NavButton으로 분기한다(R03).
    if (currentStep === 0) return;
    setStep(currentStep - 1);
    scrollToTop();
  }

  // 모든 step을 재검증 — 단계 탭은 검증 없이 이동하므로(자유 이동), 이 화면을 떠나는 마지막 버튼이 관문이다.
  // 실패하면 첫 실패 step으로 옮겨 오류를 띄우고 false.
  function passesAllSteps(): boolean {
    for (let s = 0; s < totalSteps; s++) {
      const list = collectWizardStepIssues(s, formData, filingUnitCorrection, isEmbeddedInMulti);
      if (list.length > 0) {
        setStep(s); // 검증 실패 step으로 자동 이동 (사용자가 어디서 누락됐는지 즉시 인지)
        failWithIssues(s, list); // 오류 목록 + 자동 스크롤
        return false;
      }
    }
    return true;
  }

  async function handleSubmit() {
    clearError();
    // 최종 제출 가드 — 사용자가 자유 이동·필드 비우기 후 마지막 step에서 "계산하기" 시 우회 차단.
    // step 0 (자산·취득 정보)이 가장 critical — redev settlementSaleDate, useEstimated PHD 등 entry 검증.
    if (!passesAllSteps()) return;
    setIsLoading(true);
    try {
      // 국외는 전용 호출(④) — 국내 `callTransferTaxAPI`는 국외 폼이면 던진다(빈 국내 자산이 조용히 계산되는 것을 막는다)
      const res = isForeign ? await callForeignRealEstateAPI(formData) : await callTransferTaxAPI(formData);
      setResult(res);
      setStep(totalSteps); // 결과 화면

      // 단건 계산 완료 시 multi-store.properties[0]에 자동 백업.
      // 사용자가 이후 "동일연도 다른 양도건 계산하기"를 눌러도, 또는 직접 /multi로 이동해도 자산1 데이터가 보존된다.
      // 다건 임베드(isEmbeddedInMulti)일 때는 multi 흐름이 이미 properties를 관리하므로 백업하지 않는다.
      //
      // 🔴 Q28 — 종전에는 `multiStore.reset()`을 **무조건** 불렀다. 다건에서 자산 3건을 입력해
      //    두고(계산 전) 단건에서 「세금 계산하기」를 한 번 누르면 그 3건이 경고·확인 없이
      //    전부 사라졌다. 백업의 편의가 사용자 실입력보다 우선할 수는 없다.
      //    ⇒ **비어 있거나, 지금 이 세션이 만든 백업일 때만** 덮어쓴다.
      // 매수자 부담 양도소득세 합산은 다건이 받지 않는다 — 옮기면 다건 계산이 막힌다.
      if (!isEmbeddedInMulti && !isForeign && !buyerPaidTaxOn(formData) && !multiHasUserWork()) {
        autoBackupPropertyIdRef.current = backupSingleToMulti(formData);
      } else if (!isEmbeddedInMulti && autoBackupPropertyIdRef.current && buyerPaidTaxOn(formData) && !multiHasUserWork()) {
        // 켜기 전 계산이 남긴 자동 백업 — 두면 다건 화면이 매매대금만으로 계산한다. 사용자 입력이 있으면 건드리지 않는다.
        useMultiTransferStore.getState().reset();
        autoBackupPropertyIdRef.current = null;
      }

      // 이력 저장은 로컬 IndexedDB(useAutoSaveCalculation)에서 처리 — 서버 저장 제거(로컬 일원화)
    } catch (e: unknown) {
      showCalcError(e, "계산 중 오류가 발생했습니다.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePenaltyCalc() {
    clearError();
    setIsPenaltyLoading(true);
    try {
      await runPenaltyCalc(formData, {
        setDeterminedTax: setCalcDeterminedTax,
        // PEN-C — 완납 0이 자동으로 읽히지 않게 산정 방식도 함께 저장한다(기납부가 없으면 자동)
        setUnpaidTax: (v) => updateFormData({ unpaidTax: v, unpaidTaxMode: filledUnpaidTaxMode(formData.priorPaidTax) }),
        setPenaltyResult,
        setError,
      }, { embeddedInMulti: isEmbeddedInMulti });
    } catch (e: unknown) {
      showCalcError(e, "가산세 계산 중 오류가 발생했습니다.");
    } finally {
      setIsPenaltyLoading(false);
    }
  }

  function handleReset() {
    reset();
    clearError();
    setPenaltyResult(null);
    // 🔴 종전에는 이 줄이 없어 「초기화」 후 새 건을 입력해도 **옛 결정세액**이 남았다.
    setCalcDeterminedTax(null);
  }

  // 단건 결과 화면의 "동일연도 다른 양도건 계산하기" 버튼 핸들러.
  // 단건 입력값을 다건 store의 자산1로 이전하고 빈 자산2를 추가한 뒤 다건 페이지로 이동.
  // 자산1은 보존되며 사용자는 곧장 자산2 입력으로 넘어간다.
  const performContinueToMulti = useCallback(
    () => continueToMulti(formData, (href) => router.push(href)),
    [formData, router],
  );

  /**
   * Q28 — 이 경로도 `multiStore.reset()`으로 다건 작업을 통째로 지운다. 단건 백업과 달리
   * 사용자가 **명시적으로 누른** 버튼이므로 차단하지 않고 폐기 확인만 받는다.
   * (window.confirm 금지 — 메모리 `feedback_dialog_data_discard_confirm`)
   */
  const handleContinueToMulti = useCallback(() => {
    if (multiHasUserWork()) {
      setDiscardMultiOpen(true);
      return;
    }
    performContinueToMulti();
  }, [multiHasUserWork, performContinueToMulti]);

  const stepComponentsAll = [
    <Step1Entry
      key={0}
      form={formData}
      onChange={handleFormChange}
      assetErrors={currentStep === 0 ? assetErrors : undefined}
      onInvalidateResult={clearResult}
      embeddedInMulti={isEmbeddedInMulti}
      filingUnitCorrection={filingUnitCorrection}
      getLatestAssets={() => useCalcWizardStore.getState().formData.assets}
    />,
    <Step4 key={1} form={formData} onChange={updateFormAndInvalidate} />,
    <Step5 key={2} form={formData} onChange={updateFormAndInvalidate} embeddedInMulti={isEmbeddedInMulti} />,
    <Step6 key={3} form={formData} onChange={updateFormAndInvalidate} determinedTax={calcDeterminedTax} filingUnitCorrection={filingUnitCorrection} />,
  ];
  const stepComponents = stepComponentsAll;

  // 단계별 완료/주의 배지 — 오류 0건이면 complete(✓), 지나친 단계에 오류 있으면 attention(!),
  // 아직 도달 전이면 neutral(번호). collectStepIssues와 동일 규칙으로 handleNext 차단과 일관.
  // (상속세 PR#139 패턴 — InheritanceTaxForm stepStatuses)
  const stepStatuses = useMemo<StepStatus[]>(
    () =>
      STEPS.map((_, i) => {
        const hasError = collectWizardStepIssues(i, formData, filingUnitCorrection, isEmbeddedInMulti).length > 0;
        if (hasError) return i < currentStep ? "attention" : "neutral";
        return i <= currentStep ? "complete" : "neutral";
      }),
    [formData, currentStep, filingUnitCorrection, isEmbeddedInMulti, STEPS],
  );

  // 비차단 경고 (미래 양도일 등) — handleNext/handleSubmit를 막지 않는 amber 배너. 차단 흐름과 독립.
  const warnings = useMemo<ValidationIssue[]>(
    () => collectStepWarnings(currentStep, formData),
    [currentStep, formData],
  );

  const sidebarSteps: WizardSidebarStep[] = STEPS.map((label, i) => ({
    label,
    status:
      i === currentStep
        ? "active"
        : stepStatuses[i] === "attention"
          ? "attention"
          : stepStatuses[i] === "complete"
            ? "done"
            : "todo",
    onClick: () => { clearError(); setStep(i); scrollToTop(); },
  }));

  // 국외는 전용 합계(⑥) — 국내 요약(assets[0] 기반)을 국외 폼에 보이지 않는다
  const sidebarSummaryContent = isForeign
    ? <ForeignSidebarSummary summary={foreignSummary} />
    : <TransferSidebarSummary summary={perAssetSummary} />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <CorrectionModeBanner
        amendmentMode={formData.amendmentMode}
        correctionKind={formData.correctionKind}
      />
      {/* 헤더 */}
      <div className="mb-6 print:hidden">
        <p className="text-xs text-muted-foreground mb-1">한국 부동산 세금 계산기</p>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">양도소득세 계산기</h1>
          <div className="flex items-center gap-2">
            {/* onBeforeNavigate: 결과서 홈 이동 시 setStep(0)→isResult=false로 stale 결과 숨김(결과 step은 indicator 너머·입력 보존) */}
            <HomeButton confirmMessage="홈으로 이동하면 현재 입력 중인 값이 유지된 채 페이지를 떠납니다.&#10;계속하시겠습니까?" onBeforeNavigate={() => { if (isResult) setStep(0); }} />
            {/* 결과 화면 → 마지막 입력 단계(가산세)로 / 입력 단계(1단계~) → 직전 단계로 복귀. 1단계(자산 목록)는 제외(홈으로가 대신). */}
            {(isResult || currentStep > 0) && (
              <NavButton
                direction="prev"
                label="이전"
                onClick={() => { setStep(isResult ? totalSteps - 1 : currentStep - 1); clearError(); }}
                aria-label="이전 단계로 이동"
              />
            )}
            <SaveButton onSave={handleManualSave} />
            <ResetButton onReset={handleReset} />
          </div>
        </div>
      </div>

      <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />

      {/* Q28 — 「동일연도 다른 양도건」이 작업 중인 다건 세션을 지우기 전 확인 */}
      <ConfirmDialog
        open={discardMultiOpen}
        onOpenChange={setDiscardMultiOpen}
        title="작업 중인 동일연도 합산 입력을 지울까요?"
        description="동일연도 합산에 입력해 둔 양도 건이 모두 삭제되고, 지금 계산한 건이 「양도 1번」이 됩니다. 이 동작은 되돌릴 수 없습니다."
        confirmLabel="삭제하고 이동"
        destructive
        onConfirm={performContinueToMulti}
      />

      {isResult && result ? (
        result.mode === "foreign" ? (
          <ForeignRealEstateResultView
            result={result.result}
            foreignAssets={formData.foreignAssets}
            onBack={() => { setStep(totalSteps - 1); clearError(); }}
            onGoToFirst={() => { setStep(0); clearError(); }}
            onReset={handleReset}
          />
        ) : result.mode === "single" ? (
          <>
            <TransferTaxResultView
              result={result.result}
              savedId={autoSave.savedId ?? undefined}
              onReset={handleReset}
              onBack={() => {
                setStep(totalSteps - 1);
                clearError();
              }}
              onGoToFirst={() => {
                setStep(0);
                clearError();
              }}
              showMultiTransferButton={!isEmbeddedInMulti && !buyerPaidTaxOn(formData)}
              onContinueToMulti={handleContinueToMulti}
              formData={formData}
            />
          </>
        ) : result.mode === "mixed-use" ? (
          <div className="space-y-4">
            <MixedUseResultCard breakdown={result.result} formData={formData} />
            {/* 결과 화면 하단 네비게이션 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 mt-4 print:hidden">
              <NavButton
                direction="prev"
                label="처음으로 (자산 목록)"
                onClick={() => { setStep(0); clearError(); }}
              />
              <div className="flex items-center gap-2">
                <NavButton
                  direction="prev"
                  label="이전 (가산세)"
                  onClick={() => { setStep(totalSteps - 1); clearError(); }}
                />
                {/* Q25 ② — 종전에는 native 버튼이 **확인 없이** 전체 입력을 지웠다
                    (sessionStorage까지 갱신되어 되돌릴 수 없다). 다른 결과뷰와 같은 공용
                    컴포넌트로 통일한다. */}
                <RestartFromScratchButton onReset={handleReset} />
              </div>
            </div>
          </div>
        ) : (
          <>
          <BundledAllocationCard
            apportionment={(result as import("@/lib/calc/transfer-tax-api").BundledTransferResult).apportionment}
            aggregated={(result as import("@/lib/calc/transfer-tax-api").BundledTransferResult).aggregated}
            transferBurdenedGiftBreakdown={
              (result as import("@/lib/calc/transfer-tax-api").BundledTransferResult).transferBurdenedGiftBreakdown
            }
            formData={formData}
            ownershipMap={
              // 지분 단계취득 자산의 결과 카드에 "지분 X%" 라벨 표시용 propertyId → ratio 매핑.
              // assets[0] propertyId는 route.ts에서 "primary"로 고정. assets[i>0]은 assetId 그대로.
              new Map(
                formData.assets.map((a, idx) => {
                  const propertyId = idx === 0 ? "primary" : a.assetId;
                  const numerator = parseFloat(a.ownershipNumerator || "100");
                  const denominator = parseFloat(a.ownershipDenominator || "100");
                  return [propertyId, { numerator, denominator }] as const;
                }),
              )
            }
            onBack={() => {
              setStep(STEPS.length - 1);
              clearError();
            }}
            onReset={handleReset}
          />
          </>
        )
      ) : (
        <>
          {/* 모바일: 상단 가로 진행 바 */}
          <div className="lg:hidden mb-6">
            <StepIndicator
              steps={Array.from(STEPS)}
              current={currentStep}
              stepStatus={stepStatuses}
              onStepClick={(i) => {
                if (i === currentStep) return;
                clearError();
                setStep(i);
              }}
            />
          </div>

          <div className="lg:grid lg:grid-cols-[11rem_1fr] lg:gap-8">
            {/* 사이드바 (데스크톱) — 폭 11rem(기존 16rem 대비 ≈30%↓) */}
            <WizardSidebar
              title="양도소득세"
              steps={sidebarSteps}
              summaryContent={sidebarSummaryContent}
              className="w-44"
            />

            {/* 본문 */}
            <main className="min-w-0">
              {/* 단계 제목 */}
              <h2 className="text-lg font-semibold mb-4">
                {STEP_TITLES[currentStep]}
              </h2>

              {/* 비차단 경고 배너 (미래 양도일 등) — 진행은 허용 */}
              <StepWarningBanner warnings={warnings} />

              {/* 증여 후 우회양도 판정용 표지 — 이력 키만 가른다(세액 불변). 다건 키는 이 표지를 읽지 않아 숨김 */}
              {currentStep === 0 && !isEmbeddedInMulti && (
                <GiftResaleDonorBasisToggle
                  checked={formData.giftResaleDonorBasis}
                  onCheckedChange={(v) => updateFormData({ giftResaleDonorBasis: v })}
                />
              )}

              {/* 폼 내용 */}
              <div className="min-h-[280px]">
                {stepComponents[currentStep]}
              </div>

          {/* 가산세 계산 결과 인라인 카드 */}
          {isLastStep && penaltyResult && (
            <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
              <p className="text-sm font-semibold text-primary">가산세 계산 결과</p>
              {penaltyResult.filingPenalty && (
                <div className="space-y-1 text-sm">
                  <p className="font-medium text-muted-foreground">신고불성실가산세</p>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">납부세액 기준</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">{penaltyResult.filingPenalty.penaltyBase.toLocaleString("ko-KR")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">적용 세율</span>
                    <span>{(penaltyResult.filingPenalty.penaltyRate * 100).toFixed(0)}%</span>
                  </div>
                  <div className="flex justify-between font-medium">
                    <span>신고불성실가산세</span>
                    <span className="font-mono tabular-nums whitespace-nowrap text-destructive">{penaltyResult.filingPenalty.filingPenalty.toLocaleString("ko-KR")}</span>
                  </div>
                  {penaltyResult.filingPenalty.lateFilingNotice && <p className="text-xs text-muted-foreground">{penaltyResult.filingPenalty.lateFilingNotice}</p>}
                </div>
              )}
              {penaltyResult.delayedPaymentPenalty && (
                <div className="space-y-1 text-sm border-t border-border/40 pt-3">
                  <p className="font-medium text-muted-foreground">지연납부가산세</p>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">미납세액</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">{penaltyResult.delayedPaymentPenalty.unpaidTax.toLocaleString("ko-KR")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">경과일수</span>
                    <span>{penaltyResult.delayedPaymentPenalty.elapsedDays}일</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">일 이자율</span>
                    <span>{(penaltyResult.delayedPaymentPenalty.dailyRate * 100).toFixed(3)}%</span>
                  </div>
                  <div className="flex justify-between font-medium">
                    <span>지연납부가산세</span>
                    <span className="font-mono tabular-nums whitespace-nowrap text-destructive">{penaltyResult.delayedPaymentPenalty.delayedPaymentPenalty.toLocaleString("ko-KR")}</span>
                  </div>
                  {/* 납부일을 적었으면 납부일 칸이 이미 알린다 */}
                  {!formData.actualPaymentDate && penaltyResult.delayedPaymentPenalty.notice && <p className="text-xs text-muted-foreground">{penaltyResult.delayedPaymentPenalty.notice}</p>}
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span>가산세 합계</span>
                <span className="font-mono tabular-nums whitespace-nowrap text-destructive">{penaltyResult.totalPenalty.toLocaleString("ko-KR")}</span>
              </div>
            </div>
          )}

          {/* 에러 메시지 — 검증 오류 일괄 목록(issues) + API 오류(error). 하단 sticky(D-1) */}
          <ValidationIssuePanel
            key={failed?.seq ?? 0}
            issues={panelIssues}
            error={error}
            onIssueClick={(it) => jumpToIssue(it)}
            onRetry={isLastStep ? () => { clearError(); handleSubmit(); } : undefined}
          />

          {/* 네비게이션 — 뒤로가기(항상) + 다음/계산 */}
          <div className="mt-6 space-y-2">
            {isLastStep && formData.enablePenalty && !filingUnitCorrection && !isForeign && (
              <div className="flex justify-end">
                <CtaButton
                  tone="outline"
                  onClick={handlePenaltyCalc}
                  disabled={isPenaltyLoading}
                >
                  {isPenaltyLoading ? "계산 중..." : "가산세 계산하기"}
                </CtaButton>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              {/* 🔴 임베드 시 step 0은 **자산 목록으로** 돌아간다(R03). `WizardBackNav`는
                     isFirstStep에서 `onBack`을 부르지 않고 HomeButton을 렌더하므로
                     (`WizardNav.tsx:56`) 그대로 두면 다건 흐름을 벗어난다. `handleBack`
                     안에서는 막을 수 없다 — 애초에 호출되지 않기 때문이다. */}
              {isEmbeddedInMulti && currentStep === 0 && onBackToList ? (
                <NavButton
                  direction="prev"
                  label="자산 목록으로"
                  onClick={() => { clearError(); onBackToList(); }}
                />
              ) : (
                <WizardBackNav isFirstStep={currentStep === 0} onBack={handleBack} />
              )}
              {isLastStep ? (
                isEmbeddedInMulti ? (
                  <div className="flex gap-2">
                    <CtaButton
                      tone="outline"
                      onClick={() => {
                        // 다건 편집도 단건 「세금 계산하기」처럼 전 단계를 본다 — 종전엔 현재 단계(가산세)만 봐서
                        // 단계 탭으로 건너뛴 1단계 누락(소재지·동·호)이 계산까지 갔다(계획서 M2)
                        if (!passesAllSteps()) return;
                        clearError();
                        onSaveAndAddNext?.();
                      }}
                    >
                      + 양도 건 추가
                    </CtaButton>
                    <CtaButton
                      onClick={() => {
                        // 다건 편집도 단건 「세금 계산하기」처럼 전 단계를 본다 — 종전엔 현재 단계(가산세)만 봐서
                        // 단계 탭으로 건너뛴 1단계 누락(소재지·동·호)이 계산까지 갔다(계획서 M2)
                        if (!passesAllSteps()) return;
                        clearError();
                        onSaveAndGoToSettings?.();
                      }}
                    >
                      공통 설정으로 →
                    </CtaButton>
                  </div>
                ) : (
                  <CtaButton onClick={handleSubmit} disabled={isLoading}>
                    {isLoading ? "계산 중..." : "세금 계산하기"}
                  </CtaButton>
                )
              ) : (
                <NavButton direction="next" label="다음" onClick={handleNext} />
              )}
            </div>
            </div>
          </main>
          </div>
        </>
      )}
    </div>
  );
}
