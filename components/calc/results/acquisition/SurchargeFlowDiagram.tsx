"use client";

/**
 * SurchargeFlowDiagram — 중과 흐름도 시각화 컴포넌트
 *
 * 8단계 중과 판정 흐름:
 *   [1] 사치성 판정 (§13⑤·⑥·⑦)
 *   [2] 법인 주택 12% (§13의2①1호)
 *   [3] 시가표준액 1억/2억 이하 배제 (시행령 §28의2 1호)
 *   [4] §13의2④ 지정 전 계약 보호
 *   [5] 일시적 2주택 (§28의5)
 *   [6] 주택 수 산정 (§28의4 — 6차원 매트릭스)
 *   [7-8] 다주택 중과 적용 여부
 *
 * 상태별 시각화:
 *   - 중과 적용 단계: rose 배경/텍스트
 *   - 중과 배제 결론 단계 (skip·배제): sky/emerald 배경 + "배제" 배지
 *   - 미해당·통과 단계: gray 배경 (muted)
 *
 * 항상 렌더 — 중과 미적용 케이스에서도 "왜 기본세율인지" 시각화.
 */

import { ACQUIRED_HOUSE_EXCLUSION_MARKER } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import { useState } from "react";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { isGiftSurcharge } from "./acquisition-result-labels";

interface Props {
  result: AcquisitionTaxResult;
}

type StepStatus = "applied" | "excluded" | "irrelevant";

interface FlowStep {
  id: string;
  label: string;
  legalBasis: string;
  status: StepStatus;
  detail?: string;
}

function buildFlowSteps(result: AcquisitionTaxResult): FlowStep[] {
  const steps: FlowStep[] = [];

  // [1] 사치성
  const luxuryApplied = result.rateType === "surcharge_luxury";
  steps.push({
    id: "luxury",
    label: "사치성 재산 판정",
    legalBasis: ACQUISITION.LUXURY_SURCHARGE,
    status: luxuryApplied ? "applied" : "irrelevant",
    detail: luxuryApplied
      ? `사치성 중과 적용 (세율: ${(result.appliedRate * 100).toFixed(5).replace(/\.?0+$/, "")}%)`
      : "해당 없음",
  });

  // [2] 법인 주택 12% — rateType surcharge_corporate는 §13①② 법인·공장 중과(corpSurchargeDetail)에도 붙는다
  const isCorpSurcharge = result.rateType === "surcharge_corporate" && !result.corpSurchargeDetail;
  steps.push({
    id: "corp",
    label: "법인 주택 12% 중과",
    legalBasis: "지방세법 §13의2①1호",
    status: isCorpSurcharge ? "applied" : "irrelevant",
    detail: isCorpSurcharge
      ? "법인 주택 취득 — 12% 중과세율 적용"
      : "해당 없음",
  });

  // [3] 시가표준액 이하 배제 — 엔진은 이 사유를 중과 배제 사유(surchargeExceptions)에만 싣는다
  //     (acquisition-surcharge 4단계 `(${SURCHARGE_EXCLUSION} 1호)`). 경고 문자열 검색은 「시가표준액 미입력」·증여 중과 문구에도 켜졌다.
  const lowValueBasis = `${ACQUISITION.SURCHARGE_EXCLUSION} 1호`;
  const lowValueExcluded = (result.surchargeDetail?.surchargeExceptions ?? []).some((e) =>
    e.includes(`(${lowValueBasis})`)
  );
  steps.push({
    id: "low_value",
    label: "시가표준액 1억/2억 이하 중과 배제",
    legalBasis: lowValueBasis,
    status: lowValueExcluded ? "excluded" : "irrelevant",
    detail: lowValueExcluded
      ? "시가표준액 한도 이하 — 중과 배제"
      : "해당 없음 (한도 초과 또는 비해당)",
  });

  // [3-2] 시행령 §28의2 2~16·18·19호 — 취득 주택 자체의 중과 예외(엔진 4.2단계 문구)
  const acquiredHouseExclusion = (result.surchargeDetail?.surchargeExceptions ?? []).find((e) =>
    e.includes(ACQUIRED_HOUSE_EXCLUSION_MARKER)
  );
  steps.push({
    id: "acquired_house",
    label: "중과 제외 주택 (§28의2 2~19호)",
    legalBasis: ACQUISITION.SURCHARGE_EXCLUSION,
    status: acquiredHouseExclusion ? "excluded" : "irrelevant",
    detail: acquiredHouseExclusion ?? "해당 없음",
  });

  // [4] §13의2④ 지정 전 계약 보호
  const preRegApplied = result.surchargeDetail?.preRegulationContractApplied === true;
  steps.push({
    id: "pre_regulation",
    label: "조정지역 지정 전 계약 보호",
    legalBasis: "지방세법 §13의2④",
    status: preRegApplied ? "excluded" : "irrelevant",
    detail: preRegApplied
      ? "지정고시일 이전 계약 + 계약금 증빙 — 비조정지역 취득 간주"
      : "해당 없음",
  });

  // [5] 일시적 2주택
  const isTempTwoHouse = result.warnings.some(w =>
    w.includes("일시적") || w.includes("처분기한")
  );
  steps.push({
    id: "temp_two",
    label: "일시적 2주택 중과 배제",
    legalBasis: "지방세법시행령 §28의5",
    status: isTempTwoHouse ? "excluded" : "irrelevant",
    detail: isTempTwoHouse
      ? "일시적 2주택 — 처분기한 내 처분 시 중과 미적용"
      : "해당 없음",
  });

  // [6] 주택 수 산정
  const houseCountDetail = result.houseCountDetail;
  steps.push({
    id: "house_count",
    label: "주택 수 산정",
    legalBasis: "지방세법시행령 §28의4",
    status: houseCountDetail ? "applied" : "irrelevant",
    detail: houseCountDetail
      ? `산정 ${houseCountDetail.effectiveCount}주택 (보유 ${houseCountDetail.effectiveCount + (houseCountDetail.excludedDetails?.length ?? 0)}주택 중 제외 ${houseCountDetail.excludedDetails?.length ?? 0}주택)`
      : "직접 입력 방식",
  });

  // [7-8] 최종 — 증여 중과(§13의2②)는 다주택 중과와 rateType이 같아 따로 그린다.
  //       법인·사치성 중과로 세율이 정해졌으면 다주택 중과는 「미해당」(기본세율 문구 금지).
  const isSurcharged = result.isSurcharged;
  const ratePct = `${(result.appliedRate * 100).toFixed(5).replace(/\.?0+$/, "")}%`;
  if (isGiftSurcharge(result)) {
    steps.push({
      id: "gift",
      label: "증여 취득 중과",
      legalBasis: ACQUISITION.GIFT_SURCHARGE,
      status: "applied",
      detail: `중과 적용 — ${ratePct} (${result.surchargeReason ?? ""})`,
    });
    return steps;
  }
  const isMultiHouseSurcharge = isSurcharged && result.rateType === "surcharge_regulated";
  steps.push({
    id: "multi_house",
    label: "다주택 중과 적용",
    legalBasis: "지방세법 §13의2",
    status: isMultiHouseSurcharge ? "applied" : isSurcharged ? "irrelevant" : "excluded",
    detail: isMultiHouseSurcharge
      ? `중과 적용 — ${(result.appliedRate * 100).toFixed(0)}% (${result.surchargeReason ?? ""})`
      : isSurcharged
      ? `다주택 중과 아님 — 다른 중과로 적용 세율 ${ratePct}`
      : `기본세율 적용 — ${ratePct}`,
  });

  return steps;
}

