"use client";

/**
 * 거주 정보 입력 섹션 (1세대1주택 + housing 자산 전용).
 *
 * 표2 장특공제(보유 4%/년 + 거주 4%/년, 최대 80%) 계산용.
 * 비연속 거주 사례를 정확히 반영하기 위해 입주일·퇴거일 페어를 다중 입력하거나,
 * 합산 개월수를 직접 입력하는 두 모드를 토글로 전환.
 */

import { toOptionalDate } from "@/lib/api/date-coerce";
import { lthd2028EraOf } from "@/lib/tax-engine/data/lthd-2028-era";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { Plus, Trash2 } from "lucide-react";
import {
  type ResidencePeriod,
  residenceIntervalMonths,
  sumResidenceMonths,
  sumResidenceMonthsFrom,
} from "@/lib/stores/calc-wizard-asset-residence";

interface Props {
  residenceInputMode: "interval" | "direct";
  residencePeriods: ResidencePeriod[];
  residencePeriodMonthsAsset: string;
  /** 양도일 (open-ended 구간 합산용 + 양도일 이후 거부 검증) */
  transferDate: string;
  /** 토지만 본인 × 같은 세대 합가 — 거주를 산입하기 시작하는 합가일(`landOnlyMergeResidenceStart`). 있으면 힌트를 띄운다. */
  mergeStartDate?: string;
  /**
   * 의제취득일 전 취득 주택의 거주 산입 시작일(1985-01-01 · `preDeemedResidenceStart`). 있으면 합계를 그날부터 잘라 보이고 안내를 띄운다 —
   * ④(`clampResidenceToHousingPeriod`)가 엔진에 싣는 개월과 같은 값이다.
   */
  deemedStartDate?: string;
  /** 축 B(같은 주택 지분) — 컴패니언에는 거주 칸이 없고 이 값을 승계한다. 있으면 힌트를 띄운다. */
  appliesToOtherShares?: boolean;
  /** 개월 수 직접 입력 칸에 붙이는 V-11 안내 — 토지를 건물보다 나중에 취득해 토지분 거주가 토지 보유기간으로 잘리는 자산(게이트는 호출부 `landHoldingResidenceDirectHintApplies`). */
  landHoldingResidenceHint?: boolean;
  /** 2028.1.1. 이후 양도 거주기간 확인 대상이면 「거주한 적 없음」 칸을 띄운다(`lthd-residence-scope.ts`). */
  showNoResidence?: boolean;
  noResidenceDeclared?: boolean;
  onChange: (
    patch: Partial<{
      residenceInputMode: "interval" | "direct";
      residencePeriods: ResidencePeriod[];
      residencePeriodMonthsAsset: string;
      noResidenceDeclared: boolean;
    }>,
  ) => void;
}

function fmtPeriod(months: number): string {
  if (months <= 0) return "0개월";
  const y = Math.floor(months / 12);
  const m = months % 12;
  return y > 0 ? `${y}년 ${m}개월` : `${m}개월`;
}

