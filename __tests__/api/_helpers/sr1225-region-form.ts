/**
 * 「지역 데이터·지구 고지」 시료 — SR1225-07 · 47 · 48 · 107 · 111 · 143 anchor 공용.
 *
 * 화면 폼 → ⑧ `collectStepIssues` → ④ `buildTransferTaxRequestBody` → ⑫⑭ transfer route. 호출하는 테스트가 세율·rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

export type Obj = Record<string, unknown>;

/** 명부 일반 행 — 서초구 · 2016-03-01 취득 · 공시 9억 */
export const otherHouse = (id: string, over: Obj = {}): Obj => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000",
  region: "capital", regionCode: "1165010100", ...over,
});

/** 양도 주택 — 2014-03-15 매매 취득 3억 → 8억 · 거주 0개월 */
const sellingHouse = (over: Obj): Obj => ({
  ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-03-15",
  residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", surchargeReliefHouse: "",
  fixedAcquisitionPrice: "300000000", actualSalePrice: "800000000", addressJibun: "", standardPriceAtTransfer: "500000000", ...over,
});

export function regionForm(o: { asset: Obj; houses?: Obj[]; transferDate: string; exclusion?: Obj }): TransferFormData {
  const houses = o.houses ?? [otherHouse("h1")];
  const asset = sellingHouse(o.asset);
  const base = createDefaultTransferFormData();
  return {
    ...base, transferDate: o.transferDate, filingDate: "", contractTotalPrice: String(asset.actualSalePrice), isOneHousehold: true,
    isRegulatedArea: false, isRegulatedAreaTouched: false, wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: false,
    householdHousingCount: String(houses.length + 1), houses, presaleRights: [],
    householdNoOtherHousesConfirmed: houses.length === 0, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
    sellingHouseExclusion: { ...base.sellingHouseExclusion, ...(o.exclusion ?? {}) }, assets: [asset],
  } as unknown as TransferFormData;
}

export interface RegionRun {
  body: { houses?: Obj[] };
  totalTax: number;
  isExempt: boolean;
  longTermHoldingDeduction: number;
  effectiveHouseCount: number | undefined;
  exclusions: string[];
  excludedHouses: string[];
  /** 결과 경고 + 중과 상세 경고(중복 제거) */
  notices: string[];
}

/** ⑧ 오류 0건 확인 → ④ → ⑫⑭ — ⑧이 막거나 계산이 400이면 실패한다 */
export async function runRegion(f: TransferFormData): Promise<RegionRun> {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`));
  if (issues.length > 0) throw new Error(`⑧ ${issues.join(" / ")}`);
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as RegionRun["body"];
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data;
  const d = r.multiHouseSurchargeDetail ?? r.multiHouseSurchargeEvaluation ?? {};
  return {
    body,
    totalTax: r.totalTax,
    isExempt: r.isExempt,
    longTermHoldingDeduction: r.longTermHoldingDeduction,
    effectiveHouseCount: d.effectiveHouseCount,
    exclusions: ((d.exclusionReasons ?? []) as { type: string }[]).map((e) => e.type),
    excludedHouses: ((d.excludedHouses ?? []) as { reason: string }[]).map((e) => e.reason),
    notices: [...new Set([...(r.warnings ?? []), ...(d.warnings ?? [])])] as string[],
  };
}
