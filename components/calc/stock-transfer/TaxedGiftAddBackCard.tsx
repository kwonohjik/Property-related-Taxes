"use client";

/**
 * 과세받은 증여재산가액의 취득가액 가산·차감 (소득세법 시행령 §163⑩1호) — ⑤ 입력 카드.
 *
 * 노출·판정·미리보기는 `lib/calc/stock-taxed-gift-163-10-form.ts`(④ body + 엔진 leaf) 하나다.
 * 입력 순서 = 계산 순서: 적용 조문 → 가산·차감 → 금액 → 과세 대상 주식수 → 미리보기.
 * §45의3~§45의5 증여의제이익은 별도 카드(`DeemedProfit453Card`)다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TaxedGiftFormulaLines } from "@/components/calc/stock-transfer/TaxedGiftFormulaLines";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import { evaluateStockTaxedGiftForm } from "@/lib/calc/stock-taxed-gift-163-10-form";
import { TAXED_GIFT_PROVISION_LABEL } from "@/lib/calc/stock-taxed-gift-163-10-form";
import { TAXED_GIFT_DEFAULT_DIRECTION } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { TAXED_GIFT_DIRECTIONS } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { TAXED_GIFT_PROVISIONS } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import type { TaxedGiftProvision } from "@/lib/tax-engine/stock-transfer/types/stock-taxed-gift-163-10.types";
import type { TaxedGiftDirection } from "@/lib/tax-engine/stock-transfer/types/stock-taxed-gift-163-10.types";

interface Props {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

const PROVISION_DESCRIPTION: Record<TaxedGiftProvision, string> = {
  s41_3_5: "상장·합병상장에 따른 이익 (상증법 §41의3·§41의5)",
  s35: "특수관계인 가격 조정(취득측)에서 자동으로 더한 경우에는 고를 수 없습니다",
  other: "상증법 §3의2②·§33·§34·§36~§39·§39의2·§39의3·§40·§41의2·§41의4·§42·§42의2·§42의3",
};

const DIRECTION_LABEL: Record<TaxedGiftDirection, string> = { add: "가산 (더함)", subtract: "차감 (뺌)" };

export function TaxedGiftAddBackCard({ form, onChange }: Props) {
  const { visible, preview } = evaluateStockTaxedGiftForm(form);
  if (!visible) {
    // 켠 채로 방식·원인을 바꿔 숨은 경우 — 값은 남기되 전송·검증에서 빠진다는 사실을 한 줄로 알린다
    if (!form.taxedGiftOn) return null;
    return (
      <ToneCard tone="amber">
        <p className="text-xs" data-testid="tg163-hidden-note">
          과세받은 증여재산가액 가산·차감(소득세법 시행령 §163⑩1호) — 입력해 둔 금액은 이 방식에서는 반영하지 않습니다
        </p>
      </ToneCard>
    );
  }
  const direction = form.taxedGiftDirection || TAXED_GIFT_DEFAULT_DIRECTION; // 3중 패턴 default
  return (
    <ToggleCard
      tone="amber"
      checked={form.taxedGiftOn}
      onCheckedChange={(v) => onChange({ taxedGiftOn: v })}
      title="과세받은 증여재산가액 (가산·차감, 소득세법 시행령 §163⑩1호)"
      description="이 주식과 관련해 증여세(상속세)를 과세받은 증여재산가액(상장이익 등)이 있으면 켜세요 — 양도한 주식에 해당하는 부분을 취득가액에 더하거나 뺍니다. §45의3~§45의5 증여의제이익은 여기에 넣지 않습니다"
      data-testid="tg163-toggle"
      data-field="taxedGiftOn"
    >
      <div className="space-y-3">
        <FieldCard label="적용 조문" required field="taxedGiftProvision">
          <RadioCardGroup<TaxedGiftProvision>
            name="taxedGiftProvision"
            tone="amber"
            value={form.taxedGiftProvision}
            onChange={(v) => onChange({ taxedGiftProvision: v })}
            aria-label="적용 조문"
            options={TAXED_GIFT_PROVISIONS.map((v) => ({
              value: v,
              label: TAXED_GIFT_PROVISION_LABEL[v],
              description: PROVISION_DESCRIPTION[v],
              testId: `tg163-provision-${v}`,
            }))}
          />
        </FieldCard>
        {form.taxedGiftProvision === "other" && (
          <ToneCard tone="amber">
            <p className="text-xs" data-testid="tg163-other-relevance-notice">
              서울고등법원 2025누6217(2025.11.28.)은 그 증여세가 양도자산의 취득이나 가치증가분과 관련된 것인지에 따라 1호 적용 여부를
              판단했고, §37 부동산 무상사용이익은 취득가액에 가산하지 않았습니다(판결 확정 여부는 확인 필요) — 이 주식과 관련된 과세인지
              확인하세요
            </p>
          </ToneCard>
        )}
        <FieldCard label="가산·차감" required field="taxedGiftDirection">
          <RadioCardGroup<TaxedGiftDirection>
            name="taxedGiftDirection"
            tone="amber"
            layout="inline"
            value={direction}
            onChange={(v) => onChange({ taxedGiftDirection: v })}
            aria-label="가산·차감"
            options={TAXED_GIFT_DIRECTIONS.map((v) => ({ value: v, label: DIRECTION_LABEL[v], testId: `tg163-direction-${v}` }))}
          />
        </FieldCard>
        {direction === "subtract" && (
          <ToneCard tone="amber">
            <p className="text-xs" data-testid="tg163-subtract-notice">
              §41의3④ 환급의 감액 금액은 확인 필요 — 직접 확인한 금액을 입력하세요
            </p>
          </ToneCard>
        )}
        <CurrencyInput
          label="과세받은 증여재산가액"
          required
          hint="증여세(상속세)를 과세받은 가액 또는 그 증·감액의 총액입니다"
          value={form.taxedGiftAmount}
          onChange={(v) => onChange({ taxedGiftAmount: v })}
          data-testid="tg163-amount"
          data-field="taxedGiftAmount"
        />
        <FieldCard
          label="그 과세 대상 주식수"
          required
          hint="그 증여세(상속세) 과세 대상이 된 주식수입니다 — 양도분 안분의 분모"
          field="taxedGiftTargetShares"
        >
          <DecimalInput
            value={form.taxedGiftTargetShares}
            onChange={(v) => onChange({ taxedGiftTargetShares: v })}
            thousandSeparator
            data-testid="tg163-target-shares"
          />
        </FieldCard>
        {preview && (
          <div className="space-y-2 text-xs text-amber-800 dark:text-amber-200" data-testid="tg163-preview">
            <TaxedGiftFormulaLines
              amount={preview.amount}
              soldShares={preview.soldShares}
              targetShares={preview.targetShares}
              signedDelta={preview.signedDelta}
              acquisitionBefore={preview.acquisitionBefore}
              deltaLabel={preview.direction === "subtract" ? "취득가액에서 빼는 금액" : "취득가액에 더하는 금액"}
              beforeLabel={preview.hasOtherAddBacks ? "다른 가산을 더한 취득가액" : "입력한 취득가액"}
              totalLabel="취득가액"
              testIdPrefix="tg163-preview"
            />
          </div>
        )}
      </div>
    </ToggleCard>
  );
}
