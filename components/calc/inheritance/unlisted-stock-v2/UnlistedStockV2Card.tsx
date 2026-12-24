"use client";

/**
 * UnlistedStockV2Card — 비상장주식 V2 평가 (별지 부표3) 진입점 카드
 *
 * EstateItem.unlistedStockValuationV2를 직접 read/write.
 * 5개 섹션 컨테이너 + 결과 카드 통합.
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 * UI Design: docs/02-design/features/inheritance-unlisted-stock-valuation.ui.design.md §2-1·§6
 */

import { useMemo, useState } from "react";
import { useId } from "react";
import { CorporateInfoSection } from "./CorporateInfoSection";
import { Button } from "@/components/ui/button";
import { UnlistedStockHistoryModal } from "./UnlistedStockHistoryModal";
import { ContinuousLossNotice } from "./ContinuousLossNotice";
import { FiscalYearAdjustmentTable } from "./FiscalYearAdjustmentTable";
import { MergerNetIncomeBlock, MERGER_INITIAL_STATE } from "./MergerNetIncomeBlock";
import type { MergerBlockState } from "./MergerNetIncomeBlock";
import { NetAssetCalculationTable } from "./NetAssetCalculationTable";
import { PerShareValuationResultCard } from "./PerShareValuationResultCard";
import { GoodwillCalculationTable } from "./GoodwillCalculationTable";
import { BesshiForm4Buppyo3PrintView } from "./BesshiForm4Buppyo3PrintView";
import { ValuationDeltaTable } from "./ValuationDeltaTable";
import { OtherUnlistedHoldingSection } from "./OtherUnlistedHoldingSection";
import { CrossHoldingResultCard } from "./CrossHoldingResultCard";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import { otherHoldingDisplayName } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { MajorShareholderStockToggle } from "./MajorShareholderStockToggle";
import { EvaluationCommitteeToggle } from "./EvaluationCommitteeToggle";
import { EvaluationCommitteeResultCard } from "./EvaluationCommitteeResultCard";
import { EvaluationCommitteeFilingGuideCard } from "./EvaluationCommitteeFilingGuideCard";
import type { EvaluationCommitteeInput } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import { EstimatedProfitToggle } from "./EstimatedProfitToggle";
import { PreIpoListingToggle } from "./PreIpoListingToggle";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";
import { resolveUnlistedV2EvaluationDate } from "@/lib/calc/unlisted-valuation-mode";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { GoodwillInputsSection } from "./GoodwillInputsSection";
import type {
  UnlistedStockValuationInput,
  FiscalYearAdjustment,
  UnlistedCapitalChange,
  UnlistedNetAssetCalculation,
} from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const EMPTY_NET_ASSET: UnlistedNetAssetCalculation = {
  bsTotalAssets: 0,
  assetValuationDelta: 0,
  corpTaxReservedAmount: 0,
  paidInCapitalIncrease: 0,
  otherEarnedRights: 0,
  prepaidExpenses: 0,
  preGiftRetainedEarnings: 0,
  bsTotalLiabilities: 0,
  corporateTaxPayable: 0,
  farmingSurtax: 0,
  localIncomeTax: 0,
  dividendPayable: 0,
  retirementProvision: 0,
  otherProvision: 0,
  reserveExcluded: 0,
  allowanceExcluded: 0,
  deferredTaxAdjustment: 0,
};

function emptyFiscalYear(label: string, monthsAgo: number): FiscalYearAdjustment {
  // 12월 31일 기본 — UTC 자정 Date(화면 입력·엔진과 같은 달력)
  const date = new Date(Date.UTC(new Date().getFullYear() - Math.floor(monthsAgo / 12), 11, 31));
  return {
    fiscalYearLabel: label,
    fiscalYearEndDate: date,
    taxableIncome: 0,
  };
}

