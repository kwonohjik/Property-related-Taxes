/**
 * §104⑤ 합산 화면 — 다종목 주식 이력에서 합산할 기타자산 종목 고르기.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import type { OtherAssetItem } from "@/lib/calc/cross-104-5-history";

export function OtherAssetItemPicker({
  items,
  selected,
  disabled,
  onChange,
}: {
  items: OtherAssetItem[];
  /** 고른 종목의 `index` */
  selected: number[];
  /** 계산 중에는 바꿀 수 없다 */
  disabled: boolean;
  onChange: (indices: number[]) => void;
}) {
  return (
    <div data-testid="other-asset-item-picker" className="mt-2 space-y-1.5 pl-6">
      <p className="text-caption text-muted-foreground">
        같은 과세기간의 기타자산은 모두 함께 계산합니다(소득세법 §104⑤). 합산하지 않을 종목이 있을 때만 끄세요. 함께 저장된
        주식(§94①3호)·비과세 종목은 목록에 없고 이 계산에 영향을 주지 않습니다.
      </p>
      {items.map((item) => (
        <ToggleCard
          key={item.index}
          size="sm"
          tone="emerald"
          data-testid={`other-asset-item-${item.index}`}
          title={item.label}
          description={`양도 ${item.transferDate}`}
          disabled={disabled}
          disabledReason="계산 중에는 바꿀 수 없습니다."
          checked={selected.includes(item.index)}
          onCheckedChange={(on) =>
            onChange(items.map((i) => i.index).filter((i) => (i === item.index ? on : selected.includes(i))))
          }
        />
      ))}
    </div>
  );
}
