"use client";

/**
 * ⑤ 양도측 — 거래 상대방·시가 (소득세법 §96③ 고가양도 양도가액 조정)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.3 (PR-4)
 * 위치: ② 양도정보의 양도가액 칸 바로 뒤(계산 순서 = 화면 순서 — 양도가액을 정한 뒤 상대방과 시가로 조정한다).
 *
 * - 범위(구조) 판정은 ⑧·⑫·route와 같은 술어다(`relatedPartyFormScope`). 범위 밖이면 입력칸 대신 이유 한 줄.
 *   이미 고른 상대방이 남아 있으면(⑧이 막는다) 라디오를 그려 「해당 없음」으로 되돌릴 길을 둔다.
 * - 시가 자동 채움 없음 · 미입력은 ⑧ 오류(자동 안분 fallback 금지). 정당한 사유·소득처분은 3-state(모름 = 조정 안 함 + 확인 필요).
 * - 함께 양도하는 자산 카드(첫 자산이 아님)에는 그리지 않는다 — ④가 첫 자산만 싣는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { rpCounterpartyOf } from "@/lib/stores/calc-wizard-asset-related-party-price";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BargainGiftHistoryPicker } from "@/components/calc/shared/BargainGiftHistoryPicker";
import type { RelatedPartyPrefill } from "@/lib/calc/bargain-gift-history";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type {
  RelatedPartyCounterparty,
  RelatedPartyFact,
  RelatedPartyJustifiableReason,
} from "@/lib/tax-engine/related-party-price-adjustment";
import { relatedPartySaleAsksDisposition, type RelatedPartyBodyKey } from "@/lib/calc/related-party-price-scope";
import { isUnrelatedCounterparty } from "@/lib/tax-engine/related-party-price-adjustment";
import { CounterpartyRadio, RelatedPartyPreview, ScopeNote, TriStateRadio } from "./related-party-price/RelatedPartyFields";
import { useRelatedPartyFormScope } from "./related-party-price/use-related-party-form-scope";

const SALE_KEYS: readonly RelatedPartyBodyKey[] = ["rpSaleCounterparty", "rpSaleMarketValue", "rpSaleJustifiableReason", "rpSaleCorpDisposition"];

const COUNTERPARTY_OPTIONS: RadioCardOption<RelatedPartyCounterparty>[] = [
  { value: "none", label: "해당 없음", description: "일반 거래 — 양도가액을 조정하지 않습니다" },
  { value: "related_corp", label: "특수관계법인", description: "특수관계인에 해당하는 법인에 양도 (소득세법 §96③1호)" },
  { value: "related_person", label: "특수관계인(개인)", description: "배우자·친족 등 개인 특수관계인에게 양도 (§96③2호)" },
  { value: "unrelated", label: "특수관계 없는 개인", description: "특수관계 없는 개인에게 양도 (§96③2호 · 상증법 §35②)" },
  { value: "unrelated_corp", label: "특수관계 없는 법인", description: "특수관계 없는 법인에 양도 (§96③2호 · 2026.1.1. 이후 양도는 나목 처분 여부 확인)" },
];

const REASON_OPTIONS: RadioCardOption<RelatedPartyJustifiableReason>[] = [
  { value: "none", label: "정당한 사유 없음" },
  { value: "exists", label: "정당한 사유 있음" },
  { value: "unknown", label: "모름" },
];

const DISPOSITION_OPTIONS: RadioCardOption<RelatedPartyFact>[] = [
  { value: "yes", label: "처분금액 있음" },
  { value: "no", label: "처분금액 없음" },
  { value: "unknown", label: "모름" },
];

/** 특수관계 없는 법인 + 2026.1.1. 이후 양도 — 소득세법 §96③2호 나목 · 시행령 §161의3(배당·기타소득 처분금액) */
const UNRELATED_CORP_DISPOSITION_LABEL = "법인세법상 배당·기타소득으로 처분된 금액 (소득세법 §96③2호 나목 · 시행령 §161의3)";

/** 시가의 평가 근거는 상대방에 따라 다르다 — 1호(특수관계법인)는 법인세법 §52, 2호는 상증법 §60~§66 */
const SALE_MARKET_HINT = {
  related_corp: "양도 당시 시가 — 법인세법 §52에 따른 시가를 직접 입력합니다",
  other: "양도 당시 시가 — 상증법 §60~§66에 따라 평가한 가액을 직접 입력합니다",
} as const;

