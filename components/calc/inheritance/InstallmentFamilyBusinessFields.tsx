"use client";

/**
 * 연부연납 — 가업상속재산분 입력 (상증법 §71②1호가목 · 상증령 §68②·③)
 *
 * 순서 = 계산 순서: 20년의 근거 → (공제 없이 가는 경우) §68③ 요건 → 기업상속재산가액 → 납부방식.
 * 판정은 `lib/calc/inheritance-installment-family-business.ts` 하나를 검증·결과 카드와 같이 쓴다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import {
  installmentFbAutoValue,
  installmentFbNeedsValue,
  installmentFbRequirementIssues,
  installmentFbUnmet,
  type InstallmentFbRequirementsForm,
} from "@/lib/calc/inheritance-installment-family-business";
import { isManualItemActive } from "@/lib/calc/inheritance-deduction-checklist";
import { installmentFbShareThresholdPercent } from "@/lib/tax-engine/credits/installment-family-business";
import { deductsFamilyBusinessSecuredDebt } from "@/lib/tax-engine/deductions/family-business-value";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import type { FormSet, FormState } from "./shared";

function SubTitle({ children }: { children: string }) {
  return <p className="mb-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{children}</p>;
}

export function InstallmentFamilyBusinessFields({ form, set }: { form: FormState; set: FormSet }) {
  const req = form.installmentFbRequirements;
  const setReq = (patch: Partial<InstallmentFbRequirementsForm>) =>
    set({ installmentFbRequirements: { ...req, ...patch } });
  const byRequirements = form.installmentFbBasis === "requirements";
  const needsValue = installmentFbNeedsValue(form);
  const autoValue = needsValue ? installmentFbAutoValue(form) : 0;
  const isCorporate = req.businessType !== "individual";
  const canJudge = byRequirements && isRealIsoDate(form.deathDate);
  const requirementIssues = canJudge ? installmentFbRequirementIssues(form) : [];
  const unmet = canJudge ? installmentFbUnmet(form) : null;
  // 공제 항목에 값이 있으면 공제액이 계산될 수 있고, 그때는 공제가 근거가 된다(아래 요건은 쓰지 않는다)
  const deductionItemOn = isManualItemActive(form, "familyBusiness");

  return (
    <div className="space-y-3 pt-1" data-testid="installment-fb-fields">
      <div>
        <SubTitle>가업상속재산분 20년의 근거</SubTitle>
        <RadioCardGroup
          name="installment-fb-basis"
          aria-label="가업상속재산분 20년의 근거"
          tone="emerald"
          value={form.installmentFbBasis}
          onChange={(v) => set({ installmentFbBasis: v })}
          options={[
            {
              value: "deduction",
              label: "가업상속공제를 받음",
              hint: "위 공제 단계에서 계산된 가업상속공제액이 0원이면 전액 일반 상속재산으로 계산합니다.",
              testId: "installment-fb-basis-deduction",
            },
            {
              value: "requirements",
              label: "공제 없이 요건 충족 (상증령 §68③)",
              hint: "공제를 받지 않아도 아래 요건을 모두 갖춘 중소기업·중견기업 상속이면 20년이 됩니다.",
              testId: "installment-fb-basis-requirements",
            },
          ]}
        />
      </div>

      {byRequirements && (
        <ToneCard tone="violet" title="상증령 §68③ 요건" bodyClassName="space-y-3">
          <ToggleCard
            tone="violet"
            size="sm"
            title="중소기업 또는 중견기업"
            description="조세특례제한법 시행령 제2조제1항 중소기업 또는 제9조제4항 중견기업"
            checked={req.isSmeOrMedium}
            onCheckedChange={(v) => setReq({ isSmeOrMedium: v })}
          />
          <RadioCardGroup
            name="installment-fb-business-type"
            aria-label="기업 종류"
            tone="violet"
            layout="inline"
            value={req.businessType}
            onChange={(v) => setReq({ businessType: v })}
            options={[
              { value: "individual", label: "개인기업" },
              { value: "unlisted", label: "비상장법인" },
              { value: "listed", label: "거래소 상장법인" },
            ]}
          />
          {isCorporate && (
            <>
              <FieldCard
                label="최대주주등 지분율"
                hint={`피상속인과 특수관계인의 지분을 더한 비율. 피상속인이 최대주주등이고 ${installmentFbShareThresholdPercent(req.businessType)}% 이상이어야 합니다.`}
              >
                <DecimalInput
                  value={req.sharePercent}
                  onChange={(v) => setReq({ sharePercent: v })}
                  unit="%"
                  data-testid="installment-fb-share"
                  aria-label="최대주주등 지분율"
                />
              </FieldCard>
              <div data-testid="installment-fb-share-since">
                <FieldCard
                  label="지분 보유 시작일"
                  hint="그 비율 이상을 끊김 없이 보유하기 시작한 날. 상속개시일까지 5년 이상이어야 합니다."
                >
                  <DateInput value={req.shareHeldSince} onChange={(v) => setReq({ shareHeldSince: v })} />
                </FieldCard>
              </div>
            </>
          )}
          <div data-testid="installment-fb-managed-since">
            <FieldCard
              label="경영을 시작한 날"
              hint="피상속인이 그 기업을 끊김 없이 경영하기 시작한 날. 상속개시일까지 5년 이상이어야 하고, 영위기간도 이 날부터 셉니다."
            >
              <DateInput value={req.managedSince} onChange={(v) => setReq({ managedSince: v })} />
            </FieldCard>
          </div>
          <div data-testid="installment-fb-ceo-from">
            <FieldCard
              label="대표이사 재직 시작일"
              hint="개인기업은 대표자. 영위기간의 30% 이상, 5년 이상 재직 후 상속인 승계, 최근 5년 중 3년 이상 중 하나면 됩니다."
            >
              <DateInput value={req.ceoFrom} onChange={(v) => setReq({ ceoFrom: v })} />
            </FieldCard>
          </div>
          <div data-testid="installment-fb-ceo-to">
            <FieldCard label="대표이사 재직 종료일 (선택)" hint="상속개시일까지 재직했으면 비워 두세요.">
              <DateInput value={req.ceoTo} onChange={(v) => setReq({ ceoTo: v })} />
            </FieldCard>
          </div>
          <ToggleCard
            tone="violet"
            size="sm"
            title="상속인이 대표이사를 이어받아 상속개시일까지 계속 재직"
            description="피상속인의 재직 기간이 5년 이상일 때 재직 요건을 채웁니다."
            checked={req.heirSucceededCeo}
            onCheckedChange={(v) => setReq({ heirSucceededCeo: v })}
          />
          <p className="text-caption text-muted-foreground">
            상속인 요건 — 상속인의 배우자가 아래 세 가지를 모두 갖추면 상속인이 갖춘 것으로 봅니다. 그때도 켜세요.
          </p>
          <ToggleCard
            tone="violet"
            size="sm"
            title="상속개시일 현재 18세 이상"
            checked={req.heirIsAdult}
            onCheckedChange={(v) => setReq({ heirIsAdult: v })}
          />
          <ToggleCard
            tone="violet"
            size="sm"
            title="상속세 신고기한까지 임원으로 취임"
            checked={req.heirOfficerByDeadline}
            onCheckedChange={(v) => setReq({ heirOfficerByDeadline: v })}
          />
          <ToggleCard
            tone="violet"
            size="sm"
            title="신고기한부터 2년 이내에 대표이사로 취임"
            description="개인기업은 대표자"
            checked={req.heirCeoWithinTwoYears}
            onCheckedChange={(v) => setReq({ heirCeoWithinTwoYears: v })}
          />
          {unmet && (
            <ToneCard tone={requirementIssues.length === 0 && unmet.length === 0 ? "emerald" : "amber"}>
              <p className="text-xs" data-testid="installment-fb-requirements-status">
                {requirementIssues.length > 0
                  ? `아직 요건을 판정할 수 없습니다 — ${requirementIssues.join(" ")}`
                  : unmet.length === 0
                    ? "요건을 모두 갖췄습니다 — 가업상속재산분을 20년으로 계산합니다."
                    : `갖추지 못한 요건: ${unmet.join(" · ")} — ${
                        deductionItemOn
                          ? "가업상속공제액이 0원이면 전액 일반 상속재산으로 계산합니다."
                          : "전액 일반 상속재산으로 계산합니다."
                      }`}
              </p>
              {deductionItemOn && (
                <p className="text-caption">
                  가업상속공제 항목이 켜져 있습니다. 공제액이 계산되면 그 공제를 근거로 나누고 이 요건은 쓰지 않습니다.
                </p>
              )}
            </ToneCard>
          )}
        </ToneCard>
      )}

      {needsValue && (
        <FieldCard
          label="기업상속재산가액"
          hint={
            autoValue > 0
              ? `비워 두면 ${autoValue.toLocaleString("ko-KR")}원(가업상속재산가액 칸 또는 「가업상속 재산」 표시 자산의 합)을 씁니다. 공제액이 아니라 공제 전 가액입니다.`
              : `요건을 갖춘 상속인이 받는 사업용 자산${deductsFamilyBusinessSecuredDebt(form.deathDate) ? "(담보채무를 뺀 가액)" : ""} 또는 주식(사업무관자산 비율을 뺀 가액). 공제액이 아니라 공제 전 가액입니다.`
          }
        >
          <CurrencyInput
            label="기업상속재산가액"
            hideLabel
            value={form.installmentFbBusinessValue}
            onChange={(v) => set({ installmentFbBusinessValue: v })}
          />
        </FieldCard>
      )}

      <div>
        <SubTitle>가업상속 납부방식</SubTitle>
        <RadioCardGroup
          lawLinks="상증법"
          name="installment-fb-mode"
          tone="emerald"
          layout="inline"
          value={form.installmentFbMode}
          onChange={(v) => set({ installmentFbMode: v })}
          options={[
            {
              value: "straight20",
              label: "20년 균등",
              hint: "허가일부터 20년간 매년 균등 분할 (21분의 1)",
            },
            {
              value: "grace10",
              label: "10년 거치 + 10년",
              hint: "허가 후 10년 거치(가산금만) 후 10년간 원금 분할",
            },
          ]}
        />
        <p className="mt-1 text-caption text-muted-foreground">
          각 회분이 1천만원 이하가 되면 기간을 자동으로 줄입니다(§71② 단서).
        </p>
      </div>
    </div>
  );
}
