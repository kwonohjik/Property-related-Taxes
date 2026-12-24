"use client";

/**
 * UnlistedStockSimpleFields — 비상장주식 간편평가 입력 필드 (PR-2 분리)
 *
 * UnlistedStockEditor의 입력부 JSX를 800줄 정책 준수를 위해 분리.
 * 공통속성 4블록(FarmingCategory·FamilyBusiness·FinancialDeduction·HeirAllocation)은
 * UnlistedStockEditor에 남아 있음 (PR-4에서 EstateCommonAttributesSection으로 분리 예정).
 *
 * 상증법 §63①1호 다목, 시행령 §54
 *
 * PR-2 (3년치 순손익 입력):
 *  - weightedNetIncome 단일 칸 → netIncomeY1/Y2/Y3 3칸으로 교체
 *  - 연도별 결손(적자): 토글 없이 음수 직접 입력 (CurrencyInput allowNegative). signed 값 store 저장.
 *  - 음수 순자산도 직접 입력 — 엔진에서 0 처리 (상증령 §55① 전단).
 *  - 가중평균 미리보기: calcCompanyWeightedNetIncome3Y import (single-source)
 */

import { useMemo, useState, type ReactNode } from "react";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { CurrencyInput, parseAmount, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { VALUATION } from "@/lib/tax-engine/legal-codes";
import {
  calcUnlistedStockPerShareValue,
  calcCompanyWeightedNetIncome3Y,
  resolveWeightedNetIncome,
} from "@/lib/tax-engine/property-valuation-stock";
import { evaluateUnlistedSimpleStock } from "@/lib/tax-engine/property-valuation-stock";
import type { UnlistedSimpleStockValuation } from "@/lib/tax-engine/property-valuation-stock";
import { StockMaxShareholderPremiumToggle } from "@/components/calc/inheritance/shared/StockMaxShareholderPremiumToggle";
import { premiumMultiplierPercentLabel } from "@/lib/calc/max-shareholder-premium-display";
import { premiumExclusionDisplayLabel } from "@/lib/calc/max-shareholder-premium-display";
import { buildDefaultFiscalYears } from "@/lib/tax-engine/property-valuation/fiscal-year-annualize";
import type { EstateItem, UnlistedStockData, UnlistedAssetValueOnlyReason } from "@/lib/tax-engine/types/inheritance-gift.types";
import { UnlistedStockSpecialReasonSection } from "@/components/calc/inheritance/UnlistedStockSpecialReasonSection";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { section54_1FloorPercentLabel } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { section54_1EraNotices } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { section54_4BasisText } from "@/lib/tax-engine/data/section-54-4-basis-labels";

// ============================================================
// §54④ 호별 분류 — 1·2·6호(무조건 순자산) / 3·5호(단서 조건부) / undefined(본칙)
// 엔진 분기와 단일 진실 (lib/tax-engine/property-valuation-stock.ts:592-614).
// ============================================================

/**
 * 순손익가치 입력이 **화면에 필요한지** 판정.
 *
 * 🔴 IG-087: 「최종 평가액이 순자산가치인가」와 「순손익 입력이 필요한가」는 **다른 질문**이다.
 * 6호(잔여 존속기한 3년 이내)의 최종값은 순자산가치지만, 그 순자산가치에는 §59② 영업권이
 * 가산되고(`netAssetWithGoodwill`), 영업권의 분자는 3년치 순손익이다
 * (`resolveWeightedNetIncome3yForGoodwill`). 엔진의 `mapToNetAssetOnlyReason`이 6호를
 * `undefined`로 매핑하는 것이 바로 「§55③ 배제 대상 아님 → 영업권 정상 가산」이라는 뜻이다.
 * ⇒ 6호에서 3칸을 숨기면 영업권이 **항상 0**이 되어 평가액이 과소 산정된다.
 *
 * 실제로 숨겨도 되는 것은 §55③이 영업권을 배제하는 1호(청산)·2호(3년 미만)뿐이다.
 */
function isNetIncomeRequired(reason: UnlistedAssetValueOnlyReason | undefined): boolean {
  if (!reason) return true; // 본칙 §54①: max(가중평균, 순자산 80%)
  // 1호·2호: §55③ 영업권 배제 → 순손익이 어디에도 쓰이지 않는다
  if (reason === "liquidation" || reason === "lt3y") return false;
  // 3호·5호: 단서 (가중평균 < 순자산일 때만 순자산) → 가중평균 계산 필요
  // 6호: 최종값은 순자산가치지만 §59② 영업권 산정에 3년치 순손익이 필요
  return true;
}

/** 6호(잔여 존속기한 3년 이내) — 최종값은 순자산가치이나 영업권 산정에 순손익이 필요. */
function isGoodwillOnlyReason(reason: UnlistedAssetValueOnlyReason | undefined): boolean {
  return reason === "remaining_3y";
}

/** 3호·5호 단서 사유 여부 (UI 안내 카드 노출용). */
function isConditionalReason(reason: UnlistedAssetValueOnlyReason | undefined): boolean {
  return reason === "real_estate_80" || reason === "stock_80";
}

// ============================================================
// 섹션 카드 (번호 원 + tone) — V2 CorporateInfoSection 패턴 차용
// Tailwind 정적 tone 매핑 (dynamic class 금지 — JIT purge 방지)
// ============================================================

type SectionTone = "sky" | "emerald" | "violet";

const SECTION_TONE: Record<SectionTone, { wrap: string; circle: string; title: string }> = {
  sky: {
    wrap: "border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-900/10",
    circle: "bg-sky-200 text-sky-800",
    title: "text-sky-700 dark:text-sky-300",
  },
  emerald: {
    wrap: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-900/10",
    circle: "bg-emerald-200 text-emerald-800",
    title: "text-emerald-700 dark:text-emerald-300",
  },
  violet: {
    wrap: "border-violet-200 dark:border-violet-800 bg-violet-50/40 dark:bg-violet-900/10",
    circle: "bg-violet-200 text-violet-800",
    title: "text-violet-700 dark:text-violet-300",
  },
};

// 간편평가 전용 FieldCard 그리드 — 좌 라벨 확대 / 우 입력 축소 (공용 FieldCard 기본 [160px_1fr] override).
// 금액 입력란 폭을 기본 대비 약 절반으로 줄이고 그만큼 라벨 영역을 넓힘 (twMerge가 grid-cols 충돌 해소).
const FIELD_GRID = "grid sm:grid-cols-[3fr_2fr]";

function SimpleSectionCard({
  num,
  tone,
  title,
  testid,
  children,
}: {
  num: number;
  tone: SectionTone;
  title: string;
  testid: string;
  children: ReactNode;
}) {
  const t = SECTION_TONE[tone];
  return (
    <div data-testid={testid} className={`rounded-lg border ${t.wrap} p-3 space-y-3`}>
      <div className="flex items-center gap-2">
        <span
          data-testid={`simple-section-num-${num}`}
          className={`flex h-5 w-5 items-center justify-center rounded-full ${t.circle} text-micro font-bold select-none`}
        >
          {num}
        </span>
        <p className={`text-xs font-semibold ${t.title}`}>{title}</p>
      </div>
      {children}
    </div>
  );
}

// ============================================================
// 비상장주식 유틸 (단일 source — UnlistedStockEditor에서 re-export)
// ============================================================

export function defaultStockData(existing?: UnlistedStockData): UnlistedStockData {
  return {
    totalShares: 0,
    ownedShares: 0,
    weightedNetIncome: 0,
    capitalizationRate: 0.1,
    netAssetValue: 0,
    ...existing,
  };
}

// ============================================================
// 비상장주식 계산 미리보기 (단일 source — UnlistedStockEditor에서 re-export)
// ============================================================

// §55③ 영업권 자동 배제 사유 한국어 라벨 (엔진 echo goodwill.excludedByLaw)
const GOODWILL_EXCLUSION_LABEL: Record<
  NonNullable<ReturnType<typeof calcUnlistedStockPerShareValue>["goodwill"]["excludedByLaw"]>,
  string
> = {
  liquidation: "청산·해산·합병 (§55③ 1호)",
  real_estate_80: "부동산 80% 이상 (§55③ 1호)",
  lt3y: "사업개시 3년 미만 (§55③ 2호)",
  continuous_loss_3y: "직전 3년 계속 결손 (§55③ 3호)",
};

interface UnlistedPreviewProps {
  preview: ReturnType<typeof calcUnlistedStockPerShareValue>;
  ownedShares: number;
  isRealEstateHeavy: boolean;
  isDeficit: boolean;
  isMinValueApplied: boolean;
  /** 회사 전체 3년 가중평균 순손익 (§56①) — 1주당 순손익가치 산출근거 표시용 */
  companyWeightedNetIncome?: number;
  /** §54①·④ 평가기준일 연혁 고지 (section54_1EraNotices · U-19) */
  eraNotices?: string[];
  /** §63③ 최대주주 할증까지 반영한 평가 (evaluateUnlistedSimpleStock · U-26) — 있으면 총 평가액이 이 값 */
  simpleValuation?: UnlistedSimpleStockValuation | null;
  /** §54④ 순자산가치 사유 — 있으면 80% 하한 행·적자 경고 대신 §54④ 평가 줄 (U-27) */
  assetValueOnlyReason?: UnlistedAssetValueOnlyReason;
}

export function UnlistedStockPreview({
  preview,
  ownedShares,
  isRealEstateHeavy,
  isDeficit,
  isMinValueApplied,
  companyWeightedNetIncome,
  eraNotices,
  simpleValuation,
  assetValueOnlyReason,
}: UnlistedPreviewProps) {
  const totalValue = simpleValuation ? simpleValuation.totalValue : preview.perShareFinalValue * ownedShares;
  const premium = simpleValuation?.premium;
  const iw = isRealEstateHeavy ? 2 : 3;
  const aw = isRealEstateHeavy ? 3 : 2;
  const goodwill = preview.goodwill;
  const hasGoodwill = goodwill.goodwillFinal > 0;
  const [goodwillOpen, setGoodwillOpen] = useState(false);
  // §54① 단서 하한율 — 평가기준일 연혁(U-19). 0이면 하한 없음.
  const hasMinFloor = preview.perShareMinRate > 0;
  const minPct = section54_1FloorPercentLabel(preview.perShareMinRate);

  return (
    <div className="rounded-md bg-gray-50 dark:bg-gray-800 px-3 py-3 text-xs space-y-1.5">
      <p className="font-semibold text-gray-600 dark:text-gray-300 mb-2">계산 내역</p>

      {companyWeightedNetIncome != null && (
        <div className="flex justify-between text-gray-600 dark:text-gray-400 text-caption">
          <span>
            3년 가중평균 순손익 (회사 전체, §56①)
          </span>
          <span>{Math.floor(companyWeightedNetIncome).toLocaleString("ko-KR")}</span>
        </div>
      )}
      <div className="flex justify-between text-gray-600 dark:text-gray-400">
        <span>1주당 순손익가치</span>
        <span>{preview.perShareIncomeValue.toLocaleString("ko-KR")}</span>
      </div>

      {/* 영업권(§59②) 가산 — 이미지25 ㉮㉯㉰㉱ */}
      <div className="border-t border-gray-200 dark:border-gray-700 pt-1.5 mt-1.5 space-y-1">
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>㉮ 영업권 포함 전 순자산가액 <span className="text-micro text-gray-600 dark:text-gray-400">(회사 전체)</span></span>
          <span>{goodwill.selfCapital.toLocaleString("ko-KR")}</span>
        </div>
        {hasGoodwill ? (
          <>
            <div className="flex justify-between items-start text-gray-600 dark:text-gray-400">
              <button
                type="button"
                onClick={() => setGoodwillOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 text-left text-indigo-700 dark:text-indigo-400 print:hidden"
              >
                <span className="hover:underline">㉯ 영업권 평가액 (§59②) 산출근거</span>
                <span className={expandToggleClass("slate")} aria-hidden>{expandToggleLabel(goodwillOpen)}</span>
              </button>
              <span className="hidden print:inline">㉯ 영업권 평가액 (§59②)</span>
              <span>{goodwill.goodwillFinal.toLocaleString("ko-KR")}</span>
            </div>
            {/* 산출근거 6줄 — 인쇄 시 자동 펼침 (print-only-css-toggle) */}
            <div className={`${goodwillOpen ? "block" : "hidden print:block"} rounded bg-indigo-50/60 dark:bg-indigo-900/20 px-2 py-1.5 space-y-0.5 text-caption text-gray-600 dark:text-gray-400`}>
              <div className="flex justify-between"><span>가. 최근 3년 가중평균 순손익액</span><span>{goodwill.weightedAvg3y.toLocaleString("ko-KR")}</span></div>
              <div className="flex justify-between"><span>나. 가 × 50%</span><span>{goodwill.weightedAvgHalf.toLocaleString("ko-KR")}</span></div>
              <div className="flex justify-between"><span>다. 자기자본 (영업권 포함 전 순자산)</span><span>{goodwill.selfCapital.toLocaleString("ko-KR")}</span></div>
              <div className="flex justify-between"><span>마. 다 × 이자율(10%)</span><span>{goodwill.selfCapitalRate.toLocaleString("ko-KR")}</span></div>
              <div className="flex justify-between"><span>초과이익 (나 − 마, 음수 시 0)</span><span>{goodwill.annualExcessProfit.toLocaleString("ko-KR")}</span></div>
              <div className="flex justify-between font-medium text-gray-600 dark:text-gray-300"><span>자. 영업권 = 초과이익 × 5년 연금현가</span><span>{goodwill.goodwillFinal.toLocaleString("ko-KR")}</span></div>
              <p className="text-micro text-gray-600 dark:text-gray-400 pt-0.5">5년 연금현가계수 3.7908 적용 (상증령 §59② · 상증규 §19① 10%)</p>
            </div>
            <div className="flex justify-between text-gray-600 dark:text-gray-400">
              <span>㉰ 영업권 포함 순자산가액 <span className="text-micro text-gray-600 dark:text-gray-400">(회사 전체)</span></span>
              <span>{preview.netAssetWithGoodwill.toLocaleString("ko-KR")}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between text-gray-600 dark:text-gray-400 text-caption">
            <span>㉯ 영업권 (§59②)</span>
            <span>
              0 — 미가산
              {goodwill.excludedByLaw ? ` (${GOODWILL_EXCLUSION_LABEL[goodwill.excludedByLaw]})` : ""}
            </span>
          </div>
        )}
      </div>

      <div className="flex justify-between text-gray-600 dark:text-gray-400">
        <span>{hasGoodwill ? "㉱ 1주당 순자산가치 (영업권 포함)" : "1주당 순자산가치"}</span>
        <span>{preview.perShareAssetValue.toLocaleString("ko-KR")}</span>
      </div>
      <div className="flex justify-between text-gray-600 dark:text-gray-400">
        <span>
          가중평균 <Frac top={`순손익×${iw} + 순자산×${aw}`} bottom="5" />
        </span>
        <span>{preview.perShareWeightedValue.toLocaleString("ko-KR")}</span>
      </div>
      {!assetValueOnlyReason && (
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>{hasMinFloor ? `최소값 (순자산가치 × ${minPct})` : "최소값 (평가기준일 2017.4.1. 전 — 하한 없음)"}</span>
          <span>{hasMinFloor ? preview.perShareMinValue.toLocaleString("ko-KR") : "—"}</span>
        </div>
      )}
      <div className="flex justify-between font-semibold text-gray-700 dark:text-gray-200 border-t border-gray-200 dark:border-gray-700 pt-1">
        <span>1주당 최종 평가액</span>
        <span className={isMinValueApplied ? "text-amber-700 dark:text-amber-400" : ""}>
          {preview.perShareFinalValue.toLocaleString("ko-KR")}
          {isMinValueApplied && " (최소값 적용)"}
        </span>
      </div>
      {premium && premium.premiumRate > 0 && (
        <div data-testid="simple-preview-premium" className="flex justify-between font-semibold text-gray-700 dark:text-gray-200">
          <span>최대주주 할증 후 1주당 (§63③ — 1주당 최종 평가액 × {premiumMultiplierPercentLabel(premium.premiumPercent)})</span>
          <span>{premium.premiumPerShare.toLocaleString("ko-KR")}</span>
        </div>
      )}
      {premium?.exclusionReason && (
        <div data-testid="simple-preview-premium-excluded" className="flex justify-between text-gray-600 dark:text-gray-400 text-caption">
          <span>최대주주 할증 배제 ({premiumExclusionDisplayLabel(premium.exclusionReason, premium.smeExcludedBy)})</span>
          <span>0%</span>
        </div>
      )}

      <div className="flex justify-between font-bold text-base border-t border-gray-300 dark:border-gray-600 pt-2 mt-1">
        <span className="text-gray-700 dark:text-gray-200">총 평가액</span>
        <span className="text-indigo-700 dark:text-indigo-300">{formatKRW(totalValue)}</span>
      </div>

      {/* §54④ 사유 — 본칙(§54①) 80% 하한이 아니라 순자산가치로 평가 (3·5호는 단서 비교 결과) */}
      {assetValueOnlyReason && (
        <p
          data-testid="simple-preview-section-54-4-basis"
          className="text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 rounded px-2 py-1 mt-1"
        >
          ℹ️ {section54_4BasisText(assetValueOnlyReason, preview.perShareFinalValue, preview.perShareAssetValue)}
        </p>
      )}

      {/* 경고 메시지 */}
      {isDeficit && (
        <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1 mt-1">
          ⚠️ 적자법인 — 순손익가치 0 적용{hasMinFloor ? `, 최소값(순자산 ${minPct}) 기준` : ""}
          {goodwill.excludedByLaw === "continuous_loss_3y" && " · 영업권 미가산 (§55③ 3호)"}
        </p>
      )}
      {/* §55③ 배제 (적자 외 사유 — 청산·부동산80%·3년미만) */}
      {!isDeficit && goodwill.excludedByLaw && (goodwill.excludedByLaw !== "continuous_loss_3y" || assetValueOnlyReason) && (
        <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1 mt-1">
          ⚠️ 영업권 미가산 — {GOODWILL_EXCLUSION_LABEL[goodwill.excludedByLaw]}
        </p>
      )}
      {isMinValueApplied && !isDeficit && (
        <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1 mt-1">
          ⚠️ 가중평균 &lt; 최소값 — 순자산가치 {minPct} 최소값 적용
        </p>
      )}
      {simpleValuation?.premiumNotices.map((n) => (
        <p key={n} data-testid="simple-preview-premium-notice" className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1 mt-1">
          ⚠️ {n}
        </p>
      ))}
      {eraNotices?.map((n) => (
        <p key={n} data-testid="simple-preview-era-notice" className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1 mt-1">
          ⚠️ {n}
        </p>
      ))}
    </div>
  );
}

// ============================================================
// Props
// ============================================================

export interface UnlistedStockSimpleFieldsProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  /** 상속세("inheritance") 또는 증여세("gift") — 연도 라벨 문구에 사용 */
  mode?: "inheritance" | "gift";
  /** 평가기준일(상속개시일/증여일, YYYY-MM-DD) — 사업연도 연도 표시 계산용 */
  valuationDate?: string;
}

// ============================================================
// 간편평가 입력 필드 (회사명·부동산과다보유·§54④사유·주식수·순손익·순자산·미리보기)
// ============================================================

export function UnlistedStockSimpleFields({
  item,
  onUpdate,
  mode = "inheritance",
  valuationDate,
}: UnlistedStockSimpleFieldsProps) {
  const set = (patch: Partial<EstateItem>) => onUpdate({ ...item, ...patch });
  const setStock = (patch: Partial<UnlistedStockData>) =>
    set({ unlistedStockData: { ...defaultStockData(item.unlistedStockData), ...patch } });

  const data = item.unlistedStockData;
  // 부동산과다보유법인 — store(unlistedStockData)에서 read. heavyMap local state 폐지(엔진 도달 보장).
  const isRealEstateHeavy = data?.isRealEstateHeavy ?? false;

  // 결손(적자)은 별도 토글 없이 음수를 직접 입력받는다 (CurrencyInput allowNegative).
  // store(netIncomeY1~Y3)에 signed 값 그대로 저장 → 가중평균이 음수면 엔진에서 0 처리 (상증령 §56① 단서).

  // 연도 라벨 문구 — 상속개시일 vs 증여일
  const baseLabel = mode === "gift" ? "증여일" : "상속개시일";

  // 사업연도 연도 — 평가기준일(상속개시일/증여일) 기준 직전 1·2·3 사업연도.
  // V2와 동일 로직(buildDefaultFiscalYears — 12.31.이면 그해가 1년전) 재사용 (single source).
  // 평가기준일 미입력 시 null → 기존 상대 표기("상속개시일 -1년")로 fallback.
  const fyYears = useMemo<[string, string, string] | null>(() => {
    const date = toOptionalDate(valuationDate);
    if (!date) return null;
    const fys = buildDefaultFiscalYears(date);
    return [fys[0].fiscalYearLabel, fys[1].fiscalYearLabel, fys[2].fiscalYearLabel];
  }, [valuationDate]);

  // ──────────────────────────────────────────────────────────────
  // 가중평균 미리보기 — 엔진 헬퍼 single-source (UI 자체 산식 금지)
  // ──────────────────────────────────────────────────────────────
  const weightedNetIncomePreview = useMemo(() => {
    const has3y =
      data?.netIncomeY1 != null ||
      data?.netIncomeY2 != null ||
      data?.netIncomeY3 != null;
    if (!has3y) return null;
    return calcCompanyWeightedNetIncome3Y(
      data?.netIncomeY1 ?? 0,
      data?.netIncomeY2 ?? 0,
      data?.netIncomeY3 ?? 0,
    );
  }, [data?.netIncomeY1, data?.netIncomeY2, data?.netIncomeY3]);

  // 계산 미리보기
  const preview = useMemo(() => {
    if (!data || data.totalShares <= 0) return null;
    try {
      // 평가기준일 — §54④ 단서 연혁 게이트(U-03), 엔진(computeStockValuation)과 같은 값
      return calcUnlistedStockPerShareValue(data, isRealEstateHeavy, toOptionalDate(valuationDate));
    } catch {
      return null;
    }
  }, [data, isRealEstateHeavy, valuationDate]);

  // §63③ 최대주주 할증까지 — 실제 세액 경로(computeStockValuation)와 같은 함수 (U-26)
  const simpleValuation = useMemo(() => {
    if (!data || data.totalShares <= 0) return null;
    try {
      return evaluateUnlistedSimpleStock(item, toOptionalDate(valuationDate));
    } catch {
      return null;
    }
  }, [item, data, valuationDate]);

  // 적자법인 판정: resolveWeightedNetIncome 기준 (엔진과 동일 로직)
  //   U-27: §54④ 사유가 있으면 엔진이 80% 하한(§54① 단서)을 쓰지 않으므로 적자 경고 대상이 아니다
  const isDeficit = data && !data.assetValueOnlyReason ? resolveWeightedNetIncome(data) <= 0 : false;

  // resolvedNetIncome > 0인데 1주당 순손익가치가 0으로 절사되는 경우
  const resolvedNetIncome = data ? resolveWeightedNetIncome(data) : 0;

  return (
    <div className="space-y-3 border-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/30 dark:bg-indigo-900/10 rounded-lg p-4">
      {/* 법적 근거 안내 */}
      <p className="text-xs text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 rounded px-3 py-2">
        ℹ️ 1주당 가치 = <Frac top="순손익가치×3 + 순자산가치×2" bottom="5" /> (상증법 §63①1호 다목, 시행령 §54)
      </p>

      {/* ① 평가 대상·주식 수 */}
      <SimpleSectionCard num={1} tone="sky" title="평가 대상·주식 수" testid="simple-section-shares">
        <FieldCard label="회사명" required htmlFor="simple-corp-name" hint="비상장법인의 상호" className={FIELD_GRID}>
          <input
            id="simple-corp-name"
            type="text"
            value={item.name}
            onChange={(e) => set({ name: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </FieldCard>

        <FieldCard
          label="총 발행주식 수"
          required
          unit="주"
          htmlFor="simple-total-shares"
          hint="회사 전체 발행주식 총수 — 평가기준일 현재 (시행령 §56③)"
          className={FIELD_GRID}
        >
          <IntegerInput
            id="simple-total-shares"
            ariaLabel="총 발행주식 수"
            value={data?.totalShares}
            onChange={(v) => setStock({ totalShares: v })}
          />
        </FieldCard>

        <FieldCard
          label="피상속인·수증자 보유 주식 수"
          required
          unit="주"
          htmlFor="simple-owned-shares"
          hint="피상속인(또는 수증자)이 보유한 주식 수. 총 발행주식 수의 일부."
          className={FIELD_GRID}
        >
          <IntegerInput
            id="simple-owned-shares"
            ariaLabel="피상속인·수증자 보유 주식 수"
            value={data?.ownedShares}
            onChange={(v) => setStock({ ownedShares: v })}
          />
        </FieldCard>
      </SimpleSectionCard>

      {/* 부동산과다보유법인 여부 */}
      <ToggleCard
        tone="rose"
        title="부동산과다보유법인"
        description="토지·건물·부동산권리 합계가 자산총액의 50% 이상인 법인 (소법 §94①4호다목) — 가중치 반전 (순손익 2/5 + 순자산 3/5), 상증령 §54① 본문 괄호"
        checked={isRealEstateHeavy}
        onCheckedChange={(v) => setStock({ isRealEstateHeavy: v || undefined })}
      >
        <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">
          적용 가중치: <Frac top="순손익가치×2 + 순자산가치×3" bottom="5" />
        </p>
      </ToggleCard>

      {/* §54④ 순자산가치만 적용 사유 */}
      <UnlistedStockSpecialReasonSection
        value={data?.assetValueOnlyReason}
        onChange={(reason) => setStock({ assetValueOnlyReason: reason })}
      />

      {/* ② 순손익가치 입력 — §54④ 1·2·6호 선택 시 숨김 (무조건 순자산가치, 순손익 계산 미사용) */}
      {isNetIncomeRequired(data?.assetValueOnlyReason) && (
      <SimpleSectionCard
        num={2}
        tone="emerald"
        title="순손익가치 입력 — 연도별 순손익액 (§56①)"
        testid="simple-section-net-income"
      >
        {isGoodwillOnlyReason(data?.assetValueOnlyReason) && (
          <div
            data-testid="simple-net-income-goodwill-notice"
            className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-1"
          >
            <p className="font-semibold">
              ⚠️ §54④ 6호 적용 사유 — 최종값은 순자산가치이나 순손익가치 입력 필요
            </p>
            <p>
              이 사유의 최종 평가액은 1주당 순자산가치이지만, 그 순자산가치에는{" "}
              <strong>§59② 영업권</strong>이 가산되고(§55③ 배제 대상이 아닙니다) 영업권은 3년치
              순손익액에서 산정됩니다. 미입력 시 영업권이 0으로 계산됩니다.
            </p>
          </div>
        )}
        {isConditionalReason(data?.assetValueOnlyReason) && (
          <div
            data-testid="simple-net-income-conditional-notice"
            className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-1"
          >
            <p className="font-semibold">
              ⚠️ §54④ {data?.assetValueOnlyReason === "real_estate_80" ? "3호" : "5호"} 단서 적용 사유 — 순손익가치 입력 필요
            </p>
            <p>
              이 사유는 <strong>가중평균 &lt; 1주당 순자산가치인 경우에만</strong> 순자산가치를 적용합니다.
              비교를 위해 가중평균(순손익+순자산) 산정이 필요하므로 순손익가치도 입력해 주세요.
            </p>
          </div>
        )}
        <p className="text-caption text-muted-foreground">
          각 연도 회사 전체 순손익액을 입력하면 가중평균을 자동 계산합니다.
          미입력 연도는 0으로 처리됩니다.
        </p>

        {/* 직전 1사업연도 (가중치 ×3) */}
        <NetIncomeYearRow
          label={`직전 1사업연도 순손익액 (가중치 ×3)`}
          yearLabel={fyYears ? `${fyYears[0]}년` : `${baseLabel} -1년`}
          value={data?.netIncomeY1}
          onChange={(v) => setStock({ netIncomeY1: v })}
          hint="회사 전체 금액 (1주당 ✗). 세무조정 완료된 각 사업연도 순손익액 (시행령 §56④)."
        />

        {/* 직전 2사업연도 (가중치 ×2) */}
        <NetIncomeYearRow
          label={`직전 2사업연도 순손익액 (가중치 ×2)`}
          yearLabel={fyYears ? `${fyYears[1]}년` : `${baseLabel} -2년`}
          value={data?.netIncomeY2}
          onChange={(v) => setStock({ netIncomeY2: v })}
          hint="회사 전체 금액 (1주당 ✗)."
        />

        {/* 직전 3사업연도 (가중치 ×1) */}
        <NetIncomeYearRow
          label={`직전 3사업연도 순손익액 (가중치 ×1)`}
          yearLabel={fyYears ? `${fyYears[2]}년` : `${baseLabel} -3년`}
          value={data?.netIncomeY3}
          onChange={(v) => setStock({ netIncomeY3: v })}
          hint="회사 전체 금액 (1주당 ✗)."
        />

        {/* 가중평균 미리보기 */}
        {weightedNetIncomePreview !== null && (
          <div className="rounded-md bg-indigo-50/60 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-700 px-3 py-2 text-xs space-y-1">
            <p className="font-semibold text-indigo-700 dark:text-indigo-300">
              자동 계산: 3년 가중평균 순손익 (§56①)
            </p>
            <p className="text-indigo-700 dark:text-indigo-400">
              = <Frac top="직전1년×3 + 직전2년×2 + 직전3년×1" bottom="6" />
              {" = "}
              <span className="font-medium">{weightedNetIncomePreview.toLocaleString("ko-KR")}</span>
              {weightedNetIncomePreview <= 0 && (
                <span className="ml-1 text-amber-700 dark:text-amber-400">
                  → 0 적용 (음수 시 0, §56① 단서)
                </span>
              )}
            </p>
            {/* U-27: §54④ 사유가 있으면 80% 하한(§54① 단서)을 쓰지 않으므로 적자 경고 대상이 아니다(isDeficit와 같은 게이트) */}
            {weightedNetIncomePreview <= 0 && !data?.assetValueOnlyReason && (
              <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded px-2 py-1">
                ⚠️ 적자법인 — 순손익가치 0 적용
                {(preview?.perShareMinRate ?? 0.8) > 0 &&
                  `, 최소값(순자산 ${section54_1FloorPercentLabel(preview?.perShareMinRate)}) 기준`}
              </p>
            )}
          </div>
        )}

        {/* 자본환원율 — 상증칙 §17 법정 연 10% 고정(정식평가와 같음). 입력 칸 없음 · 엔진은 저장값을 읽지 않는다 (U-51) */}
        <ToneCard tone="slate" bodyClassName="space-y-1">
          <p data-testid="simple-cap-rate-fixed" className="text-xs text-muted-foreground">
            자본환원율: {VALUATION.UNLISTED_RATE} 법정 고정 — 변경할 수 없습니다.
          </p>
        </ToneCard>
      </SimpleSectionCard>
      )}

      {/* ③ 순자산가치 입력 */}
      <SimpleSectionCard num={3} tone="violet" title="순자산가치 입력" testid="simple-section-net-asset">
        {/* 순자산가치 — 음수 직접 입력 허용, 0 이하는 엔진에서 0 처리 (§55① 전단) */}
        <FieldCard
          label="순자산가치 (회사 전체, 영업권 포함 전)"
          required
          htmlFor="simple-net-asset"
          hint="자기자본 = 총자산 − 총부채 (평가기준일 재무상태표). 0 이하면 0으로 처리 (시행령 §55①)."
          className={FIELD_GRID}
        >
          <CurrencyInput
            label="순자산가치 (회사 전체, 영업권 포함 전)"
            hideLabel
            value={data?.netAssetValue != null ? String(data.netAssetValue) : ""}
            onChange={(v) => setStock({ netAssetValue: parseAmount(v) })}
            allowNegative
          />
        </FieldCard>
        {data?.netAssetValue != null && data.netAssetValue < 0 && (
          <p className="text-caption text-amber-700 dark:text-amber-400 pl-1">
            음수 순자산 → 영업권 계산의 자기자본은 0으로 봅니다. 영업권을 더한 뒤에도 0원 이하이면 순자산가액은 0원입니다 (상증령 §55① 전단).
          </p>
        )}
        {/* 영업권 자동 가산 안내 — 순손익 3년치 입력 시(미리계산 가능)에만 노출 */}
        {weightedNetIncomePreview !== null && (
          <p className="text-caption text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-700 rounded px-2 py-1.5">
            ℹ️ 입력한 순자산은 <strong>영업권 포함 전</strong> 금액입니다. §59② 영업권(최근 3년 가중평균 초과이익 기준)이 0을 초과하면 자동으로 가산되어 1주당 순자산가치에 반영됩니다.
          </p>
        )}
      </SimpleSectionCard>

      {/* §63③ 최대주주 할증 — 1주당 평가(§54) 다음 단계 (상장주식과 같은 공용 칸 · U-26) */}
      <StockMaxShareholderPremiumToggle item={item} set={set} taxKind={mode} valuationDate={valuationDate} />

      {/* 입력값 0 절사 경고 — 비현실적 입력 감지 */}
      {preview && data && data.totalShares > 0 && data.ownedShares > 0 &&
       data.netAssetValue > 0 && preview.perShareAssetValue === 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          ⚠️ 입력한 회사 전체 순자산가치({data.netAssetValue.toLocaleString("ko-KR")}원)가 발행주식 수({data.totalShares.toLocaleString("ko-KR")}주)에 비해 매우 작아 1주당 가액이 0으로 절사됩니다.
          입력 단위가 &quot;회사 전체&quot;인지 다시 확인하세요. (1주당 금액을 입력하시려면 회사 전체 금액을 발행주식 수로 나눈 뒤 입력)
        </div>
      )}
      {preview && data && data.totalShares > 0 && data.ownedShares > 0 &&
       resolvedNetIncome > 0 && preview.perShareIncomeValue === 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50/70 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          ⚠️ 입력한 회사 전체 가중평균 순손익({resolvedNetIncome.toLocaleString("ko-KR")}원)이 발행주식 수에 비해 매우 작아 1주당 순손익가치가 0으로 절사됩니다. 단위 재확인 필요.
        </div>
      )}

      {/* 계산 미리보기 */}
      {preview && data && data.totalShares > 0 && data.ownedShares > 0 && (
        <UnlistedStockPreview
          preview={preview}
          ownedShares={data.ownedShares}
          isRealEstateHeavy={isRealEstateHeavy}
          isDeficit={isDeficit}
          isMinValueApplied={!data.assetValueOnlyReason && preview.perShareMinRate > 0 && preview.perShareFinalValue === preview.perShareMinValue}
          companyWeightedNetIncome={resolvedNetIncome}
          assetValueOnlyReason={data.assetValueOnlyReason}
          eraNotices={section54_1EraNotices(toOptionalDate(valuationDate))}
          simpleValuation={simpleValuation}
        />
      )}
    </div>
  );
}

// ============================================================
// 연도별 순손익 입력 행 (결손 토글 포함)
// ============================================================

interface NetIncomeYearRowProps {
  label: string;
  yearLabel: string;
  value: number | undefined;
  onChange: (val: number) => void;
  hint?: string;
}

/**
 * 단일 사업연도 순손익액 입력 행.
 * - 결손(적자)은 별도 토글 없이 음수를 직접 입력 (CurrencyInput allowNegative).
 * - store(netIncomeYN)에 signed 값 그대로 저장 → 가중평균 음수 시 엔진에서 0 처리 (상증령 §56① 단서).
 */
function NetIncomeYearRow({
  label,
  yearLabel,
  value,
  onChange,
  hint,
}: NetIncomeYearRowProps) {
  return (
    <FieldCard
      label={label}
      unit="원"
      badge={<span className="text-sm font-medium text-foreground">{yearLabel}</span>}
      className={FIELD_GRID}
      hint={hint ?? "회사 전체 금액 (1주당 ✗)."}
      warning={
        value !== undefined && value < 0
          ? `결손 입력: ${value.toLocaleString("ko-KR")} (가중평균 산식에 음수로 반영)`
          : undefined
      }
    >
      <CurrencyInput
        label={label}
        hideLabel
        hideUnit
        value={value !== undefined ? String(value) : ""}
        onChange={(v) => onChange(parseAmount(v))}
        allowNegative
      />
    </FieldCard>
  );
}
