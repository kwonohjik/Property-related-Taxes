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
 *  - 22-4(모름 상속 행 막힘)·22-5(OFF → 모름 + 재답 문장) — MHS2612-MS-22(P-08-d). 표 ⑤ 간이 판정과 전환 뒤 headline이 갈리는 이유를 기록한다.
 *
 * MHS2612-Q1 (P-08-c, Pre-Do) — 파는 사람이 바뀌는 전환(배우자 쪽 행·배우자 보유 「예」 행·동거봉양 합친 가족 쪽 행)
 * - Q1-2 양도자 쪽 h1 전환(비트리거): h2의 쪽·배우자 보유 답이 그대로(SW-4 동일성)
 * - Q1-3 배우자 쪽 h2 전환: 다른 행의 쪽·배우자 보유가 비워져 ⑧이 두 행 모두 쪽을 다시 묻는다(수정 전 실패: h1 seller_side 잔존)
 * - Q1-4 Q1-3 뒤 쪽만 다시 답: ⑧이 배우자 보유 미응답을 막는다(수정 전 실패: 오류 0건인데 조용히 count 3 +30%p)
 * - Q1-5 쪽 + 배우자 보유 「예」 재답: count 1 none one_house_or_less
 * - Q1-8 동거봉양 단일 합가 counterpart_side · 이중 합가 second_merge_side 행 전환(P-08-V1)
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { swapBlockedReason } from "@/lib/calc/swap-selling-house";
import { swapSellingHouse } from "@/lib/calc/swap-selling-house";
import { decedentHouseholdAnswer } from "@/lib/calc/decedent-household";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { answeredNo } from "./_helpers/phrp-154-10-answer";

const SEOCHO = "1165010100";
const GANGNAM = "1168010100";