export function createDefaultUnlistedStockV2(): UnlistedStockValuationInput {
  const now = localTodayAsUtc();
  const currentYear = now.getUTCFullYear();
  return {
    corpName: "",
    representative: undefined,
    // U-10 Q-1 — 사업개시일은 비워 둔다(§54④2호 자동 판정 입력 · 입력하지 않은 기본값이 2호를 일으키지 않게). ⑧ 필수.
    businessStartDate: undefined,
    evaluationDate: now,
    faceValuePerShare: 5_000,
    totalShares: 0,
    ownedShares: 0,
    isRealEstateHeavy: false,
    fiscalYears: [
      emptyFiscalYear(`${currentYear - 1}`, 12),
      emptyFiscalYear(`${currentYear - 2}`, 24),
      emptyFiscalYear(`${currentYear - 3}`, 36),
    ],
    capitalChanges: [],
    netAssetValueRaw: { ...EMPTY_NET_ASSET },
    isContinuousLossLastThreeYears: false,
    // ★ 법정 고정값 — UI 입력 위젯 미노출이 의도적 설계
    //   capitalizationRate (§54① 환원율): 상증규 §17에 의해 100분의 10 고정 (KoreanLaw 검증 2026-05-22)
    //   goodwillRate (§59② 영업권 이자율): 상증규 §19①에 의해 100분의 10 고정
    //   → 두 값 모두 법령 본칙으로 고정되어 사용자 변경 불가. UI에 노출하지 않음.
    capitalizationRate: 0.10,
    isMaxShareholder: false,
    companySize: "large",
  };
}

export interface UnlistedStockV2CardProps {
  input: UnlistedStockValuationInput;
  onChange: (next: UnlistedStockValuationInput) => void;
  /** PR-H: 이력 자동조회 — 세무사 모드 의뢰인 ID (null = 본인) */
  currentClientId?: string | null;
  /** PR-H: 이미 자산 목록에 추가된 calculationId 배열 (중복 차단) */
  historyExcludeIds?: string[];
  /**
   * 평가기준일 display fallback — 상속개시일 또는 증여일 (YYYY-MM-DD)
   * 사용처: StockValuationForm이 steps.tsx/GiftTaxForm.tsx의 valuationDate prop을 그대로 전달.
   * CorporateInfoSection → DateInput value fallback에만 사용. useEffect store write 금지.
   */
  valuationDate?: string;
  /**
   * 상속/증여 구분 — §63②(PR-L) 6/3개월 윈도우 분기 + §54⑥ 신고기한 안내.
   * StockValuationForm이 mode("inheritance"|"gift")를 주입. 기본 상속.
   */
  taxKind?: "inheritance" | "gift";
  /** 법정신고기한 `YYYY-MM-DD` — 평가심의위 신청·통지 기한용(상속 §67④ 비거주자 · 증여 §68① 단서). 없으면 기준일에서 파생 */
  filingDeadline?: string;
  /** U-25 — 상속·증여 마법사에서 true: 평가기준일 ≠ valuationDate(상속개시일·증여일) rose 안내. 평가 도구는 false. */
  evaluationDateMustMatch?: boolean;
  /** 평가 도구 — 평가기준일 칸을 숨긴다(도구 첫 화면 한 칸) */
  hideEvaluationDate?: boolean;
  /**
   * §22② 토글 표시값 — 부모(StockItemEditor)가 EstateItem 기준 활성 모드 판정(resolveSection22MajorShareholder)을 넘긴다.
   * 정식 화면에는 직속 칸이 없어 잔존 직속 값까지 엔진과 같게 보여야 한다(Q-U24-2). 미전달이면 V2 칸 값.
   */
  section22Checked?: boolean;
  /** §22② 토글 변경 — 부모가 EstateItem 한 객체로 쓴다(끄면 직속 미입력·V2 false). 미전달이면 V2 칸만 쓴다. */
  onSection22Change?: (checked: boolean) => void;
}

