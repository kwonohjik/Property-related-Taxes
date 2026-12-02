"use client";

/**
 * 특수관계인 가격 조정 카드 위쪽의 «증여이익 이력에서 불러오기» 런처 + 모달 + 출처 배지 (PR-8 · 계획서 §4.6)
 *
 * 출처(`source`)는 폼 상태의 메타(`rpSaleHistorySource` 등)이고 부모 섹션이 읽고 쓴다 — 이 컴포넌트는 상태를 갖지 않는다.
 * 사용자가 상대방·시가·정당한 사유를 고치면 부모가 같은 patch에서 출처를 지운다(onChange 핸들러 — effect 아님).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BargainGiftHistoryModal } from "@/components/calc/shared/BargainGiftHistoryModal";
import {
  candidateToRelatedPartyPrefill,
  type BargainGiftHistorySource,
  type BargainGiftSide,
  type RelatedPartyPrefill,
} from "@/lib/calc/bargain-gift-history";

export function BargainGiftHistoryPicker({
  side,
  source,
  onPick,
}: {
  side: BargainGiftSide;
  source: BargainGiftHistorySource | undefined;
  onPick: (prefill: RelatedPartyPrefill) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1" data-testid={`bg-history-${side}`}>
      <Button
        type="button"
        size="sm"
        variant="modalLauncher"
        onClick={() => setOpen(true)}
        data-testid={`bg-history-${side}-launch`}
      >
        {side === "sale" ? "양도" : "취득"} 시가 — 증여이익 이력에서 불러오기
      </Button>
      {source && (
        <p className="text-caption text-muted-foreground" data-testid={`bg-history-${side}-badge`}>
          이력에서 불러옴: {source.title} · 상대방이 법인이면 상대방 유형을 바꾸고, 정당한 사유는 직접 선택하세요
        </p>
      )}
      <BargainGiftHistoryModal
        open={open}
        onOpenChange={setOpen}
        side={side}
        onSelect={(c) => {
          onPick(candidateToRelatedPartyPrefill(c));
          setOpen(false);
        }}
      />
    </div>
  );
}
