/**
 * SR1225 F1(재개발 · 권리 결과, 청산금) anchor 공용 시료 — 폼 → ⑧ → ④ → ⑫ → route → 엔진(시드 세율).
 * 기본 시료: 강남 역삼(`1168010600`) · 양도가 15억 · 종전주택 2005-03-01(취득가 4억) · 인가 2017-06-01 · 권리가액 9억 · 다른 주택 기준시가 9억.
 * 세율 · rate-limit mock은 각 테스트 파일이 선언한다(`vi.mock`은 파일 단위로 끌어올려진다).
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

export type J = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const GANGNAM = "1168010600";

const otherHouses = (n: number, over: J = {}) =>
  Array.from({ length: n }, (_, i) => ({
    ...createHouseEntry(`h${i + 1}`),
    acquisitionOrigin: "general",
    acquisitionDate: "2003-03-01",
    officialPrice: "900000000",
    region: "capital",
    regionCode: GANGNAM,
    ...over,
  }));

/** @param n 다른 보유 주택 수(양도 자산이 주택이면 세대 주택 수 = n + 1) */
export const redevForm = (transferDate: string, asset: J, n: number, top: J = {}): J => ({
  ...createDefaultTransferFormData(),
  transferDate,
  contractTotalPrice: "1500000000",
  isOneHousehold: true,
  householdHousingCount: String(n + 1),
  isRegulatedArea: true,
  isRegulatedAreaTouched: true,
  wasRegulatedAtAcquisition: true,
  wasRegulatedAtAcquisitionTouched: true,
  houses: otherHouses(n),
  householdNoPresaleRightsConfirmed: true,
  householdNoOtherHousesConfirmed: n === 0,
  bundledSaleMode: "actual",
  assets: [
    {
      ...makeDefaultAsset(1), noResidenceDeclared: true,
      assetKind: "housing",
      acquisitionCause: "purchase",
      acquisitionDate: "2005-01-01",
      fixedAcquisitionPrice: "400000000",
      actualSalePrice: "1500000000",
      addressJibun: "서울특별시 강남구 역삼동 1",
      regionCode: GANGNAM,
      residenceInputMode: "direct",
      residencePeriodMonthsAsset: "0", 
      standardPriceAtTransfer: "900000000",
      surchargeReliefHouse: "",
      ...asset,
    },
  ],
  ...top,
});

/** 완공 APT — 주택을 출자한 원조합원 · 청산금 납부 1억 */
export const APT: J = {
  assetKind: "redevelopment_apt",
  redevSubject: "apt",
  acquisitionDate: "2005-03-01",
  fixedAcquisitionPrice: "",
  redevApprovalLawBasis: "urban_renovation_art_74",
  redevApprovalDate: "2017-06-01",
  redevOriginalAssetType: "housing",
  redevSettlementDirection: "pay",
  redevSettlementAmount: "100000000",
  redevRightsValue: "900000000",
  redevIsSuccessorMember: "no",
  redevActualAcquisitionPrice: "400000000",
};
/** 토지만 출자한 원조합원 */
export const LAND: J = { ...APT, redevOriginalAssetType: "land" };
/** 승계조합원 — 청산금 분기를 받지 않는다(⑧) */
export const SUCC: J = {
  ...APT,
  redevIsSuccessorMember: "yes",
  acquisitionDate: "2018-03-01",
  fixedAcquisitionPrice: "600000000",
  redevActualAcquisitionPrice: "",
  redevRightsValue: "",
  redevSettlementDirection: "",
  redevSettlementAmount: "0",
};
/** 청산금 수령 2억 — 단독신고 */
export const receiveOnly = (saleDate: string, over: J = {}): J => ({
  redevSettlementDirection: "receive",
  redevSettlementAmount: "200000000",
  redevReceiveOnlyMode: "yes",
  redevSettlementSaleDate: saleDate,
  ...over,
});
/** 청산금 수령 2억 — 신축주택과 동시신고 */
export const simultaneous = (saleDate: string, over: J = {}): J => ({
  redevSettlementDirection: "receive",
  redevSettlementAmount: "200000000",
  redevReceiveOnlyMode: "no",
  redevCompletionDate: "2020-06-01",
  redevOneHouseAtSettlementSale: "no",
  redevSettlementSaleDate: saleDate,
  ...over,
});

/** 함께 양도 — 폼의 첫 자산(양도가액 `price`)에 강남 토지 카드(2014-01-01 5천만원 취득 · 1억원 양도)를 더한다 */
export const withBundledLand = (form: J, price: number): J => {
  const first = { ...form.assets[0], assetId: "A1", actualSalePrice: String(price) };
  const land = {
    ...makeDefaultAsset(2), noResidenceDeclared: true,
    assetId: "A2",
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2014-01-01",
    fixedAcquisitionPrice: "50000000",
    actualSalePrice: "100000000",
    acquisitionArea: "100",
    transferArea: "100",
    landNature: "standalone",
    standardPricePerSqmAtTransfer: "500000",
    addressJibun: "서울특별시 강남구 역삼동 9",
    regionCode: GANGNAM,
    residenceInputMode: "direct",
    residencePeriodMonthsAsset: "0", 
  };
  return { ...form, contractTotalPrice: String(price + 100_000_000), filingDate: "2026-07-31", assets: [first, land] };
};

/** ⑧ 전 단계 이슈 문장 */
export const issuesOf = (form: J): string[] => [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, form).map((i: J) => String(i.message)));

export const postTransferBody = async (body: J): Promise<{ status: number; json: J }> => {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  return { status: res.status, json: await res.json() };
};

/** 폼 → ④ → route. 묶음이면 `result`가 합산 결과다. */
export async function runRedevForm(form: J, mutBody?: (b: J) => void) {
  const body = buildTransferTaxRequestBody(form) as J;
  mutBody?.(body);
  const { status, json } = await postTransferBody(body);
  const result: J = json.data?.result ?? json.data?.aggregated ?? {};
  return { issues: issuesOf(form), body, status, json, result, warnings: (result.warnings ?? []) as string[] };
}
