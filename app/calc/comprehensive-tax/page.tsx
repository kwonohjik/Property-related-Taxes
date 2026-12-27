"use client";

import { ProfessionalClientGate } from "@/components/calc/ProfessionalClientGate";

/**
 * 종합부동산세 계산기 — 4단계 StepWizard (T-16)
 *
 * Step 1: 기본 정보 (1세대1주택, 생년월일, 취득일, 과세연도)
 * Step 2: 주택 목록 (세부담상한 모드·공시가격·직전 공시가격, 면적, 수도권, 합산배제 유형)
 * Step 3: 합산배제 상세 (임대주택·미분양·어린이집·사원용 요건)
 * Step 4: 토지 정보 (종합합산·별도합산, 선택)
 *
 * 세부담상한 직전연도 입력은 2단계 주택 카드에 통합 (직전 공시가격 단일 입력원).
 * 종합부동산세법 §8~§15 기반
 */

import { useState } from "react";
import { NavButton, CtaButton, WizardBackNav } from "@/components/calc/shared/WizardNav";
import { StepIndicator } from "@/components/calc/StepIndicator";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { callComprehensiveApi, validateLandParcels, validateAppurtenantSplit, validateMultiFamily, validatePriorAssessedValue, validateOneHouseConsistency, deriveCorporateClass } from "@/lib/calc/comprehensive-api";
import { validateSection8para4Requirements } from "@/lib/calc/comprehensive-api";
import { validateBlankHouseRows } from "@/lib/calc/comprehensive-api";
import { validateHousingTransitionalCap, isHousingTransitionalCapYear } from "@/lib/calc/comprehensive-housing-transitional-cap";
import { isPriorOneHouseSpecialRateYear } from "@/lib/calc/comprehensive-prior-special-rate";
import { PROPERTY, PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { validateRateCountExclusions } from "@/lib/calc/comprehensive-rate-count";
import { validateRequiredExclusionAndLandInputs } from "@/lib/calc/comprehensive-api";
import { requiredCorporateReqKey } from "@/lib/tax-engine/comprehensive-corporate-class";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { PropertyListInput } from "@/components/calc/PropertyListInput";
import { LandParcelSection } from "@/components/calc/comprehensive/LandParcelSection";
import { ExclusionInfoInput } from "@/components/calc/ExclusionInfoInput";
import { ComprehensiveTaxResultView } from "@/components/calc/results/ComprehensiveTaxResultView";
import { DisclaimerBanner } from "@/components/calc/shared/DisclaimerBanner";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { LoginPromptBanner } from "@/components/calc/shared/LoginPromptBanner";
import { useComprehensiveWizardStore } from "@/lib/stores/comprehensive-wizard-store";
import { useResetOnNewParam } from "@/lib/hooks/use-reset-on-new-param";
import { useAutoSaveCalculation } from "@/lib/storage/use-auto-save-calculation";
import { runComprehensiveManualSave, formatComprehensiveSaveMessage } from "@/components/calc/comprehensive-tax-save-handler";
import { useRecordCount } from "@/components/calc/shared/save-handler-builders";
import { SaveButton } from "@/components/calc/shared/SaveButton";
import { SaveToast, type SaveToastMessage } from "@/components/calc/shared/SaveToast";
import { useProfessionalStore } from "@/lib/stores/professional-store";
import { validateJointRatio, validatePriorResidence, validateResidence, validateResidenceYears } from "@/lib/calc/comprehensive-residence";
import { PriorResidenceYearsField } from "@/components/calc/comprehensive/PriorResidenceFields";
import { getComprehensiveParams } from "@/lib/tax-engine/data/comprehensive-historical";
import { Step1Basic } from "./Step1Basic";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { RecaptureEntryCard } from "@/components/calc/comprehensive-recapture/RecaptureCalculatorLink";

// ============================================================
// 상수
// ============================================================

const STEPS = ["기본 정보", "주택 목록", "합산배제", "토지 정보"];

// ============================================================
// 네비게이션 버튼
// ============================================================

function NavButtons({
  step,
  onPrev,
  onNext,
  nextLabel = "다음",
  isLast = false,
  loading = false,
}: {
  step: number;
  onPrev: () => void;
  onNext: () => void;
  nextLabel?: string;
  isLast?: boolean;
  loading?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pt-4">
      <WizardBackNav isFirstStep={step === 0} onBack={onPrev} />
      {isLast ? (
        <CtaButton onClick={onNext} disabled={loading}>
          {loading ? "계산 중..." : nextLabel}
        </CtaButton>
      ) : (
        <NavButton direction="next" label={nextLabel} onClick={onNext} disabled={loading} />
      )}
    </div>
  );
}

// ============================================================
// Step 2: 주택 목록
// ============================================================

function Step2Properties() {
  const { formData, updateFormData, addProperty, removeProperty, updateProperty } =
    useComprehensiveWizardStore();
  const year = parseInt(formData.assessmentYear) || new Date().getFullYear();
  const showMultiHouseCap = year < 2023;
  // 법인 §9② class 도출 (엔진 헬퍼 단일 진실) — 세부담상한 가시성 분기
  const corporateClass = deriveCorporateClass(formData);
  const isCorporateSpecial = corporateClass === "corporate_special"; // §9②3호: 세부담상한 미적용
  const isCorporateGeneral = corporateClass === "corporate_general"; // §9②1호: 주택 수 무관
  const isCorporateOwner = (formData.taxpayerType ?? "individual") !== "individual"; // 법인(§9② 전 유형) — PropertyListInput isCorporate와 같은 판정
  const capMode = formData.previousYearCapMode ?? "none";
  const isMultiHouse = formData.properties.length > 1;
  // 1세대1주택자 토글 ↔ 일반주택 수 정합성 — 계산 차단 전 조기 안내 (validate와 단일 진실)
  const oneHouseMismatch = validateOneHouseConsistency(formData);

  return (
    <div className="space-y-4">
      <div className="rounded-md bg-muted/30 border px-4 py-3 text-xs text-muted-foreground">
        <p>
          합산배제 신청 주택을 포함한 보유 주택 전체를 입력해주세요.
          합산배제 요건은 다음 단계에서 입력합니다.
        </p>
      </div>

      {/* 1세대1주택자 설정 ↔ 주택 수 불일치 실시간 안내 (rose — 계산 시 차단됨) */}
      {oneHouseMismatch && (
        <div className="rounded-md border border-rose-300 bg-rose-50/70 px-4 py-3 text-xs text-rose-800 space-y-1 dark:text-rose-200 dark:bg-rose-950/40">
          <p className="font-semibold">1세대 1주택자 설정과 주택 수가 맞지 않습니다</p>
          <p>{oneHouseMismatch}</p>
        </div>
      )}

      {/* ⑤ 주택 세부담상한 (직전 공시가격 단일 입력원) — 모드가 각 주택 카드 직전공시 표시·전송 제어.
          "모드 토글은 영향 필드 직전" 원칙: 모드가 주택 목록 위. */}
      {!isCorporateSpecial ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20 p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">공통 설정 · 모든 주택에 적용</p>
          {/* 당해 조정대상지역 2주택 (구법 < 2023) — 당해연도 세율·상한 분기 */}
          {showMultiHouseCap && !isCorporateGeneral && (
            <ToggleCard
              tone="rose"
              title="조정대상지역 2주택 이상 (당해연도)"
              description={`세부담 상한 300% 적용 (종합부동산세법 §10② 구법 — ${year} 귀속 이전)\n3주택 이상은 주택 수로 자동 적용됩니다 — 이 토글은 조정대상지역 2주택 보유 시에만 켜세요`}
              checked={formData.isMultiHouseInAdjustedArea}
              onCheckedChange={(v) => updateFormData({ isMultiHouseInAdjustedArea: v })}
            >
              <p className="text-xs text-rose-700 dark:text-rose-300">
                {year} 귀속(과세기준일 {year}-06-01)까지 조정대상지역 2주택 이상 보유자에게
                적용된 규정입니다. 2023년부터 해당 조항이 삭제되어 150%로 단일화됩니다.
              </p>
            </ToggleCard>
          )}

          {/* 세부담상한 모드 — ① 적용 안 함 / ② 직전 공시가격 자동계산 */}
          <RadioCardGroup
            name="previousYearCapMode"
            tone="sky"
            layout="inline"
            value={capMode}
            onChange={(v) => updateFormData({ previousYearCapMode: v as "none" | "auto" })}
            options={[
              {
                value: "none",
                label: "세부담 상한 적용 안 함",
                description: "직전연도 공시가격 미입력 — 세부담 상한 계산 생략",
                testId: "cap-mode-none",
              },
              {
                value: "auto",
                label: "직전 공시가격으로 자동 계산",
                description: "각 주택의 직전연도 공시가격 입력 시 직전연도 세액상당액 자동 산출 (시행령 §5②)",
                testId: "cap-mode-auto",
              },
            ]}
          />

          {/* ② auto 모드: 직전 세대속성 토글 */}
          {capMode === "auto" && (
            <div className="space-y-3">
              {/* 직전 조정대상지역 2주택 — 당해 < 2023(중과 존재) + 다주택 */}
              {showMultiHouseCap && isMultiHouse && (
                <ToggleCard
                  tone="rose"
                  title="직전연도 조정대상지역 2주택 이상"
                  description={`직전연도 종합부동산세상당액에 중과세율 적용\n${year - 1} 귀속 기준 — 당해연도 1세대1주택 의제(일시적 2주택 등)와 별개`}
                  checked={formData.previousYearAutoIsMultiAdjusted}
                  onCheckedChange={(v) => updateFormData({ previousYearAutoIsMultiAdjusted: v })}
                />
              )}
              <ToggleCard
                tone="violet"
                title="직전연도 1세대1주택자"
                description={`직전연도에 1세대1주택 특례를 적용받은 경우 켜세요${
                  isPriorOneHouseSpecialRateYear(year)
                    ? `\n직전 공시가격이 ${PROPERTY_CONST.ONE_HOUSE_SPECIAL_THRESHOLD / 100_000_000}억원 이하이고 입력한 주택이 1채이면 직전연도 재산세상당액에 특례세율(${PROPERTY.ONE_HOUSE_SPECIAL})을 적용합니다`
                    : ""
                }`}
                checked={formData.previousYearAutoIsOneHouse}
                onCheckedChange={(v) => updateFormData({ previousYearAutoIsOneHouse: v })}
              />
              <PriorResidenceYearsField formData={formData} onChange={updateFormData} />
              <div className="rounded-md bg-sky-50/40 border border-sky-200 px-3 py-2 text-xs text-sky-700 dark:text-sky-300 dark:bg-sky-950/40">
                <p>
                  각 주택의 직전연도 공시가격은 아래 주택 행을 열어 &lsquo;세부담 상한&rsquo; 섹션에
                  입력합니다. 생년월일·취득일은 기본정보(1단계)에서 자동 사용됩니다.
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-violet-200 bg-violet-50/60 px-4 py-3 text-xs text-violet-900 dark:text-violet-200 dark:bg-violet-950/40">
          <p className="font-semibold">
            §9②3호 법인 — 세부담 상한 미적용{" "}
            <LawArticleModal legalBasis="종합부동산세법 §10" label="§10 단서" />
          </p>
          <p className="mt-1">
            종합부동산세법 §10 단서에 따라 §9②3호 세율(단일 비례세율)이 적용되는 법인에는
            세부담 상한이 적용되지 않습니다. 직전연도 공시가격 입력이 필요하지 않습니다.
          </p>
        </div>
      )}

      {/* 주택 세부담상한 경과조치 안내 — 재산세 ⓐ 산정의 일부라 직전연도 자동계산 모드·법인 §9②3호(종부세 §10 상한 미적용)와 무관. 귀속 2024~2028만 */}
      {isHousingTransitionalCapYear(year) && (
        <ToneCard tone="amber" title="주택 재산세 세부담상한 경과조치 (2028년까지)" bodyClassName="space-y-1">
          <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="transitional-cap-notice">
            2024년 1월 1일 전에 재산세가 과세된 주택은 2028년 12월 31일까지 재산세 부과세액에 종전 지방세법 제122조의 세부담상한이 적용됩니다
            ({COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL}①).{" "}
            {isCorporateOwner ? (
              <>법인 소유 주택은 직전 연도 재산세액 상당액의 {PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE}%입니다(종전 제122조 본문).</>
            ) : (
              <>
                공시가격 {PROPERTY_CONST.HOUSING_TAX_CAP_BRACKET_1 / 100_000_000}억원 이하 {PROPERTY_CONST.HOUSING_TAX_CAP_PCT_1}%·
                {PROPERTY_CONST.HOUSING_TAX_CAP_BRACKET_2 / 100_000_000}억원 이하 {PROPERTY_CONST.HOUSING_TAX_CAP_PCT_2}%·
                그 초과 {PROPERTY_CONST.HOUSING_TAX_CAP_PCT_3}%입니다.
              </>
            )}{" "}
            각 주택 편집 창의 「직전 연도 재산세(본세)」에 직전 연도 고지서의 재산세를 입력하면 반영합니다.
            재산세 부과세액(직접입력)을 넣은 주택은 이미 반영된 금액이라 따로 입력하지 않습니다.
          </p>
        </ToneCard>
      )}

      <PropertyListInput
        properties={formData.properties}
        isCorporate={(formData.taxpayerType ?? "individual") !== "individual"}
        referenceDate={`${formData.assessmentYear}-06-01`}
        capMode={isCorporateSpecial ? "none" : capMode}
        isJointOwnership={
          (formData.taxpayerType ?? "individual") === "individual" && (formData.isJointOwnershipSpecialCase ?? false)
        }
        onAdd={addProperty}
        onRemove={removeProperty}
        onUpdate={updateProperty}
      />
    </div>
  );
}

// ============================================================
// Step 3: 합산배제 상세
// ============================================================

function Step3Exclusion() {
  const { formData, updateProperty } = useComprehensiveWizardStore();

  const propertiesWithExclusion = formData.properties.filter(
    (p) => p.exclusionType !== "none",
  );

  if (propertiesWithExclusion.length === 0) {
    return (
      <div className="space-y-4">
        <RecaptureEntryCard />
        <div className="rounded-md bg-muted/30 border px-4 py-6 text-center text-sm text-muted-foreground">
          합산배제 신청 주택이 없습니다.
          <br />
          다음 단계로 진행해주세요.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <RecaptureEntryCard />
      <div className="rounded-md bg-muted/30 border px-4 py-3 text-xs text-muted-foreground">
        합산배제 신청 주택의 요건 정보를 입력해주세요.
        요건 미충족 시 해당 주택은 과세 대상에 포함됩니다.
      </div>
      {propertiesWithExclusion.map((property, index) => (
        <ExclusionInfoInput
          key={property.id}
          index={index}
          property={property}
          onUpdate={(data) => updateProperty(property.id, data)}
        />
      ))}
    </div>
  );
}

// ============================================================
// Step 4: 토지 정보
// ============================================================

function Step4Land() {
  const { formData, updateFormData, addSeparateLand, removeSeparateLand, updateSeparateLand } =
    useComprehensiveWizardStore();
  const landTopRatePct = Math.round(
    getComprehensiveParams(parseInt(formData.assessmentYear) || new Date().getFullYear()).landAggregateTopBracket.rate * 100,
  );

  return (
    <div className="space-y-6">
      {/* 종합합산 토지 */}
      <ToggleCard
        tone="sky"
        title="종합합산 토지 보유 (§11)"
        description={`나대지·잡종지 등 — 기본공제 5억원, 세율 1%~${landTopRatePct}%`}
        checked={formData.hasAggregateLand}
        onCheckedChange={(v) => updateFormData({ hasAggregateLand: v })}
      >
        <LandParcelSection kind="aggregate" />
        {formData.landAggregateMode === "summary" && (
          <>
            <CurrencyInput
              label="공시지가 합산 (원)"
              value={formData.landAggregate.totalOfficialValue}
              onChange={(v) =>
                updateFormData({
                  landAggregate: { ...formData.landAggregate, totalOfficialValue: v },
                })
              }
              placeholder="0"
              required
              hint="인별 종합합산 토지 공시지가 합산액"
            />
            <CurrencyInput
              label="재산세 과세표준 (원)"
              value={formData.landAggregate.propertyTaxBase}
              onChange={(v) =>
                updateFormData({
                  landAggregate: { ...formData.landAggregate, propertyTaxBase: v },
                })
              }
              placeholder="0"
              required
              hint="비율 안분 공제 계산용 — 재산세 고지서에서 확인 (재산세 감면 토지는 감면 후 공시가격 합산 × 70%)"
            />
            <CurrencyInput
              label="재산세 부과세액 (원)"
              value={formData.landAggregate.propertyTaxAmount}
              onChange={(v) =>
                updateFormData({
                  landAggregate: { ...formData.landAggregate, propertyTaxAmount: v },
                })
              }
              placeholder="0"
              required
              hint="재산세 본세 합계 (도시지역분·지방교육세 제외, 탄력세율·세부담 상한 적용 후)"
            />
            <CurrencyInput
              label="전년도 세액 (원, 선택)"
              value={formData.landAggregate.previousYearTotalTax}
              onChange={(v) =>
                updateFormData({
                  landAggregate: { ...formData.landAggregate, previousYearTotalTax: v },
                })
              }
              placeholder="0"
              hint="올해 보유 토지를 직전연도 세법으로 다시 계산한 재산세·종합부동산세 본세 합계 — 직전연도 고지서 금액 아님(탄력세율·세부담 상한 적용 전, 시행령 §6②). 미입력 시 상한(§15① 150%) 생략"
            />
          </>
        )}
      </ToggleCard>

      <hr className="border-muted" />

      {/* 별도합산 토지 */}
      <ToggleCard
        tone="sky"
        title="별도합산 토지 보유 (§12)"
        description="사업용 건축물 부속 토지 등 — 기본공제 80억원, 세율 0.5%~0.7%"
        checked={formData.hasSeparateLand}
        onCheckedChange={(v) => updateFormData({ hasSeparateLand: v })}
      >
        <LandParcelSection kind="separate" />
        {formData.landSeparateMode === "summary" && (
        <div className="space-y-3">
            {formData.landSeparate.map((land, index) => (
              <div key={land.id} className="rounded-md border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">토지 {index + 1}</h4>
                  {formData.landSeparate.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSeparateLand(land.id)}
                      className="text-xs text-destructive hover:underline"
                    >
                      삭제
                    </button>
                  )}
                </div>
                <CurrencyInput
                  label="개별공시지가 × 면적 (원)"
                  value={land.publicPrice}
                  onChange={(v) => updateSeparateLand(land.id, { publicPrice: v })}
                  placeholder="0"
                  required
                />
                <CurrencyInput
                  label="재산세 과세표준 (원)"
                  value={land.propertyTaxBase}
                  onChange={(v) => updateSeparateLand(land.id, { propertyTaxBase: v })}
                  placeholder="0"
                  required
                  hint="비율 안분 공제 계산용 — 재산세 고지서에서 확인 (재산세 감면 토지는 감면 후 공시가격 × 70%)"
                />
                <CurrencyInput
                  label="재산세 부과세액 (원)"
                  value={land.propertyTaxAmount}
                  onChange={(v) => updateSeparateLand(land.id, { propertyTaxAmount: v })}
                  placeholder="0"
                  required
                  hint="재산세 본세 (도시지역분·지방교육세 제외, 탄력세율·세부담 상한 적용 후)"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={addSeparateLand}
              className="w-full rounded-md border border-dashed border-muted-foreground/50 px-4 py-2.5 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
            >
              + 토지 추가
            </button>
            <CurrencyInput
              label="전년도 세액 (원, 선택)"
              value={formData.landSeparatePreviousYearTotalTax}
              onChange={(v) => updateFormData({ landSeparatePreviousYearTotalTax: v })}
              placeholder="0"
              hint="올해 보유 토지를 직전연도 세법으로 다시 계산한 재산세·종합부동산세 본세 합계 — 직전연도 고지서 금액 아님(탄력세율·세부담 상한 적용 전, 시행령 §7②). 미입력 시 상한(§15② 150%) 생략"
            />
        </div>
        )}
      </ToggleCard>
    </div>
  );
}

// ============================================================
// 메인 페이지
// ============================================================
// (API 호출·변환은 lib/calc/comprehensive-api.ts — 800줄 정책 분리)

export default function ComprehensiveTaxPage() {
  const { currentStep, setStep, formData, setResult, result, reset } =
    useComprehensiveWizardStore();
  // 홈 카드(?new=1) 진입 = 새 계산 → 빈 폼으로 초기화 (작업 중 새로고침은 보존)
  useResetOnNewParam(reset);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { activeClientId } = useProfessionalStore();

  // 로컬 이력 자동 저장 — 결과 화면 진입 시 1회
  const autoSave = useAutoSaveCalculation({
    taxType: "comprehensive_property",
    inputData: formData as unknown as Record<string, unknown>,
    resultData: result ? (result as unknown as Record<string, unknown>) : null,
    taxLawVersion: `${formData.assessmentYear || new Date().getFullYear()}-06-01`,
    clientId: activeClientId,
  });

  // 수동 저장 — 자동저장과 별개로 사용자가 원할 때 즉시 이력 저장(갱신)
  const [saveMessage, setSaveMessage] = useState<SaveToastMessage | null>(null);
  const recordCount = useRecordCount(result);
  const handleManualSave = async () => {
    setSaveMessage(null);
    try {
      const outcome = await runComprehensiveManualSave({
        form: formData as unknown as Record<string, unknown>,
        result,
        clientId: activeClientId ?? null,
      });
      setSaveMessage(formatComprehensiveSaveMessage(outcome, recordCount));
    } catch (e) {
      setSaveMessage(
        formatComprehensiveSaveMessage(e instanceof Error ? e : new Error(String(e)), recordCount),
      );
    }
  };

  // 이전 단계
  function handlePrev() {
    // step 0에서는 `WizardBackNav`가 `onBack`을 부르지 않는다 — `WizardNav.tsx:56`이
    // HomeButton을 직접 렌더한다(anchor: `__tests__/components/wizard-nav.test.tsx:46`).
    // 종전의 `router.push("/")`는 그래서 **도달하지 않는 홈 이동**이었다 — 읽는 사람에게
    // 「step 0 뒤로가기 = 홈」이라 오독시켰다. 경계 가드만 남긴다.
    if (currentStep === 0) return;
    if (result && currentStep === STEPS.length) {
      // 결과 화면 → 마지막 단계로
      setResult(null);
      setStep(STEPS.length - 1);
      return;
    }
    setStep(currentStep - 1);
  }

  // 다음 단계 / 계산 실행
  async function handleNext() {
    setError(null);

    // 1단계 → 다음: 특례 신청인 지분율·거주기간 (⑧ — 2027 귀속부터 1세대 1주택자·부부 특례)
    const yearsError = validateJointRatio(formData) ?? validateResidenceYears(formData);
    if (yearsError) {
      setError(yearsError);
      return;
    }

    // 2단계(주택 목록) → 다음: 세부담상한 auto 모드 직전공시 전 주택 필수 (⑧ — 혼재 침묵누락 차단)
    if (currentStep === 1) {
      // 빈 주택 칸 (⑧ — 일부만 비면 0원 주택이 주택 수에 들어감. 다른 검증의 「N채」 안내보다 먼저)
      const blankHouseError = validateBlankHouseRows(formData);
      if (blankHouseError) {
        setError(blankHouseError);
        return;
      }
      // 1세대1주택자 토글 ↔ 일반주택 수 정합성 (⑧ — 토글 ON + 일반 2채 시 12억 과도공제 차단)
      const oneHouseError = validateOneHouseConsistency(formData);
      if (oneHouseError) {
        setError(oneHouseError);
        return;
      }
      // 거주 여부·부부 각자 납부 (⑧ — 2027 귀속부터. Zod superRefine과 같은 판정)
      const residenceError = validateResidence(formData);
      if (residenceError) {
        setError(residenceError);
        return;
      }
      // §8④2~4호 의제 요건 (⑧ — 령 §4의2: 기간·지분·공시가격·소재지. Zod superRefine과 같은 판정)
      const s84Error = validateSection8para4Requirements(formData);
      if (s84Error) {
        setError(s84Error);
        return;
      }
      // 세율 주택 수 제외 요건 (⑧ — 령 §4의3③3호 다목·바목. Zod superRefine과 같은 판정)
      const rateCountError = validateRateCountExclusions(formData);
      if (rateCountError) {
        setError(rateCountError);
        return;
      }
      const priorError = validatePriorAssessedValue(formData);
      if (priorError) {
        setError(priorError);
        return;
      }
      // 직전연도 거주 여부·거주기간 (⑧ — 2028 귀속부터. Zod superRefine과 같은 판정)
      const priorResidenceError = validatePriorResidence(formData);
      if (priorResidenceError) {
        setError(priorResidenceError);
        return;
      }
      // 주택 세부담상한 경과조치 직전 연도 재산세 (⑧ — 값이 있으면 0 이상 정수. 빈칸은 막지 않음)
      const transitionalError = validateHousingTransitionalCap(formData);
      if (transitionalError) {
        setError(transitionalError);
        return;
      }
    }

    if (currentStep < STEPS.length - 1) {
      setStep(currentStep + 1);
      return;
    }

    // 마지막 단계(토지 정보) → 계산 전 전체 검증 (⑧ 동기화)
    // C-15: 법인 조건부 세부유형(민간건설임대·도시개발·사회적기업·공익법인) 요건 미응답 차단 (시행령 §4의4)
    if ((formData.taxpayerType ?? "individual") === "corporate") {
      const reqKey = requiredCorporateReqKey(formData.corporateHousingType, parseInt(formData.assessmentYear) || undefined);
      if (reqKey && formData[reqKey] === undefined) {
        setError("법인 세부 유형의 요건 충족 여부를 선택해주세요 (시행령 §4의4).");
        return;
      }
    }

    // 빈 주택 칸 재검증 (⑧ — 1단계 이후 주택을 추가·비운 경로 방어)
    const blankHouseRowsError = validateBlankHouseRows(formData);
    if (blankHouseRowsError) {
      setError(blankHouseRowsError);
      return;
    }

    // 1세대1주택자 토글 ↔ 일반주택 수 정합성 재검증 (⑧ — 1단계 토글을 나중에 켠 경로 방어)
    const oneHouseConsistencyError = validateOneHouseConsistency(formData);
    if (oneHouseConsistencyError) {
      setError(oneHouseConsistencyError);
      return;
    }

    // 거주 여부 재검증 (⑧ — 1단계 과세연도·각자 납부, 3단계 합산배제를 나중에 바꾼 경로 방어)
    const residenceRecheck = validateResidence(formData);
    if (residenceRecheck) {
      setError(residenceRecheck);
      return;
    }

    // §8④2~4호 의제 요건 재검증 (⑧ — 1단계 과세연도를 나중에 바꾼 경로 방어)
    const s84RequirementError = validateSection8para4Requirements(formData);
    if (s84RequirementError) {
      setError(s84RequirementError);
      return;
    }
    const rateCountRequirementError = validateRateCountExclusions(formData);
    if (rateCountRequirementError) {
      setError(rateCountRequirementError);
      return;
    }

    // 사례6: 건물·부속토지 분리 시가표준액 검증 (⑧ — 분리 ON 시 시가표준액 미입력 침묵 누락 차단)
    const splitError = validateAppurtenantSplit(formData);
    if (splitError) {
      setError(splitError);
      return;
    }

    // 트랙 A: 다가구주택 면적안분 검증 (⑧ — multiFamilyEnabled ON 시 행·면적·합계 필수)
    const multiFamilyError = validateMultiFamily(formData);
    if (multiFamilyError) {
      setError(multiFamilyError);
      return;
    }

    // 직전공시·경과조치 직전 연도 재산세 재검증 (⑧ — 1단계 과세연도·모드를 나중에 바꾼 경로 방어)
    const priorRecheck = validatePriorAssessedValue(formData);
    if (priorRecheck) {
      setError(priorRecheck);
      return;
    }
    const priorResidenceRecheck = validatePriorResidence(formData);
    if (priorResidenceRecheck) {
      setError(priorResidenceRecheck);
      return;
    }
    const transitionalRecheck = validateHousingTransitionalCap(formData);
    if (transitionalRecheck) {
      setError(transitionalRecheck);
      return;
    }

    // 합산배제 임대주택 필수 입력 · 토지 집계 재산세 과세표준 (⑧ — ④가 빈 칸을 더는 채우지 않는다)
    const requiredError = validateRequiredExclusionAndLandInputs(formData);
    if (requiredError) {
      setError(requiredError);
      return;
    }

    // 토지 필지 모드 validation (⑧ — API/Zod와 동기화: UI 통과↔차단 모순 금지)
    const landError = validateLandParcels(formData);
    if (landError) {
      setError(landError);
      return;
    }

    // 마지막 단계 → 계산
    setLoading(true);
    try {
      const calcResult = await callComprehensiveApi(formData);
      setResult(calcResult);
      setStep(STEPS.length); // 결과 화면 step
    } catch (err) {
      setError(err instanceof Error ? err.message : "계산 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  // 결과 화면
  const showResult = currentStep === STEPS.length && result;

  return (
    <ProfessionalClientGate>
    <div className="mx-auto max-w-2xl px-4 py-8">
      {/* 헤더 */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold">종합부동산세 계산기</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          주택·토지 보유 현황 입력 → 합산배제 판정 → 세액 자동 계산
        </p>
      </div>

      {/* 결과 화면 */}
      {showResult ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <SaveButton onSave={handleManualSave} />
          </div>
          <ComprehensiveTaxResultView result={result} savedId={autoSave.savedId ?? undefined} />
          <LoginPromptBanner />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HomeButton
                onBeforeNavigate={() => {
                  // 스토어는 클라이언트 내비게이션에서 유지됨 → 결과 뷰 상태 해제(재진입 시 stale 결과 방지).
                  // 입력 데이터(formData)는 보존 — 재진입 시 1단계부터 검토·재계산 가능.
                  setResult(null);
                  setStep(0);
                }}
              />
              <NavButton direction="prev" label="수정하기" onClick={handlePrev} />
            </div>
            <CtaButton onClick={() => { reset(); }}>다시 계산</CtaButton>
          </div>
          <SaveToast message={saveMessage} onClose={() => setSaveMessage(null)} />
        </div>
      ) : (
        <div className="space-y-6">
          {currentStep > 0 && (
            <div className="flex justify-end">
              <NavButton direction="prev" label="이전" onClick={handlePrev} aria-label="이전 단계로 이동" />
            </div>
          )}
          {/* 단계 표시 */}
          <StepIndicator
            steps={STEPS}
            current={currentStep}
            onStepClick={(i) => setStep(i)}
          />

          {/* 단계별 콘텐츠 */}
          {currentStep === 0 && <Step1Basic />}
          {currentStep === 1 && <Step2Properties />}
          {currentStep === 2 && <Step3Exclusion />}
          {currentStep === 3 && <Step4Land />}

          {/* 오류 메시지 */}
          {error && (
            <div className="rounded-md bg-red-50 border border-red-200 p-3 dark:bg-red-950/40">
              <p className="text-sm text-red-700 whitespace-pre-line dark:text-red-300">{error}</p>
            </div>
          )}

          {/* 네비게이션 */}
          <NavButtons
            step={currentStep}
            onPrev={handlePrev}
            onNext={handleNext}
            nextLabel={currentStep === STEPS.length - 1 ? "계산하기" : "다음"}
            isLast={currentStep === STEPS.length - 1}
            loading={loading}
          />

          {/* 면책 배너 */}
          {currentStep === 0 && <DisclaimerBanner />}
        </div>
      )}
    </div>
    </ProfessionalClientGate>
  );
}
