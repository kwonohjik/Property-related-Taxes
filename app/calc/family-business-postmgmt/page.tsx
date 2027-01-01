"use client";

/**
 * 가업상속공제 사후관리 추징 시뮬레이터 (PR-2b)
 *
 * 법령: 상증법 §18의2⑤⑧⑨⑩ + 상증령 §15⑧⑨⑩⑪⑮⑯⑰⑱⑲⑳㉕ (korean-law MCP 검증 2026-12-28)
 *
 * 영농 사후관리(/calc/inheritance-postmgmt)와 병렬 — 순수 엔진을 클라이언트에서 직접 호출(API 불필요).
 * 상속개시일부터 5년 이내 위반 시 추징·이자상당액·수정신고 기한을 시뮬레이션.
 */

import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { familyBusinessReportArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { foreignAddressHeirCondition } from "@/lib/calc/inheritance-gift-filing-deadline";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { Button } from "@/components/ui/button";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business";
import { NATIONAL_TAX_DEADLINE_SPECIAL_5 } from "@/lib/tax-engine/legal-codes/common";
import { INH } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { CURRENT_SURCHARGE_RATE } from "@/lib/tax-engine/data/installment-surcharge-rates";
import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import {
  FB_CURRENT_LAW_FROM,
  JUSTIFIABLE_REASON_PROVISO,
  OFZ_POSTMGMT_FROM,
  familyBusinessPostMgmtInputError,
  type FamilyBusinessPostMgmtDraft,
} from "@/lib/tax-engine/credits/family-business-postmgmt-input";
import type { FamilyBusinessViolationType } from "@/lib/tax-engine/credits/family-business-postmanagement";
import type {
  CessationSubType,
  FamilyBusinessPostMgmtResult,
  JustifiableReasonCode,
  ViolationEvent,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Pre2023AssessmentStatus } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";
import { useInputBoundResult } from "@/lib/hooks/use-input-bound-result";
import { deathDateBelowTaxFloor } from "@/lib/calc/inheritance-required-inputs";
import { PRE_2016_POSTMGMT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { familyBusinessAmendedEra } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_AMENDED_POSTMGMT_MESSAGE } from "@/lib/calc/inheritance-required-inputs";
import { FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_NOTICE } from "@/lib/calc/inheritance-required-inputs";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { OriginalReturnFields } from "@/components/calc/inheritance/postmgmt/OriginalReturnFields";
import { FamilyBusinessDisposalFields } from "@/components/calc/inheritance/postmgmt/FamilyBusinessDisposalFields";
import { BesshiBuppyo7Calculator } from "@/components/calc/inheritance/besshi-buppyo-7";
import { BesshiBuppyo6Section } from "@/components/calc/inheritance/besshi-buppyo-6";
import { buildBesshi6FromFamilyBusiness } from "@/lib/calc/besshi-buppyo-6-data";
import { FamilyBusinessResultSection } from "@/components/calc/inheritance/postmgmt/FamilyBusinessResultSection";
import {
  FamilyBusinessUnitPriorInputs,
  FamilyBusinessUnitTotalFields,
  FamilyBusinessUnitsSummary,
  ViolationBusinessPicker,
  type PostMgmtUnitForm,
} from "@/components/calc/inheritance/postmgmt/FamilyBusinessUnitsFields";
import { familyBusinessUnitsFromParams } from "@/lib/calc/family-business-postmgmt-units";
import { ExcludedPeriodFields } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import { toExcludedPeriods } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import type { ExcludedPeriodRow } from "@/components/calc/inheritance/postmgmt/ExcludedPeriodFields";
import { buildOriginalReturn } from "@/lib/calc/postmgmt-original-return";
import { originalReturnFormFromParams } from "@/lib/calc/postmgmt-original-return";

const FB_CAP_30Y = 60_000_000_000; // §18의2① 최대 600억

// 인쇄 — 고르지 않은 라디오 카드와 꺼진 토글은 뺀다(공용 컴포넌트는 고치지 않는다)
const PRINT_CHOSEN_ONLY =
  "print:[&_[data-slot=radio-card-group]:has([data-checked])>label:not([data-checked])]:hidden print:[&_[data-slot=toggle-card]:not([data-checked])]:hidden";

const VIOLATION_TYPE_OPTIONS: Array<{ value: FamilyBusinessViolationType; label: string; description: string }> = [
  { value: "asset_disposal", label: "가업용 자산 40%↑ 처분", description: "§18의2⑤1호 (처분비율 추가 곱)" },
  { value: "business_cessation", label: "가업 미종사", description: "§18의2⑤2호 (대표이사 미종사·업종변경·휴폐업)" },
  { value: "share_decrease", label: "지분 감소", description: "§18의2⑤3호" },
  { value: "employment_drop", label: "고용 미달 (정규직&총급여)", description: "§18의2⑤4호 (각 목 모두 90% 미달)" },
  {
    value: "fraud_conviction",
    label: "조세포탈·회계부정 형 확정",
    description: "§18의2⑧2호 · 가업의 경영과 관련한 행위로 상속인에게 징역형 또는 벌금형이 확정된 경우",
  },
];

const CESSATION_SUBTYPE_OPTIONS: Array<{ value: CessationSubType; label: string; description: string }> = [
  { value: "ceo_not_serving", label: "대표이사 미종사", description: "§15⑪1호 (기회발전특구 특례 면제 대상)" },
  { value: "industry_change", label: "주된 업종 변경", description: "§15⑪2호 (기회발전특구 특례 면제 대상)" },
  { value: "business_pause", label: "1년↑ 휴업·폐업", description: "§15⑪3호 (기회발전특구 특례 면제 대상 아님)" },
];

/**
 * §15⑧의 정당한 사유는 **호마다 대상 위반 유형이 다르다** — 1호는 법 §18의2⑤1호(자산처분),
 * 2호는 ⑤2호(가업 미종사), 3호는 ⑤3호(지분 감소)에만 적용된다. **⑤4호(고용 미달)에는
 * 정당한 사유 규정이 아예 없다**(상증령 §15⑧ 1~3호가 전부 — 2026-02-27 시행본 확인).
 * 물납(`payment_in_kind`)은 §15⑧이 아니라 법 §18의2⑤3호 단서다 — 지분 감소에만 적용된다.
 *
 * 🔴 엔진은 이 대응을 대조하지 않는다 — `family-business-postmgmt-orchestrator.ts`의 위반
 * 루프는 `justifiableReasons`에 항목이 있으면 위반 유형을 보지 않고 `exempted: true`로 넘긴다.
 * 즉 **UI가 유일한 게이트**다. 호가 어긋난 사유를 고를 수 있으면 추징세액이 전액 0으로 떨어진다.
 */
const JUSTIFIABLE_REASON_OPTIONS: Array<{
  value: JustifiableReasonCode;
  label: string;
  /** 이 사유가 정당한 사유로 인정되는 위반 유형 (§15⑧ 각 호가 지정하는 법 §18의2⑤ 각 호) */
  forViolation: FamilyBusinessViolationType;
}> = [
  // §15⑧ 1호 (법 §18의2⑤1호 = 자산처분 예외)
  { value: "expropriation", label: "1호가. 수용·협의매수·양도·시설개체·사업장이전 (대체취득)", forViolation: "asset_disposal" },
  { value: "state_donation_asset", label: "1호나. 국가·지자체 증여", forViolation: "asset_disposal" },
  { value: "heir_death", label: "1호다. 가업상속인 사망", forViolation: "asset_disposal" },
  { value: "reorganization", label: "1호라. 합병·분할·통합·법인전환", forViolation: "asset_disposal" },
  { value: "useful_life", label: "1호마. 내용연수 도래", forViolation: "asset_disposal" },
  { value: "industry_change_replace", label: "1호바. 업종변경 대체취득", forViolation: "asset_disposal" },
  { value: "rnd_use", label: "1호사. 처분금액 R&D 사용", forViolation: "asset_disposal" },
  // §15⑧ 2호 (법 §18의2⑤2호 = 가업 미종사 예외)
  { value: "heir_death_cessation", label: "2호가. 가업상속인 사망", forViolation: "business_cessation" },
  { value: "state_donation_cessation", label: "2호나. 국가·지자체 증여", forViolation: "business_cessation" },
  { value: "military_illness", label: "2호다. 병역·질병 부득이", forViolation: "business_cessation" },
  // §15⑧ 3호 (법 §18의2⑤3호 = 지분 감소 예외)
  { value: "reorg_share_transfer", label: "3호가. 조직변경 주식 처분", forViolation: "share_decrease" },
  { value: "third_party_dilution", label: "3호나. 특수관계 외 유상증자 희석", forViolation: "share_decrease" },
  { value: "heir_death_succession", label: "3호다. 상속인 사망(승계 종사)", forViolation: "share_decrease" },
  { value: "state_donation_share", label: "3호라. 국가·지자체 증여", forViolation: "share_decrease" },
  { value: "listing_dilution", label: "3호마. 상장요건 충족 감자", forViolation: "share_decrease" },
  { value: "uniform_capital_decrease", label: "3호바. 무상 균등 감자", forViolation: "share_decrease" },
  { value: "court_decision", label: "3호사. 법원결정 무상감자·출자전환", forViolation: "share_decrease" },
  // 법 §18의2⑤3호 단서
  { value: "payment_in_kind", label: `${INH.FAMILY_BUSINESS_SHARE_PIK_EXCLUSION} 단서. 상속받은 주식등 물납`, forViolation: "share_decrease" },
];

/**
 * 「위반별 상세」 면제 열 — 엔진의 사유 코드를 화면 문구로 바꾼다(내부 영문 코드 노출 금지 · RO2612 r2-aux-results-07).
 * 40% 미만·합산·행위 기간 밖은 면제가 아니라 그 행에 부과액이 없는 것이라 「면제 (…)」로 감싸지 않는다.
 */
function exemptionText(code: JustifiableReasonCode | undefined, periodEnd?: string): string {
  if (code === "below_disposal_threshold") return "추징 없음 (정당한 사유 없는 처분 누계가 40% 미만, §18의2⑤1호)";
  if (code === "merged_into_threshold_disposal") return "40% 도달 처분에 합산";
  if (code === "fraud_act_outside_window") return "추징 없음 (행위 기간 밖, 상속개시일 전 10년부터 후 5년까지 · §18의2⑧)";
  if (code === "fraud_act_before_2020") return "추징 없음 (2020.1.1. 전 행위는 적용 대상 아님 · 법률 제16846호 부칙 §4)";
  if (code === "outside_five_year_period") {
    return periodEnd
      ? `면제 (사후관리기간 경과 · 만료일 ${periodEnd} · 상증법 §18의2⑤)`
      : "면제 (5년 사후관리기간 경과 · 상증법 §18의2⑤)";
  }
  if (code === "ofz_exemption") return "면제 (기회발전특구 특례 · 상증령 §15㉕)";
  if (code === "payment_in_kind") return `면제 (${INH.FAMILY_BUSINESS_SHARE_PIK_EXCLUSION} 단서 · 상속받은 주식등 물납)`;
  // 나머지 17종은 모두 JUSTIFIABLE_REASON_OPTIONS에 있다(사용자가 고른 §15⑧ 사유)
  return `면제 (정당한 사유 상증령 §15⑧ ${JUSTIFIABLE_REASON_OPTIONS.find((o) => o.value === code)?.label ?? ""})`;
}

function violationTypeLabel(type: FamilyBusinessViolationType): string {
  return VIOLATION_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

/** 해당 위반 유형에서 고를 수 있는 §15⑧ 정당한 사유·법 단서. ⑤4호(고용 미달)는 빈 배열이다. */
function justifiableReasonsFor(type: FamilyBusinessViolationType) {
  return JUSTIFIABLE_REASON_OPTIONS.filter((o) => o.forViolation === type);
}

interface ViolationRow {
  date: string;
  type: FamilyBusinessViolationType;
  cessationSubType: CessationSubType;
  disposedAssetValue: string;
  actDate: string;
  justifiableReasonCode: JustifiableReasonCode | "";
  provisoMet: boolean;
  ofzListedIndustryConfirmed: boolean;
  /** 위반한 기업 — 가업이 둘 이상일 때. 자동으로 고르지 않는다 */
  businessKey: number | null;
}

function emptyViolation(): ViolationRow {
  return {
    date: "",
    type: "asset_disposal",
    cessationSubType: "ceo_not_serving",
    disposedAssetValue: "",
    actDate: "",
    justifiableReasonCode: "",
    provisoMet: false,
    ofzListedIndustryConfirmed: false,
    businessKey: null,
  };
}

function sanitizeAmountParam(raw: string | null, cap: number): string {
  if (!raw) return "";
  const num = parseAmount(raw);
  if (!Number.isFinite(num) || num <= 0) return "";
  return String(Math.min(num, cap));
}

export default function FamilyBusinessPostMgmtPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">로딩 중…</div>}>
      <FamilyBusinessPostMgmtPageInner />
    </Suspense>
  );
}

