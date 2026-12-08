"use client";

/**
 * MajorShareholderBlock — 대주주 판정 (Step 1)
 *
 * 상장 3시장(코스피·코스닥·코넥스) + 비상장 4시장 2-step 판정:
 *   1. 본인 단독 지분율 or 시총으로 임계 초과 여부
 *   2. 본인이 최대주주그룹 → 합산 지분율·시총 추가 입력
 *
 * 시기별·시장별 임계는 `lib/tax-engine/stock-transfer/stock-rate-tables.ts` 의
 * `getMajorShareholderThreshold()` 단일 진실 사용. 동적 박스에서 현재 적용
 * 임계(지분율·시총·시장명·fromDate)를 실시간 표시.
 *
 * F-8 자동 동기화 (2026-05-17):
 *   자동 판정 지원 시장(kospi·kosdaq·konex·unlisted)에서는 각 입력 필드의
 *   onChange 시점에 isMajorShareholder를 자동 산출하여 함께 갱신.
 *   useEffect → store 미러링 금지(feedback_useeffect_store_mirror_forbidden).
 *   기타자산(other_asset)은 §94①4 별도 트랙 — 사용자 직접 입력.
 *
 * 상장 3시장 근거: §157④ / 비상장 근거: §167의8①2호
 */

import { useMemo, useState } from "react";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import {
  getMajorShareholderThreshold,
  resolveThresholdFromDate,
} from "@/lib/tax-engine/stock-transfer/stock-rate-tables";
import { MARKET_LABEL } from "@/components/calc/stock-transfer/market-label";
import { MajorThresholdTimeline } from "@/components/calc/stock-transfer/MajorThresholdTimeline";
import { computeAutoIsMajor } from "@/components/calc/stock-transfer/major-sync";
import { computeShareRatioAugmentation } from "@/lib/tax-engine/stock-transfer/stock-classification";
import { KiwoomMarketCapHelper } from "./KiwoomMarketCapHelper";
// F-06 (2026-05-19) — 직전사업연도 종료일 비거래일 → 직전거래일 적용 안내
import { isKrxTradingDay, nonTradingLabel } from "@/lib/kiwoom/calendar";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
// Phase C + F-08/12/13 (2026-05-19 · 재배치 2026-09-08) — 교재 Check Point UI hint 그룹
import {
  MarketCapAndSharesHintsCard,
  CombinedShareHintsCard,
  ListingConversionHint,
} from "./MajorShareholderCheckpointHints";
import { effectiveTransferDate, type EffectiveTransferDateFields } from "@/lib/calc/stock-effective-transfer-date";

type MajorShareholderFormSlice = Pick<
  StockTransferFormData,
  | "isMajorShareholder"
  | "selfShareRatio"
  | "selfMarketCap"
  | "isLargestShareholderGroup"
  | "combinedShareRatio"
  | "combinedMarketCap"
  | "priorYearEndDate"
  | "marketType"
  | "isKOTCTrading"
  | "isOnMarketTransaction"
  | "selfShareRatioMode"
  | "selfOwnedShares"
  | "combinedShareRatioMode"
  | "combinedOwnedShares"
  | "totalIssuedShares"
  // F-04 키움 시가총액 자동 산정 — Step1 종목코드 + 자동조회 메타
  | "securityCode"
  | "kiwoomTradingHalt"
  // Phase B (2026-05-19) — 비상장 벤처기업 시총 임계 40억 분기
  | "isVentureCompany"
  // F-15·F-16 (2026-05-19) — 대차주식·사모펀드 간접소유 자동 가산
  | "lentSharesCount"
  | "pefIndirectSharesCount"
  | "transferDate"
  // F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override
  | "judgmentDateOverride"
  | "judgmentBasis"
> &
  EffectiveTransferDateFields; // 분할 모드 양도일 = 가장 이른 매도 lot 일자

/**
 * 주식수로부터 지분율(%) 산출.
 * 분모(total) 0 이하 또는 owned 음수면 null — 자동 0 fallback 금지 정책(no_silent_apportion_fallback) 준수.
 * 반환은 % 단위 문자열 (소수 4자리). selfShareRatio·combinedShareRatio가 % 단위로 사용되는 것과 일치.
 */
export function computeShareRatioFromShares(
  ownedRaw: string,
  totalRaw: string,
): string | null {
  // 빈문자(미입력) → null. parseDecimal("")는 0을 반환하므로 명시적 zero("0")와 구분.
  if (!ownedRaw || !ownedRaw.trim() || !totalRaw || !totalRaw.trim()) return null;
  const total = parseDecimal(totalRaw);
  const owned = parseDecimal(ownedRaw);
  if (!(total > 0) || !(owned >= 0)) return null;
  return ((owned / total) * 100).toFixed(4);
}

