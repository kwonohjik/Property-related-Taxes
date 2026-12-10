"use client";

/**
 * ListedStockTradingRestrictionSection — 상증령 §52의2③ 매매거래정지·관리종목 사용자 선언.
 *
 * 평가기준일 전후 2개월 이내에 거래소 기준에 따른 매매거래정지·관리종목 지정 기간이 일부라도 포함되는 주식은
 * 상장주식 평가(§63①1호가목) 대상이 아니다. 키움 자동조회는 「현재 상태」만 알아 과거 평가기준일을 판정하지 못하므로
 * 사실관계를 사용자가 선언한다. 예외(상증규 §16의3②)는 상장 평가를 유지한다.
 *
 * 토글 OFF = 해당 없음(기본). ON이면 구분 선택이 필수이며 기본값이 없다 — 미선택은 ⑧·⑫가 막는다(술어
 * `listedStockTradingRestrictionIssue` 단일 출처). OFF로 돌릴 때 구분을 같은 patch로 지운다(useEffect 미러링 금지).
 * 배치는 평균 종가 입력보다 앞 — 계산 로직 순서(상장 평가 대상 여부 → 평균 종가).
 */

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ListedStockTradingRestrictionKind } from "@/lib/tax-engine/types/stock-premium-exclusion.types";

const OPTIONS: RadioCardOption<ListedStockTradingRestrictionKind>[] = [
  {
    value: "exchange_standard",
    label: "거래소가 정하는 기준에 따른 매매거래정지·관리종목 지정",
    description: "상장주식 평가 대상이 아닙니다 — 비상장주식으로 평가해야 합니다 (상증령 §52의2③)",
    testId: "ls-trading-restriction-exchange",
  },
  {
    value: "normal_trading_exception",
    label:
      "공시의무 위반 및 사업보고서제출의무 위반 등으로 관리종목 지정·고시 또는 등록신청서 허위기재 등으로 매매거래 정지 — 적정하게 시가를 반영하여 정상적으로 매매거래가 이루어짐",
    description: "상장주식 평가를 그대로 적용합니다 (상증규 §16의3②)",
    testId: "ls-trading-restriction-exception",
  },
];

interface Props {
  item: EstateItem;
  set: (patch: Partial<EstateItem>) => void;
}

export function ListedStockTradingRestrictionSection({ item, set }: Props) {
  const on = item.listedStockTradingRestriction ?? false;
  return (
    <ToggleCard
      tone="rose"
      checked={on}
      onCheckedChange={(v) =>
        set({
          listedStockTradingRestriction: v || undefined,
          ...(v ? {} : { listedStockTradingRestrictionKind: undefined }),
        })
      }
      title="평가기준일 전후 2개월 이내 매매거래정지·관리종목 지정 기간이 있음"
      description="상증령 §52의2③ — 해당 기간의 일부 또는 전부가 포함되면 상장주식 평가에서 제외합니다. 자동조회는 현재 상태만 알 수 있어 평가기준일 당시 사실은 직접 선택합니다."
      data-testid="ls-trading-restriction-toggle"
    >
      <FieldCard
        label="구분"
        required
        stacked
        field="listedStockTradingRestrictionKind"
        hint="해당 기간이 평가기준일 전후 2개월 안에 하루라도 걸리면 선택합니다. 어느 쪽인지는 입력하신 사실에 따르며 별도로 확인하지 않습니다."
      >
        <RadioCardGroup<ListedStockTradingRestrictionKind>
          layout="stack"
          name={`ls-trading-restriction-${item.id}`}
          value={item.listedStockTradingRestrictionKind ?? ""}
          onChange={(v) => set({ listedStockTradingRestrictionKind: v })}
          options={OPTIONS}
          tone="rose"
          data-testid="ls-trading-restriction-kind"
        />
      </FieldCard>
    </ToggleCard>
  );
}
