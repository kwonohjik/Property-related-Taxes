"use client";

/**
 * FamilyBusinessHeirSelector — 가업상속인 지정 (섹션③, ~80줄)
 *
 * - 자연인 상속인(corporate 제외)을 RadioCardGroup(tone=sky)으로 선택
 * - 1명이면 자동선택 badge 표시
 * - 선택된 Heir의 birthDate 없으면 heirBirthDate DateInput 노출
 *
 * testid: fb-heir-selector
 *
 * 정책:
 *   - feedback_toggle_card_visibility (RadioCardGroup 강제)
 *   - feedback_tailwind_static_tone_mapping (정적 매핑)
 *   - feedback_useeffect_store_mirror_forbidden (useMemo만)
 */

import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { useMemo } from "react";
import { differenceInYears, parseISO } from "@/lib/tax-engine/utc-date";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { selectFamilyBusinessHeirPatch } from "@/lib/calc/family-business-heir-fields";
import { allowsJointFamilyBusinessHeirs } from "@/lib/tax-engine/deductions/family-business-value";
import { DateInput } from "@/components/ui/date-input";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { familyBusinessRequirementNo } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";

const RELATION_LABEL: Record<string, string> = {
  spouse: "배우자",
  child: "자녀",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
  other: "기타",
  legatee: "수유자",
};

interface Props {
  heirs: Heir[];
  familyBusiness: FamilyBusinessInheritanceInput;
  deathDate: string;
  onChange: (patch: Partial<FamilyBusinessInheritanceInput>) => void;
}

