/**
 * 「장기임대주택(「소득세법 시행령」 §155⑳) 카드만 적은 세대」 시료 — SR1225-10 · SR1225-09 anchor 공용.
 *
 * 화면 폼 → ⑧ `collectStepIssues` → ④ `buildTransferTaxRequestBody` → ⑫⑭ transfer route. 호출하는 테스트가 세율·rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { withIdentityHousingBuildingStdOnForm } from "../../tax-engine/_helpers/mixed-use-identity-std-form";

export type Obj = Record<string, unknown>;

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";

/** ⑳ 카드 임대 호 — 서초 · 2021-11-01 등록 장기일반. 2018.9.13. 이후 취득이라 §167의3①2호에는 들지 않는다(`isExcluded918Rule`). */
const unit = (id: string, over: Obj = {}): Obj => ({
  ...makeDefaultRentalUnit(), unitId: id, regionCode: SEOCHO,
  businessRegistrationDate: "2021-11-01", rentalRegistrationDate: "2021-11-01", rentalRegisteredDate: "2021-11-01",
  rentalCategory: "long_general", isApartment: false, standardPriceAtRentalStart: "250000000",
  rentalInputMode: "direct", rentalMonths: "54", requirementsConfirmed: true, isExcluded918Rule: true, ...over,
});

/** 카드 n호 — 자산에 펼쳐 넣는다. `exception`은 카드 머리(시나리오 등) 덮어쓰기. */
export const card = (n = 1, unitOver: Obj = {}, exception: Obj = {}): Obj => ({
  rentalHousingException: {
    ...makeDefaultAsset(1).rentalHousingException, applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
    rentalUnits: Array.from({ length: n }, (_, i) => unit(`u${i}`, unitOver)), ...exception,
  },
});

/** 명부 일반 행 — 서초 · 2016-03-01 취득 */
export const row = (id: string, over: Obj = {}): Obj => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: SEOCHO, ...over,
});

const HOUSE: Obj = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", regionCode: GANGNAM, addressJibun: "서울특별시 강남구 역삼동 1",
  residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", fixedAcquisitionPrice: "500000000", standardPriceAtTransfer: "900000000",
};

export interface FormArgs {
  asset?: Obj;
  /** 주면 `asset` 대신 자산 목록 전체를 쓴다 */
  assets?: Obj[];
  houses?: Obj[];
  form?: Obj;
  transferDate?: string;
  price?: string;
}

/** 강남 주택(2015-01-01 취득 · 5억 → 15억 · 거주 0개월) 1세대 — 2026-07-01 양도 */
export function mkForm(o: FormArgs = {}): TransferFormData {
  const price = o.price ?? "1500000000";
  const houses = o.houses ?? [];
  return {
    ...createDefaultTransferFormData(), transferDate: o.transferDate ?? "2026-07-01", filingDate: "", contractTotalPrice: price, isOneHousehold: true,
    householdHousingCount: String(houses.length + 1), isRegulatedArea: true, isRegulatedAreaTouched: true,
    wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true, houses, presaleRights: [],
    householdNoOtherHousesConfirmed: houses.length === 0, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
    ...(o.form ?? {}),
    assets: o.assets ?? [{ ...makeDefaultAsset(1), ...HOUSE, actualSalePrice: price, ...(o.asset ?? {}) }],
  } as unknown as TransferFormData;
}

