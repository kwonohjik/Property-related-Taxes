"use client";

/**
 * 가업상속공제 자격 입력 (FB-ELIG) — 오케스트레이터
 *
 * 법령: 상증법 §18의2 + 상증령 §15
 *
 * KoreanLaw MCP 검증 2026-05-21:
 *   - 상증법 §18의2 mst=276123 (시행 2026-01-02)
 *   - 상증령 §15 mst=283637 (시행 2026-02-27)
 *
 * 800줄 정책 분리 (2026-06-02):
 *   - family-business/FamilyBusinessHeirSelector.tsx  (섹션③ ~80줄)
 *   - family-business/FbHeirRequirementsSection.tsx   (섹션④ ~230줄)
 *   - family-business/FbAutoCheckPreviewCard.tsx      (미리보기 공통 ~100줄)
 *
 * 정책:
 *   - feedback_three_state_optional_mode_toggle (3-state)
 *   - feedback_dialog_data_discard_confirm (OFF 시 데이터 폐기 확인)
 *   - mirror-pattern (useEffect → store 미러링 금지)
 *   - single-source-engine-helper (evaluateFamilyBusinessEligibility·familyBusinessCap 엔진 헬퍼)
 *   - feedback_useeffect_store_mirror_forbidden
 *   - feedback_toggle_card_visibility (ToggleCard·RadioCardGroup 강제)
 *   - feedback_tailwind_static_tone_mapping (dynamic class 금지)
 *   - feedback_800line_split_export_preservation (re-export 보존)
 */

import { useMemo, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { familyBusinessPreview } from "@/lib/calc/family-business-form-values";
import { additionalBusinessSizeIssues } from "@/lib/calc/family-business-input-issues";
import { familyBusinessReasonLabel, familyBusinessShareThresholds, thresholdLabel, PRIOR_YEAR_REVENUE_BASIS, averageRevenueBasis } from "@/lib/calc/family-business-reason-label";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { DateInput } from "@/components/ui/date-input";
import { inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { familyBusinessIndustryText } from "@/lib/tax-engine/deductions/family-business-industry-era";
import {
  familyBusinessCap,
  appliesMediumOtherEstateLimit,
  appliesFamilyBusinessOfzException,
  appliesFamilyBusinessTaxFraudRule,
  getMediumRevenueThresholdByDate,
  usesPriorYearRevenue,
  hasMediumRevenueWordingGap,
  resolveFamilyBusinessHeirId,
  suggestFBOperatingYears,
  appliesScaleUpRequirement,
  usesTaxActSmeDefinition,
  enterpriseSizeBasis,
} from "@/lib/tax-engine/deductions/family-business";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FbMediumGuardFields } from "./family-business/FbMediumGuardFields";
import { FamilyBusinessHeirSelector } from "./family-business/FamilyBusinessHeirSelector";
import { FbHeirRequirementsSection } from "./family-business/FbHeirRequirementsSection";
import { FbDecedentRequirementsSection } from "./family-business/FbDecedentRequirementsSection";
import { FbIncorporationPeriodNotice } from "./family-business/FbIncorporationNotice";
import { FbAdditionalBusinessesSection } from "./family-business/FbAdditionalBusinessesSection";
import { familyBusinessRequirementNo } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessDecreeName } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { articleModalBasis } from "@/lib/tax-engine/data/inheritance-deduction-article";

// 빈 FamilyBusinessInheritanceInput — ON 토글 시 초기화
const EMPTY_FB: FamilyBusinessInheritanceInput = {
  businessType: "individual",
  operatingYears: 0,
  enterpriseSize: "sme",
  isEligibleIndustry: false,
  decedentCEORequirementMet: false,
  heirIsAdult: false,
  heirTwoYearEngagement: false,
  heirOfficerByFilingDeadline: false,
  heirCEOWithinTwoYears: false,
  unrelatedAssetsAcknowledged: false,
  postManagementAcknowledged: false,
};

/** 폐기 확인에서 보지 않는 키 — 유형·규모 선택과 계산 때 주입하는 값 */
const DISCARD_IGNORED_KEYS: ReadonlySet<string> = new Set([
  "businessType",
  "enterpriseSize",
  "deathDate",
  "decedentType",
  "heirIsStatutory",
] satisfies (keyof FamilyBusinessInheritanceInput)[]);

