"use client";

/**
 * §45의3 일감몰아주기 — 섹션 3 «간접출자법인·상위 법인» 다층 노드 편집기.
 *
 * 한 목록에 두 종류의 노드를 둔다(배지로 구분):
 *   · 수혜법인 직접 주주 — 주주현황의 법인주주 + 수혜법인 직접지분 (기존 행)
 *   · 상위 전용 법인 — 수혜법인의 주주가 아니면서 다른 법인을 통해 수혜법인에 출자하는 법인(이름만 입력)
 * 노드마다 «개인 보유자»(개인 → 이 법인)와 «상위 법인 보유자»(법인 → 이 법인)를 따로 받는다
 * (상증령 §34의3② 「각 단계의 직접보유비율을 모두 곱하여」·⑱3호 「주식등의 보유를 통하여 … 개재」).
 *
 * 모든 변경은 `related-corp-node-ops.ts` 순수 함수가 만든 patch 를 한 번에 `set()` 한다 — 행과 그 행을 가리키던
 * 참조(상위 법인 보유자·⑭1·2·4호 via)가 같은 patch 에서 바뀐다. `useEffect` 미러링 없음.
 */

import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { TONE } from "@/components/calc/shared/tones";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { DeemedFormState } from "./shared";
import { makeRcIntermediaryRow, makeRcUpperCorpRow, type RcIntermediaryRow } from "./deemed-form-rows";
import {
  RC_NODE_ADD_LIMIT,
  candidateHolders,
  holderSumPct,
  intermediaryLabel,
  isRcGraphVisible,
  pruneRefs,
  removeIntermediaryRow,
} from "./related-corp-node-ops";
import { rcNewId, rcSelectClass, rcTextClass } from "./related-corp-form-styles";

type SetFn = (patch: Partial<DeemedFormState>) => void;

