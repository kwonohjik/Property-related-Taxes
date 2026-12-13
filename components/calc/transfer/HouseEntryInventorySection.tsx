"use client";

/**
 * HouseEntryInventorySection — 이 주택이 **재고주택**(주택신축판매업자·부동산매매업자가 사업소득의 재고자산으로 보유하는 주택)인가
 *
 * 비과세(§89①3호) 판정의 주택 수에서는 두 유형 모두 빠진다. 다주택 중과 주택 수는 **사업 유형이 가른다** — 부동산매매업자 재고는 그대로 산입하고
 * (소득세법 시행령 §167의3②3호), 주택신축판매업자(건설업) 재고는 뺀다(행정해석 — `isNewHouseBuilderInventory`가 `housesOwnedAtTransfer`에서 행을 뺀다).
 * 엔진 `resolveInventoryHouseExclusion`과 같은 뜻이다(게이트는 `lib/calc/inventory-house-scope.ts` 단일 술어 — ⑤ 위젯·④ 전송·거울 leaf가 같이 쓴다).
 *
 * 근거 표기: 소득세법 §19는 사업소득 조문이며 본문에 「재고」·「주택 수 제외」가 없다 — 이 카드는 법 조문이 재고주택 제외를 직접 정한 것처럼 쓰지 않는다.
 * 신축판매업자 제외는 영 §167의3②3호에 문언이 없는 행정해석이라 「행정해석에 따라」로만 적고, 집행기준 번호는 화면에 내지 않는다.
 * 미선택 = 부동산매매업자(산입) — 「모름 = 혜택 불성립」. 신축판매업자·건설업 해당 여부는 사용자가 직접 고른 사실이다.
 *
 * `hideSurchargeInputs`(1세대1주택 판정 메뉴 — 중과를 판정하지 않는다)이면 중과 안내를 그리지 않는다.
 * 🔑 토글을 끄면 `onUpdate`로 직접 지운다(useEffect 미러링 금지). 양도하는 주택 자신에게는 칸이 없다 — 안내만.
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import type { InventoryBusinessKind } from "@/lib/calc/inventory-house-scope";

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
          onCheckedChange={(v) =>
            // 끄면 사업 유형도 함께 지운다 — 남겨 두면 다시 켰을 때 칸이 숨은 채 신축판매업자로 읽힌다.
            onUpdate(v ? { isInventoryHouse: true } : { isInventoryHouse: undefined, inventoryBusinessKind: undefined })
          }
          title="이 주택은 재고주택입니다"
          description="주택신축판매업자·부동산매매업자가 사업소득(소득세법 §19)의 재고자산으로 보유하는 주택이면 켭니다. 1세대1주택 비과세 판정의 주택 수에서 뺍니다."
        >
          {!hideSurchargeInputs && (
            <div className="space-y-2" data-testid="house-row-inventory-kind">
              <p className="text-caption text-muted-foreground">
                사업 유형 — 다주택 중과 주택 수에서만 갈립니다. 고르지 않으면 부동산매매업자로 보아 주택 수에 포함합니다.
              </p>
              <RadioCardGroup<InventoryBusinessKind>
                name={`inventory-kind-${house.id}`}
                data-testid="house-row-inventory-kind-group"
                tone="emerald"
                columns={2}
                value={house.inventoryBusinessKind ?? "real_estate_dealer"}
                onChange={(next) => onUpdate({ inventoryBusinessKind: next })}
                options={[
                  {
                    value: "real_estate_dealer",
                    label: "부동산매매업자",
                    description: "재고자산인 주택도 다주택 중과 주택 수에 포함합니다(소득세법 시행령 §167의3②3호).",
                    testId: "house-row-inventory-kind-dealer",
                  },
                  {
                    value: "new_house_builder",
                    label: "주택신축판매업자(건설업)",
                    description:
                      "건설업에 해당하는 주택신축판매업의 재고자산이면 다주택 중과 주택 수에서도 뺍니다 — 영 §167의3②3호에는 문언이 없고 행정해석에 따릅니다.",
                    testId: "house-row-inventory-kind-builder",
                  },
                ]}
              />
              <p className="text-caption text-muted-foreground" data-testid="house-row-inventory-surcharge-note">
                {house.inventoryBusinessKind === "new_house_builder"
                  ? "이 주택은 다주택 중과 주택 수에 넣지 않고 계산합니다. 주택신축판매업이 건설업에 해당하는지는 입력하신 대로 적용합니다."
                  : "이 주택은 다주택 중과 주택 수에 그대로 셉니다."}
              </p>
            </div>
          )}
        </ToggleCard>
        <p className="text-caption text-muted-foreground" data-testid="house-row-inventory-selling-note">
          양도하는 주택 자신이 재고자산이면 양도소득이 아니라 사업소득이라 이 화면의 대상이 아닙니다.
        </p>
      </ToneCard>
    </div>
  );
}
