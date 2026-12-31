"use client";

/**
 * 증여세 연부연납 입력 (Step4 칩 「연부연납 신청」, 상증법 §71·§72)
 *
 * 결정세액에 영향을 주지 않는 "납부 계획" 투영 입력 — 결과 화면에서 상속세와 같은 엔진
 * calcInstallmentSchedule(taxKind "gift")로 회차별 일정표를 계산·표시한다(API 미전송).
 * 상속세 InstallmentInputSection과 같은 칸에서 가업상속재산 분기만 뺐다(§71②1호가는 상속세 전용).
 * 설계: docs/02-design/features/inheritance-installment-payment.design.md §11
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DateInput } from "@/components/ui/date-input";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import {
  giftInstallmentFilingDeadline,
  giftInstallmentMaxYearsFor,
} from "@/lib/calc/gift-installment";
import { giftInstallmentFamilyBusinessSpecial } from "@/lib/calc/gift-installment";
import { installmentElectionsFor } from "@/lib/calc/installment-elections";
import type { SpecialExclusionPrior } from "@/lib/tax-engine/gift-special-exclusion-gate";

export function GiftInstallmentSection({
  form,
  set,
  exclusionPriors,
}: {
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  /** §30의6⑦ 중복 적용 배제 판정용 — 동시증여 모든 건의 특례 사전증여 행 합집합(⑧·엔진과 같은 값) */
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>;
}) {
  const maxYears = giftInstallmentMaxYearsFor(form, exclusionPriors);
  const yearOptions = Array.from({ length: maxYears }, (_, i) => String(i + 1));
  // 신청일(신고기한, 허가일이 더 이르면 허가일)·허가일이 가산율 개정일 전이면 부칙 선택권이 생긴다 (상증령 §69 부칙)
  const filing = giftInstallmentFilingDeadline(form);
  const elections = installmentElectionsFor(filing, form.installmentPermitDate);
  // 15년 상한과 같은 판정 — 신청할 수 있는 마지막 날(§5① 연장 신고기한)이 2024.1.1. 전이면 5년
  const specialPre2024 = giftInstallmentFamilyBusinessSpecial(form, exclusionPriors) && filing !== "" && maxYears < 15;

  return (
    <div data-testid="gift-installment-section">
      <ToggleCard
        lawLinks="상증법"
        tone="amber"
        title="연부연납 신청 (상증법 §71)"
        description="결정세액 2천만원 초과 시 분할납부 — 허가일부터 5년(가업승계 과세특례 증여재산 15년, §71②2호). 결과 화면에 회차별 일정표(일자·원금·가산금·합계)가 표시됩니다."
        checked={form.installmentEnabled}
        onCheckedChange={(v) => set({ installmentEnabled: v })}
        disabled={form.splitPaymentEnabled && form.filingStatus !== "late"}
        disabledReason="분납(§70②) 신청 중에는 연부연납을 신청할 수 없습니다 (§70② 단서)."
      >
        <div className="space-y-3 pt-1">
          <FieldCard
            label="희망 연부연납 기간"
            hint={
              maxYears === 15
                ? "1~15년(조특법 §30의6 가업승계 과세특례 증여재산, §71②2호가). 특례분과 일반분이 함께 있으면 기간이 달라 결과 화면에 일정표 대신 안내만 표시됩니다. 각 회분 분납세액이 1천만원 이하가 되면 자동으로 더 짧게 조정됩니다(§71② 단서)."
                : `1~5년(§71②2호나).${specialPre2024 ? " 가업승계 과세특례 15년은 2024. 1. 1. 이후 신고기한 내 신청분부터입니다(법률 제19932호 부칙 제5조)." : ""} 각 회분 분납세액이 1천만원 이하가 되면 자동으로 더 짧게 조정됩니다(§71② 단서).`
            }
          >
            <Select
              value={form.installmentYears}
              onValueChange={(v) => set({ installmentYears: v ?? "5" })}
            >
              <SelectTrigger data-testid="gift-installment-years">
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
          <div data-testid="gift-installment-permit-date">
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
