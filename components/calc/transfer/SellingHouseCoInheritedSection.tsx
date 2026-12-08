"use client";

/**
 * SellingHouseCoInheritedSection — 양도 주택이 공동상속주택 소수지분인 경우 (MHS2612-COINH · 계획서 D-7)
 *
 * 영 §167의3②2호는 공동상속주택을 «상속지분이 가장 큰 상속인의 소유로 하여» 주택수를 계산한다. 소수지분 상속인이 그 지분을 양도하면 법 §104⑦
 * 중과세율을 적용하지 않는다(기획재정부 재산세제과-1188). 양도 주택을 기술하므로 폼-전역(`form.sellingHouseExclusion`).
 *
 * 정책: ToggleCard/RadioCardGroup 전용 · OFF 시 onChange 안에서 하위 값을 직접 비운다(useEffect 미러링 금지).
 * 노출은 `sellingCoInheritedVisible`(⑤·⑧ 같은 술어) — 마운트는 `HousesListSection`이 한 번만 한다.
 * 제목은 명부 행 「공동상속주택」·「본인이 최대지분 상속인」과 문구가 겹치지 않게 「양도 주택이」로 시작한다(E2E 셀렉터).
 */

import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  CO_INHERITED_155_19_NOTICE,
  CO_INHERITED_PURCHASED_SHARE_NOTICE,
  type CoInheritedShareAnswer,
} from "@/lib/calc/selling-co-inherited";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;

interface Props {
  value: SellingExclusion | undefined;
  onChange: (v: SellingExclusion | undefined) => void;
}

export function SellingHouseCoInheritedSection({ value, onChange }: Props) {
  const v = value ?? {};
  const patch = (partial: Partial<SellingExclusion>) => onChange({ ...v, ...partial });

  return (
    <ToggleCard
      variant="card"
      tone="amber"
      data-testid="selling-co-inherited"
      checked={v.isCoInherited ?? false}
      onCheckedChange={(b) => patch({ isCoInherited: b || undefined, coInheritedShareAnswer: b ? v.coInheritedShareAnswer : undefined })}
      title="양도 주택이 공동상속주택입니다"
      description="상속인이 2인 이상 공동으로 상속받은 주택의 지분을 양도하는 경우 (소령 §167의3②2호) — 소수지분 상속인은 그 주택을 소유한 것으로 보지 않아 중과 세율(법 §104⑦)을 적용하지 않습니다."
    >
      <div className="space-y-2 pt-1" data-field="sellingHouseExclusion.coInheritedShareAnswer">
        <RadioCardGroup<CoInheritedShareAnswer>
          name="selling-co-inherited-share-answer"
          tone="amber"
          layout="stack"
          columns={3}
          value={v.coInheritedShareAnswer ?? ""}
          onChange={(a) => patch({ coInheritedShareAnswer: a })}
          options={[
            {
              value: "minor",
              label: "소수지분 상속인",
              description: "상속개시일 현재 상속지분이 더 큰 상속인이 따로 있음 — 이 주택을 소유한 것으로 보지 않음",
              testId: "selling-co-inherited-minor",
            },
            {
              value: "owner",
              label: "소유자로 보는 상속인",
              description: "상속개시일 현재 상속지분이 가장 크거나, 지분이 같아 그 주택 거주자 → 최연장자 순서(§155③)상 소유자로 봄 — 주택 수에 산입",
              testId: "selling-co-inherited-owner",
            },
            {
              value: "unknown",
              label: "모름",
              description: "주택 수에 산입하고 중과 대상으로 판정하며 확인 필요로 알림",
              testId: "selling-co-inherited-unknown",
            },
          ]}
        />
      </div>
      <ToneCard tone="amber" bodyClassName="space-y-1.5">
        <p className="text-caption text-muted-foreground" data-testid="selling-co-inherited-155-19-notice">
          {CO_INHERITED_155_19_NOTICE}
        </p>
        <p className="text-caption text-muted-foreground" data-testid="selling-co-inherited-purchased-share-notice">
          {CO_INHERITED_PURCHASED_SHARE_NOTICE}
        </p>
      </ToneCard>
    </ToggleCard>
  );
}
