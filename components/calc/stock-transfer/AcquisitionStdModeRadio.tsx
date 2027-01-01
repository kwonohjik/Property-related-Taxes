"use client";

/**
 * AcquisitionStdModeRadio — 상장 환산 «기준시가 산정 방식» 단일 축 (S3)
 *
 * 계획서 `docs/00-pm/stock-listed-conversion-unification.plan.md` **Q-2 3안**.
 *
 * ## 왜 축이 하나인가
 *
 * 종전에는 ToggleCard 3개(취득 후 상장 · 양도일 거래정지 · 취득일 거래정지)의 **조합**이었다.
 * 조합 중 둘은 **법령상 양립 불가**라 ⑧·⑫가 런타임으로 막고 있었는데,
 * 그러면 「UI는 통과시키고 validate가 막는」 모순이 된다.
 *
 * 갈래는 **배타적 5상태**다. 영 §165③·⑤는 거래정지 해당 여부를 **양도일 현재와 취득 당시에
 * 따로** 보므로(ST-15) 「양도일만 정지」와 「양·취 모두 정지」가 별개의 값이다.
 *
 * ## 두 거래정지 값은 «분모»까지 바꾼다
 *
 * 양도일 거래정지는 **분모(양도 당시 기준시가)를** 보충 평가로 대체하므로
 * `TransferStdPriceSection`이 안내로 치환된다. `halt_transfer`는 분자도 보충 평가이고,
 * `halt_transfer_only`의 분자는 취득일 이전 1개월 종가평균 그대로다.
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { AcquisitionStdMode } from "@/lib/stores/calc-wizard-stock-store";
import {
  isTradingHaltMarketScopeViolation,
  TRADING_HALT_MARKET_SCOPE_MESSAGE,
} from "@/lib/tax-engine/stock-transfer/trading-halt-market-scope";

interface AcquisitionStdModeRadioProps {
  value: AcquisitionStdMode;
  onChange: (mode: AcquisitionStdMode) => void;
  /** 시장 구분 — 거래정지 우회(영 §165③) 가능 여부를 가른다 */
  marketType: string;
}

export function AcquisitionStdModeRadio({
  value,
  onChange,
  marketType,
}: AcquisitionStdModeRadioProps) {
  /**
   * 거래정지 우회(영 §165③)는 **코스닥·코넥스 전용**이다 — 단일 정본 술어에 위임한다.
   * 코스피는 거래정지 중이어도 법 §99①3(양도일·취득일 이전 1개월 종가평균) 그대로다.
   * ⑧·④·⑫가 같은 술어로 함께 막는다(4중 정합).
   */
  const haltBlocked = isTradingHaltMarketScopeViolation(marketType);
  return (
    <FieldCard
      label="기준시가 산정 방식"
      hint="취득 당시 기준시가(환산비율의 분자)를 무엇으로 구할지 정합니다."
    >
      <RadioCardGroup
        name="acquisitionStdMode"
        value={value}
        onChange={(v) => onChange(v as AcquisitionStdMode)}
        tone="emerald"
        layout="stack"
        options={[
          {
            value: "monthly_avg",
            label: "취득일 이전 1개월 종가평균",
            description: "일반 — 「소득세법」 제99조 제1항 제3호",
          },
          {
            value: "halt_acquisition",
            label: "취득일 거래정지·관리종목 → 보충 평가",
            description: "취득일 이전 1개월에 거래정지 구간이 있어 종가평균이 무효인 경우 (소령 §165③)",
            disabled: haltBlocked,
            hint: haltBlocked ? TRADING_HALT_MARKET_SCOPE_MESSAGE : undefined,
          },
          {
            value: "post_listing",
            label: "취득 후 상장 → 상장일 이후 1개월 종가평균 환산",
            description: "취득 당시 비상장이었으나 양도 시점에 상장된 주식 (소령 §165⑤)",
          },
          {
            value: "halt_transfer_only",
            label: "양도일만 거래정지·관리종목 → 양도 당시만 보충 평가",
            description:
              "분모(양도 당시)만 보충 평가로 대체하고, 분자는 취득일 이전 1개월 종가 평균을 씁니다 (소령 §165③·⑤)",
            disabled: haltBlocked,
            hint: haltBlocked ? TRADING_HALT_MARKET_SCOPE_MESSAGE : undefined,
          },
          {
            value: "halt_transfer",
            label: "양도일 거래정지·관리종목 (취득일도 해당) → 양·취 모두 보충 평가",
            description: "취득일 이전 1개월도 거래정지·관리종목이거나, 취득 당시 비상장이었던 경우 (소령 §165③)",
            disabled: haltBlocked,
            hint: haltBlocked ? TRADING_HALT_MARKET_SCOPE_MESSAGE : undefined,
          },
        ]}
      />
    </FieldCard>
  );
}
