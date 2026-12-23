/**
 * 상속·증여 주택 환산(§164⑥·⑦)의 산식 괄호 단서(§164⑧ 준용) — ⑤ 안내·⑧ 차단의 단일 소스.
 *
 * 전기 자료를 받지 않으므로 준용 대상이면 계산하지 않는다(사용자 결정 Q-3 (a)). 엔진(`calculateInheritanceHouseValuation`)도 같은 술어로 막는다.
 * 판정값은 ④가 보내는 payload에서 읽는다 — 칸이 덜 찼으면 payload가 없어 판정하지 않는다.
 * 토지·건물 취득원인이 다른 주택(건물 몫·토지 몫만 환산)은 다루지 않는다 — 다른 쪽의 취득당시 기준시가를 받지 않아 합계를 낼 수 없다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { calculatePre1990LandValuation } from "@/lib/tax-engine/pre-1990-land-valuation";
import type { InheritanceHouseValuationInput } from "@/lib/tax-engine/inheritance-house-valuation";
import { safeMultiply } from "@/lib/tax-engine/tax-utils";
import { needsSec164_8 } from "@/lib/tax-engine/sec164-7-proviso";
import { sec164_8UnsupportedMessage } from "@/lib/tax-engine/sec164-7-proviso";
import { isApartSec163_9Asset } from "./apart-nts-price";
import { buildInheritedAcquisitionPayload } from "./transfer-tax-api-inheritance";
import { buildInheritedHouseValuationPayload } from "./transfer-tax-api-inheritance";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

type Payload = Omit<InheritanceHouseValuationInput, "inheritanceDate" | "transferDate" | "firstDisclosureDate"> & {
  inheritanceDate: string;
  firstDisclosureDate: string;
};

/** 토지 기준시가 — 엔진(`calculateInheritanceHouseValuation`)과 같은 식이어야 1원 차이로 한쪽만 막지 않는다. */
const landStd = (pricePerSqm: number, area: number): number => Math.floor(safeMultiply(pricePerSqm, area));

/** 취득당시 ㎡당 토지 단가 — 1990.8.30. 전은 등급 환산(엔진 `resolveLandPriceAtInheritance`와 같다). 계산할 수 없으면 0. */
function landPriceAtAcq(v: Payload, acquisitionDate: Date, transferDate: Date): number {
  if (v.landPricePerSqmAtInheritance) return v.landPricePerSqmAtInheritance;
  if (!v.pre1990) return 0;
  try {
    return calculatePre1990LandValuation({
      acquisitionDate,
      transferDate,
      areaSqm: v.landArea,
      pricePerSqm_1990: v.pre1990.pricePerSqm_1990,
      pricePerSqm_atTransfer: v.landPricePerSqmAtTransfer,
      grade_1990_0830: v.pre1990.grade_1990_0830,
      gradePrev_1990_0830: v.pre1990.gradePrev_1990_0830,
      gradeAtAcquisition: v.pre1990.gradeAtAcquisition,
    }).pricePerSqmAtAcquisition;
  } catch {
    return 0;
  }
}

/** 준용 대상이면 안내 문구, 아니면 null (⑤·⑧ 공용). 날짜를 고쳐 치는 도중에도 부르므로 던지지 않는다. */
export function inheritedHouseProvisoMessage(asset: AssetForm, transferDate: string): string | null {
  const v = buildInheritedHouseValuationPayload(asset, transferDate).inheritedHouseValuation as Payload | undefined;
  // 직접 입력한 가액이 있으면 엔진이 환산하지 않는다.
  if (!v || v.housePriceAtInheritanceOverride) return null;
  // 상속·증여 취득가액 판정을 싣지 않는 자산(기준시가로 계산하는 부담부증여 등)은 엔진이 이 환산을 읽지 않는다 — 남은 값으로 막지 않는다.
  if (!buildInheritedAcquisitionPayload(asset, 1, false).inheritedAcquisition) return null;
  const isApart = isApartSec163_9Asset(asset);
  const acquisitionDate = toOptionalDate(v.inheritanceDate);
  const firstDisclosureDate = toOptionalDate(isApart ? asset.inhApartFirstPriceDate : v.firstDisclosureDate);
  if (!acquisitionDate || !firstDisclosureDate) return null;
  const blocked = needsSec164_8({
    sumAtAcq:
      landStd(landPriceAtAcq(v, acquisitionDate, toOptionalDate(transferDate) ?? firstDisclosureDate), v.landArea) +
      (v.buildingStdPriceAtInheritance ?? 0),
    sumAtFirst: landStd(v.landPricePerSqmAtFirstDisclosure, v.landArea) + (v.buildingStdPriceAtFirstDisclosure ?? 0),
    landArea: v.landArea,
    acquisitionDate,
    firstDisclosureDate,
  });
  if (!blocked) return null;
  const clause = isApart && asset.inhApartFirstPriceAgency === "nts" ? "§164⑥" : "§164⑦";
  return `${sec164_8UnsupportedMessage(clause)}. 아래 「시점 주택가격 직접 입력」을 켜고 준용해 산정한 가액을 입력하세요.`;
}
