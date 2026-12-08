"use client";

import { useEffect, useState } from "react";
import { StepIndicator } from "@/components/calc/StepIndicator";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { runPropertyManualSave, formatPropertySaveMessage } from "@/components/calc/property-tax-save-handler";
import { useRecordCount } from "@/components/calc/shared/save-handler-builders";
import { SaveButton } from "@/components/calc/shared/SaveButton";
import { RestartFromScratchButton } from "@/components/calc/shared/RestartFromScratchButton";
import { NavButton, CtaButton, WizardBackNav } from "@/components/calc/shared/WizardNav";
import { SaveToast, type SaveToastMessage } from "@/components/calc/shared/SaveToast";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { INITIAL_FORM, validateStep, firstInvalidStep, callPropertyTaxAPI, type FormState } from "./property/shared";
import { Step0 } from "./property/Step0";
import { Step1 } from "./property/Step1";
import { Step2SeparateAggregate } from "./property/Step2SeparateAggregate";
import { Step2Separated } from "./property/Step2Separated";
import { Step3 } from "./property/Step3";
import type { PropertyTaxResult } from "@/lib/tax-engine/types/property.types";

export function PropertyTaxForm() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PropertyTaxResult | null>(null);
  /** 토지 전용 단가 (StandardPriceInput 내부 상태 유지용) */
  const [publishedPricePerSqm, setPublishedPricePerSqm] = useState("");

  const { activeClientId } = useProfessionalStore();

  // 이력 「이 조건으로 재계산」·「편집」 hydration — 마운트 시 1회, sessionStorage 키 즉시 소비
  // (증여·상속세와 같은 패턴 · `lib/calc/history-resume-entry.ts`). 옛 이력의 누락 칸은 INITIAL_FORM 기본값으로 채운다.
  // `buildingStdSnapshots`는 폼 칸이 아니다 — 재개 진입점이 스냅샷 store로 따로 복원한다.
  useEffect(() => {
    const raw = sessionStorage.getItem("propertyTaxResumeInput");
    if (!raw) return;
    sessionStorage.removeItem("propertyTaxResumeInput");
    try {
      const { buildingStdSnapshots: _snapshots, ...saved } = JSON.parse(raw) as Partial<FormState> & {
        buildingStdSnapshots?: unknown;
      };
      void _snapshots;
      setForm({ ...INITIAL_FORM, ...saved });
      setStep(0);
    } catch {
      // JSON 파싱 실패 시 무시 (빈 폼 유지)
    }
  }, []);

  // 로컬 이력 자동 저장 — 결과 화면 진입 시 1회
  const autoSave = useAutoSaveCalculation({
    taxType: "property",
    inputData: form as unknown as Record<string, unknown>,
    resultData: result ? (result as unknown as Record<string, unknown>) : null,
    taxLawVersion: `${new Date().getFullYear()}-06-01`, // 재산세 과세기준일
    clientId: activeClientId,
  });

  // 수동 저장 — 자동저장과 별개로 사용자가 원할 때 즉시 이력 저장(갱신)
  const [saveMessage, setSaveMessage] = useState<SaveToastMessage | null>(null);
  const recordCount = useRecordCount(result);
  const handleManualSave = async () => {
    setSaveMessage(null);
    try {
      const outcome = await runPropertyManualSave({
        form: form as unknown as Record<string, unknown>,
        result,
        clientId: activeClientId ?? null,
      });
      setSaveMessage(formatPropertySaveMessage(outcome, recordCount));
    } catch (e) {
      setSaveMessage(
        formatPropertySaveMessage(e instanceof Error ? e : new Error(String(e)), recordCount),
      );
    }
  };

  const needsLandDetail =
    form.objectType === "land" &&
    (form.landTaxType === "separate_aggregate" || form.landTaxType === "separated");

  const visibleStepLabels: string[] = (() => {
    if (form.objectType === "land") {
      return needsLandDetail
        ? ["기본 정보", "토지 분류", "토지 상세", "전년도 세액"]
        : ["기본 정보", "토지 분류", "전년도 세액"];
    }
    // 주택은 세부담상한 미적용(§122 단서) — 전년도 세액 입력 단계가 확인 단계로 대체
    return form.objectType === "housing"
      ? ["기본 정보", "확인"]
      : ["기본 정보", "전년도 세액"];
  })();

  const displayStep = (() => {
    if (form.objectType === "land") {
      if (needsLandDetail) return Math.min(step, 3);
      if (step === 0) return 0;
      if (step === 1) return 1;
      return 2;
    }
    return step === 0 ? 0 : 1;
  })();

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  }

  function onChange(d: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...d }));
    setError(null);
  }

  function handleBack() {
    setError(null);
    // step 0에서는 `WizardBackNav`가 `onBack`을 부르지 않는다 — `WizardNav.tsx:56`이
    // HomeButton을 직접 렌더한다(anchor: `__tests__/components/wizard-nav.test.tsx:46`).
    // 종전의 `router.push("/")`는 그래서 **도달하지 않는 홈 이동**이었다 — 읽는 사람에게
    // 「step 0 뒤로가기 = 홈」이라 오독시켰다. 경계 가드만 남긴다.
    if (step === 0) return;
    if (step === 3) {
      if (form.objectType !== "land") { setStep(0); return; }
      setStep(needsLandDetail ? 2 : 1);
      return;
    }
    setStep((s) => s - 1);
  }

  async function handleNext() {
    setError(null);

    if (step === 0) {
      const err = validateStep(0, form);
      if (err) { setError(err); return; }
      setStep(form.objectType === "land" ? 1 : 3);
      return;
    }

    if (step === 1) {
      const err = validateStep(1, form);
      if (err) { setError(err); return; }
      setStep(needsLandDetail ? 2 : 3);
      return;
    }

    if (step === 2) {
      const err = validateStep(2, form);
      if (err) { setError(err); return; }
      setStep(3);
      return;
    }

    if (step === 3) {
      // 계산 직전 재검증(UQ-6·UQ-12) — 거치는 단계 전체(0 → 토지 1·2 → 3)를 다시 검사한다. StepIndicator로
      // 단계를 건너뛴 경로도 서버 400(일반 문구)이 아니라 그 단계의 구체 오류로 막고, 첫 실패 단계로 돌아간다.
      const invalid = firstInvalidStep(form);
      if (invalid) {
        setError(invalid.message);
        if (invalid.step !== 3) setStep(invalid.step);
        return;
      }
      await runCalculation();
      return;
    }
  }

  async function runCalculation() {
    setLoading(true);
    setError(null);
    try {
      const res = await callPropertyTaxAPI(form);
      setResult(res);
      setStep(4);
    } catch (e) {
      setError(e instanceof Error ? e.message : "계산 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setForm(INITIAL_FORM);
    setResult(null);
    setError(null);
    setStep(0);
  }

  // 결과 화면 → 첫 입력 단계 복귀 (폼 값 유지 — 초기화가 아니다)
  function handleGoToFirst() {
    setResult(null);
    setError(null);
    setStep(0);
  }

  // 결과 화면 → 입력 마지막 단계(step 3) 복귀 (폼 값 유지, 결과만 닫음)
  function handleBackToInput() {
    setResult(null);
    setError(null);
    setStep(3);
  }

  if (step === 4 && result) {
    return (
      <div>
        <div className="flex justify-end mb-4">
          <SaveButton onSave={handleManualSave} />
        </div>
        <PropertyTaxResultView result={result} savedId={autoSave.savedId ?? undefined} />
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <NavButton direction="prev" label="뒤로 가기" onClick={handleBackToInput} />
          {/* 규약(components/calc/CLAUDE.md 「네비게이션 규칙」) — 「다시 계산」은 **값을 유지한 채** 입력
              단계로 돌아가는 것이고, 전체 폐기는 확인 Dialog 를 거치는 공용 버튼 전용이다.
              종전엔 「다시 계산하기」에 handleReset 이 달려 있어, 되돌릴 뜻으로 누른 사용자의
              입력이 **확인 한 번 없이** 통째로 사라졌다(양도·상속·증여 결과뷰는 2026-09-05
              Q25·IG-075 에서 이미 정정됐고 재산세만 남아 있었다). */}
          <CtaButton tone="outline" onClick={handleGoToFirst}>다시 계산</CtaButton>
          <RestartFromScratchButton onReset={handleReset} />
          <SaveButton variant="primary" onSave={handleManualSave} />
        </div>
        <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {step > 0 && (
        <div className="flex justify-end">
          <NavButton direction="prev" label="이전" onClick={handleBack} aria-label="이전 단계로 이동" />
        </div>
      )}
      <StepIndicator
        current={displayStep}
        steps={visibleStepLabels}
        onStepClick={(i) => {
          // visible 인덱스 → 실제 step 인덱스 역매핑 (objectType + needsLandDetail 기반)
          if (form.objectType === "land") {
            if (needsLandDetail) {
              setStep(i);
            } else {
              setStep(i === 0 ? 0 : i === 1 ? 1 : 3);
            }
          } else {
            setStep(i === 0 ? 0 : 3);
          }
          setError(null);
        }}
      />

      {step === 0 && (
        <Step0
          form={form}
          onChange={onChange}
          onReset={handleReset}
          publishedPrice={form.publishedPrice}
          onPublishedPriceChange={(v) => update("publishedPrice", v)}
          publishedPricePerSqm={publishedPricePerSqm}
          onPublishedPricePerSqmChange={setPublishedPricePerSqm}
          jibun={form.jibun}
        />
      )}

      {step === 1 && form.objectType === "land" && (
        <Step1 form={form} onChange={onChange} />
      )}

      {step === 2 && form.landTaxType === "separate_aggregate" && (
        <Step2SeparateAggregate form={form} onChange={onChange} />
      )}

      {step === 2 && form.landTaxType === "separated" && (
        <Step2Separated form={form} onChange={onChange} />
      )}

      {step === 3 && (
        <Step3 form={form} onChange={onChange} />
      )}

      {error && (
        <p className="text-sm text-red-700 dark:text-red-400 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-2">
        <WizardBackNav isFirstStep={step === 0} onBack={handleBack} />
        {step === 3 ? (
          <CtaButton onClick={handleNext} disabled={loading}>
            {loading ? "계산 중..." : "재산세 계산하기"}
          </CtaButton>
        ) : (
          <NavButton direction="next" label="다음" onClick={handleNext} disabled={loading} />
        )}
      </div>
    </div>
  );
}
