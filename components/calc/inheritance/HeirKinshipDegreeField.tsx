"use client";

/**
 * HeirKinshipDegreeField — 촌수(`Heir.kinshipDegree`, 민법 §1000②). 직계존속·「기타」 상속인(4촌 이내 방계) 카드와,
 * 자녀 전원 포기로 손자녀·증손(세대생략 수유자)이 상속하는 사건의 그 카드들에만.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { grandchildDegreeApplies } from "@/lib/tax-engine/inheritance-legal-share";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";

const ASCENDANT_OPTIONS = [
  { value: "1", label: "1촌 — 부모(양부모 포함)" },
  { value: "2", label: "2촌 — 조부모·외조부모" },
  { value: "3", label: "3촌 — 증조부모" },
];

const COLLATERAL_OPTIONS = [
  { value: "3", label: "3촌 — 백숙부·고모·외삼촌·이모·조카" },
  { value: "4", label: "4촌 — 사촌·종조부모 등" },
];

const DESCENDANT_OPTIONS = [
  { value: "2", label: "2촌 — 손자녀·외손자녀" },
  { value: "3", label: "3촌 — 증손·외증손" },
  { value: "4", label: "4촌 — 고손·외고손" },
];

interface Props {
  heir: Heir;
  allHeirs: readonly Heir[];
  index: number;
  set: (patch: Partial<Heir>) => void;
}

export function HeirKinshipDegreeField({ heir, allHeirs, index, set }: Props) {
  const isCollateral = heir.relation === "other" && heir.substituteGroupId == null && heir.isHeir !== false;
  const isDescendant =
    heir.relation === "legatee" && heir.isGenerationSkipBeneficiary === true && grandchildDegreeApplies(allHeirs);
  if (heir.relation !== "lineal_ascendant" && !isCollateral && !isDescendant) return null;

  return (
    <div data-testid={`heir-degree-${index}`}>
      <ToneCard tone="violet" title="촌수">
        <p className="text-caption text-muted-foreground">
          {isDescendant
            ? "자녀가 모두 상속을 포기하면 손자녀(2촌)가 증손(3촌)보다 먼저 상속합니다. 카드가 2장 이상이면 모두 골라야 계산합니다. 증손의 부모(손자녀)가 상속개시 전에 사망·결격인 경우는 계산하지 못합니다(확인 필요)."
            : "같은 순위에서는 촌수가 가까운 사람이 선순위입니다. 카드가 2장 이상이면 모두 골라야 계산합니다."}
        </p>
        <RadioCardGroup
          name={`kinshipDegree-${heir.id}`}
          tone="violet"
          layout="inline"
          aria-label="촌수"
          value={heir.kinshipDegree ? String(heir.kinshipDegree) : ""}
          onChange={(v) => set({ kinshipDegree: Number(v) as Heir["kinshipDegree"] })}
          options={isDescendant ? DESCENDANT_OPTIONS : isCollateral ? COLLATERAL_OPTIONS : ASCENDANT_OPTIONS}
        />
      </ToneCard>
    </div>
  );
}
