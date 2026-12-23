/**
 * N-01 anchor (2026-12-22 1주택 판정기 리뷰) — 계산기 §155⑳ 경로(STEP 2.5)도 「소득세법」 §89②를 거친다.
 *
 * 영 §155⑳은 거주주택을 「국내에 1개의 주택을 소유하고 있는 것으로 보아 제154조제1항을 적용한다」 — §89② 단서의 예외(영 §156의2③~⑪ ·
 * §156의3②~⑧)가 아니다. 사전-2025-법규재산-1048(법규과-2883, 2025.12.11.): ⑳과 §156의2④ 각 호 요건을 함께 갖춰야 한다 ·
 * 부동산거래관리과-16(2013.1.11.) 「3년 이내」 양도가 조건.
 *
 * 종전 계산기는 ⑳ 충족이면 §89②를 보지 않고 비과세로 반환했다(10억 43,901,000 → 0 · 15억 128,766,000 → 12,012,000 — mock 세율).
 * 판정 메뉴(단계 6.55)는 같은 사실을 과세로 판정했다.
 *
 * 명부에 「장기임대」 행이 있으면 STEP 1 판정은 그 행을 센 것이라(2주택 + 권리) 그대로 쓰면 3년 이내 양도까지 배제된다 — 판정 메뉴 단계 6.55와
 * 같이 그 행을 뺀 입력으로 §89②를 다시 판정한다.
 * Q-9(사용자 결정 2026-12-23 — 표1 통일): ⑳ 요건은 섰으나 §89②로 막힌 거주주택은 의제를 받지 않은 것으로 보아 임대주택을 세대 주택 수에 넣고
 * 장기보유특별공제 표1로 계산한다 — 명부 없는 입력(종전 표2 43,901,000)도 명부 「장기임대」 행 입력(표1 111,166,000)과 같다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput, makeHouseInfo } from "../tax-engine/_helpers/mock-rates";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { handoff, withToday } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";
import { judgeAndRender } from "./_one-house-pr12a-judge-view";
import { toHouseVerdict } from "@/lib/tax-engine/transfer-tax-one-house-unit";
import { resolveLthdFilingKind } from "@/components/calc/results/transfer/filing-form-codes";

const rates = makeMockRates();
const GATE = "§89②에 따라 이 거주주택 특례를 적용하지 않습니다";

const rhe = {
  applyException: true,
  scenario: "A",
  rentalUnits: [
    {
      businessRegistrationDate: new Date("2018-06-01"), rentalRegistrationDate: new Date("2018-06-01"),
      rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "non-metro",
      isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 96,
      rentalAutoTermination: false, requirementsConfirmed: true,
    },
  ],
} as unknown as NonNullable<TransferTaxInput["rentalHousingException"]>;
const rheB = {
  ...rhe,
  scenario: "B",
  priorResidenceTransferDate: new Date("2016-08-25"),
  standardPriceAtAcquisition: 300_000_000, standardPriceAtPriorTransfer: 450_000_000, standardPriceAtTransfer: 800_000_000,
  postRegistrationResidenceMonths: 30,
} as unknown as NonNullable<TransferTaxInput["rentalHousingException"]>;
/** ⑳ 호별 요건 불충족 — 임대개시일 기준시가 9억 */
const rheUnmet = {
  ...rhe,
  rentalUnits: [{ ...(rhe.rentalUnits[0] as object), standardPriceAtRentalStart: 900_000_000 }],
} as unknown as NonNullable<TransferTaxInput["rentalHousingException"]>;
type Origin = "successor" | "original_house";
const right = (acq: string, origin: Origin = "successor", approval = "2012-06-01") => ({
  id: "r", type: "redevelopment_right" as const, acquisitionDate: new Date(acq), region: "capital" as const,
  memberOrigin: origin, managementDisposalApprovalDate: new Date(approval),
});
type EngineOpts = {
  price?: number; right?: string; origin?: Origin; approval?: string; rental?: boolean | "B" | "unmet"; roster?: boolean; count?: number;
};
/** 거주주택 2014-06-01 취득 · 거주 60개월 · 2024-06-01 양도 · 취득가 6억 */
const engine = (o: EngineOpts) => calculateTransferTax(inputOf(o), rates);
const inputOf = (o: EngineOpts): TransferTaxInput =>
    baseTransferInput({
      propertyType: "housing", transferPrice: o.price ?? 1_000_000_000, acquisitionPrice: 600_000_000,
      acquisitionDate: new Date("2014-06-01"), transferDate: new Date("2024-06-01"), residencePeriodMonths: 60,
      isOneHousehold: true, householdHousingCount: o.count ?? (o.roster ? 2 : 1), expenses: 0,
      ...(o.right ? { presaleRights: [right(o.right, o.origin, o.approval)] } : {}),
      ...(o.rental ? { rentalHousingException: o.rental === "B" ? rheB : o.rental === "unmet" ? rheUnmet : rhe } : {}),
      ...(o.roster
        ? {
            houses: [
              makeHouseInfo("selling", { acquisitionDate: new Date("2014-06-01") }),
              makeHouseInfo("rent1", { acquisitionDate: new Date("2016-01-01"), isLongTermRental: true }),
            ],
            sellingHouseId: "selling",
          }
        : {}),
    } as Partial<TransferTaxInput>);
