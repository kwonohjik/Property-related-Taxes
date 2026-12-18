"use client";

/**
 * 회사 기본정보 입력란 — 분석 결과 화면 맨 위(계획 v3 §3 · Q-3·Q-5 (a)).
 * 법인명·사업개시일·액면가·발행주식총수·자본금 변동을 여기서 받는다(질문 F-7·F-8·발행주식총수·J-22를 대신한다).
 * 자본금 변동 행은 종류를 고를 수 있고, 유상이면 1주당 금액을 받는다(§1.3 — V-3).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { CAPITAL_CHANGE_LABEL } from "@/lib/calc/unlisted-stock-ai-questions";
import { emptyCapitalRow, emptyCell, isPaidKind, MANUAL_TID, type CapitalKind, type CapitalRowDraft, type CorpDraft } from "@/lib/unlisted-stock-ai/manual-docs";
import { AddRowButton, AmountField, DateField, HasField, RowBox, SourceBadge, TextField } from "./UnlistedPdfManualFields";

const KINDS: CapitalKind[] = ["paid_in", "free_issue", "capital_reduction", "free_reduction"];

export function UnlistedPdfCorpInfoPanel({ corp, onChange }: { corp: CorpDraft; onChange: (c: CorpDraft) => void }) {
  const tid = MANUAL_TID.corp;
  const set = (patch: Partial<CorpDraft>) => onChange({ ...corp, ...patch });
  const setRow = (i: number, patch: Partial<CapitalRowDraft>) => set({ capitalChanges: corp.capitalChanges.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div data-testid={tid}>
      <ToneCard tone="sky" title="회사 기본정보">
        <div className="space-y-3">
          <SourceBadge source={corp.source} testId={`${tid}-source`} badgeClass={corp.source ? TONE.sky.badge : TONE.amber.badge} />
          <div className="grid gap-2 sm:grid-cols-3">
            <TextField label="법인명" value={corp.corpName} onChange={(v) => set({ corpName: v })} testId={`${tid}-name`} />
            <TextField label="대표자" value={corp.representative} onChange={(v) => set({ representative: v })} testId={`${tid}-rep`} />
            <TextField label="사업자등록번호" value={corp.bizNo} onChange={(v) => set({ bizNo: v })} testId={`${tid}-bizno`} />
            <DateField label="사업개시일(처음으로 재화·용역을 공급한 날)" value={corp.businessStartDate} onChange={(v) => set({ businessStartDate: v })} testId={`${tid}-start`} />
            <AmountField label="1주당 액면가액(원)" cell={corp.faceValue} onChange={(c) => set({ faceValue: c })} testId={`${tid}-face`} />
            <AmountField label="발행주식총수(주)" cell={corp.totalShares} onChange={(c) => set({ totalShares: c })} testId={`${tid}-total`} />
            <AmountField label="자본금(원 · 없으면 비움)" cell={corp.capital} onChange={(c) => set({ capital: c })} testId={`${tid}-capital`} />
          </div>
          <HasField
            name={`${tid}-changes`}
            label="자본금 변동(증자·감자) — 상증령 §56③ 단서·⑤: 사업연도별 순손익과 환산주식수에 반영합니다"
            value={corp.hasCapitalChanges}
            onChange={(v) => set({ hasCapitalChanges: v, capitalChanges: v && corp.capitalChanges.length === 0 ? [emptyCapitalRow()] : corp.capitalChanges })}
            testId={`${tid}-changes`}
          />
          {corp.hasCapitalChanges === true && (
            <div className="space-y-2">
              {corp.capitalChanges.map((r, i) => {
                const label = r.kind ? CAPITAL_CHANGE_LABEL[r.kind] : null;
                return (
                  <RowBox key={i} title={`자본금 변동 ${i + 1}${label ? ` — ${label.kind}` : ""}`} testId={`${tid}-change-${i}`}
                    onRemove={() => set({ capitalChanges: corp.capitalChanges.filter((_, j) => j !== i) })}>
                    <div className="sm:col-span-2">
                      <RadioCardGroup
                        name={`${tid}-change-${i}-kind`}
                        layout="inline"
                        value={r.kind}
                        onChange={(v) => setRow(i, { kind: v, ...(isPaidKind(v) ? {} : { price: emptyCell() }) })}
                        options={KINDS.map((k) => ({ value: k, label: CAPITAL_CHANGE_LABEL[k].kind, testId: `${tid}-change-${i}-kind-${k}` }))}
                      />
                    </div>
                    <DateField label="일자" value={r.date} onChange={(v) => setRow(i, { date: v })} testId={`${tid}-change-${i}-date`} />
                    <AmountField label="주식수" cell={r.shares} onChange={(c) => setRow(i, { shares: c })} testId={`${tid}-change-${i}-shares`} />
                    {isPaidKind(r.kind) && label && (
                      <AmountField label={`1주당 ${label.price}(원)`} cell={r.price} onChange={(c) => setRow(i, { price: c })} testId={`${tid}-change-${i}-price`} />
                    )}
                  </RowBox>
                );
              })}
              <AddRowButton label="자본금 변동 행" onClick={() => set({ capitalChanges: [...corp.capitalChanges, emptyCapitalRow()] })} testId={`${tid}-change-add`} />
            </div>
          )}
        </div>
      </ToneCard>
    </div>
  );
}
