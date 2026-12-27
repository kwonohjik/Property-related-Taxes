/**
 * ⑧ — 명부의 「장기임대 등록주택」 행 수가 §155⑳ 카드의 임대주택 호 수보다 많으면 막는다(리뷰 N-07 · 결정 Q-8).
 *
 * ⑳ 세대 구성은 표시된 행을 **전부** 「그 밖의 주택」에서 빼므로, 카드가 요건을 판정하지 않은 주택까지 주택 수에서 빠졌다.
 * 양도 주택 행과 양도일 현재 보유하지 않는 행은 세지 않는다. 행 수가 호 수 이하면(같은 주택을 양쪽에 적은 입력) 그대로 둔다.
 */
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rosterRentalRows } from "@/lib/tax-engine/one-house/roster-rental-rows";
import { canDeclareRentalHousingException } from "./rental-housing-exception-scope";
import { housesOwnedAtTransfer } from "./household-house-count";

export function rentalRosterCountIssue(
  form: Pick<TransferFormData, "houses" | "transferDate" | "isOneHousehold">,
  asset: AssetForm | undefined,
): { rowIndex: number; message: string } | null {
  const rh = asset?.rentalHousingException;
  if (!asset || !rh?.applyException || form.isOneHousehold === false) return null;
  if (!canDeclareRentalHousingException(asset.assetKind, 0)) return null;
  const houses = form.houses ?? [];
  const rows = rosterRentalRows({ houses: housesOwnedAtTransfer(houses, form.transferDate, asset.assetKind) });
  const units = rh.rentalUnits?.length ?? 0;
  if (rows.length <= units) return null;
  return {
    rowIndex: houses.findIndex((h) => h.id === rows[units].id),
    message:
      `보유 주택 목록에서 「장기임대 등록주택」으로 표시한 주택이 ${rows.length}채인데 장기임대주택 특례 카드의 임대주택은 ${units}호입니다 — ` +
      `요건을 판정하지 않은 주택은 주택 수에서 뺄 수 없습니다. 판정 메뉴의 카드에 임대주택을 추가하거나, 특례 대상이 아닌 행의 「장기임대」 표시를 끄세요.`,
  };
}
