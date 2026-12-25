/**
 * 묶음 A2(분양권·입주권의 주택 수 · 재고주택 · 배제 근거) anchor 공용 시료 — 계산기 폼 → ⑧ → ④ → ⑫⑭ route → 엔진, 판정 메뉴 폼 → ⑧ → ④ → route.
 *
 * 호출하는 테스트가 세율(`@/lib/db/tax-rates`)과 rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST as MENU } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type J = any;

export const GANGNAM = "1168010100";
export const SEOCHO = "1165010100";
/** 경북 구미시 — 가액기준 지역(그 밖의 지방) */
export const GUMI = "4719010100";

/** 명부 일반 행 — 서초 · 2016-03-01 취득 · 기준시가 9억 */
export const row = (id: string, o: J = {}): J => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: SEOCHO, ...o,
});

/** 권리 행 — 승계 조합원입주권 · 서초 · 2018-06-01 취득 · 가액 9억 */
export const right = (id: string, o: J = {}): J => ({
  id, type: "redevelopment_right", memberOrigin: "successor", acquisitionDate: "2018-06-01", region: "capital", regionCriteria: "REGION", regionCode: SEOCHO,
  rightValue: "900,000,000", ...o,
});

const unit = (id: string, o: J = {}): J => ({
  ...makeDefaultRentalUnit(), unitId: id, regionCode: SEOCHO, businessRegistrationDate: "2021-11-01", rentalRegistrationDate: "2021-11-01",
  rentalRegisteredDate: "2021-11-01", rentalCategory: "long_general", isApartment: false, standardPriceAtRentalStart: "250000000",
  rentalInputMode: "direct", rentalMonths: "54", requirementsConfirmed: true, isExcluded918Rule: false, ...o,
});

/** §155⑳ 카드(시나리오 A) 1호 — 자산에 펼쳐 넣는다 */
export const card = (): J => ({
  rentalHousingException: {
    ...makeDefaultAsset(1).rentalHousingException, applyException: true, scenario: "A", priorRentalExemptionHistory: "none", rentalUnits: [unit("u0")],
  },
});

/** 강남 주택(2015-01-01 취득 · 5억) */
const BASE: J = {
  assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", regionCode: GANGNAM, addressJibun: "서울특별시 강남구 역삼동 1",
  residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", fixedAcquisitionPrice: "500000000", standardPriceAtTransfer: "900000000",
};

export interface A2Args {
  td?: string;
  price?: string;
  asset?: J;
  houses?: J[];
  rights?: J[];
  form?: J;
}

export const mkCalc = (o: A2Args = {}): TransferFormData => {
  const houses = o.houses ?? [], rights = o.rights ?? [], price = o.price ?? "1500000000";
  return {
    ...createDefaultTransferFormData(), transferDate: o.td ?? "2026-07-01", filingDate: "", contractTotalPrice: price, isOneHousehold: true,
    householdHousingCount: String(houses.length + 1), isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: false,
    wasRegulatedAtAcquisitionTouched: true, houses, presaleRights: rights, householdNoOtherHousesConfirmed: houses.length === 0,
    householdNoPresaleRightsConfirmed: rights.length === 0, bundledSaleMode: "actual", ...(o.form ?? {}),
    assets: [{ ...makeDefaultAsset(1), ...BASE, actualSalePrice: price, ...(o.asset ?? {}) }],
  } as unknown as TransferFormData;
};

export const mkMenu = (o: A2Args = {}): OneHouseJudgmentFormData => {
  const b = createInitialOneHouseJudgmentForm();
  return {
    ...b, transferDate: o.td ?? "2026-07-01", contractTotalPrice: o.price ?? "1500000000", isOneHousehold: true, houses: o.houses ?? [],
    presaleRights: o.rights ?? [], ...(o.form ?? {}), assets: [{ ...b.assets[0], ...BASE, ...(o.asset ?? {}) }],
  } as unknown as OneHouseJudgmentFormData;
};

/** 계산기 ⑧ — 1~4단계 오류의 필드 이름 */
export const calcErrors = (f: TransferFormData): string[] =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).filter((i) => i.severity !== "warning").map((i) => String(i.field ?? i.message)));

/** 중과 판정 메뉴 ⑧ — 오류의 필드 이름 */
export const menuErrors = (f: OneHouseJudgmentFormData): string[] =>
  (validateAllSurchargeSteps(f) as J[]).filter((e) => e.severity === "error").map((e) => String(e.field));

const post = async (fn: (r: NextRequest) => Promise<Response>, url: string, body: unknown) => {
  const r = await fn(new NextRequest("http://localhost" + url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, json: (await r.json()) as J };
};

export interface CalcRun {
  status: number;
  error?: J;
  result?: J;
  detail: J;
  totalTax?: number;
  warnings: string[];
}

/** 계산기 ④ → route. `mut`은 ④가 만든 본문을 고친다(직접 API 호출 모사). */
export async function runCalc(f: TransferFormData, mut?: (b: J) => void): Promise<CalcRun> {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f)));
  mut?.(body);
  const { status, json } = await post(SINGLE, "/api/calc/transfer", body);
  if (status !== 200) return { status, error: json.error ?? json, detail: {}, warnings: [] };
  const r = json.data.result;
  const detail = r.multiHouseSurchargeDetail ?? {};
  return {
    status, result: r, detail, totalTax: r.totalTax,
    warnings: [...new Set<string>([...(r.warnings ?? []), ...(detail.warnings ?? [])])],
  };
}

/** 판정 메뉴 ④ → route — 결과의 headline 판정 */
export async function runMenu(f: OneHouseJudgmentFormData, mut?: (b: J) => void): Promise<{ status: number; error?: J; result: J }> {
  const body = JSON.parse(JSON.stringify(buildMultiHouseSurchargeApiBody(f)));
  mut?.(body);
  const { status, json } = await post(MENU, "/api/calc/multi-house-surcharge-judgment", body);
  return status === 200 ? { status, result: json.data.headline.result } : { status, error: json.error ?? json, result: {} };
}

export const reasonTypes = (d: J): string[] => ((d?.exclusionReasons ?? []) as J[]).map((e) => e.type);