export function FamilyBusinessHeirSelector({
  heirs,
  familyBusiness: fb,
  deathDate,
  onChange,
}: Props) {
  const { heirId, heirBirthDate } = fb;
  // 상속세법상 상속인만 (상증령 §15③2호) — 수유자·법인·뒤 순위 친족 제외. resolveFamilyBusinessHeirId와 같은 술어.
  //   수유자로 지정해 둔 옛 이력은 고른 표시 없이 다시 고르게 한다(엔진은 요건 미충족).
  const naturalHeirs = useMemo(() => {
    const ids = statutoryHeirIds(heirs);
    return heirs.filter((h) => ids.has(h.id) && !h.isFetus); // 태아는 18세 요건을 갖출 수 없다
  }, [heirs]);

  // 1명이면 자동선택 (없을 때만) — selectedHeir보다 «먼저» 계산해야 한다.
  // 고른 사람이 상속인이 아니면(수유자로 지정해 둔 옛 이력) 다시 고르게 한다 — 엔진도 요건 미충족으로 본다.
  const staleHeir = heirId !== undefined && !naturalHeirs.some((h) => h.id === heirId);
  const autoSelected = naturalHeirs.length === 1 && !heirId;
  const effectiveHeirId = autoSelected ? naturalHeirs[0].id : heirId;

  /**
   * 🔴 IG-048: 종전엔 display fallback인 `effectiveHeirId`가 아니라 store 원값 `heirId`로
   * 조회했다. 자연인 상속인이 1명이라 자동선택되는 경로에서는 `heirId`가 undefined이므로
   * `selectedHeir`가 **항상 null**이 되고, 그 결과 아래 `!selectedHeir?.birthDate` 조건이
   * 항상 참이 되어 그 상속인이 이미 birthDate를 갖고 있어도 생년월일 칸이 뜬다.
   * (같은 화면의 옵션 설명은 `h.birthDate`를 직접 읽어 나이를 이미 표시하고 있다.)
   * 게다가 사용자가 거기에 다른 날짜를 넣으면 `heirBirthDate`에 저장되지만, 엔진은
   * `Heir.birthDate`를 우선하므로 그 입력은 **침묵 무시**된다.
   */
  const selectedHeir = useMemo(
    () => naturalHeirs.find((h) => h.id === effectiveHeirId) ?? null,
    [naturalHeirs, effectiveHeirId],
  );

  // 선택된 Heir의 만 나이 (deathDate 기준)
  const ageLabel = useMemo(() => {
    const bd = selectedHeir?.birthDate ?? heirBirthDate;
    if (!bd || !deathDate) return null;
    try {
      const age = differenceInYears(parseISO(deathDate), parseISO(bd));
      return `만 ${age}세`;
    } catch {
      return null;
    }
  }, [selectedHeir, heirBirthDate, deathDate]);

  if (naturalHeirs.length === 0) {
    return (
      <div className="rounded-md border border-sky-200 bg-sky-50/60 dark:bg-sky-950/20 p-3 text-caption text-sky-700 dark:text-sky-300">
        자연인 상속인을 먼저 등록하면 가업상속인을 선택할 수 있습니다.
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="fb-heir-selector">
      {autoSelected && (
        <div className="rounded bg-sky-100/70 dark:bg-sky-900/30 px-2 py-1 text-micro text-sky-700 dark:text-sky-300">
          상속인이 1명이므로 자동 선택됩니다.
        </div>
      )}

      {staleHeir && (
        <p data-testid="fb-heir-stale" className="text-caption text-amber-700 dark:text-amber-300">
          골라 둔 사람이 상속인이 아닙니다. 가업상속인을 다시 고르세요 ({familyBusinessRequirementCitation("heir", deathDate)}).
        </p>
      )}
      <RadioCardGroup<string>
        name="fb-heir-id"
        layout="stack"
        tone="sky"
        value={effectiveHeirId ?? ""}
        options={naturalHeirs.map((h) => {
          const bd = h.birthDate ?? (h.id === effectiveHeirId ? heirBirthDate : undefined);
          let ageStr = "";
          if (bd && deathDate) {
            try {
              ageStr = ` (만 ${differenceInYears(parseISO(deathDate), parseISO(bd))}세)`;
            } catch {
              /* ignore */
            }
          }
          return {
            value: h.id,
            label: h.name?.trim() || RELATION_LABEL[h.relation] || h.relation,
            description: RELATION_LABEL[h.relation] + ageStr,
          };
        })}
        onChange={(v) => onChange(selectFamilyBusinessHeirPatch(fb, v || undefined))}
      />
      {naturalHeirs.length > 1 && (
        <p className="text-caption text-muted-foreground">
          공제는 고른 사람이 받은 가업재산에만 적용합니다(상증령 §15⑤). 다른 사람으로 바꾸면 앞 사람의 취임일·종사일·수동 보정은 지워집니다.
        </p>
      )}

      {/* 공동 가업상속인 — 2016.2.5. 이후 상속만 (서면-2017-법령해석재산-1278) */}
      {effectiveHeirId && !staleHeir && naturalHeirs.length > 1 && allowsJointFamilyBusinessHeirs(deathDate) && (
        <div className="space-y-1.5 rounded-md border border-sky-200 bg-sky-50/40 dark:border-sky-800 dark:bg-sky-950/20 p-2" data-testid="fb-co-heirs">
          <p className="text-caption font-semibold text-sky-700 dark:text-sky-300">공동 가업상속인</p>
          <p className="text-caption text-muted-foreground">
            아래 상속인도 요건(18세·2년 종사·임원 취임·대표이사 취임, 상증령 §15③2호)을 모두 갖추면 켜세요. 그 사람이 받은 몫도 더합니다. 요건은 자동으로 확인하지 않습니다.
          </p>
          {naturalHeirs
            .filter((h) => h.id !== effectiveHeirId)
            .map((h) => (
              <ToggleCard
                key={h.id}
                tone="sky"
                size="sm"
                title={`${h.name?.trim() || RELATION_LABEL[h.relation] || h.relation} — 요건을 모두 갖춤`}
                checked={fb.coHeirIds?.includes(h.id) ?? false}
                onCheckedChange={(on) => {
                  const rest = (fb.coHeirIds ?? []).filter((id) => id !== h.id);
                  onChange({ coHeirIds: on ? [...rest, h.id] : rest.length > 0 ? rest : undefined });
                }}
              />
            ))}
        </div>
      )}

      {/* 선택된 Heir의 birthDate 미입력 → heirBirthDate DateInput */}
      {selectedHeir && !selectedHeir.birthDate && (
        <div className="space-y-1 rounded-md border border-sky-200 bg-sky-50/40 dark:bg-sky-950/20 p-2">
          <p className="text-caption text-sky-700 dark:text-sky-300">
            생년월일을 입력하면 18세({familyBusinessRequirementNo("heirAdult", deathDate)}) 자동판정을 수행합니다.
          </p>
          <DateInput
            value={heirBirthDate ?? ""}
            onChange={(v) => onChange({ heirBirthDate: v || undefined })}
          />
          {ageLabel && (
            <p className="text-caption text-sky-700 dark:text-sky-400">{ageLabel}</p>
          )}
        </div>
      )}
    </div>
  );
}
