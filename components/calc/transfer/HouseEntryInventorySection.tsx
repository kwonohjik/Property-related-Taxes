"use client";

/**
 * HouseEntryInventorySection — 이 주택이 **재고주택**(주택신축판매업자·부동산매매업자가 사업소득의 재고자산으로 보유하는 주택)인가
 *
 * 비과세(§89①3호) 판정의 주택 수에서만 빠지고, 다주택 중과 주택 수에는 그대로 산입된다. 엔진 `resolveInventoryHouseExclusion`과 같은 뜻이다
 * (게이트는 `lib/calc/inventory-house-scope.ts` 단일 술어 — ⑤ 위젯·④ 전송·거울 leaf가 같이 쓴다).
 *
 * 근거 표기: 소득세법 §19는 사업소득 조문이며 본문에 「재고」·「주택 수 제외」가 없다 — 이 카드는 법 조문이 재고주택 제외를 직접 정한 것처럼 쓰지 않는다.
 * 중과 쪽은 소득세법 시행령 §167의3②3호(부동산매매업자 재고자산인 주택은 주택수의 계산에 포함)이고, 주택신축판매업자는 그 호에 문언이 없어 확인 필요다.
 *
 * `hideSurchargeInputs`(1세대1주택 판정 메뉴 — 중과를 판정하지 않는다)이면 중과 안내를 그리지 않는다.
 * 🔑 토글을 끄면 `onUpdate`로 직접 지운다(useEffect 미러링 금지). 양도하는 주택 자신에게는 칸이 없다 — 안내만.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /** 중과 입력을 닫은 화면(1세대1주택 판정 메뉴)이면 true — 중과 안내 문구를 그리지 않는다. */
  hideSurchargeInputs?: boolean;
}

export function HouseEntryInventorySection({ house, onUpdate, hideSurchargeInputs = false }: Props) {
  return (
    <div data-testid="house-row-inventory">
      <ToneCard tone="emerald" sectionNum="⑦" bodyClassName="space-y-2.5" title="재고주택 (소득세법 §19)">
        <ToggleCard
          variant="card"
          tone="emerald"
          data-testid="house-row-inventory-toggle"
          checked={house.isInventoryHouse === true}
          onCheckedChange={(v) => onUpdate({ isInventoryHouse: v ? true : undefined })}
          title="이 주택은 재고주택입니다"
          description="주택신축판매업자·부동산매매업자가 사업소득(소득세법 §19)의 재고자산으로 보유하는 주택이면 켭니다. 1세대1주택 비과세 판정의 주택 수에서 뺍니다."
        >
          {!hideSurchargeInputs && (
            <p className="text-caption text-muted-foreground" data-testid="house-row-inventory-surcharge-note">
              다주택 중과 주택 수에서는 빼지 않고 그대로 셉니다 — 부동산매매업자가 보유하는 재고자산인 주택은 주택수의 계산에 포함합니다(소득세법 시행령
              §167의3②3호). 주택신축판매업자의 재고주택을 중과 주택 수에 넣는지는 규정이 없어 확인 필요입니다.
            </p>
          )}
        </ToggleCard>
        <p className="text-caption text-muted-foreground" data-testid="house-row-inventory-selling-note">
          양도하는 주택 자신이 재고자산이면 양도소득이 아니라 사업소득이라 이 화면의 대상이 아닙니다.
        </p>
      </ToneCard>
    </div>
  );
}