// ── 경로별 시료(20억 · 취득 5억) ───────────────────────────────────────────────
const PATH_COMMON: Obj = {
  acquisitionCause: "purchase", acquisitionDate: "2014-03-15", regionCode: "1168010600", residenceInputMode: "direct", residencePeriods: [],
  residencePeriodMonthsAsset: "0", surchargeReliefHouse: "",
};
const house = (over: Obj): Obj => ({
  ...makeDefaultAsset(1), ...PATH_COMMON, assetKind: "housing", fixedAcquisitionPrice: "500000000", actualSalePrice: "2000000000",
  addressJibun: "서울특별시 강남구 역삼동 1", standardPriceAtTransfer: "900000000", ...over,
});
const mixed = (over: Obj): Obj => ({
  ...makeDefaultAsset(1), ...PATH_COMMON, assetKind: "housing", isMixedUseHouse: true, addressJibun: "서울특별시 강남구 역삼동 1-1",
  useEstimatedAcquisition: false, fixedAcquisitionPrice: "500000000", actualSalePrice: "2000000000",
  residentialFloorArea: "200", nonResidentialFloorArea: "100", buildingFootprintArea: "150", mixedUseTotalLandArea: "380",
  mixedResidentialLandAreaOverride: "220", mixedCommercialLandAreaOverride: "160", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
  mixedTransferHousingPrice: "800000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000",
  mixedAcqHousingPrice: "400000000", mixedAcqCommercialBuildingPrice: "60000000", mixedAcqLandPricePerSqm: "1000000", ...over,
});
const BURDENED: Obj = {
  transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgDoneeSameHousehold: "no", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "2000000000",
  bgAcquisitionMethod: "actual", bgActualAcquisitionTotal: "500000000", bgLendingDepositTotal: "0", bgMortgageDebtAmount: "800000000",
};
const land = (): Obj => ({
  ...makeDefaultAsset(2), ...PATH_COMMON, assetKind: "land", fixedAcquisitionPrice: "100000000", actualSalePrice: "100000000",
  addressJibun: "서울특별시 강남구 역삼동 9", acquisitionArea: "100", transferArea: "100", landNature: "standalone", standardPricePerSqmAtTransfer: "1000000",
});

export const PATHS = {
  house: (o: Obj) => [house(o)],
  mixed: (o: Obj) => [mixed(o)],
  houseBg: (o: Obj) => [house({ ...BURDENED, ...o })],
  mixedBg: (o: Obj) => [mixed({ ...BURDENED, bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated", ...o })],
  houseLand: (o: Obj) => [house(o), land()],
  redevApt: (o: Obj) => [
    house({
      assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2005-03-01", fixedAcquisitionPrice: "",
      redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2017-06-01", redevOriginalAssetType: "housing",
      redevSettlementDirection: "pay", redevSettlementAmount: "100000000", redevRightsValue: "900000000", redevIsSuccessorMember: "no",
      redevActualAcquisitionPrice: "400000000", redevNewHouseCompletionDate: "2020-06-01", ...o,
    }),
  ],
} satisfies Record<string, (o: Obj) => Obj[]>;

export function pathForm(path: keyof typeof PATHS, assetOver: Obj, o: Omit<FormArgs, "asset" | "assets" | "price"> = {}): TransferFormData {
  const assets = PATHS[path](assetOver);
  return withIdentityHousingBuildingStdOnForm(mkForm({ ...o, assets, price: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)) }));
}

// ── 실행 ──────────────────────────────────────────────────────────────────────
/** 계산기 ⑧ — 1~4단계 차단 항목의 필드 이름 */
export const blockedFields = (f: TransferFormData): string[] =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.field ?? i.message));

export interface CardOnlyRun {
  body: { houses?: Obj[]; sellingHouseId?: string; gracePeriod?: Obj };
  /** 산출세액 — 겸용·묶음·부담부증여 응답 모양을 하나로 읽는다 */
  calculatedTax: number;
  /** 지방소득세 포함 총 납부세액 */
  totalTax: number;
  exclusions: string[];
  effectiveHouseCount: number | undefined;
  suspended: boolean;
  warnings: string[];
}

/** ④ → ⑫⑭ — 계산이 400이면 실패한다 */
export async function run(f: TransferFormData): Promise<CardOnlyRun> {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as CardOnlyRun["body"];
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data.aggregated;
  const head = r.multiHouseSurchargeDetail ?? r.multiHouseSurchargeEvaluation ?? r.multiHouseSurcharge ?? {};
  return {
    body,
    calculatedTax: r.total ? r.total.transferTax : r.calculatedTax,
    totalTax: r.total ? (r.total.totalTax ?? r.total.totalPayable) : r.totalTax,
    exclusions: ((head.exclusionReasons ?? []) as { type: string }[]).map((e) => e.type),
    effectiveHouseCount: head.effectiveHouseCount,
    suspended: (head.isSurchargeSuspended ?? r.isSurchargeSuspended) === true,
    warnings: (r.warnings ?? []) as string[],
  };
}
