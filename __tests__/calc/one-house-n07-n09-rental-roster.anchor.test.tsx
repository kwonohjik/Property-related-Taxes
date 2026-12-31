/**
 * anchor — 1세대1주택 리뷰 N-07(Q-8) · N-09(Q-1).
 *
 * - N-07: 명부의 「장기임대 등록주택」 행이 ⑳ 카드 호 수보다 많으면 ⑧이 막는다(요건을 판정하지 않은 주택이 주택 수에서 빠지지 않게).
 * - N-09: ⑳ + §155⑥1호(국가유산)·⑧(수도권 밖 부득이) 겹침은 인정하고 「확인 필요」를 고지한다(정면 해석 없음 — ⑦과 같은 문형).
 */
import { describe, it, expect } from "vitest";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, withToday } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";
import { judgeAndRender } from "./_one-house-pr12a-judge-view";

const unit = {
  unitId: "b",
  businessRegistrationDate: "2023-02-01",
  rentalRegistrationDate: "2023-02-01",
  rentalRegisteredDate: "2023-02-01",
  rentalCategory: "long_general",
  rentalAcquisitionType: "purchase",
  isApartment: false,
  region: "seoul-metro",
  standardPriceAtRentalStart: "250000000",
  acquisitionOfficialPrice: "250000000",
  isNationalSizeHousing: true,
  hasMinimum2Units: true,
  rentalMonths: "16",
  requirementsConfirmed: true,
};
const row = (id: string, extra: object) => ({
  id,
  region: "capital",
  acquisitionDate: "2007-01-01",
  officialPrice: "250000000",
  isApartment: false,
  acquisitionOrigin: "general",
  ...extra,
});
const rentalRow = (id: string) => row(id, { isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "250000000" });
const heritageRow = row("c1", { oneHouseCulturalHeritage: true });
const uocRow = row("u1", {
  oneHouseUnavoidableOutsideCapital: true,
  unavoidableOutsideCapitalReason: "work",
  unavoidableOutsideCapitalUnresolved: true,
  regionCode: "4311110100",
  addressRoad: "충청북도 청주시 상당구 상당로 1",
});

const mk = (houses: object[], price = "1000000000"): RulingCase =>
  ({
    id: "n0709",
    docNo: "",
    docDate: "",
    basis: "era",
    today: "2024-06-02",
    summary: "",
    form: {
      isOneHousehold: true,
      transferDate: "2024-06-01",
      contractTotalPrice: price,
      houses,
      asset: {
        assetKind: "housing",
        acquisitionDate: "2015-01-01",
        fixedAcquisitionPrice: "500000000",
        addressJibun: "서울특별시 종로구 청운동 1",
        residenceInputMode: "direct",
        residencePeriodMonthsAsset: "60",
        rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none" },
      },
    },
  }) as never;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const textOf = (v: any) => `${v.text}\n${JSON.stringify(v.data)}`;
async function calc(c: RulingCase) {
  let r: Awaited<ReturnType<typeof runCalc>> | undefined;
  await withToday(c.today, async () => {
    r = await runCalc(handoff(buildCaseForm(c)));
  });
  return r!;
}

describe("N-07 — 명부 「장기임대」 행 수 > ⑳ 카드 호 수", () => {
  it("행 2개 · 카드 1호 → 판정 메뉴 ⑧·계산기 ⑧이 막는다", async () => {
    const c = mk([rentalRow("r1"), rentalRow("r2")]);
    const v = await judgeAndRender(c);
    expect(v.issues.some((x: string) => x.startsWith("error") && x.includes("2채") && x.includes("1호"))).toBe(true);
    const r = await calc(c);
    expect(r.issues.some((x) => String(x).includes("2채") && String(x).includes("1호"))).toBe(true);
  });
  it("행 1개 · 카드 1호 → 막지 않는다", async () => {
    const v = await judgeAndRender(mk([rentalRow("r1")]));
    expect(v.issues.filter((x: string) => x.startsWith("error"))).toEqual([]);
    expect(v.isExempt).toBe(true);
  });
});

describe.each([
  ["§155⑥ 국가유산주택", heritageRow, "§155⑥"],
  ["§155⑧ 수도권 밖 부득이 주택", uocRow, "§155⑧"],
])("N-09 — ⑳ + %s", (_n, other, clause) => {
  it("판정 메뉴: 비과세 + 「확인 필요」 고지", async () => {
    const v = await judgeAndRender(mk([other]));
    expect(v.issues.filter((x: string) => x.startsWith("error"))).toEqual([]);
    expect(v.isExempt).toBe(true);
    expect(textOf(v)).toContain("해석이 확인되지 않았습니다");
    expect(textOf(v)).toContain(clause);
  });
  it("계산기: 세액 0 + 「확인 필요」 고지", async () => {
    const r = await calc(mk([other]));
    expect(r.issues).toEqual([]);
    const s = JSON.stringify(r);
    expect(s).toContain("해석이 확인되지 않았습니다");
  });
  it("계산기 15억(고가주택 부분과세 — STEP 2.5) 경고에도 고지가 실린다", async () => {
    const r = await calc(mk([other], "1500000000"));
    expect(r.issues).toEqual([]);
    expect(r.isExempt).toBe(false);
    expect((r.warnings as string[]).filter((w) => w.includes("해석이 확인되지 않았습니다"))).toHaveLength(1);
  });
});
