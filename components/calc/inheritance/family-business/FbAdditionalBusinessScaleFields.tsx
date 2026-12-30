"use client";

/**
 * 추가 가업 한 건의 규모·매출·기회발전특구 칸 — 기업마다 판정한다
 * (상증법 §18의2① · 상증령 §15①②, 2016년은 상증법 §18②1, 특구는 상증령 §15㉕ 후단).
 */
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { averageRevenueBasis, PRIOR_YEAR_REVENUE_BASIS, thresholdLabel } from "@/lib/calc/family-business-reason-label";
import {
  appliesFamilyBusinessOfzException,
  appliesScaleUpRequirement,
  getMediumRevenueThresholdByDate,
  usesPriorYearRevenue,
  smeAssetBasis,
} from "@/lib/tax-engine/deductions/family-business";
import type { AdditionalFamilyBusiness } from "./FbAdditionalBusinessesSection";

export function FbAdditionalBusinessScaleFields({
  idx,
  business: b,
  deathDate,
  onChange,
}: {
  idx: number;
  business: AdditionalFamilyBusiness;
  deathDate: string | undefined;
  onChange: (patch: Partial<AdditionalFamilyBusiness>) => void;
}) {
  const priorYear = usesPriorYearRevenue(deathDate);
  const revenueField = priorYear ? "priorYearRevenue" : "averageRevenue3Y";
  const revenueLimit = thresholdLabel(getMediumRevenueThresholdByDate(deathDate));

  return (
    <div className="space-y-1.5" data-testid={`fb-additional-size-${idx}`}>
      <p className="text-caption font-medium text-sky-700 dark:text-sky-300">이 가업의 기업 규모</p>
      <RadioCardGroup<"sme" | "medium">
        name={`fb-additional-size-${idx}`}
        layout="inline"
        tone="sky"
        value={b.enterpriseSize ?? ""}
        options={[
          { value: "sme", label: "중소기업" },
          { value: "medium", label: "중견기업" },
        ]}
        onChange={(v) => onChange({ enterpriseSize: v })}
      />
      {b.enterpriseSize === "sme" && (
        <CurrencyInput
          label="이 가업의 자산총액 (원)"
          value={b.totalAssets != null ? String(b.totalAssets) : ""}
          onChange={(v) => onChange({ totalAssets: parseAmount(v) || undefined })}
          hint={`직전 사업연도 말 자산총액입니다. 5천억원 미만이어야 합니다 (${smeAssetBasis(deathDate)}).`}
        />
      )}
      {b.enterpriseSize === "medium" && (
        <CurrencyInput
          key={revenueField}
          label={priorYear ? "이 가업의 직전 사업연도 매출액 (원)" : "이 가업의 직전 3개 사업연도 평균 매출액 (원)"}
          value={b[revenueField] != null ? String(b[revenueField]) : ""}
          onChange={(v) => onChange({ [revenueField]: parseAmount(v) || undefined })}
          hint={`${revenueLimit}원 미만이어야 합니다 (${priorYear ? PRIOR_YEAR_REVENUE_BASIS : averageRevenueBasis(deathDate)}). 독립성 요건은 자동으로 확인하지 않습니다.`}
        />
      )}
      {b.enterpriseSize === "medium" && appliesScaleUpRequirement(deathDate) && (
        <ToggleCard
          tone="sky"
          size="sm"
          title="규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업"
          description="조특령 §2① 단서(자산총액 5천억원 이상)에 해당하거나 같은 항 1호의 중소기업기준을 넘었고(재산세과-128), 직전 사업연도 매출액이 3천억원 미만이며 상호출자제한기업집단 밖인 기업입니다. 끄면 이 가업은 공제에서 빠집니다."
          checked={b.scaleUpFromSmeConfirmed ?? false}
          onCheckedChange={(v) => onChange({ scaleUpFromSmeConfirmed: v || undefined })}
        />
      )}
      {appliesFamilyBusinessOfzException(deathDate) && (
        <div className="space-y-1.5" data-testid={`fb-additional-ofz-${idx}`}>
          <ToggleCard
            tone="emerald"
            size="sm"
            title="이 가업의 본사가 기회발전특구 소재·이전 (§15㉕1호)"
            description="두 특구 요건을 모두 갖춘 가업은 신고기한 후 2년 내 대표이사 취임 요건을 적용하지 않습니다."
            checked={b.isInOpportunityDevelopmentZone ?? false}
            onCheckedChange={(v) => onChange({ isInOpportunityDevelopmentZone: v ? true : undefined })}
          />
          <ToggleCard
            tone="emerald"
            size="sm"
            title="이 가업의 특구 상시근무인원 50% 이상 (§15㉕2호)"
            description="기회발전특구 사업장 상시근무인원 연평균이 전체 연평균의 100분의 50 이상"
            checked={b.ofzWorkforceRatio50PlusMet ?? false}
            onCheckedChange={(v) => onChange({ ofzWorkforceRatio50PlusMet: v ? true : undefined })}
          />
        </div>
      )}
    </div>
  );
}
