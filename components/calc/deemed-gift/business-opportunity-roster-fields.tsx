"use client";

/**
 * §45의4 사업기회 — 주식보유비율 입력(주주 명부). 별지 제10호의4서식 부표1(최대주주등·지배주주)·부표2(간접보유비율)를 채운다.
 *
 * 「비율 직접 입력」은 종전 3칸(지배주주등 합계·수증자·그중 간접)이고, 「주주 명부로 계산」은 §45의3과 같은 주주·간접출자법인
 * 입력을 받아 합계·직접·간접을 엔진이 계산한다(`business-opportunity-roster.ts`). 간접출자법인 편집기(`RelatedCorpCorpNodes`)는
 * §45의3 것을 그대로 쓰되 `rc*` 이름으로 갈아 끼운 뷰(`boRosterAsRcView`)를 넘기고, 그 편집기가 만든 patch를 `boRoster*`로 되돌린다.
 */
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { boRosterAsRcView } from "@/lib/calc/gift-deemed-bo-roster";
import { boRosterFormError } from "@/lib/calc/gift-deemed-bo-roster";
import { boRosterRatios } from "@/lib/calc/gift-deemed-bo-roster";
import { isBoRosterMode } from "@/lib/calc/gift-deemed-bo-roster";
import type { DeemedFormState } from "./shared";
import { makeRcShareholderRow } from "./deemed-form-rows";
import type { RcShareholderRow } from "./deemed-form-rows";
import { RelatedCorpCorpNodes } from "./related-corp-corp-nodes";
import { isRcGraphVisible } from "./related-corp-node-ops";
import { onShareholdersChange } from "./related-corp-node-ops";
import { rcNewId, rcSelectClass, rcTextClass } from "./related-corp-form-styles";

type SetFn = (patch: Partial<DeemedFormState>) => void;

const RELATION_OPTIONS = [
  { value: "self", label: "지배주주 (본인)" },
  { value: "relative", label: "지배주주의 친족" },
  { value: "other", label: "해당 없음" },
] as const;

/** 이 입력이 차지하는 섹션 카드 수 — 뒤 섹션 번호가 이어지도록(간접출자법인 카드는 법인주주가 있을 때만 그려진다) */
export function boRatioSectionSpan(form: DeemedFormState): number {
  if (!isBoRosterMode(form)) return 1;
  return 3 + (isRcGraphVisible(boRosterAsRcView(form)) ? 1 : 0);
}

const pct = (r: { numer: number; denom: number }) =>
  `${(r.denom > 0 ? (r.numer / r.denom) * 100 : 0).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}%`;

export function BoRatioFields({ form, set, sectionNum }: { form: DeemedFormState; set: SetFn; sectionNum: number }) {
  const roster = isBoRosterMode(form);
  return (
    <>
      <ToneCard tone="violet" sectionNum={sectionNum} title="주식보유비율 (개시사업연도 종료일 기준 — 법 §45의4④)" bodyClassName="space-y-3">
        <FieldCard
          label="비율 입력 방법"
          hint="주주 명부로 넣으면 지배주주등 합계·수증자의 직접·간접 비율을 계산하고, 신고서 부표1(최대주주등·지배주주)·부표2(간접보유비율)까지 채웁니다"
        >
          <RadioCardGroup
            name="bo-ratio-input"
            tone="violet"
            value={roster ? "roster" : "direct"}
            onChange={(v) => set({ boRatioInputMode: v as DeemedFormState["boRatioInputMode"] })}
            options={[
              { value: "direct", label: "비율 직접 입력", testId: "bo-ratio-direct" },
              { value: "roster", label: "주주 명부로 계산", description: "주주 · 간접출자법인의 지분율로 계산", testId: "bo-ratio-roster" },
            ]}
          />
        </FieldCard>
        {!roster && (
          <>
            <FieldCard label="지배주주등 합계 주식보유비율 (직접+간접)" hint="지배주주와 그 친족 전원의 합계 — 30% 이상이어야 수혜법인입니다" unit="%">
              <DecimalInput value={form.boGroupRatioPct} onChange={(v) => set({ boGroupRatioPct: v })} data-testid="bo-group-ratio" />
            </FieldCard>
            <FieldCard label="수증자의 주식보유비율 (직접+간접)" hint="증여세를 계산할 지배주주등 1인의 비율 — 신고서는 수증자별로 작성합니다" unit="%">
              <DecimalInput value={form.boDoneeRatioPct} onChange={(v) => set({ boDoneeRatioPct: v })} data-testid="bo-donee-ratio" />
            </FieldCard>
            <FieldCard
              label="그중 간접보유비율 (선택)"
              hint="수혜법인에 출자한 법인을 거쳐 가진 비율(별지 제10호의4서식 부표1 ㉑·부표2) — 신고서 ⑳·㉒를 직접·간접 두 행으로 나눠 적을 때만 씁니다. 세액 계산은 위 합계 비율로 합니다. 비워 두면 합계 한 칸으로 적습니다"
              unit="%"
            >
              <DecimalInput value={form.boDoneeIndirectRatioPct} onChange={(v) => set({ boDoneeIndirectRatioPct: v })} data-testid="bo-donee-indirect-ratio" />
            </FieldCard>
          </>
        )}
      </ToneCard>
      {roster && <BoRosterEditor form={form} set={set} sectionNum={sectionNum + 1} />}
    </>
  );
}

