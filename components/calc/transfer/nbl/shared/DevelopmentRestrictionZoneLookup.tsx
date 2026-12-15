"use client";

/**
 * 「개발제한구역 조회」 버튼 — 토지이용계획에서 이 필지의 개발제한구역 관계를 한 번 조회해 보여 준다.
 *
 * 결과로 위 토글을 켜거나 끄지 않는다(사용자 결정 2026-12-15): 조회값은 **현재 시점** 한 장이라 양도일 당시의 지정·해제 상태와
 * 다를 수 있다. 사용자가 결과를 읽고 직접 판단해 켠다.
 * 조회한 뒤 주소가 바뀌면 그 결과는 숨긴다(`useEffect`로 지우지 않고 조회 대상과 지금 대상을 렌더에서 비교).
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  lookupDevelopmentRestrictionZone,
  type DevelopmentRestrictionLookup,
} from "@/lib/calc/development-restriction-zone-lookup";
import type { DevelopmentRestrictionRelation } from "@/lib/geo/development-restriction-zone";

export interface DevelopmentRestrictionZoneLookupProps {
  /** 주소 검색으로 고른 필지의 19자리 PNU — 있으면 지번보다 우선 */
  pnu?: string;
  /** 자산 소재지 지번 */
  jibun?: string;
}

const RELATION_TEXT: Record<DevelopmentRestrictionRelation, { text: string; tone: string }> = {
  inside: {
    text: "토지이용계획에 개발제한구역이 「포함」으로 나옵니다. 해당하면 위 칸을 켜세요.",
    tone: "text-amber-700 dark:text-amber-400",
  },
  partial: {
    text: "토지 일부가 개발제한구역과 겹칩니다(「저촉」). 겹치는 정도는 이 조회로 알 수 없으니 토지 전체를 구역 안으로 볼지는 토지이용계획확인원과 도면으로 확인한 뒤 직접 판단해 켜세요 — 확인 필요.",
    tone: "text-amber-700 dark:text-amber-400",
  },
  adjacent: {
    text: "개발제한구역에 「접함」으로만 나옵니다. 구역 안이 아니라 맞닿아 있다는 뜻입니다.",
    tone: "text-emerald-700 dark:text-emerald-400",
  },
  unknown: {
    text: "개발제한구역이 나오지만 포함·저촉·접함 중 어느 쪽인지 해석하지 못했습니다. 토지이용계획확인원으로 확인하세요 — 확인 필요.",
    tone: "text-amber-700 dark:text-amber-400",
  },
  none: {
    text: "토지이용계획에 개발제한구역이 나오지 않습니다.",
    tone: "text-emerald-700 dark:text-emerald-400",
  },
};

export function DevelopmentRestrictionZoneLookup({ pnu, jibun }: DevelopmentRestrictionZoneLookupProps) {
  const target = (pnu?.trim() || jibun?.trim() || "").trim();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<{ target: string; result: DevelopmentRestrictionLookup } | null>(null);

  const disabledReason = target ? null : "자산 소재지(지번)를 먼저 입력하세요";
  const shown = done && done.target === target ? done.result : null;

  async function handleLookup() {
    if (!target) return;
    const asked = target;
    setLoading(true);
    setDone(null);
    const result = await lookupDevelopmentRestrictionZone({ pnu, jibun });
    setDone({ target: asked, result });
    setLoading(false);
  }

  return (
    <div className="mt-1.5 space-y-1" data-testid="nbl-development-restriction-lookup">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleLookup}
        disabled={!!disabledReason || loading}
        title={disabledReason ?? undefined}
      >
        {loading ? "조회 중…" : "🔍 개발제한구역 조회"}
      </Button>
      {disabledReason && <p className="text-caption text-muted-foreground">{disabledReason}</p>}
      {shown && !shown.ok && <p className="text-caption text-destructive">{shown.message}</p>}
      {shown?.ok && (
        <p className="text-caption text-muted-foreground">
          <span className={RELATION_TEXT[shown.relation].tone}>{RELATION_TEXT[shown.relation].text}</span>
          {" "}
          현재 기준 자료{shown.updatedAt ? `(${shown.updatedAt} 갱신)` : ""}라서 양도일 당시의 지정·해제 상태와 다를 수 있습니다.
        </p>
      )}
    </div>
  );
}
