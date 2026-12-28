/**
 * SellingHouseOriginFormSlice — 양도 주택이 **기존주택의 연장**(보유 주택을 헐고 다시 지은 주택·원조합원 기존주택의 완공 주택)인가
 * (「소득세법 시행령」 §155① 종전주택 취득일 · 결정 #43 하위 2 가) 또는 **재건축에 상가를 출자한 원조합원의 완공 주택**인가(집행기준 104-0-9 — 본문은 주택재건축사업의 상가만 말한다).
 *
 * 신규 주택 쪽은 명부 행의 `acquisitionOrigin`이 같은 사실을 받는다(`HouseEntry.acquisitionOrigin`). 이 슬라이스는 그 짝으로
 * 양도 주택(`assets[0]`)에 받는다. 모두 선택 입력이라 비우면 「일반 취득」(취득일 그대로)이다 —
 * 노출·적용 게이트는 `lib/calc/selling-house-origin-scope.ts` 한 곳이다.
 */
export interface SellingHouseOriginFormSlice {
  /**
   * 양도 주택의 취득 경위 갈래. 비어 있으면 일반 취득.
   * `original_member_non_house`는 기존주택의 연장이 아니다 — 헐기 전 주택 취득일 칸을 받지 않고(§155① 종전주택 취득일을 바꾸지 않는다) 인가일만 받는다.
   */
  sellingHouseRebuildKind?: "self_rebuild" | "original_member_house" | "original_member_non_house";
  /** 헐기 전(기존) 주택 취득일 `yyyy-MM-dd` — §155① 종전주택 취득일로 쓴다. `original_member_non_house`에서는 쓰지 않는다. */
  sellingHouseExistingAcquisitionDate?: string;
  /** §154⑧1호 자가 재건축 — 헐린 주택의 멸실일 */
  selfRebuildDemolitionDate?: string;
  /** §154⑧1호 자가 재건축 — 헐린 주택에서 거주한 개월 */
  selfRebuildPriorResidenceMonths?: string;
  /**
   * 상가·토지 출자 원조합원(`original_member_non_house`)의 관리처분계획 인가일 `yyyy-MM-dd` — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9)만 읽는다.
   * 비어 있어도 된다(모름 = 배제 + 확인 필요). §155① 종전주택 취득일·보유기간 기산에는 쓰지 않는다 — 건물 취득일이 아니다.
   */
  sellingHouseApprovalDate?: string;
}