export function ResidencePeriodSection({
  residenceInputMode,
  residencePeriods,
  residencePeriodMonthsAsset,
  transferDate,
  mergeStartDate,
  deemedStartDate,
  appliesToOtherShares,
  landHoldingResidenceHint,
  showNoResidence,
  noResidenceDeclared,
  onChange,
}: Props) {
  const isInterval = residenceInputMode === "interval";
  // 2028.1.1. 이후 양도는 1세대1주택이 아닌 주택(표1)도 거주기간별 공제율을 본다 — 「표2」라 적지 않는다.
  const saleDate = toOptionalDate(transferDate);
  const era2028 = !!saleDate && !!lthd2028EraOf(saleDate);
  const rawIntervalMonths = isInterval ? sumResidenceMonths(residencePeriods, transferDate) : 0;
  const totalMonths = isInterval
    ? deemedStartDate ? sumResidenceMonthsFrom(residencePeriods, deemedStartDate) : rawIntervalMonths
    : parseInt(residencePeriodMonthsAsset) || 0;
  const deemedTrimmed = isInterval && deemedStartDate ? Math.max(0, rawIntervalMonths - totalMonths) : 0;

  function setPeriod(idx: number, patch: Partial<ResidencePeriod>) {
    const next = residencePeriods.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onChange({ residencePeriods: next });
  }
  function addPeriod() {
    onChange({
      residencePeriods: [...residencePeriods, { moveInDate: "", moveOutDate: "" }],
    });
  }
  function removePeriod(idx: number) {
    onChange({
      residencePeriods: residencePeriods.filter((_, i) => i !== idx),
    });
  }

  const noResidenceCard = (showNoResidence || noResidenceDeclared) && (
    <div data-field="noResidenceDeclared">
      <ToggleCard
        variant="card"
        tone="violet"
        title="거주한 적 없음"
        description="2028.1.1. 이후 양도하는 주택은 거주기간에 따라 공제율이 달라집니다. 이 집에 거주한 적이 없으면 선택하세요."
        checked={noResidenceDeclared === true}
        onCheckedChange={(v) =>
          // 켜면 거주 입력을 비운다(빈 구간이 남으면 「입주일을 입력하세요」) · 끄면 빈 구간 1개를 되돌린다.
          onChange({
            noResidenceDeclared: v,
            residencePeriods: v || !isInterval ? [] : [{ moveInDate: "", moveOutDate: "" }],
            residencePeriodMonthsAsset: "0",
          })
        }
        data-testid="residence-none"
      />
    </div>
  );
  if (noResidenceDeclared) return <div className="space-y-3">{noResidenceCard}</div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <LawArticleModal legalBasis="소득세법 §89①3호" label="§89①3호 비과세" />
        <LawArticleModal legalBasis="소득세법 §95②" label="§95② 표2 장특공제" />
      </div>
      {noResidenceCard}
      {appliesToOtherShares && (
        <p data-testid="residence-other-shares-hint" className="text-xs leading-relaxed text-muted-foreground">
          같은 주택의 다른 지분에도 적용합니다(그 지분을 보유한 동안의 거주만).
        </p>
      )}
      {mergeStartDate && (
        <ToneCard tone="amber">
          <p data-testid="residence-merge-hint" className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            건물(주택) 소유자와 세대를 합친 날({mergeStartDate}) 이후 기간만 입력하세요. 합가 전 거주는 통산되지 않습니다(서면인터넷방문상담4팀-331 · 기준-2025-법규재산-0040).
            본인이 취학·질병의 요양·근무상 또는 사업상의 형편으로 일시 퇴거했더라도 소유자가 계속 거주했다면 세대전원이 거주한 것으로 보는 해석이 있어(재산세과-3173 · 서면-2019-부동산-2077) 그 기간은 포함해 입력할 수 있습니다.
            다만 일시 퇴거에 해당하는지는 사실판단이고, 토지·건물 소유자가 다른 이 경우를 직접 다룬 해석은 확인하지 못했습니다.
          </p>
        </ToneCard>
      )}
      {deemedStartDate && (
        <ToneCard tone="amber">
          <p data-testid="residence-deemed-hint" className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            1984.12.31. 이전에 취득한 주택은 1985.1.1.에 취득한 것으로 봅니다(소득세법 부칙 제8조 · 법률 제4803호). 실제 입주일을 그대로 입력하세요 — 1985.1.1. 전 거주는 보유기간 중 거주기간(소령 §154①·⑤·§159의4)이 아니라서 합계에서 빼고 셉니다.
          </p>
        </ToneCard>
      )}
      <ToggleCard
        variant="card"
        tone="violet"
        title="거주 기간 입력"
        checked={isInterval}
        onCheckedChange={(v) => {
          // interval 모드 진입 시 구간이 비어 있으면 1개를 즉시 표시 — 사용자가 추가 버튼 클릭 없이 입력 가능.
          if (v && residencePeriods.length === 0) {
            onChange({
              residenceInputMode: "interval",
              residencePeriods: [{ moveInDate: "", moveOutDate: "" }],
            });
          } else {
            onChange({ residenceInputMode: v ? "interval" : "direct" });
          }
        }}
      >
        {isInterval && (
          <div className="space-y-2">
            {residencePeriods.length === 0 && (
              <p className="text-xs text-violet-700 dark:text-violet-300">
                구간이 없습니다. &ldquo;+ 구간 추가&rdquo; 로 첫 입주일·퇴거일을 입력하세요.
              </p>
            )}
            {residencePeriods.map((p, idx) => {
              const m = residenceIntervalMonths(p.moveInDate, p.moveOutDate);
              const isMoveInOnly = !!p.moveInDate && !p.moveOutDate;
              return (
                <div
                  key={idx}
                  className="rounded-md border border-violet-200 bg-card p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                      거주 구간 #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removePeriod(idx)}
                      className="text-xs text-rose-700 hover:underline inline-flex items-center gap-1 dark:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                      삭제
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <FieldCard field={`residencePeriods.${idx}.moveInDate`} label="입주일">
                      <DateInput
                        value={p.moveInDate}
                        onChange={(v) => setPeriod(idx, { moveInDate: v })}
                      />
                    </FieldCard>
                    <FieldCard
                      field={`residencePeriods.${idx}.moveOutDate`}
                      label="퇴거일"
                      required
                      hint="양도일까지 거주한 경우 양도일을 퇴거일로 입력"
                    >
                      <DateInput
                        value={p.moveOutDate}
                        onChange={(v) => setPeriod(idx, { moveOutDate: v })}
                      />
                    </FieldCard>
                  </div>
                  {isMoveInOnly && (
                    <p className="text-caption text-rose-700 dark:text-rose-400">
                      입주일이 입력되었는데 퇴거일이 비어 있습니다. 퇴거일을 입력하세요.
                      (양도일까지 거주한 경우 양도일을 퇴거일로 입력)
                    </p>
                  )}
                  <p className="text-caption text-violet-700 dark:text-violet-300">
                    이 구간 거주: {fmtPeriod(m)}
                  </p>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addPeriod}
              className="w-full rounded-md border border-dashed border-violet-300 bg-violet-50/40 px-3 py-2 text-xs font-medium text-violet-800 hover:bg-violet-100/60 inline-flex items-center justify-center gap-1 dark:text-violet-200 dark:bg-violet-950/40"
            >
              <Plus className="h-3 w-3" />
              구간 추가
            </button>
            <div className="rounded-md bg-violet-100/60 border border-violet-200 px-3 py-2 text-xs text-violet-900 dark:text-violet-200 dark:bg-violet-900/40">
              합계 거주기간: <strong>{fmtPeriod(totalMonths)}</strong> ({totalMonths}개월)
              {deemedTrimmed > 0 && <span data-testid="residence-deemed-trimmed"> — 1985.1.1. 전 거주 {fmtPeriod(deemedTrimmed)}은 빼고 셉니다</span>}
            </div>
          </div>
        )}
      </ToggleCard>

      {/*
        🔴 **ToggleCard 「밖」이어야 한다** (2026-09-07 UI 리뷰 재검증 H2).
           `ToggleCard`는 `{checked && children}`이라 OFF에서는 children을 렌더하지 않는다
           (`inputs/ToggleCard.tsx`). 종전에는 이 블록이 그 안에 `{!isInterval && …}`로 있어
           **구조적으로 도달 불가**였다 — store 기본값이 `residenceInputMode: "direct"`
           (`calc-wizard-asset-residence.ts`)이므로 1세대1주택 주택 사용자가 Step4에 처음 오면
           「거주 기간 입력」 카드 제목만 보이고 **입력칸이 하나도 없었다**.
           (2026-10-08부터 신규 자산 기본값은 구간 입력 + 빈 구간 1개다. direct는 토글을 끈 경우와
           구 기록 복원뿐이지만, 그때도 이 칸이 유일한 입력 경로다.)
      */}
      {!isInterval && (
        <FieldCard
          field="residencePeriodMonthsAsset"
          label="거주기간 (개월)"
          hint={
            <>
              <span>해당 주택에 실제 거주한 총 개월 수 ({era2028 ? "거주기간별 공제율" : "표2 거주분 공제율"}). 위 「거주 기간 입력」 토글을 켜면 입주일·퇴거일 구간으로 입력할 수 있습니다.</span>
              {landHoldingResidenceHint && (
                <span data-testid="residence-land-holding-hint" className="mt-1 block">
                  토지를 건물보다 나중에 취득해 토지분 거주기간은 토지 보유기간 안의 거주만 셉니다(장기보유특별공제 기준). 개월 수로 입력하면 토지 보유기간을 상한으로 계산하니, 입주·퇴거일 구간으로 입력하면 겹친 기간만 셉니다.
                </span>
              )}
            </>
          }
        >
          <div className="flex items-center gap-2">
            <div className="w-32">
              <DecimalInput
                value={residencePeriodMonthsAsset}
                onChange={(v) => onChange({ residencePeriodMonthsAsset: v })}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              ({fmtPeriod(parseInt(residencePeriodMonthsAsset) || 0)})
            </span>
          </div>
        </FieldCard>
      )}
      <p className="text-xs text-violet-700 dark:text-violet-300">
        {/* 🔴 상속 전용 문구를 여기 두지 말 것 — 이 섹션은 1세대1주택 주택 **전체**에 뜬다.
            상속 취득의 기산 규칙은 아래 한 문장으로 조건부 서술한다(2026-09-07 UI 리뷰). */}
        {era2028 ? "거주기간은 장기거주 소득공제의 거주기간별 공제율 계산에 사용됩니다." : "거주기간은 표2 장특공제 거주분 공제율 계산에 사용됩니다."} 상속으로 취득한 주택은
        상속개시일부터 거주한 기간입니다. 취득 당시 조정대상지역에 있는 공동상속주택의 비과세 거주기간은
        거주한 공동상속인 중 가장 긴 사람의 기간으로 판단하지만(소득세법 시행령 제154조제12항),
        이 화면은 다른 공동상속인의 거주기간을 입력받지 않습니다.
        동일세대 상속의 통산 거주분은 취득 원인 카드의 &lsquo;동일세대 통산 거주기간&rsquo;에 별도 입력하세요.
      </p>
    </div>
  );
}
