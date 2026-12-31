/**
 * SR1225-10 — 장기임대주택 특례(「소득세법 시행령」 §155⑳) **카드의 임대 호** 가운데 다주택 중과 주택 수에 더하는 호수.
 *
 * 영 §167의3① 본문이 주택 수에서 빼는 것은 1호 · 12호 주택뿐이라 카드의 임대 호도 중과 주택 수에 든다 — 엔진 STEP 0.5가 카드마다 1행을
 * 더한다(`transfer-tax-surcharge-house-set.ts` `cardRentalSurchargeHouses`). 화면(⑤) · 본문(④) · 검증(⑧)이 명부와 권리만 세면 카드만 적은
 * 세대가 1주택으로 보여, 양도 주택 자신의 배제 사실을 묻지도 싣지도 않는다. 세 층이 이 함수 하나를 쓴다.
 *
 * 이중 계상을 막는 조건은 엔진(`rentalUnitsToRestore`)과 같다.
 *  - 명부가 있으면 「장기임대」로 표시한 행이 없을 때만 더한다(표시한 행이 있으면 이미 센 것이다).
 *  - 명부가 없으면 세대 보유 주택 수가 1일 때만 더한다(2 이상은 임대주택을 이미 센 옛 입력으로 본다).
 *    ④가 이 조건 없이 양도 주택 행을 실으면 엔진이 「명부 있음」으로 읽어 그 검사를 건너뛴다.
 *
 * ④가 싣는 카드는 **폼의 첫 자산** 것뿐이다. 함께 양도 주택을 맨 앞으로 돌린 뷰(`householdFactsFormView`)를 받으면 맨 앞 주택의 카드는
 * 전송되지 않으므로 0이다(`headIsCompanion`) — 화면(⑤)은 그 뷰로, ④ · ⑧은 원래 폼으로 부른다.
 */
import { canDeclareRentalHousingException } from "./rental-housing-exception-scope";
import { housesOwnedAtTransfer } from "./household-house-count";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

export function cardRentalSurchargeHouseCount(
  form: Pick<TransferFormData, "assets" | "houses" | "householdHousingCount" | "transferDate"> & { headIsCompanion?: boolean },
): number {
  if (form.headIsCompanion) return 0;
  const primary = form.assets?.[0];
  if (!primary || !canDeclareRentalHousingException(primary.assetKind, 0)) return 0;
  const exception = primary.rentalHousingException;
  if (exception?.applyException !== true) return 0;
  const houses = form.houses ?? [];
  const addable =
    houses.length > 0
      ? !housesOwnedAtTransfer(houses, form.transferDate, primary.assetKind).some((h) => h.isLongTermRental)
      : parseInt(form.householdHousingCount || "1", 10) === 1;
  return addable ? (exception.rentalUnits?.length ?? 0) : 0;
}

/**
 * 양도 주택 취득 경위(`selling-house-origin-scope.ts` — 원조합원 기존주택 취득일 · 상가 출자 원조합원)를 묻고 싣는 「다른 주택·권리」 수 — 명부 행 + 카드 임대 호 + 분양권·입주권 행.
 * ⑤ 질문 · ④ 양도 행(`buildHousesPayload`의 `originHouseRows`) · ⑧ 검증 · 한시배제 창 게이트가 함께 쓴다. 따로 세는 곳은 둘이다.
 *  - 「소득세법 시행령」 §155① 종전주택 취득일 대체(`sellingHousePreviousDateOverride`) — 짝이 될 신규 주택은 명부에서 고르므로 명부 주택 행만 센다.
 *  - 1세대1주택 판정 메뉴 — 카드 임대 호를 세지 않는다(명부 행 + 분양권·입주권 행).
 * 분양권·입주권도 센다 — 중과 주택 수에 들어가므로, 다른 주택 없이 권리만 있는 세대도 양도 주택의 취득 경위(위기 취득 특례 배제 · 한시 유예 기산일)가
 * 결론을 가른다. ④가 양도 행을 싣는 조건(`presaleRightsCount > 0`)과 같은 수(폼 행 수 그대로)다.
 */
export function sellingOriginHouseRows(
  form: Parameters<typeof cardRentalSurchargeHouseCount>[0] & Partial<Pick<TransferFormData, "presaleRights">>,
): number {
  return (form.houses?.length ?? 0) + cardRentalSurchargeHouseCount(form) + (form.presaleRights?.length ?? 0);
}
