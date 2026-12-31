"use client";

/**
 * 1차 상속 한 건의 입력 — `ShortTermReinheritSection`이 건수만큼 그린다(세액공제 리뷰 N-25).
 * 긴 안내(증여재산 가산·일부 매각)는 첫 건에만 둔다.
 */

import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import {
  deriveShortTermReinheritBand,
  getShortTermReinheritRate,
  isShortTermReinheritPre2020Regime,
  shortTermReinheritBandLabel,
} from "@/lib/tax-engine/credits/short-term-reinheritance";
import { isUnrealIsoDate } from "@/lib/calc/prior-gift-date-rule";
import type { ShortTermReinheritPriorForm } from "@/lib/calc/short-term-reinherit-input";

export function ShortTermReinheritPriorFields({
  value,
  onChange,
  deathDate,
  first,
  showDetails,
  legacyYears,
}: {
  value: ShortTermReinheritPriorForm;
  onChange: (patch: Partial<ShortTermReinheritPriorForm>) => void;
  deathDate: string;
  first: boolean;
  showDetails: boolean;
  /** 첫 건의 옛 「경과 연수」 — 날짜가 비어 있으면 안내한다 */
  legacyYears?: string;
}) {
  const assets = value.assets;
  const addAsset = () => onChange({ assets: [...assets, { name: "", value: "" }] });
  const updateAsset = (i: number, patch: Partial<{ name: string; value: string }>) =>
    onChange({ assets: assets.map((a, idx) => (idx === i ? { ...a, ...patch } : a)) });
  const removeAsset = (i: number) => onChange({ assets: assets.filter((_, idx) => idx !== i) });

  // banding 자동 표시 (1차·2차 상속개시일 모두 있을 때) — 엔진 헬퍼 단일 진실
  const bandInfo =
    value.priorDeathDate && deathDate && !isUnrealIsoDate(value.priorDeathDate) && !isUnrealIsoDate(deathDate)
      ? (() => {
          try {
            const band = deriveShortTermReinheritBand(value.priorDeathDate, deathDate);
            return { band, rate: getShortTermReinheritRate(band) };
          } catch {
            return null;
          }
        })()
      : null;
  const pre2020 = isShortTermReinheritPre2020Regime(deathDate);

  return (
    <>
      {/* 1차 상속개시일 — banding 자동 */}
      <FieldCard
        label="1차(전의) 상속개시일"
        hint="피상속인이 이 재산을 상속받은 날. 현재 상속개시일과의 경과 구간으로 공제율이 자동 산정됩니다."
      >
        <DateInput value={value.priorDeathDate} onChange={(v) => onChange({ priorDeathDate: v })} />
      </FieldCard>

      {!value.priorDeathDate && legacyYears && (
        <p data-testid="reinherit-legacy-years" className="text-xs text-amber-700 dark:text-amber-300">
          예전 입력의 「경과 연수 {legacyYears}년」이 남아 있습니다 — 햇수만으로는 공제율 구간(§30②2호 「N년 이내」)을 확인할 수
          없으니 1차 상속개시일을 입력하세요.
        </p>
      )}

      {bandInfo && (
        <div className="rounded-md bg-sky-100/60 border border-sky-200 px-3 py-2 text-xs text-sky-800 dark:text-sky-200 dark:bg-sky-900/40">
          경과 구간 <b>{shortTermReinheritBandLabel(bandInfo.band)}</b> → 공제율{" "}
          <b>{(bandInfo.rate * 100).toFixed(0)}%</b>
          {bandInfo.rate === 0 && " (10년 초과 — 공제 없음)"}
        </div>
      )}

      {showDetails && (
        <>
          <FieldCard
            label="전의 상속세 산출세액"
            hint="1차 상속의 전체 산출세액(결정세액·특정 상속인 몫 아님). §30②1호 계수."
          >
            <CurrencyInput
              label="전의 상속세 산출세액"
              hideLabel
              value={value.taxPaid}
              onChange={(v) => onChange({ taxPaid: v })}
            />
          </FieldCard>

          <FieldCard
            label="전의 상속재산가액"
            hint="1차 총상속재산(채무공제 전, 과세가액 아님) + 1차 상속세에 가산한 상속인·수유자의 사전증여재산. §30②1호 분모."
          >
            <CurrencyInput
              label="전의 상속재산가액"
              hideLabel
              value={value.priorEstateValue}
              onChange={(v) => onChange({ priorEstateValue: v })}
            />
          </FieldCard>

          {first && (
          <p data-testid="reinherit-prior-estate-gift-note" className="text-caption text-gray-600 dark:text-gray-400">
            이 앱의 1차 결과 「총상속재산 (채무공제 전)」에는 증여재산이 빠져 있으니, 1차 상속세 과세가액에 가산한 증여재산 중 상속인·수유자가
            받은 금액을 더해서 넣으세요(§30① 괄호).
            {isShortTermReinheritPre2020Regime(deathDate) &&
              " 2019.12.31. 이전 상속개시분도 가산한 증여재산을 넣습니다(서일46014-10556). 상속인·수유자가 아닌 사람이 받은 증여까지 넣는지는 확인 필요입니다."}
          </p>

          )}

          <FieldCard
            label="전의 상속세 과세가액 (선택)"
            hint="전의 상속세 과세가액 = 총상속재산 − 공과금 등 + 증여재산가액. 1차 상속의 금액입니다. 넣으면 결과 산식을 §30②1호의 두 단계(과세가액 상당액 → 공제세액)로 보여 줍니다. 서로 지워지는 값이라 공제액은 달라지지 않습니다."
          >
            <CurrencyInput
              label="전의 상속세 과세가액"
              hideLabel
              value={value.priorTaxableValue ?? ""}
              onChange={(v) => onChange({ priorTaxableValue: v })}
            />
          </FieldCard>

          {pre2020 && (
            <FieldCard
              label="전의 상속세 상당액"
              hint="2019.12.31. 이전 상속개시분은 재상속분 재산가액 합계에서 이 금액을 뺍니다(구 §30③). 1차 상속 때 실제 부담한 상속세(신고세액공제 등을 뺀 뒤) 중 재상속 재산 몫이고, 누가 냈는지와 관계없이 뺍니다. 없으면 0."
            >
              <CurrencyInput
                label="전의 상속세 상당액"
                hideLabel
                value={value.priorTaxEquivalent}
                onChange={(v) => onChange({ priorTaxEquivalent: v })}
              />
            </FieldCard>
          )}

          {/* 2019.12.31. 이전 상속개시분은 전의 상속재산가액이 필수라 전부 재상속 입력이 없다(⑧) */}
          {!pre2020 && (
            <p data-testid="reinherit-whole-note" className="text-xs text-amber-700 dark:text-amber-300">
              전의 상속재산가액과 아래 재상속분 재산을 모두 비워 두면 1차에서 상속받은 재산이 전부 다시 상속된 것으로 보고 전의 산출세액
              전체에 공제율을 적용합니다. 일부만 다시 상속되면 두 항목을 모두 입력하세요.
            </p>
          )}

          {/* 재상속분 재산 목록 (재산별 구분) */}
          <div className="rounded-md border border-sky-100 bg-white/60 dark:bg-white/5 p-2.5 space-y-2">
            <p className="text-caption font-semibold text-sky-700 dark:text-sky-300">
              재상속분 재산 (재산별 구분 — 집행 30-22-1②)
            </p>
            <p className="text-caption text-gray-600 dark:text-gray-400">
              피상속인이 1차에서 받아 다시 상속되는 재산을 종류별로 입력. 가액은{" "}
              <b>1차 상속 당시 평가액</b>(2차 평가액 아님). 1차 피상속인에게서 사전증여로 받아 1차 상속세 과세가액에 가산된 재산이 다시
              상속되면 그 가산한 가액도 함께 넣으세요(§30① 괄호).
            </p>
            {first && (
            <CollapsibleHintCard tone="sky" summary="1차에서 받은 재산을 팔고 일부만 남았을 때">
              <p data-testid="reinherit-partial-sale-note" className="leading-snug">
                1차 평가액 전부가 아니라 재상속된 비율만큼만 넣으세요. 예: 1차 평가액 8억원인 재산을 20억원에 팔고 그중 절반인 10억원만
                재상속되면 8억원의 절반인 4억원(재산세과-902, 2010.1.4.). 이 회신은 2009년 재상속 사안이고, 2020.1.1. 이후 상속개시분을 직접 다룬
                회신은 찾지 못했습니다(확인 필요).
              </p>
            </CollapsibleHintCard>
            )}
            {assets.map((a, i) => (
              <div key={i} className="flex items-start gap-2">
                <input
                  type="text"
                  value={a.name}
                  onChange={(e) => updateAsset(i, { name: e.target.value })}
                  placeholder="재산 명칭 (예: 비상장주식)"
                  className="w-32 shrink-0 rounded-md border border-input bg-background px-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex-1">
                  <CurrencyInput label="재상속분 가액" hideLabel value={a.value} onChange={(v) => updateAsset(i, { value: v })} />
                </div>
                <button
                  type="button"
                  onClick={() => removeAsset(i)}
                  className="shrink-0 rounded-md border border-rose-200 px-2 py-2 text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-400"
                >
                  삭제
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={addAsset}
              className="w-full rounded-md border border-dashed border-sky-300 py-2 text-xs text-sky-700 hover:bg-sky-50 dark:text-sky-300"
            >
              + 재상속 재산 추가
            </button>
          </div>
        </>
      )}
    </>
  );
}
