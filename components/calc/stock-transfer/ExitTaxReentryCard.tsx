"use client";

/**
 * 국외전출세를 납부한 주식의 취득가액 (소득세법 §118의17⑤) — ⑤ 입력 카드.
 *
 * 노출·비활성·전송·검증 술어는 `lib/calc/stock-exit-tax-reentry-form.ts` 하나다. 미리보기도 엔진과 같은 판정·문장을 쓴다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import { exitTaxReentryBlockedReason } from "@/lib/calc/stock-exit-tax-reentry-form";
import { isExitTaxReentryCardVisible } from "@/lib/calc/stock-exit-tax-reentry-form";
import { isReentryStudyFieldVisible } from "@/lib/calc/stock-exit-tax-reentry-form";
import { previewExitTaxReentry } from "@/lib/calc/stock-exit-tax-reentry-form";
import { STOCK_EXIT_TAX_2027 as X } from "@/lib/tax-engine/legal-codes/stock-exit-tax-2027";
import { exitTaxReentryMessage } from "@/lib/tax-engine/stock-transfer/stock-exit-tax-reentry";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

export function ExitTaxReentryCard({ form, onChange }: Props) {
  if (!isExitTaxReentryCardVisible(form)) return null;
  const blocked = exitTaxReentryBlockedReason(form);
  const preview = previewExitTaxReentry(form);
  return (
    <ToggleCard
      tone="amber"
      checked={form.exitTaxReentryOn}
      onCheckedChange={(v) => onChange({ exitTaxReentryOn: v })}
      title="국외전출세를 납부한 주식 (소득세법 §118의17⑤)"
      description="출국할 때 이 주식에 국외전출세를 납부했고, 출국일부터 5년(국외유학이면 10년)이 지난 뒤 2027.1.1. 이후에 다시 입국했으면 켜세요 — 실제 양도가액이 출국 당시 양도가액 이상이면 출국 당시 양도가액을 취득가액으로 합니다"
      // 이미 켠 상태는 언제나 끌 수 있어야 한다 — 범위 밖 사유는 아래 문장과 ⑧이 말한다
      disabled={blocked !== null && !form.exitTaxReentryOn}
      disabledReason={blocked ?? undefined}
      data-testid="et-reentry-toggle"
    >
      <div className="space-y-3">
        {blocked && <p className="text-xs text-rose-700 dark:text-rose-400">{blocked}</p>}
        <FieldCard label="출국일" required>
          <DateInput
            value={form.exitTaxReentryDepartureDate}
            onChange={(v) => onChange({ exitTaxReentryDepartureDate: v })}
            data-field="exitTaxReentryDepartureDate"
          />
        </FieldCard>
        <FieldCard label="재입국일" required hint="국내에 다시 입국해 거주자가 된 날입니다">
          <DateInput
            value={form.exitTaxReentryEntryDate}
            onChange={(v) => onChange({ exitTaxReentryEntryDate: v })}
            data-field="exitTaxReentryEntryDate"
          />
        </FieldCard>
        {isReentryStudyFieldVisible(form) && (
          <FieldCard
            label="유학으로 출국했나요?"
            required
            field="exitTaxReentryStudyAbroad"
            hint={`유학이면 기간이 5년이 아니라 10년입니다(${X.DEFERRAL_TERM_118_16_2}). 유학은 외국의 교육·연구·연수기관에서 6개월 이상 수학·연구·연수하는 것입니다(${X.STUDY_ABROAD_REG_2_1}). 출국한 뒤에 시작한 유학도 해당하는지는 확인 필요입니다`}
          >
            <RadioCardGroup<"yes" | "no">
              name="exitTaxReentryStudyAbroad"
              tone="amber"
              layout="inline"
              value={form.exitTaxReentryStudyAbroad}
              onChange={(v) => onChange({ exitTaxReentryStudyAbroad: v })}
              aria-label="유학 출국 여부"
              options={[
                { value: "yes", label: "유학", testId: "et-reentry-study-yes" },
                { value: "no", label: "유학 아님", testId: "et-reentry-study-no" },
              ]}
            />
          </FieldCard>
        )}
        <CurrencyInput
          label="출국 당시 1주당 양도가액"
          required
          hint="국외전출세를 신고할 때의 1주당 양도가액입니다. 출국 뒤 액면분할 등으로 주식수가 바뀌었으면 지금 주식수에 맞춘 금액을 입력하세요"
          value={form.exitTaxReentryPricePerShare}
          onChange={(v) => onChange({ exitTaxReentryPricePerShare: v })}
          data-testid="et-reentry-price"
        />
        <p className="text-xs text-muted-foreground">
          위 취득가액 칸은 그대로 입력하세요 — 요건에 맞지 않으면 그 금액으로 계산합니다.
        </p>
        {preview && (
          <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="et-reentry-preview">
            {exitTaxReentryMessage(preview)}
          </p>
        )}
      </div>
    </ToggleCard>
  );
}