/** 사용자가 넣은 값이 하나도 없는가 — 칸을 나열하지 않고 키를 돌아 새 칸이 빠지지 않게 한다 */
function isEmptyFb(f: FamilyBusinessInheritanceInput): boolean {
  return Object.entries(f).every(([key, v]) => {
    if (DISCARD_IGNORED_KEYS.has(key) || v === undefined || v === "") return true;
    if (Array.isArray(v)) return v.length === 0;
    // 체크 칸의 false는 빈 값이고, 수동 판정(…Override)의 false는 「미충족」이라고 답한 값이다
    if (v === false) return !key.endsWith("Override");
    return v === EMPTY_FB[key as keyof FamilyBusinessInheritanceInput];
  });
}

/** 신고서 표시 정보 — 짧은 텍스트 입력 (계산 미사용) */
function FbTextField({
  label,
  value,
  onChange,
  mono,
  placeholder,
}: {
  label: string;
  value?: string;
  onChange: (v: string | undefined) => void;
  mono?: boolean;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-caption font-medium text-amber-700 dark:text-amber-300">
        {label}
      </label>
      <input
        type="text"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}
        placeholder={placeholder}
        className={`w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs ${mono ? "font-mono" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      />
    </div>
  );
}

export interface FamilyBusinessEligibilitySectionProps {
  familyBusiness: FamilyBusinessInheritanceInput | undefined;
  onChange: (fb: FamilyBusinessInheritanceInput | undefined) => void;
  /** 상속개시일 — 영위연수 제안·신고기한·18세 useMemo 계산용 */
  deathDate?: string;
  /** 외국에 주소를 둔 상속인이 있음 — 임원 취임 기한인 신고기한 9개월(§67④) */
  foreignAddressHeir?: boolean;
  /** 상속인 목록 — 가업상속인 선택 RadioCardGroup용 */
  heirs?: Heir[];
  /** 재산·주식 카드 전체 — 가업상속인이 받은 몫 미리보기와 추가 가업의 재산 고르기에 쓴다 */
  estateItems?: EstateItem[];
  /** 공제액을 직접 입력했다 — 요건 판정·순차공제를 계산에 쓰지 않으므로 미리보기를 내지 않는다 */
  usesDirectAmount?: boolean;
  /** 비거주자의 사망에는 적용하지 않는다(법 §18의2①) — 미리보기도 같은 판정을 쓴다 */
  decedentType?: "resident" | "non_resident";
  /** 가업상속재산가액 칸에 직접 넣은 금액 (빈칸·0이면 undefined) */
  manualBusinessValue?: number;
}

export function FamilyBusinessEligibilitySection({
  familyBusiness,
  onChange,
  deathDate,
  foreignAddressHeir,
  heirs,
  estateItems,
  manualBusinessValue,
  decedentType,
  usesDirectAmount = false,
}: FamilyBusinessEligibilitySectionProps) {
  const filingMonths = inheritanceFilingMonths({ decedentType, foreignAddressHeir });
  const isActive = familyBusiness !== undefined;
  const articles = inheritanceDeductionArticles(deathDate);
  const fraudArticle = articles.familyFraud.replace(/1호$/, "");
  const [discardOpen, setDiscardOpen] = useState(false);

  // 영위연수 제안값 (useMemo — store 미러링 없음, 제안만)
  const suggestedYears = useMemo(() => {
    if (!familyBusiness?.openingDate || !deathDate) return null;
    try {
      return suggestFBOperatingYears(familyBusiness.openingDate, deathDate);
    } catch {
      return null;
    }
  }, [familyBusiness, deathDate]);

  // 선택된 Heir의 birthDate (섹션④에 전달)
  // H-3 fix: heirId=undefined 시 자연인 1명이면 resolveFamilyBusinessHeirId로 fallback (UI display fallback 3중 패턴)
  const selectedHeirBirthDate = useMemo(() => {
    if (!heirs) return undefined;
    const resolvedHeirId = resolveFamilyBusinessHeirId(heirs, familyBusiness?.heirId);
    if (!resolvedHeirId) return undefined;
    return heirs.find((h) => h.id === resolvedHeirId)?.birthDate;
  }, [familyBusiness, heirs]);

  // 요건·기업별 판정·가업상속인이 받은 몫 — 엔진과 같은 함수.
  //   ⚠️ 원본 폼값이 아니라 `resolveFamilyBusinessRequirements`로 날짜에서 도출한 값을 판정한다
  //      (상속인 요건 4종 boolean은 UI가 쓰지 않는다).
  const { values, evalResult, judged, excludedKeys, mainReplaced, shareReasons, previewEligible } = useMemo(
    () =>
      familyBusinessPreview({
        fb: familyBusiness,
        estateItems: estateItems ?? [],
        heirs,
        deathDate,
        manualMain: manualBusinessValue,
        decedentType,
        foreignAddressHeir,
      }),
    [familyBusiness, estateItems, heirs, deathDate, manualBusinessValue, decedentType, foreignAddressHeir],
  );
  /** 추가 가업의 규모·매출이 비어 있으면 계산이 막힌다(⑧과 같은 함수) — 순차공제 미리보기를 내지 않는다 */
  const additionalSizeMissing =
    additionalBusinessSizeIssues({ familyBusiness }, estateItems ?? [], deathDate).length > 0;

  // 한도 미리보기 (엔진 단일 소스) — 한도는 «상속개시일 시기별»이다
  // (2018~2022는 200/300/500억, 2014~2017은 구간 경계까지 다르다).
  const capPreview = useMemo(
    () =>
      familyBusiness
        ? familyBusinessCap(familyBusiness.operatingYears, deathDate)
        : null,
    [familyBusiness, deathDate],
  );

  const handleToggleOn = () => onChange({ ...EMPTY_FB });
  const handleToggleOff = () => {
    if (!familyBusiness || isEmptyFb(familyBusiness)) {
      onChange(undefined);
      return;
    }
    setDiscardOpen(true);
  };

  const update = (patch: Partial<FamilyBusinessInheritanceInput>) => {
    if (!familyBusiness) return;
    onChange({ ...familyBusiness, ...patch });
  };

  const isCorporate = familyBusiness?.businessType === "corporate";
  const isMedium = familyBusiness?.enterpriseSize === "medium";
  /** 가업 중 하나라도 중견기업 — 200% 직접 입력 칸·안내 */
  const anyMedium = isMedium || !!familyBusiness?.additionalFamilyBusinesses?.some((b) => b.enterpriseSize === "medium");
  const share = familyBusinessShareThresholds(deathDate);
  const industry = familyBusinessIndustryText(deathDate);
  // 중견 매출 칸 — 2016.12.31.까지는 직전 사업연도(별도 칸), 그 뒤는 3개년 평균. 엔진·⑧·⑫와 같은 술어
  const priorYear = usesPriorYearRevenue(deathDate);
  const revenueField = priorYear ? "priorYearRevenue" : "averageRevenue3Y";
  // 공시대상기업집단은 조특령 §2①3호에 2020.12.29. 들어가 2021.1.1. 이후 과세연도부터라, 직전 연도가 그 전일 수 있는 상속(결산월에 따라 2022년까지)에는 적지 않는다
  const smeIndependence = !deathDate || deathDate >= "2023-01-01" ? "공시대상기업집단에 속하지 않는 등 " : "";
  const smeBasis = usesTaxActSmeDefinition(deathDate) ? "상증령 §15①·조특령 §2①" : "상증령 §15①2·3호";
  const smeAssetHint = `직전 사업연도 말 자산총액입니다. 5천억원 미만이고, 매출액이 업종별 중소기업 기준(「중소기업기본법 시행령」 별표 1) 이내이며, ${smeIndependence}독립성 요건도 갖춰야 합니다 (${smeBasis}).`;
  const revenueLimit = thresholdLabel(getMediumRevenueThresholdByDate(deathDate));

  return (
    <div className="space-y-3">
      <ToggleCard
        lawLinks="상증법"
        tone="amber"
        title={`가업상속공제 요건 입력 (${shortArticle(articles.familyBusiness)} + 상증령 §15)`}
        description={
          isActive
            ? "활성화됨 — 아래 요건을 정확히 체크해야 공제가 적용됩니다."
            : "체크하면 자격 요건을 정확히 평가합니다. 미체크 시 가업재산가액·영위연수 수동 입력값을 그대로 한도까지 공제(요건 미입력 방식)."
        }
        checked={isActive}
        onCheckedChange={(v) => (v ? handleToggleOn() : handleToggleOff())}
      />

      <div className="flex flex-wrap gap-1.5 px-1">
        <LawArticleModal legalBasis={articles.familyBusiness} label={`${shortArticle(articles.familyBusiness)} 가업상속공제`} />
        <LawArticleModal legalBasis="상증령 §15" label="상증령 §15 요건" />
      </div>

      {familyBusiness && (
        <div className="rounded-md border border-amber-200 bg-amber-50/30 dark:bg-amber-950/10 dark:border-amber-800 p-3 space-y-4">

          {/* ── 신고서 표시 정보 (별지 제1호서식 가·다·라 식별정보, 계산 미사용) ── */}
          <div data-testid="fb-besshi-only-fields" className="space-y-2 rounded border border-amber-200 bg-amber-100/40 dark:bg-amber-900/20 p-2">
            <p className="text-caption font-semibold text-amber-800 dark:text-amber-200">
              별지 제1호서식 표시 정보 (선택 — 계산에는 사용되지 않음)
            </p>
            {/* 가. 가업현황 */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FbTextField label="사업자등록번호" mono value={familyBusiness.businessRegistrationNumber} onChange={(v) => update({ businessRegistrationNumber: v })} />
              <FbTextField label="업종" value={familyBusiness.industryName} onChange={(v) => update({ industryName: v })} />
              <FbTextField label="대표자 성명" value={familyBusiness.representativeName} onChange={(v) => update({ representativeName: v })} />
              <FbTextField label="대표자 주민등록번호" mono value={familyBusiness.representativeResidentNumber} onChange={(v) => update({ representativeResidentNumber: v })} />
            </div>
            {/* 다. 피상속인 */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FbTextField label="대표이사 재직기간" placeholder="재직 연수" value={familyBusiness.decedentCeoTenure} onChange={(v) => update({ decedentCeoTenure: v })} />
              <FbTextField label="특수관계인포함 지분율" placeholder="지분율" value={familyBusiness.decedentShareRatio} onChange={(v) => update({ decedentShareRatio: v })} />
            </div>
            {/* 라. 가업상속인 */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FbTextField label="가업종사기간" value={familyBusiness.heirEngagementPeriod} onChange={(v) => update({ heirEngagementPeriod: v })} />
            </div>
          </div>

          {/* ── 섹션① 가업 기본 (amber) ── */}
          <div className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-3">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">1</span>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">가업 기본 정보</p>
            </div>

            {/* 사업 유형 */}
            <RadioCardGroup<"individual" | "corporate">
              name="fb-business-type"
              layout="inline"
              tone="amber"
              value={familyBusiness.businessType}
              options={[
                { value: "individual", label: "개인사업 (소득세법)", description: "지분 요건 미적용" },
                { value: "corporate", label: "법인 (법인세법)", description: `지분 ${share.unlisted}%·상장 ${share.listed}% 요건 적용` },
              ]}
              // 법인은 재직구간으로 판정한다 — 개인사업에서 켠 대표자 토글이 남아 충족으로 굳지 않게 끈다
              onChange={(v) => update({ businessType: v, ...(v === "corporate" ? { decedentCEORequirementMet: false } : {}) })}
            />

            {isCorporate && <FbIncorporationPeriodNotice deathDate={deathDate} />}

            {/* 개업연월일 — 영위연수 제안값·대표자 재직 50% 판정에 쓴다 (별지 제1호서식에도 적는다) */}
            <div className="space-y-1" data-testid="fb-opening-date">
              <label className="block text-caption font-semibold text-amber-700 dark:text-amber-300">개업연월일</label>
              <DateInput value={familyBusiness.openingDate ?? ""} onChange={(v) => update({ openingDate: v || undefined })} />
              <p className="text-micro text-amber-700 dark:text-amber-300">
                영위연수 제안값과 법인의 대표자 재직 50% 판정에서 영위기간 시작일로 씁니다. 별지 제1호서식에도 적습니다.
              </p>
            </div>

            {/* 영위 연수 + 제안 */}
            <div className="space-y-1.5">
              <p className="text-caption font-semibold text-amber-700 dark:text-amber-300">가업 영위 연수</p>
              <DecimalInput
                value={familyBusiness.operatingYears > 0 ? String(familyBusiness.operatingYears) : ""}
                onChange={(v) => {
                  if (!v.includes(".")) update({ operatingYears: parseDecimal(v) ?? 0 }); // 만 연수만 — 소수는 받지 않는다
                }}
                placeholder="영위 연수 입력 (년)"
              />
              {/* 영위연수 제안 (자동 덮어쓰기 금지 — 버튼 클릭으로만 채움) */}
              {suggestedYears !== null && familyBusiness.operatingYears === 0 && (
                <div className="rounded bg-amber-100/60 dark:bg-amber-900/30 border border-amber-200 px-2 py-1.5 text-caption text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    개업일~상속개시일 기준 제안값: <strong>{suggestedYears}년</strong>
                    <span className="ml-1 opacity-70">(확인 후 적용 — 자동 덮어쓰기 아님)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => update({ operatingYears: suggestedYears })}
                    className="shrink-0 px-2 py-0.5 text-micro rounded border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-800"
                  >
                    적용
                  </button>
                </div>
              )}
              {capPreview !== null && (
                <div className="rounded bg-amber-100/60 dark:bg-amber-900/30 border border-amber-200 px-2 py-1.5 text-caption text-amber-800 dark:text-amber-200">
                  {/* 호 번호를 UI가 재현하지 않는다 — 구간 경계가 시기별로 다르다
                      (2014~2017은 10~15·15~20·20+). 같은 금액이 다른 호에 대응하므로
                      금액으로 호를 역산하면 틀린다. 엔진이 준 한도와 입력 연수만 적는다. */}
                  {capPreview === 0
                    ? "⚠️ 10년 미만 — 공제 자격 미충족"
                    : `✓ 영위 ${familyBusiness?.operatingYears ?? "—"}년 — 한도 ${(capPreview / 100_000_000).toLocaleString("ko-KR")}억`}
                </div>
              )}
            </div>

            {/* 기업 규모 */}
            <div className="space-y-1.5">
              <p className="text-caption font-semibold text-amber-700 dark:text-amber-300">
                기업 규모 ({enterpriseSizeBasis(deathDate, familyBusiness.enterpriseSize)})
              </p>
              <RadioCardGroup<"sme" | "medium">
                name="fb-enterprise-size"
                layout="inline"
                tone="amber"
                value={familyBusiness.enterpriseSize}
                options={[
                  { value: "sme", label: "중소기업", description: "자산총액 5천억원 미만 · 매출 규모·독립성 요건" },
                  { value: "medium", label: "중견기업", description: `${priorYear ? "직전 사업연도" : "평균"} 매출 ${revenueLimit}원 미만${appliesMediumOtherEstateLimit(deathDate) ? " · 200% 한도 적용" : ""}` },
                ]}
                onChange={(v) => update({ enterpriseSize: v })}
              />
              {familyBusiness.enterpriseSize === "sme" ? (
                <CurrencyInput
                  label="자산총액 (원)"
                  value={familyBusiness.totalAssets != null ? String(familyBusiness.totalAssets) : ""}
                  onChange={(v) => update({ totalAssets: parseAmount(v) || undefined })}
                  hint={smeAssetHint}
                />
              ) : (
                <CurrencyInput
                  key={revenueField}
                  label={priorYear ? "직전 사업연도 매출액 (원)" : "직전 3개 과세기간 평균 매출액 (원)"}
                  value={familyBusiness[revenueField] != null ? String(familyBusiness[revenueField]) : ""}
                  onChange={(v) => update({ [revenueField]: parseAmount(v) || undefined })}
                  hint={
                    priorYear
                      ? `직전 사업연도 매출액입니다. ${revenueLimit}원 미만이고, 상호출자제한기업집단에 속하지 않아야 합니다 (${PRIOR_YEAR_REVENUE_BASIS}).`
                      : hasMediumRevenueWordingGap(deathDate)
                        ? `직전 3개 사업연도 평균 매출액입니다. ${revenueLimit}원 미만이어야 합니다 (${averageRevenueBasis(deathDate)}). 2017.2.6.까지의 상속은 당시 영 문언이 달라 확인 필요.`
                        : `직전 3개 사업연도 평균 매출액입니다. ${revenueLimit}원 미만이고, 상호출자제한기업집단에 속하지 않는 등 독립성 요건도 갖춰야 합니다 (상증령 §15②2·3호). 독립성은 자동으로 확인하지 않습니다.`
                  }
                />
              )}
              {/* 당시 영 §15②는 조특령 §2②(규모 확대 유예)만 뺀다 — §2⑤(기준 개정 유예)는 남는다 */}
              {usesTaxActSmeDefinition(deathDate) && (
                <CollapsibleHintCard tone="sky" summary="중소기업기준이 개정된 경우의 유예 (조특령 §2⑤)">
                  <p>
                    「중소기업기본법 시행령」 §3①2호·별표 1·별표 2의 개정으로 중소기업에 해당하지 않게 된 때에는, 그 사유가
                    발생한 날이 속하는 과세연도와 그 다음 3개 과세연도까지 중소기업으로 봅니다. 새로 해당하게 된 때에는 그
                    과세연도부터 중소기업입니다. 해당하면 「중소기업」을 고르세요.
                  </p>
                  <p className="mt-1">
                    규모 확대에 따른 유예(조특령 §2②)는 적용하지 않습니다(상증령 §15②). 자산총액 5천억원 기준에는 §2⑤가
                    미치지 않는 것으로 읽히며, 가업상속에 §2⑤를 직접 다룬 해석례는 찾지 못했습니다(확인 필요).
                  </p>
                </CollapsibleHintCard>
              )}
            </div>

            {/* 2016년 상속의 중견기업 — 「규모의 확대 등」 확인 (상증법 §18②1) */}
            {isMedium && appliesScaleUpRequirement(deathDate) && (
              <ToggleCard
                tone="sky"
                title={`규모의 확대 등으로 중소기업에 해당하지 아니하게 된 기업 (${articles.familyBusiness})`}
                description="2016년 상속의 중견기업에만 있는 요건입니다. 조특령 §2① 단서(자산총액 5천억원 이상)에 해당하거나 같은 항 1호의 중소기업기준을 넘은 기업입니다(재산세과-128). 끄면 이 가업의 공제는 0원입니다."
                checked={familyBusiness.scaleUpFromSmeConfirmed ?? false}
                onCheckedChange={(v) => update({ scaleUpFromSmeConfirmed: v || undefined })}
              />
            )}

            {/* 업종 요건 — 상속개시일 시기별 문구 */}
            <ToggleCard
              lawLinks={industry.lawLinks}
              tone="sky"
              title={industry.title}
              description={industry.description}
              checked={familyBusiness.isEligibleIndustry}
              onCheckedChange={(v) => update({ isEligibleIndustry: v })}
            />
          </div>

          {/* ── 섹션② 피상속인 요건 (amber) ── */}
          {isCorporate && deathDate ? (
            <FbDecedentRequirementsSection
              familyBusiness={familyBusiness}
              deathDate={deathDate}
              onChange={update}
            />
          ) : isCorporate ? (
            <div className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-caption text-amber-700 dark:text-amber-300">
              상속개시일을 입력하면 피상속인 요건 자동판정이 활성화됩니다.
            </div>
          ) : (
            /* 개인사업 — 지분 요건 없음, 대표이사 요건만 레거시 토글 */
            <div className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">2</span>
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">피상속인 요건 ({familyBusinessDecreeName(deathDate)} {usesPre2016FamilyBusinessNumbering(deathDate) ? "§15④1호" : "§15③1호"})</p>
              </div>
              <ToggleCard
                lawLinks={usesPre2016FamilyBusinessNumbering(deathDate) ? undefined : "상증법"}
                tone="amber"
                size="sm"
                title={`대표자 재직 요건 충족 (${familyBusinessRequirementCitation("ceo", deathDate)})`}
                description="피상속인의 재직기간 기준 — 영위기간의 50% 이상 / 10년 이상(상속인이 승계해 상속개시일까지 계속 재직) / 상속개시일 전 10년 중 5년 이상, 이 중 하나"
                checked={familyBusiness.decedentCEORequirementMet}
                onCheckedChange={(v) => update({ decedentCEORequirementMet: v })}
              />
            </div>
          )}

          {/* ── 섹션③ 가업상속인 지정 (sky) ── */}
          <div className="rounded-md border border-sky-200 bg-sky-50/60 dark:bg-sky-950/20 dark:border-sky-800 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-200 text-micro font-bold text-sky-800 select-none">3</span>
              <p className="text-xs font-semibold text-sky-700 dark:text-sky-200">가업상속인 지정 ({familyBusinessRequirementNo("heir", deathDate)})</p>
            </div>
            {heirs && heirs.length > 0 && deathDate ? (
              <FamilyBusinessHeirSelector
                heirs={heirs}
                familyBusiness={familyBusiness}
                deathDate={deathDate}
                onChange={update}
              />
            ) : (
              <p className="text-caption text-sky-700 dark:text-sky-400">
                상속인을 먼저 등록하면 가업상속인을 선택할 수 있습니다.
              </p>
            )}
          </div>

          {/* ── 섹션④ 상속인 요건 — FbHeirRequirementsSection (sky) ── */}
          {deathDate ? (
            <FbHeirRequirementsSection
              familyBusiness={familyBusiness}
              heirBirthDate={selectedHeirBirthDate}
              deathDate={deathDate}
              filingMonths={filingMonths}
              onChange={update}
            />
          ) : (
            <div className="rounded-md border border-sky-200 bg-sky-50/60 dark:bg-sky-950/20 p-3 text-caption text-sky-700 dark:text-sky-300">
              상속개시일을 입력하면 상속인 요건 자동판정이 활성화됩니다.
            </div>
          )}

          {/* ── 섹션⑤ 안내·동의 (amber) ── */}

          {/* 200% 가드 (중견기업 한정) */}
          {anyMedium && appliesMediumOtherEstateLimit(deathDate) && <FbMediumGuardFields familyBusiness={familyBusiness} deathDate={deathDate} onChange={update} />}

          {/* 사업무관자산 안내 (sky tone) — 설명은 접기, 자기확인 토글은 항상 노출 */}
          <div className="space-y-2">
            <CollapsibleHintCard tone="sky" summary="사업무관자산 차감 안내 (§15⑤2호)">
              <p className="text-sky-700 dark:text-sky-300">
                「가업 법인 주식」은 주식가액에 사업무관자산을 뺀 자산 비율을 곱한 금액만 가업상속재산에 들어갑니다(§15⑤2호).
                주식 카드의 평가액은 빼기 전 금액으로 넣고, 그 카드의 「법인 총자산」과 사업무관자산을 입력하면 여기서 뺍니다.
                평가액을 줄여 넣으면 상속재산까지 줄어듭니다.
              </p>
            </CollapsibleHintCard>
            <ToggleCard
              lawLinks="상증법"
              tone="sky"
              size="sm"
              title="사업무관자산을 확인했습니다"
              description="입력 확인용 표시입니다. 계산에는 반영하지 않습니다."
              checked={familyBusiness.unrelatedAssetsAcknowledged}
              onCheckedChange={(v) => update({ unrelatedAssetsAcknowledged: v })}
            />
          </div>

          {/* 사후관리 안내 (amber tone) — 설명은 접기, 인지·동의 토글은 항상 노출 */}
          <div className="space-y-2">
            <CollapsibleHintCard tone="amber" summary="사후관리 의무 안내 (§18의2⑤)">
              <p className="text-amber-700 dark:text-amber-300">
                가업상속공제 수혜 후 5년(기존 7년) 이내 폐업·지분 처분·가업 무관 업종 전환 시 공제액 전부 또는 일부를 과세가액에 산입해 상속세를 다시 계산합니다.
              </p>
            </CollapsibleHintCard>
            <ToggleCard
              lawLinks="상증법"
              tone="amber"
              size="sm"
              title="5년 사후관리 의무 인지·동의"
              description="입력 확인용 표시입니다. 계산에는 반영하지 않습니다."
              checked={familyBusiness.postManagementAcknowledged}
              onCheckedChange={(v) => update({ postManagementAcknowledged: v })}
            />
          </div>

          {/* 기회발전특구 특례 (상증령 §15㉕ — emerald tone). 2024.2.29. 전 상속에는 면제 규정이 없어 칸을 숨긴다 */}
          {appliesFamilyBusinessOfzException(deathDate) && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                기회발전특구 특례 (상증령 §15㉕)
                {(familyBusiness.additionalFamilyBusinesses?.length ?? 0) > 0 && " — 주 가업"}
              </p>
              <p className="text-caption text-muted-foreground">
                두 요건 모두 충족 시 신고기한 후 2년 내 대표이사 취임(라목) 요건 면제
              </p>
              <ToggleCard
                lawLinks="상증령"
                tone="emerald"
                size="sm"
                title="본사 기회발전특구 소재·이전 (§15㉕1호)"
                description="조특법 §99의4①1호 가목 1)~5) 외 기회발전특구로 이전 또는 본사 소재"
                checked={familyBusiness.isInOpportunityDevelopmentZone ?? false}
                onCheckedChange={(v) => update({ isInOpportunityDevelopmentZone: v ? true : undefined })}
              />
              <ToggleCard
                lawLinks="상증령"
                tone="emerald"
                size="sm"
                title="특구 상시근무인원 50% 이상 (§15㉕2호)"
                description="기회발전특구 사업장 상시근무인원 연평균이 전체 연평균의 100분의 50 이상"
                checked={familyBusiness.ofzWorkforceRatio50PlusMet ?? false}
                onCheckedChange={(v) => update({ ofzWorkforceRatio50PlusMet: v ? true : undefined })}
              />
            </div>
          )}

          {/* 조세포탈 (rose tone). 2020.1.1. 전 상속에는 배제 규정이 없어 칸을 숨긴다 */}
          {appliesFamilyBusinessTaxFraudRule(deathDate) && (
            <ToggleCard
              lawRefs={[{ label: shortArticle(fraudArticle), legalBasis: articleModalBasis(fraudArticle) }, { label: "§15⑲", legalBasis: "상속세및증여세법 시행령 §15⑲" }, { label: "§3①", legalBasis: "조세범처벌법 §3①" }, { label: "§39①", legalBasis: "외부감사법 §39①" }]}
              tone="rose"
              size="sm"
              title={`조세포탈·회계부정 형 확정 (${shortArticle(articles.familyFraud)}) — 공제 배제`}
              description="§15⑲1호 조세범처벌법 §3① 벌금 / 2호 외부감사법 §39①(자산 5% 이상). 상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내의 행위만. 2020.1.1. 이후 상속개시분의 2020.1.1. 이후 행위부터."
              checked={familyBusiness.hasTaxFraudConviction ?? false}
              onCheckedChange={(v) => update({ hasTaxFraudConviction: v ? true : undefined })}
            />
          )}

          {/* 실시간 자격 미리보기 */}
          {usesDirectAmount && (
            <p className="text-caption text-muted-foreground" data-testid="fb-direct-amount-note">
              공제액을 직접 입력해 요건 판정과 순차공제는 계산에 쓰지 않습니다.
            </p>
          )}
          {evalResult && !usesDirectAmount && (
            previewEligible && mainReplaced ? (
              <div
                className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-2 space-y-1"
                data-testid="fb-main-excluded-note"
              >
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                  주 가업은 공제에서 빠지고 추가 가업에만 적용됩니다
                </p>
                {evalResult.reasons.map((r) => (
                  <p key={r} className="text-micro text-amber-800 dark:text-amber-300">
                    {familyBusinessReasonLabel(r, { deathDate, isMedium })}
                  </p>
                ))}
              </div>
            ) : previewEligible ? (
              <div className="rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 p-2">
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  ✓ 입력한 요건 충족 — 가업상속공제 적용 가능
                  {capPreview !== null && capPreview > 0 && (
                    <span className="ml-1 font-normal">
                      (한도 {(capPreview / 100_000_000).toLocaleString("ko-KR")}억)
                    </span>
                  )}
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-caption text-emerald-800 dark:text-emerald-200">
                  {anyMedium && appliesMediumOtherEstateLimit(deathDate) && <li>중견기업 200% 한도는 결과에서 판정합니다.</li>}
                  <li>
                    이 가업에서 이미 가업상속이 이루어진 뒤 그 당시 최대주주등이던 분(가업을 상속받은 사람 제외)이 사망한 경우에는
                    적용하지 않습니다({familyBusinessDecreeName(deathDate)} §15③ {usesPre2016FamilyBusinessNumbering(deathDate) ? "단서" : "후단"}). 이 화면은 이를 확인하지 않습니다.
                  </li>
                  {!isCorporate && <li>비사업용 토지는 가업상속 재산가액에서 제외합니다(§15⑤1호 · 2025.2.28. 이후 상속).</li>}
                </ul>
              </div>
            ) : (
              <div className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 p-2 space-y-1">
                <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                  ✗ 자격 미충족
                </p>
                <ul className="space-y-0.5 text-micro text-rose-700 dark:text-rose-300 list-disc pl-4">
                  {[...evalResult.reasons, ...shareReasons].map((r) => (
                    <li key={r}>{familyBusinessReasonLabel(r, { deathDate, isMedium })}</li>
                  ))}
                </ul>
              </div>
            )
          )}

          {/* 복수가업 순차공제 (상증령 §15④ · 상증칙 §5 — PR-4) */}
          <FbAdditionalBusinessesSection
            value={familyBusiness.additionalFamilyBusinesses}
            onChange={(v) => update({ additionalFamilyBusinesses: v })}
            mainOperatingYears={familyBusiness.operatingYears}
            mainValue={values?.main ?? manualBusinessValue ?? 0}
            linkedValues={values?.additional}
            assets={(estateItems ?? []).filter((e) => e.familyBusinessCategory !== undefined)}
            allowTyped={manualBusinessValue !== undefined}
            deathDate={deathDate}
            eligible={evalResult ? previewEligible : undefined}
            judged={judged}
            excludedKeys={excludedKeys}
            sizeMissing={additionalSizeMissing}
            hidePreview={usesDirectAmount}
            spouseFulfills={familyBusiness.spouseFulfillsRequirements === true}
            decedentEarlyDeath={familyBusiness.decedentEarlyDeath === true}
          />
        </div>
      )}

      {/* Dialog 데이터 폐기 확인 (feedback_dialog_data_discard_confirm) */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>가업상속공제 요건 입력을 끄시겠습니까?</DialogTitle>
            <DialogDescription>
              입력한 요건 데이터가 모두 삭제되고 「요건 미입력 방식」으로 전환됩니다.
              가업재산가액·영위연수 수동 입력값을 그대로 한도까지 공제합니다.
              이 동작은 되돌릴 수 없습니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDiscardOpen(false)}
              className="px-3 py-1.5 text-sm rounded border border-border bg-background hover:bg-muted"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(undefined);
                setDiscardOpen(false);
              }}
              className="px-3 py-1.5 text-sm rounded bg-rose-600 text-white hover:bg-rose-700"
            >
              삭제하고 끄기
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
