"use client";

/**
 * SubstituteHeirPanel — 대습상속인(민법 §1001·§1003②) 입력 패널.
 * HeirComposition에서 분리(800줄 정책). relation==="other" 전용.
 *
 * 3필드: substituteGroupId(그룹) · substituteForRelation(원래순위) · substituteRole(역할).
 * 설계: docs/02-design/features/inheritance-substitute-heir.ui.design.md
 * 배우자 대습의 범위는 상속개시일을 따른다(§1003② 2026.3.17. 개정) — 문구·안내만, 저장 필드 없음.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { useMemo } from "react";
import {
  clearSubstitutePatch,
  collectSubstituteGroups,
  generateSubstituteGroupId,
  isSubstituteSpouseDeathOnly,
  substituteGroupLabel,
} from "@/lib/calc/substitute-group-id";

interface SubstituteHeirPanelProps {
  heir: Heir;
  index: number;
  /** 기존 대습 그룹 목록 도출용 (내부 id 미노출·파생 라벨) */
  allHeirs: Heir[];
  /** 상속개시일 — 배우자 대습의 범위(§1003②)를 가른다 */
  deathDate?: string;
  set: (patch: Partial<Heir>) => void;
}

export function SubstituteHeirPanel({
  heir,
  index,
  allHeirs,
  deathDate,
  set,
}: SubstituteHeirPanelProps) {
  const substituteGroups = useMemo(() => collectSubstituteGroups(allHeirs), [allHeirs]);
  const spouseDeathOnly = isSubstituteSpouseDeathOnly(deathDate);
  const spouseLabel = "피대습자의 배우자 (며느리·사위·형수·매부, §1003②)";

  return (
    <ToggleCard
      lawLinks="민법"
      tone="rose"
      title="대습상속인 (민법 §1001·§1003②)"
      description={
        spouseDeathOnly
          ? "상속개시 전에 사망했거나 상속인이 되지 못한(결격·상속권 상실) 자녀·형제자매를 갈음하는 손자녀·조카, 또는 상속개시 전에 사망한 자녀·형제자매의 배우자. ON 시 실제 상속인으로 법정상속분(§1010) 배분."
          : "사망·결격된 자녀·형제를 갈음하여 상속하는 손자녀·며느리·사위. ON 시 실제 상속인으로 법정상속분(§1010) 배분."
      }
      checked={!!heir.substituteGroupId}
      onCheckedChange={(v) =>
        set(
          v
            ? { substituteGroupId: generateSubstituteGroupId(), renounced: undefined }
            : clearSubstitutePatch(heir),
        )
      }
    >
      {heir.substituteGroupId && (
        <div className="space-y-3" data-testid={`heir-substitute-panel-${index}`}>
          {/* ① 원래순위 (§1001: 1순위 직계비속·3순위 형제자매만) */}
          <div className="space-y-1">
            <p className="text-caption font-medium text-rose-700 dark:text-rose-300">
              피대습자의 원래 상속순위 (§1001)
            </p>
            <RadioCardGroup
              lawLinks="상증법"
              name={`subst-relation-${heir.id}`}
              tone="rose"
              layout="inline"
              value={heir.substituteForRelation ?? ""}
              onChange={(v) =>
                set({ substituteForRelation: v as "child" | "sibling" })
              }
              options={[
                { value: "child", label: "사망한 자녀 (1순위)" },
                { value: "sibling", label: "사망한 형제자매 (3순위)" },
              ]}
            />
          </div>

          {/* 피대습자 성명 (선택, 표시 전용) — 그룹 라벨·신고서 표시 */}
          <div className="space-y-1">
            <label className="block text-caption font-medium text-rose-700 dark:text-rose-300">
              피대습자(사망한 분) 성명 (선택)
            </label>
            <input
              type="text"
              value={heir.substituteAncestorName ?? ""}
              onChange={(e) =>
                set({ substituteAncestorName: e.target.value || undefined })
              }
              placeholder="사망한 자녀·형제의 성명"
              data-testid={`heir-substitute-ancestor-${index}`}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* ② 대습 그룹 — 같은 피대습자를 갈음하는 대습상속인끼리 묶음 */}
          <div className="space-y-1">
            <p className="text-caption font-medium text-rose-700 dark:text-rose-300">
              대습 그룹 (같은 피대습자끼리 묶음)
            </p>
            <RadioCardGroup
              lawLinks="상증법"
              name={`subst-group-${heir.id}`}
              tone="rose"
              layout="stack"
              value={heir.substituteGroupId}
              onChange={(v) => {
                if (v === "__new__") {
                  set({ substituteGroupId: generateSubstituteGroupId() });
                  return;
                }
                // 기존 그룹 선택 시 피대습자 성명·원래순위를 그룹 대표값으로 공유.
                //
                // 🔴 IG-114: 종전엔 성명만 맞추고 `substituteForRelation`은 이 상속인이 앞서
                // 고른 값 그대로 뒀다. 그런데 이 컴포넌트는 `forRelation`을 **그룹 속성**으로
                // 다루고(위 substituteGroups 수집·그룹 라벨), 엔진의 `inheritance-legal-share`도
                // 같은 gid를 원래순위별 그룹 배열에 넣는다. 한 그룹에 child와 sibling이 섞이면
                // 활성 순위 한쪽만 살아남아 다른 쪽 멤버의 법정상속분이 **조용히 0**이 되고,
                // 법정상속분 기준인 배우자공제 한도까지 함께 움직인다.
                const g = substituteGroups.find((x) => x.id === v);
                set({
                  substituteGroupId: v,
                  substituteAncestorName:
                    g?.ancestorName ?? heir.substituteAncestorName,
                  substituteForRelation:
                    g?.forRelation ?? heir.substituteForRelation,
                });
              }}
              options={[
                ...substituteGroups.map((g, i) => ({
                  value: g.id,
                  label: substituteGroupLabel(g, i),
                })),
                { value: "__new__", label: "+ 새 대습 그룹" },
              ]}
            />
          </div>

          {/* ③ 역할 (§1010②/§1009 재분배: spouse 1.5 : descendant 1) */}
          <div className="space-y-1">
            <p className="text-caption font-medium text-rose-700 dark:text-rose-300">
              대습 그룹 내 역할 (§1010②)
            </p>
            <RadioCardGroup
              lawLinks="민법"
              name={`subst-role-${heir.id}`}
              tone="rose"
              layout="inline"
              value={heir.substituteRole ?? ""}
              onChange={(v) =>
                // 피대습자의 배우자는 태아일 수 없다
                set({ substituteRole: v as "spouse" | "descendant", ...(v === "spouse" ? { isFetus: undefined } : {}) })
              }
              options={[
                { value: "spouse", label: spouseDeathOnly ? `사망한 ${spouseLabel}` : spouseLabel },
                { value: "descendant", label: "피대습자의 직계비속 (손자녀·조카)" },
              ]}
            />
          </div>

          {spouseDeathOnly && heir.substituteRole !== "descendant" && (
            <div data-testid={`heir-substitute-spouse-death-only-${index}`}>
              <ToneCard tone="amber">
                <p className="text-xs">
                  2026.3.17. 이후 개시된 상속에서 배우자는 피대습자가 상속개시 전에 사망한 경우에만 대습상속인입니다(민법 §1003②).
                  피대습자가 상속결격(§1004)이거나 상속권 상실 선고(§1004의2)를 받은 경우 그 배우자는 대습상속인이 아닙니다 — 이
                  카드의 「대습상속인」을 끄세요(「상속인 여부」가 켜져 있으면 함께 끄세요). 결격·상실된 사람의 직계비속은
                  대습상속인입니다(§1001).
                </p>
              </ToneCard>
            </div>
          )}
        </div>
      )}
    </ToggleCard>
  );
}
