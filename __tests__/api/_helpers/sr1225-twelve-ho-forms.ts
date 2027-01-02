/**
 * 「소득세법 시행령」 §167의3①12호(소형 신축 · 준공 후 미분양 · 인구감소지역·관심지역 세컨드홈) 시료 — SR1225-41 · 44 · 46 · 98 · 104 · 105 · 137 anchor 공용.
 *
 * 화면 폼 → ⑧ `collectStepIssues` → ④ `buildTransferTaxRequestBody` → ⑫⑭ transfer route(계산기),
 * 판정 메뉴 폼 → ④ `buildMultiHouseSurchargeApiBody` → ⑫⑭ 다주택 중과 판정 route. 호출하는 테스트가 세율·rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST as CALC } from "@/app/api/calc/transfer/route";
import { POST as MENU } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

export type Obj = Record<string, unknown>;

export const GANGNAM = "1168010100";
export const SEOCHO = "1165010100";
/** 강원 삼척시 — 인구감소지역(다목) */
export const SAMCHEOK = "5123010100";
/** 경남 고성군 — 인구감소지역(다목) */
export const GOSEONG = "4882025021";
/** 경남 통영시 — 2026.10.19.까지 인구감소관심지역(라목) */
export const TONGYEONG = "4822010100";
/** 부산 영도구 — 광역시 자치구(지정됐지만 세법 대상 아님) */
export const YEONGDO = "2620010100";
/** 경북 구미시 — 지정 없음 */
export const GUMI = "4719010100";
/** 부산 해운대구 — 지정 없음 */
export const HAEUNDAE = "2635010500";

/** 명부 일반 행 — 서초 · 2016-03-01 취득 · 공시 9억 */
export const row = (id: string, over: Obj = {}): Obj => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000",
  region: "capital", regionCode: SEOCHO, ...over,
});

/** 세컨드홈 후보 행 — 2026-03-01 취득 · 그 외 지방 · 공시 4억 · 취득일 현재 기준시가 4억 */
export const secondHome = (id: string, regionCode: string, over: Obj = {}): Obj =>
  row(id, { region: "non_capital", regionCode, acquisitionDate: "2026-03-01", officialPrice: "400000000", acquisitionOfficialPrice: "400000000", ...over });

/** 분양권 — 가액기준 지역 권리는 가액이 필수다(SR1225-43) */
export const presaleRight = (id: string, over: Obj = {}): Obj => ({
  id, type: "presale_right", acquisitionDate: "2023-01-01", region: "non_capital", regionCriteria: "VALUE", regionCode: "", rightValue: "400,000,000", ...over,
});

export interface TwelveHoArgs {
  /** 양도 주택 덮어쓰기 */
  asset?: Obj;
  houses?: Obj[];
  rights?: Obj[];
  transferDate: string;
  price: string;
}

const SELLING: Obj = {
  assetKind: "housing", acquisitionCause: "purchase", regionCode: GANGNAM, addressJibun: "서울특별시 강남구 역삼동 1",
  residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", noResidenceDeclared: true, standardPriceAtTransfer: "900000000",
};

/** 강남 양도 주택 1세대 — 조정대상지역 양도 */
export function calcForm(o: TwelveHoArgs): TransferFormData {
  const houses = o.houses ?? [];
  const rights = o.rights ?? [];
  return {
    ...createDefaultTransferFormData(), transferDate: o.transferDate, filingDate: "", contractTotalPrice: o.price, isOneHousehold: true,
    householdHousingCount: String(houses.length + 1), isRegulatedArea: true, isRegulatedAreaTouched: true,
    wasRegulatedAtAcquisition: false, wasRegulatedAtAcquisitionTouched: true, houses, presaleRights: rights,
    householdNoOtherHousesConfirmed: houses.length === 0, householdNoPresaleRightsConfirmed: rights.length === 0, bundledSaleMode: "actual",
    assets: [{ ...makeDefaultAsset(1), noResidenceDeclared: true, ...SELLING, actualSalePrice: o.price, ...(o.asset ?? {}) }],
  } as unknown as TransferFormData;
}

/** 같은 세대의 다주택 중과 판정 메뉴 폼 */
export function menuForm(o: TwelveHoArgs): OneHouseJudgmentFormData {
  const b = createInitialOneHouseJudgmentForm();
  return {
    ...b, transferDate: o.transferDate, contractTotalPrice: o.price, isOneHousehold: true, houses: o.houses ?? [], presaleRights: o.rights ?? [],
    assets: [{ ...b.assets[0], ...SELLING, ...(o.asset ?? {}) }],
  } as unknown as OneHouseJudgmentFormData;
}

export interface TwelveHoRun {
  body: { houses?: Obj[] };
  totalTax: number;
  effectiveHouseCount: number | undefined;
  /** `주택 id:사유` */
  excluded: string[];
  /** 결과 경고 + 중과 상세 경고(중복 제거) */
  notices: string[];
}

const post = async (fn: (r: NextRequest) => Promise<Response>, url: string, body: unknown) => {
  const res = await fn(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json.data;
};

/** 계산기 — ⑧ 오류 0건 확인 → ④ → ⑫⑭. ⑧이 막거나 계산이 400이면 실패한다 */
export async function runCalc(f: TransferFormData): Promise<TwelveHoRun> {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`));
  if (issues.length > 0) throw new Error(`⑧ ${issues.join(" / ")}`);
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f))) as TwelveHoRun["body"];
  const data = await post(CALC, "/api/calc/transfer", body);
  const r = data.result;
  const d = r.multiHouseSurchargeDetail ?? r.multiHouseSurchargeEvaluation ?? r.multiHouseSurcharge ?? {};
  return {
    body,
    totalTax: r.total ? (r.total.totalTax ?? r.total.transferTax + (r.total.localTax ?? 0)) : r.totalTax,
    effectiveHouseCount: d.effectiveHouseCount,
    excluded: ((d.excludedHouses ?? []) as { houseId: string; reason: string }[]).map((e) => `${e.houseId}:${e.reason}`),
    notices: [...new Set([...(r.warnings ?? []), ...(d.warnings ?? [])] as string[])],
  };
}

/** 다주택 중과 판정 메뉴 — ④ → ⑫⑭. 첫 결과(headline)의 주택 수 · 제외 주택 · 경고 */
export async function runMenu(m: OneHouseJudgmentFormData): Promise<Omit<TwelveHoRun, "totalTax">> {
  const body = JSON.parse(JSON.stringify(buildMultiHouseSurchargeApiBody(m))) as TwelveHoRun["body"];
  const data = await post(MENU, "/api/calc/multi-house-surcharge-judgment", body);
  const h = data.headline?.result ?? {};
  return {
    body,
    effectiveHouseCount: h.effectiveHouseCount,
    excluded: ((h.excludedHouses ?? []) as { houseId: string; reason: string }[]).map((e) => `${e.houseId}:${e.reason}`),
    notices: (h.warnings ?? []) as string[],
  };
}
