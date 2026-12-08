"use client";

/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — 양도측·취득측 섹션이 함께 쓰는 입력 조각 (소득세법 §96③ · 소득세법 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.3 (PR-4)
 * - 상대방: RadioCardGroup 5택(미선택 옵션도 tone 유지) · 3-state: RadioCardGroup inline
 * - 미리보기: 읽기 전용 — `adjustRelatedPartyPrice` leaf 결과(`evaluateRelatedPartyPrice`)를 그대로 보인다. store에 쓰지 않는다.
 */
import type { ReactNode } from "react";
import { RadioCardGroup, type RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import type { ToggleCardTone } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE, type Tone } from "@/components/calc/shared/tones";
import { cn } from "@/lib/utils";
import type {
  RelatedPartyCounterparty,
  RelatedPartyFact,
  RelatedPartyJustifiableReason,
  RelatedPartyPriceAdjustment,
} from "@/lib/tax-engine/related-party-price-adjustment";

export function CounterpartyRadio({
  name,
  tone,
  value,
  onChange,
  options,
  dataField,
  ariaLabel,
}: {
  name: string;
  tone: ToggleCardTone;
  value: RelatedPartyCounterparty;
  onChange: (v: RelatedPartyCounterparty) => void;
  options: RadioCardOption<RelatedPartyCounterparty>[];
  dataField: string;
  ariaLabel: string;
}) {
  return (
    <RadioCardGroup<RelatedPartyCounterparty>
      name={name}
      tone={tone}
      layout="stack"
      columns={2}
      value={value}
      onChange={onChange}
      options={options}
      data-field={dataField}
      data-testid={`${name}-group`}
      aria-label={ariaLabel}
    />
  );
}

type TriValue = RelatedPartyFact | RelatedPartyJustifiableReason | "";

/** 3-state(없음·있음·모름) — 미선택은 `""`이고 ⑧이 막는다. 「모름」은 조정하지 않고 확인 필요로 고지한다. */
export function TriStateRadio<T extends TriValue>({
  name,
  tone,
  label,
  value,
  onChange,
  options,
  dataField,
}: {
  name: string;
  tone: ToggleCardTone;
  label: string;
  value: T | "";
  onChange: (v: T) => void;
  options: RadioCardOption<T>[];
  dataField: string;
}) {
  return (
    <div className="space-y-1.5" data-field={dataField}>
      <p className="text-sm font-medium">{label}</p>
      <RadioCardGroup<T>
        name={name}
        tone={tone}
        layout="inline"
        value={value}
        onChange={onChange}
        options={options}
        data-testid={`${name}-group`}
        aria-label={label}
      />
    </div>
  );
}

const won = (n: number) => n.toLocaleString("ko-KR");

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 text-xs", strong && "border-t pt-1 text-sm font-semibold")}>
      <dt>{label}</dt>
      <dd className="font-mono tabular-nums text-right">{value}</dd>
    </div>
  );
}

/**
 * 조정 결과 미리보기 — 한국어 풀어쓰기(변수 약어·floor 금지). 조정함: 거래가액·시가·(차액·증여재산가액 또는 소득처분)·조정 후 가액.
 * 조정하지 않음: leaf가 정한 한 줄 사유 + 「확인 필요」(모름) · 반대 방향 거래 고지.
 */
export function RelatedPartyPreview({
  adj,
  tone,
  testId,
}: {
  adj: RelatedPartyPriceAdjustment;
  tone: Tone;
  testId: string;
}) {
  const sale = adj.side === "sale";
  const finalLabel = sale ? "조정 후 양도가액" : "조정 후 취득가액";
  const contractLabel = sale ? "거래가액(양도가액 칸)" : "거래가액(취득가액 칸)";
  const notices: ReactNode[] = [];
  // leaf 문구(adj.message)가 이미 「확인 필요」를 담고 있으면 같은 고지를 두 번 보이지 않는다
  // 조정은 했지만 일부 사실이 «모름»인 경우(특수관계 없는 법인의 나목 처분 여부)는 문구를 그대로 보인다(applied 분기는 message를 그리지 않는다)
  if (adj.needsConfirmation && adj.applied && adj.message) notices.push(adj.message);
  else if (adj.needsConfirmation && !adj.message?.includes("확인 필요")) notices.push("「모름」으로 선택해 조정하지 않았습니다 — 확인 필요");
  if (adj.reverseDirectionNotice) notices.push("특수관계인과 저가양도·고가양수 거래는 자동 반영하지 않습니다(소득세법 §101①) — 확인 필요");
  return (
    <div className={cn("rounded-md p-2.5 space-y-1.5", TONE[tone].chip)} data-testid={testId} data-applied={adj.applied || undefined}>
      {adj.applied ? (
        <dl className="space-y-0.5">
          <Row label={contractLabel} value={won(adj.contractPrice)} />
          {adj.marketValue > 0 && <Row label="시가" value={won(adj.marketValue)} />}
          {adj.basis === "96_3_1" && <Row label="시가로 대체하며 줄어든 금액" value={won(adj.disposalAdjustment)} />}
          {adj.basis === "163_10_2" && <Row label="법인세법 §67 처분금액" value={won(adj.disposalAdjustment)} />}
          {(adj.basis === "96_3_2_ga" || adj.basis === "163_10_1") && (
            <>
              <Row label="거래가액과 시가의 차액" value={won(adj.priceDifference)} />
              <Row label="차액에서 공제하는 금액" value={won(adj.deduction)} />
              <Row label="증여재산가액(상증법 §35)" value={won(adj.giftAmount)} />
            </>
          )}
          <Row label={finalLabel} value={won(adj.adjustedPrice)} strong />
        </dl>
      ) : (
        <p className="text-xs">{adj.message ?? "조정하지 않습니다"}</p>
      )}
      {notices.map((n, i) => (
        <p key={i} className="text-caption">
          {n}
        </p>
      ))}
    </div>
  );
}

/** 범위 밖 사유·입력 오류를 같은 톤으로 보이는 한 줄 */
export function ScopeNote({ tone, title, children, testId }: { tone: Tone; title?: string; children: ReactNode; testId: string }) {
  return (
    <div data-testid={testId}>
      <ToneCard tone={tone} title={title} bodyClassName="space-y-1">
        <p className="text-caption text-muted-foreground">{children}</p>
      </ToneCard>
    </div>
  );
}