function BoRosterEditor({ form, set, sectionNum }: { form: DeemedFormState; set: SetFn; sectionNum: number }) {
  const view = boRosterAsRcView(form);
  const holders = form.boRosterHolders;
  // §45의3 노드 편집기가 만든 patch(`rc*` 이름)를 명부 필드로 되돌린다
  const setRc: SetFn = (patch) =>
    set({
      ...(patch.rcShareholders !== undefined && { boRosterHolders: patch.rcShareholders }),
      ...(patch.rcIntermediaryCorps !== undefined && { boRosterCorps: patch.rcIntermediaryCorps }),
    });
  const setHolders = (next: RcShareholderRow[]) => setRc(onShareholdersChange(view, next));
  const upd = (idx: number, row: RcShareholderRow) => setHolders(holders.map((r, i) => (i === idx ? row : r)));
  const doneeOptions = holders.filter((h) => !h.isCorporate && (h.relation === "self" || h.relation === "relative"));
  const result = boRosterRatios(form);
  const directSum = holders.reduce((acc, h) => acc + (Number(h.directRatioPctStr.replace(",", ".")) || 0), 0);

  return (
    <>
      <ToneCard
        tone="emerald"
        sectionNum={sectionNum}
        title="수혜법인 주주 명부 (부표1)"
        titleExtra={
          <span
            className={`ml-auto font-mono text-xs ${Math.abs(directSum - 100) > 0.01 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}
            data-testid="bo-roster-sum"
          >
            직접지분 합계 {directSum.toFixed(2)}%
          </span>
        }
        bodyClassName="space-y-3"
      >
        <CollapsibleHintCard tone="emerald" summary="이렇게 입력하세요">
          <p>
            수혜법인의 직접 주주를 입력합니다. 지배주주(본인) 1명과 그 친족은 관계를 고르고, 그 밖의 주주는 «해당 없음»으로 둡니다
            (지배주주등 합계에 들어가지 않습니다). 법인주주는 아래 «간접출자법인»에서 그 법인의 소유주(개인)를 입력하면 간접보유비율에 반영됩니다 —
            서식 작성방법대로 간접출자법인의 최대주주등 중 수혜법인의 최대주주등과 특수관계가 있는 주주만 적습니다.
          </p>
        </CollapsibleHintCard>
        {holders.map((row, idx) => (
          <div key={row.id} data-testid={`bo-rs-row-${idx}`} className="space-y-2 rounded-md border border-emerald-200 bg-white p-2 dark:border-emerald-800 dark:bg-gray-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">주주 {idx + 1}</span>
              <button
                type="button"
                onClick={() => setHolders(holders.filter((_, i) => i !== idx))}
                className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                aria-label={`주주 ${idx + 1} 삭제`}
              >
                삭제
              </button>
            </div>
            <input
              type="text"
              className={rcTextClass}
              placeholder="주주 이름"
              value={row.name}
              onChange={(e) => upd(idx, { ...row, name: e.target.value })}
              aria-label={`주주 ${idx + 1} 이름`}
              data-testid={`bo-rs-name-${idx}`}
            />
            <FieldCard label="주주 유형">
              <select
                className={rcSelectClass}
                value={row.isCorporate ? "corp" : "person"}
                onChange={(e) => upd(idx, { ...row, isCorporate: e.target.value === "corp", relation: "other" })}
                aria-label={`주주 ${idx + 1} 유형`}
                data-testid={`bo-rs-kind-${idx}`}
              >
                <option value="person">개인</option>
                <option value="corp">법인 (간접출자법인)</option>
              </select>
            </FieldCard>
            {!row.isCorporate && (
              <FieldCard label="관계">
                <select
                  className={rcSelectClass}
                  value={row.relation}
                  onChange={(e) => upd(idx, { ...row, relation: e.target.value })}
                  aria-label={`주주 ${idx + 1} 관계`}
                  data-testid={`bo-rs-relation-${idx}`}
                >
                  {RELATION_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldCard>
            )}
            <FieldCard
              label="직접지분"
              unit="%"
              hint="발행주식총수에서 자기주식·자기출자지분을 뺀 수로 보유 주식수를 나눈 비율입니다. 다른 법인을 거쳐서만 가진 개인은 0을 넣고 아래에서 그 법인의 소유주로 입력하세요"
            >
              <DecimalInput value={row.directRatioPctStr} onChange={(v) => upd(idx, { ...row, directRatioPctStr: v })} data-testid={`bo-rs-direct-${idx}`} />
            </FieldCard>
          </div>
        ))}
        <button
          type="button"
          onClick={() => set({ boRosterHolders: [...holders, makeRcShareholderRow(rcNewId())] })}
          className="w-full rounded border border-dashed border-emerald-300 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100/50 dark:text-emerald-300"
          data-testid="bo-rs-add"
        >
          + 주주 추가
        </button>
      </ToneCard>

      <RelatedCorpCorpNodes form={view} set={setRc} sectionNum={sectionNum + 1} />

      <ToneCard tone="sky" sectionNum={sectionNum + 1 + (isRcGraphVisible(view) ? 1 : 0)} title="수증자 · 계산된 비율" bodyClassName="space-y-3">
        <FieldCard label="수증자" hint="증여세를 계산할 지배주주등 1인 — 신고서는 수증자별로 작성합니다">
          <select
            className={rcSelectClass}
            value={doneeOptions.some((h) => h.id === form.boRosterDoneeId) ? form.boRosterDoneeId : ""}
            onChange={(e) => set({ boRosterDoneeId: e.target.value })}
            aria-label="수증자"
            data-testid="bo-roster-donee"
          >
            <option value="">-- 수증자 선택 --</option>
            {doneeOptions.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name.trim() || "(이름 없음)"}
              </option>
            ))}
          </select>
        </FieldCard>
        {result ? (
          <div className="space-y-1 rounded-md border border-sky-200 bg-sky-50/70 p-2 text-xs dark:border-sky-800 dark:bg-sky-950/40" data-testid="bo-roster-computed">
            <p>
              지배주주등 합계 <b data-testid="bo-roster-group">{pct(result.groupRatio)}</b> · 수증자{" "}
              <b data-testid="bo-roster-donee-total">{pct(result.doneeRatio)}</b> (직접{" "}
              <span data-testid="bo-roster-donee-direct">
                {pct({
                  numer: result.doneeRatio.numer * result.doneeIndirectRatio.denom - result.doneeIndirectRatio.numer * result.doneeRatio.denom,
                  denom: result.doneeRatio.denom * result.doneeIndirectRatio.denom,
                })}
              </span>{" "}
              + 간접 <span data-testid="bo-roster-donee-indirect">{pct(result.doneeIndirectRatio)}</span>)
            </p>
            {result.echo.controllerNotice && (
              <p className="text-amber-700 dark:text-amber-300" data-testid="bo-roster-notice">
                {result.echo.controllerNotice} — 영 §34의3①: 최대주주등 중 직접보유비율이 가장 큰 자가 개인이면 그 개인, 법인이면 그 법인을 거쳐 직·간접 합이 가장 큰 개인
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="bo-roster-pending">
            {boRosterFormError(form) ?? "입력을 마치면 비율을 계산합니다"}
          </p>
        )}
      </ToneCard>
    </>
  );
}
