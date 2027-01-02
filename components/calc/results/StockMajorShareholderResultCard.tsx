"use client";

/**
 * 대주주 판정 카드 — `StockTransferTaxResultView.tsx`에서 분리(800줄 정책 — 2026-10-04 Z-1 작업 중 769줄 위험구간).
 * 로직은 한 줄도 바꾸지 않았다.
 */

import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { MARKET_LABEL } from "@/components/calc/stock-transfer/market-label";
import { kotcExclusionLine } from "@/components/calc/stock-transfer/kotc-exclusion-line";

/**
 * 대주주 판정 여부 — exact 비교 필수.
 * substring 매칭 `includes("major")` 절대 금지:
 * "listed_non_major_in_market"·"listed_otc_non_major"·"unlisted_non_major" 가 모두 "major" 포함.
 */
function isMajorTaxCategory(c: StockTransferResult["taxCategory"]): boolean {
  return c === "listed_major" || c === "unlisted_major";
}

// Phase B 신설 (2026-05-19) — appliedThreshold.ruleSource 라벨 매핑
const RULE_SOURCE_LABEL: Record<NonNullable<NonNullable<StockTransferResult["appliedThreshold"]>["ruleSource"]>, string> = {
  "§157": "영 §157 (상장)",
  "§167의8①2호": "소득세법 시행령 §167의8①2호 (비상장)",
  "§167의8①2호_벤처": "영 §167의8①2호 나목 괄호 (K-OTC 거래 벤처)",
};

// F-09/F-10/F-14/F-23 신설 (2026-05-19) — judgmentBasis 라벨 매핑
const JUDGMENT_BASIS_LABEL: Record<NonNullable<NonNullable<StockTransferResult["appliedThreshold"]>["judgmentBasis"]>, string> = {
  default: "직전사업연도 종료일 (통상)",
  merger: "합병등기일 현재 보유현황 (영 §157⑤·§167의8③)",
  split: "분할등기일 현재 (영 §157⑥·§167의8④)",
  split_new_entity: "분할 전 법인의 분할등기일 현재 (영 §157⑥·§167의8④)",
  incorporation: "설립등기일 (영 §157①1호 괄호)",
};