function FamilyBusinessPostMgmtPageInner() {
  const searchParams = useSearchParams();

  const [appliedDeduction, setAppliedDeduction] = useState(
    sanitizeAmountParam(searchParams.get("originalDeduction"), FB_CAP_30Y),
  );
  // 추징 재계산에 쓰는 당초 상속세 신고 내용. 메인 진입 시 querystring prefill.
  const [originalReturnForm, setOriginalReturnForm] = useState(() => originalReturnFormFromParams(searchParams));
  const [deathDate, setDeathDate] = useState(searchParams.get("deathDate") ?? "");
  const [filingDeadline, setFilingDeadline] = useState(searchParams.get("filingDeadline") ?? "");
  /** 위 신고기한이 딸린 사망일 — 사망일이 달라지면 쓰지 않고 자동 기한을 쓴다(같은 날짜를 다시 치면 되살아난다) */
  const [deadlineBase, setDeadlineBase] = useState(() => (isRealIsoDate(deathDate) ? deathDate : ""));
  const manualFilingDeadline = deadlineBase === "" || deadlineBase === deathDate ? filingDeadline : "";
  const [ofzExemptionActive, setOfzExemptionActive] = useState(searchParams.get("ofz") === "1");
  /** 가업이 둘 이상 — 본 계산이 넘긴 기업별 공제분. 없으면 합계 공제액 하나로 계산한다 */
  const [units, setUnits] = useState<PostMgmtUnitForm[] | null>(
    () => familyBusinessUnitsFromParams(searchParams)?.map((u) => ({ ...u, totalValue: "", priorValue: "" })) ?? null,
  );
  const patchUnit = (key: number, patch: Partial<PostMgmtUnitForm>) =>
    setUnits((prev) => prev?.map((u) => (u.key === key ? { ...u, ...patch } : u)) ?? null);
  /**
   * 🔴 IG-095: 「직접입력 모드로 공제받은 사례」는 **이월된 사실**이지 사용자가 고르는 조건이 아니다.
   * 메인 마법사 결과뷰가 `?direct=1`로 넘겨주며(`InheritanceTaxResultView`의 사후관리 링크),
   * 계산에는 전혀 쓰이지 않는다 — 엔진 input 타입에도, orchestrator에도 소비 지점이 없다.
   *
   * 종전엔 이것을 **계산에 영향을 주는 OFZ 토글 바로 아래 interactive ToggleCard**로 그렸다.
   * 사용자가 켜고 결과가 그대로인 것을 보면 계산 오류로 오인하고, 반대로 끄면 이월된 사실이
   * 화면에서 왜곡된다 ⇒ 읽기 전용 배지로 강등한다(제거하면 prefill 신호 자체가 사라진다).
   */
  const usedDirectInput = searchParams.get("direct") === "1";
  // cgt — 양도세 환원 공제(§18의2⑩). 양도세 결과뷰에서 creditAmount prefill (PR-5 연동)
  const [cgtCreditAmount, setCgtCreditAmount] = useState(searchParams.get("cgt") ?? "");
  /**
   * 🔴 G-08: 이자상당액 이자율 — **현행 고시**를 기본값으로 둔다.
   *
   * 종전 `"0.022"`는 저장소가 보유한 고시 연혁 표 14개 값 어디에도 없는 값이었다
   * (`installment-surcharge-rates.ts` — 0.037·0.04·0.034·0.029·0.025·0.018·0.016·0.018·
   * 0.021·0.018·0.012·0.029·0.035·0.031). 현행은 국세기본법 시행규칙 §19의3의 연 1천분의 31.
   *
   * 🔑 **위반일이 아니라 현행 율이다.** 상증령 §15⑯3호는 「**부과 당시**의 「국세기본법
   *    시행령」 제43조의3제2항 본문에 따른 이자율」이라 하는데, 부과는 아직 일어나지 않은
   *    장래의 일이고 이 화면에는 부과일 입력 칸이 없다. 위반일로 lookup 하면 조문이 지목하지
   *    않은 시점의 율을 쓰게 된다 ⇒ 현행 고시를 제시하고 사용자 override 를 열어 둔다.
   */
  const [interestRate, setInterestRate] = useState(String(CURRENT_SURCHARGE_RATE));

  const [violations, setViolations] = useState<ViolationRow[]>([emptyViolation()]);
  const [totalBusinessAssetValue, setTotalBusinessAssetValue] = useState("");
  const [priorAssessedOn, setPriorAssessedOn] = useState(false);
  const [priorAssessedValue, setPriorAssessedValue] = useState("");
  const [pre2023Status, setPre2023Status] = useState<Pre2023AssessmentStatus | "">("");
  // 5년에서 뺄 기간 — 조세포탈·회계부정 행만 있으면 쓰지 않는다
  const [excludedRows, setExcludedRows] = useState<ExcludedPeriodRow[]>([]);

  const [employmentEnabled, setEmploymentEnabled] = useState(false);
  const [fiveYearAvg, setFiveYearAvg] = useState("");
  const [priorTwoYearAvg, setPriorTwoYearAvg] = useState("");
  const [fiveYearSalary, setFiveYearSalary] = useState("");
  const [priorTwoYearSalary, setPriorTwoYearSalary] = useState("");

  // 입력이 바뀌면 이전 결과를 보이지 않는다 — 화면의 입력과 결과 금액이 어긋나지 않게 (RO2612 r2-aux-results-04)
  const [result, setResult] = useInputBoundResult<FamilyBusinessPostMgmtResult>([appliedDeduction, originalReturnForm, deathDate, manualFilingDeadline, ofzExemptionActive, cgtCreditAmount, interestRate, violations, employmentEnabled, fiveYearAvg, priorTwoYearAvg, fiveYearSalary, priorTwoYearSalary, totalBusinessAssetValue, priorAssessedOn, priorAssessedValue, pre2023Status, units, excludedRows]);
  const fromMain = !!searchParams.get("originalDeduction");

  // 신고기한 자동 채움 (deathDate 입력 시 §67 단일소스)
  const articles = inheritanceDeductionArticles(deathDate.length === 10 ? deathDate : undefined);
  const reportArticle = familyBusinessReportArticle(deathDate.length === 10 ? deathDate : undefined, undefined);
  const clauseSummary = articles.familyCgtCredit.startsWith("상증법")
    ? "·⑨·⑩"
    : ` · ${[...new Set([reportArticle, articles.familyCgtCredit].filter(Boolean).map((a) => shortArticle(a!)))].join("·")}`;
  const autoFilingDeadline = deathDate.length === 10 ? calcInheritanceFilingDeadline(deathDate) : "";
  const effectiveFilingDeadline = manualFilingDeadline || autoFilingDeadline;

  const handleFilingDeadlineChange = (d: string) => {
    setFilingDeadline(d);
    setDeadlineBase(isRealIsoDate(deathDate) ? deathDate : "");
  };

  const ofzVisible = deathDate.length === 10 && deathDate >= OFZ_POSTMGMT_FROM;
  const isPre2023 = deathDate.length === 10 && deathDate < FB_CURRENT_LAW_FROM && !deathDateBelowTaxFloor(deathDate);
  // 「처분 사유로만 부과」면 종전 부과분이 있는 것이다
  const priorOn = priorAssessedOn || (isPre2023 && pre2023Status === "asset_disposal_only");

  const updateViolation = (idx: number, patch: Partial<ViolationRow>) => {
    setViolations((prev) =>
      prev.map((v, i) => {
        if (i !== idx) return v;
        const next = { ...v, ...patch };
        // 위반 유형이 바뀌면 다른 호의 정당한 사유는 더 이상 인정되지 않는다 (§15⑧ 호별 대응).
        // 값을 남겨두면 select에서 사라진 사유가 그대로 엔진에 도달해 추징이 전액 면제된다 —
        // 엔진은 위반 유형을 대조하지 않는다(orchestrator의 justifiableReasons 분기).
        if (
          next.justifiableReasonCode !== "" &&
          !justifiableReasonsFor(next.type).some((o) => o.value === next.justifiableReasonCode)
        ) {
          next.justifiableReasonCode = "";
        }
        // 확인 토글은 그 사유·유형에 대한 것 — 바뀌면 끈다
        if (next.justifiableReasonCode !== v.justifiableReasonCode) next.provisoMet = false;
        if (next.type !== v.type || next.cessationSubType !== v.cessationSubType || next.businessKey !== v.businessKey) {
          next.ofzListedIndustryConfirmed = false;
        }
        return next;
      }),
    );
  };

  const originalReturn = buildOriginalReturn(originalReturnForm, parseAmount(appliedDeduction)).value;

  const events: ViolationEvent[] = violations.map((v) => ({
    date: v.date,
    type: v.type,
    cessationSubType: v.type === "business_cessation" ? v.cessationSubType : undefined,
    disposedAssetValue: v.type === "asset_disposal" ? parseAmount(v.disposedAssetValue) : undefined,
    actDate: v.type === "fraud_conviction" ? v.actDate : undefined,
    ofzListedIndustryConfirmed:
      v.type === "business_cessation" && v.cessationSubType === "industry_change" ? v.ofzListedIndustryConfirmed : undefined,
    businessKey: units ? (v.businessKey ?? undefined) : undefined,
  }));
  const justifiableReasons = violations
    .map((v, i) => ({ violationRef: i, reasonCode: v.justifiableReasonCode, provisoMet: v.provisoMet }))
    .filter((j): j is { violationRef: number; reasonCode: JustifiableReasonCode; provisoMet: boolean } => j.reasonCode !== "");

  const usesPeriod = violations.some((v) => v.type !== "fraud_conviction");
  const draft: FamilyBusinessPostMgmtDraft = {
    excludedPeriods: usesPeriod ? toExcludedPeriods(excludedRows) : undefined,
    appliedDeduction: parseAmount(appliedDeduction),
    originalReturn,
    deathDate,
    filingDeadline: effectiveFilingDeadline,
    ofzExemptionActive: !units && ofzVisible && ofzExemptionActive,
    businesses: units?.map((u) => ({
      key: u.key,
      deduction: u.deduction,
      ofzExempt: ofzVisible && u.ofzExempt,
      totalBusinessAssetValue: parseAmount(u.totalValue) || undefined,
      priorAssessedDisposalValue: (priorOn && parseAmount(u.priorValue)) || undefined,
    })),
    totalBusinessAssetValue: units ? undefined : parseAmount(totalBusinessAssetValue) || undefined,
    priorAssessedDisposalValue: !priorOn
      ? undefined
      : units
        ? units.reduce((sum, u) => sum + parseAmount(u.priorValue), 0)
        : parseAmount(priorAssessedValue),
    pre2023AssessmentStatus: isPre2023 && pre2023Status ? pre2023Status : undefined,
    violations: events,
    justifiableReasons: justifiableReasons.length > 0 ? justifiableReasons : undefined,
    cgtCreditAmount: parseAmount(cgtCreditAmount) > 0 ? parseAmount(cgtCreditAmount) : undefined,
    annualInterestRate: Number(interestRate),
    employmentTracking: employmentEnabled
      ? {
          fiveYearData: [{ monthEnd: "avg", regularEmployees: Number(fiveYearAvg) || 0 }],
          priorTwoYearData: [{ monthEnd: "avg", regularEmployees: Number(priorTwoYearAvg) || 0 }],
          fiveYearTotalSalary: parseAmount(fiveYearSalary),
          priorTwoYearTotalSalary: parseAmount(priorTwoYearSalary),
        }
      : undefined,
  };
  /** 처분 가액을 물을 기업 — 공제받은 금액이 있고 처분 행이나 종전 부과분이 있는 곳 */
  const unitsWithDisposal = units?.filter(
    (u) =>
      u.deduction > 0 &&
      (violations.some((v) => v.type === "asset_disposal" && v.businessKey === u.key) ||
        (priorOn && parseAmount(u.priorValue) > 0)),
  );

  // 상속개시일·위반일이 채워진 뒤에 판정한다. 상속개시일 자체의 차단(2016 전·개정 시기)은 입력칸 아래에 따로 보인다
  const inputError =
    !deathDateBelowTaxFloor(deathDate) && !familyBusinessAmendedEra(deathDate) && violations.every((v) => v.date.length === 10)
      ? familyBusinessPostMgmtInputError(draft)
      : undefined;

  const canCalculate =
    parseAmount(appliedDeduction) > 0 &&
    // 당초 신고 내용은 명시 입력 필수(빈칸=silent 0 방지) — 판정은 buildOriginalReturn
    originalReturn !== undefined &&
    deathDate.length === 10 &&
    !deathDateBelowTaxFloor(deathDate) &&
    !familyBusinessAmendedEra(deathDate) &&
    effectiveFilingDeadline.length === 10 &&
    // 🔴 IG-092: `Number("")`는 0이라 **빈칸이 게이트를 통과**하고, 엔진에 0이 들어가
    // §15⑯ 이자상당액이 조용히 0으로 계산됐다. 게다가 빈칸일 때 placeholder가 현행 율을
    // 보여줘 「기본값이 적용된다」로 읽힌다. 당초 신고 내용 칸(buildOriginalReturn)이 빈칸을
    // 0으로 읽지 않는 것과 같은 층위다(「빈칸=silent 0 방지」).
    interestRate.trim().length > 0 &&
    Number(interestRate) >= 0 &&
    Number(interestRate) <= 1 &&
    violations.length > 0 &&
    violations.every((v) => v.date.length === 10) &&
    !inputError;

  const handleCalculate = () => {
    if (!originalReturn) return;
    setResult(calcFamilyBusinessPostMgmt({ ...draft, originalReturn }));
  };

  return (
    <div className={`max-w-3xl mx-auto p-4 space-y-6 ${PRINT_CHOSEN_ONLY}`}>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">가업상속공제 사후관리 시뮬레이터</h1>
        <p className="text-sm text-muted-foreground">
          상증법 §18의2⑤{clauseSummary} + 상증령 §15 추징·이자상당액·수정신고 기한 계산.
          상속개시일부터 5년 이내 위반 시 사용.
        </p>
      </header>

      {fromMain && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 dark:bg-blue-950/20 dark:border-blue-800 p-3 text-xs text-blue-700 dark:text-blue-300">
          ⓘ 메인 마법사에서 진입 — 가업상속공제액·상속개시일·신고기한이 사전 입력되었습니다. 필요 시 수정 가능합니다.
        </div>
      )}

      {/* ① 기본 정보 */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">① 기본 정보</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* 가업이 둘 이상이면 합계는 아래 기업별 공제액에서 온다(고치지 않는다) */}
          {!units && (
            <CurrencyInput
              label="가업상속공제 적용액 (추징 원금)"
              value={appliedDeduction}
              onChange={setAppliedDeduction}
              hint={`원 상속 시 적용된 ${shortArticle(articles.familyBusiness)} 공제액`}
            />
          )}
          <div className="space-y-1">
            <CurrencyInput
              label={`양도소득세 환원 공제 (${shortArticle(articles.familyCgtCredit)}, 선택)`}
              value={cgtCreditAmount}
              onChange={setCgtCreditAmount}
              hint="가업상속 자산 양도 시 양도세 상당액 (없으면 비워두세요)"
            />
            <div data-testid="postmgmt-cgt-credit-2027-notice">
              <ToneCard tone="amber">
                <p className="text-xs">{FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_NOTICE}</p>
              </ToneCard>
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              상속개시일 (사망일) — 5년 기간 기준
            </label>
            <DateInput value={deathDate} onChange={setDeathDate} data-testid="fb-death-date" />
            {deathDateBelowTaxFloor(deathDate) && (
              <div data-testid="postmgmt-death-date-block">
                <ToneCard tone="rose">
                  <p className="text-xs">{PRE_2016_POSTMGMT_MESSAGE}</p>
                </ToneCard>
              </div>
            )}
            {familyBusinessAmendedEra(deathDate) && (
              <div data-testid="postmgmt-family-business-amended-block">
                <ToneCard tone="rose">
                  <p className="text-xs">{FAMILY_BUSINESS_AMENDED_POSTMGMT_MESSAGE}</p>
                </ToneCard>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              상속세 신고기한 (§67)
            </label>
            <DateInput key={deathDate} value={manualFilingDeadline} onChange={handleFilingDeadlineChange} />
            {!manualFilingDeadline && autoFilingDeadline && (
              <p className="text-micro text-muted-foreground">
                자동: {autoFilingDeadline} (사망월 말일 + 6개월, 토·일·공휴일·근로자의 날이면 다음 날 — {NATIONAL_TAX_DEADLINE_SPECIAL_5}). {foreignAddressHeirCondition(deathDate)} 9개월이니 직접 입력하세요 — 직접 입력 시 우선.
              </p>
            )}
          </div>
          <div className="space-y-1 md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              {/* 🔴 G-19: 국세기본법 제43조는 「과세표준신고의 관할」이고 제43조의3은 없다.
                  이자율의 근거는 국세기본법 **시행령** §43의3② 본문 → 시행규칙 §19의3다. */}
              이자율 (국세기본법 시행령 §43의3② 본문 → 시행규칙 §19의3) (소수)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={interestRate}
              onChange={(e) => setInterestRate(e.target.value)}
              onFocus={(e) => e.target.select()}
              className="w-32 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={String(CURRENT_SURCHARGE_RATE)}
            />
            <p className="text-micro text-muted-foreground">
              현행 {(CURRENT_SURCHARGE_RATE * 100).toFixed(1)}% (국세기본법 시행규칙 §19의3 — 연 1천분의 31).
              상증령 §15⑯3호는 <strong>부과 당시</strong>의 율을 적용하므로 고시가 바뀌면 직접 입력하세요.
            </p>
          </div>
        </div>
        {units && <FamilyBusinessUnitsSummary units={units} ofzVisible={ofzVisible} onPatch={patchUnit} />}
        <OriginalReturnFields
          value={originalReturnForm}
          onChange={setOriginalReturnForm}
          originalDeduction={appliedDeduction}
        />
        {!units && ofzVisible && (
          <ToggleCard
            tone="emerald"
            checked={ofzExemptionActive}
            onCheckedChange={setOfzExemptionActive}
            title="기회발전특구 특례 (§15㉕)"
            description="본사가 특구에 있거나 특구로 이전, 특구 안 상시 근무인원 연평균이 전체의 50% 이상(1·2호 모두). 대표이사 미종사는 면제, 업종 변경은 별표 업종만 면제. 1년 이상 휴·폐업은 대상 아님."
          />
        )}
        {usedDirectInput && (
          <div
            className="rounded-md border border-violet-200 bg-violet-50/40 dark:bg-violet-950/20 dark:border-violet-800 p-3 text-xs text-violet-700 dark:text-violet-300"
            data-testid="fb-postmgmt-direct-input-badge"
          >
            ⓘ <strong>직접입력 모드로 공제받은 사례</strong> — 메인 마법사에서 이월된 사실입니다.
            요건 우회(직접입력) 사례도 사후관리 대상이며, 이 표시는 추징 계산에는 영향을 주지 않습니다.
          </div>
        )}
      </section>

      {/* ② 위반 사건 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">② 위반 사건</h2>
          <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={() => setViolations((p) => [...p, emptyViolation()])}>
            + 사건 추가
          </Button>
        </div>
        <FamilyBusinessDisposalFields
          showPre2023={isPre2023}
          pre2023Status={pre2023Status}
          onPre2023StatusChange={setPre2023Status}
          priorAssessedOn={priorOn}
          onPriorAssessedOnChange={setPriorAssessedOn}
          priorAssessedForced={isPre2023 && pre2023Status === "asset_disposal_only"}
          priorAssessedValue={priorAssessedValue}
          onPriorAssessedValueChange={setPriorAssessedValue}
          showTotal={!units && (priorOn || violations.some((v) => v.type === "asset_disposal"))}
          totalValue={totalBusinessAssetValue}
          onTotalValueChange={setTotalBusinessAssetValue}
          unitPriorInputs={units ? <FamilyBusinessUnitPriorInputs units={units} onPatch={patchUnit} /> : undefined}
        />
        {unitsWithDisposal && <FamilyBusinessUnitTotalFields units={unitsWithDisposal} onPatch={patchUnit} />}
        {violations.map((v, idx) => (
          <div key={idx} data-testid={`violation-${idx}`} className="rounded-lg border border-rose-200 bg-rose-50/40 dark:bg-rose-950/20 dark:border-rose-800 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-200 text-micro font-bold text-rose-800">
                {idx + 1}
              </span>
              {violations.length > 1 && (
                <button
                  type="button"
                  onClick={() => setViolations((p) => p.filter((_, i) => i !== idx))}
                  className="text-caption text-rose-700 hover:text-rose-800 underline dark:text-rose-400 print:hidden"
                >
                  삭제
                </button>
              )}
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
                {v.type === "fraud_conviction" ? "상속인에 대한 형 확정일" : "위반 발생일"}
              </label>
              <DateInput value={v.date} onChange={(d) => updateViolation(idx, { date: d })} data-testid={`fb-violation-date-${idx}`} />
            </div>
            {units && (
              <ViolationBusinessPicker
                index={idx}
                units={units}
                value={v.businessKey}
                onChange={(businessKey) => updateViolation(idx, { businessKey })}
              />
            )}
            <RadioCardGroup<FamilyBusinessViolationType>
              name={`violation-type-${idx}`}
              layout="stack"
              tone="rose"
              value={v.type}
              options={VIOLATION_TYPE_OPTIONS}
              onChange={(t) => updateViolation(idx, { type: t })}
            />
            {v.type === "business_cessation" && (
              <RadioCardGroup<CessationSubType>
                name={`cessation-${idx}`}
                layout="stack"
                tone="amber"
                value={v.cessationSubType}
                options={CESSATION_SUBTYPE_OPTIONS}
                onChange={(s) => updateViolation(idx, { cessationSubType: s })}
              />
            )}
            {v.type === "business_cessation" && v.cessationSubType === "industry_change" && ofzVisible &&
              (units ? units.some((u) => u.key === v.businessKey && u.ofzExempt) : ofzExemptionActive) && (
              <ToggleCard
                tone="emerald"
                data-testid={`ofz-listed-industry-${idx}`}
                checked={v.ofzListedIndustryConfirmed}
                onCheckedChange={(x) => updateViolation(idx, { ofzListedIndustryConfirmed: x })}
                title="상증령 별표에 따른 업종으로 변경했습니다"
              />
            )}
            {v.type === "asset_disposal" && (
              <CurrencyInput
                label="이번에 처분한 자산의 가액"
                value={v.disposedAssetValue}
                onChange={(x) => updateViolation(idx, { disposedAssetValue: x })}
                hint="상속개시일 현재 가액 — 양도가액이 아닙니다. 사업에 쓰지 않고 임대한 자산 포함(§15⑩2호)"
              />
            )}
            {v.type === "fraud_conviction" && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">조세포탈·회계부정 행위일</label>
                  <DateInput value={v.actDate} onChange={(d) => updateViolation(idx, { actDate: d })} data-testid={`fb-act-date-${idx}`} />
                </div>
                <ToneCard tone="amber">
                  <p className="text-xs">
                    벌금형은 조세포탈이면 조세범 처벌법 §3① 각 호, 회계부정이면 재무제표상 변경 금액이 자산총액의 5% 이상인
                    것만 해당합니다(상증령 §15⑲). 상속세 과세표준·세율 결정 전에 형이 확정된 경우(⑧1호, 공제 미적용)는 이
                    계산기 대상이 아닙니다.
                  </p>
                </ToneCard>
              </div>
            )}
            {justifiableReasonsFor(v.type).length > 0 ? (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
                  {v.type === "share_decrease"
                    ? "정당한 사유 (§15⑧) · 물납 (§18의2⑤3호 단서), 선택 — 인정 시 추징 면제"
                    : "정당한 사유 (§15⑧, 선택 — 인정 시 추징 면제)"}
                </label>
                <select
                  data-testid={`justifiable-reason-${idx}`}
                  value={v.justifiableReasonCode}
                  onChange={(e) => updateViolation(idx, { justifiableReasonCode: e.target.value as JustifiableReasonCode | "" })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">해당 없음 (추징 적용)</option>
                  {justifiableReasonsFor(v.type).map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                {v.justifiableReasonCode !== "" && JUSTIFIABLE_REASON_PROVISO[v.justifiableReasonCode] && (
                  <ToggleCard
                    tone="amber"
                    data-testid={`proviso-met-${idx}`}
                    checked={v.provisoMet}
                    onCheckedChange={(x) => updateViolation(idx, { provisoMet: x })}
                    title="다음 요건을 갖췄습니다"
                    description={JUSTIFIABLE_REASON_PROVISO[v.justifiableReasonCode]}
                  />
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid={`justifiable-reason-none-${idx}`}>
                {v.type === "fraud_conviction"
                  ? "이 유형에는 정당한 사유 규정이 없습니다."
                  : "고용 미달(§18의2⑤4호)에는 정당한 사유 규정이 없습니다 (상증령 §15⑧은 1~3호만 규정)."}
              </p>
            )}
          </div>
        ))}
        {usesPeriod && (
          <ExcludedPeriodFields
            business="가업"
            reasonArticle="상증령 §15⑧"
            ruling={INH.FAMILY_BUSINESS_PERIOD_RULING}
            startDate={deathDate}
            rows={excludedRows}
            onChange={setExcludedRows}
          />
        )}
      </section>

      {/* ③ 정규직·총급여 (간이) */}
      <section className={`space-y-3 ${employmentEnabled ? "" : "print:hidden"}`}>
        <h2 className="text-sm font-semibold">③ 정규직·총급여 (§18의2⑤4호, 선택)</h2>
        {units && (
          <p className="text-xs text-muted-foreground" data-testid="fb-postmgmt-employment-per-business">
            가업이 둘 이상이면 「고용 미달」로 고른 위반 기업의 수치를 입력하세요. 여러 기업의 고용을 합산해 판정하는지는 확인 필요입니다.
          </p>
        )}
        <ToggleCard
          tone="sky"
          checked={employmentEnabled}
          onCheckedChange={setEmploymentEnabled}
          title="정규직·총급여 유지 판정 (간이)"
          data-testid="fb-postmgmt-employment-toggle"
          description="5년 평균과 직전 2년 평균을 계산해 입력하면 4호(각 목 모두 90% 미달 = 위반)를 판정합니다."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">5년 평균 정규직 수</label>
              <input type="text" inputMode="decimal" data-testid="fb-postmgmt-five-year-avg" value={fiveYearAvg} onChange={(e) => setFiveYearAvg(e.target.value)} onFocus={(e) => e.target.select()}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">직전 2년 평균 정규직 수 (기준)</label>
              <input type="text" inputMode="decimal" data-testid="fb-postmgmt-prior-two-year-avg" value={priorTwoYearAvg} onChange={(e) => setPriorTwoYearAvg(e.target.value)} onFocus={(e) => e.target.select()}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <CurrencyInput label="5년 평균 총급여액 (연평균)" value={fiveYearSalary} onChange={setFiveYearSalary} />
            <CurrencyInput label="직전 2년 평균 총급여액 (연평균, 기준)" value={priorTwoYearSalary} onChange={setPriorTwoYearSalary} />
          </div>
        </ToggleCard>
      </section>

      {inputError && (
        <div data-testid="fb-postmgmt-input-error">
          <ToneCard tone="rose">
            <p className="text-xs">{inputError}</p>
          </ToneCard>
        </div>
      )}
      <Button type="button" onClick={handleCalculate} disabled={!canCalculate} className="w-full print:hidden">
        추징세액 계산
      </Button>

      {/* ④ 결과 */}
      {result && (
        <>
          <FamilyBusinessResultSection deathDate={deathDate} result={result} violationTypeLabel={violationTypeLabel} exemptionText={exemptionText} hasExcludedPeriods={!!draft.excludedPeriods} />
          <BesshiBuppyo6Section
            forms={buildBesshi6FromFamilyBusiness(result, {
              deathDate,
              appliedDeduction: parseAmount(appliedDeduction),
              annualInterestRate: Number(interestRate),
              businesses: draft.businesses,
            })}
          />
        </>
      )}

      {/* ⑤ 가업상속 납부유예(§72의2) 추징 — 공제와 별개 제도라 독립 입력 */}
      <BesshiBuppyo7Calculator />
    </div>
  );
}
