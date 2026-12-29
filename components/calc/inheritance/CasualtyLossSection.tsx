"use client";

/**
 * CasualtyLossSection — §23 재해손실공제 입력 (상속세 Step 4 내부)
 *
 * UI 설계: docs/02-design/features/inheritance-casualty-loss-deduction.ui.design.md
 * steps.tsx 800줄 정책 분리(2026-06-12). 외부 동작·마크업 동일.
 */

import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput, formatKRW, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleChip } from "@/components/calc/inputs/ToggleChip";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { foreignAddressHeirCondition } from "@/lib/calc/inheritance-gift-filing-deadline";
import { activeCasualtyRows, casualtyAssetValue, type CasualtyLossFormRow } from "@/lib/calc/casualty-loss-form";
import { inheritanceAssetNames } from "@/lib/calc/inheritance-result-warnings";
import { CASUALTY_LOSS_NON_RESIDENT_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import { CASUALTY_LOSS_FILING_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import type { FormState, FormSet } from "./shared";

/** §23 재난 종류 enum → 한국어 라벨 (단일 출처 — RadioCardGroup·결과 표시 공용) */
const DISASTER_TYPE_LABELS: Record<
  "fire" | "collapse" | "explosion" | "environmental" | "natural" | "other",
  string
> = {
  fire: "화재",
  collapse: "붕괴",
  explosion: "폭발",
  environmental: "환경오염사고",
  natural: "자연재해",
  other: "기타",
};

export function CasualtyLossSection({
  form,
  set,
}: {
  form: FormState;
  set: FormSet;
}) {
  const assets = [...form.estateItems, ...form.stockItems];
  const names = inheritanceAssetNames(assets);
  const rows = activeCasualtyRows(form);
  const nonResident = form.decedentType === "non_resident";
  // 재산별 손실 − 보전, 0 미만은 0 — 엔진 calcCasualtyLossDeduction과 같은 산식
  const rowDeduction = (r: CasualtyLossFormRow) => Math.max(0, parseAmount(r.value) - parseAmount(r.compensated));
  const autoDeduction = rows.reduce((sum, r) => sum + rowDeduction(r), 0);
  /** 옛 이력 — 재산을 고르지 않고 한 금액으로 저장한 손실 */
  const legacyValue = parseAmount(form.casualtyLossValue);

  const toggleAsset = (id: string, on: boolean) => {
    if (!on) return set({ casualtyLossItems: rows.filter((r) => r.estateItemId !== id) });
    const moved = rows.length === 0 && legacyValue > 0;
    set({
      casualtyLossItems: [
        ...rows,
        { estateItemId: id, value: moved ? form.casualtyLossValue : "", compensated: moved ? form.casualtyLossCompensated : "" },
      ],
      ...(moved ? { casualtyLossValue: "", casualtyLossCompensated: "" } : {}),
    });
  };
  const updateRow = (id: string, patch: Partial<CasualtyLossFormRow>) =>
    set({ casualtyLossItems: rows.map((r) => (r.estateItemId === id ? { ...r, ...patch } : r)) });

  const disasterTypeOptions = (
    Object.keys(DISASTER_TYPE_LABELS) as Array<keyof typeof DISASTER_TYPE_LABELS>
  ).map((v) => ({ value: v, label: DISASTER_TYPE_LABELS[v] }));

  return (
    <ToggleCard
      lawLinks="상증법"
      tone="rose"
      title="재해손실공제 신청 (상증법 §23)"
      description={`신고기한(상속개시일이 속하는 달의 말일부터 6개월, ${foreignAddressHeirCondition(form.deathDate)} 9개월 · 말일이 토요일·일요일·공휴일·근로자의 날이면 그 다음날) 이내 화재·붕괴·폭발·자연재해 등으로 상속재산이 멸실·훼손된 경우 과세가액에서 공제`}
      checked={form.casualtyLossEnabled}
      onCheckedChange={(v) => set({ casualtyLossEnabled: v })}
    >
      {nonResident && (
        <p className="text-caption text-amber-700 dark:text-amber-300" data-testid="casualty-non-resident">
          {CASUALTY_LOSS_NON_RESIDENT_NOTICE}
        </p>
      )}
      {/* ① 재난 정보 (sky 카드) */}
      <ToneCard tone="sky" sectionNum={1} title="재난 정보" bodyClassName="space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">재난 종류</p>
          <RadioCardGroup
            lawLinks="상증법"
            name="casualtyLossType"
            tone="sky"
            layout="inline"
            value={form.casualtyLossType}
            onChange={(v) =>
              set({
                casualtyLossType: v as FormState["casualtyLossType"],
              })
            }
            options={disasterTypeOptions}
          />
        </div>
        <div data-testid="casualty-disaster-date">
          <FieldCard
            label="재난 발생일"
            hint={`§23 요건 — 상속개시일 이후, 신고기한(상속개시일이 속하는 달의 말일부터 6개월, ${foreignAddressHeirCondition(form.deathDate)} 9개월 · 말일이 토요일·일요일·공휴일·근로자의 날이면 그 다음날까지, 국세기본법 §5①) 이내 발생한 재난이어야 합니다.`}
          >
            <DateInput
              value={form.casualtyLossDate}
              onChange={(v) => set({ casualtyLossDate: v })}
            />
          </FieldCard>
        </div>
      </ToneCard>

      {/* ② 손실 산정 (rose 카드) */}
      <ToneCard tone="rose" sectionNum={2} title="손실 산정" bodyClassName="space-y-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">손실된 상속재산 (여러 개 선택)</p>
          {assets.length === 0 ? (
            <p className="text-caption text-muted-foreground">「상속재산」 단계에서 재산을 먼저 입력하세요.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="손실된 상속재산" data-testid="casualty-asset-chips">
              {assets.map((a) => (
                <ToggleChip
                  key={a.id}
                  tone="rose"
                  label={names.get(a.id)!}
                  checked={rows.some((r) => r.estateItemId === a.id)}
                  onCheckedChange={(on) => toggleAsset(a.id, on)}
                  data-testid={`casualty-asset-${a.id}`}
                />
              ))}
            </div>
          )}
          {legacyValue > 0 && rows.length === 0 && (
            <p className="text-caption text-amber-700 dark:text-amber-300" data-testid="casualty-legacy-notice">
              저장된 손실가액 {formatKRW(legacyValue)}은 어느 재산의 손실인지 정해지지 않았습니다. 재산을 고르면 그 재산의 금액으로 옮깁니다.
            </p>
          )}
        </div>

        {rows.map((r) => {
          const asset = assets.find((a) => a.id === r.estateItemId)!;
          const value = casualtyAssetValue(asset, form.deathDate);
          const over = value !== undefined && parseAmount(r.value) > value;
          return (
            <div
              key={r.estateItemId}
              data-testid={`casualty-row-${r.estateItemId}`}
              role="group"
              aria-label={names.get(asset.id)}
              className="space-y-2 rounded-lg border border-rose-200 bg-white/60 p-3 dark:border-rose-800 dark:bg-rose-950/20"
            >
              <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold text-rose-800 dark:text-rose-200">
                <span>{names.get(asset.id)}</span>
                <span className="font-normal">
                  평가액 {value === undefined ? "미입력" : <span className="font-mono tabular-nums">{formatKRW(value)}</span>}
                </span>
              </p>
              <CurrencyInput
                label="재해손실재산가액"
                value={r.value}
                onChange={(v) => updateRow(r.estateItemId, { value: v })}
                hint="재난으로 멸실·훼손된 상속재산의 가액 (§20②). 일부만 훼손됐으면 손실된 부분의 가액입니다(재는 방법은 확인 필요). 이 재산의 평가액을 넘을 수 없습니다. 복구비·재건축비가 아닙니다."
              />
              {over && (
                <p role="alert" className="text-caption text-destructive" data-testid={`casualty-over-${r.estateItemId}`}>
                  이 재산의 평가액보다 큽니다. 평가액 이하로 고치세요.
                </p>
              )}
              <CurrencyInput
                label="보전가능금액"
                value={r.compensated}
                onChange={(v) => updateRow(r.estateItemId, { compensated: v })}
                hint="보험금 수령액·구상권 행사로 보전 가능한 금액. 없으면 비워 두세요. 손실가액에서 빼며, 법 §23① 단서(보전받을 수 있으면 공제하지 않음)의 해석은 확인 필요합니다."
              />
            </div>
          );
        })}

        {!nonResident && (
          <>
            {/* 자동계산 박스 */}
            <div className="rounded-md border border-rose-200 bg-rose-100/60 px-3 py-2 text-xs space-y-1 dark:bg-rose-900/40">
              <p className="text-rose-700 font-medium dark:text-rose-300">
                공제 신청액 = 재산별 (재해손실재산가액 − 보전가능금액)의 합계
              </p>
              <p
                data-testid="casualty-preview"
                className="text-right font-mono tabular-nums text-rose-900 font-semibold text-sm dark:text-rose-200"
              >
                {autoDeduction.toLocaleString("ko-KR")}
              </p>
            </div>
            <p className="text-caption text-muted-foreground">{CASUALTY_LOSS_FILING_NOTICE}</p>
          </>
        )}
      </ToneCard>
    </ToggleCard>
  );
}
