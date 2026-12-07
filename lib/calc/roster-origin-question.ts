/**
 * MHS2612-MS-16 — 명부 행의 ⑤ 경위 질문 개방 술어(leaf). `new-house-origin-scope`(⑧ 규칙)에 두면
 * declared-new-house-origin → new-house-origin-scope → body-blocks/judgment-new-house → declared-new-house-origin 순환이 생겨 따로 둔다.
 */
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { newHouseOriginQuestionVisible } from "./new-house-origin-scope";
import { sellingHousePreviousDateOverride } from "@/lib/calc/selling-house-origin-scope";
import { primaryAcquisitionDateOf } from "@/lib/calc/transfer-tax-api-carryover";
import { deriveCalcTemporaryTwoHouse } from "@/lib/calc/transfer-tax-api-body-blocks";
import { judgmentNewHouseOriginRowIds } from "@/lib/calc/one-house-judgment-new-house";

/**
 * MHS2612-MS-16 — 명부 행의 ⑤ 경위 질문이 열려 있는가 (판정 메뉴 `judgmentNewHouseOriginRowIds` / 계산기 `deriveCalcTemporaryTwoHouse` 갈래).
 * ⑤ `HousesListSection`(편집 창 `newHouseOriginEnabled`)과 ④ `buildOtherHousesPayload`(원조합원 echo)가 **같은 술어**를 부른다 —
 * 질문이 닫힌 행에 남은 stale 경위·날짜는 ④가 싣지 않아 표 ⑤의 12의2·12호 기산을 움직이지 못한다(3중 패턴).
 * 양도 주택이 기존주택의 연장이면 후보 선후도 헐기 전 주택 취득일 기준이다(④와 같은 leaf).
 */
export function rosterOriginQuestionOpen(
  form: TransferFormData | OneHouseJudgmentFormData,
  house: Pick<HouseEntry, "acquisitionDate"> & Partial<Pick<HouseEntry, "id">>,
  judgmentMenu: boolean,
): boolean {
  const primary = form.assets?.[0];
  const calcForm = form as TransferFormData;
  return newHouseOriginQuestionVisible(
    primary?.assetKind,
    sellingHousePreviousDateOverride(primary, form.houses?.length) ?? primaryAcquisitionDateOf(primary),
    house,
    // ⑧이 필수로 요구하는 행(도출된 신규 주택)은 항상 연다 — 판정 메뉴는 양론 반대 입장 짝의 신규 주택 행도 요구한다(D-79 안 A).
    judgmentMenu
      ? judgmentNewHouseOriginRowIds(form as unknown as OneHouseJudgmentFormData).find((id) => id === house.id)
      : deriveCalcTemporaryTwoHouse(calcForm, primary)?.newHouseRowId,
  );
}
