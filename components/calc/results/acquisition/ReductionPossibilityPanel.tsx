"use client";

/**
 * ReductionPossibilityPanel — "추가 감면·배제 가능성" 패널
 *
 * 계산 결과에서 미적용된 감면·배제 항목 중 사용자가 확인하지 않은 것들을 안내.
 * 각 항목 클릭 → 해당 입력 단계로 복귀 (onGoToStep).
 *
 * 표시 조건:
 * - 가능한 항목이 1개 이상일 때만 렌더
 */

import { effectiveResultCause } from "./acquisition-result-labels";
import { resolveFirstHomeRegime } from "@/lib/tax-engine/acquisition-first-home-era";
import { FIRST_HOME_ONEROUS_CAUSES } from "@/lib/tax-engine/acquisition-first-home-era";
import { ACQUISITION_CONST } from "@/lib/tax-engine/legal-codes";
import { STEPS } from "@/components/calc/acquisition/shared";
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

interface Props {
  result: AcquisitionTaxResult;
  /** 개인 취득자 — 생애최초 감면(지방세특례제한법 §36의3)은 개인만 신청할 수 있다(Step5 감면 칸과 같은 조건) */
  isIndividual?: boolean;
  /** 단계로 이동하는 콜백 (0-based index) */
  onGoToStep?: (step: number) => void;
}

interface PossibleItem {
  id: string;
  label: string;
  description: string;
  step: number;
  badge?: string;
}