// ============================================================
// 단계별 스타일 헬퍼
// ============================================================

function getStepStyle(status: StepStatus) {
  if (status === "applied") {
    return {
      container: "bg-rose-100 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200",
      badge: "bg-rose-200 text-rose-800",
      badgeLabel: "적용",
      numberBg: "bg-rose-700 text-white",
    };
  }
  if (status === "excluded") {
    return {
      container: "bg-sky-50 dark:bg-sky-950/30 border border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200",
      badge: "bg-sky-200 text-sky-800",
      badgeLabel: "배제",
      numberBg: "bg-sky-700 text-white",
    };
  }
  return {
    container: "bg-white/60 dark:bg-white/5 border border-gray-200 text-muted-foreground",
    badge: "bg-gray-100 text-gray-600",
    badgeLabel: "미해당",
    numberBg: "bg-gray-200 text-gray-600",
  };
}

// ============================================================
// 메인 컴포넌트
// ============================================================

export function SurchargeFlowDiagram({ result }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const flowSteps = buildFlowSteps(result);

  const isSurcharged = result.isSurcharged;

  return (
    <div className={`rounded-lg border p-4 ${
      isSurcharged
        ? "border-rose-200 bg-rose-50/30 dark:bg-rose-950/40"
        : "border-gray-200 bg-gray-50/30 dark:bg-gray-800/20"
    }`}>
      <div className="flex items-center gap-2 mb-3">
        <h3 className={`text-sm font-semibold ${isSurcharged ? "text-rose-800 dark:text-rose-200" : "text-gray-700 dark:text-gray-300"}`}>
          중과세율 결정 흐름
        </h3>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
          isSurcharged
            ? "bg-rose-200 text-rose-800"
            : "bg-emerald-100 text-emerald-800"
        }`}>
          {isSurcharged ? "중과 적용" : "기본세율 적용"}
        </span>
      </div>

      <div className="space-y-2">
        {flowSteps.map((step, idx) => {
          const style = getStepStyle(step.status);
          return (
            <div key={step.id}>
              <button
                type="button"
                onClick={() => setExpanded(expanded === step.id ? null : step.id)}
                className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${style.container}`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shrink-0 ${style.numberBg}`}>
                  {idx + 1}
                </span>
                <span className="flex-1 font-medium">{step.label}</span>
                <span className={`text-xs px-1.5 py-0.5 rounded ${style.badge}`}>
                  {style.badgeLabel}
                </span>
                <span className={expandToggleClass("slate")} aria-hidden>
                  {expandToggleLabel(expanded === step.id)}
                </span>
              </button>

              {/* print-only-css-toggle — 접힌 단계 설명도 인쇄에는 남는다 (RO2612 print-wiring-07·view-09) */}
              <div className={`mx-3 rounded-b-md border border-t-0 border-gray-200 bg-white/80 dark:bg-white/5 px-3 py-2 ${expanded === step.id ? "" : "hidden print:block"}`}>
                <p className="text-xs text-muted-foreground">{step.detail}</p>
                <div className="mt-1">
                  <LawArticleModal legalBasis={step.legalBasis} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!isSurcharged && (
        <p className="mt-3 text-xs text-muted-foreground">
          위 판정 과정에서 중과 조건이 충족되지 않아 기본세율이 적용됩니다.
          sky 색상 단계는 중과를 배제한 조건입니다.
        </p>
      )}
    </div>
  );
}
