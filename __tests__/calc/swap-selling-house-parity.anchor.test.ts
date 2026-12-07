/**
 * MHS2612-MS-71 · MHS2612-MS-21 — D6 전환 parity anchor (P-08-a Pre-Do 첫 커밋).
 *
 * 불변식: 「표 ⑤ 간이 판정(행 X) = X를 양도 주택으로 바꾼 뒤 headline」. 전환(`swapSellingHouse`)이 배제 사실을 잃으면 둘이 갈린다.
 * route 직접 호출(`POST` + `RATE_LIMIT_BYPASS_HEADER` + `buildMultiHouseSurchargeApiBody`)로 화면과 같은 경로를 탄다.
 *
 * - 71-1 사원용·어린이집·문화유산·저당권·소송·대조 6줄: 표 ⑤ = 전환 후 headline (안전망 — 수정 전에도 통과가 정상)
 * - 21-2·21-3 행 5호 칩 → 양도 주택(2012·2014 취득) · 21-4·21-5 양도 주택 5호 토글 → 행(2012·2014 취득)
 * - 21-8 ⑥ 주택 수 제외 5호 조문 선언 행 → 양도 주택 · 21-9 요건 미확인·3호 조문은 5호로 잇지 않는다(짝)
 * - 22-2·22-3 상속 행 별도세대·동일세대 (결론 불변 안전망)
 *
 * 의도된 예외(숨은 skip 금지):
 *  - 21-8 ⑤ h2 줄: 표 ⑤ 간이 판정이 그 행 자신의 ⑥ 5호 선언을 읽지 않는다(엔진은 양도 주택 행을 잇지 않는다 —
 *    `surcharge-tax-incentive-house-link.ts` `d.houseId === sellingHouseId`). 맞는 쪽은 전환 후 headline이다(P-10 형제 결함).
 *  - 법령 한계: 21-4의 양도 주택 5호 토글이 조특법 §77 때문이면 표 ⑤ h2와 전환 후 headline이 같은 쪽으로 같이 틀린다.
 *    토글이 조문을 가리지 않아 시료로 구별할 수 없다(00-main O-43 — 새 칸은 별건).
 *  - 22-4(모름 상속 행 막힘)·22-5(OFF → 모름)·Q1-3(재답 전)은 P-08-c·d 몫이다.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { answeredNo } from "./_helpers/phrp-154-10-answer";

const SEOCHO = "1165010100";
const GANGNAM = "1168010100";

/** 전환 뒤 사용자가 다시 채우는 양도 행위 사실 — 양도가액·거주기간·§154⑩ 답 */
const refill = (a: AssetForm, price: string): AssetForm =>
  ({ ...a, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", rentalHousingException: answeredNo(a.rentalHousingException) }) as AssetForm;

function mk(td: string, asset: Partial<AssetForm>, rows: HouseEntry[], over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f, transferDate: td, isOneHousehold: true, contractTotalPrice: "900000000",
    assets: [refill({ ...f.assets[0], assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2016-03-02", landAcquisitionDate: "2016-03-02", regionCode: SEOCHO, addressJibun: "서울 서초구 서초동 1", standardPriceAtTransfer: "600000000", ...asset } as AssetForm, "900000000")],
    houses: rows, ...over,
  } as OneHouseJudgmentFormData;
}
const row = (id: string, over: Partial<HouseEntry>): HouseEntry => ({
  ...createHouseEntry(id), regionCode: SEOCHO, addressJibun: "서울 서초구 서초동 2", acquisitionDate: "2012-05-10", officialPrice: "450000000", acquisitionOrigin: "general", ...over,
});

/** 전환하고 양도 행위 사실을 다시 채운 폼 */
function swapRefill(f0: OneHouseJudgmentFormData, id: string) {
  const r = swapSellingHouse(f0, id);
  const merged = { ...f0, ...r.form } as OneHouseJudgmentFormData;
  const f = {
    ...merged, contractTotalPrice: f0.contractTotalPrice || "900000000", assets: [refill(merged.assets[0], "900000000")],
    houses: merged.houses.map((h) => (h.id === id && !h.acquisitionOrigin ? { ...h, acquisitionOrigin: "general" as const } : h)),
  } as OneHouseJudgmentFormData;
  return { f, cleared: r.cleared };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function judge(f: OneHouseJudgmentFormData): Promise<any> {
  const res = await POST(new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
    method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
  }));
  const j = await res.json();
  expect(res.status, JSON.stringify(j?.error)).toBe(200);
  return j.data;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
const head = (d: any) => ({
  n: d.headline.result.effectiveHouseCount as number,
  type: d.headline.result.surchargeType as string,
  stage: d.headline.decisionStage as string,
  reasons: d.headline.result.exclusionReasons.map((e: { type: string }) => e.type) as string[],
});
const tableRow = (d: any, id: string) => {
  const r = d.rows.houses.find((x: { houseId: string }) => x.houseId === id);
  return { type: r.result.surchargeType as string, stage: r.stage as string, reasons: r.result.exclusionReasons.map((e: { type: string }) => e.type) as string[] };
};
/* eslint-enable @typescript-eslint/no-explicit-any */

describe("71-1 표 ⑤ = 전환 후 headline (MHS2612-MS-71 안전망)", () => {
  const TD = "2021-06-01";
  const asset: Partial<AssetForm> = { acquisitionDate: "2015-01-01", landAcquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" };
  const x = (over: Partial<HouseEntry>) => row("x", { regionCode: SEOCHO, acquisitionDate: "2010-01-01", officialPrice: "500000000", ...over });
  const g = row("g", { regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "500000000" });
  const SAMPLES: [string, HouseEntry[], string[]][] = [
    ["S1 사원용 10년+", [x({ isEmployeeHousing: true, freeProvisionYears: "11" }), g], ["employee_housing_10years"]],
    ["S2 어린이집 5년+ 사용중", [x({ isDayCareCenter: true, dayCareOperationYears: "6", dayCareInUse: true }), g], ["daycare_center_5years"]],
    ["S3 문화유산", [x({ oneHouseCulturalHeritage: true }), g], ["cultural_heritage"]],
    ["S4 저당권 실행 3년 내", [x({ acquisitionDate: "2019-06-02", isMortgageExecution: true }), g], ["mortgage_execution_3years"]],
    ["S5 2주택 소송 진행 중", [x({ isLitigationHousing: true, litigationPending: true })], ["litigation_housing_two_house"]],
    ["S0 배제 사실 없음(대조)", [x({}), g], []],
  ];
  for (const [name, rows, reasons] of SAMPLES) {
    it(`${name} — MHS2612-MS-71`, async () => {
      const f0 = mk(TD, asset, rows, { contractTotalPrice: "500000000" });
      const pre = tableRow(await judge(f0), "x");
      const post = head(await judge(swapRefill(f0, "x").f));
      expect({ type: post.type, stage: post.stage, reasons: post.reasons }).toEqual(pre);
      expect(post.reasons).toEqual(reasons);
    });
  }
});

describe("21-2~21-5 5호 상호 이동 (MHS2612-MS-21)", () => {
  for (const acq of ["2012-05-10", "2014-05-10"]) {
    it(`[21-a ${acq}] 행 5호 칩 → 양도 주택: 표 ⑤ 행 = 전환 후 headline (none/tax_special_exemption)`, async () => {
      const f0 = mk("2026-07-01", {}, [row("h2", { isUnsoldHousing: true, acquisitionDate: acq })]);
      const pre = tableRow(await judge(f0), "h2");
      expect(pre).toMatchObject({ type: "none", reasons: ["tax_special_exemption"] });
      const post = head(await judge(swapRefill(f0, "h2").f));
      expect({ type: post.type, stage: post.stage, reasons: post.reasons }).toEqual(pre);
    });
    it(`[21-b ${acq}] 양도 주택 5호 토글 → 행: 옛 양도 주택 행 ⑤ = 5호 · headline = 전환 전 ⑤ h2 (none/only_general_two_house)`, async () => {
      const f0 = mk("2026-07-01", {}, [row("h2", { acquisitionDate: acq })], { sellingHouseExclusion: { isTaxSpecialExemption: true } });
      const d0 = await judge(f0);
      const preRow = tableRow(d0, "h2");
      expect(head(d0)).toMatchObject({ type: "none", reasons: ["tax_special_exemption"] });
      expect(preRow).toMatchObject({ type: "none", reasons: ["only_general_two_house"] });
      const d1 = await judge(swapRefill(f0, "h2").f);
      expect({ type: head(d1).type, stage: head(d1).stage, reasons: head(d1).reasons }).toEqual(preRow);
      expect(tableRow(d1, "h2")).toMatchObject({ type: "none", reasons: ["tax_special_exemption"] });
    });
  }
  it("[21-6] 왕복 — 행 5호 칩 → 양도 → 행: isUnsoldHousing 보존", () => {
    const f0 = mk("2026-07-01", {}, [row("h2", { isUnsoldHousing: true })]);
    const once = swapSellingHouse(f0, "h2").form;
    const back = swapSellingHouse(once, "h2").form.houses[0];
    expect(back.isUnsoldHousing).toBe(true);
  });
});

describe("21-8·21-9 ⑥ 주택 수 제외 5호 조문 선언 행 → 양도 주택 (MHS2612-MS-21)", () => {
  const special = { article: "unsold_99_2", houseAcquisitionDate: "", houseContractDate: "2013-06-01", isNationalHousing: false, requirementsConfirmed: true };
  const h2 = (sp: Record<string, unknown>) => row("h2", { acquisitionDate: "2013-08-01", countExclusion: { kind: "special", special: sp } } as Partial<HouseEntry>);
  it("[21-8] 확인된 5호 선언 행: 전환 전 headline none/special_act_house_exclusion → 전환 뒤 headline none/tax_special_exemption", async () => {
    const f0 = mk("2026-07-01", {}, [h2(special)]);
    const d0 = await judge(f0);
    expect(head(d0)).toMatchObject({ type: "none", reasons: ["special_act_house_exclusion"] });
    // 의도된 예외 — 표 ⑤ h2는 그 행 자신의 ⑥ 5호 선언을 읽지 않아 multi_house_2다(P-10 형제 결함). 맞는 쪽은 headline.
    expect(tableRow(d0, "h2")).toMatchObject({ type: "multi_house_2" });
    const post = head(await judge(swapRefill(f0, "h2").f));
    expect(post).toMatchObject({ type: "none", stage: "excluded", reasons: ["tax_special_exemption"] });
  });
  it("[21-9] 요건 미확인 선언은 5호로 잇지 않는다(모름 = 불성립)", async () => {
    const f0 = mk("2026-07-01", {}, [h2({ ...special, requirementsConfirmed: false })]);
    const post = head(await judge(swapRefill(f0, "h2").f));
    expect(post.reasons).not.toContain("tax_special_exemption");
    expect(post.type).toBe("multi_house_2");
  });
});

describe("22-2·22-3 상속 행 전환 — 결론 불변 안전망 (MHS2612-MS-71)", () => {
  for (const v of ["separate", "same"] as const) {
    it(`[22-${v === "separate" ? 2 : 3}] 행 상속 ${v === "separate" ? "별도세대" : "동일세대"}: 표 ⑤ = 전환 후 headline`, async () => {
      const h2 = row("h2", {
        regionCode: GANGNAM, addressJibun: "서울 강남구 역삼동 1", acquisitionDate: "2023-01-01", isInherited: true, inheritedDate: "2023-01-01",
        decedentSameHouseholdAtInheritance: v === "same", ...(v === "separate" ? { decedentHouseholdSeparate: true } : {}),
      });
      const f0 = mk("2026-07-01", {}, [h2]);
      const pre = tableRow(await judge(f0), "h2");
      const r = swapRefill(f0, "h2");
      const f = { ...r.f, assets: [{ ...r.f.assets[0], decedentAcquisitionDate: "2000-01-01", ...(v === "same" ? { decedentCohabitationHoldingStartDate: "2015-01-01" } : {}) } as AssetForm] } as OneHouseJudgmentFormData;
      const post = head(await judge(f));
      expect({ type: post.type, stage: post.stage, reasons: post.reasons }).toEqual(pre);
    });
  }
});
