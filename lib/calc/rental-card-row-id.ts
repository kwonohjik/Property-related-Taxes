/**
 * MHS2612-MS-71 (P-08-g) — D6 전환(`swap-selling-house.ts`)이 §155⑳ 카드 임대 호를 보유 주택 목록으로 옮길 때의 행 id 규약.
 * 이동 행은 이 id 접두사로만 식별한다(출처 표시 키) — ⑧ 공용 leaf(`house-row-required-issues.ts`)가 무거운 변환 모듈을 끌어오지 않도록 따로 둔다.
 */
const RENTAL_CARD_ROW_PREFIX = "rental-card-";

/** 옮긴 행 id — 카드 호 식별자(`unitId`)에서 만든다. 명부의 다른 행 id와 겹치지 않는다. */
export const rentalCardRowId = (unitId: string) => `${RENTAL_CARD_ROW_PREFIX}${unitId}`;

/** 이 명부 행이 D6 전환으로 카드에서 옮겨 온 임대 호인가. */
export const isRentalCardRowId = (id: string | undefined) => !!id && id.startsWith(RENTAL_CARD_ROW_PREFIX);
