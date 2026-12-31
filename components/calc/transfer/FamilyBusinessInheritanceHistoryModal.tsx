"use client";

/**
 * FamilyBusinessInheritanceHistoryModal — 가업상속공제 적용 자산 양도세 prefill 모달
 *
 * Track 2 K10 — 상속세 마법사 이력에서 가업상속공제 적용 사례 + 가업 자산 1건 선택
 *               → 양도세 마법사 4 필드 prefill (decedentAcquisitionPrice 제외).
 *
 * Source 매핑:
 *   - fbDeductionAppliedRate ← detail.appliedRate
 *   - inheritanceDate        ← input.deathDate
 *   - inheritanceMarketValue ← 선택된 EstateItem.marketValue
 *   - decedentAcquisitionPrice ← 0 (사용자 별도 입력 필요 — rose 안내)
 *
 * 정책:
 *   - 모달 오픈 시 calculationRepository.list({taxType:"inheritance"}) 1회 호출
 *   - 후보 카드별 자산 라디오 → 선택 후 onSelect 콜백 + 모달 닫힘
 *   - 손상/미적용/날짜 역전 사례는 warnings 영역에 회색 경고
 */

import { useEffect, useMemo, useState } from "react";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { formatFractionPercent } from "@/lib/calc/format-fraction-percent";
import { calculationRepository } from "@/lib/storage/calculation-repository";
import {
  filterFamilyBusinessInheritanceCandidates,
  candidateToPrefill,
  type FamilyBusinessInheritanceCandidate,
  type FamilyBusinessInheritancePrefill,
  type FbLookupWarning,
  type FbLookupWarningReason,
} from "@/lib/calc/family-business-inheritance-lookup";
import type { FbLookupTarget } from "@/lib/calc/family-business-inheritance-lookup";
import type { FamilyBusinessRateBasis } from "@/lib/tax-engine/family-business-applied-rate";
import type { FamilyBusinessRateUnavailableReason } from "@/lib/tax-engine/family-business-applied-rate";
import { basisToFraction } from "@/lib/tax-engine/family-business-applied-rate";
import { isFamilyBusinessAssetScopeDecreeEra } from "@/lib/tax-engine/data/family-business-cgt-era";
import { toOptionalDate } from "@/lib/api/date-coerce";

// ============================================================
// 라벨 매핑
// ============================================================

/**
 * 제외 사유 한국어 라벨. `Record<FbLookupWarningReason, …>`이라 사유가 추가되면
 * 라벨 누락을 tsc가 잡는다(내부 enum 값이 화면에 노출되는 것을 막는다).
 */
const FB_WARNING_REASON_LABELS: Record<FbLookupWarningReason, string> = {
  result_missing: "가업상속공제 상세 누락",
  no_family_business: "가업상속공제 미적용",
  rate_zero: "가업상속공제 적용률 0",
  no_assets: "가업 분류 자산 0건",
  transfer_before_inheritance: "상속개시일이 양도일 이후",
  death_date_missing: "상속개시일 누락·형식 오류",
  wrong_target_only: "이 화면의 대상 자산 없음",
};

/** 이력에서 적용률을 산정할 수 없는 사유 — 자산 행에 보이고, 선택 후 적용률은 직접 입력한다 */
const RATE_UNAVAILABLE_LABEL: Record<FamilyBusinessRateUnavailableReason, string> = {
  direct_input: "상속세를 직접입력 모드로 계산해 가업상속 재산가액이 없습니다 — 선택 후 적용률을 입력하세요",
  deduction_missing: "공제액·가업상속 재산가액이 이력에 없습니다 — 선택 후 적용률을 입력하세요",
  corp_assets_missing: "법인 총자산가액이 이력에 없습니다 — 선택 후 적용률을 입력하세요",
  no_business_assets: "사업무관자산이 총자산가액 이상이라 적용률을 구할 수 없습니다",
};

