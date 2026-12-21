"use client";

import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { SigunguSelect } from "@/components/calc/transfer/nbl/shared/SigunguSelect";
import { ORDINANCE_MAX_PERCENT } from "@/lib/calc/acquisition-local-reduction-fields";
import { hasSearchedRegionCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { labelCls, warnBannerCls, type FormState } from "./shared";
import type { YesNo } from "./form-state-local-reductions";

/**
 * 인구감소지역 §75의5·미분양 §33의3·농어촌 주택개량 §16·빈집 §75의6 카드 공통 조각 —
 * 조례 추가 경감 블록(Q-1) · 예/아니오 질문 · 다른 감면 동시 켜짐 안내(§180) · 주소 직접 입력 때 소재지 시·군·구 칸(§75의5·§33의3).
 */

export const hintCls = "text-xs text-muted-foreground mt-1";

/** 「지자체 조례 추가 경감」 토글 + 율(%) — 끄면 법률분만 계산하고 엔진이 「확인 필요」를 고지한다 */
export function OrdinanceBlock({ testId, clause, on, rate, onToggle, onRate }: {
  testId: string;
  clause: string;
  on: boolean;
  rate: string;
  onToggle: (v: boolean) => void;
  onRate: (v: string) => void;
}) {
  return (
    <ToggleCard
      tone="violet"
      size="sm"
      data-testid={`${testId}-ordinance`}
      title="지자체 조례 추가 경감"
      description={`${clause} — 지방자치단체 조례로 25% 범위에서 추가 경감하는 지역이면 켜고 율을 입력하세요. 끄면 법률분만 계산하고 「조례 추가 경감 미반영 — 확인 필요」를 알려 드립니다`}
      checked={on}
      onCheckedChange={onToggle}
    >
      <div>
        <label className={labelCls}>조례 추가 경감율</label>
        <DecimalInput value={rate} onChange={onRate} unit="%" data-testid={`${testId}-ordinance-rate`} />
        <p className={hintCls}>해당 지자체 조례가 정한 추가 경감율(0~{ORDINANCE_MAX_PERCENT}%)을 입력하세요</p>
      </div>
    </ToggleCard>
  );
}

/** 예/아니오 질문 — 미응답("")과 「아니오」를 구분한다(토글 OFF를 「아니오」로 읽지 않는다) */
export function YesNoField({ label, name, value, onChange, hint, testId, yesLabel = "예", noLabel = "아니오" }: {
  label: string;
  name: string;
  value: YesNo;
  onChange: (v: "yes" | "no") => void;
  hint?: string;
  testId: string;
  yesLabel?: string;
  noLabel?: string;
}) {
  return (
    <div data-testid={testId}>
      <p className={labelCls}>{label}</p>
      <RadioCardGroup<"yes" | "no">
        name={name}
        tone="violet"
        layout="inline"
        value={value}
        onChange={onChange}
        options={[
          { value: "yes", label: yesLabel, testId: `${testId}-yes` },
          { value: "no", label: noLabel, testId: `${testId}-no` },
        ]}
      />
      {hint && <p className={hintCls}>{hint}</p>}
    </div>
  );
}

/** 다른 감면이 함께 켜져 있으면 — 감면세액이 큰 1건만 적용(지방세특례제한법 §180) */
export function StackBanner({ testId, others }: { testId: string; others: string[] }) {
  if (others.length === 0) return null;
  return (
    <div data-testid={testId} className={warnBannerCls}>
      {others.join("·")} 감면도 함께 켜져 있습니다 — 감면세액이 큰 1건만 적용됩니다(지방세특례제한법 §180).
      토지수용 등 대체취득(§73)이나 천재지변 피해(§92)와 함께면 그 면제를 먼저 적용한 뒤 남은 세액에 이 감면 1건을 적용합니다.
    </div>
  );
}

/**
 * 소재지 시·군·구 — 주소를 직접 입력해 주소 검색 코드가 없을 때만 보인다(§75의5·§33의3 지역 판정용).
 * 목록에 있는 코드만 저장한다 — 목록 밖 5자리 숫자를 치면 비운다(⑧이 막는다). 두 카드가 함께 켜지면 같은 칸을 공유한다.
 */
export function ManualRegionField({ testId, form, onChange }: {
  testId: string;
  form: Pick<FormState, "regionCode" | "regionCodeManual">;
  onChange: (code: string) => void;
}) {
  if (hasSearchedRegionCode(form)) return null;
  const code = form.regionCodeManual.trim();
  const entry = isListedSigunguCode(code) ? lookupSigungu(code) : undefined;
  return (
    <div data-testid={`${testId}-manual-region`}>
      <label className={labelCls}>소재지 시·군·구</label>
      <SigunguSelect
        code={entry?.code ?? ""}
        name={entry?.fullName ?? ""}
        placeholder="시·군·구 이름으로 검색"
        onChange={(c) => onChange(isListedSigunguCode(c) ? c : "")}
      />
      <p className={hintCls}>주소를 직접 입력해 지역을 자동으로 판정할 수 없습니다 — 취득하는 주택이 있는 시·군·구를 고르세요 (「취득 정보」 단계에서 주소를 검색해 결과를 고르면 이 칸은 사라집니다)</p>
    </div>
  );
}
