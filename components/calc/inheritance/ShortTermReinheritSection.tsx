"use client";

/**
 * 단기재상속공제 (§30) 입력 섹션 — 재산별 구분 (집행 30-22-1②)
 *
 * 1차 상속마다 상속개시일(banding 자동) + 전의 산출세액·상속재산가액 + 재상속분 재산 목록.
 * 첫 건은 평면 필드 `shortTermReinherit*`, 두 번째부터는 `shortTermReinheritExtraPriors`
 * (서로 다른 상속에서 받은 재산 — 상증령 §22 · 사전-2025-법규재산-0416, 세액공제 리뷰 N-25).
 * steps.tsx Step5에서 분리 (800줄 정책).
 */

import { useState } from "react";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { shortTermReinheritOrdinal } from "@/lib/tax-engine/credits/short-term-reinheritance";
import type { ShortTermReinheritPriorForm } from "@/lib/calc/short-term-reinherit-input";
import { ShortTermReinheritPriorFields } from "./ShortTermReinheritPriorFields";
import type { FormState, FormSet } from "./shared";

const EMPTY_PRIOR: ShortTermReinheritPriorForm = {
  priorDeathDate: "",
  taxPaid: "",
  priorEstateValue: "",
  priorTaxEquivalent: "",
  priorTaxableValue: "",
  assets: [],
};

/** 첫 건 — 화면 값과 평면 폼 필드의 대응 */
function firstPriorPatch(patch: Partial<ShortTermReinheritPriorForm>): Partial<FormState> {
  return {
    ...(patch.priorDeathDate !== undefined ? { shortTermReinheritPriorDeathDate: patch.priorDeathDate } : {}),
    ...(patch.taxPaid !== undefined ? { shortTermReinheritTaxPaid: patch.taxPaid } : {}),
    ...(patch.priorEstateValue !== undefined ? { shortTermReinheritPriorEstateValue: patch.priorEstateValue } : {}),
    ...(patch.priorTaxEquivalent !== undefined ? { shortTermReinheritPriorTaxEquivalent: patch.priorTaxEquivalent } : {}),
    ...(patch.priorTaxableValue !== undefined ? { shortTermReinheritPriorTaxableValue: patch.priorTaxableValue } : {}),
    ...(patch.assets !== undefined ? { shortTermReinheritAssets: patch.assets } : {}),
  };
}

export function ShortTermReinheritSection({
  form,
  set,
}: {
  form: FormState;
  set: FormSet;
}) {
  const extras = form.shortTermReinheritExtraPriors;
  // 삭제하면 뒤 건이 앞 칸으로 당겨진다 — 다시 마운트해 날짜 칸에 치다 만 글자가 남지 않게 한다
  const [epoch, setEpoch] = useState(0);
  const firstValue: ShortTermReinheritPriorForm = {
    priorDeathDate: form.shortTermReinheritPriorDeathDate,
    taxPaid: form.shortTermReinheritTaxPaid,
    priorEstateValue: form.shortTermReinheritPriorEstateValue,
    priorTaxEquivalent: form.shortTermReinheritPriorTaxEquivalent,
    priorTaxableValue: form.shortTermReinheritPriorTaxableValue,
    assets: form.shortTermReinheritAssets,
  };
  const updateExtra = (i: number, patch: Partial<ShortTermReinheritPriorForm>) =>
    set({ shortTermReinheritExtraPriors: extras.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) });

  // 첫 건 삭제 — 다음 건을 평면 필드로 올린다. 옛 첫 건의 경과 연수·단일 분자는 따라가지 않는다
  const removeFirst = () => {
    setEpoch((n) => n + 1);
    const [next, ...rest] = extras;
    set({
      ...firstPriorPatch({ ...next, priorTaxableValue: next.priorTaxableValue ?? "" }),
      shortTermReinheritExtraPriors: rest,
      shortTermReinheritYears: "",
      shortTermReinheritAssetValue: "",
    });
  };

  // 날짜가 없어도 다른 값이 남아 있으면(예전 이력) 보여 준다 — ⑧이 날짜를 요구하는데 쓰인 값이 보이지 않았다(세액공제 리뷰 N-23)
  const showDetails =
    Boolean(form.shortTermReinheritPriorDeathDate) ||
    [form.shortTermReinheritTaxPaid, form.shortTermReinheritPriorEstateValue, form.shortTermReinheritPriorTaxEquivalent, form.shortTermReinheritPriorTaxableValue].some(
      (v) => v.trim() !== "",
    ) ||
    form.shortTermReinheritAssets.length > 0 ||
    extras.length > 0;

  return (
    <ToneCard
      tone="sky"
      bodyClassName="space-y-3"
      title={<>단기재상속공제 (§30) <LawArticleModal legalBasis="상증법 §30" label="§30" /></>}
    >
      <p className="text-xs text-gray-600 dark:text-gray-400">
        피상속인이 10년 이내에 상속받은 재산이 다시 상속되는 경우, 1차 상속개시일과 재상속되는 재산을 종류별로
        입력하면 전의 산출세액 중 재상속분 상당액에 공제율(경과 구간별)을 적용해 공제합니다.
      </p>

      {extras.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">1차 상속 {shortTermReinheritOrdinal(0)}</p>
          <button
            type="button"
            onClick={removeFirst}
            className="rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-400"
          >
            이 1차 상속 삭제
          </button>
        </div>
      )}
      <div key={`first-${epoch}`} data-testid="reinherit-prior-0" className="space-y-3">
      <ShortTermReinheritPriorFields
        value={firstValue}
        onChange={(patch) => set(firstPriorPatch(patch))}
        deathDate={form.deathDate}
        first
        showDetails={showDetails}
        legacyYears={form.shortTermReinheritYears || undefined}
      />
      </div>

      {extras.map((prior, i) => (
        <div
          key={`${epoch}-${i}`}
          role="group"
          aria-label={`1차 상속 ${shortTermReinheritOrdinal(i + 1)}`}
          data-testid={`reinherit-extra-prior-${i}`}
          className="space-y-3 border-t border-sky-200 dark:border-sky-800 pt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">1차 상속 {shortTermReinheritOrdinal(i + 1)}</p>
            <button
              type="button"
              onClick={() => {
                setEpoch((n) => n + 1);
                set({ shortTermReinheritExtraPriors: extras.filter((_, idx) => idx !== i) });
              }}
              className="rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-400"
            >
              이 1차 상속 삭제
            </button>
          </div>
          <ShortTermReinheritPriorFields
            value={prior}
            onChange={(patch) => updateExtra(i, patch)}
            deathDate={form.deathDate}
            first={false}
            showDetails
          />
        </div>
      ))}

      {showDetails && (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => set({ shortTermReinheritExtraPriors: [...extras, { ...EMPTY_PRIOR, assets: [] }] })}
            className="w-full rounded-md border border-dashed border-sky-400 py-2 text-xs font-medium text-sky-700 hover:bg-sky-50 dark:text-sky-300"
          >
            + 1차 상속 추가
          </button>
          <p className="text-caption text-gray-600 dark:text-gray-400">
            10년 안에 서로 다른 상속에서 받은 재산이 각각 다시 상속될 때만 추가하세요. 상속마다 따로 계산해 더합니다(상증령 §22).
          </p>
        </div>
      )}
    </ToneCard>
  );
}
