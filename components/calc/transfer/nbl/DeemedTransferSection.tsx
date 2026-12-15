"use client";

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { NBL_DEEMED_NEWSPAPER_NOTICE, NBL_DEEMED_REPUBLICATION_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

type DeemedReason =
  | "none"
  | "auction"
  | "public_sale"
  | "kamco_consignment"
  | "newspaper_public_offering"
  | "republication";

// §168의14②·§83의5② 양도일 의제 사유. 의제일을 양도일로 보아 §168의6 기간기준만 재판정.
const DEEMED_OPTIONS: RadioCardOption<DeemedReason>[] = [
  { value: "none", label: "해당 없음", description: "실제 양도일 기준으로 기간기준 판정", testId: "nbl-deemed-none" },
  { value: "auction", label: "민사집행법 경매 (1호)", description: "최초 경매기일을 양도일로 의제", testId: "nbl-deemed-auction" },
  { value: "public_sale", label: "국세징수법 공매 (2호)", description: "최초 공매일을 양도일로 의제", testId: "nbl-deemed-public_sale" },
  { value: "kamco_consignment", label: "캠코 매각위임 (§83의5②1호)", description: "한국자산관리공사 매각위임일을 양도일로 의제", testId: "nbl-deemed-kamco" },
  { value: "newspaper_public_offering", label: "신문 매각공고 (§83의5②2호)", description: "일간신문 공고 + 시가 이하 + 대금 70% 6개월 후 결제 + 1년 내 계약 → 최초 공고일", testId: "nbl-deemed-newspaper" },
  { value: "republication", label: "매각 재공고 (§83의5②3호)", description: "매년 직전 매각가의 90% 이하로 재공고 + 재공고일부터 1년 내 계약 → 최초 공고일", testId: "nbl-deemed-republication" },
];

/**
 * §168의14② 양도일 의제 — 경매·공매·장기매각으로 양도 지연 시 의제일을 §168의6 기간기준 판정에만 적용.
 * 주택부수토지는 NblSectionContainer 게이트에서 제외 — 현행 엔진이 그 지목에서 양도일 의제를 읽지 않기 때문이다(2026-07-31 사용자 방침을 Q-3a (나)로 «유예만 반영»까지만 좁혔다 — 법령 구조 아님 · NBL2611-V2-C2 · D1).
 */
export function DeemedTransferSection({
  asset,
  onAssetChange,
}: {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}) {
  const reason = (asset.nblDeemedTransferReason || "none") as DeemedReason;
  return (
    <ToneCard
      tone="rose"
      title="양도일 의제 (경매·공매·장기매각)"
      titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §168의14②" label="§168의14②" />}
    >
      <p className="text-caption text-muted-foreground leading-snug">
        경매·공매·장기매각으로 양도가 지연된 경우, 해당 일자를 양도일로 보아 기간기준(§168의6)만 재판정합니다.
        양도차익·세율·도시지역·편입유예는 실제 양도일 기준으로 계산됩니다.
      </p>
      <RadioCardGroup
        name={`nbl-deemed-reason-${asset.assetId ?? "primary"}`}
        value={reason}
        onChange={(v) => onAssetChange({ nblDeemedTransferReason: v })}
        options={DEEMED_OPTIONS}
      />
      {(reason === "newspaper_public_offering" || reason === "republication") && (
        <ToneCard tone="amber">
          <p className="text-caption leading-snug" data-testid="nbl-deemed-offering-notice">
            {reason === "republication" ? NBL_DEEMED_REPUBLICATION_NOTICE : NBL_DEEMED_NEWSPAPER_NOTICE}
          </p>
        </ToneCard>
      )}
      {reason !== "none" && (
        <FieldCard
          field="nblDeemedTransferDate"
          label="의제 양도일"
          hint={
            reason === "republication"
              ? "재공고일이 아니라 최초 공고일"
              : "최초 경매기일·공매일·매각위임일·최초 공고일"
          }
        >
          <DateInput
            value={asset.nblDeemedTransferDate}
            onChange={(v) => onAssetChange({ nblDeemedTransferDate: v })}
          />
        </FieldCard>
      )}
    </ToneCard>
  );
}
