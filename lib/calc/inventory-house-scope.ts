/**
 * 재고주택(주택신축판매업자·부동산매매업자의 재고자산인 주택) 표지의 **게이트 단일 술어** — ⑤ 위젯·④ 변환·클라이언트 거울 leaf·⑧이 같이 쓴다(3중 패턴).
 *
 * 엔진(`lib/tax-engine/transfer-inventory-house-exclusion.ts`)의 게이트와 같다 — 조합원입주권 양도(`right_to_move_in`)에는 적용하지 않는다
 * (§89①4호 가목의 「다른 주택」에서 빼는 근거를 확보하지 못했다 — 확인 필요). 그 밖의 양도 대상은 엔진이 적용하므로 화면도 닫지 않는다.
 * 입주권 양도로 바꾼 뒤 남은 표지는 칸이 숨어 끌 수 없으므로 ④ 전송·거울 leaf가 모두 이 술어로 걸러, 계산에 닿지 않는다.
 *
 * ⑧에는 새 차단 규칙이 없다 — 후속 입력이 없는 boolean이고, 같은 행에 상속·조특법·인구감소지역 표시가 겹쳐도 합집합으로 한 번만 센다(결정 D-4).
 * 비과세 판정 전용이다: `housesOwnedAtTransfer`·중과 payload·`householdHousingCount` 파생에는 이 표지가 닿지 않는다(중과 주택 수 불변).
 */
export function inventoryHouseApplies(primaryKind: string | undefined): boolean {
  return primaryKind !== "right_to_move_in";
}
