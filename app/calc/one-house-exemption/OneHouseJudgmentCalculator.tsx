"use client";

/**
 * 1세대1주택 비과세 **판정 메뉴** 오케스트레이터 (P4-2b-2)
 *
 * 4단계: ① 세대 → ② 양도 대상 주택 → ③ 보유 주택·권리 → ④ 판정 결과 — 2026-09 재배치 뒤 순서(라벨 정본은 `components/calc/one-house/judgment-steps.ts` · 2026-11 리뷰 I-18).
 *
 * 패턴은 `StockTransferTaxCalculator`(4단계 마법사 정본). 다른 점은 셋이다:
 *   1. **세액을 계산하지 않는다** — 판정까지다.
 *   2. 주택 수 위젯이 없다 — 명부에서 파생한다(G-1).
 *   3. 이력에 남는 것은 **세액이 아니라 판정**이다(P4-2b-3).
 */
import { useCallback, useMemo, useState } from "react";
import { handoffRemainingInputs } from "@/lib/calc/judgment-handoff-remaining";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { StepIndicator } from "@/components/calc/StepIndicator";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { ResetButton } from "@/components/calc/shared/ResetButton";
import { NavButton, CtaButton, WizardBackNav } from "@/components/calc/shared/WizardNav";
import { JUDGMENT_STEPS, JUDGMENT_RESULT_STEP } from "@/components/calc/one-house/judgment-steps";
import { OneHouseJudgmentSidebar } from "@/components/calc/one-house/OneHouseJudgmentSidebar";
import { Step1 } from "./steps/Step1";
import { Step2 } from "./steps/Step2";
import { Step3 } from "./steps/Step3";
import { Step4 } from "./steps/Step4";
import { jumpToJudgmentError } from "./jump-to-judgment-error";
import { ValidationIssuePanel } from "@/components/calc/transfer/ValidationIssuePanel";
import type { ValidationIssue } from "@/lib/calc/transfer-tax-validate";
import { useOneHouseJudgmentStore } from "@/lib/stores/one-house-judgment-store";
import { useResetOnNewParam } from "@/lib/hooks/use-reset-on-new-param";
import { hasNewParam } from "@/lib/hooks/use-reset-on-new-param";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { callOneHouseExemptionAPI } from "@/lib/calc/one-house-exemption-api";
import { openTransferWithOneHouseFacts } from "@/lib/calc/one-house-judgment-handoff";
import {
  validateAllSteps,
  validateStepByIndex,
} from "@/lib/calc/one-house-exemption-validate";
import { ValidationWarnings } from "@/components/calc/shared/ValidationWarnings";
import { SameDayOrderLine } from "@/components/calc/results/transfer/SameDayOrderLine";
import { RegulatedAreaAssumptionLine } from "@/components/calc/results/transfer/RegulatedAreaAssumptionLine";
import {
  OneHouseAiExtractDialog,
  type OneHouseAiReview,
} from "@/components/calc/one-house/OneHouseAiExtractDialog";
import { OneHouseAiReviewCard } from "@/components/calc/one-house/OneHouseAiReviewCard";
import { OneHouseAiOpinionPanel } from "@/components/calc/one-house/OneHouseAiOpinionPanel";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

/**
 * 🔑 **파일명 ≠ 화면 순서다** — `Step3`(양도 대상)이 2번째, `Step2`(보유 주택)가 3번째 화면이다.
 *
 * 순서를 뒤집은 이유는 미관이 아니라 **데이터 의존 방향**이다. `assets[0].acquisitionDate`·
 * `transferDate`의 유일한 입력 경로가 `Step3`인데 `Step2`가 그 둘을 6곳에서 소비한다
 * (§155① 도출·요건 자동판정·§154① 단서 게이트·§155⑳). 종전 순서에서는 순방향으로 처음
 * 도달한 사용자에게 §155① 블록이 **아예 뜨지 않았다**(`household-house-count.ts:263`
 * `if (!prev) return fallback()` → `TemporaryTwoHouseSection.tsx:123`이 `null`).
 *
 * 파일명을 그대로 둔 것은 이 저장소의 관례다(양도세 계산기도 Step1·Step4·Step5·Step6 ↔ 인덱스
 * 0~3). 유닛 9파일이 `Step2`·`Step3`를 **경로로 import**하고 소스 문자열 anchor 2건이 그 경로를
 * 고정하므로, 이름을 바꾸면 얻는 것 없이 그 전부를 건드리게 된다.
 */

