/**
 * MHS2612-MS-71 (P-08-g) — D6 전환(`swap-selling-house.ts`)이 §155⑳ 카드 임대 호를 보유 주택 목록으로 옮길 때의 행 id 규약.
 * 이동 행은 이 id 접두사로만 식별한다(출처 표시 키) — ⑧ 공용 leaf(`house-row-required-issues.ts`)가 무거운 변환 모듈을 끌어오지 않도록 따로 둔다.
 * 증여 승계 호는 접두사를 하나 더 붙여 구분한다 — 1세대1주택 판정 메뉴의 ⑧이 유형을 강제하는 것은 증여 승계 호뿐이다(사용자 결정 · 멸실 「예」 말소 호는 유형을 고르면
 * 명부가 2호로 읽어 엔진과 갈린다). 중과를 계산하는 화면은 모든 장기임대 행에 유형을 요구하고 멸실 「예」 말소 호만 비워 둔다(SR1225-12 `rental-type-required-scope.ts`).
 */
const RENTAL_CARD_ROW_PREFIX = "rental-card-";
const RENTAL_CARD_GIFT_ROW_PREFIX = "rental-card-gift-";

/** 옮긴 행 id — 카드 호 식별자(`unitId`)에서 만든다. 명부의 다른 행 id와 겹치지 않는다. 증여 승계 호는 `giftSuccession`. */
export const rentalCardRowId = (unitId: string, giftSuccession = false) =>
  `${giftSuccession ? RENTAL_CARD_GIFT_ROW_PREFIX : RENTAL_CARD_ROW_PREFIX}${unitId}`;

/** 이 명부 행이 D6 전환으로 카드에서 옮겨 온 임대 호인가. */
export const isRentalCardRowId = (id: string | undefined) => !!id && id.startsWith(RENTAL_CARD_ROW_PREFIX);

/** 이 명부 행이 카드에서 옮겨 온 **증여 승계** 임대 호인가 — 유형을 싣지 못해 ⑧이 유형 선택을 요구한다. */
export const isGiftRentalCardRowId = (id: string | undefined) => !!id && id.startsWith(RENTAL_CARD_GIFT_ROW_PREFIX);
