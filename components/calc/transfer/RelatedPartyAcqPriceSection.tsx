"use client";

/**
 * ⑤ 취득측 — 거래 상대방·시가 (소득세법 시행령 §163⑩ 저가양수 취득가액 가산)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.3 (PR-4)
 * 위치: ③ 취득정보의 취득원인·취득일·취득가액 칸 뒤(실제 지급한 대가를 정한 뒤 상대방과 시가로 가산한다).
 *
 * - 취득원인이 매매이고 실지거래가액으로 취득가액을 정하는 자산만 받는다(`relatedPartyAcquisitionStructureIssue`) — 상속·증여·이월과세·환산 등은
 *   섹션을 그리지 않는다(환산·감정·매매사례 모드만 이유를 한 줄 알린다). 양도측 섹션이 이미 구조 사유를 알리므로 여기서는 반복하지 않는다.
 * - 첫 자산만(④가 첫 자산만 싣는다). 시가 자동 채움 없음 · 증여세 과세 여부·정당한 사유·소득처분은 3-state(모름 = 조정 안 함 + 확인 필요).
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
import type { RelatedPartyBodyKey } from "@/lib/calc/related-party-price-scope";
import { isUnrelatedCounterparty } from "@/lib/tax-engine/related-party-price-adjustment";
import { CounterpartyRadio, RelatedPartyPreview, ScopeNote, TriStateRadio } from "./related-party-price/RelatedPartyFields";
import { useRelatedPartyFormScope } from "./related-party-price/use-related-party-form-scope";

const ACQ_KEYS: readonly RelatedPartyBodyKey[] = [
  "rpAcqCounterparty",
  "rpAcqMarketValue",
  "rpAcqJustifiableReason",
  "rpAcqGiftTaxed",
  "rpAcqCorpDisposition",
  "rpAcqCorpDispositionAmount",
];

const COUNTERPARTY_OPTIONS: RadioCardOption<RelatedPartyCounterparty>[] = [
  { value: "none", label: "해당 없음", description: "일반 거래 — 취득가액을 가산하지 않습니다" },
  { value: "related_corp", label: "특수관계법인", description: "특수관계인에 해당하는 법인에서 취득 (영 §163⑩2호)" },
  { value: "related_person", label: "특수관계인(개인)", description: "개인 특수관계인에게서 시가보다 낮게 취득 (영 §163⑩1호)" },
  { value: "unrelated", label: "특수관계 없는 개인", description: "특수관계 없는 개인에게서 시가보다 낮게 취득 (영 §163⑩1호 · 상증법 §35②)" },
  { value: "unrelated_corp", label: "특수관계 없는 법인", description: "특수관계 없는 법인에서 시가보다 낮게 취득 (영 §163⑩1호 · 상증법 §35②)" },
];

const REASON_OPTIONS: RadioCardOption<RelatedPartyJustifiableReason>[] = [
  { value: "none", label: "정당한 사유 없음" },
  { value: "exists", label: "정당한 사유 있음" },
  { value: "unknown", label: "모름" },
];

const GIFT_TAXED_OPTIONS: RadioCardOption<RelatedPartyFact>[] = [
  { value: "yes", label: "증여세 과세받음" },
  { value: "no", label: "증여세 과세받지 않음" },
  { value: "unknown", label: "모름" },
];

const DISPOSITION_OPTIONS: RadioCardOption<RelatedPartyFact>[] = [
  { value: "yes", label: "처분금액 있음" },
  { value: "no", label: "처분금액 없음" },
  { value: "unknown", label: "모름" },
];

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

export function RelatedPartyAcqPriceSection({ asset, onChange, isPrimary }: Props) {
  const scope = useRelatedPartyFormScope();
  if (!isPrimary) return null;

  const cp = rpCounterpartyOf(asset.rpAcqCounterparty);
  // 취득가액이 아직 비어 있는 것(`acq_price_required`)은 막지 않는다 — 라디오는 보이고 ⑧이 취득가액 입력을 요구한다.
  const rawIssue = scope.acquisitionIssue;
  const structure = rawIssue && rawIssue.code !== "acq_price_required" ? rawIssue : null;
  const evalIssue = scope.evaluation?.issues.find((i) => ACQ_KEYS.includes(i.path) && !REQUIRED_CODES.has(i.code));
  const adj = structure ? undefined : scope.evaluation?.purchase;
  // 이력으로 채운 값(상대방·시가)을 사용자가 직접 고치면 출처 배지를 지운다(onChange 핸들러 — effect 미러링 아님)
  const edit = (patch: Partial<AssetForm>) => onChange({ ...patch, rpAcqHistorySource: undefined });
  const pick = (p: RelatedPartyPrefill) =>
    onChange({
      rpAcqCounterparty: p.counterparty,
      rpAcqMarketValue: p.marketValue,
      rpAcqHistorySource: p.source,
    });

  if (structure && cp === "none") {
    // 환산·감정·매매사례 취득은 이유를 알린다. 구조 사유(양도측이 이미 알림)·상속·증여 등 취득원인은 해당 없는 자산이라 조용하다.
    if (structure.code !== "acq_mode") return null;
    return (
      <ScopeNote tone="amber" title="거래 상대방·시가 — 이 취득가액 방식에서는 자동 가산을 지원하지 않음" testId="rp-acq-unsupported">
        {structure.message}
      </ScopeNote>
    );
  }

  return (
    <ToneCard
      tone="amber"
      title="거래 상대방 · 시가 (특수관계 저가양수 취득가액 가산)"
      titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §163⑩" label="영 §163⑩" />}
      className="space-y-3"
    >
      <div data-testid="rp-acq-section" className="space-y-3">
        {!structure && <BargainGiftHistoryPicker side="purchase" source={asset.rpAcqHistorySource} onPick={pick} />}
        <CounterpartyRadio
          name="rpAcqCounterparty"
          tone="amber"
          value={cp}
          onChange={(v) => edit({ rpAcqCounterparty: v })}
          options={COUNTERPARTY_OPTIONS}
          dataField="rpAcqCounterparty"
          ariaLabel="취득 거래 상대방"
        />
        {structure && (
          <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="rp-acq-structure-issue">
            {structure.message}
          </p>
        )}
        {!structure && cp !== "none" && (
          <>
            <p className="text-caption text-muted-foreground">
              {cp === "related_corp"
                ? "취득가액 칸에는 실제 지급한 대가만 입력하세요 — 법인세법 §67 처분금액은 계산에서 더합니다."
                : "취득가액 칸에는 실제 지급한 대가만 입력하세요 — 증여재산가액은 계산에서 더합니다."}
            </p>
            <CurrencyInput
              label={cp === "related_corp" ? "취득 당시 시가 (원, 선택)" : "취득 당시 시가 (원)"}
              value={asset.rpAcqMarketValue ?? ""}
              onChange={(v) => edit({ rpAcqMarketValue: v })}
              required={cp !== "related_corp"}
              hint={
                cp === "related_corp"
                  ? "취득 당시 시가 — 특수관계법인에서 취득하면 처분금액을 더하므로 취득가액 계산에는 쓰이지 않습니다"
                  : "취득 당시 시가 — 상증법 §60~§66에 따라 평가한 가액을 직접 입력합니다"
              }
              data-field="rpAcqMarketValue"
              data-testid="rp-acq-market-value"
            />
            {isUnrelatedCounterparty(cp) && (
              <TriStateRadio<RelatedPartyJustifiableReason>
                name="rpAcqJustifiableReason"
                tone="amber"
                label="거래관행상 정당한 사유 (상증법 §35②)"
                value={asset.rpAcqJustifiableReason ?? ""}
                onChange={(v) => onChange({ rpAcqJustifiableReason: v })}
                options={REASON_OPTIONS}
                dataField="rpAcqJustifiableReason"
              />
            )}
            {cp !== "related_corp" && (
              <TriStateRadio<RelatedPartyFact>
                name="rpAcqGiftTaxed"
                tone="amber"
                label="상증법 §35에 따라 증여세를 과세받았는지 (영 §163⑩1호)"
                value={asset.rpAcqGiftTaxed ?? ""}
                onChange={(v) => onChange({ rpAcqGiftTaxed: v })}
                options={GIFT_TAXED_OPTIONS}
                dataField="rpAcqGiftTaxed"
              />
            )}
            {cp === "related_corp" && (
              <>
                <TriStateRadio<RelatedPartyFact>
                  name="rpAcqCorpDisposition"
                  tone="amber"
                  label="법인세법 §67에 따라 상여·배당 등으로 처분된 금액"
                  value={asset.rpAcqCorpDisposition ?? ""}
                  onChange={(v) => onChange({ rpAcqCorpDisposition: v })}
                  options={DISPOSITION_OPTIONS}
                  dataField="rpAcqCorpDisposition"
                />
                {asset.rpAcqCorpDisposition === "yes" && (
                  <CurrencyInput
                    label="처분된 금액 (원)"
                    value={asset.rpAcqCorpDispositionAmount ?? ""}
                    onChange={(v) => onChange({ rpAcqCorpDispositionAmount: v })}
                    required
                    hint="법인세법 §67에 따라 거주자에게 처분된 금액을 입력합니다 — 취득가액에 더합니다"
                    data-field="rpAcqCorpDispositionAmount"
                    data-testid="rp-acq-corp-disposition-amount"
                  />
                )}
              </>
            )}
            {evalIssue && (
              <p className="text-caption text-rose-700 dark:text-rose-300" data-testid="rp-acq-issue">
                {evalIssue.message}
              </p>
            )}
            {adj && <RelatedPartyPreview adj={adj} tone="amber" testId="rp-acq-preview" />}
          </>
        )}
      </div>
    </ToneCard>
  );
}