/** 양도일이 소령 §163의2③ 개정(2026.2.27.) 이후인가 — 날짜가 비었거나 잘못되면 구 규정 라벨 */
function isNewDecreeEra(transferDate: string): boolean {
  const d = toOptionalDate(transferDate);
  return !!d && isFamilyBusinessAssetScopeDecreeEra(d);
}

/** 자산 행의 적용률 표기 — 입력칸·결과 카드와 같은 분수 표기(넷째 자리 절사) */
function assetRateText(basis: FamilyBusinessRateBasis): string {
  const f = basisToFraction(basis);
  return `${formatFractionPercent(f.numerator, f.denominator)}%`;
}

const CATEGORY_LABEL: Record<string, string> = {
  business_real_estate: "가업용 부동산",
  business_equipment: "가업용 기계·설비",
  corporate_stock: "가업 법인 주식",
  intangible_asset: "영업권·특허 등 무형자산",
  inventory: "가업 재고자산",
  other: "기타 가업용 자산",
};

// ============================================================
// Props
// ============================================================

export interface FamilyBusinessInheritanceHistoryModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 현재 양도일 — deathDate < transferDate 가드 */
  currentTransferDate: string;
  /** 선택 콜백 — 호출 후 모달 자동 닫힘 */
  onSelect: (prefill: FamilyBusinessInheritancePrefill) => void;
  /** 이 모달을 쓰는 화면 — 법인가업 주식은 주식 양도 화면 대상(소령 §163의2④2호). 기본 부동산 */
  target?: FbLookupTarget;
  /** 지분 모드일 때만 — 자산의 지분율 표시(예: 「50%」). 이력 값은 그대로 채우고 안내만 한다(UQ-4) */
  shareRatioText?: string;
}

// ============================================================
// 카드 컴포넌트
// ============================================================

