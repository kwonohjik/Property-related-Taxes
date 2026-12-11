"use client";

/**
 * §45의3 일감몰아주기 — 매출처 카드의 «상증령 §34의3⑭ 출자관계별 추가 과세제외» 박스(1·2·3·4호).
 *
 * 렌더 게이트는 부모가 `isRcSec14Visible(row)`(특수관계법인 · ⑩ 호 미선택)로 건다 — ④ 전송·⑧ 검증과 같은 술어(3중 패턴).
 * 2호·4호는 추가로 섹션 3이 열려 있을 때(`isRcGraphVisible`)만 그린다 — via(지주회사·간접출자법인)를 고를 노드가 없으면 입력할 수 없다.
 *
 * 2호·4호는 «적용» 토글을 두지 않는다(강행 규정 — 「포함하여 계산한다」). **법인 select 자체가 사실 선언**이고,
 * 명부에 없는 사실(지주회사 여부·자법인 관계·가·나·다목)만 ToggleCard 로 받는다. 선언 OFF = 불성립 + 확인 필요 고지(엔진).
 */

import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import type { DeemedFormState } from "./shared";
import type { RcSalesRow, RcSec14Form } from "./deemed-form-rows";
import type { RcSec14n2Facts } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RcSec14n4Facts } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import { intermediaryLabel, isCompleteNode, isRcGraphVisible } from "./related-corp-node-ops";
import { rcSelectClass } from "./related-corp-form-styles";
import { GIFT_RULING } from "@/lib/tax-engine/legal-codes/inheritance-gift";

type FactDef = { key: string; title: string; description: string };
type AnyFacts = { [k: string]: boolean | undefined };
type AnyLink = RcSec14Form<AnyFacts>;

const N2_FACTS: FactDef[] = [
  { key: "holdingCompany", title: "지주회사에 해당", description: "독점규제 및 공정거래에 관한 법률 §2제7호에 따른 지주회사입니다 (상증령 §34의3⑩4호)" },
  { key: "beneficiaryIsSubOrGrandchild", title: "수혜법인이 자회사 또는 손자회사", description: "수혜법인이 그 지주회사의 자회사 또는 손자회사에 해당합니다" },
  { key: "partnerIsOtherSubOrGrandchild", title: "이 매출처가 다른 자회사 또는 손자회사", description: "이 매출처(특수관계법인)가 그 지주회사의 다른 자회사 또는 손자회사에 해당합니다" },
];

const N4_FACTS: FactDef[] = [
  { key: "childCorpRelation", title: "각각 간접출자법인의 자법인", description: "수혜법인과 이 매출처가 그 간접출자법인의 자법인에 해당합니다 (그 간접출자법인이 각각의 최대주주등)" },
  { key: "noRulingHolding", title: "가목 충족", description: "지배주주등 및 지배주주의 특수관계인(그 간접출자법인은 제외한다)이 수혜법인 및 특수관계법인의 주식등을 보유하지 않을 것 — 수혜법인 쪽 보유는 주주현황으로 자동 판정합니다" },
  { key: "noCrossHolding", title: "나목 충족", description: "특수관계법인이 수혜법인의 주식등을 직접 또는 간접으로 보유하지 않고 수혜법인이 특수관계법인의 주식등을 직접 또는 간접으로 보유하지 않을 것" },
  { key: "noInterveningHolding", title: "다목 충족", description: "수혜법인 및 특수관계법인이 지배주주등과 수혜법인 및 특수관계법인 사이에 주식보유를 통하여 개재되어 있는 법인의 주식을 직접 또는 간접으로 보유하지 않을 것" },
];

interface Props {
  form: DeemedFormState;
  row: RcSalesRow;
  idx: number;
  onChange: (row: RcSalesRow) => void;
}

