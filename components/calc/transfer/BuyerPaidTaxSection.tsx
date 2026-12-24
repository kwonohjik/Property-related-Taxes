"use client";

/**
 * ⑤ 매수자 부담 양도소득세 합산 — ② 양도정보의 양도가액 칸 바로 뒤 (계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.6)
 *
 * - 범위 판정은 ⑧·⑫·route와 같은 술어다(`buyerPaidTaxStructureMessage`에 ④ 본문을 넣는다). 범위 밖 + 꺼짐이면 이유 한 줄.
 *   이미 켠 값이 남아 있으면(⑧이 막는다) 토글을 그려 끌 길을 둔다.
 * - 부담세액은 양도가액 칸에 써 넣지 않는다 — 다시 계산하면 두 번 더해진다. 화면은 매매대금을 그대로 두고 route가 더한다.
 */
import { usePathname } from "next/navigation";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { BuyerPaidTaxScope } from "@/lib/tax-engine/transfer-buyer-paid-tax";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { buyerPaidTaxModeOf } from "@/lib/tax-engine/transfer-buyer-paid-tax";
import { BUYER_PAID_TAX_SCOPE_LABELS, buyerPaidTaxBasis } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE, buyerPaidTaxStructureMessage } from "@/lib/calc/buyer-paid-tax-scope";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { ScopeNote } from "./related-party-price/RelatedPartyFields";
import { useRelatedPartyFormScope } from "./related-party-price/use-related-party-form-scope";

const SCOPE_OPTIONS: RadioCardOption<BuyerPaidTaxScope>[] = [
  { value: "with_surtaxes", label: BUYER_PAID_TAX_SCOPE_LABELS.with_surtaxes },
  { value: "income_only", label: BUYER_PAID_TAX_SCOPE_LABELS.income_only },
];

const TITLE = "매수자가 양도소득세를 부담하기로 약정했습니다";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 첫 자산 카드인가 — 다른 카드에는 켠 값이 남아 있을 때만 그린다(끌 수 있게) */
  isPrimary: boolean;
}

export function BuyerPaidTaxSection({ asset, onChange, isPrimary }: Props) {
  const { body } = useRelatedPartyFormScope();
  const inMulti = usePathname()?.includes("/multi") ?? false;
  const on = asset.buyerPaysTransferTax === true;
  if (!isPrimary && !on) return null;

  const issue = inMulti ? MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE : body ? buyerPaidTaxStructureMessage(body) : null;
  if (issue && !on) {
    return (
      <ScopeNote tone="emerald" title="매수자가 부담하는 양도소득세 — 이 구조에서는 자동으로 더하지 않음" testId="buyer-paid-tax-unsupported">
        {issue}
      </ScopeNote>
    );
  }

  // 양도일에 따라 전부 합산·1회 합산이 갈린다 — 엔진과 같은 경계. 양도일이 없으면 해석 번호를 적지 않는다.
  const transferDate = body?.transferDate ? toOptionalDate(body.transferDate) : undefined;
  const basis = transferDate ? ` (${buyerPaidTaxBasis({ mode: buyerPaidTaxModeOf(transferDate) })})` : "";

  return (
    <div data-testid="buyer-paid-tax-section" data-field="buyerPaysTransferTax">
      <ToggleCard
        tone="emerald"
        title={TITLE}
        description={`매수자가 부담하는 세액을 양도가액에 더해 계산합니다${basis}`}
        checked={on}
        onCheckedChange={(v) => onChange({ buyerPaysTransferTax: v })}
        data-testid="buyer-paid-tax-toggle"
      >
        <div className="space-y-3">
          {issue ? (
            <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="buyer-paid-tax-issue">
              {issue}
            </p>
          ) : (
            <>
              <div className="space-y-1.5" data-field="buyerPaidTaxScope">
                <p className="text-sm font-medium">매수자가 부담하는 세금</p>
                <RadioCardGroup<BuyerPaidTaxScope>
                  name="buyerPaidTaxScope"
                  tone="emerald"
                  layout="stack"
                  columns={2}
                  value={asset.buyerPaidTaxScope ?? ""}
                  onChange={(v) => onChange({ buyerPaidTaxScope: v })}
                  options={SCOPE_OPTIONS}
                  data-testid="buyer-paid-tax-scope"
                  aria-label="매수자가 부담하는 세금"
                />
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                <li>양도가액 칸에는 매매대금만 넣으세요. 부담세액은 계산할 때 더합니다. 이미 더한 금액을 넣었다면 매매대금으로 고치세요.</li>
                <li>정해진 금액만 부담하기로 했으면 이 칸을 끄고 그 금액을 양도가액에 더하세요.</li>
              </ul>
            </>
          )}
        </div>
      </ToggleCard>
    </div>
  );
}
