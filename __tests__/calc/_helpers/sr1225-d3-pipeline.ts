/**
 * SR1225 묶음 D3(부수토지 · 배율 초과분 · 토지만 양도) anchor 공용 — 화면 폼 → ⑧ → ④ → ⑫ → ⑭ route → 엔진.
 * 계획서 probe(`probes/D/__probe_planD_lib.ts.txt`)의 시료 생성기를 그대로 옮겼다. 세율은 각 테스트가 `preloadTaxRates`를 fallback으로 mock한다.
 */
import { NextRequest } from "next/server";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { withIdentityHousingBuildingStdOnForm } from "../../tax-engine/_helpers/mixed-use-identity-std-form";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;
export const GN = "1168010600";
const SC = "1165010100";
export const other = (id: string, o: J = {}): J => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: SC, ...o,
});
const COMMON = { acquisitionCause: "purchase", acquisitionDate: "2014-03-15", regionCode: GN, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", noResidenceDeclared: true, surchargeReliefHouse: "" };
/** 겸용 — 주거 200 > 상가 100, 배율 초과 없음(대지 380 · 정착 150) */
export const MIX = (o: J = {}): J => ({
  ...makeDefaultAsset(1), ...COMMON, assetKind: "housing", isMixedUseHouse: true, addressJibun: "서울특별시 강남구 역삼동 1-1",
  useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000",
  residentialFloorArea: "200", nonResidentialFloorArea: "100", buildingFootprintArea: "150", mixedUseTotalLandArea: "380", mixedResidentialLandAreaOverride: "220", mixedCommercialLandAreaOverride: "160",
  mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "800000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000",
  mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000", mixedAcqLandPricePerSqm: "1000000", actualSalePrice: "2000000000", ...o,
});
export const HOUSE = (o: J = {}): J => ({
  ...makeDefaultAsset(1), ...COMMON, assetKind: "housing", fixedAcquisitionPrice: "500000000", actualSalePrice: "2000000000", addressJibun: "서울특별시 강남구 역삼동 1", standardPriceAtTransfer: "900000000", ...o,
});
export const LAND = (o: J = {}): J => ({
  ...makeDefaultAsset(2), ...COMMON, assetKind: "land", fixedAcquisitionPrice: "100000000", actualSalePrice: "100000000", addressJibun: "서울특별시 강남구 역삼동 9", acquisitionArea: "100", transferArea: "100",
  landNature: "standalone", standardPricePerSqmAtTransfer: "1000000", ...o,
});
/** 재개발 완공APT(원조합원 · 주택 출자) */
export const APT = (o: J = {}): J => ({
  ...HOUSE(), assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2005-03-01", fixedAcquisitionPrice: "", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2017-06-01",
  redevOriginalAssetType: "housing", redevSettlementDirection: "pay", redevSettlementAmount: "100000000", redevRightsValue: "900000000", redevIsSuccessorMember: "no", redevActualAcquisitionPrice: "400000000",
  redevNewHouseCompletionDate: "2020-06-01", ...o,
});
export function mk(o: { asset?: J; assets?: J[]; n?: number; houses?: J[]; form?: J; td?: string } = {}): TransferFormData {
  const houses = o.houses ?? Array.from({ length: o.n ?? 1 }, (_, i) => other(`h${i + 1}`));
  const assets = o.assets ?? [o.asset ?? HOUSE()];
  const f = {
    ...createDefaultTransferFormData(), transferDate: o.td ?? "2026-06-10", filingDate: "",
    contractTotalPrice: String(assets.reduce((s: number, a: J) => s + Number(a.actualSalePrice || 0), 0)),
    isOneHousehold: true, isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true,
    householdHousingCount: String(houses.length + 1), houses, presaleRights: [], householdNoOtherHousesConfirmed: houses.length === 0, householdNoPresaleRightsConfirmed: true,
    bundledSaleMode: "actual", ...(o.form ?? {}), assets,
  } as unknown as TransferFormData;
  return withIdentityHousingBuildingStdOnForm(f);
}
/** ⑧ 단계 0~3 오류 — `단계:칸:문구` */
export const issues = (f: TransferFormData): string[] =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i: J) => `${s}:${i.field}:${String(i.message)}`));
export async function run(f: TransferFormData, patch: (b: J) => void = () => {}): Promise<J> {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as J;
  patch(body);
  return post(body);
}
export async function post(body: J): Promise<J> {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as J;
  if (res.status !== 200) return { status: res.status, err: JSON.stringify(json), body };
  return { status: 200, body, r: json.data.result ?? json.data.aggregated ?? json.data, data: json.data };
}
/** 모드와 무관한 산출세액 */
export const taxOf = (x: J): number | undefined => x.data?.aggregated?.calculatedTax ?? x.r?.total?.transferTax ?? x.r?.calculatedTax;