export function RelatedCorpSec14Block({ form, row, idx, onChange }: Props) {
  const nodes = form.rcIntermediaryCorps.filter(isCompleteNode);
  const graphOpen = isRcGraphVisible(form);

  /** 2호 → 매출처 행에 반영(없애면 키 자체를 지운다 — ④가 «값이 없으면 키 없음»으로 읽는다) */
  const commitN2 = (next: AnyLink | undefined) => {
    const { sec14n2: _drop, ...rest } = row;
    void _drop;
    onChange(next ? { ...rest, sec14n2: next as RcSec14Form<RcSec14n2Facts> } : rest);
  };
  const commitN4 = (next: AnyLink | undefined) => {
    const { sec14n4: _drop, ...rest } = row;
    void _drop;
    onChange(next ? { ...rest, sec14n4: next as RcSec14Form<RcSec14n4Facts> } : rest);
  };

  /** 2호·4호 공용 — via select + 보유비율 + 사실 확인 ToggleCard */
  function renderLink(clause: 2 | 4, value: AnyLink | undefined, facts: FactDef[], setLink: (next: AnyLink | undefined) => void) {
    const who = clause === 2 ? "지주회사" : "간접출자법인";
    return (
      <div className="mt-2 space-y-2" data-testid={`rc-s14n${clause}-${idx}`}>
        <p className="text-caption font-medium text-violet-700 dark:text-violet-300">
          {clause === 2
            ? "§⑭2호 — 이 매출처가 지주회사의 다른 자회사 또는 손자회사인가"
            : "§⑭4호 — 이 매출처가 간접출자법인의 다른 자법인인가"}
        </p>
        <select
          className={rcSelectClass}
          value={value?.viaRowId ?? ""}
          onChange={(e) =>
            setLink(
              e.target.value === ""
                ? undefined
                : { viaRowId: e.target.value, stakePctStr: value?.stakePctStr ?? "", facts: value?.facts ?? {} },
            )
          }
          aria-label={`매출처 ${idx + 1} ⑭${clause}호 ${who}`}
        >
          <option value="">-- 해당 없음 --</option>
          {nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {intermediaryLabel(n, form)}
            </option>
          ))}
        </select>
        {nodes.length === 0 && (
          <p className="text-caption text-muted-foreground">먼저 섹션 3에 {who}를 간접출자법인으로 입력하세요.</p>
        )}
        {value && (
          <div className="space-y-2">
            <FieldCard
              label={`그 ${who}의 특수관계법인에 대한 주식보유비율`}
              unit="%"
              hint={
                clause === 2
                  ? `지주회사가 이 매출처를 직접 보유하는 비율과 간접 보유하는 비율의 합계 (${GIFT_RULING.RC_HOLDING_RATIO})`
                  : `이 매출처를 직접·간접으로 보유하는 비율의 합계 — ${GIFT_RULING.RC_HOLDING_RATIO}은 ⑭2호·3호만 명시, 4호는 같은 해석 준용(확인 필요)`
              }
            >
              <DecimalInput
                value={value.stakePctStr}
                onChange={(v) => setLink({ ...value, stakePctStr: v })}
                placeholder="주식보유비율"
                data-testid={`rc-s14n${clause}-stake-${idx}`}
              />
            </FieldCard>
            {facts.map((f) => (
              <ToggleCard
                key={f.key}
                tone="violet"
                size="sm"
                title={f.title}
                description={f.description}
                checked={value.facts[f.key] === true}
                onCheckedChange={(v) => setLink({ ...value, facts: { ...value.facts, [f.key]: v } })}
                data-testid={`rc-s14n${clause}-fact-${idx}-${f.key}`}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded border border-violet-100 bg-violet-50/60 p-2 dark:bg-violet-950/40">
      {row.exclusionTypes.includes("sec10_3") && (
        <p className="mb-1 text-caption text-violet-700 dark:text-violet-300" data-testid={`rc-sec14-remainder-note-${idx}`}>
          ⑩3호 과세제외액을 뺀 나머지 매출액에 ⑭를 적용합니다 ({GIFT_RULING.RC_REMAINDER} · {GIFT_RULING.RC_SEC14_1_REMAINDER})
        </p>
      )}
      <p className="text-caption font-medium text-violet-700 dark:text-violet-300">§⑭1호 — 이 매출처가 간접출자법인인가</p>
      <select
        className={`${rcSelectClass} mt-1`}
        value={row.intermediaryCorpShareholderId}
        onChange={(e) => onChange({ ...row, intermediaryCorpShareholderId: e.target.value })}
        aria-label={`매출처 ${idx + 1} 간접출자법인`}
      >
        <option value="">-- 해당 없음 --</option>
        {nodes.map((c) => (
          <option key={c.id} value={c.corpShareholderId}>
            {intermediaryLabel(c, form)}
          </option>
        ))}
      </select>
      <p className="mt-1 text-caption text-violet-700 dark:text-violet-400">
        간접출자법인이면 그 법인을 경유하는 출자관계에서 이 매출처 매출액 전액이 과세제외됩니다 (§⑱ 1·2·3호에 해당할 때만 성립 — 결과의 분류 표에서 확인).
      </p>

      {graphOpen && renderLink(2, row.sec14n2 as AnyLink | undefined, N2_FACTS, commitN2)}

      <p className="mt-2 text-caption font-medium text-violet-700 dark:text-violet-300">§⑭3호 지배주주등 보유비율 (이 법인에 출자한 수증자)</p>
      <p className="text-caption text-muted-foreground">
        지배주주등의 이 법인에 대한 보유비율은 직접보유비율과 간접보유비율의 합계입니다 ({GIFT_RULING.RC_HOLDING_RATIO})
      </p>
      {row.rulingStakes.map((stake, sIdx) => (
        <div key={sIdx} className="mt-1 flex items-center gap-2">
          <select
            className={rcSelectClass}
            value={stake.shareholderId}
            onChange={(e) =>
              onChange({
                ...row,
                rulingStakes: row.rulingStakes.map((s, i) => (i === sIdx ? { ...s, shareholderId: e.target.value } : s)),
              })
            }
            aria-label={`매출처 ${idx + 1} §⑭ 주주 ${sIdx + 1}`}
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
          <div className="w-24">
            <DecimalInput
              placeholder="보유비율"
              value={stake.ratioPctStr}
              onChange={(v) =>
                onChange({
                  ...row,
                  rulingStakes: row.rulingStakes.map((s, i) => (i === sIdx ? { ...s, ratioPctStr: v } : s)),
                })
              }
            />
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...row, rulingStakes: row.rulingStakes.filter((_, i) => i !== sIdx) })}
            className="text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
            aria-label={`§⑭ ${sIdx + 1} 삭제`}
          >
            삭제
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange({ ...row, rulingStakes: [...row.rulingStakes, { shareholderId: "", ratioPctStr: "" }] })}
        className="mt-1 text-xs font-medium text-violet-700 hover:underline dark:text-violet-300"
      >
        + 지배주주등 보유비율 추가
      </button>

      {graphOpen && renderLink(4, row.sec14n4 as AnyLink | undefined, N4_FACTS, commitN4)}

      {graphOpen && (
        <p className="mt-2 text-caption text-muted-foreground">
          ⑭1호·4호는 그 간접출자법인을, ⑭2호는 그 지주회사를 경유하는 출자관계에만, ⑭3호는 모든 출자관계에 적용합니다. 동시에 해당하면 더 큰 금액이
          적용됩니다 (상증령 §34의3⑭ 후단).
        </p>
      )}
    </div>
  );
}