function CandidateCard({
  candidate,
  onSelectAsset,
  transferDateForLabel,
}: {
  candidate: FamilyBusinessInheritanceCandidate;
  onSelectAsset: (itemId: string) => void;
  /** 산식 근거 라벨용 양도일 */
  transferDateForLabel: string;
}) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-3 dark:bg-emerald-950/40">
      {/* 헤더 */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
          {candidate.deathDate} 상속 · {candidate.title}
        </div>
        {candidate.usedDirectInput && (
          <span className="text-micro bg-violet-100 text-violet-800 rounded px-2 py-0.5">
            직접입력 모드
          </span>
        )}
      </div>

      {/* 메타 그리드 */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <span className="text-gray-600 dark:text-gray-400">영위 연수</span>
        <span className="text-right font-medium">{candidate.operatingYears}년</span>

        <span className="text-gray-600 dark:text-gray-400">가업상속공제 적용액</span>
        <span className="text-right font-medium">{formatKRW(candidate.deduction)}</span>

      </div>

      {/* 자산 라디오 */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          양도할 가업 자산 선택 (1건)
        </p>
        {candidate.familyBusinessAssets.map((a) => (
          <button
            key={a.itemId}
            type="button"
            onClick={() => onSelectAsset(a.itemId)}
            className="w-full text-left rounded-md border border-emerald-300 bg-white dark:bg-gray-900 px-3 py-2 text-xs hover:bg-emerald-100 hover:border-emerald-400 transition-colors"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="font-medium text-gray-900 dark:text-gray-100">{a.name}</span>
                <span className="ml-2 text-micro text-gray-600 dark:text-gray-400">
                  · {CATEGORY_LABEL[a.category] ?? a.category}
                </span>
              </div>
              <span className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
                {formatKRW(a.marketValue)}
              </span>
            </div>
            {/* F-2: 적용률은 자산별 — 법인가업 주식은 양도일 2026.2.27. 이후 (총자산 − 사업무관자산) ÷ 총자산 */}
            <div className="mt-1 text-micro text-gray-600 dark:text-gray-400" data-testid="fb-history-asset-rate">
              {a.rateBasis ? (
                <>
                  가업상속공제적용률 {assetRateText(a.rateBasis)} ·{" "}
                  {a.rateBasis.kind === "corporate_business_assets"
                    ? "개정 소득세법 시행령 §163의2③2호 (총자산가액 기준)"
                    : isNewDecreeEra(transferDateForLabel)
                      ? "소득세법 시행령 §163의2③1호 (공제금액 기준)"
                      : "구 소득세법 시행령 §163의2③ (공제금액 기준)"}
                </>
              ) : a.rateUnavailable ? (
                RATE_UNAVAILABLE_LABEL[a.rateUnavailable]
              ) : (
                <>가업상속공제적용률 {(candidate.appliedRate * 100).toFixed(4).replace(/\.?0+$/, "")}% (이력 값)</>
              )}
            </div>
            {a.leasedValue !== undefined && (
              <p className="mt-1 text-caption text-amber-700 dark:text-amber-300" data-testid="fb-history-leased-part">
                임대 부분 {a.leasedValue.toLocaleString("ko-KR")}원은 가업상속공제를 받지 않았습니다. 위 평가액은 임대 부분을 포함한
                자산 전체 금액이라, 이월과세는 나누어 계산해야 합니다(나누는 방법은 확인 필요).
              </p>
            )}
            {a.receivedRatio !== undefined && (
              <p className="mt-1 text-caption text-amber-700 dark:text-amber-300" data-testid="fb-history-partial-share">
                가업상속인은 이 자산의 일부({(Math.min(99.99, Math.max(0.01, a.receivedRatio * 100))).toFixed(2).replace(/\.?0+$/, "")}%)만 받았습니다. 위 평가액은 자산 전체
                금액입니다 — 지분율을 입력하는 양도면 그대로 쓰고, 아니면 불러온 뒤 양도하는 몫의 금액으로 고치세요.
              </p>
            )}
          </button>
        ))}
      </div>

      {/* decedentAcquisitionPrice 안내 */}
      <div className="rounded-md border border-rose-200 bg-rose-50/60 px-2 py-1.5 text-micro text-rose-800 dark:text-rose-200 dark:bg-rose-950/40">
        ⚠️ 피상속인 원취득가액은 상속세 마법사에서 추적하지 않습니다 — 선택 후 별도 입력하세요.
      </div>
    </div>
  );
}

// ============================================================
// 메인 모달
// ============================================================

export function FamilyBusinessInheritanceHistoryModal({
  open,
  onOpenChange,
  currentTransferDate,
  onSelect,
  target = "real_estate",
  shareRatioText,
}: FamilyBusinessInheritanceHistoryModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<FamilyBusinessInheritanceCandidate[]>([]);
  const [warnings, setWarnings] = useState<FbLookupWarning[]>([]);
  const [warningsOpen, setWarningsOpen] = useState(false);

  // 모달 오픈 시점에만 fetch
  useEffect(() => {
    if (!open) {
      return () => {
        setLoading(true);
        setError(null);
      };
    }
    let alive = true;
    calculationRepository
      .list({ taxType: "inheritance" })
      .then((records) => {
        if (!alive) return;
        const { candidates, warnings } = filterFamilyBusinessInheritanceCandidates(
          records,
          currentTransferDate,
          target,
        );
        setCandidates(candidates);
        setWarnings(warnings);
        setError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "이력을 불러올 수 없습니다.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, currentTransferDate, target]);

  const handleSelectAsset = (candidate: FamilyBusinessInheritanceCandidate, itemId: string) => {
    const prefill = candidateToPrefill(candidate, itemId);
    if (prefill) {
      onSelect(prefill);
      onOpenChange(false);
    }
  };

  const warningsByReason = useMemo(() => {
    const grouped: Partial<Record<FbLookupWarningReason, FbLookupWarning[]>> = {};
    for (const w of warnings) {
      (grouped[w.reason] ??= []).push(w);
    }
    return grouped;
  }, [warnings]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* 폭: 공용 기본값 `sm:max-w-sm`(24rem)은 `sm:` 접두로만 덮인다(2026-11-27, #3719와 같은 결함). */}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>🏭 가업상속공제 적용 자산 이력 조회</DialogTitle>
          <DialogDescription className="text-xs">
            저장된 상속세 계산 이력에서 가업상속공제가 적용된 사례를 선택해 §97의2④
            의제 취득가액 필드를 자동 입력합니다 (소득세법 §97의2④ + 시행령 §163의2③).
          </DialogDescription>
        </DialogHeader>

        {/* 필터 요약 */}
        <div className="rounded-md border border-sky-200 bg-sky-50/40 p-3 text-xs space-y-1 text-sky-800 dark:text-sky-200 dark:bg-sky-950/40">
          <div>
            <span className="text-sky-700 dark:text-sky-400">현재 양도일:</span> {currentTransferDate}
          </div>
          <div className="text-sky-700 dark:text-sky-400">
            필터: 상속세 이력 + 가업상속공제 적용액 &gt; 0 + 적용률 &gt; 0 + 상속개시일 ≤ 양도일
          </div>
        </div>

        {shareRatioText && (
          <ToneCard tone="amber" bodyClassName="space-y-1">
            <p className="text-xs" data-testid="fb-history-share-notice">
              이 자산은 지분 {shareRatioText}입니다. 상속세 이력의 평가액은 <strong>피상속인이 소유한 재산 기준</strong>이며 지분율을 곱하지
              않았습니다. 선택하면 물건 전체 기준 값으로 채워지고 시스템이 지분율을 곱합니다. 피상속인이 이 물건의 일부 지분만
              소유했다면 물건 전체 금액으로 고쳐 입력하세요.
            </p>
          </ToneCard>
        )}

        {/* 본문 */}
        {loading && (
          <div className="py-8 text-center text-sm text-gray-600 dark:text-gray-400">이력을 불러오는 중...</div>
        )}

        {error && (
          <div className="rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 text-sm text-rose-800 dark:text-rose-200">
            ⚠️ {error}
          </div>
        )}

        {!loading && !error && candidates.length === 0 && (
          <div className="rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/20 p-6 text-center text-sm text-gray-600 dark:text-gray-400 space-y-1">
            <p className="font-medium">가업상속공제 적용 사례가 없습니다</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              상속세 마법사에서 가업상속공제를 적용한 계산 이력이 필요합니다.
              직접 입력 모드로 진행하세요.
            </p>
          </div>
        )}

        {!loading && !error && candidates.length > 0 && (
          <div className="space-y-3">
            {candidates.map((c) => (
              <CandidateCard
                key={c.calculationId}
                candidate={c}
                onSelectAsset={(itemId) => handleSelectAsset(c, itemId)}
                transferDateForLabel={currentTransferDate}
              />
            ))}
          </div>
        )}

        {/* 경고 영역 — 손상/미적용 사례 */}
        {!loading && warnings.length > 0 && (
          <div className="rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/20 px-3 py-2 text-xs text-gray-700 dark:text-gray-300">
            <button
              type="button"
              onClick={() => setWarningsOpen((o) => !o)}
              aria-expanded={warningsOpen}
              className={expandToggleClass("slate")}
            >
              {expandToggleLabel(warningsOpen)} · 제외된 이력 {warnings.length}건
            </button>
            {warningsOpen && (
              <ul className="mt-2 space-y-1">
                {Object.entries(warningsByReason).map(([reason, ws]) => (
                  <li key={reason}>
                    <span className="text-gray-600 dark:text-gray-400">[{FB_WARNING_REASON_LABELS[reason as FbLookupWarningReason] ?? reason}]</span> {ws.length}건
                    <ul className="ml-4 text-caption text-gray-600 dark:text-gray-400">
                      {ws.slice(0, 3).map((w, i) => (
                        <li key={i}>· {w.message}</li>
                      ))}
                      {ws.length > 3 && <li>... 외 {ws.length - 3}건</li>}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            닫기
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
