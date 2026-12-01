"use client";

/**
 * 특수관계인 등과의 거래대가 조정 결과 카드 — 소득세법 §96③(양도가액) · 시행령 §163⑩(취득가액)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §4.5 (PR-5)
 * 값·문구는 전부 엔진 echo(`relatedPartyPriceAdjustment`)를 `relatedPartyPriceViews`가 풀어 쓴 것이다 — 여기서 새로 계산하지 않는다.
 * echo 가 없으면(조정을 쓰지 않았거나 옛 이력) 아무것도 그리지 않는다.
 *
 * 「모름」 하나만으로 조정하지 않은 쪽(`unknownOnly`)의 확인 필요 고지는 결과 `warnings`([양도측]/[취득측] 접두)가 「확인이 필요한 사항」 카드로 이미 보여 주므로
 * 이 카드는 그 줄을 다시 쓰지 않는다(중복 고지 방지).
 * 접힘 상세는 print-only-css-toggle — 버튼 `print:hidden`, 본문 `hidden print:block`(인쇄 시 자동 펼침).
 */
import { useState } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE, type Tone } from "@/components/calc/shared/tones";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { RELATED_PARTY_PRICE } from "@/lib/tax-engine/legal-codes/related-party-price";
import {
  relatedPartyPriceViews,
  type RelatedPartyPriceEcho,
  type RelatedPartyPriceSideView,
} from "@/lib/tax-engine/related-party-price-display";

const SIDE_LAW: Record<RelatedPartyPriceSideView["side"], string> = { sale: RELATED_PARTY_PRICE.SEC96_3, purchase: RELATED_PARTY_PRICE.DECREE163_10 };
const SIDE_TONE: Record<RelatedPartyPriceSideView["side"], Tone> = { sale: "emerald", purchase: "amber" };

function SideBlock({ view }: { view: RelatedPartyPriceSideView }) {
  const [open, setOpen] = useState(false);
  const tone = SIDE_TONE[view.side];
  const showStatus = view.statusLine !== undefined && !view.unknownOnly;
  return (
    <ToneCard tone={tone} title={`${view.title} — ${SIDE_LAW[view.side]}`} bodyClassName="space-y-1.5">
      <div className="space-y-1.5" data-testid={`rp-result-${view.side}`}>
        {view.applied && view.formula && (
          <p className="text-xs tabular-nums" data-testid={`rp-result-${view.side}-formula`}>
            <FormulaText value={view.formula} />
          </p>
        )}
        {view.applied && view.law && (
          <p className="text-caption text-muted-foreground" data-testid={`rp-result-${view.side}-law`}>
            <span className={`mr-1 inline-flex items-center rounded-full px-2 py-0.5 text-caption font-semibold ${TONE[tone].chip}`}>근거</span>
            {view.laws.join(" · ")}
          </p>
        )}
        {showStatus && (
          <p className="text-xs" data-testid={`rp-result-${view.side}-status`}>
            {view.statusLine}
          </p>
        )}
        {view.unknownOnly && (
          <p className="text-xs" data-testid={`rp-result-${view.side}-unknown`}>
            {view.priceLabel}은 거래대가 {view.contractPrice.toLocaleString("ko-KR")} 그대로입니다 — 모름으로 선택해 조정하지 않았습니다.
          </p>
        )}
        {view.steps.length > 0 && (
          <div>
            <div className="flex items-center justify-between gap-2 print:hidden">
              <span className="text-caption text-muted-foreground">시가·차액·공제 상세</span>
              <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone={tone} />
            </div>
            <div
              data-testid={`rp-result-${view.side}-steps`}
              className={open ? "mt-1 block" : "hidden print:mt-0 print:block"}
            >
              {view.steps.map((st, i) => (
                <div key={i} className="flex items-baseline justify-between gap-3 border-t border-border/50 py-0.5 text-xs first:border-t-0">
                  <span>
                    {st.label}
                    {st.note ? <span className="text-caption text-muted-foreground"> · {st.note}</span> : null}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-right font-mono tabular-nums">
                    {st.amount < 0 ? `− ${Math.abs(st.amount).toLocaleString("ko-KR")}` : st.amount.toLocaleString("ko-KR")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ToneCard>
  );
}

export function RelatedPartyPriceAdjustmentCard({ echo }: { echo: RelatedPartyPriceEcho | undefined }) {
  const views = relatedPartyPriceViews(echo);
  if (views.length === 0) return null;
  return (
    <div className="space-y-3" data-testid="rp-result-card">
      {views.map((v) => (
        <SideBlock key={v.side} view={v} />
      ))}
    </div>
  );
}
