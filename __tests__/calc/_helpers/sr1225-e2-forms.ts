/**
 * SR1225 묶음 E2(완화 신고 시기 · 지방소득세 · 정정) anchor 공용 폼 — 계획서 E §1 「기준 시료」.
 *
 * 강남구 주택 A(매매 취득, 실거래가, 필요경비 0, 거주 0), 양도 당시 조정대상지역, 1세대. 양도가 10억 · 취득가 5억(차익 5억).
 * 다른 보유 주택은 명부 행으로 넣는다(행마다 일반 취득 경위를 적어 ⑧이 막지 않게 한다). 세율은 DB 없이 쓰는 표(`loadFallbackTransferRates`)다.
 * 쓰는 쪽은 `vi.mock("@/lib/db/tax-rates")` · `vi.mock("@/lib/api/rate-limit")`을 직접 건다.
 */
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;
export const GANGNAM = "1168010100";

/** 명부의 다른 보유 주택(강남구 아파트, 일반 취득) */
export const row = (id: string, acq: string, over: Partial<HouseEntry> = {}): HouseEntry => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", region: "capital", regionCode: GANGNAM, acquisitionDate: acq, officialPrice: "900000000",
  isApartment: true, addressJibun: `서울특별시 강남구 역삼동 ${id}`, ...over,
}) as HouseEntry;

/** 다른 주택 C(2015-01-01) · D(2016-01-01) */
export const C = () => row("C", "2015-01-01");
export const D = () => row("D", "2016-01-01");

/** 주택 한 건 단건 폼 — `over`는 폼 최상위, `asset`은 자산 카드에 덮어쓴다. */
export function houseForm(acq: string, td: string, houses: HouseEntry[], over: J = {}, asset: J = {}, sale = "1000000000", cost = "500000000"): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: td, isOneHousehold: true, contractTotalPrice: sale, householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: houses.length === 0,
    residencePeriodMonths: "0", houses, householdHousingCount: String(houses.length + 1), isRegulatedArea: true, wasRegulatedAtAcquisition: false, ...over,
  });
  Object.assign(f.assets[0], {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: acq, actualSalePrice: sale, fixedAcquisitionPrice: cost, addressJibun: "서울특별시 강남구 역삼동 A",
    regionCode: GANGNAM, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", ...asset,
  });
  return f;
}

/** 화면 ⑧이 막는 항목(단계 0~6) — anchor 시료가 화면에서 계산까지 가는지 본다. */
export const stepIssues = (f: TransferFormData): string[] =>
  [0, 1, 2, 3, 4, 5, 6].flatMap((s) => collectStepIssues(s, f)).map((i) => `${i.field}:${i.message.slice(0, 80)}`);