/**
 * 발행주식 총수 읽기 전용 표시 (C-7).
 *
 * 입력은 「양도·취득 일자 및 주식수」 섹션 한 곳에서만 받는다. 여기서는 지분율 산출식의
 * **분모**가 무엇인지 보여주기만 한다 — 같은 값을 여러 화면에서 묻지 않기 위해서다.
 */
function IssuedSharesReadout({ total }: { total: string }) {
  const parsed = total?.trim() ? parseDecimal(total) : 0;
  return (
    <p className="text-xs text-violet-700 dark:text-violet-300">
      발행주식 총수{" "}
      {parsed > 0 ? (
        <strong>{parsed.toLocaleString("ko-KR")}주</strong>
      ) : (
        <strong className="text-violet-700 dark:text-violet-400">미입력</strong>
      )}
      <span className="ml-1 text-violet-700 dark:text-violet-400">
        — 「양도·취득 일자 및 주식수」 단계에서 입력합니다.
      </span>
    </p>
  );
}

interface MajorShareholderBlockProps {
  form: MajorShareholderFormSlice;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

export function MajorShareholderBlock({ form, onChange }: MajorShareholderBlockProps) {
  const [thresholdHistoryOpen, setThresholdHistoryOpen] = useState(false);
  // 분할 모드는 가장 이른 매도 lot 일자 — ④가 엔진에 싣는 양도일과 같은 leaf
  const effTransferDate = effectiveTransferDate(form);
  // 엔진 함수로 시기별 임계 산출
  // 상장(kospi/kosdaq/konex) + 비상장(unlisted) 모두 자동 판정 지원
  // 기타자산(other_asset)은 §94①4 별도 트랙 — null 반환
  // 🔑 임계표 **행 선택은 양도일**(부칙 「양도하는 분부터」), 측정값은 판정기준일 기준 입력.
  //    둘 다 있어야 미리보기를 띄운다 — 한쪽만으로 추정하지 않는다.
  const threshold = useMemo(() => {
    if (!form.priorYearEndDate || !effTransferDate) return null;
    if (
      form.marketType !== "kospi" &&
      form.marketType !== "kosdaq" &&
      form.marketType !== "konex" &&
      form.marketType !== "unlisted"
    ) {
      return null;
    }
    return getMajorShareholderThreshold(
      form.marketType,
      new Date(effTransferDate),
      // 엔진(`stock-classification.ts`)과 **같은 인자 집합**으로 부른다 — 여기만 안 넘기면
      // 임계는 10억으로 판정되는데 화면은 계속 40억을 보여준다(리뷰 #14 세팅 지점 2곳).
      { isVentureCompany: form.isVentureCompany, isKOTCTrading: form.isKOTCTrading },
    );
    // `priorYearEndDate`는 위 가드가 읽으므로 deps에 남긴다(행 선택 인자는 양도일이다).
  }, [
    form.marketType,
    effTransferDate,
    form.priorYearEndDate,
    form.isVentureCompany,
    form.isKOTCTrading,
  ]);

  const shareRatioThreshold = threshold?.shareRatioThreshold ?? 0;
  const marketCapThreshold = threshold?.marketCapThreshold ?? Infinity;

  // 판정 미리보기 (useMemo — store 미러링 금지)
  // 폼 입력은 % 단위 (예: "3" = 3%). 비교 시 0.01을 곱해 decimal로 정규화.
  const judgment = useMemo(() => {
    // 기타자산은 자동 판정 미적용 — threshold null 가드 (fallback 0 false positive 차단)
    if (!threshold) {
      return {
        isMajor: false, selfMeetsRatio: false, selfMeetsCap: false,
        combMeetsRatio: false, combMeetsCap: false,
        ratioAugment: 0, effectiveSelfRatio: 0, effectiveCombRatio: 0,
      };
    }
    // 대차·사모펀드 가산 — 엔진과 **같은 함수**(산식 복제 금지). 본인·합산 양쪽에 더한다.
    const { ratioAugment } = computeShareRatioAugmentation({
      transferDate: new Date(effTransferDate),
      lentSharesCount: parseDecimal(form.lentSharesCount),
      pefIndirectSharesCount: parseDecimal(form.pefIndirectSharesCount),
      totalIssuedShares: parseDecimal(form.totalIssuedShares),
    });

    const selfRatio = parseDecimal(form.selfShareRatio) * 0.01 + ratioAugment;
    const selfCap = parseAmount(form.selfMarketCap);
    const combRatio = form.isLargestShareholderGroup
      ? parseDecimal(form.combinedShareRatio) * 0.01 + ratioAugment
      : 0;
    const combCap = form.isLargestShareholderGroup ? parseAmount(form.combinedMarketCap) : 0;

    const selfMeetsRatio = selfRatio >= shareRatioThreshold;
    const selfMeetsCap = selfCap > 0 && selfCap >= marketCapThreshold;
    const combMeetsRatio = combRatio >= shareRatioThreshold;
    const combMeetsCap = combCap > 0 && combCap >= marketCapThreshold;

    const isMajor = selfMeetsRatio || selfMeetsCap || combMeetsRatio || combMeetsCap;
    // 판정에 **실제로 쓴 값**을 함께 돌려준다. 결과 박스가 폼 원본값을 다시 읽으면
    // 「지분율 1.50% → 대주주 해당」인데 기준은 2.0%인 자기모순이 화면에 뜬다
    // ([[feedback_engine_result_display_drift]] — 2026-09-08 브라우저 확인에서 실제로 발견).
    return {
      isMajor, selfMeetsRatio, selfMeetsCap, combMeetsRatio, combMeetsCap,
      ratioAugment, effectiveSelfRatio: selfRatio, effectiveCombRatio: combRatio,
    };
  }, [
    form.selfShareRatio,
    form.selfMarketCap,
    form.isLargestShareholderGroup,
    form.combinedShareRatio,
    form.combinedMarketCap,
    // 가산 축 — 빠뜨리면 대차주식을 입력해도 배지가 갱신되지 않는다
    effTransferDate,
    form.lentSharesCount,
    form.pefIndirectSharesCount,
    form.totalIssuedShares,
    threshold,
    shareRatioThreshold,
    marketCapThreshold,
  ]);

  /**
   * onChange wrapper — 입력 patch에 자동 산출 결과를 함께 전달.
   * 자동 산출 미지원(other_asset·priorYearEndDate 미입력) 시 patch만 전달.
   * useEffect 미러링 금지(feedback_useeffect_store_mirror_forbidden) 준수.
   */
  const handleAutoSyncChange = (patch: Partial<StockTransferFormData>) => {
    const autoIsMajor = computeAutoIsMajor(form, patch);
    if (autoIsMajor === undefined) {
      onChange(patch);
    } else {
      onChange({ ...patch, isMajorShareholder: autoIsMajor });
    }
  };

  /**
   * shares 모드: 주식수 입력 시 비율(%) 산출 후 selfShareRatio/combinedShareRatio에 즉시 반영.
   * 분모 0 또는 빈값이면 ratio 미변경 (자동 0 fallback 금지).
   * useEffect 미러링 금지 — onChange 시점에 직접 patch에 담아 호출.
   */
  const handleSharesChange = (
    scope: "self" | "combined",
    patch: Partial<StockTransferFormData>,
  ) => {
    const next = { ...form, ...patch };
    const ownedRaw = scope === "self" ? next.selfOwnedShares : next.combinedOwnedShares;
    const computed = computeShareRatioFromShares(ownedRaw, next.totalIssuedShares);
    const ratioPatch: Partial<StockTransferFormData> = { ...patch };
    if (computed !== null) {
      if (scope === "self") ratioPatch.selfShareRatio = computed;
      else ratioPatch.combinedShareRatio = computed;
    }
    handleAutoSyncChange(ratioPatch);
  };

  // shares 모드 산출 미리보기 (useMemo — store 미러링 금지)
  const selfRatioFromShares = useMemo(
    () =>
      form.selfShareRatioMode === "shares"
        ? computeShareRatioFromShares(form.selfOwnedShares, form.totalIssuedShares)
        : null,
    [form.selfShareRatioMode, form.selfOwnedShares, form.totalIssuedShares],
  );
  const combinedRatioFromShares = useMemo(
    () =>
      form.combinedShareRatioMode === "shares"
        ? computeShareRatioFromShares(form.combinedOwnedShares, form.totalIssuedShares)
        : null,
    [form.combinedShareRatioMode, form.combinedOwnedShares, form.totalIssuedShares],
  );

  // 자동 판정 활성 여부 — 자동 모드는 ToggleCard 대신 항상 펼침 카드 + 판정 배지로 렌더.
  // (잠긴 토글이 닫혀 입력 자체에 접근 불가하던 닭-달걀 문제 차단)
  const isAutoJudgmentActive = threshold !== null;

  // F-06 (2026-05-19) — 직전사업연도 종료일 거래일 여부 검증
  // 시행령 §157①·교재 §3장 이미지 49 (3) ① 단서:
  // "직전사업연도 종료일 현재의 최종시세가액이 없는 경우에는 직전거래일의 최종시세가액"
  const priorYearEndTradingStatus = useMemo(() => {
    if (!form.priorYearEndDate || !/^\d{4}-\d{2}-\d{2}$/.test(form.priorYearEndDate)) {
      return null;
    }
    // 상장 시장(kospi/kosdaq/konex)에만 적용 — 비상장은 §165④ 보충적 평가 별도
    if (
      form.marketType !== "kospi" &&
      form.marketType !== "kosdaq" &&
      form.marketType !== "konex"
    ) {
      return null;
    }
    const isTrading = isKrxTradingDay(form.priorYearEndDate);
    if (isTrading) return { isTrading: true as const };
    return {
      isTrading: false as const,
      reason: nonTradingLabel(form.priorYearEndDate),
    };
  }, [form.priorYearEndDate, form.marketType]);

  // F-15·F-16 (2026-05-19) — 양도일 2013.2.15. 이후 자동 가산 게이트
  const f15f16Eligible = useMemo(() => {
    if (!effTransferDate || !/^\d{4}-\d{2}-\d{2}$/.test(effTransferDate)) return false;
    return effTransferDate >= "2013-02-15";
  }, [effTransferDate]);

  const innerContent = (
    <div className={isAutoJudgmentActive ? "space-y-4" : "mt-4 space-y-4"}>
        {/* 동적 임계 박스 — 직전 사업연도 종료일 + 시장 선택 후 자동 표시 */}
        {threshold && form.priorYearEndDate && (
          <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm dark:bg-violet-950/40">
            <p className="font-semibold text-violet-900 mb-1 flex items-center gap-1 dark:text-violet-200">
              대주주 판정 기준 (
              {form.marketType === "unlisted"
                ? <LawArticleModal legalBasis="소득세법 시행령 §167의8 ①" label="§167의8①2호" />
                : <LawArticleModal legalBasis="소득세법 시행령 §157" label="§157④" />}
              )
            </p>
            <p className="text-violet-800 dark:text-violet-200">
              지분율 <strong>{(threshold.shareRatioThreshold * 100).toFixed(1)}%</strong> ·
              시총 <strong>{(threshold.marketCapThreshold / 100_000_000).toFixed(0)}억</strong>
            </p>
            <p className="text-xs text-violet-700 mt-1 dark:text-violet-400">
              {MARKET_LABEL[form.marketType as keyof typeof MARKET_LABEL]} ·{" "}
              {resolveThresholdFromDate(
                form.marketType as "kospi" | "kosdaq" | "konex" | "unlisted",
                new Date(effTransferDate),
              )}~ 적용
            </p>
            {form.marketType === "unlisted" && threshold.isVentureRule && (
              <p className="text-xs text-violet-700 mt-1 font-semibold flex items-center gap-1 flex-wrap dark:text-violet-300">
                ✓ 자동 적용 중 — 비상장 벤처기업 시총 기준 <strong>40억</strong>{" "}
                (<LawArticleModal legalBasis="소득세법 시행령 §167의8 ①" label="§167의8①2호 나목" />)
              </p>
            )}
            {form.marketType === "unlisted" && !threshold.isVentureRule && (
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                벤처기업 해당 시 회사 분류 토글에서 &quot;벤처기업&quot; 선택 → 시총 기준 40억 적용 (현재: 10억)
              </p>
            )}
            {/* 어느 시장의 임계를 쓰는지는 기준을 읽는 순간 필요한 정보다 (C-4) */}
            <ListingConversionHint />
            {/* 시기별 임계 이력 — 기준의 부속 정보라 같은 카드 안에 둔다 (C-1) */}
            <div className="mt-2 border-t border-violet-200 pt-2">
              <button
                type="button"
                onClick={() => setThresholdHistoryOpen((o) => !o)}
                aria-expanded={thresholdHistoryOpen}
                className={expandToggleClass("violet")}
              >
                {expandToggleLabel(thresholdHistoryOpen)} · 시기별 기준 이력 보기
              </button>
              {thresholdHistoryOpen && (
                <div className="mt-3">
                  <MajorThresholdTimeline
                    marketType={form.marketType as "kospi" | "kosdaq" | "konex" | "unlisted"}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <FieldCard label="직전 사업연도 종료일" required hint="통상 전년 12월 31일. 사업연도가 다른 경우 해당 연도 종료일.">
          <DateInput
            value={form.priorYearEndDate}
            onChange={(v) => handleAutoSyncChange({ priorYearEndDate: v })}
          />
        </FieldCard>

        {/* F-06 — 직전사업연도 종료일이 비거래일일 때 안내 (시행령 §157①).
            🔑 사용자가 **무엇을 해야 하는지**만 남긴다.
              · 「교재 49 (3) ①」 — 우리 내부 출처라 사용자는 무엇인지 모른다.
              · 「키움 자동조회가 직전거래일 종가를 자동 적용」 — 도구가 당연히 해줄 일이라
                안내할 가치가 없다. 안내가 길어지면 정작 읽어야 할 한 줄이 묻힌다. */}
        {priorYearEndTradingStatus && !priorYearEndTradingStatus.isTrading && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <p className="font-semibold">
              ⚠️ {form.priorYearEndDate}은 {priorYearEndTradingStatus.reason}입니다
              (<LawArticleModal legalBasis="소득세법 시행령 §157 ①" label="§157①" />)
            </p>
            <p className="mt-1 text-amber-800 dark:text-amber-200">
              해당 일자 종가가 없으므로 <strong>직전거래일 최종시세가액</strong>으로
              시가총액을 산정해 입력하세요.
            </p>
          </div>
        )}

        {/* F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override (합병·분할·신설법인 특수) */}
        <ToggleCard
          checked={form.judgmentBasis !== "default"}
          onCheckedChange={(v) =>
            onChange({
              judgmentBasis: v ? "merger" : "default",
              judgmentDateOverride: v ? form.judgmentDateOverride : "",
            })
          }
          title="특수 판정 기준일 (합병·분할·신설법인)"
          description="합병등기일·분할등기일·설립등기일 등 특수분기 시 위 「직전 사업연도 종료일」 대신 별도 기준일 사용 (시행령 §157④·소령 157⑧)"
          tone="rose"
        >
          <div className="mt-3 space-y-3">
            {/* 4개를 세로로 쌓으면 4행을 먹는다 — 2열 2행으로 접는다(모바일은 1열).
                라벨이 최장 24자라 inline(한 행) 한 줄에는 들어가지 않는다.
                anchor: major-judgment-basis-radio.anchor.test.tsx MJ-1 */}
            <RadioCardGroup
              name="judgmentBasis"
              value={form.judgmentBasis === "default" ? "merger" : form.judgmentBasis}
              options={[
                { value: "merger", label: "합병 — 피합병법인 합병등기일 기준" },
                { value: "split", label: "분할 — 분할 전 법인 분할등기일 기준" },
                { value: "split_new_entity", label: "분할신설법인 — 분할 전 직전사업연도 종료일" },
                { value: "incorporation", label: "신설법인 — 설립등기일 기준" },
              ]}
              layout="stack"
              columns={2}
              tone="rose"
              onChange={(v) => onChange({ judgmentBasis: v as "merger" | "split" | "split_new_entity" | "incorporation" })}
            />
            <FieldCard label="특수 판정 기준일자" required hint="해당 사유의 등기일·종료일 (ISO YYYY-MM-DD)">
              <DateInput
                value={form.judgmentDateOverride}
                onChange={(v) => onChange({ judgmentDateOverride: v })}
              />
            </FieldCard>
            <p className="text-micro text-rose-700 bg-rose-100/70 px-2 py-1 rounded dark:text-rose-300 dark:bg-rose-900/40">
              ✓ 입력된 기준일로 대주주 기준 매트릭스가 조회됩니다 (시기별 1%/2%/4% 등). 위 「직전 사업연도 종료일」은 표시용으로만 쓰입니다.
            </p>
          </div>
        </ToggleCard>

        {/* 본인 단독 지분율 — 입력 방식 선택 */}
        <div className="space-y-3">
          <RadioCardGroup
            name="selfShareRatioMode"
            value={form.selfShareRatioMode}
            options={[
              { value: "direct", label: "지분율 직접 입력 (%)" },
              { value: "shares", label: "주식수로 계산 (본인보유를 총발행으로 나눔)" },
            ]}
            layout="inline"
            tone="violet"
            onChange={(v) => onChange({ selfShareRatioMode: v })}
          />
          {form.selfShareRatioMode === "direct" ? (
            <FieldCard label="본인 단독 지분율" hint="% 단위 입력 (예: 1.5 = 1.5%, 3 = 3%)" unit="%">
              <DecimalInput
                value={form.selfShareRatio}
                onChange={(v) => handleAutoSyncChange({ selfShareRatio: v })}
              />
            </FieldCard>
          ) : (
            <ToneCard tone="violet" bodyClassName="space-y-3">
              {/* C-7 (2026-09-08) — 발행주식 총수는 「양도·취득 일자 및 주식수」 섹션이
                  **유일한 입력 지점**이다. 여기서 또 받으면 같은 값을 세 곳에서 묻게 된다.
                  산출식의 분모가 무엇인지만 보여준다. */}
              <IssuedSharesReadout total={form.totalIssuedShares} />
              <FieldCard label="본인 보유 주식수" hint="본인 단독 명의 보유 주식수 (주)">
                <DecimalInput
                  value={form.selfOwnedShares}
                  onChange={(v) => handleSharesChange("self", { selfOwnedShares: v })}
                  thousandSeparator
                />
              </FieldCard>
              {selfRatioFromShares !== null ? (
                <div className="rounded-md bg-violet-100/60 px-3 py-2 text-sm text-violet-900 dark:text-violet-200 dark:bg-violet-900/40">
                  산출 지분율: <strong>{selfRatioFromShares}%</strong>
                  <span className="ml-1 text-xs text-violet-700 dark:text-violet-300">
                    (<Frac top={form.selfOwnedShares} bottom={form.totalIssuedShares} /> × 100)
                  </span>
                </div>
              ) : (
                <p className="text-xs text-violet-700 dark:text-violet-400">
                  발행주식 총수와 본인 보유 주식수가 모두 입력되면 지분율이 자동 산출됩니다.
                </p>
              )}
            </ToneCard>
          )}
        </div>

        {/* 본인 단독 시총 — 자동 산정 결과가 이 필드에 채워짐.
            🔑 FieldCard로 감싼다. `CurrencyInput`을 맨몸으로 쓰면 라벨이 카드 밖에 떠서
            같은 섹션의 다른 필드(좌-라벨 FieldCard)와 정렬이 어긋난다. */}
        <FieldCard label="본인 단독 시가총액" hint="직전 사업연도 말 기준" unit="원">
          <CurrencyInput
            label=""
            hideUnit
            value={form.selfMarketCap}
            onChange={(v) => handleAutoSyncChange({ selfMarketCap: v })}
          />
        </FieldCard>

        {/* 키움 시가총액 자동 산정 — 위 시가총액 칸을 채우는 도구라 그 **뒤**에 온다 (C-6).
            조회 산출내역(종가·주식수·시총·임계 판정)까지 담는 카드라 FieldCard trailing에는
            들어가지 않는다. 의존 순서: 종목코드 + 직전 사업연도말 + 보유 주식수. */}
        <KiwoomMarketCapHelper
          securityCode={form.securityCode}
          priorYearEndDate={form.priorYearEndDate}
          marketType={form.marketType}
          tradingHalt={form.kiwoomTradingHalt}
          selfOwnedShares={form.selfOwnedShares}
          combinedOwnedShares={form.combinedOwnedShares}
          isLargestShareholderGroup={form.isLargestShareholderGroup}
          onFill={onChange}
        />

        {/* 시가총액·발행주식총수 산정 hint 6건 — 지분율 분자·분모라는 한 주제 (C-5) */}
        {/* F-15·F-16 — 대차/사모펀드 자동 가산 입력 (C-8, 2026-09-08).
            🔑 **합산 토글 밖**이다. 엔진은 합산 여부와 무관하게 본인 지분율에도 가산하므로
            (`stock-classification.ts` effectiveShareRatio · 앵커 PHF-03/04), 토글 children에
            두면 「본인 단독 판정 + 대여 주식 보유」에 입력 경로가 아예 없다
            (ToggleCard는 `{checked && children}`이라 OFF면 렌더조차 안 된다). */}
        <div className={`rounded-lg border p-3 space-y-3 ${
          f15f16Eligible ? "border-amber-300 bg-amber-50/60 dark:bg-amber-950/40" : "border-slate-200 bg-slate-50/40 dark:bg-slate-800/20"
        }`}>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              대차·사모펀드 자동 가산 (시행령 §157 2013.2.15.~)
            </span>
            {!f15f16Eligible && (
              <span className="text-micro text-slate-600 dark:text-slate-400">
                {effTransferDate ? `양도일 ${effTransferDate}은 2013.2.15. 이전 → 미적용` : "양도일 입력 시 활성화"}
              </span>
            )}
          </div>
          <FieldCard
            label="대차주식 수"
            hint="본인이 대여 중인 주식 수. 양도일 2013.2.15. 이후 자동 합산 (지분율 가산)"
            unit="주"
          >
            <DecimalInput
              value={form.lentSharesCount}
              onChange={(v) => onChange({ lentSharesCount: v })}
              thousandSeparator
              disabled={!f15f16Eligible}
            />
          </FieldCard>
          <FieldCard
            label="사모펀드 간접소유 주식 수"
            hint="본인·기타주주가 사모펀드 통해 간접소유. 양도일 2013.2.15. 이후 자동 합산"
            unit="주"
          >
            <DecimalInput
              value={form.pefIndirectSharesCount}
              onChange={(v) => onChange({ pefIndirectSharesCount: v })}
              thousandSeparator
              disabled={!f15f16Eligible}
            />
          </FieldCard>
          {f15f16Eligible && (parseDecimal(form.lentSharesCount) > 0 || parseDecimal(form.pefIndirectSharesCount) > 0) && (
            <p className="text-micro text-amber-700 bg-amber-100/70 px-2 py-1 rounded dark:text-amber-300 dark:bg-amber-900/40">
              ✓ 양도일 2013.2.15. 이후 — 엔진이 지분율에 자동 가산합니다.
              시가총액 가산은 사용자 입력 책임 (가격 외부 의존).
            </p>
          )}
        </div>

        <MarketCapAndSharesHintsCard />

        {/* 최대주주그룹 합산 토글 */}
        <ToggleCard
          checked={form.isLargestShareholderGroup}
          onCheckedChange={(v) => handleAutoSyncChange({ isLargestShareholderGroup: v })}
          title="본인+특수관계인 합산 최대주주그룹 여부"
          description="§157① 단서 — 본인 단독 미달 시 특수관계인과 합산하여 최대주주그룹을 형성하는지"
          tone="violet"
        >
          <div className="mt-3 space-y-3">
            <RadioCardGroup
              name="combinedShareRatioMode"
              value={form.combinedShareRatioMode}
              options={[
                { value: "direct", label: "지분율 직접 입력 (%)" },
                { value: "shares", label: "주식수로 계산 (합산보유를 총발행으로 나눔)" },
              ]}
              layout="inline"
              tone="violet"
              onChange={(v) => onChange({ combinedShareRatioMode: v })}
            />
            {form.combinedShareRatioMode === "direct" ? (
              <FieldCard label="합산 지분율" hint="특수관계인 합산 (% 단위, 예: 3 = 3%)" unit="%">
                <DecimalInput
                  value={form.combinedShareRatio}
                  onChange={(v) => handleAutoSyncChange({ combinedShareRatio: v })}
                />
              </FieldCard>
            ) : (
              <ToneCard tone="violet" bodyClassName="space-y-3">
                {/* C-7 — 본인 단독과 동일. 입력 지점은 §「양도·취득 일자 및 주식수」 한 곳이다. */}
                <IssuedSharesReadout total={form.totalIssuedShares} />
                <FieldCard label="합산 보유 주식수" hint="본인+특수관계인 — 최대주주그룹 합산 보유 주식수 (주)">
                  <DecimalInput
                    value={form.combinedOwnedShares}
                    onChange={(v) => handleSharesChange("combined", { combinedOwnedShares: v })}
                    thousandSeparator
                  />
                </FieldCard>
                {combinedRatioFromShares !== null ? (
                  <div className="rounded-md bg-violet-100/60 px-3 py-2 text-sm text-violet-900 dark:text-violet-200 dark:bg-violet-900/40">
                    산출 합산 지분율: <strong>{combinedRatioFromShares}%</strong>
                    <span className="ml-1 text-xs text-violet-700 dark:text-violet-300">
                      (<Frac top={form.combinedOwnedShares} bottom={form.totalIssuedShares} /> × 100)
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-violet-700 dark:text-violet-400">
                    발행주식 총수와 합산 보유 주식수가 모두 입력되면 지분율이 자동 산출됩니다.
                  </p>
                )}
              </ToneCard>
            )}
            <FieldCard label="합산 시가총액" hint="본인+특수관계인 합산" unit="원">
              <CurrencyInput
                label=""
                hideUnit
                value={form.combinedMarketCap}
                onChange={(v) => handleAutoSyncChange({ combinedMarketCap: v })}
              />
            </FieldCard>

            {/* 특수관계인 합산 범위 hint 5건 (§178·창업투자조합 합류 — C-4) */}
            <CombinedShareHintsCard />
          </div>
        </ToggleCard>

        {/* 판정 결과 박스 — 자동 판정 활성(상장 3시장 + 비상장) */}
        {threshold ? (
          (() => {
            // 어떤 항목이 기준을 충족했는지 사유 문자열 구성 (본인·합산 / 지분율·시총)
            const reasonParts: string[] = [];
            // 가산이 걸렸으면 「본인 + 가산」 내역까지 보여준다 — 합계만 쓰면 사용자가
            // 자기 입력값(1.50%)과 화면 판정 근거(2.10%)의 차이를 설명받지 못한다.
            const augPct = judgment.ratioAugment * 100;
            const augNote = augPct > 0 ? ` (본인 ${parseDecimal(form.selfShareRatio).toFixed(2)}% + 대차·사모펀드 ${augPct.toFixed(2)}%p)` : "";
            if (judgment.selfMeetsRatio) {
              reasonParts.push(`지분율 ${(judgment.effectiveSelfRatio * 100).toFixed(2)}%${augNote}`);
            }
            if (judgment.combMeetsRatio && !judgment.selfMeetsRatio) {
              const combAugNote = augPct > 0 ? ` (합산 ${parseDecimal(form.combinedShareRatio).toFixed(2)}% + 대차·사모펀드 ${augPct.toFixed(2)}%p)` : "";
              reasonParts.push(`합산 지분율 ${(judgment.effectiveCombRatio * 100).toFixed(2)}%${combAugNote}`);
            }
            if (judgment.selfMeetsCap) {
              reasonParts.push(
                `시총 ${(parseAmount(form.selfMarketCap) / 100_000_000).toFixed(1)}억`,
              );
            }
            if (judgment.combMeetsCap && !judgment.selfMeetsCap) {
              reasonParts.push(
                `합산 시총 ${(parseAmount(form.combinedMarketCap) / 100_000_000).toFixed(1)}억`,
              );
            }
            const reason = reasonParts.join(" 또는 ");
            return (
              <div className={`rounded-lg border px-4 py-3 text-sm ${
                judgment.isMajor
                  ? "border-violet-300 bg-violet-100/60 text-violet-900 dark:text-violet-200 dark:bg-violet-900/40"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 text-slate-600 dark:text-slate-400"
              }`}>
                <p className="font-medium mb-1">
                  대주주 자동 판정:{" "}
                  {judgment.isMajor
                    ? `✓ ${reason} → 대주주 해당`
                    : "✗ 대주주 미해당"}
                </p>
                <p className="text-xs flex items-center gap-1 flex-wrap">
                  시총 기준 {(marketCapThreshold / 100_000_000).toFixed(0)}억 / 지분율 기준 {(shareRatioThreshold * 100).toFixed(1)}%
                  {" "}(
                  {form.marketType === "unlisted"
                    ? <LawArticleModal legalBasis="소득세법 시행령 §167의8 ①" label="§167의8①2호" />
                    : <LawArticleModal legalBasis="소득세법 시행령 §157" label="§157" />}
                  )
                </p>
              </div>
            );
          })()
        ) : form.marketType === "other_asset" ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
            <p className="font-medium mb-1">자동 판정 미적용 (기타자산은 §94①4 별도 트랙)</p>
            <p className="text-xs">상단의 &quot;대주주 여부&quot; 토글로 직접 선택하세요.</p>
          </div>
        ) : null}

      </div>
  );

  /**
   * 대주주 여부는 **입력값에서 자동 산출**된다 — 사용자가 켜고 끄는 스위치가 아니다.
   *
   * 종전에는 ToggleCard였는데, 판정에 필요한 「직전 사업연도 종료일」 입력이 그 카드 **안**에
   * 있었다(ToggleCard는 `{checked && children}`이라 닫히면 렌더조차 되지 않는다).
   * 자동 판정을 켜려면 종료일이 필요한데 그 입력에 닿으려면 토글을 켜야 했고, 토글을 켜려면
   * 대주주 여부를 스스로 판단해야 했다 — 판정 도구가 판정 결과를 먼저 요구하는 구조였다.
   *
   * ⚠️ 외곽 JSX 타입을 **조건부로 바꾸지 말 것**. threshold가 null↔non-null로 전환될 때
   * 트리가 갈리면 DateInput이 언마운트→재마운트되어 입력 도중 포커스를 잃는다
   * (예: "2024-12-3"까지 입력한 순간 day 패딩으로 valid 일자가 되며 커서가 빠짐).
   * 항상 ToneCard 하나로 고정해 전환 자체를 없앤다.
   */
  const judgmentBadge = isAutoJudgmentActive ? (
    <span
      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
        judgment.isMajor ? "bg-violet-600 text-white" : "bg-slate-200 text-slate-700"
      }`}
    >
      {judgment.isMajor ? "\u2713 대주주" : "\u2717 비대주주"}
    </span>
  ) : (
    // 기준일이 없으면 판정값을 지어내지 않는다 — 무엇이 필요한지만 알린다
    <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold bg-amber-100 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
      판정 기준일 입력 필요
    </span>
  );

  return (
    <ToneCard
      tone="violet"
      title="대주주 여부 — 자동 판정 (§157 / §167의8①2호)"
      titleExtra={judgmentBadge}
      bodyClassName=""
    >
      {/* C-2 (2026-09-08) — 「판정 결과 박스에서 확인하세요」 안내문 삭제.
          헤더 배지가 이미 결과를 보여주고, 기준 박스가 맨 위로 올라와
          「아래에서 확인하세요」가 가리킬 곳이 없어졌다. */}
      {innerContent}
    </ToneCard>
  );
}
