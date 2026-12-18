"use client";

/**
 * 평가차이 자료 입력란 — 분석 결과 화면 맨 위(계획 v3 §3 · Q-3).
 * 부동산 · 주식 · 그 밖의 자산·부채 행을 받는다. 평가 방법·담보·장부가액 하한 같은 판단은 아래 질문(J-2·J-3·J-8 등)이 묻는다.
 * 행을 지우면 그 행 질문 답을 버리고 뒤 행 답의 번호를 당긴다(`onRemoveRow` → `shiftRowAnswers`).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE } from "@/components/calc/shared/tones";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import {
  emptyOtherRow, emptyRealEstateRow, emptySecurityRow, MANUAL_TID,
  type DeltaDraft, type OtherDraft, type RealEstateDraft, type SecurityDraft,
} from "@/lib/unlisted-stock-ai/manual-docs";
import { AddRowButton, AmountField, DateField, HasField, RowBox, SourceBadge, TextField } from "./UnlistedPdfManualFields";

type Prefix = "re" | "sec" | "oth";

export function UnlistedPdfDeltaPanel({
  delta,
  onChange,
  onRemoveRow,
}: {
  delta: DeltaDraft;
  onChange: (d: DeltaDraft) => void;
  /** 행 삭제 — 바뀐 입력란과 함께 답 번호를 옮긴다 */
  onRemoveRow: (d: DeltaDraft, prefix: Prefix, index: number) => void;
}) {
  const tid = MANUAL_TID.delta;
  const set = (patch: Partial<DeltaDraft>) => onChange({ ...delta, ...patch });
  const setRe = (i: number, p: Partial<RealEstateDraft>) => set({ realEstate: delta.realEstate.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const setSec = (i: number, p: Partial<SecurityDraft>) => set({ securities: delta.securities.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const setOth = (i: number, p: Partial<OtherDraft>) => set({ others: delta.others.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const remove = (prefix: Prefix, i: number) => {
    const key = prefix === "re" ? "realEstate" : prefix === "sec" ? "securities" : "others";
    onRemoveRow({ ...delta, [key]: (delta[key] as unknown[]).filter((_, j) => j !== i) } as DeltaDraft, prefix, i);
  };
  return (
    <div data-testid={tid}>
      <ToneCard tone="emerald" title="평가차이 자료">
        <div className="space-y-3">
          <SourceBadge source={delta.source} testId={`${tid}-source`} badgeClass={delta.source ? TONE.emerald.badge : TONE.amber.badge} />
          <HasField
            name={`${tid}-has`}
            label="재무상태표 금액과 다르게 평가하는 자산·부채(토지·건물 기준시가 · 보유 주식 · 그 밖의 평가차이)"
            value={delta.has}
            onChange={(v) => set({ has: v })}
            testId={`${tid}-has`}
          />
          {delta.has === true && (
            <>
              <section className="space-y-2">
                <p className="text-sm font-medium">부동산</p>
                {delta.realEstate.map((r, i) => (
                  <RowBox key={i} title={`부동산 ${i + 1}${r.label ? ` — ${r.label}` : ""}`} testId={`${tid}-re-${i}`} onRemove={() => remove("re", i)}>
                    <div className="sm:col-span-2">
                      <RadioCardGroup name={`${tid}-re-${i}-kind`} layout="inline" value={r.kind} onChange={(v) => setRe(i, { kind: v })}
                        options={[{ value: "land", label: "토지", testId: `${tid}-re-${i}-kind-land` }, { value: "building", label: "건물", testId: `${tid}-re-${i}-kind-building` }, { value: "other", label: "그 밖", testId: `${tid}-re-${i}-kind-other` }]} />
                    </div>
                    <TextField label="자산명(소재지 등)" value={r.label} onChange={(v) => setRe(i, { label: v })} testId={`${tid}-re-${i}-label`} />
                    <DateField label="취득일" value={r.acquisitionDate} onChange={(v) => setRe(i, { acquisitionDate: v })} testId={`${tid}-re-${i}-acq-date`} />
                    <AmountField label="장부가액" cell={r.book} onChange={(c) => setRe(i, { book: c })} testId={`${tid}-re-${i}-book`} />
                    <AmountField label="기준시가(보충적 평가액)" cell={r.standardPrice} onChange={(c) => setRe(i, { standardPrice: c })} testId={`${tid}-re-${i}-price`} />
                    <AmountField label="담보 채권액(없으면 비움)" cell={r.mortgage} onChange={(c) => setRe(i, { mortgage: c })} testId={`${tid}-re-${i}-mortgage`} />
                    <AmountField label="취득가액(없으면 비움)" cell={r.acquisitionCost} onChange={(c) => setRe(i, { acquisitionCost: c })} testId={`${tid}-re-${i}-acq-cost`} />
                    <AmountField label="감가상각누계액(없으면 비움)" cell={r.depreciation} onChange={(c) => setRe(i, { depreciation: c })} testId={`${tid}-re-${i}-dep`} />
                  </RowBox>
                ))}
                <AddRowButton label="부동산 행" onClick={() => set({ realEstate: [...delta.realEstate, emptyRealEstateRow()] })} testId={`${tid}-re-add`} />
              </section>
              <section className="space-y-2">
                <p className="text-sm font-medium">보유 주식</p>
                {delta.securities.map((r, i) => (
                  <RowBox key={i} title={`주식 ${i + 1}${r.issuer ? ` — ${r.issuer}` : ""}`} testId={`${tid}-sec-${i}`} onRemove={() => remove("sec", i)}>
                    <TextField label="발행법인" value={r.issuer} onChange={(v) => setSec(i, { issuer: v })} testId={`${tid}-sec-${i}-issuer`} />
                    <TextField label="지분율(%)" value={r.ratio} onChange={(v) => setSec(i, { ratio: v })} testId={`${tid}-sec-${i}-ratio`} hint="10% 이하면 평가 방법을, 넘으면 1주당 평가액을 아래 질문이 묻습니다" />
                    <AmountField label="보유주식수" cell={r.shares} onChange={(c) => setSec(i, { shares: c })} testId={`${tid}-sec-${i}-shares`} />
                    <AmountField label="장부가액" cell={r.book} onChange={(c) => setSec(i, { book: c })} testId={`${tid}-sec-${i}-book`} />
                    <AmountField label="취득원가(없으면 비움)" cell={r.acquisitionCost} onChange={(c) => setSec(i, { acquisitionCost: c })} testId={`${tid}-sec-${i}-acq-cost`} />
                    <AmountField label="보충적 평가액(없으면 비움)" cell={r.supplementary} onChange={(c) => setSec(i, { supplementary: c })} testId={`${tid}-sec-${i}-supp`} />
                  </RowBox>
                ))}
                <AddRowButton label="주식 행" onClick={() => set({ securities: [...delta.securities, emptySecurityRow()] })} testId={`${tid}-sec-add`} />
              </section>
              <section className="space-y-2">
                <p className="text-sm font-medium">그 밖의 자산·부채</p>
                {delta.others.map((r, i) => (
                  <RowBox key={i} title={`그 밖의 ${i + 1}${r.label ? ` — ${r.label}` : ""}`} testId={`${tid}-oth-${i}`} onRemove={() => remove("oth", i)}>
                    <div className="sm:col-span-2">
                      <RadioCardGroup name={`${tid}-oth-${i}-cat`} layout="inline" value={r.category} onChange={(v) => setOth(i, { category: v })}
                        options={[{ value: "asset", label: "자산", testId: `${tid}-oth-${i}-cat-asset` }, { value: "liability", label: "부채", testId: `${tid}-oth-${i}-cat-liability` }]} />
                    </div>
                    <TextField label="재무상태표 계정(없으면 비움)" value={r.bsAccount} onChange={(v) => setOth(i, { bsAccount: v })} testId={`${tid}-oth-${i}-account`} />
                    <TextField label="내용" value={r.label} onChange={(v) => setOth(i, { label: v })} testId={`${tid}-oth-${i}-label`} />
                    <AmountField label="장부가액(장부에 없으면 비움)" cell={r.book} onChange={(c) => setOth(i, { book: c })} testId={`${tid}-oth-${i}-book`} />
                    <AmountField label="평가액" cell={r.evaluation} onChange={(c) => setOth(i, { evaluation: c })} testId={`${tid}-oth-${i}-eval`} />
                  </RowBox>
                ))}
                <AddRowButton label="그 밖의 행" onClick={() => set({ others: [...delta.others, emptyOtherRow()] })} testId={`${tid}-oth-add`} />
              </section>
            </>
          )}
        </div>
      </ToneCard>
    </div>
  );
}
