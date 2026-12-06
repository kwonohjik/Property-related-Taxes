"use client";

/**
 * RelatedPartyPriceBlock — 특수관계인 등 고가양도·저가양수 가격 조정 입력 (Step 2 · 소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.1 · §4.4 · §5.2 (PR-6)
 *
 * - `side="sale"`(emerald) — 양도가액 입력 바로 뒤. 법 §96③: 특수관계법인 고가양도(1호)는 시가로, 그 밖의 고가양도(2호 가목)는 증여재산가액만큼 뺀다.
 *   상장주식을 증권시장(양도 거래 장소 장내)에서 양도하면 상증령 §26①2호가 §35 대상에서 빼므로 2호 가목은 적용하지 않는다 — 선택지를
 *   「해당 없음 · 특수관계법인」으로 제한한다(1호는 §35를 거치지 않는다 · 사용자 결정 2026-12-02). 고를 수 없는 값을 보여 줬다가 막는 막다른 길을 만들지 않는다.
 * - `side="purchase"`(amber) — 취득가액(실가) 입력 바로 뒤. 영 §163⑩: 증여세를 과세받은 저가양수는 증여재산가액을, 특수관계법인 소득처분은 처분금액을 더한다.
 *   상장 3시장은 상대방을 고른 뒤 **취득 거래 장소**(정규장·시간외대량매매·다자간매매체결회사·장외)를 먼저 묻는다 — 상증령 §26①2호가
 *   증권시장 정규장 거래를 §35 대상에서 빼기 때문이다. 양도 거래 장소와는 별개의 입력이다.
 *   단 상대방이 특수관계법인(영 §163⑩2호 — 법인세법 §67 소득처분 금액 가산)이면 §35를 거치지 않아 장소를 묻지 않는다(`stockAsksAcqTradeVenue`).
 *
 * 노출 범위·판정은 `evaluateStockRelatedPartyForm`(④ body + `evaluateStockRelatedPartyPrice`)이 단일 소스다 — ④ 전송·⑧ 검증·⑫ Zod와 같다.
 * 미리보기는 그 평가의 echo를 읽기 전용으로 보여 줄 뿐이고 store에는 쓰지 않는다(useEffect 미러링 금지).
 * 시가 자동 채움 없음 — 평가 도구로 가는 링크만 둔다. 3-state는 «미선택»이 기본이고 ⑧이 선택을 요구한다.
 */

import { useMemo } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BargainGiftHistoryPicker } from "@/components/calc/shared/BargainGiftHistoryPicker";
import type { RelatedPartyPrefill } from "@/lib/calc/bargain-gift-history";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockAcqTradeVenue, StockRelatedKind } from "@/lib/stores/calc-wizard-stock-related-party";
import { evaluateStockRelatedPartyForm, staticStructureIssue } from "@/lib/calc/stock-related-party-price-form";
import { stockAsksAcqTradeVenue } from "@/lib/calc/stock-transfer-tax-api-related-party";
import { stockAsksAcqWholeSold } from "@/lib/calc/stock-transfer-tax-api-related-party";
import { STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE } from "@/lib/calc/stock-related-party-price-scope";
import { STOCK_RELATED_PARTY_STRUCTURE_MESSAGES } from "@/lib/calc/stock-related-party-price-scope";
import { relatedPartySaleAsksDisposition } from "@/lib/calc/related-party-price-scope";
import { RELATED_PARTY_PRICE } from "@/lib/tax-engine/legal-codes/related-party-price";
import { isUnrelatedCounterparty } from "@/lib/tax-engine/related-party-price-adjustment";
import { RelatedPartyPricePreview } from "./RelatedPartyPricePreview";

interface Props {
  side: "sale" | "purchase";
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
  /** 확정 종목이 있어 다종목 합산 신고로 가는가 — route가 가격 조정 입력을 거부한다 */
  isMultiFiling?: boolean;
}

const KIND_OPTIONS: { value: StockRelatedKind; label: string; description?: string }[] = [
  { value: "none", label: "해당 없음" },
  { value: "related_corp", label: "특수관계법인", description: "법인세법 §2 12호의 특수관계인에 해당하는 법인" },
  { value: "related_person", label: "특수관계인(개인)" },
  { value: "unrelated", label: "특수관계 없는 개인" },
  { value: "unrelated_corp", label: "특수관계 없는 법인" },
];