/** 패널에 올릴 항목 — 결과 화면의 출력 항목 노출 판정과 함께 쓴다 */
export function reductionPossibilityItems(result: AcquisitionTaxResult, isIndividual = true): PossibleItem[] {
  const items: PossibleItem[] = [];

  // 생애최초 감면 미적용 (주택 유상취득이고 감면 미적용 시) — §36의3 연혁 구간·유상거래 원인은 엔진 단일 소스
  // 2022.6.21. 이후 구간은 주택 전체 취득당시가액 12억원 이하만(지분 취득은 세율 판정 가액 — 리뷰 AR-12)
  const firstHomeRegime = resolveFirstHomeRegime(result.acquisitionDate);
  const wholeHouseValue = result.housingShareRateBasis ?? result.acquisitionValue;
  if (
    isIndividual &&
    result.propertyType === "housing" &&
    FIRST_HOME_ONEROUS_CAUSES.includes(effectiveResultCause(result)) &&
    (firstHomeRegime === "pre_19232" || wholeHouseValue <= ACQUISITION_CONST.FIRST_HOME_PRICE_LIMIT) &&
    result.reductionType !== "first_home" &&
    result.reductionAmount === 0 &&
    firstHomeRegime !== "before_36_3" &&
    firstHomeRegime !== "sunset"
  ) {
    items.push(
      firstHomeRegime === "pre_19232"
        ? {
            id: "first_home",
            label: "생애최초 주택 감면",
            description: "무주택 + 부부 합산소득 7천만원 이하 + 3억(수도권 4억) 이하면 1억5천만원 이하 면제·초과 50% 경감 (2022.6.20. 이전 취득)",
            step: 5,
            badge: "면제·50%",
          }
        : {
            id: "first_home",
            label: "생애최초 주택 감면",
            description: firstHomeRegime === "small_300_under40"
              ? "본인·배우자 모두 무주택이면 최대 200만원(소형·인구감소지역·40세 미만 300만원) 감면"
              : "본인·배우자 모두 무주택이면 최대 200만원(소형 300만원) 감면",
            step: 5,
            badge: "최대 200만원",
          },
    );
  }

  // 일시적 2주택 (2주택 + 중과 적용 + 일시적2주택 미선택)
  if (
    result.isSurcharged &&
    result.surchargeReason?.includes("2주택") &&
    !result.surchargeReason?.includes("일시적")
  ) {
    items.push({
      id: "temporary_two_house",
      label: "일시적 2주택 중과 배제",
      // 처분기한은 취득 시기·종전/신규 주택 지역에 따라 1~3년(엔진 acquisition-surcharge/multi-house) — 3년 고정 금지 (RO2612 view-19)
      description: "종전 주택 처분 예정이면 중과 미적용 — 처분기한(취득 시기·지역에 따라 1~3년) 내 처분 조건",
      step: 3,
      badge: "중과 배제 가능",
    });
  }

  // 자경농지 감면 미적용
  if (
    (result.propertyType === "land_farmland" || result.propertyType === "land") &&
    result.reductionType !== "self_cultivation" &&
    result.reductionAmount === 0 &&
    result.selfCultivationReductionDetail?.isEligible === false &&
    // 일몰(§6① 2029.12.31.) 뒤 취득은 요건을 채워도 감면이 없다 — 가능성으로 안내하지 않는다
    !result.selfCultivationReductionDetail.ineligibleReasons?.some((r) => r.startsWith("감면 기한 경과"))
  ) {
    items.push({
      id: "self_cultivation",
      label: "자경농지 50% 감면",
      description: "자경농민(2년 이상 영농 등)이 도시지역 밖 농지를 취득하고 거주·면적 요건을 충족하면 취득세 50% 감면",
      step: 5,
      badge: "50% 감면",
    });
  }

  // 시가표준액 1억/2억 이하 중과 배제 — 중과 적용 + 다주택 중과인 경우 안내
  if (
    result.isSurcharged &&
    (result.rateType === "surcharge_regulated")
  ) {
    items.push({
      id: "low_value_exclusion",
      label: "시가표준액 1억/2억 이하 중과 배제 여부 확인",
      description: "전체 주택 시가표준액이 수도권 1억 / 비수도권 2억 이하이면 다주택 중과 배제 (2025.1.2. 전 취득은 전국 1억)",
      step: 3,
    });
  }

  // 세율특례 §15 미확인 (상속인 경우) — §15①2호 가목 1가구 1주택(주택)만. 나목(감면대상 농지)은 자경농지 칸으로 판정
  if (
    result.acquisitionCause === "inheritance" &&
    result.propertyType === "housing" &&
    !result.specialRateDetail
  ) {
    items.push({
      id: "special_rate_inheritance",
      label: "상속 1가구 1주택 세율특례 (§15①2호)",
      description: "상속인이 1가구 1주택자이면 세율 0.8%로 감면",
      step: 4,
      badge: "0.8% 특례",
    });
  }

  // 무상취득 중과 단서 배제 미확인 (주택 증여 + 중과 적용)
  if (
    result.propertyType === "housing" &&
    ["gift", "burdened_gift"].includes(effectiveResultCause(result)) &&
    result.isSurcharged
  ) {
    items.push({
      id: "gift_exclusion",
      label: "무상취득 중과 배제 단서 여부 확인",
      description: "증여자가 1세대 1주택자이고 가족 관계(계부모·의붓자녀 포함)면 중과 배제",
      step: 3,
    });
  }

  return items;
}

export function ReductionPossibilityPanel({ result, isIndividual = true, onGoToStep }: Props) {
  const items = reductionPossibilityItems(result, isIndividual);
  // 표시할 항목이 없으면 렌더하지 않음
  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-2 dark:bg-amber-950/40">
      <div className="flex items-center gap-2">
        <span className="text-amber-700 text-sm font-bold dark:text-amber-400">!</span>
        <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
          추가 감면·배제 가능성 확인
        </p>
      </div>
      <p className="text-xs text-amber-700 dark:text-amber-300">
        이 사례에서 적용 가능할 수 있는 항목입니다. 해당 단계로 이동하여 확인하세요.
      </p>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onGoToStep?.(item.step)}
              className="w-full text-left rounded-md border border-amber-200 bg-white/70 dark:bg-white/5 px-3 py-2 hover:bg-amber-50 transition-colors group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-amber-900 group-hover:text-amber-700 dark:text-amber-200">
                    {item.label}
                    {item.badge && (
                      <span className="ml-1.5 inline-block rounded-full bg-amber-100 px-1.5 py-0.5 text-micro font-semibold text-amber-700">
                        {item.badge}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                </div>
                {onGoToStep && (
                  <span className="shrink-0 text-xs text-amber-700 group-hover:text-amber-800 dark:text-amber-400">
                    {STEPS[item.step]} →
                  </span>
                )}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
