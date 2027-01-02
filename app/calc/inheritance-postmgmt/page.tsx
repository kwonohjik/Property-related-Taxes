"use client";

/**
 * 영농상속공제 사후관리 추징 시뮬레이터 (F-7)
 *
 * 법령: 상증법 §18의3④⑥⑦ + 시행령 §16⑥⑦⑧ (KoreanLaw MCP 검증 2026-05-21)
 *
 * 본 페이지는 상속 5년 후 발생하는 사후관리 위반 시 추징·이자상당액·신고기한을 시뮬레이션.
 * 본 마법사(/calc/inheritance)와 시간축 분리 — 별도 페이지.
 */

import { RecaptureInterestNotices } from "@/components/calc/inheritance/postmgmt/RecaptureInterestNotices";
import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { farmingPostMgmtDecree } from "@/lib/tax-engine/data/farming-decree-article";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { Suspense, useMemo, useState } from "react";
import { formatFarmingLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { useSearchParams } from "next/navigation";

import { CurrencyInput, parseAmount, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { foreignAddressHeirCondition } from "@/lib/calc/inheritance-gift-filing-deadline";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { Button } from "@/components/ui/button";
import { BesshiBuppyo6Section } from "@/components/calc/inheritance/besshi-buppyo-6";
import { buildBesshi6FromFarming } from "@/lib/calc/besshi-buppyo-6-data";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { hasUncountedPeriod } from "@/lib/tax-engine/deductions/postmgmt-excluded-period";
import { needsFarmingDisposalValues } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { farmingPostMgmtDateError } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { ExcludedPeriodFields } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import { toExcludedPeriods } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import type { ExcludedPeriodRow } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import { farmingStockGroundNeedsProviso } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { isOtherSimilarBarredForDisposal } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business";
import { NATIONAL_TAX_DEADLINE_SPECIAL_5 } from "@/lib/tax-engine/legal-codes/common";
import { CorporateStockGroundFields } from "@/components/calc/inheritance/postmgmt/CorporateStockGroundFields";
import { farmingDisposalValuesError } from "@/lib/tax-engine/deductions/farming-disposal-ratio";
import { FarmingDisposalValueFields } from "@/components/calc/inheritance/postmgmt/FarmingDisposalValueFields";
import { CURRENT_SURCHARGE_RATE } from "@/lib/tax-engine/data/installment-surcharge-rates";
import { INH } from "@/lib/tax-engine/legal-codes";
import type {
  FarmingCorporateStockDisposalGround,
  FarmingPostMgmtInput,
  FarmingPostMgmtJustifiedReason,
  FarmingPostMgmtViolation,
  FarmingPostMgmtResult,
} from "@/lib/tax-engine/types/inheritance-farming.types";
import { useInputBoundResult } from "@/lib/hooks/use-input-bound-result";
import { deathDateBelowTaxFloor } from "@/lib/calc/inheritance-required-inputs";
import { PRE_2016_POSTMGMT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FarmingPartialUseNotice } from "@/components/calc/inheritance/postmgmt/FarmingPartialUseNotice";
import { OriginalReturnFields } from "@/components/calc/inheritance/postmgmt/OriginalReturnFields";
import { RecaptureRecalculationNotices } from "@/components/calc/inheritance/postmgmt/OriginalReturnFields";
import { ZeroLimitNotice } from "@/components/calc/inheritance/postmgmt/OriginalReturnFields";
import { buildOriginalReturn } from "@/lib/calc/postmgmt-original-return";
import { isZeroLimitForm } from "@/lib/calc/postmgmt-original-return";
import { farmingRecaptureZeroAmountNotice } from "@/lib/calc/postmgmt-original-return";
import { originalReturnFormFromParams } from "@/lib/calc/postmgmt-original-return";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { farmingReportArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import type { InheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";

/** 처분·종사중단의 조문 번호는 상속개시일 시행본 */
const violationOptions = (
  articles: InheritanceDeductionArticles,
): Array<{ value: FarmingPostMgmtViolation; label: string; description: string }> => [
  { value: "asset_disposed", label: "영농상속재산 처분", description: `${shortArticle(articles.farmingDisposal)} (5년 내) — 처분한 비율만큼 산입` },
  { value: "farming_ceased", label: "영농 종사 중단", description: `${shortArticle(articles.farmingCeased)} (5년 내) — 상속인이 영농을 그만둔 경우, 공제액 전액 산입` },
  { value: "tax_fraud_conviction", label: "조세포탈 형 확정", description: "§18의3⑥2호 + §15⑲1호 (행위일 요건 있음)" },
  { value: "accounting_fraud", label: "회계부정 형 확정", description: "§18의3⑥2호 + §15⑲2호 (자산총액 5% 이상 · 행위일 요건 있음)" },
];

const JUSTIFIED_REASON_OPTIONS: Array<{
  value: FarmingPostMgmtJustifiedReason;
  label: string;
  description: string;
}> = [
  { value: "heir_death", label: "상속인 사망", description: "§16⑥1호" },
  { value: "overseas_relocation", label: "해외이주", description: "§16⑥2호 (해외이주법)" },
  { value: "expropriation", label: "수용·협의매수", description: "§16⑥3호 (공익사업법)" },
  { value: "government_transfer", label: "국가·지자체 양도·증여", description: "§16⑥4호" },
  { value: "land_exchange", label: "농지 교환·분합·대토", description: "§16⑥5호 (영농상)" },
  { value: "corporate_stock_disposal", label: "법인주식 처분", description: "§16⑥6호 (가·나목 · 최대주주 유지)" },
  { value: "other_similar", label: "기타 유사 사유", description: "§16⑥7호 (재정경제부령) — 병역의무·질병 요양·취학상 형편 등" },
];

/** §18의3⑥ 트랙 — 행위가 대상이 아닌 사유별 문구 (5년 경과·정당사유와 별개) */
const FRAUD_EXCLUDED_TEXT: Record<
  NonNullable<FarmingPostMgmtResult["fraudActExcluded"]>,
  { title: string; detail: string }
> = {
  inheritance_before_2023: {
    title: "2023.1.1. 전 상속개시분",
    detail: `조세포탈·회계부정 추징은 2023.1.1. 이후 상속개시분부터 적용합니다(${INH.FARMING_FRAUD_START_ADDENDA}) — 세액·이자 0원`,
  },
  act_before_2023: {
    title: "2023.1.1. 전 행위",
    detail: `조세포탈·회계부정 추징은 2023.1.1. 이후의 행위부터 적용합니다(${INH.FARMING_FRAUD_START_ADDENDA}) — 세액·이자 0원`,
  },
  outside_window: {
    title: "행위일이 대상 기간 밖",
    detail: `상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내의 행위만 해당합니다(${INH.FARMING_FRAUD_ACT_WINDOW} 괄호 — 제18조의3에서도 같다) — 세액·이자 0원`,
  },
};

// PR-G: 메인 마법사 → 본 페이지 진입 시 originalDeduction querystring 자동 채움
const FARMING_MAX_CAP = 3_000_000_000;  // §18의3① 30억

function sanitizeOriginalDeductionParam(raw: string | null): string {
  if (!raw) return "";
  const num = parseAmount(raw);
  if (!Number.isFinite(num) || num <= 0) return "";
  const capped = Math.min(num, FARMING_MAX_CAP);
  return String(capped);
}

/** YYYY-MM-DD 쿼리 파라미터만 수용 (메인 마법사 prefill — DateInput·신고기한 호환) */
function sanitizeDateParam(raw: string | null): string {
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
}

// 인쇄 — 고르지 않은 라디오 카드와 꺼진 토글은 뺀다(공용 컴포넌트는 고치지 않는다)
const PRINT_CHOSEN_ONLY =
  "print:[&_[data-slot=radio-card-group]:has([data-checked])>label:not([data-checked])]:hidden print:[&_[data-slot=toggle-card]:not([data-checked])]:hidden";

export default function FarmingPostMgmtPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">로딩 중…</div>}>
      <FarmingPostMgmtPageInner />
    </Suspense>
  );
}

function FarmingPostMgmtPageInner() {
  const searchParams = useSearchParams();
  const initialOriginalDeduction = sanitizeOriginalDeductionParam(
    searchParams.get("originalDeduction"),
  );
  // 메인 마법사 진입 시 신고기한(§67)·상속개시일 prefill — 가업 시뮬레이터와 동형(영농 prefill 강화)
  const initialFilingDeadline = sanitizeDateParam(searchParams.get("filingDeadline"));
  // 🔴 호출부(InheritanceTaxResultView.tsx:434)가 붙이는 파라미터명은 **deathDate**다.
  //    가업 시뮬레이터(family-business-postmgmt/page.tsx:120)도 deathDate를 쓴다 —
  //    여기만 inheritanceStartDate를 읽어 **상속개시일 prefill이 동작하지 않았다**(E2E GAP3-1이 잡음).
  //    직접 링크 하위호환을 위해 기존 이름도 계속 인정한다.
  const initialInheritanceStartDate = sanitizeDateParam(
    searchParams.get("deathDate") ?? searchParams.get("inheritanceStartDate"),
  );

  const [violation, setViolation] = useState<FarmingPostMgmtViolation>("asset_disposed");
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [violationDate, setViolationDate] = useState("");
  const [actDate, setActDate] = useState("");
  const [inheritanceStartDate, setInheritanceStartDate] = useState(
    initialInheritanceStartDate,
  );
  const [filingDeadline, setFilingDeadline] = useState(initialFilingDeadline);
  // 위 신고기한이 딸린 상속개시일 — 날짜가 달라지면 그 날짜의 6개월 기한을 쓴다(같은 날짜를 다시 치면 되살아난다)
  const [deadlineBase, setDeadlineBase] = useState(() =>
    isRealIsoDate(initialInheritanceStartDate) ? initialInheritanceStartDate : "",
  );
  const effectiveFilingDeadline =
    deadlineBase === "" || deadlineBase === inheritanceStartDate
      ? filingDeadline
      : isRealIsoDate(inheritanceStartDate)
        ? calcInheritanceFilingDeadline(inheritanceStartDate)
        : "";
  const [originalDeduction, setOriginalDeduction] = useState(initialOriginalDeduction);
  // 추징 재계산에 쓰는 당초 상속세 신고 내용. 메인 진입 시 querystring prefill.
  const [originalReturnForm, setOriginalReturnForm] = useState(() => originalReturnFormFromParams(searchParams));
  /**
   * 🔴 G-08: 이자상당액 이자율 — **현행 고시**를 기본값으로 둔다.
   * 종전 `"0.029"`는 2023-03-20~2024-03-21 구간의 **구율**이었다. 축 설명은
   * `family-business-postmgmt/page.tsx`의 같은 주석 참조(상증령 §16⑧3호도 「부과 당시」다).
   */
  const [interestRate, setInterestRate] = useState(String(CURRENT_SURCHARGE_RATE));
  const [justifiedReason, setJustifiedReason] = useState<FarmingPostMgmtJustifiedReason | "">("");
  const [maintainsMajorShareholder, setMaintainsMajorShareholder] = useState(false);
  // §16⑥6호 가·나목 — 기본값 없음
  const [stockGround, setStockGround] = useState<FarmingCorporateStockDisposalGround | "">("");
  const [stockProvisoMet, setStockProvisoMet] = useState(false);
  // 일부 처분 비율 — 상속개시일 현재 평가액 두 칸 (처분일 때만)
  // 5년에서 뺄 기간 — ④ 트랙(처분·종사중단)만
  const [excludedRows, setExcludedRows] = useState<ExcludedPeriodRow[]>([]);
  const [disposedValue, setDisposedValue] = useState("");
  const [totalValue, setTotalValue] = useState("");
  // 입력이 바뀌면 이전 결과를 보이지 않는다 — 화면의 입력과 결과 금액이 어긋나지 않게 (RO2612 r2-aux-results-04)
  const [result, setResult] = useInputBoundResult<FarmingPostMgmtResult>([violation, violationDate, actDate, inheritanceStartDate, effectiveFilingDeadline, originalDeduction, originalReturnForm, interestRate, justifiedReason, maintainsMajorShareholder, stockGround, stockProvisoMet, disposedValue, totalValue, excludedRows]);

  const articles = useMemo(() => inheritanceDeductionArticles(inheritanceStartDate || undefined), [inheritanceStartDate]);
  const isFourthParaViolation =
    violation === "asset_disposed" || violation === "farming_ceased";
  // §16⑥6호는 「주식 처분」의 사유다 — 종사 중단에는 선택지를 내지 않고 선택값도 비운다
  const showCorporateStockFields = violation === "asset_disposed" && justifiedReason === "corporate_stock_disposal";
  const stockDisposalInput = {
    maintainsMajorShareholder: showCorporateStockFields ? maintainsMajorShareholder : undefined,
    corporateStockDisposalGround: showCorporateStockFields ? stockGround || undefined : undefined,
    disposalGroundProvisoMet:
      showCorporateStockFields && farmingStockGroundNeedsProviso(stockGround) ? stockProvisoMet : undefined,
  };
  const stockGroundMissing = showCorporateStockFields && !stockGround;
  const resetCorporateStock = () => {
    setMaintainsMajorShareholder(false);
    setStockGround("");
    setStockProvisoMet(false);
  };
  const handleFilingDeadlineChange = (next: string) => {
    setFilingDeadline(next);
    setDeadlineBase(isRealIsoDate(inheritanceStartDate) ? inheritanceStartDate : "");
  };
  const excludedPeriods = isFourthParaViolation ? toExcludedPeriods(excludedRows) : undefined;
  const dateError = farmingPostMgmtDateError({
    excludedPeriods,
    violation,
    violationDate,
    actDate,
    inheritanceStartDate,
    filingDeadline: effectiveFilingDeadline,
  });
  const interestRateMissing = interestRate.trim() === "";

  const originalReturn = buildOriginalReturn(originalReturnForm, parseAmount(originalDeduction)).value;
  // 처분 비율이 결과를 바꿀 때만 두 가액을 묻는다 (5년 경과·정당사유·한도액 0원이면 추징이 0)
  const needsDisposalValues = needsFarmingDisposalValues(
    {
      violation,
      violationDate,
      inheritanceStartDate,
      justifiedReason: justifiedReason || undefined,
      excludedPeriods,
      ...stockDisposalInput,
    },
    isZeroLimitForm(originalReturnForm),
  );
  const disposalError = needsDisposalValues
    ? farmingDisposalValuesError(parseAmount(disposedValue), parseAmount(totalValue), parseAmount(originalDeduction))
    : undefined;

  const canCalculate = useMemo(() => {
    return (
      violationDate.length === 10 &&
      (isFourthParaViolation || actDate.length === 10) &&
      inheritanceStartDate.length === 10 &&
      !deathDateBelowTaxFloor(inheritanceStartDate) &&
      effectiveFilingDeadline.length === 10 &&
      parseAmount(originalDeduction) > 0 &&
      // 당초 신고 내용은 명시 입력 필수(빈칸=silent 0 방지) — 판정은 buildOriginalReturn
      originalReturn !== undefined &&
      !disposalError &&
      !dateError &&
      !stockGroundMissing &&
      !interestRateMissing &&
      Number(interestRate) >= 0 &&
      Number(interestRate) <= 1
    );
  }, [isFourthParaViolation, actDate, violationDate, inheritanceStartDate, effectiveFilingDeadline, originalDeduction, originalReturn, disposalError, dateError, stockGroundMissing, interestRateMissing, interestRate]);

  const reportArticle = farmingReportArticle(inheritanceStartDate || undefined, violationDate || undefined);
  const decree = farmingPostMgmtDecree(inheritanceStartDate || undefined);
  const d = (s: string) => farmingDecreeText(s, inheritanceStartDate || undefined);
  const isCurrentDecree = decree.rate === "§16⑦";

  // 부표 6이 쓰는 계산 입력 — 결과는 입력이 바뀌면 사라지므로 화면의 결과와 어긋나지 않는다
  const [besshiInput, setBesshiInput] = useState<FarmingPostMgmtInput | null>(null);
  const handleCalculate = () => {
    if (!originalReturn) return;
    const input: FarmingPostMgmtInput = {
      violation,
      violationDate,
      actDate: isFourthParaViolation ? undefined : actDate,
      inheritanceStartDate,
      filingDeadline: effectiveFilingDeadline,
      originalReturn,
      interestRate: Number(interestRate),
      justifiedReason: justifiedReason || undefined,
      excludedPeriods,
      ...stockDisposalInput,
      disposedFarmingAssetValue: needsDisposalValues ? parseAmount(disposedValue) : undefined,
      totalFarmingAssetValue: needsDisposalValues ? parseAmount(totalValue) : undefined,
    };
    setBesshiInput(input);
    setResult(calcFarmingPostMgmt(parseAmount(originalDeduction), input));
  };

  return (
    <div className={`max-w-3xl mx-auto p-4 space-y-6 ${PRINT_CHOSEN_ONLY}`}>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">영농상속공제 사후관리 시뮬레이터</h1>
        <p className="text-sm text-muted-foreground">
          {articles.farmingPostMgmt}·§18의3⑥ + 시행령 {isCurrentDecree ? "§16⑥⑦⑧⑩" : [decree.justified, decree.rate, decree.interest?.replace("상증령 ", "")].filter(Boolean).join("·")} 추징·이자상당액·신고기한 계산.
          5년 사후관리 위반({shortArticle(articles.farmingPostMgmt)}) 또는 조세포탈·회계부정 형 확정(§18의3⑥, 행위일 요건 있음) 시 사용.
        </p>
      </header>

      {/* PR-G: 메인 마법사 진입 시 사전 채움 안내 */}
      {initialOriginalDeduction && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 text-xs text-blue-700 dark:text-blue-300">
          ⓘ 메인 마법사에서 진입 — 공제받은 영농상속공제액{" "}
          <strong>{formatKRW(parseAmount(initialOriginalDeduction))}</strong>
          {initialFilingDeadline && (
            <>
              {" "}및 상속세 신고기한 <strong>{initialFilingDeadline}</strong>
            </>
          )}
          이 사전 입력되었습니다. 필요 시 수정 가능합니다.
        </div>
      )}

      {/* 위반 사유 */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">위반 사유</h2>
        <RadioCardGroup<FarmingPostMgmtViolation>
          name="violation"
          layout="stack"
          tone="rose"
          value={violation}
          options={violationOptions(articles)}
          onChange={(v) => {
            setViolation(v);
            // §18의3⑥ 트랙 진입 시 정당사유 초기화 (UI 일관성). 종사 중단에는 §16⑥6호가 없다
            const isFraud = v === "tax_fraud_conviction" || v === "accounting_fraud";
            if (isFraud || (v === "farming_ceased" && justifiedReason === "corporate_stock_disposal")) {
              setJustifiedReason("");
              resetCorporateStock();
            }
          }}
        />
        {(violation === "asset_disposed" || violation === "farming_ceased") && (
          <FarmingPartialUseNotice deathDate={inheritanceStartDate || undefined} />
        )}
      </section>

      {/* 일자·금액·이자율 */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            상속개시일
          </label>
          <DateInput value={inheritanceStartDate} onChange={setInheritanceStartDate} />
          {deathDateBelowTaxFloor(inheritanceStartDate) && (
            <div data-testid="postmgmt-death-date-block">
              <ToneCard tone="rose">
                <p className="text-xs">{PRE_2016_POSTMGMT_MESSAGE}</p>
              </ToneCard>
            </div>
          )}
          <p className="text-micro text-muted-foreground">
            {shortArticle(articles.farmingPostMgmt)} 5년 사후관리기간 기산 (경과 후 처분·종사중단은 무추징{isFourthParaViolation && " · 정당한 사유로 영농하지 못한 기간은 아래 「5년에서 뺄 기간」에 넣습니다"})
          </p>
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            상속세 신고기한 (§67)
          </label>
          <DateInput key={inheritanceStartDate} value={effectiveFilingDeadline} onChange={handleFilingDeadlineChange} />
          <p className="text-micro text-muted-foreground">이자상당액 기산일 산정용 — 상속개시일이 속하는 달의 말일부터 6개월({foreignAddressHeirCondition(inheritanceStartDate)} 9개월), 말일이 토·일·공휴일·근로자의 날이면 다음 날({NATIONAL_TAX_DEADLINE_SPECIAL_5})</p>
        </div>
        {!isFourthParaViolation && (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              조세포탈·회계부정 행위일
            </label>
            <DateInput value={actDate} onChange={setActDate} />
            <p className="text-micro text-muted-foreground">
              상속개시일 전 10년 ~ 상속개시일부터 5년 이내이고 2023.1.1. 이후인 행위만 해당합니다. 행위가 여러 번이면 이 조건에 맞는 행위일 하나를 입력하세요. 위반 발생일 칸에는 형 확정일을 넣습니다.
            </p>
          </div>
        )}
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            위반 발생일
          </label>
          <DateInput value={violationDate} onChange={setViolationDate} />
          <p className="text-micro text-muted-foreground">{shortArticle(articles.farmingPostMgmt)} 또는 §18의3⑥2호 사유 발생일</p>
        </div>
        <CurrencyInput
          label="공제받은 영농상속공제액"
          value={originalDeduction}
          onChange={setOriginalDeduction}
          hint={`원 상속 시 적용된 ${shortArticle(articles.farming)} 공제액 (최대 ${formatFarmingLimit(inheritanceStartDate || undefined)})`}
        />
        {needsDisposalValues && (
          <FarmingDisposalValueFields
            originalDeduction={originalDeduction}
            disposed={disposedValue}
            total={totalValue}
            onDisposedChange={setDisposedValue}
            onTotalChange={setTotalValue}
          />
        )}
        <div className="space-y-1 md:col-span-2">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            {/* 🔴 G-19: 근거는 국세기본법 **시행령** §43의3② 본문 → 시행규칙 §19의3다.
                국세기본법 제43조는 「과세표준신고의 관할」이고 제43조의3은 존재하지 않는다. */}
            이자율 (국세기본법 시행령 §43의3② 본문 → 시행규칙 §19의3) (소수)
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={interestRate}
            onChange={(e) => setInterestRate(e.target.value)}
            data-testid="fp-interest-rate"
            className="w-32 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {interestRateMissing && (
            <p className="text-xs text-rose-700 dark:text-rose-300">이자율을 입력하세요.</p>
          )}
          <p className="text-micro text-muted-foreground">
            현행 {(CURRENT_SURCHARGE_RATE * 100).toFixed(1)}% (국세기본법 시행규칙 §19의3 — 연 1천분의 31).{" "}
            {/* 이자상당액 근거는 트랙마다 다르다 — ④ 처분·종사중단은 령 §16⑧, ⑥2호 조세포탈·회계부정은 령 §16⑩ (RO2612 r2-aux-results-03) */}
            {!isFourthParaViolation || isCurrentDecree ? (
              <>{isFourthParaViolation ? INH.FARMING_POSTMGMT_INTEREST : INH.FARMING_FRAUD_INTEREST}3호는 <strong>부과 당시</strong>의 율을 적용하므로 고시가 바뀌면 직접 입력하세요.</>
            ) : decree.interest ? (
              <>{decree.interest}이 준용하는 이자 계산식은 <strong>부과 당시</strong>의 율을 적용하므로 고시가 바뀌면 직접 입력하세요.</>
            ) : (
              <>고시가 바뀌면 직접 입력하세요.</>
            )}
          </p>
        </div>
        {isFourthParaViolation && (
          <div className="md:col-span-2">
            <ExcludedPeriodFields
              business="영농"
              reasonArticle={d("상증령 §16⑥")}
              ruling={INH.FARMING_PERIOD_RULING}
              startDate={inheritanceStartDate}
              rows={excludedRows}
              onChange={setExcludedRows}
            />
          </div>
        )}
        {dateError && (
          <div className="md:col-span-2" data-testid="fp-date-error">
            <ToneCard tone="rose">
              <p className="text-xs">{dateError}</p>
            </ToneCard>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <OriginalReturnFields
          value={originalReturnForm}
          onChange={setOriginalReturnForm}
          originalDeduction={originalDeduction}
        />
        {/* 산입 근거는 트랙마다 다르다 — ④ 처분·종사중단은 법 §18의3④ 전단, ⑥2호 조세포탈·회계부정은 법 §18의3⑥2호 전단 (RO2612 E2 리뷰) */}
        {!isZeroLimitForm(originalReturnForm) && (
          <p className="text-xs text-muted-foreground" data-testid="postmgmt-recapture-basis">
            추징세액은 산입액을 과세가액에 더해 §24 공제 한도를 다시 계산한 상속세 증가분({isFourthParaViolation ? articles.farmingPostMgmt : INH.FARMING_FRAUD_RECAPTURE} 전단·{INH.TAX_RATE} 누진)
          </p>
        )}
      </section>

      {/* 정당사유 — §18의3④ 트랙만 */}
      {isFourthParaViolation && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">정당한 사유 ({d("§16⑥")}, 선택)</h2>
          <p className="text-caption text-muted-foreground">
            적용 시 추징 면제. 사유에 해당하지 않으면 빈칸 유지.
          </p>
          <RadioCardGroup<FarmingPostMgmtJustifiedReason | "">
            name="justifiedReason"
            layout="stack"
            tone="emerald"
            value={justifiedReason}
            options={[
              { value: "", label: "해당 없음", description: "정당사유 없음 (추징 적용)" },
              ...JUSTIFIED_REASON_OPTIONS.filter(
                (o) => o.value !== "corporate_stock_disposal" || violation === "asset_disposed",
              ).map((o) => ({
                ...o,
                description:
                  o.value === "other_similar" && isOtherSimilarBarredForDisposal(violation)
                    ? `${d(o.description)}. 재산 처분에는 적용되지 않습니다(상증칙 §6 단서)`
                    : d(o.description),
              })),
            ]}
            onChange={(v) => {
              setJustifiedReason(v);
              resetCorporateStock();
            }}
          />
          {showCorporateStockFields && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-800 p-3 space-y-2">
              {/* native checkbox 금지 — 분기 토글은 ToggleCard 강제(components/calc/CLAUDE.md). (IG-093) */}
              <ToggleCard
                tone="emerald"
                size="sm"
                title={d("법인주식 처분 후에도 최대주주 지위 유지 (§16⑥6호 단서)")}
                checked={maintainsMajorShareholder}
                onCheckedChange={setMaintainsMajorShareholder}
                data-testid="fp-maintains-major-shareholder"
              />
              <p className="text-micro text-emerald-700 dark:text-emerald-300">
                미체크 시 정당사유 불인정 → 추징 적용
              </p>
              <CorporateStockGroundFields
                ground={stockGround}
                onGroundChange={(v) => {
                  setStockGround(v);
                  setStockProvisoMet(false);
                }}
                deathDate={inheritanceStartDate || undefined}
                provisoMet={stockProvisoMet}
                onProvisoMetChange={setStockProvisoMet}
              />
            </div>
          )}
        </section>
      )}

      <Button
        type="button"
        onClick={handleCalculate}
        disabled={!canCalculate}
        className="w-full print:hidden"
      >
        추징세액 계산
      </Button>

      {/* 결과 */}
      {result && (
        <section className="rounded-xl border-2 border-primary bg-primary/5 p-5 space-y-3">
          <h2 className="text-sm font-semibold">사후관리 추징 결과</h2>
          {result.noDeductionBenefit ? (
            <div className="space-y-1.5">
              <p className="text-lg font-bold">추징세액·이자상당액 0원 (공제받은 금액 없음)</p>
              <ZeroLimitNotice />
            </div>
          ) : !result.recaptureRequired ? (
            <div className="space-y-1.5">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {result.fraudActExcluded
                  ? `✓ 추징 대상 아님 (${FRAUD_EXCLUDED_TEXT[result.fraudActExcluded].title})`
                  : result.outsideManagementPeriod
                    ? result.managementPeriod
                      ? "✓ 추징 대상 아님 (사후관리기간 경과)"
                      : "✓ 추징 대상 아님 (5년 사후관리기간 경과)"
                    : "✓ 추징 면제 (정당사유 인정)"}
              </p>
              <p className="text-xs text-muted-foreground">
                {result.fraudActExcluded
                  ? FRAUD_EXCLUDED_TEXT[result.fraudActExcluded].detail
                  : result.outsideManagementPeriod
                    ? result.managementPeriod
                      ? `사후관리 만료일 ${result.managementPeriod.end}(5년 + 뺀 ${result.managementPeriod.excludedDays.toLocaleString("ko-KR")}일) 경과 후 처분·종사중단 — ${shortArticle(articles.farmingPostMgmt)} 추징 대상 아님 (세액·이자 0원)`
                      : `상속개시일부터 5년 경과 후 처분·종사중단 — ${shortArticle(articles.farmingPostMgmt)} 추징 대상 아님 (세액·이자 0원). ${
                          !excludedPeriods
                            ? "정당한 사유로 영농에 종사하지 못한 기간이 있었다면 「5년에서 뺄 기간」에 넣어 다시 계산하세요."
                            : hasUncountedPeriod(inheritanceStartDate, excludedPeriods)
                              ? "5년 만료일 뒤에 시작한 기간은 더하지 않았습니다."
                              : ""
                        }`
                    : d("§16⑥ 정당사유 적용 — 추징세액·이자상당액 모두 0원")}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-3xl font-bold tracking-tight">
                {formatKRW(result.totalRecapture)}
              </p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">추징세액 (재계산 증가분)</p>
                  <p className="font-semibold">{formatKRW(result.recaptureAmount)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    {(() => {
                      const basis = isFourthParaViolation ? decree.interest : INH.FARMING_FRAUD_INTEREST;
                      return basis ? `이자상당액 (${basis})` : "이자상당액";
                    })()}
                  </p>
                  <p className="font-semibold text-amber-700 dark:text-amber-400">
                    + {formatKRW(result.interestAmount)}
                  </p>
                </div>
              </div>
            </div>
          )}
          <RecaptureRecalculationNotices recalculation={result.recalculation} />
          <RecaptureInterestNotices noInterest={result.interestNotApplicable} confirmations={result.confirmationNeeded} />
          {result.recaptureRequired && result.totalRecapture === 0 && (
            <ToneCard tone="amber">
              <p className="text-xs" data-testid="farming-postmgmt-zero-amount-filing">{farmingRecaptureZeroAmountNotice(inheritanceStartDate || undefined, violationDate || undefined)}</p>
            </ToneCard>
          )}
          {/* §18의3⑦ 신고·납부 의무는 ④ 또는 ⑥2호에 해당할 때만 생긴다 — 5년 경과·정당사유 면제 건에는
              기한을 그리지 않는다(가업 페이지 「—」와 같은 축). RO2612 r2-aux-results-06 */}
          {result.recaptureRequired && (
            <div className="border-t border-border pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{reportArticle ? `신고기한 (${shortArticle(reportArticle)})` : "신고기한"}</span>
                <span className="font-medium">{result.reportDeadline}</span>
              </div>
              {!result.interestNotApplicable && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">적용 일수</span>
                  <span className="font-medium">{result.interestDays}일</span>
                </div>
              )}
            </div>
          )}

          {/* breakdown 펼침 */}
          <div className="border-t border-border pt-3">
            <button
              type="button"
              aria-expanded={breakdownOpen}
              onClick={() => setBreakdownOpen((v) => !v)}
              className="flex items-center gap-2 text-xs font-semibold"
            >
              <span>산식 상세 펼침</span>
              <span className={expandToggleClass("slate")} aria-hidden>{expandToggleLabel(breakdownOpen)}</span>
            </button>
            <ul className={`${breakdownOpen ? "" : "hidden print:block "}mt-2 space-y-1 text-caption`}>
              {result.breakdown.map((step, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="text-muted-foreground">
                    {step.label}
                    {step.note && <span className="block text-micro text-gray-600 dark:text-gray-400">{step.note}</span>}
                  </span>
                  {step.amount !== 0 && (
                    <span className="font-mono tabular-nums">{formatKRW(step.amount)}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {result && besshiInput && (
        <BesshiBuppyo6Section forms={buildBesshi6FromFarming(result, besshiInput, parseAmount(originalDeduction))} />
      )}
    </div>
  );
}
