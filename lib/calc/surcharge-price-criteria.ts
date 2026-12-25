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
import type { PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { presaleRightCountReason } from "@/lib/tax-engine/multi-house-surcharge-count";
import { presaleRightRegionCriteria } from "@/lib/tax-engine/multi-house-surcharge-count";
import { HOUSE_COUNT_EXCLUSION_RULES } from "@/lib/tax-engine/data/transfer-rate-seed";
import type { PresaleRight } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { toDate } from "@/lib/api/date-coerce";
import { mapPresaleRightsToEngine } from "@/lib/api/transfer-route-multi-house";
import { buildPresaleRightsPayload } from "./presale-rights-payload";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { parseAmount } from "./number-parse";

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
 * route 게이트(`surcharge-judgment-payload.ts`의 `before_2018_04_01`)와 같은 상수다 — 그 전 양도는 §104⑦ 시행 전이라 가액기준 기준시가가 결론에 쓰이지 않는다(SR1225-112).
 */
export function surchargeJudgmentDateInScope(form: Pick<OneHouseJudgmentFormData, "transferDate">): boolean {
  return !form.transferDate || form.transferDate >= MULTI_HOUSE_SURCHARGE_START_DATE;
}

/** M1 — 양도 주택의 양도 당시 기준시가가 필수인가(주택 양도 · 가액기준 · 메뉴 판정 범위 안) */
export function sellingTransferStdPriceRequired(form: OneHouseJudgmentFormData): boolean {
  return judgmentSaleIsHousing(form) && sellingHouseIsValueCriteria(form) && surchargeJudgmentDateInScope(form);
}

const PRESALE_RIGHT_COUNT_START = toDate(HOUSE_COUNT_EXCLUSION_RULES.presaleRightStartDate, "presaleRightStartDate");

/**
 * SR1225-43 — 엔진에 닿는 권리(양도일 현재 보유분)의 가액이 결론에 쓰이는가: 가액기준 지역이고, 다른 사유(2021.1.1. 전 분양권 · 공동상속 소수지분)로
 * 이미 주택 수에서 빠지지 않는다. 엔진 `presaleRightCountReason`과 같은 함수로 판정한다(가액을 비운 사본으로 — 가액 판정 앞 사유만 본다).
 * ⑧(계산기 · 다주택 중과 판정 메뉴)과 ⑫(`transfer-tax-schema-presale-right-refines.ts`)가 함께 쓴다.
 */
export function engineRightValueRequired(r: PresaleRight): boolean {
  return presaleRightRegionCriteria(r) === "VALUE" && presaleRightCountReason({ ...r, rightValue: undefined }, PRESALE_RIGHT_COUNT_START) === "counted";
}

/**
 * SR1225-43 — 폼의 권리 행에 가액이 필요한가(⑤ 필수 표시 · ⑧ 차단). 주택 양도(`isOneHouseExemptionAsset` — 판정 메뉴 `judgmentSaleIsHousing`과 같은 범위) ·
 * 양도일 2018-04-01 이후(모르면 범위 안) · ④ → ⑭가 엔진에 싣는 행 · `engineRightValueRequired`.
 * 1주택 판정 메뉴는 부르지 않는다(주택 행도 그 메뉴에서는 기준시가를 요구하지 않는다).
 */
export function presaleRightValueRequired(row: PresaleRightEntry, saleKind: string | undefined, transferDate: string | undefined): boolean {
  if (!isOneHouseExemptionAsset(saleKind) || (transferDate && transferDate < MULTI_HOUSE_SURCHARGE_START_DATE)) return false;
  const payload = buildPresaleRightsPayload(saleKind as Parameters<typeof buildPresaleRightsPayload>[0], [row]);
  const engine = mapPresaleRightsToEngine(payload as Parameters<typeof mapPresaleRightsToEngine>[0], transferDate)?.[0];
  return !!engine && engineRightValueRequired(engine);
}

/** ⑧ — 가액이 필요한데 비었거나 0원인 권리 행 */
export function presaleRightValueErrors(
  rights: readonly PresaleRightEntry[],
  saleKind: string | undefined,
  transferDate: string | undefined,
): { field: `presaleRights.${number}.rightValue`; message: string }[] {
  return rights.flatMap((r, i) =>
    presaleRightValueRequired(r, saleKind, transferDate) && !(parseAmount(r.rightValue ?? "") > 0)
      ? [
          {
            field: `presaleRights.${i}.rightValue` as const,
            message: `분양권·입주권 ${i + 1}: 가액기준 지역(군·읍·면과 그 밖의 지방)의 권리이면 가액을 입력하세요 — 3억원 이하면 주택 수에서 빠집니다(소득세법 시행령 §167의4②1호).`,
          },
        ]
      : [],
  );
}
