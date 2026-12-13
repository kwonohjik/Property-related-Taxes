/**
 * 재고주택(주택신축판매업자·부동산매매업자의 재고자산인 주택) 표지의 **게이트 단일 술어** — ⑤ 위젯·④ 변환·클라이언트 거울 leaf·⑧이 같이 쓴다(3중 패턴).
 *
 * 엔진(`lib/tax-engine/transfer-inventory-house-exclusion.ts`)의 게이트와 같다 — 조합원입주권 양도(`right_to_move_in`)에는 적용하지 않는다
 * (§89①4호 가목의 「다른 주택」에서 빼는 근거를 확보하지 못했다 — 확인 필요). 그 밖의 양도 대상은 엔진이 적용하므로 화면도 닫지 않는다.
 * 입주권 양도로 바꾼 뒤 남은 표지는 칸이 숨어 끌 수 없으므로 ④ 전송·거울 leaf가 모두 이 술어로 걸러, 계산에 닿지 않는다.
 *
 * ⑧에는 새 차단 규칙이 없다 — 후속 입력이 없는 boolean이고, 같은 행에 상속·조특법·인구감소지역 표시가 겹쳐도 합집합으로 한 번만 센다(결정 D-4).
 * 표지 자체는 비과세 판정 전용이다 — 중과 주택 수는 사업 유형이 가른다: 부동산매매업자·미선택은 불변, 주택신축판매업자만 `isNewHouseBuilderInventory`로 명부에서 빠진다(아래).
 */
export function inventoryHouseApplies(primaryKind: string | undefined): boolean {
  return primaryKind !== "right_to_move_in";
}

/**
 * 재고주택의 사업 유형 — 영 §167의3②3호는 **부동산매매업자** 재고만 중과 주택 수에 「포함한다」고 정한다. 주택신축판매업자(건설업)의
 * 재고자산인 주택은 같은 호에 문언이 없고, 집행기준 104-167의3-6이 「주택 수 계산에 포함되지 아니한다」고 본다(행정해석).
 * 비과세 주택 수(집행기준 89-154-5)는 두 유형 모두 제외라 이 값과 무관하다 — 갈리는 것은 **다주택 중과 주택 수**뿐이다.
 * 미선택 = 부동산매매업자(포함) — 「모름 = 혜택 불성립」(제외는 신축판매업자임을 직접 고른 때만).
 */
export type InventoryBusinessKind = "real_estate_dealer" | "new_house_builder";

/**
 * 주택신축판매업자(건설업) 재고주택인가 — 다주택 중과 주택 수에서도 빠지는 행.
 *
 * 🔑 `housesOwnedAtTransfer`(명부 행을 주택 수·④ 페이로드·⑧에 넣을지 가르는 단일 술어)가 이 술어로 행을 뺀다 — 같은 날 먼저 양도한 행과 같은 경로라
 * 주택 수(`householdHousingCount` 파생)·엔진 명부·validate가 한꺼번에 일치한다. 서버는 이 행을 받지 않으므로 Zod·route 변경이 없다.
 * 게이트(`inventoryHouseApplies`)는 호출부가 함께 건다 — 조합원입주권 양도에는 재고 표지 자체가 닿지 않는다.
 */
export function isNewHouseBuilderInventory(row: { isInventoryHouse?: boolean; inventoryBusinessKind?: InventoryBusinessKind }): boolean {
  return row.isInventoryHouse === true && row.inventoryBusinessKind === "new_house_builder";
}
