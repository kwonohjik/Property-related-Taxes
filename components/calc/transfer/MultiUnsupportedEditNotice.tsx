"use client";

/**
 * 다건(연간 합산) 편집 화면 — 지금 편집 중인 건을 연간 합산이 계산하지 않으면 그 자리에서 사유를 보여 준다.
 * 종전에는 입력을 모두 마치고 공통 설정에서 「세액 계산」을 눌러야 알 수 있었다.
 * 판정은 「세액 계산」·자산 목록과 같은 `multiPropertyBlockMessages`다. 계산·이동은 여기서 막지 않는다.
 */
import { useMemo } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "@/lib/calc/buyer-paid-tax-scope";
import { MULTI_FOREIGN_UNSUPPORTED_MESSAGE } from "@/lib/calc/transfer-foreign-messages";
import { multiPropertyBlockMessages } from "@/lib/calc/multi-transfer-tax-validate";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

/** 해당 입력 칸 옆에 이미 같은 안내가 있는 사유 — 겹쳐 띄우지 않는다(`AssetLocationBlock`·`BuyerPaidTaxSection`). */
const SHOWN_AT_INPUT: ReadonlySet<string> = new Set([MULTI_FOREIGN_UNSUPPORTED_MESSAGE, MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE]);

export function MultiUnsupportedEditNotice({ properties, activeIndex }: { properties: readonly PropertyItem[]; activeIndex: number }) {
  // 편집 중인 값은 아직 목록(`properties`)에 저장되지 않았다 — 마법사 store의 현재 값으로 판정한다.
  const live = useCalcWizardStore((s) => s.formData);
  const message = useMemo(
    () => multiPropertyBlockMessages(properties.map((p, i) => (i === activeIndex ? live : p.form)))[activeIndex] ?? null,
    [properties, activeIndex, live],
  );
  if (message === null || SHOWN_AT_INPUT.has(message)) return null;
  return (
    // ToneCard는 data-testid를 전달하지 않는다 — 바깥 div에 건다.
    <div data-testid="multi-unsupported-edit-notice">
      <ToneCard tone="amber" title="연간 합산에서 계산하지 않는 건입니다">
        <p className="text-sm">{message}</p>
      </ToneCard>
    </div>
  );
}
