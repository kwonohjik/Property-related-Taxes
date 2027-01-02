/**
 * 묶음 C1(장기임대주택 2호 판정 · 고지 · 문구) anchor 공용 시료 — 계산기 폼 → ⑧ → ④ → ⑫⑭ route → 엔진.
 *
 * 기준 시료: 강남 2005-01-01 취득 4억 → 2026-12-01 양도 15억(양도차익 11억) · 거주 0개월.
 * 결정세액 — 배제 286,410,000 · 2주택 중과 647,435,000 · 3주택 중과 757,185,000(계획서 C §1.1).
 * 호출하는 테스트가 세율(`@/lib/db/tax-rates`)과 rate limit을 mock한다.
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type J = any;

export const GANGNAM = "1168010600";
export const TD = "2026-12-01";
/** 배제 · 2주택 중과 · 3주택 중과(2026-12-01 양도) */
export const EX = 286_410_000;
export const M2 = 647_435_000;
export const M3 = 757_185_000;

/** 명부 일반 행 — 강남 · 2003-03-01 취득 · 기준시가 9억 */
export const gen = (id: string, over: J = {}): J => ({
  ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2003-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM, ...over,
});
/** 장기임대 칸 — 등록 · 신청 · 등록증 · 임대개시일을 같은 날로 둔다(유형은 처음부터 적는다 — 00-main §3.4 ⑪) */
export const ltr = (type: string, start: string, over: J = {}): J => ({
  isLongTermRental: true, isRegisteredRental: true, rentalType: type, rentalStartOfficialPrice: "500000000", rentIncreaseUnder5Pct: true,
  businessRegistrationDate: start, rentalRegistrationDate: start, rentalRegisteredDate: start, rentalStartDate: start, ...over,
});
export const rental = (id: string, type: string, start: string, over: J = {}): J => gen(id, ltr(type, start, over));
export const two = (f: (id: string) => J): J[] => [f("h1"), f("h2")];
export const g2 = (): J[] => [gen("h1"), gen("h2")];
/** 양도 주택 자신의 장기임대 칸 */
export const own = (o: J): J => ({ sellingHouseExclusion: { longTermRental: o } });

export const form = (td: string, houses: J[], top: J = {}, asset: J = {}): J => ({
  ...createDefaultTransferFormData(), transferDate: td, contractTotalPrice: "1500000000", isOneHousehold: true, householdHousingCount: String(houses.length + 1),
  isRegulatedArea: true, isRegulatedAreaTouched: true, wasRegulatedAtAcquisition: true, wasRegulatedAtAcquisitionTouched: true,
  houses, householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: houses.length === 0, bundledSaleMode: "actual",
  assets: [{
    ...makeDefaultAsset(1), noResidenceDeclared: true, assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-01-01", fixedAcquisitionPrice: "400000000", actualSalePrice: "1500000000",
    addressJibun: "서울특별시 강남구 역삼동 1", regionCode: GANGNAM, residenceInputMode: "direct", residencePeriodMonthsAsset: "0", standardPriceAtTransfer: "900000000",
    surchargeReliefHouse: td >= "2026-05-10" ? "no" : "", ...asset,
  }],
  ...top,
});

const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

export interface C1Run {
  /** ⑧ 오류(단계 0~4) */
  issues: J[];
  status: number;
  r: J;
  body: J;
  error?: J;
}

/** ⑧ → ④ → route. ⑧ 오류가 있어도 본문을 보낸다(⑧ ↔ ⑫ 격자를 함께 보려고). */
export async function run(f: J, mutBody?: (b: J) => void): Promise<C1Run> {
  const issues = [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f)); // ⑧ 오류는 모두 막는다(severity 칸이 없다)
  const body = buildTransferTaxRequestBody(f);
  mutBody?.(body);
  const res = await post(body);
  const j: J = await res.json();
  return { issues, status: res.status, r: j.data?.result ?? {}, body, error: j.error };
}

export const tax = (o: C1Run): number => o.r.determinedTax;
export const detail = (o: C1Run): J => o.r.multiHouseSurchargeDetail ?? {};
export const warnings = (o: C1Run): string[] => [...new Set<string>([...(o.r.warnings ?? []), ...(detail(o).warnings ?? [])])];
export const hasWarning = (o: C1Run, re: RegExp): boolean => warnings(o).some((w) => re.test(w));

/** §155⑳ 카드(시나리오 A) 호 — 강남 · 2021-11-01 등록 · 임대개시 당시 5억 · 61개월 */
export const unit = (id: string, o: J = {}): J => ({
  ...makeDefaultRentalUnit(), unitId: id, regionCode: GANGNAM, businessRegistrationDate: "2021-11-01", rentalRegistrationDate: "2021-11-01",
  rentalRegisteredDate: "2021-11-01", standardPriceAtRentalStart: "500000000", rentalInputMode: "direct", rentalMonths: "61", requirementsConfirmed: true, ...o,
});
export const reg = (d: string): J => ({ businessRegistrationDate: d, rentalRegistrationDate: d, rentalRegisteredDate: d });

/** 카드만 적은 세대 — 양도 주택(2020-01-02 취득 기본) + 카드 호 n개 */
export const cardForm = (td: string, unitOver: J, residenceMonths: string, n = 2, acq = "2020-01-02"): J => {
  const base = form(td, [], { householdHousingCount: "1", householdNoOtherHousesConfirmed: true });
  return form(td, [], { householdHousingCount: "1", householdNoOtherHousesConfirmed: true }, {
    residencePeriodMonthsAsset: residenceMonths, acquisitionDate: acq,
    rentalHousingException: {
      ...base.assets[0].rentalHousingException, applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
      rentalUnits: Array.from({ length: n }, (_, i) => unit("u" + i, unitOver)),
    },
  });
};