/** 상장주식 증권시장 양도 — 양도측 선택지는 §35를 거치지 않는 특수관계법인(법 §96③1호)과 «해당 없음»뿐이다 */
const LISTED_ON_MARKET_SALE_KINDS: ReadonlySet<StockRelatedKind> = new Set<StockRelatedKind>(["none", "related_corp"]);

/** 상장주식 증권시장 양도 + 특수관계법인 — 법인세법 §52 시가 칸 안내(법인세법 시행령 §89①) */
const LISTED_ON_MARKET_CORP_SALE_HINT = `${RELATED_PARTY_PRICE.CORP_DECREE89_1}: 불특정다수 거래가격이 있으면 그 가격. 증권시장 밖·대량매매는 거래소 최종시세가액(경영권 이전 시 20% 가산) (원)`;

/** 상장주식 취득 거래 장소 — 상증령 §26①2호 가목·나목 구분. 정규장·다자간매매체결회사는 계산하지 않는다 */
const ACQ_VENUE_OPTIONS: { value: Exclude<StockAcqTradeVenue, "">; label: string; description: string }[] = [
  { value: "regular", label: "증권시장 정규장 · 시간외 종가·단일가", description: "당일 종가 시간외대량매매 포함 — §35 대상이 아니라 가산하지 않음" },
  { value: "after_hours", label: "시간외대량매매 (당일 종가 제외)", description: "§35 대상 — 가산 계산" },
  { value: "ats", label: "다자간매매체결회사", description: "2026.2.27. 이후 취득은 자동 적용하지 않음 · 그 전 취득은 가산 계산" },
  { value: "otc", label: "장외 (증권시장 밖)", description: "§35 대상 — 가산 계산" },
];

const FACT_OPTIONS = [
  { value: "yes", label: "있음" },
  { value: "no", label: "없음" },
  { value: "unknown", label: "모름" },
] as const;