export function UnlistedStockV2Card({
  input,
  onChange,
  currentClientId = null,
  historyExcludeIds = [],
  valuationDate,
  taxKind = "inheritance",
  filingDeadline,
  evaluationDateMustMatch = false,
  hideEvaluationDate = false,
  section22Checked,
  onSection22Change,
}: UnlistedStockV2CardProps) {
  // 평가차액 표(5)의 보유주식 0건 안내가 스크롤할 「다른 비상장법인 주식 보유」(7) 섹션 id — 카드가 여러 장이어도 겹치지 않게 useId
  const holdingSectionId = useId();

  // PR-H: 이력 조회 모달
  const [historyOpen, setHistoryOpen] = useState(false);

  // 합병 후 3년 미경과 순손익 합산 블록 상태 — input.mergerContext에서 derive (단일 진실 소스)
  // ★ useState 로컬 캐시 금지: sessionStorage 복원 후 enabled=false로 초기화되어
  //   엔진·결과카드는 합병 반영, 입력 UI는 OFF 표시되는 display↔engine 불일치 발생. (코드품질검토 High)
  const mergerBlock = useMemo<MergerBlockState>(
    () => ({
      enabled: input.mergerContext !== undefined,
      context: input.mergerContext ?? MERGER_INITIAL_STATE.context,
    }),
    [input.mergerContext],
  );

  // sourceCalculationId 메타 — UI 전용 (엔진 미전달)
  const [sourceCalculationId, setSourceCalculationId] = useState<string | undefined>(undefined);

  /**
   * PR-H: 이력 선택 → 법인 정보만 prefill (Q1 B안)
   * - evaluationDate·ownedShares·isMaxShareholder는 사용자 입력 보존
   * - sourceCalculationId 메타 부착 (mirror-pattern으로 핵심 필드 수정 시 자동 제거)
   */
  const handleHistorySelect = (
    partial: Partial<UnlistedStockValuationInput>,
    sourceId: string,
  ) => {
    onChange({ ...input, ...partial });
    setSourceCalculationId(sourceId);
  };

  /**
   * PR-H: corpName 수정 시 sourceCalculationId 자동 제거 (mirror-pattern)
   */
  const wrappedOnChange = (next: UnlistedStockValuationInput) => {
    if (sourceCalculationId && next.corpName !== input.corpName) {
      setSourceCalculationId(undefined);
    }
    onChange(next);
  };
  const updateCorporateInfo = (patch: Partial<UnlistedStockValuationInput>) => {
    wrappedOnChange({ ...input, ...patch });
  };

  /**
   * 엔진 호출용 effective input — evaluationDate 미입력 시 valuationDate(상속개시일·증여일) fallback 주입.
   * store write 없이 순수 계산용으로만 사용 (mirror-pattern).
   * 주입 대상: PerShareValuationResultCard / BesshiForm4Buppyo3PrintView / GoodwillPanel / EvaluationCommitteeResultPanel
   */
  const effectiveInput: UnlistedStockValuationInput = useMemo(() => {
    // U-06 — ⑧·④와 같은 fallback 헬퍼(resolveUnlistedV2EvaluationDate)
    if (!input.evaluationDate) {
      const vd = resolveUnlistedV2EvaluationDate(undefined, valuationDate);
      if (vd) return { ...input, evaluationDate: vd };
    }
    return input;
  }, [input, valuationDate]);

  const updateFiscalYears = (next: [FiscalYearAdjustment, FiscalYearAdjustment, FiscalYearAdjustment]) => {
    wrappedOnChange({ ...input, fiscalYears: next });
  };

  const updateCapitalChanges = (next: UnlistedCapitalChange[]) => {
    wrappedOnChange({ ...input, capitalChanges: next });
  };

  const updateNetAsset = (next: UnlistedNetAssetCalculation) => {
    wrappedOnChange({ ...input, netAssetValueRaw: next });
  };

  // 합병 블록 onChange — wrappedOnChange 이후 선언 (참조 순서 보장)
  // mergerBlock은 useMemo derive라 setMergerBlock 없음 — input.mergerContext write만으로 자동 파생
  const handleMergerBlockChange = (next: MergerBlockState) => {
    wrappedOnChange({
      ...input,
      mergerContext: next.enabled ? next.context : undefined,
    });
  };

  // §22② 최대주주 해당 여부 토글 (금융재산공제 배제 — isMaxShareholder §63③와 분리)
  const handleSection22Change =
    onSection22Change ??
    ((checked: boolean) => {
      wrappedOnChange({ ...input, isSection22MajorShareholder: checked });
    });

  const isSection22Major = section22Checked ?? input.isSection22MajorShareholder ?? false;

  // PR-N: 평가차액 행 단위 입력 콜백 (netAssetValueRaw.evaluationDeltaRows 단일 통합 배열)
  const handleEvaluationDeltaRowsChange = (rows: EvaluationDeltaRow[]) => {
    wrappedOnChange({
      ...input,
      netAssetValueRaw: {
        ...input.netAssetValueRaw,
        evaluationDeltaRows: rows.length > 0 ? rows : undefined,
      },
    });
  };
  const handleAssetValuationDeltaFallback = (next: number) => {
    wrappedOnChange({
      ...input,
      netAssetValueRaw: { ...input.netAssetValueRaw, assetValuationDelta: next },
    });
  };
  // U-11: 행 폐기 + 총액 이월은 한 객체로 한 번에 쓴다(두 콜백을 연달아 부르면 뒤 쓰기가 이월값을 덮는다).
  const handleDiscardEvaluationDeltaRows = (evaluationDelta: number) => {
    wrappedOnChange({
      ...input,
      netAssetValueRaw: {
        ...input.netAssetValueRaw,
        evaluationDeltaRows: undefined,
        assetValuationDelta: evaluationDelta,
      },
    });
  };
  // ②평가차액에 엔진이 자동 주입하는 보유주식 이름 — 평가차액 표(5)·순자산가액 표(6) ② 칸 중복 입력 안내 공용.
  // 이름 규칙 = otherHoldingDisplayName(미입력 시 보유주식 전체 목록 순번 — 평가차액 행 「연결할 보유주식」·
  // CrossHoldingResultCard와 같다, rowId는 노출하지 않는다)
  const crossHoldingInjectionNames = selectCrossHoldingInjectionTargets(input.otherUnlistedHoldings).map((h) =>
    otherHoldingDisplayName(input.otherUnlistedHoldings, h.rowId),
  );

  return (
    <div className="space-y-4 border-2 border-indigo-300 bg-indigo-50/30 rounded-lg p-4 dark:bg-indigo-950/40">
      <div className="flex items-center justify-between pb-2 border-b border-indigo-200">
        <div className="flex items-center gap-2">
          <span className="text-indigo-700 text-lg dark:text-indigo-400">📊</span>
          <h3 className="text-sm font-bold text-indigo-900 dark:text-indigo-200">
            비상장주식 V2 평가 (별지 제4호 부표3 완전 재현)
          </h3>
        </div>
        {/* PR-H: 이력 자동 조회 버튼 */}
        <Button
          type="button"
          variant="modalLauncher"
          size="xs"
          onClick={() => setHistoryOpen(true)}
          data-testid="open-unlisted-stock-history-modal"
          title="기존 평가 이력에서 법인 정보를 자동으로 채웁니다"
        >
          📂 이력 조회
        </Button>
      </div>
      <p className="text-caption text-indigo-700 dark:text-indigo-300/80">
        상증법 §63 ① 나목 + 상증령 §54·§55·§56·§59 + 상증규 §17·§17의2·§17의3·§19 (KoreanLaw 1차+2차 검증 완료)
      </p>

      {/* PR-H: 이력 출처 배지 — sourceCalculationId 부착 시만 표시 */}
      {sourceCalculationId && (
        <p
          className="text-micro text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded px-2 py-1 inline-block"
          data-testid="source-calculation-id-badge"
        >
          📂 이력에서 자동 채움 · 평가기준일·보유주식수·할증은 사용자 입력 보존
        </p>
      )}

      {/* PR-H: 이력 조회 모달 */}
      <UnlistedStockHistoryModal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        currentCorpName={input.corpName || undefined}
        currentClientId={currentClientId}
        excludeCalculationIds={historyExcludeIds}
        onSelect={handleHistorySelect}
      />

      {/* 1. 법인 기본 정보 + §54④ 사유 + 회사 규모 */}
      <CorporateInfoSection
        corpName={input.corpName}
        representative={input.representative}
        businessRegistrationNumber={input.businessRegistrationNumber}
        capital={input.capital}
        businessStartDate={input.businessStartDate}
        evaluationDate={input.evaluationDate}
        evaluationDateFallback={valuationDate}
        evaluationDateMustMatch={evaluationDateMustMatch}
        hideEvaluationDate={hideEvaluationDate}
        faceValuePerShare={input.faceValuePerShare}
        totalShares={input.totalShares}
        ownedShares={input.ownedShares}
        isRealEstateHeavy={input.isRealEstateHeavy}
        netAssetOnlyReasons={input.netAssetOnlyReasons}
        netAssetOnlyReason={input.netAssetOnlyReason}
        isMaxShareholder={input.isMaxShareholder}
        companySize={input.companySize}
        isMaxShareholderOver50={input.isMaxShareholderOver50}
        isContinuousLossLastThreeYears={input.isContinuousLossLastThreeYears}
        premiumExclusionReason={input.premiumExclusionReason}
        section53_8_2={input.section53_8_2}
        taxKind={taxKind}
        treasuryStock={input.treasuryStock}
        section55_3_2Proviso={input.goodwillInputs?.section55_3_2Proviso}
        capitalChanges={input.capitalChanges}
        onCapitalChangesChange={updateCapitalChanges}
        onChange={(patch) => {
          updateCorporateInfo(patch as Partial<UnlistedStockValuationInput>);
        }}
      />

      {/* 3. 사업연도 가산·차감 (3년치) */}
      <FiscalYearAdjustmentTable
        fiscalYears={input.fiscalYears}
        onChange={updateFiscalYears}
        sectionNum={3}
      />
      <ContinuousLossNotice
        fiscalYears={input.fiscalYears}
        checked={input.isContinuousLossLastThreeYears}
        onChange={(next) => wrappedOnChange({ ...input, isContinuousLossLastThreeYears: next })}
      />

      {/* 3-1. 합병 후 3년 미경과 순손익 합산 (상증통 63-56…12 제2호) */}
      <MergerNetIncomeBlock
        state={mergerBlock}
        onChange={handleMergerBlockChange}
      />

      {/* 자본금 변동(증자·감자)은 섹션 1(CorporateInfoSection) 내부 발행주식총수·자본금 아래로 이동됨 */}

      {/* 4. PR-G: §56② 추정이익 갈음 옵션 (순손익가치 대체) — 사업연도 입력 직후 */}
      <EstimatedProfitToggle
        value={input.estimatedProfit}
        onChange={(next) => wrappedOnChange({ ...input, estimatedProfit: next })}
        capitalizationRate={input.capitalizationRate}
        sectionNum={4}
        evaluationDate={effectiveInput.evaluationDate}
      />

      {/* 5. PR-N: 평가차액 행 단위 입력 (별지 3쪽, design v3 Section 4) */}
      <ValuationDeltaTable
        evaluationDeltaRows={input.netAssetValueRaw.evaluationDeltaRows ?? []}
        fallbackAssetValuationDelta={input.netAssetValueRaw.assetValuationDelta}
        onRowsChange={handleEvaluationDeltaRowsChange}
        onFallbackChange={handleAssetValuationDeltaFallback}
        onDiscardToTotal={handleDiscardEvaluationDeltaRows}
        sectionNum={5}
        crossHoldingInjectionNames={crossHoldingInjectionNames}
        otherUnlistedHoldings={input.otherUnlistedHoldings}
        holdingSectionId={holdingSectionId}
        evaluationDate={effectiveInput.evaluationDate}
        taxKind={taxKind}
      />

      {/* 6. 자산총액·부채총액 (별지 2쪽) — ② 평가차액은 위 ValuationDeltaTable 결과 자동 반영 */}
      <NetAssetCalculationTable
        netAssetValueRaw={input.netAssetValueRaw}
        onChange={updateNetAsset}
        sectionNum={6}
        crossHoldingInjectionNames={crossHoldingInjectionNames}
        evaluationDate={effectiveInput.evaluationDate}
      />

      {/* 6-2. 다른 비상장법인 주식 보유 (§54③ 10%↓ / 평가준칙 §60² 10%↑·상호출자) — 10% 초과 + 상호출자(상대 법인 정보 입력) 행만 순자산 ②평가차액 자동 주입(10% 초과 비상호출자는 직접 산정 amber 안내 · 10% 이하는 고지만 · U-28)
          순서: 평가차액(5)·순자산가액(6) 뒤 — 상호출자 연립식이 그 둘로 만든 순자산(주입 전)을 입력으로 쓴다
          (unlisted-orchestrator STEP 6). 5번 행의 「연결할 보유주식」 선택지는 여기서 채운다(5번 0건 안내가 이 id로 이동). */}
      <div id={holdingSectionId} className="scroll-mt-24">
        <OtherUnlistedHoldingSection
          holdings={input.otherUnlistedHoldings}
          onChange={(next) => wrappedOnChange({ ...input, otherUnlistedHoldings: next })}
          sectionNum={7}
        />
      </div>
      <CrossHoldingResultCard input={effectiveInput} sectionNum={7} />

      {/* 7. 영업권 평가 (자동 표시) — effectiveInput 사용으로 evaluationDate fallback 적용 */}
      {/* 번호는 «렌더 순서»를 따른다 — ToneCard가 sectionNum을 그대로 배지로 찍기 때문에
          (ToneCard.tsx:52-58) 순서와 어긋나면 화면에 11 → 8 → 9 → 10으로 나온다. */}
      {/* PR-0d — 영업권 보완 입력(「아」·§55③2호 단서·§59② 개인사업 기간) — 계산 순서대로 영업권 표 바로 앞 · 번호 없음(뒤 번호 유지) */}
      <GoodwillInputsSection
        input={effectiveInput}
        onChange={(goodwillInputs) => wrappedOnChange({ ...input, goodwillInputs })}
      />
      <GoodwillPanel input={effectiveInput} sectionNum={8} />

      {/* 8. §22② 최대주주 해당 여부 토글 — 금융재산공제 배제 */}
      <MajorShareholderStockToggle
        checked={isSection22Major}
        onCheckedChange={handleSection22Change}
        sectionNum={9}
      />

      {/* 9. PR-L: §63②1호 기업공개 준비 중 평가 옵션 (§54 결과 → MAX override → §63③ 할증) */}
      <PreIpoListingToggle
        value={input.preIpoListing}
        onChange={(next) => wrappedOnChange({ ...input, preIpoListing: next })}
        taxKind={taxKind}
        evaluationDate={effectiveInput.evaluationDate}
        sectionNum={10}
      />

      {/* 10. PR-K: §54⑥ 평가심의위원회 신청 옵션 */}
      <EvaluationCommitteeToggle
        value={input.evaluationCommittee}
        onChange={(next: EvaluationCommitteeInput | undefined) =>
          wrappedOnChange({ ...input, evaluationCommittee: next })
        }
        sectionNum={11}
      />
      <EvaluationCommitteeResultPanel input={effectiveInput} taxKind={taxKind} filingDeadline={filingDeadline} />
      {input.evaluationCommittee && (
        <EvaluationCommitteeFilingGuideCard taxKind={taxKind} />
      )}

      {/* 11. 결과 카드 — effectiveInput 사용으로 evaluationDate fallback 적용 */}
      <PerShareValuationResultCard input={effectiveInput} sectionNum={12} section22Applied={isSection22Major} />

      {/* 7. 별지 양식 PDF 출력 미리보기 — effectiveInput 사용으로 evaluationDate fallback 적용 */}
      <BesshiForm4Buppyo3PrintView input={effectiveInput} taxKind={taxKind} />
    </div>
  );
}

