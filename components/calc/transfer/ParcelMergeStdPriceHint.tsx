"use client";

/**
 * 합병했다가 분할해 양도한 토지 — 취득시 기준시가 입력 안내 (집행기준 99-164-4·5).
 *
 * 안내 전용(세액 불변). 엔진은 필지별 ㎡당 기준시가 × 면적을 그대로 받으므로
 * 합병 전 값을 어떻게 모아 넣는지만 알려 준다.
 * 취득일이 같은 경우는 다필지 토글을 쓰지 않으므로 토글 밖(토글 위)에 둔다.
 */

import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";

export function ParcelMergeStdPriceHint() {
  return (
    <CollapsibleHintCard tone="sky" summary="합병했다가 분할해 양도한 토지의 취득시 기준시가">
      <div className="space-y-2 leading-relaxed text-muted-foreground">
        <p>
          <span className="font-semibold text-foreground">취득일이 같은 필지를 합병한 경우</span>{" "}
          (집행기준 99-164-4) — 여러 필지를 한꺼번에 취득해 합병한 뒤 분할해 양도하면, 합병 전 필지별 기준시가
          (개별공시지가 × 면적)를 모두 더해 합병 전 총면적으로 나눈 값을 「취득시 ㎡당 기준시가」에
          입력합니다. 어느 필지를 분할해 양도했는지와 관계없이 같은 단가를 씁니다.
          나누어떨어지면 아래 「여러 필지를 각각 다른 시기에 취득」 토글을 켜지 않고 위 단가 칸에 입력합니다.
          <span className="font-semibold text-foreground"> 나눈 값에 소수점이 있으면</span> 단가 칸은 소수점을
          입력할 수 없어 값이 어긋나므로(소수점이 지워져 단가가 100배가 됩니다), 아래 토글을 켜고 필지 1개에
          합병 전 취득일·양도한 면적(취득·양도 면적 같게)·소수점 단가를 입력하세요.
        </p>
        <p>
          <span className="font-semibold text-foreground">취득일이 다른 필지를 합병한 경우</span>{" "}
          (집행기준 99-164-5) — 양도한 자산의 취득시기가 분명하지 않으면 먼저 취득한 자산부터 양도한 것으로
          봅니다. 아래 토글을 켜고, 먼저 취득한 필지의 면적부터 양도 면적을 채워 가며 필지(취득일)마다 따로
          입력하세요. 각 필지는 자기 취득일의 개별공시지가를 ㎡당 기준시가로 쓰고, 양도 면적이 그 필지의
          일부만 차지하면 면적 입력 방식을 「일부 양도」로 고릅니다.
        </p>
      </div>
    </CollapsibleHintCard>
  );
}
