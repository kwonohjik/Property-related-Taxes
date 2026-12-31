"use client";

/**
 * 연부연납 입력 섹션 (상속세 마법사 Step4 끝, 상증법 §71·§72)
 *
 * 결정세액에 영향을 주지 않는 "납부 계획" 투영 입력. 결과 화면에서 calcInstallmentSchedule로
 * 회차별 일정표를 계산·표시한다.
 * 설계: docs/02-design/features/inheritance-installment-payment.design.md §5.1
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { installmentMaxYearsFor, type FormState, type FormSet } from "./shared";
import { resolveInheritanceFilingStatus } from "./shared";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceFilingAddressOf } from "@/lib/calc/inheritance-gift-filing-deadline";
import { installmentElectionsFor } from "@/lib/calc/installment-elections";
import { DateInput } from "@/components/ui/date-input";
import { InstallmentFamilyBusinessFields } from "./InstallmentFamilyBusinessFields";
import { InstallmentCollateralFields } from "./InstallmentCollateralFields";
import { installmentFbEraBlock } from "@/lib/calc/inheritance-installment-family-business";

export function InstallmentInputSection({
  form,
  set,
}: {
  form: FormState;
  set: FormSet;
}) {
  const maxYears = installmentMaxYearsFor(form.deathDate);
  // 기한 후 신고는 분납이 없다 — 켜 둔 값이 남아 있어도 꺼진 것으로 다룬다(⑧·입력 요약과 같은 판정)
  const lateFiling = resolveInheritanceFilingStatus(form) === "late";
  const yearOptions = Array.from({ length: maxYears }, (_, i) => String(i + 1));
  const isPre2022 = maxYears < 10;
  // 가업상속재산분은 2023.1.1. 전 상속개시면 기간이 달라 일정표를 만들지 않는다 (일반분 2022.1.1.과 시작일이 다르다)
  const fbEraBlock = installmentFbEraBlock(form.deathDate);
  // 신청일(신고기한, 허가일이 더 이르면 허가일)·허가일이 가산율 개정일 전이면 부칙 선택권이 생긴다 (상증령 §69 부칙)
  const filing = getInheritanceFilingDueDates(form.deathDate, inheritanceFilingAddressOf(form)).filing;
  const elections = installmentElectionsFor(filing, form.installmentPermitDate);

  return (
    <div className="border-t border-gray-200 dark:border-gray-700 pt-4 space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <LawArticleModal legalBasis="상증법 §70" label="§70 분납" />
        <LawArticleModal legalBasis="상증법 §71" label="§71 연부연납" />
        <LawArticleModal legalBasis="상증법 §72" label="§72 가산금" />
      </div>
      {/* 분납 (§70②) — 연부연납과 배타 */}
      <ToggleCard
        lawLinks="상증법"
        tone="sky"
        title="분납 신청 (상증법 §70②)"
        description="결정세액 1천만원 초과 시 신고기한 경과 후 2개월 이내 분할납부. 1천만~2천만은 1천만 초과분, 2천만 초과는 50% 이하를 분납할 수 있습니다."
        checked={form.splitPaymentEnabled && !lateFiling}
        onCheckedChange={(v) => set({ splitPaymentEnabled: v })}
        disabled={form.installmentEnabled || lateFiling}
        disabledReason={
          lateFiling
            ? "기한 후 신고는 분납을 적용하지 않고 전액을 바로 납부합니다(§70②)."
            : "연부연납(§71) 신청 중에는 분납을 신청할 수 없습니다 (§70② 단서)."
        }
      >
        <div className="space-y-3 pt-1">
          <FieldCard
            label="분납 희망액"
            hint="§70② 한도(2천만 이하→1천만 초과분 / 2천만 초과→50%) 이내에서 입력하세요. 한도는 결정세액에 따라 정해져, 넘으면 계산할 때 최대 분납액과 함께 알립니다. 비워두면 최대 분납액으로 신청합니다."
          >
            <CurrencyInput
              label="분납 희망액"
              hideLabel
              value={form.splitPaymentAmount}
              onChange={(v) => set({ splitPaymentAmount: v })}
            />
          </FieldCard>
        </div>
      </ToggleCard>

      <ToggleCard
        lawLinks="상증법"
        tone="amber"
        title="연부연납 신청 (상증법 §71)"
        description="결정세액 2천만원 초과 시 분할납부 — 일반 10년(2022. 1. 1. 전 상속개시는 5년) / 가업상속 20년(2023. 1. 1. 전 상속개시는 계산하지 않음). 결과 화면에 회차별 일정표(일자·원금·가산금·합계)가 표시됩니다."
        checked={form.installmentEnabled}
        onCheckedChange={(v) => set({ installmentEnabled: v })}
        disabled={form.splitPaymentEnabled && !lateFiling}
        disabledReason="분납(§70②) 신청 중에는 연부연납을 신청할 수 없습니다 (§70② 단서)."
      >
        <div className="space-y-3 pt-1">
          {/* 희망 연부연납 기간 (일반분 ≤10, §71②1나) */}
          <FieldCard
            label="희망 연부연납 기간"
            hint={`일반 상속재산 기준 1~${maxYears}년(${isPre2022 ? "2022. 1. 1. 전 상속개시 — 당시 §71②2호" : "§71②1나"}). 각 회분 분납세액이 1천만원 이하가 되면 자동으로 더 짧게 조정됩니다(§71② 단서).`}
          >
            <Select
              value={form.installmentYears}
              onValueChange={(v) => set({ installmentYears: v ?? "5" })}
            >
              <SelectTrigger>
                <SelectValue>{form.installmentYears}년</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}년
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldCard>

          {/* 연부연납 허가일 (§71②·§72) — 선택 */}
          <div data-testid="installment-permit-date">
          <FieldCard
            label="연부연납 허가일 (선택)"
            hint="세무서 허가 통지서의 허가일. 2회차부터 납부기한이 허가일부터 매년이 되고, 1회차 가산금은 신고기한 다음 날부터 1회차 납부기한까지 계산합니다(§72 1호). 비우면 신고기한에 허가(담보 제공 시 신청일 허가 의제, §71① 후단)된 것으로 계산합니다."
          >
            <DateInput
              value={form.installmentPermitDate}
              onChange={(v) => set({ installmentPermitDate: v })}
            />
          </FieldCard>
          </div>

          <InstallmentCollateralFields value={form.installmentCollateral} onChange={(v) => set({ installmentCollateral: v })} />

          {/* 가업상속재산 포함 (§71②1가·§68②) */}
          <ToggleCard
            lawLinks="상증법"
            tone="emerald"
            size="sm"
            title="가업상속재산 포함 (§71②1가)"
            description={
              fbEraBlock
                ? "2023. 1. 1. 전 상속개시는 가업상속재산분 기간이 현행과 달라(당시 §71②1호) 결과 화면에 일정표 대신 안내만 표시됩니다."
                : "가업상속공제를 받았거나 상증령 제68조제3항 요건을 갖춘 경우 — 가업상속재산분은 최대 20년 분할. 일반분과 안분하여 별도 일정으로 계산합니다."
            }
            checked={form.installmentFamilyBusiness}
            onCheckedChange={(v) => set({ installmentFamilyBusiness: v })}
          >
            {!fbEraBlock && <InstallmentFamilyBusinessFields form={form} set={set} />}
          </ToggleCard>

          {/* 가산율 적용 방법 부칙 선택 — 계산과 같은 날짜로 가른다 */}
          {elections.elect2020Amendment && (
            <ToggleCard
              tone="amber"
              size="sm"
              title="2020. 2. 11. 개정 가산율 적용 신청 (상증령 부칙 제12조)"
              description="2020. 2. 11. 전 신청분은 신청일 현재 가산율로 계산합니다. 개정규정 적용을 신청했다면 켜세요 — 그날 이후 납부분부터 각 회분 납부일 현재 가산율을 적용하며, 신청 후에는 남은 기간 계속 적용됩니다."
              checked={form.installmentElect2020}
              onCheckedChange={(v) => set({ installmentElect2020: v })}
            />
          )}
          {elections.optOut2023Split && (!elections.elect2020Amendment || form.installmentElect2020) && (
            <ToggleCard
              lawRefs={[{ label: "§69②", legalBasis: "상속세및증여세법 시행령 §69②" }]}
              tone="amber"
              size="sm"
              title="상증령 §69② 적용 안 함 선택 (부칙 제9조②)"
              description="2023. 2. 28. 이후 납부분은 기간 중 가산율이 바뀌면 바뀌기 전 기간에 바뀌기 전 율을 적용합니다(§69②). 그 전에 허가받아 적용하지 않기로 선택했다면 켜세요 — 납부일 현재 가산율 한 가지로 계산합니다."
              checked={form.installmentOptOut2023}
              onCheckedChange={(v) => set({ installmentOptOut2023: v })}
            />
          )}

          {/* 미래 회차 가산율 (§69) */}
          <FieldCard
            label="미래 회차 가산율 (연 %)"
            hint="이미 지난 회차는 고시 가산율 연혁이 신청 시기별 적용 방법(상증령 §69·부칙)에 따라 자동 적용됩니다. 아직 도래하지 않은 미래 회차에 적용할 가산율을 입력하세요. 현행 연 3.1%(2025.3.21~)."
          >
            <DecimalInput
              value={form.installmentFutureRate}
              onChange={(v) => set({ installmentFutureRate: v })}
              unit="%"
            />
          </FieldCard>
        </div>
      </ToggleCard>
    </div>
  );
}
