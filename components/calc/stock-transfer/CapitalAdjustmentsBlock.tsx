"use client";

/**
 * CapitalAdjustmentsBlock — R-2 자본조정(무상증자·감자) 입력 블록
 *
 * 법§17② 단서 + 소득세법 시행령 §27②(무상주 1주당 환산) · 집행기준 97-163-10(무상감자).
 * 4-state type 분기. 매수 건 모드(분할·일자별 다건)는 발생일에 남아 있던 주식에만 반영한다.
 * 분할 양도는 1단계(수량 검사)와 2단계 양쪽에 그린다 — 같은 값이다.
 */

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { isLotsModeForm } from "@/lib/calc/stock-acquisition-cause";
import type {
  StockTransferFormData,
  CapitalAdjustmentForm,
} from "@/lib/stores/calc-wizard-stock-store";

interface CapitalAdjustmentsBlockProps {
  form: StockTransferFormData;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}

/**
 * 「비율」 칸 hint — 유형별 의미. 무상증자는 보유 1주당 배정 주식수, 감자는 감소 주식수 ÷ 감자 전 주식수이며 둘 다 % 가 아니다.
 * 단건 모드의 자본조정은 표시 전용이다(엔진이 양도 주식수 기준 환산값을 경고·표시에만 쓴다) — lot 모드는 세액에 반영되므로 이 문구를 붙이지 않는다.
 */
function ratioHint(type: CapitalAdjustmentForm["type"], isLotMode: boolean): string {
  const meaning = type.startsWith("bonus_")
    ? "보유 1주당 배정받은 신주 주식수입니다 (퍼센트가 아닙니다)"
    : "감소한 주식수를 감자 전 주식수로 나눈 값입니다 (퍼센트가 아니며 1 미만이어야 합니다)";
  return isLotMode ? meaning : `${meaning}. 표시 전용 — 세액에 영향 없음`;
}

function emptyAdjustment(): CapitalAdjustmentForm {
  return { type: "bonus_capital_reserve", eventDate: "", ratio: "", notes: "" };
}