const gateReasons = (r: ReturnType<typeof calculateTransferTax>) => r.rentalHousingExceptionDetail?.eligibility.gateFailReasons ?? [];

describe("N-01 엔진 — ⑳ 충족이어도 §89② 배제면 특례를 적용하지 않는다", () => {
  it("⑳ + 2019 입주권(3년 초과·예외 미선언) 10억 → 과세 표1 111,166,000(종전 0) · 명부 행 입력과 같다 · 게이트 사유 · §89² 고지", () => {
    expect(engine({ right: "2019-01-02" }).totalTax).toBe(43_901_000); // ⑳ 없는 1주택 + 권리 — 실제 1주택이라 표2(대조)
    const r = engine({ rental: true, right: "2019-01-02" });
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(111_166_000);
    expect(r.lthdTable2OneHouseAxis).toBe(false);
    expect(engine({ rental: true, roster: true, right: "2019-01-02" }).totalTax).toBe(111_166_000);
    expect(gateReasons(r).some((x) => x.includes("장기보유특별공제 표1"))).toBe(true);
    expect(r.rentalHousingExceptionDetail?.applied).toBe(false);
    expect(gateReasons(r).some((x) => x.includes(GATE))).toBe(true);
    expect((r.warnings ?? []).some((w) => w.includes("§89② 배제를 적용했습니다"))).toBe(true);
  });
  it("⑳ + 2019 입주권 15억 → 표1 291,951,000(종전 12,012,000) · 명부 행 입력과 같다", () => {
    expect(engine({ rental: true, right: "2019-01-02", price: 1_500_000_000 }).totalTax).toBe(291_951_000);
    expect(engine({ rental: true, roster: true, right: "2019-01-02", price: 1_500_000_000 }).totalTax).toBe(291_951_000);
  });
  it("⑳ + 입주권을 주택보다 먼저 취득(2013) → 과세 + 8011 사유", () => {
    const r = engine({ rental: true, right: "2013-01-02" });
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(111_166_000);
    expect((r.warnings ?? []).some((w) => w.includes("서면-2021-법규재산-8011"))).toBe(true);
  });
  it("양성 짝 — ⑳ + 3년 이내 입주권(2022) · ⑳ + 권리 없음 → 비과세 0원", () => {
    expect(engine({ rental: true, right: "2022-01-02" }).totalTax).toBe(0);
    expect(engine({ rental: true }).totalTax).toBe(0);
  });
  it("명부 「장기임대」 행 + 3년 이내 입주권 → 그 행을 뺀 입력으로 판정해 ⑳ 적용 비과세(2주택 + 권리로 읽지 않는다)", () => {
    const r = engine({ rental: true, roster: true, right: "2022-01-02" });
    expect(r.isExempt).toBe(true);
    expect(r.totalTax).toBe(0);
    expect(r.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(engine({ rental: true, roster: true }).rentalHousingExceptionDetail?.applied).toBe(true);
  });
  it("명부 「장기임대」 행 + 2019 입주권 → 과세 표1 111,166,000(종전 0원) + 그 행을 뺀 판정의 §89② 고지", () => {
    const r = engine({ rental: true, roster: true, right: "2019-01-02" });
    expect(r.isExempt).toBe(false);
    expect(r.totalTax).toBe(111_166_000);
    expect(gateReasons(r).some((x) => x.includes(GATE))).toBe(true);
    expect((r.warnings ?? []).some((w) => w.includes("년이 지나 주택을 양도했고") && w.includes("§89② 배제를 적용했습니다"))).toBe(true);
  });
  it("명부 없이 주택 수 2(임대주택을 센 입력) + 3년 이내 입주권 → 임대 호수를 뺀 입력으로 판정해 ⑳ 적용 비과세 · 3년 초과는 과세", () => {
    const within = engine({ rental: true, count: 2, right: "2022-01-02" });
    expect(within.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(within.totalTax).toBe(0);
    const over = engine({ rental: true, count: 2, right: "2019-01-02" });
    expect(over.isExempt).toBe(false);
    expect(gateReasons(over).some((x) => x.includes(GATE))).toBe(true);
  });
  it("⑳ 호별 요건 불충족 × 권리 — 게이트가 실제 불성립 사유를 덮지 않는다", () => {
    const r = engine({ rental: "unmet", right: "2022-01-02" });
    expect(r.isExempt).toBe(false);
    expect(r.rentalHousingExceptionDetail?.eligibility.failReasons.length).toBeGreaterThan(0);
    expect(gateReasons(r).some((x) => x.includes(GATE))).toBe(false);
  });
  it("시나리오 B + 2019 입주권 → 게이트 · 표1 111,166,000(Q-9) · B + 3년 이내 입주권 → 권리 없는 B와 같은 세액", () => {
    expect(engine({ rental: "B", right: "2019-01-02" }).totalTax).toBe(111_166_000);
    const noRight = engine({ rental: "B" });
    expect(noRight.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(engine({ rental: "B", right: "2022-01-02" }).totalTax).toBe(noRight.totalTax);
  });
  it("원조합원 입주권이 막으면 「⑳ 임대주택이 전환된 입주권이면 적용」 확인 필요 · 승계취득 입주권이면 내지 않는다", () => {
    const converted = engine({ rental: true, right: "2016-01-01", origin: "original_house", approval: "2023-06-01" });
    expect(converted.isExempt).toBe(false);
    expect((converted.warnings ?? []).some((w) => w.includes("서면-2015-법령해석재산-1821") && w.includes("확인 필요"))).toBe(true);
    const successor = engine({ rental: true, right: "2019-01-02" });
    expect((successor.warnings ?? []).some((w) => w.includes("서면-2015-법령해석재산-1821"))).toBe(false);
  });
});

describe("Q-9 — 표시·신고서·§98의2 축과 함께 양도한 부수토지 카드도 표1(사용자 결정 2026-12-23)", () => {
  const lthdFormulas = (r: ReturnType<typeof engine>) =>
    r.steps.filter((x) => x.label.includes("장기보유특별공제") || x.label.includes("기간분 장특")).map((x) => x.formula);
  it("명부 없음 입력의 장특 산식·신고서 장특 코드가 명부 행 입력과 같은 표1 — 표2 산식(×4%)·거주 기간분이 없다", () => {
    const a = engine({ rental: true, right: "2019-01-02" });
    const b = engine({ rental: true, roster: true, right: "2019-01-02" });
    expect(lthdFormulas(a)).toEqual(lthdFormulas(b));
    expect(lthdFormulas(a).join(" ")).not.toContain("×4%");
    expect(resolveLthdFilingKind(a)).toBe("general_table1");
    expect(resolveLthdFilingKind(a)).toBe(resolveLthdFilingKind(b));
  });
  it("명부 없이 주택 수 2 입력도 같은 세액 111,166,000", () => {
    expect(engine({ rental: true, count: 2, right: "2019-01-02" }).totalTax).toBe(111_166_000);
  });
  it("짝 주택이 게이트로 표1이면 부수토지 카드도 표1(30,000,000) · 표시 없는 짝은 종전 표2(90,000,000)", () => {
    const o: EngineOpts = { rental: true, right: "2019-01-02" };
    const v = toHouseVerdict(inputOf(o) as never, engine(o));
    expect(v.houseTable1ByRentalUnits).toBe(true);
    const card = (verdict: typeof v) =>
      calculateTransferTax(
        baseTransferInput({
          propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 150_000_000,
          acquisitionDate: new Date("2014-06-01"), transferDate: new Date("2024-06-01"), residencePeriodMonths: 60,
          isOneHousehold: true, householdHousingCount: 1, expenses: 0,
          oneHouseUnitRole: "appurtenant_land", appurtenantHouseVerdict: verdict,
        } as Partial<TransferTaxInput>),
        rates,
      );
    const blocked = card(v);
    expect(blocked.lthdTable2OneHouseAxis).toBe(false);
    expect(blocked.longTermHoldingDeduction).toBe(30_000_000);
    expect(card({ ...v, houseTable1ByRentalUnits: false }).longTermHoldingDeduction).toBe(90_000_000);
  });
  it("3년 이내(⑳ 적용) 짝 주택은 표시가 서지 않는다", () => {
    const o: EngineOpts = { rental: true, right: "2022-01-02" };
    expect(toHouseVerdict(inputOf(o) as never, engine(o)).houseTable1ByRentalUnits).toBe(false);
  });
});

/** 판정 메뉴 폼 → ⑧ → ④ → route · 넘긴 계산기 — `menu-roster-rental-155-20-met.anchor.test.tsx`의 ⑳ 입력 모양 */
const mk = (rightAcq: string, origin: Origin = "successor"): RulingCase =>
  ({
    id: "n01", docNo: "", docDate: "", basis: "era", today: "2024-06-02", summary: "",
    form: {
      isOneHousehold: true,
      transferDate: "2024-06-01",
      contractTotalPrice: "1000000000",
      houses: [],
      presaleRights: [
        { id: "p1", type: "redevelopment_right", acquisitionDate: rightAcq, region: "capital", memberOrigin: origin, managementDisposalApprovalDate: origin === "original_house" ? "2023-06-01" : "2012-06-01" },
      ],
      asset: {
        assetKind: "housing",
        acquisitionDate: "2008-01-01",
        fixedAcquisitionPrice: "500000000",
        addressJibun: "서울특별시 종로구 청운동 1",
        residenceInputMode: "direct",
        residencePeriodMonthsAsset: "60",
        rentalHousingException: {
          applyException: true,
          scenario: "A",
          rentalUnits: [
            {
              unitId: "b", businessRegistrationDate: "2023-02-01", rentalRegistrationDate: "2023-02-01", rentalRegisteredDate: "2023-02-01",
              rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
              standardPriceAtRentalStart: "250000000", acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true,
              hasMinimum2Units: true, rentalMonths: "16", requirementsConfirmed: true,
            },
          ],
          priorRentalExemptionHistory: "none",
        },
      },
    },
  }) as never;

async function both(c: RulingCase) {
  const v = await judgeAndRender(c);
  expect(v.status).toBe(200);
  expect(v.issues.filter((x: string) => x.startsWith("error"))).toEqual([]);
  let r: Awaited<ReturnType<typeof runCalc>> | undefined;
  await withToday(c.today, async () => {
    r = await runCalc(handoff(buildCaseForm(c)));
  });
  expect(r!.status).toBe(200);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const undetermined = ((v.j as any).undetermined ?? []) as { id: string; reason: string }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const passed = (v.data as any).rentalHousingException?.passed as boolean;
  return { menuExempt: v.isExempt, passed, undetermined, calc: r! };
}

describe("N-01 판정 메뉴 ↔ 넘긴 계산기 — 같은 결론", () => {
  it("⑳ 충족 + 2019 승계 입주권 → 판정 메뉴 과세 · 계산기 과세(종전 0원)", async () => {
    const o = await both(mk("2019-01-02"));
    expect(o.passed).toBe(true);
    expect(o.menuExempt).toBe(false);
    expect(o.calc.isExempt).toBe(false);
    expect(o.calc.totalTax).toBeGreaterThan(0);
  });
  it("원조합원 입주권(⑳ 임대주택 전환일 수 있음) → 둘 다 과세 + 같은 확인 필요 문장(판정 메뉴 판정 보류 · 계산기 경고)", async () => {
    const o = await both(mk("2016-01-01", "original_house"));
    expect(o.passed).toBe(true);
    expect(o.menuExempt).toBe(false);
    const note = o.undetermined.find((u) => u.id === "155-20-converted-rental-right-unconfirmed")?.reason;
    expect(note).toContain("서면-2015-법령해석재산-1821");
    expect(o.calc.isExempt).toBe(false);
    expect(o.calc.warnings ?? []).toContain(note);
  });
  it("양성 짝 — ⑳ 충족 + 3년 이내(2022) 입주권 → 둘 다 비과세", async () => {
    const o = await both(mk("2022-01-02"));
    expect(o.menuExempt).toBe(true);
    expect(o.calc.isExempt).toBe(true);
    expect(o.calc.totalTax).toBe(0);
  });
});
