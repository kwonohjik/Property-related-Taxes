/**
 * ⑫ SR1225-43 · SR1225-102 — 가액기준 지역 조합원입주권·분양권의 가액(소득세법 시행령 §167의4②1호 · §167의11②1호).
 *
 * 비우거나 0원을 보내면 엔진은 그 권리를 「모름」으로 읽어 주택 수에 넣는다 — 화면 ⑧(계산기 · 다주택 중과 판정 메뉴)과 같은 술어
 * (`engineRightValueRequired`)로 400을 낸다. 1주택 판정 메뉴 route는 묻지 않는다(그 메뉴 ⑧도 묻지 않는다) — 그래서 공용 `propertySchema`가 아니라
 * 계산기 단건 route · 다건 항목 · 다주택 중과 판정 메뉴 route에서만 건다.
 */
import { z } from "zod";
import { engineRightValueRequired } from "@/lib/calc/surcharge-price-criteria";
import { mapPresaleRightsToEngine } from "./transfer-route-multi-house";
import { MULTI_HOUSE_SURCHARGE_START_DATE } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";

type RightRows = Parameters<typeof mapPresaleRightsToEngine>[0];

/** 주택 양도(주택 · 겸용주택 · 재개발 완공 주택) — 조합원입주권·분양권 양도는 권리 수가 세율을 바꾸지 않는다 */
const HOUSING_SALE = new Set(["housing", "mixed-use-house", "redevelopment_apt"]);

export function refinePresaleRightValues(
  data: { propertyType?: string; transferDate?: string; presaleRights?: RightRows },
  ctx: z.RefinementCtx,
): void {
  if (!data.propertyType || !HOUSING_SALE.has(data.propertyType)) return;
  if (data.transferDate && data.transferDate < MULTI_HOUSE_SURCHARGE_START_DATE) return;
  (data.presaleRights ?? []).forEach((row, i) => {
    const engine = mapPresaleRightsToEngine([row], data.transferDate)?.[0];
    if (!engine || !engineRightValueRequired(engine) || (row.rightValue ?? 0) > 0) return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["presaleRights", i, "rightValue"],
      message: "가액기준 지역(군·읍·면과 그 밖의 지방)의 조합원입주권·분양권은 1원 이상의 가액이 필요합니다 (소득세법 시행령 §167의4②1호 · §167의11②1호)",
    });
  });
}