export function CapitalAdjustmentsBlock({ form, onChange }: CapitalAdjustmentsBlockProps) {
  // [A-2] 매수 건 모드 = 분할 양도 OR 실가 일자별 다건 — ④·⑧과 같은 술어
  const isLotMode = isLotsModeForm(form);

  // 🔑 미입력이면 매 렌더 «새 빈 배열»이라 아래 `sorted` useMemo가 무효가 된다.
  const rows = useMemo(() => form.capitalAdjustments || [], [form.capitalAdjustments]);

  const sorted = useMemo(() => {
    return [...rows]
      .map((r, idx) => ({ ...r, _idx: idx }))
      .sort((a, b) => (a.eventDate || "").localeCompare(b.eventDate || ""));
  }, [rows]);

  const update = (idx: number, patch: Partial<CapitalAdjustmentForm>) => {
    const next = [...rows];
    next[idx] = { ...next[idx], ...patch };
    onChange({ capitalAdjustments: next });
  };
  const add = () => onChange({ capitalAdjustments: [...rows, emptyAdjustment()] });
  const remove = (idx: number) => {
    const next = rows.filter((_, i) => i !== idx);
    onChange({ capitalAdjustments: next });
  };

  return (
    <ToneCard
      tone="violet"
      sectionNum="CA"
      title="무상증자·무상감자 (자본조정) — 법§17② 단서 + 시행령 §27②"
      bodyClassName="space-y-3"
      titleExtra={
        <button
          type="button"
          onClick={add}
          className="ml-auto rounded border border-violet-300 bg-white dark:bg-gray-900 px-3 py-1 text-xs font-medium text-violet-700 hover:bg-violet-100 dark:text-violet-300"
        >
          + 행 추가
        </button>
      }
    >
      {/* 도움말 카드 */}
      <div className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-900 px-3 py-2 text-xs text-slate-600 dark:text-slate-400 space-y-1">
        <p>
          <strong>의제배당 분기 (배당소득 — 이 계산기에서 계산하지 않음)</strong>:
          이익잉여금 자본전입 무상증자 (§17②2호 본문) /
          자본환급 무상감자 (§17②1호)
        </p>
        <p>
          <strong>양도세 분기 (단가 환산만)</strong>:
          자본준비금·재평가적립금 무상증자 (§17②2호 단서 가목·나목) /
          비례감자·결손보전 (형식감자)
        </p>
        <p className="text-slate-600 dark:text-slate-400">
          {isLotMode
            ? "각 매수 건의 총취득원가는 불변. 1주당 단가 환산이 매칭·양도차익에 반영됩니다."
            : "총 취득원가는 불변. 1주당 표시 단가만 환산."}
        </p>
      </div>

      {isLotMode && (
        <div className="rounded border border-violet-200 bg-violet-50/70 px-3 py-2 text-xs text-violet-700 dark:text-violet-300 dark:bg-violet-950/40">
          무상증자·감자는 발생일에 남아 있던 매수 건 주식에만 반영합니다. 그 전에 판 주식은 바뀌지 않습니다.
          매수 건의 주식수·단가는 매수 당시(원주) 기준, 개별법 배정 수량과 매도 주식수는 그 매도 시점 주식수 기준으로
          입력하세요. 무상주 보유기간은 원주 취득일로 통산합니다(국세청 서면-2019-자본거래-1671).
        </div>
      )}

      {rows.length === 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">자본조정 없음. 필요 시 &quot;+ 행 추가&quot;를 누르세요.</p>
      )}

      {sorted.length > 0 && (
        <div className="space-y-3">
          {sorted.map((r) => {
            const idx = r._idx;
            return (
              <div key={idx} className="rounded border border-violet-200 bg-white dark:bg-gray-900 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">자본조정 #{idx + 1}</p>
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    className="text-xs text-rose-700 hover:underline dark:text-rose-400"
                  >
                    삭제
                  </button>
                </div>
                {/* 4개를 세로로 쌓으면 자본조정 행 하나가 4행을 먹는다 — 2열 2행으로 접는다.
                    ⚠️ inline(한 행·설명 미렌더)이 아니라 columns다 — 이 그룹의 description은
                       **조문과 과세 구분**(§17②2호 단서 가목 / 본문, §17②1호)이라
                       지우면 무상증자 두 종류를 가를 근거가 사라진다.
                    anchor: capital-adjustment-radio-columns.anchor.test.tsx CA-1 */}
                <RadioCardGroup
                  name={`capitalAdjustment-${idx}-type`}
                  value={r.type}
                  onChange={(v) => update(idx, { type: v as CapitalAdjustmentForm["type"] })}
                  tone="violet"
                  layout="stack"
                  columns={2}
                  options={[
                    {
                      value: "bonus_capital_reserve",
                      label: "무상증자 — 자본준비금 (양도세 처리)",
                      description: "§17②2호 단서 가목 — 「상법」 §459① 자본준비금 전입 (의제배당 제외)",
                    },
                    {
                      value: "bonus_retained_earnings",
                      label: "무상증자 — 이익잉여금 (배당소득 — 별도 처리)",
                      description: "§17②2호 본문 — 의제배당(배당소득). 주식수·단가를 조정하지 않습니다",
                    },
                    {
                      value: "reduction_proportional",
                      label: "무상감자 — 비례감자·결손보전 (양도세 처리)",
                      description: "형식감자 — 의제배당 비대상",
                    },
                    {
                      value: "reduction_capital_return",
                      label: "무상감자 — 자본환급 (배당소득 — 별도 처리)",
                      description: "§17②1호 — 의제배당(배당소득). 주식수·단가를 조정하지 않습니다",
                    },
                  ]}
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-violet-700 dark:text-violet-300">발생일</label>
                    <DateInput
                      value={r.eventDate}
                      onChange={(v) => update(idx, { eventDate: v })}
                    />
                    {isLotMode && (
                      <p className="text-caption text-muted-foreground">
                        매도일과 같은 날이면 자본조정을 먼저 반영합니다 (법령상 선후는 확인 필요)
                      </p>
                    )}
                  </div>
                  <FieldCard
                    label="비율"
                    stacked
                    field={`capitalAdjustments[${idx}].ratio`}
                    hint={ratioHint(r.type, isLotMode)}
                  >
                    <DecimalInput
                      value={r.ratio}
                      onChange={(v) => update(idx, { ratio: v })}
                      placeholder="비율 입력"
                      data-testid={`capital-adjustment-${idx}-ratio`}
                    />
                  </FieldCard>
                </div>
                <div>
                  <label className="text-xs font-medium text-violet-700 dark:text-violet-300">메모 (선택)</label>
                  <input
                    type="text"
                    className="w-full rounded border border-violet-200 px-3 py-2 text-sm"
                    value={r.notes}
                    onChange={(e) => update(idx, { notes: e.target.value })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ToneCard>
  );
}