function EvaluationCommitteeResultPanel({
  input,
  taxKind = "inheritance",
  filingDeadline,
}: {
  input: UnlistedStockValuationInput;
  taxKind?: "inheritance" | "gift";
  filingDeadline?: string;
}) {
  const result = useMemo(() => {
    if (!input.evaluationCommittee) return null;
    try {
      if (input.totalShares <= 0 || input.ownedShares <= 0) return null;
      return evaluateUnlistedStockV2(input);
    } catch {
      return null;
    }
  }, [input]);

  if (!input.evaluationCommittee || !result?.evaluationCommitteeApplied) return null;

  return (
    <EvaluationCommitteeResultCard
      result={result.evaluationCommitteeApplied}
      taxpayerPerShareValuation={result.evaluationCommitteeApplied.taxpayerPerShareValuation}
      baseDate={input.evaluationDate}
      taxKind={taxKind}
      filingDeadline={filingDeadline}
    />
  );
}

function GoodwillPanel({ input, sectionNum }: { input: UnlistedStockValuationInput; sectionNum?: number }) {
  const result = useMemo(() => {
    try {
      if (input.totalShares <= 0 || input.ownedShares <= 0) return null;
      return evaluateUnlistedStockV2(input);
    } catch {
      return null;
    }
  }, [input]);

  if (!result) return null;
  return <GoodwillCalculationTable goodwill={result.goodwillCalculation} sectionNum={sectionNum} />;
}
