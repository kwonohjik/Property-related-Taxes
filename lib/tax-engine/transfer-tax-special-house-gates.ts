/**
 * 1세대1주택 **§155⑥⑦⑧ 특수주택의 사실 요건** — 탈락한 지점을 코드로 낸다(2026-11 리뷰 I-03).
 *
 * 정본 술어(`transfer-tax-exemption-special-houses.ts`의 `qualifies*`)는 「탈락 0건」으로 성립을 내고, 불성립 사유
 * (`one-house/unmet-exceptions.ts`)는 **같은 목록**을 문장으로 옮긴다. 요건을 더하면 여기 한 곳만 고친다.
 *
 * 여기 없는 것: 주택 수 게이트(`twoHouseSpecialCountHolds`·겹침 D3) · 3년/5년 기한(호출부·`pending`) · §154① 보유·거주.
 */

import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { passesHouseholdGate } from "./transfer-inheritance-exclusion";
import { declaredRowAlreadyExcluded } from "./declared-row-excluded";
import { checkReturnToFarmFacts } from "./one-house/rural-return-to-farm-facts";
import type { TransferTaxInput } from "./types/transfer.types";

// §155⑦1호·2호 — 거주 요건 연수.
export const RURAL_HOUSE_RESIDENCE_YEARS = 5;
// §155⑩3호 — 귀농주택 대지면적 상한(㎡).
export const RURAL_RETURN_TO_FARM_MAX_LAND_SQM = 660;

export type RuralHouseFailure =
  | { code: "already_excluded" }
  | { code: "not_outside_capital_eupmyeon" }
  | { code: "decedent_residence" }
  | { code: "household_gate" }
  | { code: "owner_residence" }
  | { code: "returned_to_exit_house" }
  | { code: "high_price" }
  | { code: "land_area_missing" }
  | { code: "land_area_over" }
  | { code: "not_whole_household" }
  /** ⑩4호·⑪·귀농 전 취득 — 확정 불충족과 「모름」 문장은 `checkReturnToFarmFacts`가 만든다 */
  | { code: "farm_fact"; message: string }
  | { code: "acquisition_date_missing" };

export function ruralHouseFactFailures(
  input: Pick<TransferTaxInput, "transferDate" | "knownHouseExclusionHouseIds">,
  r: NonNullable<TransferTaxInput["ruralHouse"]>,
): RuralHouseFailure[] {
  const out: RuralHouseFailure[] = [];
  if (declaredRowAlreadyExcluded(input, r.houseId)) out.push({ code: "already_excluded" });
  // 소재: 수도권 밖의 읍(도시지역 제외)·면 — 유형 불문 공통 요건.
  if (!r.isOutsideCapitalEupMyeon) out.push({ code: "not_outside_capital_eupmyeon" });

  switch (r.kind) {
    case "inherited":
      // 1호: 피상속인이 취득 후 5년 이상 거주 + §155② 단서(동일세대 상속 배제 — 동거봉양 합가 전 보유분 예외, D7)
      if ((r.decedentResidenceYears ?? 0) < RURAL_HOUSE_RESIDENCE_YEARS) out.push({ code: "decedent_residence" });
      if (!passesHouseholdGate(r)) out.push({ code: "household_gate" });
      break;
    case "farm_exit":
      // 2호: 이농인이 취득일 후 5년 이상 거주. 이농했다가 그 주택으로 다시 귀농했으면 적용하지 않는다(부동산납세과-67).
      if ((r.ownerResidenceYears ?? 0) < RURAL_HOUSE_RESIDENCE_YEARS) out.push({ code: "owner_residence" });
      if (r.returnedToFarmExitHouse === true) out.push({ code: "returned_to_exit_house" });
      break;
    case "return_to_farm":
      // 3호 + ⑩ 요건 (⑦ 단서 5년 기한은 호출부 몫)
      // 당초 5년 이상 거주한 이농주택으로 귀농하면 영농 목적으로 취득한 귀농주택이 아니다(재산세과-1504 · 부동산납세과-67).
      if (r.returnedToFarmExitHouse === true) out.push({ code: "returned_to_exit_house" });
      if (r.isHighPriceAtAcquisition === true) out.push({ code: "high_price" }); // ⑩2호
      // ⑩3호 — 미입력은 「모름」이라 탈락이다.
      if (r.landAreaSqm === undefined) out.push({ code: "land_area_missing" });
      else if (r.landAreaSqm > RURAL_RETURN_TO_FARM_MAX_LAND_SQM) out.push({ code: "land_area_over" });
      if (r.wholeHouseholdMoved !== true) out.push({ code: "not_whole_household" }); // ⑩5호
      {
        // ⑩4호(영농·영어 목적) · ⑪(귀농 후 최초 1개) · 귀농 전 취득 일반주택 — 키가 없거나 「모름」이면 불성립(결정 #44)
        const farm = checkReturnToFarmFacts(r, input.transferDate);
        for (const message of [...farm.failed, ...farm.unconfirmed]) out.push({ code: "farm_fact", message });
      }
      if (!r.acquisitionDate) out.push({ code: "acquisition_date_missing" }); // ⑦ 단서 판정 불가
      break;
  }
  return out;
}

export type UnavoidableHouseFailure =
  | { code: "already_excluded" }
  | { code: "in_capital" }
  | { code: "location_unknown" }
  | { code: "resolution_unknown" };

export function unavoidableHouseFactFailures(
  input: Pick<TransferTaxInput, "knownHouseExclusionHouseIds">,
  u: NonNullable<TransferTaxInput["unavoidableOutsideCapitalHouse"]>,
): UnavoidableHouseFailure[] {
  const out: UnavoidableHouseFailure[] = [];
  if (declaredRowAlreadyExcluded(input, u.houseId)) out.push({ code: "already_excluded" });
  // 「수도권 밖에 소재하는 주택」 — 소재를 모르면(코드 없음) 불성립이다.
  const inCapital = isCapitalAreaByRegionCode(u.regionCode);
  if (inCapital === true) out.push({ code: "in_capital" });
  else if (inCapital !== false) out.push({ code: "location_unknown" });
  // 해소일 또는 「양도일 현재 미해소」 택일(#31 · 2026-10-04 원칙) — 둘 다 없으면 「모름」이라 혜택 불성립이다(⑧·⑫가 차단하고
  //   엔진은 직접 호출 방어로 불성립). 종전에는 빈 값을 「미해소」로 읽어 3년 기한 없이 특례를 줬다(계획서 W-1).
  //   🔶 해소 전 양도에 특례를 적용하는 독법(「미해소」 선택)은 사전-2024-법규재산-0319가 질의 전제로 받친다.
  if (!u.resolvedDate && u.unresolvedAtTransfer !== true) out.push({ code: "resolution_unknown" });
  return out;
}

export function culturalHeritageFactFailures(
  input: Pick<TransferTaxInput, "culturalHeritageHouseId" | "knownHouseExclusionHouseIds">,
): { code: "already_excluded" }[] {
  return declaredRowAlreadyExcluded(input, input.culturalHeritageHouseId) ? [{ code: "already_excluded" }] : [];
}
