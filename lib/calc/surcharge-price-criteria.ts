/**
 * 다주택 중과 판정 메뉴 — 「소득세법 시행령」 §167의3①1호 가액기준(양도 당시 기준시가 3억 이하 불산입) 입력이
 * 판정을 가르는 범위. ⑤ 칸 노출·필수 표시와 ⑧ 차단이 **같은 술어**를 쓴다(계획서 §5.3 M1 · §5.9).
 *
 * 지역/가액 기준은 엔진(`resolveLowPriceLocalHouse`)과 같은 순서로 정한다: 법정동코드가 있으면 그 분류, 없으면
 * ④가 싣는 `region`(양도 주택은 `deriveHouseRegionFromCode` — 코드 없으면 지역기준).
 *
 * 🔴 기준시가를 비우면 ④가 0을 싣고, 엔진은 0을 미입력으로 보아 산입하며, 중과가 남는 경로에서만 판정 불가 경고를 낸다
 *    (9104b9e · `multi-house-surcharge.ts` `if (!isExcluded)`) — 결과 표가 모든 행을 그리므로 메뉴는 값을 받는다. (MHS2612-MS-61)
 */
import { classifyRegionCriteriaByCode } from "@/lib/tax-engine/multi-house-surcharge-count";
import { judgmentSaleIsHousing, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { MULTI_HOUSE_SURCHARGE_START_DATE } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

/** 명부 행이 가액기준인가 — `buildOtherHousesPayload`가 싣는 `regionCode`(10자리만)·`region`과 같은 입력으로 판정 */
export function houseRowIsValueCriteria(h: Pick<HouseEntry, "regionCode" | "region">): boolean {
  if (h.regionCode?.length === 10) return classifyRegionCriteriaByCode(h.regionCode) === "VALUE";
  return h.region !== "capital";
}

/** 양도 주택이 가액기준인가 — 코드가 없으면 지역기준(`deriveHouseRegionFromCode`) */
export function sellingHouseIsValueCriteria(form: Pick<OneHouseJudgmentFormData, "assets">): boolean {
  const code = form.assets?.[0]?.regionCode;
  return !!code && classifyRegionCriteriaByCode(code) === "VALUE";
}

/**
 * MHS2612-MS-60 — 양도일이 메뉴 판정 범위(2018-04-01 이후)인가. 양도일을 모르면 범위 안으로 본다.
 * route 게이트(`surcharge-judgment-payload.ts`의 `before_2018_04_01`)와 같은 상수다 — 그 전 양도는 중과가 없어 가액기준 기준시가가 결론에 쓰이지 않는다.
 */
export function surchargeJudgmentDateInScope(form: Pick<OneHouseJudgmentFormData, "transferDate">): boolean {
  return !form.transferDate || form.transferDate >= MULTI_HOUSE_SURCHARGE_START_DATE;
}

/** M1 — 양도 주택의 양도 당시 기준시가가 필수인가(주택 양도 · 가액기준 · 메뉴 판정 범위 안) */
export function sellingTransferStdPriceRequired(form: OneHouseJudgmentFormData): boolean {
  return judgmentSaleIsHousing(form) && sellingHouseIsValueCriteria(form) && surchargeJudgmentDateInScope(form);
}
