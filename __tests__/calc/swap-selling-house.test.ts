/**
 * anchor — D6 양도 예정 주택 전환 `swapSellingHouse`(계획서 §4.3 · V-6 · P9). 사용자 결정: 주택 속성은 옮긴다.
 *
 * - SW-1 대응표 「옮김」 칸 전부 — 행 → 양도 주택 → 다시 행으로 왕복해도 값이 같다(옮김 표시만 하고 변환에서 빠진 칸을 잡는다)
 * - SW-2 옛 양도 주택 → 행: 상속·기준시가·배제 사실이 행으로 · 양도 행위 사실은 비우고 고지
 * - SW-3 행에만 있는 칸(농어촌·조특 제외 선언)은 비우고 고지 · 값이 없던 칸은 고지하지 않는다
 * - SW-4 세대 사실은 남고, 다른 행·행 순서는 그대로
 * - SW-5 없는 행 id → 그대로
 * - SW-1b·SW-8·SW-10·SW-11·SW-13 MHS2612-MS-21·50·71·77 (P-08-a) — 처분 표 완전성·5호 상호 이동·KEEP 전수·라벨
 * - SW-9 MHS2612-MS-22 (P-08-d) — 피상속인 세대 「모름」 상속 행은 세 경로 모두 전환이 막힌다 · 양도 주택 OFF → 행 재답 문장 · 동일세대 leaf·동거봉양
 * - SW-14 MHS2612-MS-12 — §155⑳ 카드 임대 호는 명부 「장기임대」 행으로 옮긴다 · 전환 전 행 k 판정 = 전환 뒤 headline (SW-8~13은 P-08-a 몫)
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { validateAllSurchargeSteps } from "@/lib/calc/multi-house-surcharge-validate";
import {
  KEEP_FORM_KEYS,
  ROW_FIELD_DISPOSITION,
  SAME_NAME_EXCLUSION_KEYS,
  SELLING_EXCLUSION_DISPOSITION,
  SMALL_NEW_HOUSE_KEYS,
  swapBlockedReason,
  swapSellingHouse,
} from "@/lib/calc/swap-selling-house";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { mapSpecialHouseExclusionsToEngine } from "@/lib/api/transfer-route-multi-house";
import { rowSpecialHouseExclusions } from "@/lib/calc/house-count-exclusion-rows";
import { meetsSpecialHouseReductionRequirements } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p5";
import { decedentHouseholdAnswer } from "@/lib/calc/decedent-household";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const GANGNAM = "1168010100";
const JEONJU = "4511110100";
const BOOL = /^(is|has)|^(litigationPending|dayCareInUse|employeeHousingInUse|unavoidableReasonUnresolved|rentIncreaseUnder5Pct|nonHeirBequest|decedentSameHouseholdAtInheritance|parentalCareMergeInheritedHouse|inDesignatedDistrict|oneHouseCulturalHeritage)$/;
const carriedKeys = (Object.entries(ROW_FIELD_DISPOSITION) as [keyof HouseEntry, string][])
  .filter(([, d]) => d === "carried")
  .map(([k]) => k)
  .filter((k) => k !== "id");

function fullRow(id: string): HouseEntry {
  const row = createHouseEntry(id) as unknown as Record<string, unknown>;
  for (const k of carriedKeys) row[k] = BOOL.test(k) ? true : `v-${k}`;
  return { ...(row as unknown as HouseEntry), regionCode: JEONJU, acquisitionDate: "2012-03-04", officialPrice: "250000000" };
}

function form(over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    transferDate: "2021-06-01",
    contractTotalPrice: "1000000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" }],
    houses: [createHouseEntry("h1"), { ...createHouseEntry("h2"), regionCode: GANGNAM, acquisitionDate: "2010-01-01", officialPrice: "400000000" }],
    ...over,
  } as OneHouseJudgmentFormData;
}

describe("SW-1 대응표 「옮김」 칸 왕복", () => {
  it("행 → 양도 주택 → 행: 「옮김」 칸 전부 같은 값", () => {
    const row = fullRow("h1");
    const once = swapSellingHouse(form({ houses: [row] }), "h1").form;
    expect(once.assets[0].regionCode).toBe(JEONJU);
    expect(once.assets[0].acquisitionCause).toBe("inheritance");
    const back = swapSellingHouse(once, "h1").form.houses[0] as unknown as Record<string, unknown>;
    const mismatched = carriedKeys.filter((k) => JSON.stringify(back[k]) !== JSON.stringify((row as unknown as Record<string, unknown>)[k]));
    expect(mismatched).toEqual([]);
  });
});

describe("SW-2 옛 양도 주택 → 행", () => {
  it("상속·기준시가·사원용 사실은 행으로 · 양도가액·거주기간·11호·조특 배제는 비우고 고지", () => {
    const f = form({
      sellingHouseExclusion: { isEmployeeHousing: true, freeProvisionYears: "12", isTaxSpecialExemption: true, saleDepositReceived: true, saleContractDate: "2020-01-01" },
    });
    f.assets[0] = { ...f.assets[0], acquisitionCause: "inheritance", inheritanceDate: "2014-05-05", residencePeriodMonthsAsset: "24" };
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    const row = next.houses[1];
    expect([row.id, row.isInherited, row.inheritedDate, row.officialPrice, row.regionCode, row.region]).toEqual([
      "h2", true, "2014-05-05", "500000000", GANGNAM, "capital",
    ]);
    expect([row.isEmployeeHousing, row.freeProvisionYears]).toEqual([true, "12"]);
    expect(next.assets[0].regionCode).toBe(GANGNAM);
    expect(next.assets[0].standardPriceAtTransfer).toBe("400000000");
    expect(next.contractTotalPrice).toBe("");
    expect(next.sellingHouseExclusion).toBeUndefined();
    expect(cleared).toEqual(expect.arrayContaining(["예상 양도가액", "거주기간", "공고 전 매매계약(11호)"]));
    // MHS2612-MS-21 — 5호 토글은 비우지 않고 행 5호 칩으로 옮긴다(옛 단언 「조세특례제한법 감면 중과 배제 선언」 고지는 반전)
    expect(cleared).not.toContain("조세특례제한법 감면 중과 배제 선언");
    expect(row.isUnsoldHousing).toBe(true);
  });

  it("장기임대·조특 감면 임대 — 공유 칸(임대기간·아파트)은 2호 칸 값으로 행 한 칸에", () => {
    const f = form({
      sellingHouseExclusion: {
        longTermRental: { isLongTermRental: true, rentalType: "B", rentalPeriodYears: "8", rentalStartDate: "2013-01-01", isApartment: true, isNationalSizeHousing: true },
        taxIncentiveRental: { isTaxIncentiveRental: true, rentalPeriodYears: "3", rentalStartDate: "2018-01-01", isApartment: false },
      },
    });
    const row = swapSellingHouse(f, "h2").form.houses[1];
    expect([row.isLongTermRental, row.rentalType, row.rentalPeriodYears, row.isApartment, row.isTaxIncentiveRental]).toEqual([true, "B", "8", true, true]);
    // PR-2 — 임대개시일도 같은 공유 칸(2호 값)으로 옮긴다
    expect(row.rentalStartDate).toBe("2013-01-01");
  });
});

describe("SW-3 행에만 있는 칸", () => {
  it("농어촌주택·조특 주택 수 제외 선언은 비우고 고지 · 값 없는 칸은 고지하지 않는다", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], oneHouseRuralHouse: true, countExclusion: { article: "99-4" } as never };
    const { cleared } = swapSellingHouse(f, "h2");
    expect(cleared).toEqual(expect.arrayContaining(["농어촌주택 사실(§155⑦)", "조세특례제한법 주택 수 제외 선언"]));
    expect(cleared).not.toContain("인구감소지역 사실");
  });
  it("아파트 여부는 임대 사실로 옮겨지면 고지하지 않고, 임대가 없으면 고지한다", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], isApartment: true, isLongTermRental: true, rentalType: "B" };
    expect(swapSellingHouse(f, "h2").cleared).not.toContain("아파트 여부");
    f.houses[1] = { ...f.houses[1], isApartment: true, isLongTermRental: false };
    expect(swapSellingHouse(f, "h2").cleared).toContain("아파트 여부");
  });
  it("§155① 취득 경위 — 「일반 취득」은 고지하지 않고 분양권 취득은 고지한다", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], acquisitionOrigin: "general" };
    expect(swapSellingHouse(f, "h2").cleared).toEqual(["예상 양도가액"]);
    f.houses[1] = { ...f.houses[1], acquisitionOrigin: "presale", rightAcquisitionDate: "2008-01-01" };
    expect(swapSellingHouse(f, "h2").cleared).toContain("신규 주택 취득 경위(§155① — 분양권·입주권·재건축)");
  });
  it("식별 사실만 있으면 양도가액 말고는 고지할 것이 없다", () => {
    expect(swapSellingHouse(form(), "h2").cleared).toEqual(["예상 양도가액"]);
  });
  it("팩토리 기본값이 없는 키(시드·이력 행)의 빈 값·false는 고지하지 않는다 — 실제 값만", () => {
    const f = form();
    const bare = { id: "h2", region: "capital", regionCode: GANGNAM, acquisitionDate: "2010-01-01", officialPrice: "400000000", isInherited: false, isLongTermRental: false, isApartment: false, isOfficetel: false, isUnsoldHousing: false };
    f.houses[1] = bare as HouseEntry;
    expect(swapSellingHouse(f, "h2").cleared).toEqual(["예상 양도가액"]);
    f.houses[1] = { ...bare, isSpouseOwned: true } as HouseEntry;
    expect(swapSellingHouse(f, "h2").cleared).toContain("배우자 보유·합가 사실");
  });
  it("새 양도 주택은 분리 OFF 불변식대로 토지 취득일 = 취득일", () => {
    expect(swapSellingHouse(form(), "h2").form.assets[0].landAcquisitionDate).toBe("2010-01-01");
  });
});

describe("SW-4·5", () => {
  it("[SW-4] 세대 사실(세대·양도일·권리 목록·혼인일)은 남고 다른 행·순서는 그대로", () => {
    const f = form({ isOneHousehold: true, marriageDate: "2019-01-01", presaleRights: [{ id: "r1" } as never] });
    const next = swapSellingHouse(f, "h2").form;
    expect([next.isOneHousehold, next.transferDate, next.marriageDate, next.presaleRights.length]).toEqual([true, "2021-06-01", "2019-01-01", 1]);
    expect(next.houses.map((h) => h.id)).toEqual(["h1", "h2"]);
    expect(next.houses[0]).toBe(f.houses[0]);
  });
  it("[SW-4b] MHS2612-MS-15 — 혼인 뒤 새 취득 응답은 세대 사실이라 양도 주택을 바꿔도 남는다(초기화·고지 없음)", () => {
    const f = form({ marriageDate: "2019-01-01", marriageNewAcquisition: "no" });
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    expect(next.marriageNewAcquisition).toBe("no");
    expect(cleared.join("|")).not.toContain("1세대1주택 특례 입력");
  });
  it("[SW-4c] MHS2612-MS-71 — 혼인 뒤 새 취득 응답 3상태 모두 전환 뒤 그대로 남는다", () => {
    for (const answer of ["yes", "no", "unknown"] as const) {
      const f = form({ marriageDate: "2019-01-01", marriageNewAcquisition: answer });
      expect(swapSellingHouse(f, "h2").form.marriageNewAcquisition).toBe(answer);
    }
  });
  it("[SW-6] 얕은 병합(store updateFormData)으로 덮어도 옛 양도 주택 값이 남지 않는다 — 한시 유예 나·다목", () => {
    const f = form({ gracePeriod: { basis: "na" } as never });
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    expect({ ...f, ...next }.gracePeriod).toBeUndefined();
    expect(cleared).toContain("한시 유예 나·다목 사실");
  });
  it("[SW-7] 중과 메뉴 전용 입력(양도 조합원입주권의 종전 주택의 가격)이 남아 있으면 그 이름으로 고지한다 — V-5", () => {
    const f = { ...form(), surchargeSellingRightValue: "250000000" } as OneHouseJudgmentFormData;
    expect(swapSellingHouse(f, "h2").cleared).toContain("양도 조합원입주권의 종전 주택의 가격");
  });
  it("[SW-5] 없는 행 id → 그대로", () => {
    const f = form();
    const r = swapSellingHouse(f, "nope");
    expect(r).toEqual({ form: f, cleared: [], reAnswer: [] });
    expect("blocked" in r).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SW-14 — MHS2612-MS-12 (P-05-f): D6 전환이 §155⑳ 카드 임대 호를 명부 행으로 옮긴다
//   Pre-Do(수정 전 HEAD 6541da6ec 실측): b-1·b-3 모두 전환 전 D행 [3, multi_house_3plus] · 전환 뒤 headline [2, multi_house_2] — 카드가 비어 임대 호가 집합에서 빠졌다.
// ─────────────────────────────────────────────────────────────────────────────
const SEOCHO = "1165010100";
function cardForm(td: string, dAcq: string, over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  const unit = {
    ...makeDefaultRentalUnit(), unitId: "u1", businessRegistrationDate: "2018-01-15", rentalRegistrationDate: "2018-01-15", rentalRegisteredDate: "2018-01-15",
    rentalCategory: "long_general" as const, regionCode: GANGNAM, region: "seoul-metro" as const, standardPriceAtRentalStart: "250000000",
    acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true, hasMinimum2Units: true, rentalMonths: "100", rentalInputMode: "direct" as const, requirementsConfirmed: true,
  };
  return {
    ...f, isOneHousehold: true, transferDate: td, contractTotalPrice: "1500000000",
    assets: [{
      ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "2000000000",
      residenceInputMode: "direct", residencePeriodMonthsAsset: "60",
      rentalHousingException: { ...f.assets[0].rentalHousingException, applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", phrp154_10Answer: "no" },
    }],
    houses: [{ ...createHouseEntry("d"), region: "capital", regionCode: SEOCHO, acquisitionDate: dAcq, officialPrice: "900000000", isApartment: true }],
    ...over,
  } as unknown as OneHouseJudgmentFormData;
}
async function judge(f: OneHouseJudgmentFormData) {
  const res = await surchargePOST(new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
    method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(buildMultiHouseSurchargeApiBody(f)),
  }));
  expect(res.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await res.json()).data as any;
}
/** 전환 뒤 사용자가 채우는 값 — 양도가액 + 옮긴 행의 취득일(카드에 칸이 없다 — ⑧이 요구한다)·임대개시일(덮어써서 b-1·b-3은 이동 개시일 경로를 보지 않는다 — 아래 [b-1·b-3 이동 개시일]이 본다) */
const filled = (f: OneHouseJudgmentFormData): OneHouseJudgmentFormData => ({
  ...f, contractTotalPrice: "1500000000",
  houses: f.houses.map((h) => (h.id.startsWith("rental-card-") ? { ...h, acquisitionDate: "2018-01-15", rentalStartDate: "2018-01-15" } : h)),
});
const houseErrors = (f: OneHouseJudgmentFormData) => validateAllSurchargeSteps(f).filter((e) => e.severity === "error" && e.field.startsWith("houses")).map((e) => e.field);

