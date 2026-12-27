"use client";

/**
 * ⑤ 이월과세 수용 배제(§97의2②1호) 판정 표시가 읽는 사실 — ④가 이 카드에 싣는 값과 같다(`carryoverExpropriationFact`).
 * 축 B 지분 카드는 양도원인·고시일 칸이 첫 카드에만 있어 폼 store에서 첫 카드 값을 읽는다. store에 쓰지 않는 읽기 전용이다.
 */
import { useMemo } from "react";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import { axisBShareNoticeDate, isAxisBShareCard } from "@/lib/calc/axis-b-reduction-notice-date";
import { carryoverExpropriationFact } from "@/lib/calc/carryover-expropriation-fact";
import type { CarryoverExpropriationWire } from "@/lib/calc/carryover-expropriation-fact";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export interface CarryoverExpropriationView extends CarryoverExpropriationWire {
  /** 고시일을 첫 번째 자산에 입력하는 카드(지분 분할의 둘째 이후) */
  noticeDateOnFirstCard?: boolean;
}

export function useCarryoverExpropriationFact(asset: AssetForm): CarryoverExpropriationView | undefined {
  const formData = useCalcWizardStore((s) => s.formData);
  return useMemo(() => {
    const index = formData.assets.findIndex((a) => a.assetId === asset.assetId);
    if (!isAxisBShareCard(formData, index)) return carryoverExpropriationFact(asset);
    const primary = formData.assets[0];
    const fact = carryoverExpropriationFact({ ...asset, transferCause: primary.transferCause }, axisBShareNoticeDate(primary));
    return fact && { ...fact, noticeDateOnFirstCard: true };
  }, [formData, asset]);
}
