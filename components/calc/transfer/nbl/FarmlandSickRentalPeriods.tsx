"use client";

/**
 * 농지 §168의8③7호 「부득이한 사유로 자경할 수 없어 임대」의 **자경하지 못한 기간** 입력 — 집행기준 104의3-168의8-7 「해당기간」. 행의 시작일 = 사유 발생일(사용자 입력 — 2026-12-14 확정).
 *
 * 토글을 켰을 때만 `ToggleCard` children으로 마운트된다(⑧ 검증·⑫ refine·④ 전송과 같은 술어: 농지 ∧ 토글).
 * 시작일·종료일 모두 필수 — 종료일 당일은 제외하는 반열린 구간(자경 기간 입력과 같다). 빈 칸을 양도일이나 보유 전 기간으로 채우지 않는다(⑧이 막는다).
 * 모든 쓰기는 onChange 핸들러다(`useEffect → store` 미러링 없음). 행은 `nblBusinessUsePeriods`와 달리 «사용 형태» 칸이 없다 — 엔진이 읽지 않는 칸을 그리지 않는다.
 */
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { NblSickRentalPeriod } from "@/lib/stores/calc-wizard-asset-nbl";

export interface FarmlandSickRentalPeriodsProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

const iso = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * 행 요약(표시 전용) — 입력한 그대로 보여 준다. 엔진은 종료일 당일을 빼되 종료일이 양도일이면 양도일 당일까지 센다(말일산입 · period-math `extendThroughTransfer`)이므로
 * «종료일 전날까지»로 풀어 쓰면 양도일을 입력한 행에서 사실과 어긋난다. 엔진 step 문구(`부득이한 사유 임대 기간 시작~종료`)와 같은 두 날짜를 쓴다.
 * 읽을 수 없거나 거꾸로이면 줄을 그리지 않는다.
 */
function rowSummary(row: NblSickRentalPeriod): string | null {
  const start = toOptionalDate(row.startDate);
  const end = toOptionalDate(row.endDate);
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  return `사업용으로 보는 기간: ${iso(start)} ~ ${iso(end)} (종료일 당일은 빼고, 종료일이 양도일이면 양도일까지 셉니다)`;
}

export function FarmlandSickRentalPeriods({ asset, onAssetChange }: FarmlandSickRentalPeriodsProps) {
  const rows = asset.nblFarmlandSickRentalPeriods ?? [];

  function patchRow(i: number, patch: Partial<NblSickRentalPeriod>) {
    onAssetChange({ nblFarmlandSickRentalPeriods: rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });
  }

  return (
    <div className="space-y-3" data-field="nblFarmlandSickRentalPeriods" data-testid="nbl-farmland-sick-rental-periods">
      {rows.map((row, i) => {
        const summary = rowSummary(row);
        return (
          <ToneCard
            key={i}
            tone="sky"
            sectionNum={i + 1}
            title="자경하지 못한 기간 (임대·사용대)"
            titleExtra={
              <button
                type="button"
                onClick={() => onAssetChange({ nblFarmlandSickRentalPeriods: rows.filter((_, idx) => idx !== i) })}
                className="ml-auto text-xs text-destructive hover:underline"
                data-testid={`nbl-farmland-sick-rental-${i}-remove`}
              >
                삭제
              </button>
            }
          >
            <FieldCard label="사유 발생일" required hint="질병·고령 등 사유가 발생해 자경을 못 하게 된 날입니다. 이 날부터 기간을 셉니다.">
              <DateInput
                value={row.startDate}
                onChange={(v) => patchRow(i, { startDate: v })}
                data-field={`nblFarmlandSickRentalPeriods.${i}.startDate`}
                data-testid={`nbl-farmland-sick-rental-${i}-start`}
              />
            </FieldCard>
            <FieldCard label="임대가 끝난 날" required hint="이 날은 포함하지 않습니다. 양도일까지 이어졌으면 양도일을 입력하세요.">
              <DateInput
                value={row.endDate}
                onChange={(v) => patchRow(i, { endDate: v })}
                data-field={`nblFarmlandSickRentalPeriods.${i}.endDate`}
                data-testid={`nbl-farmland-sick-rental-${i}-end`}
              />
            </FieldCard>
            {summary && (
              <p className="text-xs text-muted-foreground px-1" data-testid={`nbl-farmland-sick-rental-${i}-summary`}>
                {summary}
              </p>
            )}
          </ToneCard>
        );
      })}
      <button
        type="button"
        onClick={() => onAssetChange({ nblFarmlandSickRentalPeriods: [...rows, { startDate: "", endDate: "" }] })}
        className="w-full rounded-lg border border-dashed border-border py-2 text-xs text-primary hover:border-primary/50 hover:bg-primary/5 transition-colors"
        data-testid="nbl-farmland-sick-rental-add"
      >
        + 기간 추가
      </button>
    </div>
  );
}