type Props = {
  /** 「원문으로 채우기 (AI)」·「AI 참고 의견」 — 로컬 개발 서버이고 API 키가 있을 때만 서버 페이지가 켠다(하이브리드 AI 검토 도구) */
  aiExtractEnabled?: boolean;
};

export default function OneHouseJudgmentCalculator({ aiExtractEnabled = false }: Props) {
  // atomic selector (무한 루프 방지 — 계산기 store와 같은 규약)
  const currentStep = useOneHouseJudgmentStore((s) => s.currentStep);
  const formData = useOneHouseJudgmentStore((s) => s.formData);
  const storeResult = useOneHouseJudgmentStore((s) => s.result);
  const resultClientId = useOneHouseJudgmentStore((s) => s.resultClientId);
  const error = useOneHouseJudgmentStore((s) => s.error);
  const isLoading = useOneHouseJudgmentStore((s) => s.isLoading);

  const { setStep, updateFormData, setResult, setError, setLoading, reset } = useOneHouseJudgmentStore();

  const activeClientId = useProfessionalStore((s) => s.activeClientId);
  const router = useRouter();

  /**
   * 🔴 **다른 의뢰인이 만든 판정 결과는 쓰지 않는다**(S13-3 · 결정 #39 B) — 결과는 판정을 요청한 시점의 의뢰인(`resultClientId`)과 묶여 있고,
   *    지금 의뢰인과 다르면 표시·자동저장·세액 계산 전달에 쓰지 않는다. 의뢰인을 바꾸는 순간 store가 결과를 비우고 1단계로 보내는 것이
   *    정본 경로다(`one-house-judgment-store.ts`의 구독). 여기는 그 구독이 놓친 경로(다른 의뢰인 몫의 결과가 그대로 남은 경우)를 막는
   *    **표시 단계 방어**다 — `useEffect`로 store에 쓰지 않고 렌더에서 파생한다.
   */
  const result = storeResult !== null && resultClientId !== activeClientId ? null : storeResult;

  /**
   * 🔴 **이 화면을 열기 전부터 있던 결과는 자동저장하지 않는다**(결정 #39 하위 2 가) — 홈 카드(`?new=1`) 재진입은 같은 커밋에서
   *    reset과 저장 효과가 함께 돌아 **옛 결과로 저장**했고(이력에서 지운 판정이 되살아남), 다른 메뉴의 링크로 돌아오는 경로도
   *    같다. 원인이 같은 「화면을 열 때의 저장」이라 한 장치로 막는다: 마운트 시점의 결과 참조를 기억해 두고, 그것과 다른
   *    (= 이 화면에서 새로 판정한) 결과만 저장한다.
   */
  const [resultAtMount] = useState(() => useOneHouseJudgmentStore.getState().result);

  useResetOnNewParam(reset);

  /** AI 추출을 적용한 뒤의 질문·근거 — 화면 상태다(새로고침·초기화로 사라진다). 입력의 정본은 store의 폼이다. */
  const [aiReview, setAiReview] = useState<OneHouseAiReview | null>(null);
  const handleAiApply = useCallback(
    (form: OneHouseJudgmentFormData, review: OneHouseAiReview) => {
      // 지금 입력을 통째로 바꾼다(사용자 결정 2026-10-19) — 초기화 후 추출 폼을 덮는다. reset이 1단계로 보낸다.
      reset();
      updateFormData(form);
      setAiReview(review);
    },
    [reset, updateFormData],
  );

  const validateCurrent = useCallback(
    // 인덱스 → validateStepN 매핑은 validate 모듈이 갖는다(사이드바 배지와 **같은 한 벌**).
    () => validateStepByIndex(formData, currentStep).find((e) => e.severity === "error") ?? null,
    [currentStep, formData],
  );

  /** 「다음」 등이 막혔을 때(`error`) 현재 단계의 차단 오류 — `formData`에서 파생한다. */
  const blockingIssues = useMemo<ValidationIssue[]>(
    () =>
      error && currentStep < JUDGMENT_RESULT_STEP
        ? validateStepByIndex(formData, currentStep)
            .filter((e) => e.severity === "error")
            .map((e) => ({ message: e.message, step: currentStep, field: e.field as ValidationIssue["field"] }))
        : [],
    [error, formData, currentStep],
  );

  /**
   * 경고(`severity: "warning"`) — **파생값이다. store에 넣지 않는다.**
   *
   * 🔑 `error` store 필드에 태우면 안 된다: 그 필드는 「다음」을 눌렀을 때만 채워지는데
   *    경고는 진행을 막지 않으므로 곧바로 `setStep(+1)` → `setError(null)`이 이어져
   *    **띄우자마자 사라진다**. 조건이 성립하는 동안 계속 보여야 하므로 `formData`에서 파생한다.
   *
   * 🔑 결과 단계에서는 **전 단계를 모은다** — 사이드바로 단계를 건너뛴 사용자가 그 단계의
   *    경고를 한 번도 못 보는 경로가 있기 때문이다. 다만 이것이 그 우회 자체를 막지는 않는다
   *    (계획서 §7 F-2는 여전히 열려 있다).
   */
  const stepWarnings = useMemo(
    () =>
      currentStep === JUDGMENT_RESULT_STEP
        ? validateAllSteps(formData)
        : validateStepByIndex(formData, currentStep),
    [formData, currentStep],
  );

  /**
   * 🔴 **앞 단계의 차단 오류를 건너뛰지 못하게 한다** (F-2).
   *
   * 이것이 미관 문제가 아닌 이유: 명부에 **취득일 없는 주택**을 넣으면 ⑧은 막지만 엔진은
   * 그 주택을 **주택 수에서 조용히 뺀다**. ③을 건너뛰고 ④로 점프하면 2주택 과세가
   * **1주택 비과세로 뒤집힌다**(`judgment-step-jump-bypass.predo.anchor.test.tsx` FB-1이
   * 실측으로 고정). 서버는 그 본문을 200으로 받으므로 **클라이언트 관문이 유일한 방어선**이다.
   *
   * 막을 때 **그 단계로 데려간다** — 메시지만 띄우고 제자리에 두면 어디를 고쳐야 할지 모른다.
   * 반환값은 「막았는가」다.
   */
  const blockOnFirstInvalidStep = useCallback(
    (upTo: number): boolean => {
      for (let i = 0; i < upTo && i < JUDGMENT_RESULT_STEP; i++) {
        const first = validateStepByIndex(formData, i).find((e) => e.severity === "error");
        if (!first) continue;
        setError(first.message);
        setStep(i);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return true;
      }
      return false;
    },
    [formData, setError, setStep],
  );

  const handleNext = useCallback(() => {
    const first = validateCurrent();
    if (first) {
      setError(first.message);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setError(null);
    setStep(currentStep + 1);
  }, [validateCurrent, setError, setStep, currentStep]);

  const handleBack = useCallback(() => {
    if (currentStep === 0) return;
    setError(null);
    setStep(currentStep - 1);
  }, [currentStep, setError, setStep]);

  const handleJudge = useCallback(async () => {
    // MHS2612-MS-62 — `?new=1` 재진입 중에는 초기화 전 폼으로 판정하지 않는다(부모 reset effect가 곧 ①로 보낸다). 관문보다 앞.
    if (hasNewParam()) return;
    /*
      🔴 **마지막 관문.** ④에 어떤 경로로 도달했든 판정 불가 입력으로는 판정하지 않는다.
         점프 관문(`onStepClick`)만 두면 경로를 하나 놓칠 때마다 구멍이 다시 생긴다 —
         여기서 막으면 「④에 도달했다」와 무관하게 **구조적으로** 보장된다.
         F-2가 지목한 「`validateAllSteps`에 차단 소비처가 없다」가 바로 이 자리다.
    */
    if (blockOnFirstInvalidStep(JUDGMENT_RESULT_STEP)) return;
    /**
     * 🔴 **응답은 그 응답을 만든 폼에만 귀속된다**(S13-2) — 응답을 기다리는 동안 입력을 바꾸면(결과 단계 이탈 후 명부 수정)
     *    `updateFormData`가 결과를 무효화(`null`)하는데, 늦게 도착한 옛 판정이 `setResult`로 그것을 **덮어** 새 입력의 결과로
     *    표시·자동저장됐다(재진입해도 재판정이 없었다). 요청 시점의 폼 참조(`formData`)와 지금 store의 폼이 다르면 버린다 —
     *    `updateFormData`·`reset`은 항상 새 폼 객체를 만들므로 참조 비교로 충분하다. 로딩은 버려도 푼다(`Step4`가 새 폼으로 재판정).
     */
    /*
      🔴 응답은 그 요청을 **낸 의뢰인**에게만 귀속된다(S13-3) — 판정 중에 의뢰인을 바꾸면 늦게 도착한 응답이 새 의뢰인의 화면·이력에
         들어가면 안 된다. 요청 시점의 의뢰인을 잡아 두고, 응답 시점에 지금 의뢰인과 같을 때만 쓴다. 결과에도 이 값을 묶어 둔다.
    */
    const requestClientId = activeClientId;
    const isCurrent = () =>
      useOneHouseJudgmentStore.getState().formData === formData &&
      useProfessionalStore.getState().activeClientId === requestClientId;
    setLoading(true);
    setError(null);
    try {
      const res = await callOneHouseExemptionAPI(formData);
      if (isCurrent()) setResult(res, requestClientId);
    } catch (e) {
      if (isCurrent()) setError(e instanceof Error ? e.message : "판정에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }, [formData, activeClientId, setLoading, setError, setResult, blockOnFirstInvalidStep]);

  /**
   * 🔑 확인 다이얼로그를 여기서 만들지 않는다 — `ResetButton`이 `ConfirmDialog`를 **내장**한다.
   *    `window.confirm`은 데이터 손실 액션에 금지돼 있고(`no-native-confirm.guard.test.ts` ·
   *    `feedback_dialog_data_discard_confirm`), 실제로 그 가드가 이 코드를 잡았다.
   */
  const handleReset = useCallback(() => {
    reset();
    setAiReview(null);
  }, [reset]);


  const isResult = currentStep === JUDGMENT_RESULT_STEP && result !== null;
  /**
   * 단계 점프 — StepIndicator와 사이드바가 **같은 이것**을 쓴다.
   *
   * 🔑 **뒤로·제자리는 언제나 허용한다.** 고치러 가는 길을 막으면 사용자가 갇힌다.
   * 🔑 앞으로 갈 때만 **건너뛰는 입력 단계**를 검사한다 — 「다음」 버튼과 같은 기준이다.
   *
   * ⚠️ `target > currentStep` 조건은 **오늘은 뮤테이션으로 재지지 않는다**(실측 생존).
   *    `blockOnFirstInvalidStep`이 `i < target`만 보므로 뒤로 갈 때는 검사 대상이 거의 없고,
   *    유일하게 갈리는 ④→③(②가 불완전)은 백스톱 때문에 **도달 불가능한 상태**라서다.
   *    그래도 남긴다 — 이 조건이 없으면 「뒤로가기 자유」가 `upTo` 산식의 **우연**에 기대게 되고,
   *    나중에 그 산식을 넓히는 순간 사용자가 조용히 갇힌다.
   */
  const onStepClick = useCallback(
    (target: number) => {
      /**
       * 🔴 결과 단계의 **제자리 클릭은 아무것도 하지 않는다**(S13-12) — 종전에는 `setError(null)`이 판정 API 오류와 「다시 판정하기」를
       *    지웠는데, `Step4`의 1회 가드(`triggered`)는 그대로라 재판정도 시작되지 않아 「판정을 준비하고 있습니다…」에 고정됐다.
       *    오류는 재시도 버튼과 함께 남아야 한다(`Step4` 오류 분기). 다른 단계를 거쳐 돌아오면 새로 마운트돼 재판정한다.
       */
      if (target === currentStep && currentStep === JUDGMENT_RESULT_STEP) return;
      if (target > currentStep && blockOnFirstInvalidStep(target)) return;
      setError(null);
      setStep(target);
    },
    [currentStep, blockOnFirstInvalidStep, setError, setStep],
  );

  /**
   * 이력 자동저장 (P4-2b-3).
   *
   * 🔑 `resultData`는 **판정이 나온 뒤에만** 싣는다 — 훅은 빈 객체·null이면 저장을 건너뛰므로
   *    입력 중에는 아무것도 남지 않는다(세액 계산기들과 같은 규약).
   * 🔑 `taxLawVersion`은 **양도 예정일**이다 — route가 그 날짜로 세율·법령을 로드하므로
   *    「이 판정이 어느 시점 기준인가」를 되짚는 값이 그것이다(주식 평가가 평가기준일을 쓰는 것과 같다).
   */
  /**
   * 🔑 `savedId`는 **출처 판정 record의 id**다(P5-a). 계산기로 넘길 때 함께 실어 두면 나중에
   *    「이 세액은 어느 판정에서 왔는가」를 되짚을 수 있다. 저장 전(입력 중)에는 `null`이고,
   *    그때는 출처 없이 사실만 넘어간다 — 사실이 넘어가는 것 자체는 막지 않는다.
   */
  // 이 화면에서 새로 만든 결과만 저장 대상이다(`resultAtMount` 주석) — 열기 전부터 있던 결과는 null로 건너뛴다.
  const resultData =
    isResult && result !== resultAtMount ? (result as unknown as Record<string, unknown>) : null;
  const { savedId: lastSavedId, savedFor } = useAutoSaveCalculation({
    taxType: "one_house_exemption",
    inputData: formData as unknown as Record<string, unknown>,
    resultData,
    taxLawVersion: formData.transferDate || new Date().toISOString().split("T")[0],
    clientId: activeClientId,
  });
  /**
   * 🔴 **지금 결과의 저장 id만 출처로 쓴다**(S11-7) — 새 결과가 저장 중이거나 저장이 실패하면 훅의 `savedId`는 직전 판정의
   *    id로 남는다. 그것을 그대로 넘기면 「이 결과로 세액 계산」의 출처가 이전 판정으로 표시된다. 저장 전과 같이 출처 없이
   *    사실만 넘어간다(계산기는 `unknown`으로 읽는다).
   */
  const savedId = resultData !== null && savedFor === resultData ? lastSavedId : null;

  /**
   * 「이 결과로 세액 계산」 (P5-a).
   *
   * 🔑 넘기는 것은 **폼(사실)** 이지 `result`가 아니다 — 계산기는 같은 엔진으로 다시 판정한다(D-3).
   * 🔑 진입은 단일 헬퍼를 거친다. 여기서 store를 직접 쓰고 `router.push`하면 이력 카드·드로어가
   *    두 번 갈라졌던 전례를 그대로 되풀이한다(`transfer-resume-entry.ts` 머리 주석).
   */
  const handleCalculateTax = useCallback(() => {
    void openTransferWithOneHouseFacts(formData, router, savedId ?? undefined);
  }, [formData, router, savedId]);

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">1세대1주택 비과세 판정</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              소득세법 §89①3호 · 시행령 §154·§155 — 세액이 아니라 <b>비과세 여부</b>를 판정합니다
            </p>
          </div>
          <div className="flex items-center gap-2">
            <HomeButton
              confirmMessage="홈으로 이동하면 현재 입력 중인 값이 유지된 채 페이지를 떠납니다. 1세대1주택 비과세 판정과 다주택 중과 판정은 입력을 함께 씁니다.&#10;계속하시겠습니까?"
              onBeforeNavigate={() => {
                if (isResult) {
                  setResult(null);
                  setStep(0);
                }
              }}
            />
            {currentStep > 0 && (
              <NavButton
                direction="prev"
                label="이전"
                onClick={handleBack}
                aria-label="이전 단계로 이동"
              />
            )}
            <ResetButton
              onReset={handleReset}
              confirmMessage="지금까지 입력한 값이 모두 삭제되고 빈 폼으로 돌아갑니다. 1세대1주택 비과세 판정과 다주택 중과 판정은 입력을 함께 씁니다. 이 동작은 되돌릴 수 없습니다."
            />
          </div>
        </div>

        {/* 교차 링크(다주택 중과 판정 계획서 §5.8 D5) — 입력을 함께 쓰므로 그대로 둔 채 같은 사실로 중과를 판정한다(`?new=1` 없음). */}
        <div className="mb-4 flex justify-end">
          <Link
            href="/calc/multi-house-surcharge"
            data-testid="one-house-to-surcharge-link"
            className="text-sm font-medium text-primary hover:underline"
          >
            이 입력으로 다주택 중과 판정 보기 →
          </Link>
        </div>

        {/* 머리줄에 두면 375px에서 홈·초기화 버튼이 세로로 깨진다 — 따로 한 줄 */}
        {aiExtractEnabled && (
          <div className="mb-4 flex justify-end">
            <OneHouseAiExtractDialog form={formData} onApply={handleAiApply} />
          </div>
        )}

        <div className="mb-6">
          <StepIndicator steps={Array.from(JUDGMENT_STEPS)} current={currentStep} onStepClick={onStepClick} />
        </div>

        {aiReview && (
          <OneHouseAiReviewCard
            review={aiReview}
            form={formData}
            // 2026-11 리뷰 D-27 — 결과 단계에서 답하면 결과를 비우기만 하고 재판정이 걸리지 않아 「판정을 준비하고 있습니다…」에 고정됐다 —
            //   결과 단계에서는 바로 답하는 칸 대신 「그 단계에서 입력」 이동만 둔다.
            onAnswer={currentStep === JUDGMENT_RESULT_STEP ? undefined : updateFormData}
            stepNames={JUDGMENT_STEPS}
            onGoToStep={onStepClick}
            onDismiss={() => setAiReview(null)}
          />
        )}

        {/*
          차단 오류는 아래 「다음」 버튼 위의 목록(`ValidationIssuePanel`)이 띄운다.
          결과 화면에서는 번호를 붙이지 않는다: 결과뷰의 섹션 번호는 `nextNo()`가 판정 내용에
          매기는 연번이고, 이것은 **입력에 대한 주의**라 그 연번에 끼우면 판정의 일부로 읽힌다.
        */}
        <ValidationWarnings
          items={stepWarnings}
          title={currentStep === JUDGMENT_RESULT_STEP ? "판정 시 전제된 주의사항" : "확인이 필요합니다"}
          testId="one-house-validation-warnings"
        />

        <div className="flex gap-8">
          <div className="min-w-0 flex-1">
            {currentStep === 0 && <Step1 form={formData} onChange={updateFormData} />}
            {currentStep === 1 && <Step3 form={formData} onChange={updateFormData} />}
            {currentStep === 2 && <Step2 form={formData} onChange={updateFormData} />}
            {/* §154⑨ 같은 날 양도 순서 선택으로 주택 수에서 뺀 주택 — 판정의 근거 사실이다(결정 #40). */}
            {currentStep === JUDGMENT_RESULT_STEP && result && <SameDayOrderLine form={formData} />}
            {/* 법정동코드 없이 주소 문자열로 판정했고 신뢰도가 높지 않으면 그 가정을 알린다(④와 같은 leaf — 계산기 결과와 같은 줄). */}
            {currentStep === JUDGMENT_RESULT_STEP && result && <RegulatedAreaAssumptionLine form={formData} selectWhere="judgment" />}
            {currentStep === JUDGMENT_RESULT_STEP && (
              <Step4
                result={result}
                error={error}
                isLoading={isLoading}
                onJudge={handleJudge}
                onCalculateTax={handleCalculateTax}
                transferDate={formData.transferDate || undefined}
                houses={formData.houses}
                remainingInputs={handoffRemainingInputs(formData)}
              />
            )}
            {/* AI 참고 의견 — 판정이 나온 뒤, 버튼을 누를 때만(로컬 개발 서버 전용 — 원문으로 채우기와 같은 게이트) */}
            {aiExtractEnabled && currentStep === JUDGMENT_RESULT_STEP && result && (
              <OneHouseAiOpinionPanel
                form={formData}
                result={result}
                sourceText={aiReview?.sourceText}
                notes={aiReview?.notes}
              />
            )}

            {/* I-11 — 막힌 단계의 차단 오류 전부. 입력을 고치면 줄어든다. 결과 단계의 오류는 Step4가 직접 띄운다. */}
            <ValidationIssuePanel key={currentStep} issues={blockingIssues} error={null} onIssueClick={jumpToJudgmentError} />

            <div className="mt-8 flex items-center justify-between border-t pt-6">
              <WizardBackNav isFirstStep={currentStep === 0} onBack={handleBack} />
              {currentStep < 2 && (
                <NavButton direction="next" label="다음" onClick={handleNext} />
              )}
              {currentStep === 2 && (
                <CtaButton
                  data-testid="one-house-judge-cta"
                  onClick={() => {
                    const first = validateCurrent();
                    if (first) {
                      setError(first.message);
                      // 오류 배너는 맨 위, 이 버튼은 맨 아래다 — 올리지 않으면 무반응으로 보인다.
                      window.scrollTo({ top: 0, behavior: "smooth" });
                      return;
                    }
                    setError(null);
                    setStep(JUDGMENT_RESULT_STEP);
                    // 판정 호출은 Step4가 마운트되며 1회 실행한다.
                  }}
                >
                  판정 결과 보기
                </CtaButton>
              )}
            </div>
          </div>

          <div className="hidden w-72 flex-shrink-0 lg:block">
            <div className="sticky top-8">
              <OneHouseJudgmentSidebar
                form={formData}
                currentStep={currentStep}
                onStepClick={onStepClick}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
