"use client";

/**
 * NetAssetOnlyReasonPanel — 상증령 §54④ 순자산가치 단독 평가 사유(1·2·3·5·6호) 여러 개 선택.
 * 사업개시일로 성립한 2호는 켜진 상태로 보여 주기만 하고 store에 쓰지 않는다.
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { NET_ASSET_ONLY_REASON_REQUIRED_MESSAGE } from "@/lib/tax-engine/property-valuation/net-asset-only-reasons";
import type { UnlistedNetAssetOnlyReason } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

const REASON_CARDS: { value: UnlistedNetAssetOnlyReason; title: string; description: string }[] = [
  {
    value: "liquidation",
    title: "1호 — 청산절차 진행·사업계속 곤란",
    description:
      "신고기한 이내 청산절차 진행 중이거나 사업주 사망 등으로 사업계속 곤란한 법인. 사업의 계속이 곤란한지는 경영상태 등 사실관계로 판단합니다",
  },
  {
    value: "lt3y",
    title: "2호 — 사업개시 전·3년 미만·휴업·폐업",
    description:
      "사업개시 전 법인, 사업개시 후 3년 미만 법인, 휴업·폐업 중인 법인. 적격분할·적격물적분할로 신설된 법인은 분할 전 동일 사업부분의 사업개시일부터 기산합니다",
  },
  {
    value: "real_estate_80",
    title: "3호 — 부동산 비율 80% 이상",
    description: "법인 자산총액 중 부동산 비율 80% 이상",
  },
  {
    value: "stock_holding_80",
    title: "5호 — 주식 등 가액 80% 이상",
    description: "법인 자산총액 중 주식 등 가액 80% 이상",
  },
  {
    value: "remaining_3y",
    title: "6호 — 잔여 존속기한 3년 이내",
    description: "정관에 존속기한이 확정된 법인으로 평가기준일 현재 잔여 존속기한 3년 이내",
  },
];

export interface NetAssetOnlyReasonPanelProps {
  reasons: readonly UnlistedNetAssetOnlyReason[];
  /** 사업개시일로 2호가 성립했는가 (표시 파생) */
  autoLt3y: boolean;
  onChange: (next: UnlistedNetAssetOnlyReason[]) => void;
}

export function NetAssetOnlyReasonPanel({ reasons, autoLt3y, onChange }: NetAssetOnlyReasonPanelProps) {
  return (
    <div className="rounded-md border border-rose-200 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-900/20 p-2.5 space-y-2">
      <p className="text-caption font-semibold text-rose-700 dark:text-rose-300">
        순자산가치만 평가 — 해당하는 사유를 모두 선택 (상증령 §54④)
      </p>
      <p className="text-caption text-rose-700 dark:text-rose-300">
        1·2·6호 중 하나라도 해당하면 조건 없이 순자산가치로 평가합니다. 3·5호만 해당하면 가중평균한 가액이 1주당
        순자산가치보다 낮을 때만 순자산가치로 평가합니다(평가기준일이 2026.2.27. 전이면 조건 없음).
        1·3호에 해당하면 영업권도 합산하지 않습니다.
      </p>
      {REASON_CARDS.map((card) => {
        const auto = card.value === "lt3y" && autoLt3y;
        return (
          <ToggleCard
            key={card.value}
            tone="rose"
            size="sm"
            title={card.title}
            description={card.description}
            checked={auto || reasons.includes(card.value)}
            disabled={auto}
            disabledReason="사업개시일 기준으로 자동 해당합니다"
            onCheckedChange={(on) =>
              onChange(on ? [...reasons, card.value] : reasons.filter((r) => r !== card.value))
            }
            data-testid={`net-asset-only-${card.value}`}
          />
        );
      })}
      {reasons.length === 0 && !autoLt3y && (
        <p data-testid="net-asset-only-required" className="text-caption font-semibold text-rose-700 dark:text-rose-300">
          {NET_ASSET_ONLY_REASON_REQUIRED_MESSAGE}
        </p>
      )}
    </div>
  );
}
