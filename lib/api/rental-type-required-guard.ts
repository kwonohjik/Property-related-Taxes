/**
 * SR1225-12 (결정 Q-8 (나)) — 중과를 계산하는 route가 장기임대(영 §167의3①2호) 선언 행의 유형(가~자목)을 필수로 받는 가드.
 * ⑧ `houseRentalTypeIssue`(계산기 · 다주택 중과 판정 메뉴)의 거울이다 — 술어는 `rentalTypeRequiredMissing` 하나.
 *
 * `propertySchema`는 1세대1주택 판정 route도 함께 쓴다. 그 메뉴는 유형을 결론에 쓰지 않아(`lib/tax-engine/one-house`가 읽지 않는다)
 * 스키마가 아니라 **route에서** 건다(D-25와 같은 방식). `/api/calc/transfer`(함께 양도 자산도 최상위 `houses` 하나) ·
 * `/api/calc/transfer/multi`(자산마다) · `/api/calc/multi-house-surcharge-judgment`가 부른다.
 */
import { RENTAL_TYPE_REQUIRED_MESSAGE } from "@/lib/calc/rental-type-required-scope";
import { rentalTypeRequiredMissing } from "@/lib/calc/rental-type-required-scope";

type RentalTypeRow = Parameters<typeof rentalTypeRequiredMissing>[0];

/**
 * 유형이 빈 장기임대 행의 오류를 `fieldErrors` 모양(경로 → 메시지 배열)으로 돌려준다. 문제 없으면 `undefined`.
 * @param transferDate 그 자산의 양도일 — 카드 이동 행 예외가 양도일 2020.8.18. 이후에만 선다(C2-V1 · ⑧과 같은 인자).
 */
export function rentalTypeRequiredFieldErrors(
  houses: readonly RentalTypeRow[] | undefined,
  transferDate: string | undefined,
  pathPrefix = "houses",
): Record<string, string[]> | undefined {
  const errors: Record<string, string[]> = {};
  (houses ?? []).forEach((h, i) => {
    if (rentalTypeRequiredMissing(h, transferDate)) errors[`${pathPrefix}.${i}.rentalType`] = [RENTAL_TYPE_REQUIRED_MESSAGE];
  });
  return Object.keys(errors).length > 0 ? errors : undefined;
}
