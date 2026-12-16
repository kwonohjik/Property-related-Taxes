"use client";

/**
 * 종부령 §4① 사원용주택등 입력 칸 — 사원용 1호 · 미분양 3호 · 등록문화유산 8호 · 노인복지주택 12호.
 * 묻는 조건은 `otherExclusionKind`·`asksUnsoldPermitProviso`(⑧ 차단·④ 전송과 같은 술어, lib/calc/comprehensive-other-exclusion.ts).
 * 판정은 엔진 `lib/tax-engine/comprehensive-exclusion-other.ts` — 빈 칸은 「모름」=불성립이라 ⑧이 먼저 막는다.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateField, YesNoField } from "@/components/calc/comprehensive/RentalExclusion8NaFields";
import { askedChecklistFacts, checklistInForce } from "@/lib/tax-engine/comprehensive-exclusion-checklist";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import { useComprehensiveWizardStore } from "@/lib/stores/comprehensive-wizard-store";
import {
  checklistContext,
  checklistSpecOf,
  asksDaycareDeemedReason,
  asksDaycareKind,
  asksUnsoldPermitProviso,
  employeePriceCapLabel,
  employeeRelationLabel,
  type OtherExclusionKind,
} from "@/lib/calc/comprehensive-other-exclusion";

type Update = (data: Partial<PropertyEntry>) => void;
type Approval = "housing_act_15" | "building_act_11";
const APPROVAL_OPTIONS: { value: Approval; label: string; testId: string }[] = [
  { value: "housing_act_15", label: "사업계획승인 (주택법 §15)", testId: "comprehensive-unsold-approval-housing" },
  { value: "building_act_11", label: "건축허가 (건축법 §11)", testId: "comprehensive-unsold-approval-building" },
];

function UnsoldFields({ property, onUpdate, assessmentYear }: { property: PropertyEntry; onUpdate: Update; assessmentYear: string }) {
  return (
    <ToneCard tone="slate" title="미분양주택 요건 (시행령 §4①3호 · 시행규칙 §4)" bodyClassName="space-y-3">
      <p className="text-xs text-muted-foreground">
        주택을 신축하여 판매하는 자가 건축하여 소유하는 미분양 주택입니다(수탁자 지위로 소유한 주택은 2026년분부터 포함). 주택분 재산세 납세의무가 최초로
        성립한 날부터 5년이 지나면 제외됩니다 — 2025 과세기준일 현재 4년 이상 지났으면 6년, 5년 이상 지났으면 7년까지 늘어납니다(시행규칙 §4).
      </p>
      <div className="space-y-1.5">
        <label className="block text-sm font-medium">
          받은 승인·허가 <span className="text-destructive">*</span>
        </label>
        <RadioCardGroup<Approval>
          name="comprehensive-unsold-approval"
          data-testid="comprehensive-unsold-approval"
          layout="inline"
          tone="sky"
          value={property.unsoldApprovalKind || ("" as Approval)}
          onChange={(v) => onUpdate({ unsoldApprovalKind: v })}
          options={APPROVAL_OPTIONS}
        />
      </div>
      <YesNoField
        label="과세기준일 현재 사업자등록을 함"
        name="comprehensive-unsold-biz-reg"
        value={property.unsoldBusinessRegistered}
        onChange={(v) => onUpdate({ unsoldBusinessRegistered: v })}
        yes="사업자등록 함"
        no="사업자등록 안 함"
      />
      <YesNoField
        label="그 자가 건축하여 소유하는 미분양 주택"
        name="comprehensive-unsold-built-owned"
        value={property.unsoldBuiltAndOwned}
        onChange={(v) => onUpdate({ unsoldBuiltAndOwned: v })}
        yes="건축하여 소유하는 미분양 주택"
        no="아님"
      />
      <DateField
        label="주택분 재산세 납세의무 최초 성립일"
        testId="comprehensive-unsold-first-tax-date"
        value={property.unsoldFirstPropertyTaxDate}
        onChange={(v) => onUpdate({ unsoldFirstPropertyTaxDate: v })}
        hint="주택분 재산세가 처음 부과된 해의 과세기준일(6월 1일)입니다. 2005.1.1. 이후여야 합니다."
      />
      {asksUnsoldPermitProviso(property, assessmentYear) && (
        <YesNoField
          label="주택법 §54에 따라 공급하지 않았고 타인이 1년 이상 거주한 주택"
          name="comprehensive-unsold-permit-proviso"
          value={property.unsoldOccupiedOver1yNotSupplied}
          onChange={(v) => onUpdate({ unsoldOccupiedOver1yNotSupplied: v })}
          yes="해당함(제외)"
          no="해당하지 않음"
        />
      )}
    </ToneCard>
  );
}

function EmployeeFields({ property, onUpdate, assessmentYear }: { property: PropertyEntry; onUpdate: Update; assessmentYear: string }) {
  return (
    <ToneCard tone="slate" title="사원용 주택 요건 (시행령 §4①1호 · 시행규칙 §2의3)" bodyClassName="space-y-3">
      <p className="text-xs text-muted-foreground">
        사용자 소유 주택을 종업원에게 무상이나 저가로 제공하고, 국민주택규모(85㎡) 이하이거나 과세기준일 현재 공시가격이{" "}
        {employeePriceCapLabel(assessmentYear)} 이하여야 합니다. 둘 중 하나만 충족하면 됩니다. 해당 연도 중 9개월 이상 제공하고 그 밖의 기간에 다른 용도로
        쓰지 않았다면 과세기준일 현재 계속 제공한 것으로 봅니다(2025년분부터).
      </p>
      <ToggleCard
        tone="violet"
        title="과세기준일 현재 종업원에게 무상 또는 저가로 제공"
        checked={property.isProvidedToEmployee}
        onCheckedChange={(v) => onUpdate({ isProvidedToEmployee: v })}
      />
      <CurrencyInput
        label="전세금·임대보증금 (월세는 1년 환산액 포함)"
        value={property.employeeDeposit}
        onChange={(v) => onUpdate({ employeeDeposit: v })}
        hint="공시가격의 10% 이하여야 저가로 제공한 것입니다(시행규칙 §2의3). 무상이면 0원을 입력하세요."
      />
      <YesNoField
        label={`제공받는 종업원이 제외 대상 — ${employeeRelationLabel(assessmentYear)}`}
        name="comprehensive-employee-excluded-relation"
        value={property.employeeExcludedRelation}
        onChange={(v) => onUpdate({ employeeExcludedRelation: v })}
        yes="제외 대상에 해당함"
        no="해당하지 않음"
      />
    </ToneCard>
  );
}

type DaycareKind = "licensed_non_public" | "entrusted_public";
const DAYCARE_KIND_OPTIONS: { value: DaycareKind; label: string; testId: string }[] = [
  { value: "licensed_non_public", label: "인가받은 국공립 외 어린이집 (가목)", testId: "comprehensive-daycare-kind-licensed" },
  { value: "entrusted_public", label: "운영을 위탁받은 국공립어린이집 (나목)", testId: "comprehensive-daycare-kind-entrusted" },
];

function DaycareFields({ property, onUpdate, assessmentYear }: { property: PropertyEntry; onUpdate: Update; assessmentYear: string }) {
  return (
    <ToneCard tone="slate" title="어린이집용 주택 요건 (시행령 §4①4호 · ③)" bodyClassName="space-y-3">
      <p className="text-xs text-muted-foreground">
        세대원이 {asksDaycareKind(assessmentYear) ? "인가를 받았거나 운영을 위탁받은 어린이집" : "인가를 받은 가정어린이집"}으로 쓰는 주택입니다. 사업자 고유번호를 부여받은 날부터
        과세기준일 현재 5년 이상 계속 운영해야 합니다(5주년 당일까지는 5년이 안 찬 것으로 봅니다 — 확인 필요).
      </p>
      {asksDaycareKind(assessmentYear) && (
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            어린이집 구분 <span className="text-destructive">*</span>
          </label>
          <RadioCardGroup<DaycareKind>
            name="comprehensive-daycare-kind"
            data-testid="comprehensive-daycare-kind"
            layout="inline"
            tone="sky"
            value={property.daycareKind || ("" as DaycareKind)}
            onChange={(v) => onUpdate({ daycareKind: v })}
            options={DAYCARE_KIND_OPTIONS}
          />
        </div>
      )}
      <YesNoField
        label="세대원이 인가를 받았거나 운영을 위탁받음"
        name="comprehensive-daycare-household"
        value={property.daycareHouseholdOperated}
        onChange={(v) => onUpdate({ daycareHouseholdOperated: v })}
        yes="세대원이 받음"
        no="아님"
      />
      <YesNoField
        label="과세기준일 현재 어린이집으로 운영 중"
        name="comprehensive-daycare-operating"
        value={property.daycareOperatingNow}
        onChange={(v) => onUpdate({ daycareOperatingNow: v })}
        yes="운영 중"
        no="운영하지 않음"
      />
      <DateField
        label="사업자 고유번호 부여일"
        testId="comprehensive-daycare-number-date"
        value={property.daycareNumberDate}
        onChange={(v) => onUpdate({ daycareNumberDate: v })}
        hint="어린이집끼리 상호 전환해 운영했다면 전환하기 전 어린이집의 고유번호 부여일을 넣으세요(전환 전 운영기간을 포함합니다)."
      />
      {asksDaycareDeemedReason(property, assessmentYear) && (
        <YesNoField
          label="의무운영기간 충족 간주 사유 — 소유자·운영 세대원 사망, 공익사업 수용, 천재·지변 등 부득이한 사유"
          name="comprehensive-daycare-deemed"
          value={property.daycareDeemedReason}
          onChange={(v) => onUpdate({ daycareDeemedReason: v })}
          yes="사유가 있음"
          no="사유 없음"
        />
      )}
    </ToneCard>
  );
}

function ChecklistFields({ property, onUpdate, assessmentYear }: { property: PropertyEntry; onUpdate: Update; assessmentYear: string }) {
  const spec = checklistSpecOf(property.exclusionType);
  if (!spec) return null;
  const ctx = checklistContext(spec, property, assessmentYear);
  if (!checklistInForce(spec, ctx.asmt)) {
    return (
      <ToneCard tone="amber" title={spec.title} bodyClassName="space-y-2">
        <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="comprehensive-s4-not-in-force">
          이 호는 {new Date(spec.from as number).getUTCFullYear()}년분부터 있는 규정입니다. 선택한 과세연도({assessmentYear}년분)에는 합산배제 근거가 없어 계산에서 제외됩니다.
        </p>
      </ToneCard>
    );
  }
  return (
    <ToneCard tone="slate" title={spec.title} bodyClassName="space-y-3">
      <p className="text-xs text-muted-foreground">{spec.intro}</p>
      {(spec.dates ?? []).map((d) => (
        <DateField
          key={d.id}
          label={d.label}
          testId={`comprehensive-s4-date-${d.id}`}
          value={property.section4Dates?.[d.id] ?? ""}
          onChange={(v) => onUpdate({ section4Dates: { ...property.section4Dates, [d.id]: v } })}
          hint={d.hint}
        />
      ))}
      {askedChecklistFacts(spec, ctx).map((f) => (
        <YesNoField
          key={f.id}
          label={f.label}
          name={`comprehensive-s4-${f.id}`}
          value={property.section4Facts?.[f.id] ?? ""}
          onChange={(v) => onUpdate({ section4Facts: { ...property.section4Facts, [f.id]: v } })}
          yes={f.yes}
          no={f.no}
        />
      ))}
    </ToneCard>
  );
}

export function OtherExclusionFields({ property, kind, onUpdate }: { property: PropertyEntry; kind: OtherExclusionKind; onUpdate: Update }) {
  const assessmentYear = useComprehensiveWizardStore((s) => s.formData.assessmentYear);
  switch (kind) {
    case "unsold":
      return <UnsoldFields property={property} onUpdate={onUpdate} assessmentYear={assessmentYear} />;
    case "checklist":
      return <ChecklistFields property={property} onUpdate={onUpdate} assessmentYear={assessmentYear} />;
    case "daycare":
      return <DaycareFields property={property} onUpdate={onUpdate} assessmentYear={assessmentYear} />;
    case "employee":
      return <EmployeeFields property={property} onUpdate={onUpdate} assessmentYear={assessmentYear} />;
    case "heritage":
      return (
        <ToneCard tone="slate" title="등록문화유산 주택 요건 (시행령 §4①8호)" bodyClassName="space-y-3">
          <YesNoField
            label="등록문화유산(옛 등록문화재)으로 등록된 주택"
            name="comprehensive-heritage-registered"
            value={property.heritageRegistered}
            onChange={(v) => onUpdate({ heritageRegistered: v })}
            yes="등록된 주택"
            no="아님"
          />
        </ToneCard>
      );
    case "senior":
      return (
        <ToneCard tone="slate" title="노인복지주택 요건 (시행령 §4①12호)" bodyClassName="space-y-3">
          <YesNoField
            label="노인복지법 §33②에 따라 노인복지주택을 설치한 자가 소유한 그 주택"
            name="comprehensive-senior-installer"
            value={property.seniorHousingInstaller}
            onChange={(v) => onUpdate({ seniorHousingInstaller: v })}
            yes="설치한 자가 소유함"
            no="아님"
          />
        </ToneCard>
      );
    default:
      return null;
  }
}