export function RelatedPartyPriceBlock({ side, form, onChange, isMultiFiling = false }: Props) {
  const view = useMemo(() => evaluateStockRelatedPartyForm(form), [form]);
  const isSale = side === "sale";
  const tone = isSale ? "emerald" : "amber";
  // 3중 패턴 default — store 초기값·normalize·④·⑧과 같은 `|| "none"`
  const kind: StockRelatedKind = (isSale ? form.transferRelatedKind : form.acqRelatedKind) || "none";
  // 상장 + 양도 장내 — 양도측 선택지 제한(⑧·⑫ 판정은 `stockRelatedPartySaleStructureIssue`가 단일 소스, 노출 범위는 `listed_regular`)
  const listedOnMarketSale = isSale && view.scope === "listed_regular";

  // 숨김(국외·분할) — 섹션도 안내도 없다. ④는 보내지 않는다.
  if (view.scope === "hidden") return null;
  // 다종목 합산 — 상대방을 고른 값이 남아 있으면 지울 수 있게 카드를 보이고, 없으면 안내 한 줄(양도측 자리)
  if (isMultiFiling && kind === "none") {
    return isSale ? (
      <p className="text-xs text-slate-600 dark:text-slate-400" data-testid="rp-multi-note">
        {STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE}
      </p>
    ) : null;
  }

  const structure = staticStructureIssue(isSale ? view.saleStructure : view.acqStructure);
  if (structure && kind === "none") {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-400" data-testid={`rp-${side}-structure-note`}>
        {isSale ? "양도가액" : "취득가액"} 특수관계인 가격 조정 — {structure.message}
      </p>
    );
  }

  const echo = isSale ? view.evaluation?.sale : view.evaluation?.purchase;
  const issues = (view.evaluation?.issues ?? []).filter((i) =>
    isSale ? i.path.startsWith("rpSale") : i.path.startsWith("rpAcq"),
  );
  const issueMessage = (path: string): string | undefined => issues.find((i) => i.path === path)?.message;

  // 이력으로 채운 값(상대방·시가)을 사용자가 직접 고치면 출처 배지를 지운다(onChange 핸들러 — effect 미러링 아님)
  const clearSource: Partial<StockTransferFormData> = isSale ? { transferHistorySource: undefined } : { acqHistorySource: undefined };
  const setKind = (v: StockRelatedKind) => onChange({ ...(isSale ? { transferRelatedKind: v } : { acqRelatedKind: v }), ...clearSource });
  const pick = (p: RelatedPartyPrefill) =>
    onChange(
      isSale
        ? {
            transferRelatedKind: p.counterparty,
            transferMarketValue: p.marketValue,
            transferHistorySource: p.source,
          }
        : {
            acqRelatedKind: p.counterparty,
            acqMarketValue: p.marketValue,
            acqHistorySource: p.source,
          },
    );
  const marketValue = isSale ? form.transferMarketValue : form.acqMarketValue;
  const corpDisposition = isSale ? form.transferCorpDisposition : form.acqCorpDisposition;
  const justifiableReason = isSale ? form.transferJustifiableReason : form.acqJustifiableReason;
  const p = isSale ? "rpSale" : "rpAcq";
  // 양도측 처분 유무 질문 — 특수관계법인 · 특수관계 없는 법인(2026.1.1. 이후 양도, 법 §96③2호 나목). 취득측은 특수관계법인만(영 §163⑩2호)
  const asksDisposition = isSale ? relatedPartySaleAsksDisposition(kind, form.transferDate) : kind === "related_corp";
  // 취득 거래 장소 — 상장 3시장 취득측만. 정규장·다자간매매체결회사·미선택이면 나머지 칸을 그리지 않는다(평가가 장소에서 멈춘다)
  const asksVenue = !isSale && stockAsksAcqTradeVenue(form);
  // 평가가 장소를 막지 않을 때만 연다 — 다자간매매체결회사는 취득일(2026.2.27.)에 따라 달라 ⑧·⑫와 같은 평가 결과를 따른다
  const venueOpen = !asksVenue || (!!form.acqTradeVenue && !(view.evaluation?.issues ?? []).some((i) => i.path === "rpAcqVenue"));
  const venueIssue = form.acqTradeVenue ? issueMessage("rpAcqVenue") : undefined; // 미선택은 ⑧이 막는다 — 고르기 전에는 빨간 글씨를 띄우지 않는다
  // 전량 양도 여부 — §35 경로 취득측만(상증법 §43② 거래 단위). 「예」일 때만 나머지 칸을 연다(「아니오」는 수동 영 §163⑩1호 칸으로 안내)
  const asksWholeSold = !isSale && stockAsksAcqWholeSold(form);
  const wholeSoldOpen = !asksWholeSold || form.acqWholeSold === "yes";
  const wholeSoldIssue = form.acqWholeSold ? issueMessage("rpAcqWholeSold") : undefined; // 미선택은 ⑧이 막는다

  return (
    <div data-testid={`rp-${side}-block`}>
      <ToneCard
        tone={tone}
        title={
          isSale
            ? "특수관계인 등에게 시가보다 높게 양도 — 양도가액 조정 (소득세법 §96③)"
            : "특수관계인 등으로부터 시가보다 낮게 취득 — 취득가액 가산 (소득세법 시행령 §163⑩)"
        }
        titleExtra={
          <LawArticleModal
            legalBasis={isSale ? RELATED_PARTY_PRICE.SEC96_3 : RELATED_PARTY_PRICE.DECREE163_10}
            label={isSale ? "법 §96③" : "영 §163⑩"}
          />
        }
        bodyClassName="space-y-3"
      >
        {/* 증여이익 이력은 개인·비특수 상대방만 채운다(특수관계법인 없음) — 증권시장 양도 양도측은 그 값이 전부 막히므로 보이지 않는다 */}
        {!structure && !isMultiFiling && !listedOnMarketSale && (
          <BargainGiftHistoryPicker
            side={side}
            source={isSale ? form.transferHistorySource : form.acqHistorySource}
            onPick={pick}
          />
        )}
        <FieldCard label="거래 상대방">
          <RadioCardGroup
            name={`rp-${side}-kind`}
            value={kind}
            onChange={setKind}
            tone={tone}
            layout="stack"
            columns={2}
            options={listedOnMarketSale ? KIND_OPTIONS.filter((o) => LISTED_ON_MARKET_SALE_KINDS.has(o.value)) : KIND_OPTIONS}
            data-field={`${p}Counterparty`}
            data-testid={`rp-${side}-kind`}
          />
        </FieldCard>
        {listedOnMarketSale && !issueMessage("rpSaleCounterparty") && (
          <p className="text-xs text-slate-600 dark:text-slate-400" data-testid="rp-listed-regular-note">
            {STOCK_RELATED_PARTY_STRUCTURE_MESSAGES.listed_on_market}
          </p>
        )}
        {isMultiFiling && (
          <p className="text-xs text-rose-700 dark:text-rose-300" data-testid="rp-multi-error">
            {STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE} — 「해당 없음」으로 바꾸세요.
          </p>
        )}
        {issueMessage(`${p}Counterparty`) && (
          <p className="text-xs text-rose-700 dark:text-rose-300" data-testid={`rp-${side}-structure-error`}>
            {issueMessage(`${p}Counterparty`)}
          </p>
        )}

        {kind !== "none" && !structure && asksVenue && (
          <FieldCard
            label="상장주식 취득 거래 장소 (상증령 §26①2호)"
            required
            hint="증권시장에서 취득한 상장주식은 상증법 §35 대상이 아니라 가산하지 않습니다. 시간외대량매매·장외 취득만 계산합니다."
          >
            <RadioCardGroup
              name="rp-purchase-venue"
              value={form.acqTradeVenue}
              onChange={(v) => onChange({ acqTradeVenue: v })}
              tone={tone}
              layout="stack"
              columns={2}
              options={ACQ_VENUE_OPTIONS}
              data-field="rpAcqVenue"
              data-testid="rp-purchase-venue"
            />
            {venueIssue && (
              <p className="mt-2 text-xs text-rose-700 dark:text-rose-300" data-testid="rp-purchase-venue-error">
                {venueIssue}
              </p>
            )}
          </FieldCard>
        )}

        {kind !== "none" && !structure && venueOpen && asksWholeSold && (
          <FieldCard
            label="이 거래로 취득한 주식을 이번에 모두 양도합니까?"
            required
            hint="상증법 §35 증여재산가액은 그 거래 전체로 계산합니다(상증법 §43②). 일부만 양도하면 자동으로 더하지 않습니다."
          >
            <RadioCardGroup
              name="rp-purchase-whole-sold"
              value={form.acqWholeSold}
              onChange={(v) => onChange({ acqWholeSold: v })}
              tone={tone}
              layout="inline"
              options={[
                { value: "yes", label: "예 — 모두 양도" },
                { value: "no", label: "아니오 — 일부만 양도" },
              ]}
              data-field="rpAcqWholeSold"
              data-testid="rp-purchase-whole-sold"
            />
            {wholeSoldIssue && (
              <p className="mt-2 text-xs text-rose-700 dark:text-rose-300" data-testid="rp-purchase-whole-sold-error">
                {wholeSoldIssue}
              </p>
            )}
          </FieldCard>
        )}

        {kind !== "none" && !structure && venueOpen && wholeSoldOpen && (
          <>
            <CurrencyInput
              label={kind === "related_corp" && !isSale ? "시가 (선택)" : "시가"}
              required={!(kind === "related_corp" && !isSale)}
              hint={
                kind === "related_corp" && isSale
                  ? listedOnMarketSale
                    ? LISTED_ON_MARKET_CORP_SALE_HINT
                    : "법인세법 §52에 따른 양도 당시 시가 (원) — 비상장 보충적 평가액과 별개로 직접 입력"
                  : "상증법 §60~§66에 따라 평가한 거래 당시 시가 (원) — 비상장 보충적 평가액과 별개로 직접 입력"
              }
              value={marketValue}
              onChange={(v) => onChange({ ...(isSale ? { transferMarketValue: v } : { acqMarketValue: v }), ...clearSource })}
              data-field={`${p}MarketValue`}
              data-testid={`rp-${side}-market-value`}
            />
            <a
              href="/tools/stock-valuation"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-slate-600 underline dark:text-slate-400"
            >
              주식 평가 도구에서 평가액 계산 (값은 자동으로 채우지 않습니다)
            </a>

            {/* 상대방별 3-state — 미선택은 ⑧이 막는다(자동으로 «없음»을 채우지 않음) */}
            {asksDisposition && (
              <FieldCard
                label={kind === "unrelated_corp" ? "법인세법상 배당·기타소득 처분 금액 (소득세법 §96③2호 나목 · 시행령 §161의3)" : "법인세법 §67 소득처분 금액"}
                required={kind !== "unrelated_corp"}
                hint={
                  kind === "unrelated_corp"
                    ? "거래대가가 시가보다 높을 때 선택합니다. 처분금액이 있으면 이 계산에서 지원하지 않고(영 §161의3 차감 미반영), 모름이면 차감 없이 확인 필요로 알립니다."
                    : isSale
                    ? "소득처분이 있어야 시가로 조정합니다. 모름이면 조정하지 않고 확인 필요로 알립니다."
                    : "소득처분 금액이 있으면 그 금액을 취득가액에 더합니다. 모름이면 조정하지 않고 확인 필요로 알립니다."
                }
              >
                <RadioCardGroup
                  name={`rp-${side}-corp-disposition`}
                  value={corpDisposition}
                  onChange={(v) => onChange(isSale ? { transferCorpDisposition: v } : { acqCorpDisposition: v })}
                  tone={tone}
                  layout="inline"
                  options={[...FACT_OPTIONS]}
                  data-field={`${p}CorpDisposition`}
                  data-testid={`rp-${side}-corp-disposition`}
                />
              </FieldCard>
            )}
            {kind === "related_corp" && !isSale && form.acqCorpDisposition === "yes" && (
              <CurrencyInput
                label="소득처분 금액"
                required
                hint="법인세법 §67에 따라 상여·배당 등으로 처분된 금액 (원) — 사실 그대로 입력"
                value={form.acqCorpDispositionAmount}
                onChange={(v) => onChange({ acqCorpDispositionAmount: v })}
                data-field="rpAcqCorpDispositionAmount"
                data-testid="rp-purchase-corp-amount"
              />
            )}
            {isUnrelatedCounterparty(kind) && (
              <FieldCard
                label="거래관행상 정당한 사유 (상증법 §35②)"
                required
                hint="정당한 사유가 있으면 조정하지 않습니다. 모름이면 조정하지 않고 확인 필요로 알립니다."
              >
                <RadioCardGroup
                  name={`rp-${side}-justifiable`}
                  value={justifiableReason}
                  onChange={(v) => onChange(isSale ? { transferJustifiableReason: v } : { acqJustifiableReason: v })}
                  tone={tone}
                  layout="inline"
                  options={[
                    { value: "none", label: "없음" },
                    { value: "exists", label: "있음" },
                    { value: "unknown", label: "모름" },
                  ]}
                  data-field={`${p}JustifiableReason`}
                  data-testid={`rp-${side}-justifiable`}
                />
              </FieldCard>
            )}
            {!isSale && (kind === "related_person" || isUnrelatedCounterparty(kind)) && (
              <FieldCard
                label="증여세를 과세받았는지 (영 §163⑩1호)"
                required
                hint="과세받은 경우에만 증여재산가액을 취득가액에 더합니다. 모름이면 조정하지 않고 확인 필요로 알립니다."
              >
                <RadioCardGroup
                  name="rp-purchase-gift-taxed"
                  value={form.acqGiftTaxed}
                  onChange={(v) => onChange({ acqGiftTaxed: v })}
                  tone={tone}
                  layout="inline"
                  options={[
                    { value: "yes", label: "과세받음" },
                    { value: "no", label: "과세받지 않음" },
                    { value: "unknown", label: "모름" },
                  ]}
                  data-field="rpAcqGiftTaxed"
                  data-testid="rp-purchase-gift-taxed"
                />
              </FieldCard>
            )}

            {issues
              .filter((i) => i.path !== `${p}Counterparty`)
              .map((i) => (
                <p key={i.path} className="text-xs text-rose-700 dark:text-rose-300" data-testid={`rp-${side}-issue`}>
                  {i.message}
                </p>
              ))}
            {echo && <RelatedPartyPricePreview echo={echo} tone={tone} />}
            {isSale && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                증권거래세는 조정 전 거래대가 기준으로 계산합니다. 양도자의 증여세 과세 여부는 별도로 확인이 필요합니다.
              </p>
            )}
            {!isSale && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                위 취득가액 칸에는 실제 지급한 대가만 입력하세요. 증여재산가액은 계산할 때 더합니다. 이 자동 가산분을 아래 칸에 다시 넣지 마세요.
              </p>
            )}
          </>
        )}
      </ToneCard>
    </div>
  );
}
