/**
 * 재고주택 비과세 판정 주택 수 제외 — 명부 행 `isInventoryHouse` 표지로 도출한다.
 *
 * 근거·한계는 `legal-codes/transfer-inventory-house.ts`(`INVENTORY_HOUSE`) 주석이 정본이다 — 소득세법 §19 본문에는 「재고」·「주택 수 제외」가 없고
 * 제외의 직접 근거는 집행기준 89-154-5(행정해석)다.
 *
 * 🔑 **비과세(§89①3호) 판정 한정** — 중과 주택 수는 불변이다(R-D 선례). 다만 주택신축판매업자 재고 행은 이 엔진에 도달하지 않는다 —
 *    클라이언트 `housesOwnedAtTransfer`가 중과 주택 수에서도 빼서 서버로 보내지 않는다(집행기준 104-167의3-6 · `lib/calc/inventory-house-scope.ts`). 중과 판정에 넘기는 `knownHouseExclusionHouseIds`에는 이 행이 들지 않는다
 *    (`resolveExemptionHouseCountExclusions`의 `knownHouseExclusionHouseIdsExInventory` — 중과 15호 ① 요소가 쓴다). 단 15호 ① 요소의 §155 의제가 그 목록으로 서지 않으면
 *    이 행을 뺀 목록으로 다시 판정한다(SR1225-45 — `resolveSurchargeDeemedOneHouseDetail` · 주택 수는 그대로).
 *
 * 게이트 — 클라이언트 거울(`lib/calc/temp-two-house-candidate-exclusion.ts`)이 이것과 같아야 한다:
 *   1. 1세대(`isOneHousehold`)일 때만.
 *   2. 조합원입주권 양도(`propertyType === "right_to_move_in"`)에는 적용하지 않는다 — §89①4호 가목의 「다른 주택」에서 빼는 근거를 확보하지 못했다(확인 필요).
 *   3. 양도 행(`resolveInheritedSellingHouseId`)과 이미 다른 제외로 빠진 행(`alreadyExcludedIds`)은 건너뛴다 — 한 주택은 한 번만 뺀다.
 *   4. 개수 한도 없음 — 표지한 행마다 뺀다.
 */

import type { TransferTaxInput } from "./types/transfer.types";
import { resolveInheritedSellingHouseId } from "./transfer-inheritance-exclusion";

export interface InventoryHouseExclusionResult {
  excludedHouses: Array<{ houseId: string }>;
  excludedCount: number;
}

/**
 * 재고주택 표지를 벗긴 입력 — **중과 쪽이 비과세와 공유하는 판정 helper**(§155⑳ 세대 구성 `resolveRentalResidenceComposition` ·
 * 임대 호수 되돌림 `rentalUnitsToRestore`)를 부를 때 쓴다. 재고주택은 중과 주택 수에 산입하므로(영 §167의3②3호 — 부동산매매업자 재고) 중과 쪽 판정은
 * 재고 행을 일반 행으로 본다(R1). 표지한 행이 없으면 같은 참조를 돌려준다.
 * SR1225-45 — 중과 ⑳ 의제(`qualifiesRentalResidenceDeeming`)는 이 입력으로 서지 않으면 표지를 살린 입력(비과세와 같은 구성)으로 다시 판정한다(사용자 결정 추가 질문 1).
 */
export function withoutInventoryHouseFlags<T extends Pick<TransferTaxInput, "houses">>(input: T): T {
  if (!input.houses?.some((h) => h.isInventoryHouse === true)) return input;
  return { ...input, houses: input.houses.map((h) => (h.isInventoryHouse === true ? { ...h, isInventoryHouse: undefined } : h)) };
}

export function resolveInventoryHouseExclusion(
  input: Pick<TransferTaxInput, "isOneHousehold" | "houses" | "sellingHouseId" | "propertyType">,
  alreadyExcludedIds: ReadonlySet<string>,
): InventoryHouseExclusionResult {
  const none: InventoryHouseExclusionResult = { excludedHouses: [], excludedCount: 0 };
  if (!input.isOneHousehold || input.propertyType === "right_to_move_in") return none;
  const sellingHouseId = resolveInheritedSellingHouseId(input);
  if (!sellingHouseId || !input.houses || input.houses.length === 0) return none;
  const excludedHouses = input.houses
    .filter((h) => h.isInventoryHouse === true && h.id !== sellingHouseId && !alreadyExcludedIds.has(h.id))
    .map((h) => ({ houseId: h.id }));
  return { excludedHouses, excludedCount: excludedHouses.length };
}