/** 필수 입력 누락은 ⑧이 단계 이동 때 알린다 — 칸을 고르자마자 빨갛게 띄우지 않는다. */
const REQUIRED_CODES = new Set([
  "market_value_required",
  "corp_disposition_required",
  "justifiable_reason_required",
  "gift_taxed_required",
  "corp_disposition_amount_required",
]);

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 첫 자산 카드인가 — 아니면 그리지 않는다(④가 첫 자산만 싣는다) */
  isPrimary: boolean;
}

export function RelatedPartySalePriceSection({ asset, onChange, isPrimary }: Props) {
  const scope = useRelatedPartyFormScope();
  if (!isPrimary) return null;

  const cp = rpCounterpartyOf(asset.rpSaleCounterparty);
  const structure = scope.commonIssue;
  const evalIssue = scope.evaluation?.issues.find((i) => SALE_KEYS.includes(i.path) && !REQUIRED_CODES.has(i.code));
  const adj = structure ? undefined : scope.evaluation?.sale;
  // 이력으로 채운 값(상대방·시가)을 사용자가 직접 고치면 출처 배지를 지운다(onChange 핸들러 — effect 미러링 아님)
  const edit = (patch: Partial<AssetForm>) => onChange({ ...patch, rpSaleHistorySource: undefined });
  const asksDisposition = relatedPartySaleAsksDisposition(cp, scope.body?.transferDate);
  const pick = (p: RelatedPartyPrefill) =>
    onChange({
      rpSaleCounterparty: p.counterparty,
      rpSaleMarketValue: p.marketValue,
      rpSaleHistorySource: p.source,
    });

  if (structure && cp === "none") {
    return (
      <ScopeNote tone="emerald" title="거래 상대방·시가 — 이 구조에서는 자동 조정을 지원하지 않음" testId="rp-sale-unsupported">
        {structure.message}
      </ScopeNote>
    );
  }

  return (
    <ToneCard
      tone="emerald"
      title="거래 상대방 · 시가 (특수관계 고가양도 양도가액 조정)"
      titleExtra={<LawArticleModal legalBasis="소득세법 §96③" label="§96③" />}
      className="space-y-3"
    >
      <div data-testid="rp-sale-section" className="space-y-3">
        {!structure && <BargainGiftHistoryPicker side="sale" source={asset.rpSaleHistorySource} onPick={pick} />}
        <CounterpartyRadio
          name="rpSaleCounterparty"
          tone="emerald"
          value={cp}
          onChange={(v) => edit({ rpSaleCounterparty: v })}
          options={COUNTERPARTY_OPTIONS}
          dataField="rpSaleCounterparty"
          ariaLabel="양도 거래 상대방"
        />
        {structure && (
          <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="rp-sale-structure-issue">
            {structure.message}
          </p>
        )}
        {!structure && cp !== "none" && (
          <>
            <CurrencyInput
              label="양도 당시 시가 (원)"
              value={asset.rpSaleMarketValue ?? ""}
              onChange={(v) => edit({ rpSaleMarketValue: v })}
              required
              hint={SALE_MARKET_HINT[cp === "related_corp" ? "related_corp" : "other"]}
              data-field="rpSaleMarketValue"
              data-testid="rp-sale-market-value"
            />
            {isUnrelatedCounterparty(cp) && (
              <TriStateRadio<RelatedPartyJustifiableReason>
                name="rpSaleJustifiableReason"
                tone="emerald"
                label="거래관행상 정당한 사유 (상증법 §35②)"
                value={asset.rpSaleJustifiableReason ?? ""}
                onChange={(v) => onChange({ rpSaleJustifiableReason: v })}
                options={REASON_OPTIONS}
                dataField="rpSaleJustifiableReason"
              />
            )}
            {asksDisposition && (
              <TriStateRadio<RelatedPartyFact>
                name="rpSaleCorpDisposition"
                tone="emerald"
                label={cp === "related_corp" ? "법인세법 §67에 따라 상여·배당 등으로 처분된 금액" : UNRELATED_CORP_DISPOSITION_LABEL}
                value={asset.rpSaleCorpDisposition ?? ""}
                onChange={(v) => onChange({ rpSaleCorpDisposition: v })}
                options={DISPOSITION_OPTIONS}
                dataField="rpSaleCorpDisposition"
              />
            )}
            {evalIssue && (
              <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="rp-sale-issue">
                {evalIssue.message}
              </p>
            )}
            {adj && <RelatedPartyPreview adj={adj} tone="emerald" testId="rp-sale-preview" />}
          </>
        )}
      </div>
    </ToneCard>
  );
}