export function MajorShareholderResultCard({
  result,
}: {
  result: StockTransferResult;
}) {
  const t = result.appliedThreshold;
  if (!t) return null; // 기타자산(other_asset) 자동 가드

  // 비상장은 §167의8①2호, 상장은 §157. Phase B — 벤처 분기 시 §167의8①2호 나목 괄호
  const lawRef = t.isVentureRule
    ? "§167의8①2호 나목 괄호"
    : t.marketType === "unlisted"
      ? "§167의8①2호"
      : "§157";
  const isUnlisted = t.marketType === "unlisted";

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-4 space-y-2 dark:bg-violet-950/40">
      <h4 className="text-sm font-semibold text-violet-900 flex flex-wrap items-center gap-2 dark:text-violet-200">
        대주주 판정 ({lawRef})
        {/* Phase B (2026-05-19) — 비상장 벤처기업 임계 적용 배지 */}
        {t.isVentureRule && (
          <span className="inline-flex items-center rounded-full bg-violet-200 px-2 py-0.5 text-micro font-bold text-violet-900">
            비상장 벤처기업 임계 적용
            {t.marketCap != null && Number.isFinite(t.marketCap) && ` (시총 ${t.marketCap / 100_000_000}억)`}
          </span>
        )}
        {/* F-15·F-16 (2026-05-19) — 대차/사모펀드 자동 가산 적용 배지 */}
        {t.shareAugmentationApplied && (
          <span className="inline-flex items-center rounded-full bg-amber-200 px-2 py-0.5 text-micro font-bold text-amber-900">
            대차·사모펀드 자동 가산 ({t.augmentedShares?.toLocaleString("ko-KR") ?? 0}주)
          </span>
        )}
        {/* F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 override 배지 */}
        {t.judgmentBasis && t.judgmentBasis !== "default" && (
          <span className="inline-flex items-center rounded-full bg-rose-200 px-2 py-0.5 text-micro font-bold text-rose-900">
            특수 판정 기준일 적용
          </span>
        )}
        {/* F-24 (2026-05-19) — 본인 미보유 강제 합산 배지 */}
        {t.forcedCombinedJudgment && (
          <span className="inline-flex items-center rounded-full bg-sky-200 px-2 py-0.5 text-micro font-bold text-sky-900">
            본인 미보유 → 특수관계인 합산 강제
          </span>
        )}
      </h4>
      <dl className="text-sm text-violet-800 space-y-1 dark:text-violet-200">
        <div>· 시장: <strong>{MARKET_LABEL[t.marketType]}</strong></div>
        <div>· 판정 기준일: {t.priorYearEndDate}</div>
        <div>· 임계 적용 시작: {t.fromDate}</div>
        <div>· 지분율 기준: <strong>{(t.shareRatio * 100).toFixed(1)}%</strong></div>
        {/* null = 그 시기 임계표에 시총 기준이 없다(지분율만으로 판정) */}
        {t.marketCap != null && Number.isFinite(t.marketCap) ? (
          <div>· 시총 기준: <strong>{t.marketCap.toLocaleString("ko-KR")}</strong></div>
        ) : (
          <div>· 시총 기준: 없음 (이 시기는 지분율 기준만 적용)</div>
        )}
        {t.fromDate < "2017-01-01" && (
          <div className="text-xs text-violet-700 dark:text-violet-400">
            · 2016.12.31. 이전 기준은 당시 조문 번호가 다릅니다
          </div>
        )}
        {t.aggregatedWithoutToggle && (
          <div data-testid="major-aggregated-note" className="text-xs text-violet-700 dark:text-violet-400">
            · 특수관계인 합산으로 판정이 달라졌습니다 — 비상장 · 2022.12.31. 이전 상장 양도는 최대주주가 아니어도 합산합니다
          </div>
        )}
        {/* Phase B (2026-05-19) — 적용 규칙 출처 명시 */}
        {t.ruleSource && (
          <div className="text-xs text-violet-700 dark:text-violet-400">
            · 적용 규칙: {RULE_SOURCE_LABEL[t.ruleSource]}
          </div>
        )}
        {/* F-09/F-10/F-14/F-23 (2026-05-19) — 판정 기준일 사유 명시 */}
        {t.judgmentBasis && t.judgmentBasis !== "default" && (
          <div className="text-xs text-rose-700 font-medium dark:text-rose-300">
            · 판정 기준일 사유: {JUDGMENT_BASIS_LABEL[t.judgmentBasis]}
          </div>
        )}
        {/* F-24 (2026-05-19) — 본인 미보유 강제 합산 안내 */}
        {t.forcedCombinedJudgment && (
          <div className="text-xs text-sky-700 font-medium dark:text-sky-300">
            · 직전사업연도 종료일 본인 미보유 → 특수관계 기타주주 합산하여 판정 (기획재정부 금융세제-327, 2020.12.10.)
          </div>
        )}
        <div className="pt-1 font-medium">
          {/* K-OTC 과세 제외 판정(영 §157③)이 함께 있으면 이 줄은 세율용이다 — 기준이 다르다 */}
          {t.kotcExclusion ? "세율 판정:" : "판정:"}{" "}
          <strong>{isMajorTaxCategory(result.taxCategory) ? "대주주 해당" : "비대주주"}</strong>
        </div>
        {t.kotcExclusion && (
          <div data-testid="kotc-exclusion-result" className="font-medium">
            K-OTC 과세 제외 판정 (영 §157③): {kotcExclusionLine(t.kotcExclusion)}
            {t.kotcExclusion.isMajor && result.exemptReason === "kotc_venture" &&
              " (중소·중견기업 과세 제외에 대한 판정입니다. 벤처기업 비과세(조세특례제한법 §14①7호)는 따로 적용되었습니다)"}
          </div>
        )}
        {/* 비상장 벤처 미적용 시 안내 */}
        {isUnlisted && !t.isVentureRule && (
          <div className="text-xs text-violet-700 mt-1 dark:text-violet-400">
            ※ K-OTC(자본시장법 시행령 §178①)로 거래되는 벤처기업 주식은 40억원. 회사 분류 ‘벤처기업’과 K-OTC 거래를 켜면 적용
          </div>
        )}
        {/* 상장 비과세 사유 표시 */}
        {result.isExempt && !isUnlisted && (
          <div className="text-xs text-violet-700 mt-1 dark:text-violet-400">
            {result.exemptReason === "share_exchange"
              ? "→ 비과세 (§94①3 가목 2) 단서 — 포괄적 교환·이전)"
              : "→ 비과세 (§94①3 가목 2) 반대해석)"}
          </div>
        )}
      </dl>
    </div>
  );
}