/** 전환 뒤 사용자가 다시 채우는 양도 행위 사실 — 양도가액·거주기간·§154⑩ 답 */
const refill = (a: AssetForm): AssetForm =>
  ({ ...a, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0", rentalHousingException: answeredNo(a.rentalHousingException) }) as AssetForm;

function mk(td: string, asset: Partial<AssetForm>, rows: HouseEntry[], over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f, transferDate: td, isOneHousehold: true, contractTotalPrice: "900000000",
    assets: [refill({ ...f.assets[0], assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2016-03-02", landAcquisitionDate: "2016-03-02", regionCode: SEOCHO, addressJibun: "서울 서초구 서초동 1", standardPriceAtTransfer: "600000000", ...asset } as AssetForm)],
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
    ...merged, contractTotalPrice: f0.contractTotalPrice || "900000000", assets: [refill(merged.assets[0])],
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
      const post = head(await judge((() => { const q = swapRefill(f0, "h2").f; return { ...q, assets: [{ ...q.assets[0], decedentAcquisitionDate: "2000-01-01" } as AssetForm] } as OneHouseJudgmentFormData; })()));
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
  const h2 = (sp: Record<string, unknown>) => row("h2", { acquisitionDate: "2013-08-01", countExclusion: { kind: "special", special: sp } } as unknown as Partial<HouseEntry>);
  it("[21-8] 확인된 5호 선언 행: 전환 전 headline none/special_act_house_exclusion → 전환 뒤 headline none/tax_special_exemption", async () => {
    const f0 = mk("2026-07-01", {}, [h2(special)]);
    const d0 = await judge(f0);
    expect(head(d0)).toMatchObject({ type: "none", reasons: ["special_act_house_exclusion"] });
    // 의도된 예외 — 표 ⑤ h2는 그 행 자신의 ⑥ 5호 선언을 읽지 않아 multi_house_2다(P-10 형제 결함). 맞는 쪽은 headline.
    expect(tableRow(d0, "h2")).toMatchObject({ type: "multi_house_2" });
    const post = head(await judge((() => { const q = swapRefill(f0, "h2").f; return { ...q, assets: [{ ...q.assets[0], decedentAcquisitionDate: "2000-01-01" } as AssetForm] } as OneHouseJudgmentFormData; })()));
    expect(post).toMatchObject({ type: "none", stage: "excluded", reasons: ["tax_special_exemption"] });
  });
  it("[21-9] 요건 미확인 선언은 5호로 잇지 않는다(모름 = 불성립)", async () => {
    const f0 = mk("2026-07-01", {}, [h2({ ...special, requirementsConfirmed: false })]);
    const post = head(await judge((() => { const q = swapRefill(f0, "h2").f; return { ...q, assets: [{ ...q.assets[0], decedentAcquisitionDate: "2000-01-01" } as AssetForm] } as OneHouseJudgmentFormData; })()));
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

describe("22-4·22-5 피상속인 세대 A2 (MHS2612-MS-22)", () => {
  const h2Of = (over: Partial<HouseEntry>) =>
    row("h2", { regionCode: GANGNAM, addressJibun: "서울 강남구 역삼동 1", acquisitionDate: "2023-01-01", isInherited: true, inheritedDate: "2023-01-01", ...over });
  // 「모름」 세 경로 — ① 표시 ② 세 키 없는 미답 ③ 표시 없는 낡은 false
  const UNKNOWN_PATHS: [string, Partial<HouseEntry>][] = [
    ["① 모름 표시", { decedentHouseholdUnknown: true }],
    ["② 미답", {}],
    ["③ 낡은 false", { decedentSameHouseholdAtInheritance: false }],
  ];
  for (const [name, over] of UNKNOWN_PATHS) {
    it(`[22-4 ${name}] 행 「모름」: 표 ⑤ 간이 판정은 multi_house_2 · 전환은 막힌다(전환하면 별도세대로 읽혀 none) · V11 sensitivity 기록`, async () => {
      const f0 = mk("2026-07-01", {}, [h2Of(over)]);
      const d = await judge(f0);
      expect(tableRow(d, "h2").type).toBe("multi_house_2");
      // P-08-V11 — 표 ⑤ 그 행의 확인 필요(sensitivity)를 그대로 기록한다
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sens = (d.rows.houses.find((x: any) => x.houseId === "h2")?.sensitivity ?? []) as unknown[];
      expect(Array.isArray(sens)).toBe(true);
      // V11 실측(2026-12-07): 확인 필요는 S1~S3 일반 문장뿐이고 피상속인 세대 「모름」을 말하는 줄은 없다 → 00-main O-11 (c)와 같은 축의 형제 결함(이 PR은 차단 문장만)
      expect(sens.map((x) => (x as { message: string }).message).some((m) => m.includes("피상속인"))).toBe(false);
      // 막지 않던 때의 전환 뒤 headline(수정 전 실측 2026-12-07): 같은 행이 별도세대로 읽혀 none/excluded(inherited_house_5years) — 표 ⑤는 multi_house_2/surcharged
      const r = swapSellingHouse(f0, "h2");
      expect(r.blocked, "전환이 막혀야 한다").toBeTruthy();
      expect(r.form).toBe(f0);
      expect([r.cleared, r.reAnswer]).toEqual([[], []]);
      expect(swapBlockedReason(f0.houses[0])).toBe(r.blocked);
    });
  }
  it("[22-4 짝] 행 「별도세대」·「동일세대」는 막지 않는다 · 상속이 아닌 행은 막지 않는다", () => {
    expect(swapBlockedReason(h2Of({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false }))).toBeNull();
    expect(swapBlockedReason(h2Of({ decedentSameHouseholdAtInheritance: true }))).toBeNull();
    expect(swapBlockedReason(row("h2", {}))).toBeNull();
  });
  it("[22-5] 양도 주택 상속 OFF → 행: 행은 미답(모름)으로 돌아오고 reAnswer 문장이 뜬다 · ON(동일세대)이면 문장 없음(짝)", () => {
    const asset = { acquisitionCause: "inheritance", inheritanceDate: "2023-01-01", acquisitionDate: "2023-01-01", landAcquisitionDate: "2023-01-01", regionCode: GANGNAM } as Partial<AssetForm>;
    const off = swapSellingHouse(mk("2026-07-01", { ...asset, decedentSameHouseholdBeforeInheritance: false }, [row("h1", {})]), "h1");
    expect(decedentHouseholdAnswer(off.form.houses[0])).toBeUndefined();
    expect(off.reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(true);
    const on = swapSellingHouse(mk("2026-07-01", { ...asset, decedentSameHouseholdBeforeInheritance: true }, [row("h1", {})]), "h1");
    expect(decedentHouseholdAnswer(on.form.houses[0])).toBe("same");
    expect(on.reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(false);
  });
});

describe("Q1 파는 사람이 바뀌는 전환 (MHS2612-Q1)", () => {
  const GANG = { regionCode: GANGNAM, addressJibun: "서울 강남구 역삼동 2", acquisitionDate: "2015-01-01", officialPrice: "500000000" };
  const base = () =>
    mk("2021-06-01", { acquisitionDate: "2015-01-01", landAcquisitionDate: "2015-01-01", regionCode: GANGNAM, addressJibun: "서울 강남구 역삼동 9", standardPriceAtTransfer: "500000000" }, [
      row("h1", { ...GANG, mergeOrigin: "seller_side" }),
      row("h2", { ...GANG, isSpouseOwned: true, spouseHeldAtTransfer: "yes", mergeOrigin: "counterpart_side" }),
    ], { marriageDate: "2020-01-01", marriageNewAcquisition: "no", contractTotalPrice: "1000000000" });
  const errs = (f: OneHouseJudgmentFormData) => validateAllSurchargeSteps(f).filter((e) => e.severity === "error").map((e) => e.field);
  const withSides = (f: OneHouseJudgmentFormData, patch: Partial<HouseEntry>) => ({ ...f, houses: f.houses.map((h) => ({ ...h, ...patch })) }) as OneHouseJudgmentFormData;

  it("[Q1-2] 양도자 쪽 h1 전환은 비트리거: h2 응답 그대로", () => {
    const f0 = base();
    const h2 = swapSellingHouse(f0, "h1").form.houses.find((h) => h.id === "h2");
    expect(h2).toMatchObject({ mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true });
  });
  it("[Q1-3] 배우자 쪽 h2 전환: 모든 행의 쪽·배우자 보유가 비워져 ⑧이 쪽을 다시 묻는다", () => {
    const f = swapRefill(base(), "h2").f;
    expect(f.houses.map((h) => [h.id, h.mergeOrigin, h.spouseHeldAtTransfer])).toEqual([["h1", undefined, undefined], ["h2", undefined, undefined]]);
    expect(errs(f)).toEqual(expect.arrayContaining(["houses.0.mergeOrigin", "houses.1.mergeOrigin"]));
  });
  it("[Q1-4] Q1-3 뒤 쪽만 다시 답하면 ⑧이 배우자 보유 미응답을 막는다", () => {
    const f = withSides(swapRefill(base(), "h2").f, { mergeOrigin: "counterpart_side" });
    expect(errs(f)).toEqual(expect.arrayContaining(["houses.0.spouseHeldAtTransfer", "houses.1.spouseHeldAtTransfer"]));
  });
  it("[Q1-5] 쪽 + 배우자 보유 「예」 재답 뒤 headline = count 1 none one_house_or_less", async () => {
    const f = withSides(swapRefill(base(), "h2").f, { mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" });
    expect(errs(f)).toEqual([]);
    const d = await judge(f);
    expect([d.headline.result.effectiveHouseCount, d.headline.result.surchargeType, d.headline.decisionStage]).toEqual([1, "none", "one_house_or_less"]);
  });
  it("[Q1-6] 쪽은 양도자 쪽이지만 배우자 보유 「예」인 행 전환 → 다른 행 응답을 비워 ⑧이 쪽을 다시 묻는다", () => {
    const f0 = base();
    const f1 = { ...f0, houses: f0.houses.map((h) => (h.id === "h2" ? { ...h, mergeOrigin: "seller_side", spouseHeldAtTransfer: "yes" } : h)) } as OneHouseJudgmentFormData;
    const r = swapRefill(f1, "h2");
    expect(r.f.houses.find((h) => h.id === "h1")).toMatchObject({ mergeOrigin: undefined, spouseHeldAtTransfer: undefined });
    expect(errs(r.f)).toEqual(expect.arrayContaining(["houses.0.mergeOrigin"]));
  });
  it("[Q1-7] 권리 행의 배우자 보유 응답도 비워진다 — 양도자 쪽 전환이면 그대로", () => {
    const right = { id: "r1", type: "presale_right", acquisitionDate: "2021-02-01", region: "capital", spouseHeldAtTransfer: "yes", isSpouseOwned: true };
    const f0 = { ...base(), presaleRights: [right] } as unknown as OneHouseJudgmentFormData;
    expect(swapRefill(f0, "h2").f.presaleRights[0]).toMatchObject({ id: "r1", spouseHeldAtTransfer: undefined, isSpouseOwned: undefined });
    expect(swapRefill(f0, "h1").f.presaleRights[0]).toMatchObject({ spouseHeldAtTransfer: "yes", isSpouseOwned: true });
  });
  // P-08-V1 실측: 동거봉양 단일 합가·이중 합가에서 비우고 다시 답한 뒤 headline = 전환 전 headline(3 · multi_house_3plus · surcharged) — 답을 만들지 않아 같은 결론으로 돌아온다.
  const parentalCare = (over: Partial<OneHouseJudgmentFormData>, origin: "counterpart_side" | "second_merge_side") => {
    const f0 = { ...base(), marriageDate: undefined, marriageNewAcquisition: undefined, ...over, parentalCareParentAge: "over_60" } as unknown as OneHouseJudgmentFormData;
    return { ...f0, houses: f0.houses.map((h) => (h.id === "h2" ? { ...h, mergeOrigin: origin, spouseHeldAtTransfer: undefined, isSpouseOwned: false } : h)) } as OneHouseJudgmentFormData;
  };
  const headlineOf = async (f: OneHouseJudgmentFormData) => {
    const d = await judge(f);
    return [d.headline.result.effectiveHouseCount, d.headline.result.surchargeType, d.headline.decisionStage];
  };
  for (const [name, over, origin] of [
    ["Q1-8a 동거봉양 단일 합가 counterpart_side", { parentalCareMergeDate: "2020-01-01" }, "counterpart_side"],
    ["Q1-8b 이중 합가(혼인 먼저) second_merge_side", { marriageDate: "2019-01-01", marriageNewAcquisition: "no", parentalCareMergeDate: "2020-06-01" }, "second_merge_side"],
  ] as const) {
    it(`[${name}] 행 전환: 다른 행 응답을 비우고 ⑧이 다시 묻는다 · 재답 뒤 headline = 전환 전`, async () => {
      const f0 = parentalCare(over as Partial<OneHouseJudgmentFormData>, origin);
      const pre = await headlineOf(f0);
      const r = swapRefill(f0, "h2");
      expect(r.f.houses.find((h) => h.id === "h1")).toMatchObject({ mergeOrigin: undefined, spouseHeldAtTransfer: undefined });
      expect(errs(r.f)).toEqual(expect.arrayContaining(["houses.0.mergeOrigin", "houses.1.mergeOrigin"]));
      // 새 양도자(합친 가족) 관점의 재답 — 옛 양도자 주택 h1은 상대 쪽이다. 동거봉양 합가는 중과 주택 수에 쪽 답이 쓰이지 않아(§167의3에 동거봉양 차감 없음)
      //   재답과 관계없이 3·surcharged라 아래 headline 단언은 쪽 라벨을 검출하지 못한다 — 검출하는 것은 비우기·⑧ 재질문이다(혼인 시료 Q1-5가 쪽에 민감).
      const back = { ...r.f, houses: r.f.houses.map((h) => ({ ...h, mergeOrigin: h.id === "h1" ? ("counterpart_side" as const) : origin })) } as OneHouseJudgmentFormData;
      expect(errs(back)).toEqual([]);
      expect(await headlineOf(back)).toEqual(pre);
      expect(pre).toEqual([3, "multi_house_3plus", "surcharged"]);
    });
  }
});

describe("SW-14 P-05 시료 한 줄 (MHS2612-MS-12 · P-08-a 교차 검토)", () => {
  it("[b-1 · 2020-08-03] 카드 임대 호 폼: 전환 전 표 ⑤ 행 d = 전환 뒤 headline (유효 주택 수·중과 유형)", async () => {
    const f = createInitialOneHouseJudgmentForm();
    const unit = {
      ...makeDefaultRentalUnit(), unitId: "u1", businessRegistrationDate: "2018-01-15", rentalRegistrationDate: "2018-01-15", rentalRegisteredDate: "2018-01-15",
      rentalCategory: "long_general" as const, regionCode: GANGNAM, region: "seoul-metro" as const, standardPriceAtRentalStart: "250000000",
      acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true, hasMinimum2Units: true, rentalMonths: "100", rentalInputMode: "direct" as const, requirementsConfirmed: true,
    };
    const f0 = {
      ...f, isOneHousehold: true, transferDate: "2020-08-03", contractTotalPrice: "1500000000",
      assets: [{
        ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "2000000000",
        residenceInputMode: "direct", residencePeriodMonthsAsset: "60",
        rentalHousingException: { ...f.assets[0].rentalHousingException, applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", phrp154_10Answer: "no" },
      }],
      houses: [{ ...createHouseEntry("d"), region: "capital", regionCode: SEOCHO, acquisitionDate: "2019-01-01", officialPrice: "900000000", isApartment: true }],
    } as unknown as OneHouseJudgmentFormData;
    const before = await judge(f0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rowK = before.rows.houses.find((r: any) => r.houseId === "d").result;
    const { form: next } = swapSellingHouse(f0, "d");
    const filled = {
      ...next, contractTotalPrice: "1500000000",
      houses: next.houses.map((h) => (h.id.startsWith("rental-card-") ? { ...h, acquisitionDate: "2018-01-15", rentalStartDate: "2018-01-15" } : h)),
    } as OneHouseJudgmentFormData;
    const after = await judge(filled);
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });
});
