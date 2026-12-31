"use client";

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isFormFamilySale } from "@/lib/calc/acquisition-family-sale-fields";
import { ACQUISITION_FAMILY_SALE as L } from "@/lib/tax-engine/legal-codes";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/** 매매 — 매도인과의 관계와 지급이 증명되는 금액 (「지방세법」 §7⑪ 증여 간주) */
export function FamilySaleSection({ form, set }: Props) {
  const on = isFormFamilySale(form);
  return (
    <ToneCard tone="amber" title="매도인과의 관계" bodyClassName="space-y-3">
      <p className="text-xs text-muted-foreground">
        배우자·직계존비속에게서 사면 증여로 봅니다. 대가를 지급한 사실이 증명되면 유상취득입니다 ({L.DEEMED_GIFT}). 사위·며느리·계부모·형제자매는 이 규정의 대상이 아니므로 「해당 없음」을 고르세요.
      </p>
      <RadioCardGroup
        tone="amber"
        layout="stack"
        name="saleSellerRelation"
        value={form.saleSellerRelation}
        onChange={(v) => set("saleSellerRelation", v)}
        options={[
          { value: "", label: "해당 없음", testId: "sale-seller-none" },
          { value: "spouse", label: "배우자", testId: "sale-seller-spouse" },
          { value: "lineal_ascendant", label: "직계존속 — 부모·조부모", testId: "sale-seller-ascendant" },
          { value: "lineal_descendant", label: "직계비속 — 자녀·손자녀", testId: "sale-seller-descendant" },
        ]}
      />
      {on && (
        <div className="space-y-3" data-testid="family-sale-fields">
          <FieldCard
            label="지급이 증명되는 금액"
            hint={`거래금액 중 본인이 지급한 사실을 증빙으로 증명할 수 있는 금액 · 비워 두면 전체를 증여로 계산합니다 (${L.PAYMENT_PROOF})`}
            unit="원"
            stacked
          >
            <CurrencyInput label="" hideLabel hideUnit value={form.saleProvenPayment} onChange={(v) => set("saleProvenPayment", v)} data-testid="sale-proven-payment" />
          </FieldCard>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            <li>인정되는 자금: 취득자 본인의 소득, 본인 재산을 처분하거나 담보로 제공한 금액, 이미 상속세·증여세를 과세(비과세·감면 포함)받았거나 신고한 상속·수증 재산, 그 밖에 이에 준하는 것 ({L.PAYMENT_PROOF} 각 목).</li>
            <li>매매계약 전에 보낸 돈이나 취득자의 배우자가 지급한 돈은 인정하지 않은 결정이 있습니다 (조세심판원 2025방1605).</li>
            <li data-testid="family-sale-deposit-notice">
              전세보증금을 넘겨받아 대금과 상계한 금액은 결론이 엇갈립니다 — 유상으로 본 사례(서울고등법원 2023누43909, 조세심판원 2019지3748)와 증여로 본 사례(행정안전부 지방세운영-279, 조세심판원 2022지0283·2024지1090)가 모두 있어 확인 필요입니다. 이 금액을 증명되는 금액에 넣을지는 직접 정하세요.
            </li>
            <li>2026.1.1. 이후 취득은 증명된 금액과 시가의 차액이 3억원 이상이거나 시가의 30% 이상이면 전체를 증여로 봅니다 ({L.LOW_PRICE_TYPE}). 2025.12.31. 이전 취득은 증명된 금액만 유상으로 나눕니다.</li>
          </ul>
          <FieldCard
            label="시가인정액 (감정가액·매매사례가액 등)"
            hint="저가 거래인지 판정하는 기준 · 비워 두면 거래금액과 시가표준액 중 큰 금액을 시가로 봅니다"
            unit="원"
            stacked
          >
            <CurrencyInput label="" hideLabel hideUnit value={form.marketValue} onChange={(v) => set("marketValue", v)} data-testid="family-sale-market-value" />
          </FieldCard>
          {form.propertyType === "housing" && (
            <p className="text-xs text-muted-foreground">일부 지분만 취득하면 「감면 확인」 단계의 「지분 취득」에 지분율을 입력하세요. 2026.6.1. 이후 취득은 차액 3억원을 전체 지분으로 환산해 판정합니다.</p>
          )}
        </div>
      )}
    </ToneCard>
  );
}

/** 주택 외 저가 거래 — 취득 지분율 (영 §11의3·§18의2 지분 환산) */
export function PriceGapShareField({ form, set }: Props) {
  return (
    <FieldCard
      label="취득 지분율 (0~1)"
      hint="전부 취득하면 1 · 2026.6.1. 이후 취득은 시가와의 차액 3억원을 전체 지분으로 환산해 판정합니다. 금액 칸은 모두 취득한 지분 기준으로 입력합니다"
      stacked
    >
      <DecimalInput value={form.acquisitionOwnershipShare} onChange={(v) => set("acquisitionOwnershipShare", v)} unit="" data-testid="price-gap-share" />
    </FieldCard>
  );
}