export function RelatedCorpCorpNodes({ form, set, sectionNum }: { form: DeemedFormState; set: SetFn; sectionNum: number }) {
  if (!isRcGraphVisible(form)) return null;

  const rows = form.rcIntermediaryCorps;
  const corpOptions = form.rcShareholders.filter((s) => s.isCorporate);
  const atLimit = rows.length >= RC_NODE_ADD_LIMIT;

  /** 행 목록 변경 — 그 행을 가리키던 참조(⑭1·2·4호·상위 법인 보유자)도 같은 patch 에서 정리한다 */
  const commit = (next: RcIntermediaryRow[]) => set(pruneRefs(next, form.rcSalesPartners));
  const upd = (idx: number, row: RcIntermediaryRow) => commit(rows.map((r, i) => (i === idx ? row : r)));

  return (
    <ToneCard tone="amber" sectionNum={sectionNum} title="간접출자법인 (법인주주·상위 법인의 소유 구조)">
      <CollapsibleHintCard tone="amber" summary="이 화면이 판정하는 구조">
        <p>
          개인이 법인을, 법인이 다시 법인을 보유해 수혜법인에 이어지는 구조를 입력합니다 (상증령 §34의3② 「각 단계의
          직접보유비율을 모두 곱하여」). 수혜법인의 주주가 아닌 상위 법인은 «상위 법인 추가»로 입력하세요. 간접출자법인
          해당 여부(상증령 §34의3⑱ 1·2·3호)는 계산 후 결과의 분류 표에서 확인합니다. 지분율은 직접보유비율(발행주식총수에서
          자기주식·자기출자지분을 뺀 수 기준)입니다.
        </p>
      </CollapsibleHintCard>

      {rows.map((row, idx) => {
        const upper = row.upperOnly === true;
        const sum = holderSumPct(row, parseDecimal);
        const corpOwners = row.corpOwners ?? [];
        const holderPool = candidateHolders(rows, row.id);
        return (
          <div
            key={row.id}
            data-testid={`rc-int-row-${idx}`}
            className="space-y-2 rounded-md border border-amber-200 bg-white dark:bg-gray-900 p-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">간접출자법인 {idx + 1}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-micro font-medium ${upper ? TONE.violet.chip : TONE.sky.chip}`}
                data-testid={`rc-int-kind-${idx}`}
              >
                {upper ? "상위 전용 법인" : "수혜법인 직접 주주"}
              </span>
              <button
                type="button"
                onClick={() => set(removeIntermediaryRow(form, idx))}
                className="ml-auto text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                aria-label={`간접출자법인 ${idx + 1} 삭제`}
              >
                삭제
              </button>
            </div>

            {upper ? (
              <>
                <input
                  type="text"
                  className={rcTextClass}
                  placeholder="법인 이름"
                  value={row.name ?? ""}
                  onChange={(e) => upd(idx, { ...row, name: e.target.value })}
                  aria-label={`간접출자법인 ${idx + 1} 법인 이름`}
                />
                <p className="text-caption text-muted-foreground">
                  수혜법인의 주주가 아니면서 다른 법인을 통해 수혜법인에 출자하는 법인입니다 — 예: 지주회사 → 자회사 →
                  수혜법인에서 지주회사
                </p>
              </>
            ) : (
              <>
                <FieldCard label="법인주주">
                  <select
                    className={rcSelectClass}
                    value={row.corpShareholderId}
                    onChange={(e) => upd(idx, { ...row, corpShareholderId: e.target.value })}
                    aria-label={`간접출자법인 ${idx + 1} 법인주주`}
                  >
                    <option value="">-- 법인주주 선택 --</option>
                    {corpOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.trim() || "(이름 없음)"}
                      </option>
                    ))}
                  </select>
                </FieldCard>
                <FieldCard label="수혜법인 직접지분" unit="%">
                  <DecimalInput
                    value={row.stakeInBeneficiaryPctStr}
                    onChange={(v) => upd(idx, { ...row, stakeInBeneficiaryPctStr: v })}
                    placeholder="수혜법인 지분율"
                  />
                </FieldCard>
              </>
            )}

            <p className="text-caption font-medium text-amber-700 dark:text-amber-300">개인 보유자 (개인 → 이 법인)</p>
            {row.owners.map((owner, oIdx) => (
              <div key={oIdx} className="flex items-center gap-2">
                <select
                  className={rcSelectClass}
                  value={owner.individualId}
                  onChange={(e) =>
                    upd(idx, {
                      ...row,
                      owners: row.owners.map((o, i) => (i === oIdx ? { ...o, individualId: e.target.value } : o)),
                    })
                  }
                  aria-label={`간접출자법인 ${idx + 1} 소유주 ${oIdx + 1}`}
                >
                  <option value="">-- 주주 선택 --</option>
                  {form.rcShareholders
                    .filter((s) => !s.isCorporate)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name.trim() || "(이름 없음)"}
                      </option>
                    ))}
                </select>
                <div className="w-28">
                  <DecimalInput
                    placeholder="소유 지분율"
                    value={owner.ratioPctStr}
                    onChange={(v) =>
                      upd(idx, {
                        ...row,
                        owners: row.owners.map((o, i) => (i === oIdx ? { ...o, ratioPctStr: v } : o)),
                      })
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => upd(idx, { ...row, owners: row.owners.filter((_, i) => i !== oIdx) })}
                  className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                  aria-label={`소유주 ${oIdx + 1} 삭제`}
                >
                  삭제
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => upd(idx, { ...row, owners: [...row.owners, { individualId: "", ratioPctStr: "", dividendIncomeStr: "" }] })}
              className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
            >
              + 개인소유주 추가
            </button>

            <p className="text-caption font-medium text-amber-700 dark:text-amber-300">상위 법인 보유자 (법인 → 이 법인)</p>
            {corpOwners.map((co, cIdx) => {
              // 후보 = 자기·후손 제외한 완성 노드. 이미 고른 값은(이력 등으로 후보 밖이어도) 화면에서 사라지지 않게 남긴다.
              const options = holderPool.some((r) => r.id === co.upperRowId)
                ? holderPool
                : [...holderPool, ...rows.filter((r) => r.id === co.upperRowId)];
              return (
                <div key={cIdx} className="flex items-center gap-2" data-testid={`rc-int-corp-owner-${idx}-${cIdx}`}>
                  <select
                    className={rcSelectClass}
                    value={co.upperRowId}
                    onChange={(e) =>
                      upd(idx, {
                        ...row,
                        corpOwners: corpOwners.map((c, i) => (i === cIdx ? { ...c, upperRowId: e.target.value } : c)),
                      })
                    }
                    aria-label={`간접출자법인 ${idx + 1} 상위 법인 ${cIdx + 1}`}
                  >
                    <option value="">-- 상위 법인 선택 --</option>
                    {options.map((r) => (
                      <option key={r.id} value={r.id}>
                        {intermediaryLabel(r, form)}
                      </option>
                    ))}
                  </select>
                  <div className="w-28">
                    <DecimalInput
                      placeholder="보유 지분율"
                      value={co.ratioPctStr}
                      onChange={(v) =>
                        upd(idx, {
                          ...row,
                          corpOwners: corpOwners.map((c, i) => (i === cIdx ? { ...c, ratioPctStr: v } : c)),
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => upd(idx, { ...row, corpOwners: corpOwners.filter((_, i) => i !== cIdx) })}
                    className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                    aria-label={`상위 법인 ${cIdx + 1} 삭제`}
                  >
                    삭제
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => upd(idx, { ...row, corpOwners: [...corpOwners, { upperRowId: "", ratioPctStr: "" }] })}
              className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
              data-testid={`rc-int-corp-owner-add-${idx}`}
            >
              + 상위 법인 보유자 추가
            </button>

            {/* 파생 표시(useMemo 불필요한 단순 합) — 비차단, 관문은 ⑧ 그래프 검증(G-3) */}
            <p
              className={`text-caption font-mono ${sum.total > 100.01 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground"}`}
              data-testid={`rc-int-holder-sum-${idx}`}
            >
              보유자 합계 {sum.total.toFixed(2)}% (개인 {sum.individual.toFixed(2)}% + 상위 법인 {sum.corp.toFixed(2)}%)
            </p>
          </div>
        );
      })}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={atLimit}
          onClick={() => commit([...rows, makeRcIntermediaryRow(rcNewId())])}
          className="w-full rounded border border-dashed border-amber-300 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100/50 disabled:opacity-50 dark:text-amber-300"
          data-testid="rc-add-intermediary"
        >
          + 간접출자법인 추가
        </button>
        <button
          type="button"
          disabled={atLimit}
          onClick={() => commit([...rows, makeRcUpperCorpRow(rcNewId())])}
          className="w-full rounded border border-dashed border-amber-300 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100/50 disabled:opacity-50 dark:text-amber-300"
          data-testid="rc-add-upper-corp"
        >
          + 상위 법인 추가 (수혜법인 직접 주주가 아닌 법인)
        </button>
      </div>
      {atLimit && (
        <p className="text-caption text-muted-foreground">
          간접출자법인은 {RC_NODE_ADD_LIMIT}개까지 입력할 수 있습니다.
        </p>
      )}
    </ToneCard>
  );
}