describe("SW-14 MHS2612-MS-12 카드 임대 호 → 명부 행 (D6)", () => {
  it.each([
    ["b-1", "2020-08-03", "2019-01-01"],
    ["b-3", "2026-07-01", "2025-01-01"],
  ])("[%s] 전환 전 행 k의 effectiveHouseCount·surchargeType = 전환 뒤 headline", async (_n, td, dAcq) => {
    const f = cardForm(td, dAcq);
    const before = await judge(f);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rowK = before.rows.houses.find((r: any) => r.houseId === "d").result;
    expect([rowK.effectiveHouseCount, rowK.surchargeType]).toEqual([3, "multi_house_3plus"]);
    const { form: next, notices } = swapSellingHouse(f, "d");
    expect(notices).toHaveLength(1);
    expect(houseErrors(next)).not.toEqual([]); // 채우기 전에는 ⑧이 취득일을 막는다
    expect(houseErrors(filled(next))).toEqual([]); // 채운 뒤에는 화면에서 도달하는 폼이다
    const after = await judge(filled(next));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it.each([
    ["1세대 아님 · 시나리오 A", "A"],
    ["1세대 아님 · 시나리오 B", "B"],
  ] as const)("[%s] 엔진 R5는 1세대가 아니면 A·B 구분 없이 카드 호를 더한다 — 옮긴다 · 전환 전 행 k = 전환 뒤 headline", async (_n, scenario) => {
    const base = cardForm("2020-08-03", "2019-01-01", { isOneHousehold: false });
    const f = { ...base, assets: [{ ...base.assets[0], rentalHousingException: { ...base.assets[0].rentalHousingException, scenario } }] } as OneHouseJudgmentFormData;
    const before = await judge(f);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rowK = before.rows.houses.find((r: any) => r.houseId === "d").result;
    expect([rowK.effectiveHouseCount, rowK.surchargeType]).toEqual([3, "multi_house_3plus"]);
    const { form: next, notices } = swapSellingHouse(f, "d");
    expect(next.houses.map((h) => h.id)).toEqual(["d", "rental-card-u1"]);
    expect(notices).toHaveLength(1);
    const after = await judge(filled(next));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([3, "multi_house_3plus"]);
  });

  // MHS2612-MS-12 (P-05-f2): 이동 행이 엔진이 고른 임대 유형·기간을 싣는다 — 10호 갈래(1호 불산입 옛 주택 + 가격 상한 초과 카드 호)
  const tenHoForm = (price: string, over: Partial<ReturnType<typeof makeDefaultRentalUnit>> = {}): OneHouseJudgmentFormData => {
    const base = cardForm("2026-07-01", "2025-01-01");
    const a0 = base.assets[0];
    const unit = { ...a0.rentalHousingException.rentalUnits[0], rentalMonths: "101", standardPriceAtRentalStart: price, ...over };
    return {
      ...base,
      // 옛 주택(양도 주택 후보가 아닌 쪽)은 지방 3억 이하 — 영 §167의3①1호 불산입. 남는 일반주택이 d 하나이면 10호, 카드 호가 더 있으면 아니다.
      assets: [{ ...a0, acquisitionDate: "2010-01-01", regionCode: JEONJU, standardPriceAtTransfer: "200000000", rentalHousingException: { ...a0.rentalHousingException, rentalUnits: [unit] } }],
    } as unknown as OneHouseJudgmentFormData;
  };
  const rowKOf = async (f: OneHouseJudgmentFormData) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (await judge(f)).rows.houses.find((r: any) => r.houseId === "d").result;

  /** 취득일만 채운다 — 임대개시일은 이동 행이 이미 싣고 있어야 ⑧을 통과한다(증여 승계 호가 아니면 ⑧은 유형을 요구하지 않는다 — MHS2612-MS-71) */
  const acqFilled = (f: OneHouseJudgmentFormData): OneHouseJudgmentFormData => ({
    ...f, contractTotalPrice: "1500000000",
    houses: f.houses.map((h) => (h.id.startsWith("rental-card-") ? { ...h, acquisitionDate: "2018-01-15" } : h)),
  });

  it("[10호 갈래 · 수정 전 실패] 가격 상한 초과 카드 호 — 전환 전 행 k = 전환 뒤 headline · 이동 행이 엔진이 고른 유형 A·임대개시일을 싣는다", async () => {
    const f = tenHoForm("700000000");
    const rowK = await rowKOf(f);
    expect([rowK.effectiveHouseCount, rowK.surchargeType]).toEqual([2, "multi_house_2"]); // 카드 호는 2호가 아니라 일반주택으로 센다
    const { form: next } = swapSellingHouse(f, "d");
    const moved = next.houses.find((h) => h.id === "rental-card-u1")!;
    expect([moved.rentalType, moved.rentalStartDate]).toEqual(["A", "2018-02-01"]); // 2026-07-01 − 101개월
    expect(houseErrors(acqFilled(next))).toEqual([]);
    const after = await judge(acqFilled(next));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it("[10호 갈래 · 안전망] 가격 상한 이내 카드 호는 2호 — 전환 전 행 k = 전환 뒤 headline (10호 배제)", async () => {
    const f = tenHoForm("250000000");
    const rowK = await rowKOf(f);
    expect([rowK.effectiveHouseCount, rowK.surchargeType]).toEqual([2, "none"]);
    const after = await judge(acqFilled(swapSellingHouse(f, "d").form));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it.each([
    ["장기일반 매입", "A", { rentalCategory: "long_general" as const }],
    ["단기 6년 매입(아파트 아님)", "H", { rentalCategory: "short_6y" as const, isApartment: false }],
    ["기존사업자", "B", { rentalCategory: "existing_business" as const }],
    ["2008~2009 미분양", "D", { rentalCategory: "unsold_08_09" as const }],
  ])("[유형] %s → 이동 행 유형 %s (엔진 후보 순서의 결정)", (_n, type, over) => {
    const f = tenHoForm("250000000", over);
    const moved = swapSellingHouse(f, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect(moved.rentalType).toBe(type);
  });

  it("[유형 · 건설임대] 장기일반 건설 → 엔진 후보 C·F 중 판정을 통과하는 쪽(통과 못 하면 첫 목 C)", () => {
    const moved = swapSellingHouse(tenHoForm("250000000", { rentalAcquisitionType: "construction" }), "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect(moved.rentalType).toBe("C");
  });

  it("[비움] 소수 개월·증여 승계 호는 임대개시일(·유형)을 지어내지 않는다", () => {
    const frac = swapSellingHouse(tenHoForm("250000000", { rentalMonths: "100.5" }), "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect([frac.rentalType, frac.rentalStartDate]).toEqual(["A", undefined]);
    const gift = swapSellingHouse(tenHoForm("250000000", { rentalSuccession: "household_gift" }), "d").form.houses.find((h) => h.id === "rental-card-gift-u1")!;
    expect([gift.rentalType, gift.rentalStartDate]).toEqual([undefined, undefined]);
    const noDate = swapSellingHouse({ ...tenHoForm("250000000"), transferDate: "" }, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect([noDate.rentalType, noDate.rentalStartDate]).toEqual([undefined, undefined]);
  });

  it.each([
    ["b-1", "2020-08-03", "2019-01-01"],
    ["b-3", "2026-07-01", "2025-01-01"],
  ])("[%s 이동 개시일] 개시일을 덮어쓰지 않아도(취득일만 채움) ⑧ 0건 · 전환 전 행 k = 전환 뒤 headline — MHS2612-MS-12", async (_n, td, dAcq) => {
    const f = cardForm(td, dAcq);
    const before = await judge(f);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rowK = before.rows.houses.find((r: any) => r.houseId === "d").result;
    const { form: next } = swapSellingHouse(f, "d");
    expect(houseErrors(acqFilled(next))).toEqual([]);
    const after = await judge(acqFilled(next));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it("[포괄양수 · 10호 갈래] 본인 등록일로 판정하는 호 — 유형 A를 싣는다 · 전 사업자 개월이 있으면 개시일은 비운다 · 전환 전 행 k = 전환 뒤 headline (MHS2612-MS-12)", async () => {
    const f = tenHoForm("700000000", { rentalSuccession: "assumption", decedentRentalMonths: "20" });
    const rowK = await rowKOf(f);
    expect([rowK.effectiveHouseCount, rowK.surchargeType]).toEqual([2, "multi_house_2"]);
    const moved = swapSellingHouse(f, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect([moved.rentalType, moved.rentalStartDate]).toEqual(["A", undefined]); // 명부는 전 사업자 개월을 더하지 않는다 — 합산분을 날짜로 옮길 수 없다
    const after = await judge(acqFilled({ ...swapSellingHouse(f, "d").form, houses: swapSellingHouse(f, "d").form.houses.map((h) => (h.id === "rental-card-u1" ? { ...h, rentalStartDate: "2018-02-01" } : h)) }));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it("[포괄양수 · 전 사업자 개월 0] 개시일도 싣는다", () => {
    const moved = swapSellingHouse(tenHoForm("700000000", { rentalSuccession: "assumption", decedentRentalMonths: "" }), "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect([moved.rentalType, moved.rentalStartDate]).toEqual(["A", "2018-02-01"]);
  });

  it("[2020.8.18. 전 멸실 답 yes] 명부에 그 칸이 없어 유형을 싣지 않는다 · 전환 전 행 k = 전환 뒤 headline (MHS2612-MS-12)", async () => {
    const f = tenHoForm("300000000", {
      businessRegistrationDate: "2015-03-01", rentalRegistrationDate: "2015-03-01", rentalRegisteredDate: "2015-03-01",
      rentalCategory: "long_general", isApartment: false, rentalMonths: "48", rentalAutoTermination: true,
      registrationCancellationDate: "2019-03-01", terminatedRegistrationType: "short_term", terminationReason: "auto", preAddendaDemolished: "yes",
    });
    const rowK = await rowKOf(f);
    const moved = swapSellingHouse(f, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect(moved.rentalType).toBeUndefined();
    const after = await judge(acqFilled(swapSellingHouse(f, "d").form));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
    // MHS2612-MS-71 — 멸실 「예」 말소 호는 ⑧이 유형을 강제하지 않는다(유형을 고르면 명부가 2호로 읽어 엔진 카드 판정과 갈린다)
    const demolished = acqFilled(swapSellingHouse(f, "d").form);
    expect(houseErrors({ ...demolished, houses: demolished.houses.map((h) => (h.id.startsWith("rental-card-") ? { ...h, rentalStartDate: h.rentalStartDate || "2015-03-01" } : h)) })).toEqual([]);
  });

  it("[증여 승계 이동 행 · MHS2612-MS-71] 전환 → ⑧이 유형 칸을 막는다 → 유형 A를 고르면 ⑧ 0건 · 전환 전 행 k = 전환 뒤 headline", async () => {
    const f = tenHoForm("700000000", {
      rentalSuccession: "household_gift", donorBusinessRegistrationDate: "2017-03-01", donorRentalRegistrationDate: "2017-03-01", donorRentalRegisteredDate: "2017-03-01",
    });
    const rowK = await rowKOf(f);
    const { form: next } = swapSellingHouse(f, "d");
    const moved = next.houses.find((h) => h.id === "rental-card-gift-u1")!;
    expect(moved.rentalType).toBeUndefined();
    expect(houseErrors({ ...acqFilled(next), houses: acqFilled(next).houses.map((h) => (h === moved ? { ...h, acquisitionDate: "2018-01-15", rentalStartDate: "2018-01-15" } : h)) })).toEqual(["houses.1.rentalType"]);
    const picked = { ...next, houses: next.houses.map((h) => (h === moved ? { ...h, rentalType: "A" as const, rentalStartOfficialPrice: "700000000", rentalStartDate: "2018-01-15" } : h)) };
    expect(houseErrors(acqFilled(picked))).toEqual([]);
    const after = await judge(acqFilled(picked));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it("[이동 행 표시가 넘어가지 않는다 · MHS2612-MS-71] 이동 행을 양도 주택으로 되돌려 바꾸면 옛 양도 주택 행은 새 id — 유형 빈칸 장기임대여도 ⑧이 막지 않는다", () => {
    const f = tenHoForm("700000000", { rentalSuccession: "household_gift" });
    const { form: next } = swapSellingHouse(f, "d");
    const giftRow = next.houses.find((h) => h.id === "rental-card-gift-u1")!;
    const ltr = { ...next, houses: next.houses.map((h) => (h === giftRow ? { ...h, isLongTermRental: true } : h)) };
    const back = swapSellingHouse(ltr, giftRow.id).form;
    const old = back.houses.find((h) => h.id.startsWith("swapped-"));
    expect(old).toBeDefined();
    expect(old!.id.startsWith("rental-card-")).toBe(false);
    expect(validateAllSurchargeSteps(back).some((e) => e.field.endsWith(".rentalType"))).toBe(false);
  });

  it("[말소 호 개시일] 말소일 기준으로 거슬러 올라간 날을 싣는다(양도일 기준이면 말소일보다 뒤가 된다)", () => {
    const f = tenHoForm("300000000", {
      businessRegistrationDate: "2015-03-01", rentalRegistrationDate: "2015-03-01", rentalRegisteredDate: "2015-03-01",
      rentalCategory: "long_general", isApartment: false, rentalMonths: "48", rentalAutoTermination: true,
      registrationCancellationDate: "2019-03-01", terminatedRegistrationType: "short_term", terminationReason: "auto", preAddendaDemolished: "no",
    });
    const moved = swapSellingHouse(f, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect(moved.rentalStartDate).toBe("2015-03-01"); // 2019-03-01 − 48개월
  });

  it("[stale 아파트 · 단기 6년] 화면이 묻지 않는 구분의 남은 isApartment는 싣지 않는다 · 전환 전 행 k = 전환 뒤 headline (MHS2612-MS-12)", async () => {
    const f = tenHoForm("250000000", {
      businessRegistrationDate: "2025-07-01", rentalRegistrationDate: "2025-07-01", rentalRegisteredDate: "2025-07-01",
      rentalCategory: "short_6y", isApartment: true, rentalMonths: "12",
    });
    const rowK = await rowKOf(f);
    const moved = swapSellingHouse(f, "d").form.houses.find((h) => h.id === "rental-card-u1")!;
    expect(moved.isApartment).toBe(false);
    const after = await judge(acqFilled(swapSellingHouse(f, "d").form));
    expect([after.headline.result.effectiveHouseCount, after.headline.result.surchargeType]).toEqual([rowK.effectiveHouseCount, rowK.surchargeType]);
  });

  it("옮긴 행은 카드가 입력한 사실과 엔진이 고른 유형·임대개시일만 싣는다 — 취득일은 빈칸(지어내지 않는다) · 카드는 비었다", () => {
    const { form: next, notices } = swapSellingHouse(cardForm("2020-08-03", "2019-01-01"), "d");
    const moved = next.houses.filter((h) => h.id === "rental-card-u1");
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({
      isLongTermRental: true, isRegisteredRental: true, region: "capital", regionCode: GANGNAM, acquisitionDate: "",
      businessRegistrationDate: "2018-01-15", rentalRegistrationDate: "2018-01-15", rentIncreaseUnder5Pct: true, rentalStartOfficialPrice: "250000000",
    });
    expect([moved[0].rentalType, moved[0].rentalStartDate]).toEqual(["A", "2012-04-03"]); // MHS2612-MS-12 — 2020-08-03 − 카드 100개월(카드 입력 그대로)
    expect(next.assets[0].rentalHousingException?.applyException).toBe(false);
    expect(notices![0]).toContain("소득세법 시행령 §155⑳");
    expect(notices![0]).toContain("1호");
  });

  it("옮기지 않는 경우 — 1세대 시나리오 B · 미등기 · 명부에 「장기임대」 표시 행(엔진이 카드 호를 더하지 않는다: 옮기면 이중 계상) · 카드 없음", () => {
    const base = cardForm("2020-08-03", "2019-01-01");
    const ids = (f: OneHouseJudgmentFormData) => swapSellingHouse(f, "d");
    const asB = { ...base, assets: [{ ...base.assets[0], rentalHousingException: { ...base.assets[0].rentalHousingException, scenario: "B" as const } }] };
    expect(ids(asB).notices).toBeUndefined();
    expect(ids(asB).form.houses.map((h) => h.id)).toEqual(["d"]);
    expect(ids({ ...base, isUnregistered: true } as OneHouseJudgmentFormData).notices).toBeUndefined();
    const marked = { ...base, houses: [...base.houses, { ...createHouseEntry("r"), isLongTermRental: true, acquisitionDate: "2016-01-01" }] };
    expect(ids(marked).notices).toBeUndefined();
    expect(ids(form()).notices).toBeUndefined();
  });
});

describe("SW-15 MHS2612-MS-23 사원용 제공 상태 — 두 칸이 행 ↔ 양도 주택으로 옮겨진다", () => {
  it("양도 주택 → 행 → 양도 주택: 제공 중 / 그만둔 날 보존", () => {
    for (const state of [{ employeeHousingInUse: true }, { employeeHousingEndDate: "2020-01-01" }]) {
      const f = form({ sellingHouseExclusion: { isEmployeeHousing: true, freeProvisionYears: "3", ...state } });
      const toRow = swapSellingHouse(f, "h2").form;
      expect(toRow.houses[1]).toMatchObject({ isEmployeeHousing: true, freeProvisionYears: "3", ...state });
      const back = swapSellingHouse(toRow, "h2").form;
      expect(back.sellingHouseExclusion).toMatchObject({ isEmployeeHousing: true, freeProvisionYears: "3", ...state });
    }
  });
});

describe("SW-16 MHS2612-MS-05 양도 주택 9호 단서·12호 가·나목 칸 — 행 ↔ 양도 주택", () => {
  const facts = { smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isUnsoldNewHouse: false, isApartment: true };
  it("양도 주택 → 행 → 양도 주택: 12호 사실 5칸 + 9호 「예」·「아니오」 보존 · 「모름」은 비우고 고지", () => {
    for (const answer of ["yes", "no"] as const) {
      const f = form({ sellingHouseExclusion: { ...facts, redevelopmentZoneAnswer: answer } });
      const toRow = swapSellingHouse(f, "h2").form;
      expect(toRow.houses[1]).toMatchObject({
        acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: true, isRedevelopmentZone: answer === "yes",
      });
      const back = swapSellingHouse(toRow, "h2").form.sellingHouseExclusion;
      expect(back).toMatchObject({ smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isApartment: true });
      // 행 → 양도: 「예」만 옮긴다(행 false는 「안 건드림」과 같아 비운다 — 「아니오」 답은 왕복에서 다시 묻는다)
      expect(back?.redevelopmentZoneAnswer).toBe(answer === "yes" ? "yes" : undefined);
    }
    const unknown = swapSellingHouse(form({ sellingHouseExclusion: { redevelopmentZoneAnswer: "unknown" } }), "h2");
    expect(unknown.form.houses[1].isRedevelopmentZone).toBeUndefined();
    expect(unknown.cleared.join("\n")).toContain("정비구역·사업시행구역 소재 「모름」 답");
  });
  it("[MHS2612-MS-71] 준공 후 미분양 칸 — 「예」는 왕복에서 보존, false·undefined는 양도 칸(2상태 칩)에서 같은 「아니오」 상태", () => {
    for (const unsold of [true, false]) {
      const f = form({ sellingHouseExclusion: { ...facts, isUnsoldNewHouse: unsold } });
      const toRow = swapSellingHouse(f, "h2").form;
      expect(toRow.houses[1].isUnsoldNewHouse).toBe(unsold);
      // 양도 칸 읽기는 `=== true`(SellingHouseSmallHouseFactsSection) — false·undefined 표현 차이는 고정하지 않는다
      expect(swapSellingHouse(toRow, "h2").form.sellingHouseExclusion?.isUnsoldNewHouse === true).toBe(unsold);
    }
  });
  it("토글이 꺼진 양도 주택의 12호 칸 값은 행으로 옮기지 않는다 · 2호 선언이 켜져 있으면 12호 아파트 칸은 옮기지 않는다(2호 칸 값이 행에 간다)", () => {
    const off = swapSellingHouse(form({ sellingHouseExclusion: { acquisitionPrice: "1", exclusiveArea: "2" } }), "h2").form.houses[1];
    expect([off.acquisitionPrice, off.exclusiveArea]).toEqual(["", ""]);
    const rental = swapSellingHouse(
      form({ sellingHouseExclusion: { ...facts, isApartment: false, longTermRental: { isLongTermRental: true, rentalType: "B", isApartment: true } } }),
      "h2",
    ).form.houses[1];
    expect(rental.isApartment).toBe(true);
  });
  it("행 → 양도 「예」 전환은 사업시행자 양도 예외 안내를 notices로 낸다 · 값이 없으면 내지 않는다", () => {
    const f = form();
    // 새 양도 주택이 9호 범위 안(양도 당시 기준시가 1억 이하)일 때만 낸다 — 범위 밖이면 바꿀 칸이 화면에 없다(MS-05 보완)
    f.houses[1] = { ...f.houses[1], isRedevelopmentZone: true, officialPrice: "90000000" };
    expect(swapSellingHouse(f, "h2").notices?.join("")).toContain("주거환경개선사업 구역 주택을 그 사업시행자에게 양도하는 경우라면 「아니오」로 바꾸세요");
    f.houses[1] = { ...f.houses[1], officialPrice: "400000000" };
    expect(swapSellingHouse(f, "h2").notices).toBeUndefined();
    expect(swapSellingHouse(form(), "h2").notices).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// P-08-a — MHS2612-MS-71 · MS-21 · MS-50 · MS-77
// ─────────────────────────────────────────────────────────────────────────────
const norm = (v: unknown) => (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0) ? null : v);

describe("SW-1b MHS2612-MS-71 BOOL 키 false·undefined 변형 왕복", () => {
  it.each([false, undefined])("BOOL 키 = %s (게이트 3개는 true) — meaningful 정규화 후 왕복 같다 · 막히지 않는다", (fill) => {
    const row = createHouseEntry("h1") as unknown as Record<string, unknown>;
    for (const k of carriedKeys) row[k] = BOOL.test(k) ? fill : `v-${k}`;
    // 게이트: 끄면 종속 문자열 키(`inheritedDate`·`rentalType` 등)가 변환에서 빠진다
    Object.assign(row, { isInherited: true, isLongTermRental: true, isTaxIncentiveRental: true, regionCode: JEONJU, acquisitionDate: "2012-03-04", officialPrice: "250000000" });
    // 피상속인 세대는 별도세대로 명시한다 — 표시 없는 false·undefined는 「모름」으로 읽혀 P-08-d부터 전환이 막힌다
    Object.assign(row, { decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true });
    const f0 = form({ houses: [row as unknown as HouseEntry] });
    const r1 = swapSellingHouse(f0, "h1");
    expect("blocked" in r1).toBe(false);
    expect(r1.form).not.toBe(f0);
    const r2 = swapSellingHouse(r1.form, "h1");
    expect("blocked" in r2).toBe(false);
    expect(r2.form).not.toBe(r1.form);
    const back = r2.form.houses[0] as unknown as Record<string, unknown>;
    expect(carriedKeys.filter((k) => JSON.stringify(norm(back[k])) !== JSON.stringify(norm(row[k])))).toEqual([]);
  });
});

describe("SW-8 MHS2612-MS-21 5호 상호 이동", () => {
  const spec = (over: Record<string, unknown> = {}) => ({ kind: "special", special: { article: "unsold_99_2", houseAcquisitionDate: "", houseContractDate: "2013-06-01", isNationalHousing: false, requirementsConfirmed: true, ...over } });
  const fx = (houseOver: Partial<HouseEntry>, over: Partial<OneHouseJudgmentFormData> = {}) => {
    const f = form({ transferDate: "2026-07-01", ...over });
    f.houses[1] = { ...f.houses[1], acquisitionDate: "2013-08-01", ...houseOver } as HouseEntry;
    return f;
  };
  it("[21-2] 행 5호 칩 → 양도 주택 5호 토글 · 「미분양주택 여부」 고지 없음 · 5호 없는 행은 키를 만들지 않는다(짝)", () => {
    const on = swapSellingHouse(fx({ isUnsoldHousing: true }), "h2");
    expect(on.form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
    expect(on.cleared).not.toContain("미분양주택 여부");
    expect(on.reAnswer).toEqual([]);
    const off = swapSellingHouse(fx({}), "h2");
    expect(off.form.sellingHouseExclusion).toBeUndefined();
  });
  it("[21-4·21-7] 양도 주택 5호 토글 → 행 5호 칩 · 「조세특례제한법 감면 중과 배제 선언」 고지 없음 · §77 확인 문장이 reAnswer로 · 토글 OFF면 없음(짝)", () => {
    const on = swapSellingHouse(fx({}, { sellingHouseExclusion: { isTaxSpecialExemption: true } }), "h2");
    expect(on.form.houses[1].isUnsoldHousing).toBe(true);
    expect(on.cleared).not.toContain("조세특례제한법 감면 중과 배제 선언");
    expect(on.reAnswer).toHaveLength(1);
    expect(on.reAnswer[0]).toContain("조특법 §77");
    expect(on.reAnswer[0]).toContain("보유 주택 편집에서 끄세요");
    const off = swapSellingHouse(fx({}, { sellingHouseExclusion: { isEmployeeHousing: true } }), "h2");
    expect(off.form.houses[1].isUnsoldHousing).toBeFalsy();
    expect(off.reAnswer).toEqual([]);
  });
  it("[21-6] 왕복 — 행 5호 칩 → 양도 → 행: 보존 · 양도 토글 → 행 → 양도: 보존", () => {
    const once = swapSellingHouse(fx({ isUnsoldHousing: true }), "h2").form;
    expect(swapSellingHouse(once, "h2").form.houses[1].isUnsoldHousing).toBe(true);
    const toRow = swapSellingHouse(fx({}, { sellingHouseExclusion: { isTaxSpecialExemption: true } }), "h2").form;
    expect(swapSellingHouse(toRow, "h2").form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
  });
  it("[21-8] ⑥ 확인된 5호 선언 행 → 5호 토글 · 선언은 비우고 고지", () => {
    const r = swapSellingHouse(fx({ countExclusion: spec() as never }), "h2");
    expect(r.form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
    expect(r.cleared).toContain("조세특례제한법 주택 수 제외 선언");
  });
  it("[21-9] 요건 미확인·3호 조문·양도일 없음은 5호로 잇지 않는다(모름 = 불성립)", () => {
    const row3 = fx({ countExclusion: spec({ article: "rental_97_2", houseRentalStartDate: "2013-09-01" }) as never }).houses[1];
    const decls = mapSpecialHouseExclusionsToEngine(rowSpecialHouseExclusions([row3], "2026-07-01", "housing") as Parameters<typeof mapSpecialHouseExclusionsToEngine>[0]);
    expect(decls).toHaveLength(1);
    expect(meetsSpecialHouseReductionRequirements(decls[0], toOptionalDate("2026-07-01") as Date)).toBe(true);
    for (const [h, over] of [
      [{ countExclusion: spec({ requirementsConfirmed: false }) as never }, {}],
      // 요건을 갖춘 3호 시료 — 요건이 아니라 조문 때문에 막힌다(아래 단언이 요건 충족을 고정)
      [{ countExclusion: spec({ article: "rental_97_2", houseRentalStartDate: "2013-09-01" }) as never }, {}],
      [{ countExclusion: spec() as never }, { transferDate: "" }],
    ] as [Partial<HouseEntry>, Partial<OneHouseJudgmentFormData>][]) {
      expect(swapSellingHouse(fx(h, over), "h2").form.sellingHouseExclusion?.isTaxSpecialExemption).toBeUndefined();
    }
  });
});

describe("SW-10 MHS2612-MS-71 양도 주택 배제 사실 처분 표", () => {
  const sameKeys = Object.entries(SELLING_EXCLUSION_DISPOSITION).filter(([, d]) => d === "same").map(([k]) => k).sort();
  it("표의 「same」 키 집합 = SAME_NAME_EXCLUSION_KEYS + SMALL_NEW_HOUSE_KEYS", () => {
    expect(sameKeys).toEqual([...SAME_NAME_EXCLUSION_KEYS, ...SMALL_NEW_HOUSE_KEYS].sort());
  });
  it("양도 → 행 → 양도 왕복에서 「same」 키 값 보존", () => {
    const se = {
      isMortgageExecution: true, isEmployeeHousing: true, freeProvisionYears: "11", employeeHousingInUse: true, employeeHousingEndDate: "2020-01-01",
      isDayCareCenter: true, dayCareOperationYears: "6", dayCareEndDate: "2020-02-01", dayCareInUse: true,
      isUnavoidableReason: true, unavoidableResidenceYears: "3", unavoidableReasonResolvedDate: "2019-01-01", unavoidableReasonUnresolved: true,
      acquisitionOfficialPrice: "200000000", isLitigationHousing: true, litigationAcquisitionDate: "2018-01-01", litigationPending: true,
      smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isUnsoldNewHouse: true,
    };
    const toRow = swapSellingHouse(form({ sellingHouseExclusion: se }), "h2").form;
    const back = swapSellingHouse(toRow, "h2").form.sellingHouseExclusion as Record<string, unknown>;
    expect(sameKeys.filter((k) => JSON.stringify(back[k]) !== JSON.stringify((se as Record<string, unknown>)[k]))).toEqual([]);
  });
  it("카드 임대 호가 있는 폼 전환 — notices 1건 · cleared에 그 문장이 섞이지 않는다(P-05 SW-14 짝)", () => {
    const { notices, cleared } = swapSellingHouse(cardForm("2020-08-03", "2019-01-01"), "d");
    expect(notices).toHaveLength(1);
    expect(cleared.filter((c) => c.includes("장기임대 등록주택"))).toEqual([]);
  });
  it("문자열 처분은 값이 있을 때만 고지 · ConditionalNotice(9호 「모름」)는 noticeWhen이 참일 때만", () => {
    expect(swapSellingHouse(form({ sellingHouseExclusion: { saleDepositReceived: true } }), "h2").cleared).toContain("공고 전 매매계약(11호)");
    expect(swapSellingHouse(form({ sellingHouseExclusion: { saleDepositReceived: false } }), "h2").cleared).not.toContain("공고 전 매매계약(11호)");
    const label = "정비구역·사업시행구역 소재 「모름」 답(보유 주택 칩에는 「모름」이 없습니다)";
    expect(swapSellingHouse(form({ sellingHouseExclusion: { redevelopmentZoneAnswer: "unknown" } }), "h2").cleared).toContain(label);
    for (const a of ["yes", "no"] as const) {
      expect(swapSellingHouse(form({ sellingHouseExclusion: { redevelopmentZoneAnswer: a } }), "h2").cleared).not.toContain(label);
    }
  });
});

describe("SW-11 MHS2612-MS-77 KEEP_FORM_KEYS 전수 단언(비트리거 전환)", () => {
  const KEEP_SAMPLE = {
    isOneHousehold: true, transferDate: "2021-06-01", presaleRights: [{ id: "r1" }], marriageDate: "2019-01-01", marriageNewAcquisition: "yes",
    parentalCareMergeDate: "2018-01-01", parentalCareParentAge: "over_60", transferorNonResident: true, nonResidentPeriod: true,
    nonResidentStartDate: "2016-01-01", residentFromDate: "2018-01-01", legacyHouseCountPrecedence: true,
  } satisfies Record<(typeof KEEP_FORM_KEYS)[number], unknown>;
  it("KEEP 키 전부 의미 있는 값 → 전환 뒤 그대로 · 「1세대1주택 특례 입력」 고지 없음", () => {
    expect(Object.keys(KEEP_SAMPLE).sort()).toEqual([...KEEP_FORM_KEYS].sort());
    const f = form(KEEP_SAMPLE as unknown as Partial<OneHouseJudgmentFormData>);
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    expect(KEEP_FORM_KEYS.filter((k) => JSON.stringify(next[k]) !== JSON.stringify((KEEP_SAMPLE as Record<string, unknown>)[k]))).toEqual([]);
    expect(cleared).not.toContain("1세대1주택 특례 입력");
  });
});

describe("SW-13 MHS2612-MS-50 비운 입력 고지 라벨", () => {
  const base = "1세대1주택 특례 입력";
  const withForm = (over: Record<string, unknown>) => swapSellingHouse(form(over as Partial<OneHouseJudgmentFormData>), "h2").cleared;
  it("[50-1·50-2] 조정대상지역 칸(양도 당시·취득 당시) → 「조정대상지역(직접 선택)」", () => {
    for (const key of ["isRegulatedArea", "wasRegulatedAtAcquisition"]) {
      const c = withForm({ [key]: true });
      expect(c).toContain("조정대상지역(직접 선택)");
      expect(c).not.toContain(base);
    }
  });
  it("[50-1·50-2 Touched] 직접 선택 표시 키만 남아도 같은 라벨", () => {
    for (const key of ["isRegulatedAreaTouched", "wasRegulatedAtAcquisitionTouched"]) {
      const c = withForm({ [key]: true });
      expect(c).toContain("조정대상지역(직접 선택)");
      expect(c).not.toContain(base);
    }
  });
  it("[50-3] 주소 조회 표시는 화면 상태라 고지하지 않는다", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], addressLookupFilled: true };
    expect(swapSellingHouse(f, "h2").cleared).toEqual(["예상 양도가액"]);
  });
  it("[50-4] 공동상속·재상속·증여 사실 라벨 · 별도세대 답은 고지하지 않는다(자산으로 옮김)", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], isInherited: true, inheritedDate: "2014-01-01", isCoInherited: true, isLargestCoInheritedShareholder: true, reInheritedFromSeparateHousehold: true, decedentHouseholdSeparate: true };
    const { cleared, form: next } = swapSellingHouse(f, "h2");
    expect(cleared).toContain("공동상속 지분(최대 지분 상속인 여부)");
    expect(cleared).toContain("상속 주택 세부(재상속·증여 사실)");
    expect(cleared.join("|")).not.toContain("1세대1주택 판정 칸");
    expect(cleared).not.toContain("피상속인 세대 답(동일·별도 세대)");
    expect(next.assets[0].decedentSameHouseholdBeforeInheritance).toBe(false);
  });
  it("[50-5] 그 주택에 거주한 상태로 거주자가 됨 → 전용 라벨", () => {
    const c = withForm({ nonResidentResidedAtConversion: true });
    expect(c).toContain("비거주자 사실(그 주택에 거주한 상태로 거주자가 됨)");
    expect(c).not.toContain(base);
  });
  it("[50-6] 잔금 전 멸실 특약 → 전용 라벨", () => {
    const c = withForm({ demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: "2021-01-01" });
    expect(c).toContain("잔금 전 멸실 특약");
    expect(c).not.toContain(base);
  });
});

describe("SW-12 MHS2612-Q1 파는 사람이 바뀌는 전환", () => {
  const MARRIED = { marriageDate: "2020-01-01" } as Partial<OneHouseJudgmentFormData>;
  const h = (id: string, over: Partial<HouseEntry> = {}): HouseEntry => ({ ...createHouseEntry(id), regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "400000000", ...over });
  const RIGHT = { id: "r1", type: "presale_right", acquisitionDate: "2021-02-01", region: "capital", spouseHeldAtTransfer: "yes", isSpouseOwned: true } as const;
  const sideRe = /합가 전 보유자/;
  const personRe = /양도하는 사람이 바뀌었습니다/;
  const periodRe = /양도하는 주택이 바뀌었습니다/;

  it("[Q1-1] 합가 문맥 없음 · 배우자 보유 응답 없음 → 다른 행 객체 그대로(toBe) · reAnswer 없음", () => {
    const f = form({ houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2")] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toBe(f.houses[0]);
    expect(r.reAnswer).toEqual([]);
  });
  it("[Q1-2] 양도자 쪽 h1 전환(비트리거) → h2 응답 유지 · 재답 문장 없음", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true })] });
    const r = swapSellingHouse(f, "h1");
    expect(r.form.houses[1]).toBe(f.houses[1]);
    expect(r.reAnswer.some((m) => sideRe.test(m))).toBe(false);
  });
  it("[Q1-3] 배우자 쪽 h2 전환 → 다른 행의 쪽·배우자 보유가 비워지고(행 팩토리 기본값 isSpouseOwned false) 재답 문장이 뜬다", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "no" }), h("h2", { mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toMatchObject({ id: "h1", mergeOrigin: undefined, spouseHeldAtTransfer: undefined, isSpouseOwned: false });
    expect(r.reAnswer.filter((m) => sideRe.test(m))).toHaveLength(1);
    expect(r.reAnswer.join()).toContain("양도일 현재 배우자 보유");
  });
  it("[Q1-3 짝] 트리거인데 비울 답이 하나도 없으면 재답 문장은 없다", () => {
    const f = form({ ...MARRIED, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(f, "h2").reAnswer.some((m) => sideRe.test(m))).toBe(false);
  });
  it("[Q1-6] 합가 전 보유자는 양도자 쪽이지만 배우자 보유 「예」인 행 → 트리거", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "no" }), h("h2", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "yes" })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toMatchObject({ mergeOrigin: undefined, spouseHeldAtTransfer: undefined });
  });
  it("[Q1-6 짝] 배우자 보유 「아니오」·「모름」·미응답은 비트리거", () => {
    for (const v of ["no", "unknown", undefined] as const) {
      const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "seller_side", spouseHeldAtTransfer: v })] });
      expect(swapSellingHouse(f, "h2").form.houses[0]).toBe(f.houses[0]);
    }
  });
  it("[Q1-7] 분양권 행 배우자 보유 응답 → 비움(권리 팩토리 기본은 키 없음) · 같은 양도자면 그대로", () => {
    const f = form({ ...MARRIED, presaleRights: [RIGHT as never], houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.presaleRights[0]).toMatchObject({ id: "r1", type: "presale_right", acquisitionDate: "2021-02-01", spouseHeldAtTransfer: undefined, isSpouseOwned: undefined });
    expect(r.reAnswer.filter((m) => sideRe.test(m))).toHaveLength(1);
    const same = form({ ...MARRIED, presaleRights: [RIGHT as never], houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "seller_side" })] });
    expect(swapSellingHouse(same, "h2").form.presaleRights[0]).toBe(same.presaleRights[0]);
  });
  it("[Q1-8] 동거봉양 합친 가족 쪽(단일)·나중에 합친 쪽(이중) 행도 트리거", () => {
    const single = form({ parentalCareMergeDate: "2020-01-01", houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(single, "h2").form.houses[0].mergeOrigin).toBeUndefined();
    const dual = form({ marriageDate: "2019-01-01", parentalCareMergeDate: "2020-06-01", houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "second_merge_side" })] });
    expect(swapSellingHouse(dual, "h2").form.houses[0].mergeOrigin).toBeUndefined();
  });
  it("[Q1-10] 트리거 + 비거주자 「예」 → 값은 그대로 · 양도자 변경 문장 1건 (기간만 「예」여도)", () => {
    for (const nr of [{ transferorNonResident: true }, { nonResidentPeriod: true }]) {
      const f = form({ ...MARRIED, ...nr, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] } as Partial<OneHouseJudgmentFormData>);
      const r = swapSellingHouse(f, "h2");
      expect(r.reAnswer.filter((m) => personRe.test(m))).toHaveLength(1);
      expect(r.reAnswer.some((m) => periodRe.test(m))).toBe(false);
      expect(r.form).toMatchObject(nr);
    }
  });
  it("[Q1-11] 트리거 + 비거주자 두 칸 모두 아니오 → 비거주자 문장 없음", () => {
    const f = form({ ...MARRIED, transferorNonResident: false, nonResidentPeriod: false, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(f, "h2").reAnswer.some((m) => personRe.test(m) || periodRe.test(m))).toBe(false);
  });
  it("[Q1-12] 비트리거 + 보유 중 비거주 기간 → 새 양도 주택 기준 문장 · 사실 칸은 「비거주자 사실」로 고지", () => {
    const f = form({ nonResidentPeriod: true, nonResidentResidedAtConversion: true, houses: [h("h1"), h("h2")] } as Partial<OneHouseJudgmentFormData>);
    const r = swapSellingHouse(f, "h2");
    expect(r.reAnswer.filter((m) => periodRe.test(m))).toHaveLength(1);
    expect(r.reAnswer.some((m) => personRe.test(m))).toBe(false);
    expect(r.cleared).toContain("비거주자 사실(그 주택에 거주한 상태로 거주자가 됨)");
    const none = swapSellingHouse(form({ houses: [h("h1"), h("h2")] }), "h2");
    expect(none.reAnswer.some((m) => periodRe.test(m))).toBe(false);
  });
});

describe("SW-9 MHS2612-MS-22 피상속인 세대 A2", () => {
  const inh = (over: Partial<HouseEntry>): HouseEntry => ({ ...createHouseEntry("h2"), regionCode: GANGNAM, acquisitionDate: "2023-01-01", isInherited: true, inheritedDate: "2023-01-01", officialPrice: "400000000", ...over });
  const PATHS: [string, Partial<HouseEntry>][] = [
    ["① 모름 표시", { decedentHouseholdUnknown: true }],
    ["② 세 키 모두 없는 미답", { decedentSameHouseholdAtInheritance: undefined, decedentHouseholdUnknown: undefined, decedentHouseholdSeparate: undefined }],
    ["③ 표시 없는 낡은 false", { decedentSameHouseholdAtInheritance: false }],
  ];
  it.each(PATHS)("[22-4 %s] 막힌다: 같은 폼 참조 · cleared·reAnswer 빈 배열 · blocked 문구 = swapBlockedReason", (_n, over) => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh(over)] });
    const r = swapSellingHouse(f0, "h2");
    expect(r.form).toBe(f0);
    expect(r.cleared).toEqual([]);
    expect(r.reAnswer).toEqual([]);
    expect(r.blocked).toBe(swapBlockedReason(f0.houses[1]));
    expect(r.blocked).toContain("이 주택으로 바꿔 판정할 수 없습니다");
    expect("notices" in r).toBe(false);
  });
  it("[22-4 짝] 별도세대·동일세대 답과 상속이 아닌 행은 막지 않는다 · SW-1 변형 시료(별도세대 명시)는 막히지 않는다", () => {
    expect(swapBlockedReason(inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false }))).toBeNull();
    expect(swapBlockedReason(inh({ decedentSameHouseholdAtInheritance: true }))).toBeNull();
    expect(swapBlockedReason({ ...inh({}), isInherited: false })).toBeNull();
    expect("blocked" in swapSellingHouse(form({ houses: [inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false })] }), "h2")).toBe(false);
  });
  it("[22-2] 행 별도세대 → 양도 주택 false · 고지에 피상속인 세대 문구 없음 · 다시 행으로 오면 미답(모름) + reAnswer 문장", () => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false })] });
    const once = swapSellingHouse(f0, "h2");
    expect(once.form.assets[0].decedentSameHouseholdBeforeInheritance).toBe(false);
    expect(once.cleared.join("|")).not.toContain("피상속인 세대 답");
    expect(once.reAnswer).toEqual([]);
    const back = swapSellingHouse(once.form, "h2");
    expect(decedentHouseholdAnswer(back.form.houses[1])).toBeUndefined();
    expect(back.reAnswer.some((m) => m.includes("피상속인 세대") && m.includes("별도세대"))).toBe(true);
  });
  it("[22-3·22-6] 행 동일세대 → 양도 주택 true → 행: 동일세대 leaf · 동거봉양 예외 보존 · reAnswer 없음 · 비동일이면 예외 비움", () => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh({ decedentSameHouseholdAtInheritance: true, parentalCareMergeInheritedHouse: true })] });
    const once = swapSellingHouse(f0, "h2");
    expect(once.form.assets[0].decedentSameHouseholdBeforeInheritance).toBe(true);
    const back = swapSellingHouse(once.form, "h2");
    expect(back.form.houses[1]).toMatchObject({ decedentSameHouseholdAtInheritance: true, parentalCareMergeInheritedHouse: true });
    expect(decedentHouseholdAnswer(back.form.houses[1])).toBe("same");
    expect(back.reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(false);
    const f1 = form();
    f1.assets[0] = { ...f1.assets[0], acquisitionCause: "inheritance", inheritanceDate: "2023-01-01", decedentSameHouseholdBeforeInheritance: false, parentalCareMergeInheritedHouse: true };
    const off = swapSellingHouse(f1, "h2").form.houses[1];
    expect([off.parentalCareMergeInheritedHouse, off.decedentSameHouseholdAtInheritance, off.decedentHouseholdUnknown, off.decedentHouseholdSeparate]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("[22-5] 상속이 아닌 양도 주택은 피상속인 세대 문장이 없다(짝)", () => {
    expect(swapSellingHouse(form(), "h2").reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(false);
  });
});
