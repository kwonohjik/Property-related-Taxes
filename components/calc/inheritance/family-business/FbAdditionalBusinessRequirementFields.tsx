"use client";

/**
 * 추가 가업 한 건의 요건 확인 칸 — 업종·지분(법인)·피상속인 재직·상속인 종사·임원·대표이사는 기업마다 판정한다
 * (상증령 §15①②③). 끈 칸이 있으면 그 가업만 공제에서 빠진다(판정은 엔진 `businessRequirementReasons`).
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { familyBusinessShareThresholds } from "@/lib/calc/family-business-reason-label";
import { familyBusinessIndustryText } from "@/lib/tax-engine/deductions/family-business-industry-era";
import { isOfzExemptBusiness } from "@/lib/tax-engine/deductions/family-business-per-business";
import type { AdditionalFamilyBusiness } from "./FbAdditionalBusinessesSection";
import { familyBusinessRequirementNo } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";

export function FbAdditionalBusinessRequirementFields({
  idx,
  business: b,
  deathDate,
  spouseFulfills,
  decedentEarlyDeath,
  onChange,
}: {
  idx: number;
  business: AdditionalFamilyBusiness;
  deathDate: string | undefined;
  /** 상속인의 배우자가 가~라를 갖춤 — 상속인 칸은 묻지 않는다 (§15③2호 후단) */
  spouseFulfills: boolean;
  /** 피상속인이 65세 이전 사망 등 — 2년 종사 칸은 묻지 않는다 (§15③2호 나 단서) */
  decedentEarlyDeath: boolean;
  onChange: (patch: Partial<AdditionalFamilyBusiness>) => void;
}) {
  const share = familyBusinessShareThresholds(deathDate);
  const industry = familyBusinessIndustryText(deathDate);

  return (
    <div className="space-y-1.5" data-testid={`fb-additional-requirements-${idx}`}>
      <p className="text-caption font-medium text-sky-700 dark:text-sky-300">
        이 가업의 요건 — 갖춘 항목을 켜세요
      </p>
      <RadioCardGroup<"individual" | "corporate">
        name={`fb-additional-type-${idx}`}
        layout="inline"
        tone="sky"
        value={b.businessType ?? ""}
        options={[
          { value: "individual", label: "개인사업" },
          { value: "corporate", label: "법인" },
        ]}
        onChange={(v) => onChange({ businessType: v })}
      />
      <ToggleCard
        tone="sky"
        size="sm"
        title={industry.title}
        description={industry.description}
        checked={b.isEligibleIndustry ?? false}
        onCheckedChange={(v) => onChange({ isEligibleIndustry: v || undefined })}
      />
      {b.businessType === "corporate" && (
        <ToggleCard
          tone="amber"
          size="sm"
          title={`피상속인 지분 요건 (${familyBusinessRequirementNo("share", deathDate)})`}
          description={`피상속인이 최대주주등이고, 특수관계인과 합해 발행주식총수의 ${share.unlisted}%(상장 ${share.listed}%) 이상을 10년 이상 계속 보유`}
          checked={b.decedentMajorShareholdingMet ?? false}
          onCheckedChange={(v) => onChange({ decedentMajorShareholdingMet: v || undefined })}
        />
      )}
      <ToggleCard
        tone="amber"
        size="sm"
        title={`피상속인 대표자 재직 요건 (${familyBusinessRequirementNo("ceo", deathDate)})`}
        description="이 가업의 영위기간 중 50% 이상 / 10년 이상(상속인이 승계해 상속개시일까지 계속 재직) / 상속개시일 전 10년 중 5년 이상, 이 중 하나"
        checked={b.decedentCEORequirementMet ?? false}
        onCheckedChange={(v) => onChange({ decedentCEORequirementMet: v || undefined })}
      />
      {spouseFulfills ? (
        <p className="text-micro text-sky-700 dark:text-sky-300">
          상속인 요건은 배우자가 갖춘 것으로 보아 묻지 않습니다({familyBusinessRequirementNo("heir", deathDate)} {usesPre2016FamilyBusinessNumbering(deathDate) ? "괄호" : "후단"}).
        </p>
      ) : (
        <>
          {!decedentEarlyDeath && (
            <ToggleCard
              tone="sky"
              size="sm"
              title={`상속인 2년 이상 종사 (${familyBusinessRequirementNo("heirEngagement", deathDate)})`}
              description="상속개시일 전에 2년 이상 직접 이 가업에 종사"
              checked={b.heirTwoYearEngagement ?? false}
              onCheckedChange={(v) => onChange({ heirTwoYearEngagement: v || undefined })}
            />
          )}
          <ToggleCard
            tone="sky"
            size="sm"
            title={`신고기한까지 임원 취임 (${familyBusinessRequirementNo("heirOfficer", deathDate)})`}
            checked={b.heirOfficerByFilingDeadline ?? false}
            onCheckedChange={(v) => onChange({ heirOfficerByFilingDeadline: v || undefined })}
          />
          {!isOfzExemptBusiness(b, deathDate) && (
            <ToggleCard
              tone="sky"
              size="sm"
              title={`신고기한부터 2년 이내 대표이사 취임 (${familyBusinessRequirementNo("heirCeo", deathDate)})`}
              checked={b.heirCEOWithinTwoYears ?? false}
              onCheckedChange={(v) => onChange({ heirCEOWithinTwoYears: v || undefined })}
            />
          )}
        </>
      )}
    </div>
  );
}
