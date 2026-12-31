"use client";

/**
 * HeirKinshipDegreeField — 촌수(`Heir.kinshipDegree`, 민법 §1000②). 직계존속과 「기타」 상속인(4촌 이내 방계) 카드에만.
 */

import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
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

interface Props {
  heir: Heir;
  index: number;
  set: (patch: Partial<Heir>) => void;
}

export function HeirKinshipDegreeField({ heir, index, set }: Props) {
  const isCollateral = heir.relation === "other" && heir.substituteGroupId == null && heir.isHeir !== false;
  if (heir.relation !== "lineal_ascendant" && !isCollateral) return null;

  return (
    <div data-testid={`heir-degree-${index}`}>
      <ToneCard tone="violet" title="촌수">
        <p className="text-caption text-muted-foreground">
          같은 순위에서는 촌수가 가까운 사람이 선순위입니다. 카드가 2장 이상이면 모두 골라야 계산합니다.
        </p>
        <RadioCardGroup
          name={`kinshipDegree-${heir.id}`}
          tone="violet"
          layout="inline"
          aria-label="촌수"
          value={heir.kinshipDegree ? String(heir.kinshipDegree) : ""}
          onChange={(v) => set({ kinshipDegree: Number(v) as Heir["kinshipDegree"] })}
          options={isCollateral ? COLLATERAL_OPTIONS : ASCENDANT_OPTIONS}
        />
      </ToneCard>
    </div>
  );
}
