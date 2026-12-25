/**
 * 겸용주택 × 다주택 중과 시료(SR1225 D1 anchor 공용) — 화면 폼 → ④ `buildTransferTaxRequestBody` → ⑫⑭ transfer route → 엔진.
 *
 * 기본 시료: 강남 주거 200㎡ · 상가 100㎡(배율 초과 없음), 2014-03-15 5억 취득 → 20억 양도. 호출하는 테스트가 세율(`preloadTaxRates`)을 mock한다.
 */
import { NextRequest } from "next/server";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { withIdentityHousingBuildingStdOnForm } from "../../tax-engine/_helpers/mixed-use-identity-std-form";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

const COMMON = {
  acquisitionCause: "purchase", acquisitionDate: "2014-03-15", regionCode: "1168010600", residenceInputMode: "direct", residencePeriods: [],
  residencePeriodMonthsAsset: "0", surchargeReliefHouse: "",
};

/** 명부 일반 행 — 서초 · 2016-03-01 취득 */
export const other = (id: string, o: J = {}): J => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: "1165010100", ...o,
});

export const MIX = (o: J = {}): J => ({
  ...makeDefaultAsset(1), ...COMMON, assetKind: "housing", isMixedUseHouse: true, addressJibun: "서울특별시 강남구 역삼동 1-1",
  useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", actualSalePrice: "2000000000",
  residentialFloorArea: "200", nonResidentialFloorArea: "100", buildingFootprintArea: "150", mixedUseTotalLandArea: "380",
  mixedResidentialLandAreaOverride: "220", mixedCommercialLandAreaOverride: "160", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
  mixedTransferHousingPrice: "800000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000",
  mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000", mixedAcqLandPricePerSqm: "1000000", ...o,
});

export const HOUSE = (o: J = {}): J => ({
  ...makeDefaultAsset(1), ...COMMON, assetKind: "housing", fixedAcquisitionPrice: "500000000", actualSalePrice: "2000000000",
  addressJibun: "서울특별시 강남구 역삼동 1", standardPriceAtTransfer: "900000000", ...o,
});

/** 차익 0원 토지 — 겸용주택을 「함께 양도」 경로에 태우는 짝 */
export const LAND = (o: J = {}): J => ({
  ...makeDefaultAsset(2), ...COMMON, assetKind: "land", fixedAcquisitionPrice: "100000000", actualSalePrice: "100000000",
  addressJibun: "서울특별시 강남구 역삼동 9", acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPricePerSqmAtTransfer: "1000000", ...o,
});

/** 겸용 부담부증여 — 시가 20억 · 채무 8억 · 실가 취득 5억 */
export const MIX_BG = (o: J = {}): J =>
  MIX({
    transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "2000000000",
    bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "500000000", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "800000000",
    bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated", ...o,
  });

/** 지분 60/40 두 카드로 나눈 같은 물건 — `contractTotalPrice`는 물건 전체 양도가액 하나를 넘긴다 */
export const shares = (a: J): J[] => [
  { ...a, ownershipNumerator: "60", ownershipDenominator: "100" },
  { ...a, ownershipNumerator: "40", ownershipDenominator: "100", assetId: "asset-2b" },
];

export interface MixedFormArgs {
  assets?: J[];
  /** 다른 주택 수 — `houses`를 주면 무시한다 */
  n?: number;
  houses?: J[];
  form?: J;
  transferDate?: string;
}

export function mkForm(o: MixedFormArgs = {}): TransferFormData {
  const houses = o.houses ?? Array.from({ length: o.n ?? 1 }, (_, i) => other(`h${i + 1}`));
  const assets = o.assets ?? [MIX()];
  return withIdentityHousingBuildingStdOnForm({
    ...createDefaultTransferFormData(), transferDate: o.transferDate ?? "2026-06-10", filingDate: "",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice || 0), 0)),
    isOneHousehold: true, isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true,
    householdHousingCount: String(houses.length + 1), houses, presaleRights: [], householdNoOtherHousesConfirmed: houses.length === 0,
    householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...(o.form ?? {}), assets,
  } as unknown as TransferFormData);
}

/** ⑧ — 1~4단계 차단 항목의 필드 이름 */
export const blockedFields = (f: TransferFormData): string[] =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.field ?? i.message));

export interface MixedRun {
  body: J;
  /** 단건이면 `result`, 함께 양도면 `aggregated` */
  result: J;
  /** 산출세액(국세) */
  tax: number;
  localTax: number;
  /** 결과 경고(함께 양도는 합산 경고) */
  warnings: string[];
  cards: J[];
}

/** ④ → ⑫⑭ → 엔진. 계산이 200이 아니면 실패한다. `patch`는 화면이 보내지 않는 값을 API 본문에 직접 넣을 때만 쓴다. */
export async function run(f: TransferFormData, patch: (body: J) => void = () => {}): Promise<MixedRun> {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as J;
  patch(body);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as J;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const aggregated = json.data.aggregated;
  const result = json.data.result ?? aggregated;
  const isMixed = result.total !== undefined && result.housingPart !== undefined;
  return {
    body, result,
    tax: isMixed ? result.total.transferTax : result.calculatedTax,
    localTax: isMixed ? result.total.localTax : result.localIncomeTax,
    warnings: result.warnings ?? [],
    cards: aggregated?.properties ?? [],
  };
}

export const count = (warnings: string[], text: string): number => warnings.filter((w) => w.includes(text)).length;
