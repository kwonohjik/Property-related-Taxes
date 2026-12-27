/**
 * anchor — 다주택 중과 판정 메뉴 → 계산기 핸드오프 parity 격자 (MHS2612-MS-69 · 계획 P-05 §5.6).
 *
 * 두 경로를 같은 폼으로 돌려 중과 판정 결론이 같은지 셀마다 본다.
 * - 메뉴: 폼 → ⑧ → ④ `buildMultiHouseSurchargeApiBody` → route(⑫⑭) → `headline.result` (`runSurchargeJudgment`)
 * - 계산기: 같은 폼 → 핸드오프 `toTransferFormPatch` → 계산기 ④ → transfer route(⑫⑭) → `multiHouseSurchargeEvaluation` (`handoff` + `runCalc`)
 * 비교 칸: surchargeType · effectiveHouseCount · isSurchargeSuspended · exclusionReasons[].type · rateSurchargeStatutoryExcluded.
 * 기존 MH-P2(`multi-house-surcharge-judgment-route.anchor.test.ts`)는 핸드오프를 거치지 않는 `buildJudgmentEngineInput` 직접 호출이다.
 *
 * 격자: 0061 S0~S7 · MS-12 a-1~a-3(= K1~K3) · c-1~c-3 · MS-18 A1·A3 · SR1225-10 CS-*(카드만 × 양도 주택 자신의 사실), 그리고 KNOWN_DIVERGENT(이월과세).
 * 격자 안 셀의 갈림은 실패다 — 고치는 곳은 이 파일이 아니다. KNOWN_DIVERGENT 밖의 새 갈림도 실패한다.
 *
 * 절대값 짝 단언: 메뉴와 계산기가 같은 carved 입력으로 같은 `assembleSurchargeHouseSet`을 부르므로 메뉴↔계산기 비교만으로는
 * R3(0061 carveout 카드 행)를 되돌려도 양쪽이 함께 바뀌어 통과한다 — 그래서 카드만 ↔ 명부 행(S1=S2 · S3=S4 · S5=S6)과 절대값을 따로 단언한다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm } from "./one-house-rulings/harness";
import type { RulingCase } from "./one-house-rulings/harness";
import { handoff } from "./one-house-pr6b/_helpers";
import { runCalc } from "./one-house-pr6b/_helpers";
import { runSurchargeJudgment } from "./one-house-pr6b/_helpers";
import { withToday } from "./one-house-pr6b/_helpers";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const EUNPYEONG = "1171010100";
const SIM = { acquisitionPrice: 500_000_000, expenses: 0 };
type Any = Record<string, unknown>;

function mkForm(top: Any, asset: Any, houses: Any[]): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "ms69", docNo: "", docDate: "", basis: "current", today: "2026-12-08", summary: "", bucket: "match",
    form: { contractTotalPrice: "1500000000", isOneHousehold: true, ...top, asset: { assetKind: "housing", ...asset }, houses },
  } as unknown as RulingCase);
}

// ─── 시료 빌더 ────────────────────────────────────────────────────────────────
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
/** ⑳ 카드 임대 호 — 장기일반 매입. `is918`이면 2018.9.13. 이후 취득 등 §167의3①2호 비해당 사실(918 카드). */
const cardUnit = (id: string, td: string, reg: string, code: string, is918: boolean) => ({
  unitId: id, businessRegistrationDate: reg, rentalRegistrationDate: reg, rentalRegisteredDate: reg,
  rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro", regionCode: code,
  standardPriceAtRentalStart: "250000000", acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true, hasMinimum2Units: false,
  rentalMonths: String(monthsBetween(reg, td)), requirementsConfirmed: true, isExcluded918Rule: is918, hasContractDepositProof: false,
});
const rheOf = (units: unknown[]) => ({ applyException: true, scenario: "A", rentalUnits: units });
const gangnamAsset = (units: unknown[], acq = "2015-01-01") => ({
  acquisitionDate: acq, regionCode: GANGNAM, standardPriceAtTransfer: "1000000000", residenceInputMode: "direct",
  residencePeriodMonthsAsset: "60", rentalHousingException: rheOf(units),
});
/** MS-12 a — 카드 918 2호 · 명부 없음. K1~K3와 같은 시료다(메뉴 모양 = 계산기 핸드오프 모양). */
const a918 = (td: string) =>
  mkForm({ transferDate: td }, gangnamAsset([cardUnit("u1", td, "2019-03-01", SEOCHO, true), cardUnit("u2", td, "2019-03-01", EUNPYEONG, true)]), []);
/** MS-12 c — 카드 1호(2018-03-01 가목 · 비918) · 명부 없음. */
const c1 = (td: string) => mkForm({ transferDate: td }, gangnamAsset([cardUnit("r", td, "2018-03-01", EUNPYEONG, false)]), []);
/** MS-18 — 같은 두 호를 명부에 「장기임대」로도 표시(⑧ 경고만). */
const rosterRental = (id: string, code: string) => ({
  id, region: "capital", regionCode: code, officialPrice: "300000000", acquisitionDate: "2019-02-01", acquisitionOrigin: "general", isLongTermRental: true,
  rentalType: "A", rentalStartOfficialPrice: "300000000", // SR1225-12 — 유형 필수(결과 불변 유형)
});
const a18 = (td: string, acq: string) =>
  mkForm({ transferDate: td }, gangnamAsset([cardUnit("u1", td, "2019-03-01", SEOCHO, true), cardUnit("u2", td, "2019-03-01", EUNPYEONG, true)], acq), [
    rosterRental("r1", SEOCHO), rosterRental("r2", EUNPYEONG),
  ]);

/** 강남 양도 + 서초 보유 2주택(명부 일반 행 1) — ⑳ 없음. 양도일만 바꾼다. */
const twoHouse = (td: string) =>
  mkForm({ transferDate: td }, { acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "1000000000", residenceInputMode: "direct", residencePeriodMonthsAsset: "60" }, [
    { id: "sc", region: "capital", regionCode: SEOCHO, officialPrice: "500000000", acquisitionDate: "2015-01-01", acquisitionOrigin: "general" },
  ]);

/** SR1225-10 — 카드 1호(918 — 2호 비해당) · 명부 없음 · 거주 0개월(⑳ 불성립) × 양도 주택 자신의 사실 */
const cardOnly = (top: Any, asset: Any = {}, td = "2026-07-01") =>
  mkForm({ transferDate: td, ...top }, { ...gangnamAsset([cardUnit("u1", td, "2019-03-01", SEOCHO, true)]), residencePeriodMonthsAsset: "0", ...asset }, []);

// 0061 — 동거봉양 합가 2023-06-28 · 상대 쪽 서초 주택(a) + 임대 1호. 카드만(명부에 a만) / 명부 행(명부에 임대 b도 「장기임대」로 표시 · 카드는 그대로 — 계획 §5.3 p05-12와 같다).
const cardOf0061 = (td: string) => ({
  unitId: "c", businessRegistrationDate: "2019-09-26", rentalRegistrationDate: "2019-09-26", rentalRegisteredDate: "2019-09-26",
  rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
  standardPriceAtRentalStart: "300000000", acquisitionOfficialPrice: "300000000", isNationalSizeHousing: true, hasMinimum2Units: true,
  rentalMonths: String(monthsBetween("2019-09", td)), requirementsConfirmed: true, mergeOrigin: "counterpart_side",
});
const PARENT = { id: "a", region: "capital", regionCode: SEOCHO, officialPrice: "400000000", acquisitionDate: "2018-09-27", mergeOrigin: "counterpart_side" };
const RENTAL_ROW = { ...PARENT, id: "b", officialPrice: "300000000", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "300000000" };
function s0061(o: { transfer?: string; merge?: string; acq?: string; res?: string; roster?: boolean; undeclared?: boolean }): OneHouseJudgmentFormData {
  const td = o.transfer ?? "2026-06-01";
  const asset: Any = {
    acquisitionDate: o.acq ?? "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000", residenceInputMode: "direct",
    residencePeriodMonthsAsset: o.res ?? "0",
    rentalHousingException: o.undeclared
      ? { applyException: false }
      : { applyException: true, scenario: "A", priorRentalExemptionHistory: "none", counterpartHouseResidedTwoYears: "yes", rentalUnits: [cardOf0061(td)] },
  };
  return mkForm(
    { transferDate: td, parentalCareMergeDate: o.merge ?? "2023-06-28", parentalCareParentAge: "over_60", isFirstTransferredInMerge: true },
    asset,
    o.roster ? [PARENT, RENTAL_ROW] : [PARENT],
  );
}

// ─── 두 경로 ─────────────────────────────────────────────────────────────────
interface Facts {
  surchargeType: string;
  effectiveHouseCount: number;
  isSurchargeSuspended: boolean;
  exclusionTypes: string[];
  rateSurchargeStatutoryExcluded: boolean;
}
const factsOf = (r: Any | undefined): Facts => ({
  surchargeType: r?.surchargeType as string,
  effectiveHouseCount: r?.effectiveHouseCount as number,
  isSurchargeSuspended: r?.isSurchargeSuspended === true,
  exclusionTypes: ((r?.exclusionReasons ?? []) as { type: string }[]).map((e) => e.type),
  rateSurchargeStatutoryExcluded: r?.rateSurchargeStatutoryExcluded === true,
});

/** 계산기 전용 칸 — 취득가액 5억(메뉴 simulation과 같은 값). 중과 판정과 무관한 중립 칸이다. */
function neutral(t: TransferFormData): TransferFormData {
  return {
    ...t,
    assets: t.assets.map((a, i) => (i === 0 ? { ...a, acquisitionCause: "purchase", fixedAcquisitionPrice: "500000000", expenses: "0" } : a)),
  } as TransferFormData;
}

interface Pair {
  menu: Facts;
  calc: Facts;
  menuData: Any;
  calcResult: Any;
}
/** `calcForm`이 없으면 핸드오프 + 중립 칸(취득가액 5억). 있으면 그 폼 그대로(증여 취득 등 취득 칸을 건드리면 안 되는 시료). */
async function runPair(f: OneHouseJudgmentFormData, calcForm?: TransferFormData): Promise<Pair> {
  const td = String((f as unknown as Any).transferDate);
  return withToday("2026-12-08", async () => {
    const m = await runSurchargeJudgment(f, SIM);
    expect(m.status, JSON.stringify(m.data)).toBe(200);
    // 화면에서 도달 가능한 경로인지 — 메뉴 ⑧ 오류와 계산기 ⑧ 이슈(소재지 지번은 판정과 무관)가 없어야 한다(MS-69 · 막힌 셀 parity 방지)
    expect(m.ve.filter((v) => v.startsWith("error")), `메뉴 ⑧ ${td}`).toEqual([]);
    const k = await runCalc(calcForm ?? neutral(handoff(f)));
    expect(k.status, `계산기 비-200(${td}): ${JSON.stringify(k.result)}`).toBe(200);
    expect(k.issues.filter((i) => !i.includes("[addressJibun]")), `계산기 ⑧ ${td}`).toEqual([]);
    return {
      menu: factsOf(m.data.headline.result),
      calc: factsOf(k.result.multiHouseSurchargeEvaluation),
      menuData: m.data,
      calcResult: k.result,
    };
  });
}

// ─── 격자 ────────────────────────────────────────────────────────────────────
interface Cell {
  id: string;
  mk: () => OneHouseJudgmentFormData;
  /** 절대값 — 메뉴·계산기 둘 다 이 값이다(격자 셀은 갈리지 않는다). */
  want: { effectiveHouseCount: number; surchargeType: string; exclusionTypes: string[]; suspended?: boolean; rateStatutory?: boolean };
}
const CELLS: Cell[] = [
  // 0061 합가 × ⑳ 상대 쪽 카드 (MS-03 · MS-19) — 카드만 / 명부 행
  { id: "S0", mk: () => s0061({ undeclared: true }), want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["parental_care_merge"] } },
  { id: "S1", mk: () => s0061({}), want: { effectiveHouseCount: 3, surchargeType: "none", exclusionTypes: ["parental_care_merge"] } },
  { id: "S2", mk: () => s0061({ roster: true }), want: { effectiveHouseCount: 3, surchargeType: "none", exclusionTypes: ["parental_care_merge"] } },
  { id: "S3", mk: () => s0061({ acq: "2019-08-08" }), want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] } },
  { id: "S4", mk: () => s0061({ acq: "2019-08-08", roster: true }), want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] } },
  {
    id: "S5",
    mk: () => s0061({ acq: "2019-08-08", transfer: "2021-09-01", merge: "2020-06-28" }),
    want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] },
  },
  {
    id: "S6",
    mk: () => s0061({ acq: "2019-08-08", transfer: "2021-09-01", merge: "2020-06-28", roster: true }),
    want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] },
  },
  { id: "S7", mk: () => s0061({ res: "24" }), want: { effectiveHouseCount: 3, surchargeType: "none", exclusionTypes: ["parental_care_merge"] } },
  // MS-12 a(= K1~K3) — 카드 918 2호 · 명부 없음 · ① 열기 × 양도 시기
  { id: "a-1(K1)", mk: () => a918("2020-08-03"), want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] } },
  { id: "a-2(K2)", mk: () => a918("2021-06-01"), want: { effectiveHouseCount: 3, surchargeType: "none", exclusionTypes: ["long_term_rental_residence"] } },
  { id: "a-3(K3)", mk: () => a918("2026-07-01"), want: { effectiveHouseCount: 3, surchargeType: "none", exclusionTypes: ["long_term_rental_residence"] } },
  // MS-12 c — 카드 1호
  { id: "c-1", mk: () => c1("2020-08-03"), want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["only_general_two_house"] } },
  { id: "c-2", mk: () => c1("2021-06-01"), want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["long_term_rental_residence"] } },
  { id: "c-3", mk: () => c1("2026-07-01"), want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["long_term_rental_residence"] } },
  // MS-18 A1·A3 — 3주택 이상 중과 / 위기 취득(세율만 빠짐)
  { id: "A1", mk: () => a18("2020-08-03", "2015-01-01"), want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [] } },
  { id: "A3", mk: () => a18("2020-08-03", "2010-06-01"), want: { effectiveHouseCount: 3, surchargeType: "multi_house_3plus", exclusionTypes: [], rateStatutory: true } },
  // SR1225-10 카드만 × 양도 주택 자신의 배제 사실 — 종전 계산기는 양도 주택 행을 싣지 않아 메뉴만 배제했다(경과조치 · 9호 단서는 메뉴도 묻지 않았다)
  { id: "CS-0", mk: () => cardOnly({}), want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [] } },
  {
    id: "CS-어린이집",
    mk: () => cardOnly({ sellingHouseExclusion: { isDayCareCenter: true, dayCareOperationYears: "6", dayCareInUse: true } }),
    want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["daycare_center_5years"] },
  },
  {
    id: "CS-저당권",
    mk: () => cardOnly({ sellingHouseExclusion: { isMortgageExecution: true } }, { acquisitionDate: "2024-01-05" }),
    want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["mortgage_execution_3years"] },
  },
  {
    id: "CS-경과조치",
    mk: () => cardOnly({ gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true } }),
    want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [], suspended: true },
  },
  {
    id: "CS-9호 단서",
    mk: () => cardOnly({ sellingHouseExclusion: { redevelopmentZoneAnswer: "yes" } }, { standardPriceAtTransfer: "90000000" }),
    want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [] },
  },
  {
    id: "CS-11호",
    mk: () => cardOnly({ sellingHouseExclusion: { saleDepositReceived: true, saleContractDate: "2017-08-01" } }, {}, "2021-06-01"),
    want: { effectiveHouseCount: 2, surchargeType: "none", exclusionTypes: ["pre_designation_contract"] },
  },
  {
    id: "CS-상가 출자",
    mk: () => cardOnly({}, { acquisitionDate: "2010-06-01", sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2008-01-01" }),
    want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [], rateStatutory: false },
  },
  {
    id: "CS-원조합원 기존주택",
    mk: () =>
      cardOnly({}, { acquisitionDate: "2025-03-01", sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2005-01-01" }, "2026-04-01"),
    want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [], suspended: true },
  },
  // 한시 유예 — isSurchargeSuspended 비교 칸의 양성 셀(2주택 · 2023-06-01 · ⑳ 없음)
  { id: "G1", mk: () => twoHouse("2023-06-01"), want: { effectiveHouseCount: 2, surchargeType: "multi_house_2", exclusionTypes: [], suspended: true } },
];

// 순서 의존 — 아래 값·짝 describe는 첫 describe(격자)와 KNOWN_DIVERGENT의 it이 채운 pairs/diverged를 읽는다. `-t`로 일부만 돌리면 pairOf가 undefined가 된다(vitest 기본 순차 실행에서만 유효).
const pairs = new Map<string, Pair>();
const pairOf = (id: string) => pairs.get(id)!;
const simOf = (p: Pair) => (p.menuData.simulation as { status: string; withSurcharge: Any }).withSurcharge;

describe("핸드오프 parity 격자 — 메뉴 headline = 계산기 multiHouseSurchargeEvaluation (MHS2612-MS-69)", () => {
  for (const c of CELLS) {
    it(`[${c.id}] 메뉴 = 계산기 · 절대값`, async () => {
      const p = await runPair(c.mk());
      pairs.set(c.id, p);
      expect(p.calc, `메뉴 ${JSON.stringify(p.menu)}`).toEqual(p.menu);
      expect(p.menu).toMatchObject({
        effectiveHouseCount: c.want.effectiveHouseCount,
        surchargeType: c.want.surchargeType,
        exclusionTypes: c.want.exclusionTypes,
        isSurchargeSuspended: c.want.suspended ?? false,
        rateSurchargeStatutoryExcluded: c.want.rateStatutory ?? false,
      });
    });
  }
});

/** 합계 — 같은 시료의 메뉴 ⑤ 시뮬레이션(중과 적용 쪽) 총세액 = 계산기 총세액. 절대값은 계획 §5.2~5.4 실측이다. */
const TOTAL: Record<string, number> = {
  S1: 42_229_000, S2: 42_229_000, S3: 750_486_000, S4: 750_486_000, S5: 751_080_000, S6: 751_080_000, S7: 22_093_500,
  "a-1(K1)": 234_410_000, "a-2(K2)": 71_247_000, "a-3(K3)": 14_124_000, "c-3": 14_124_000, "c-1": 77_935_000, A1: 234_410_000, A3: 146_960_000,
};

describe("격자 값 — ⑤ 시뮬레이션 ↔ 계산기 · 메뉴 §5.4 불변식 (MHS2612-MS-69)", () => {
  it("모든 셀 — 시뮬레이션 장특·총세액이 계산기와 같다", () => {
    for (const c of CELLS) {
      const sim = simOf(pairOf(c.id));
      const r = pairOf(c.id).calcResult;
      expect(sim.longTermHoldingDeduction, `${c.id} 장특`).toBe(r.longTermHoldingDeduction);
      expect(sim.totalTax, `${c.id} 총세액`).toBe(r.totalTax);
    }
  });
  it("모든 셀 불변식 — 세율 영향 카드가 장특 배제면 시뮬레이션 장특 0 · 가산세율 유무가 시뮬레이션과 같다", () => {
    for (const c of CELLS) {
      const ri = pairOf(c.id).menuData.rateImpact as Any;
      const sim = simOf(pairOf(c.id));
      if (ri?.lthdExcluded === true) expect(sim.longTermHoldingDeduction, `${c.id} 장특`).toBe(0);
      expect(ri?.addonRate === null, `${c.id} 가산세율`).toBe(sim.surchargeRate === null);
    }
  });
  it("장특 배제 셀은 불변식이 비어 있지 않다(양성 짝) — S3~S6 · a-1 · A1 · A3", () => {
    for (const id of ["S3", "S4", "S5", "S6", "a-1(K1)", "A1", "A3"]) expect((pairOf(id).menuData.rateImpact as Any).lthdExcluded, id).toBe(true);
    for (const id of ["S1", "a-2(K2)", "c-1"]) expect((pairOf(id).menuData.rateImpact as Any).lthdExcluded, id).toBe(false);
  });
  it.each(Object.entries(TOTAL))("[%s] 총세액 절대값", (id, total) => {
    expect(pairOf(id).calcResult.totalTax).toBe(total);
  });
});

describe("카드만 ↔ 명부 행 짝 — 절대값 (메뉴·계산기 · MHS2612-MS-69 — MS-19 R3 뮤턴트 감지)", () => {
  const eq = (a: string, b: string) => {
    for (const side of ["menu", "calc"] as const) {
      expect([pairOf(a)[side].effectiveHouseCount, pairOf(a)[side].surchargeType], `${a}=${b} ${side}`).toEqual([
        pairOf(b)[side].effectiveHouseCount,
        pairOf(b)[side].surchargeType,
      ]);
    }
  };
  it("S1 = S2 · S3 = S4 · S5 = S6", () => {
    eq("S1", "S2");
    eq("S3", "S4");
    eq("S5", "S6");
  });
  it("S3·S5 절대값 — 3 / multi_house_3plus (카드 행을 되돌리면 양쪽이 함께 2 / multi_house_2가 되어 메뉴↔계산기 비교로는 안 잡힌다)", () => {
    for (const id of ["S3", "S5"]) {
      expect(pairOf(id).calc, id).toMatchObject({ effectiveHouseCount: 3, surchargeType: "multi_house_3plus" });
      expect(pairOf(id).menu, id).toMatchObject({ effectiveHouseCount: 3, surchargeType: "multi_house_3plus" });
    }
    expect(pairOf("S1").calc).toMatchObject({ effectiveHouseCount: 3, exclusionTypes: ["parental_care_merge"] });
  });
});

// ─── KNOWN_DIVERGENT — 이월과세 증여 주택 (MS-02 소관 갈림 · P-03-e) ──────────────────────────
// MHS2612-MS-69 — MS-02 소관 갈림(P-03-e). 이 마커는 격자 슬롯용이다: MS-02 완료 판정은 P-03-e 자체 anchor(`multi-house-surcharge-holding-start.anchor.test.ts` M02-*)로만 한다.
// 판정 메뉴는 증여 취득 주택의 보유기간을 증여일부터 센다(이월과세 비교 입력이 없다). 계산기는 이월과세 A/B 채택에 따라 증여자 취득일부터 셀 수 있다.
// P-03-e는 결론을 바꾸지 않고 확인 필요만 단다 — 그래서 갈림 셀마다 메뉴 `narrative.checks`가 그 문장을 싣는지(S-10)를 단언한다.
const CARRYOVER_CHECK = "증여자 취득일부터 세어 결론이 달라집니다";
const SC = { id: "sc", regionCode: SEOCHO, officialPrice: "900000000", acquisitionDate: "2015-01-01", acquisitionOrigin: "general" };
const giftForm = (assetOver: Any = {}, top: Any = {}) =>
  mkForm(
    { transferDate: "2026-03-01", ...top },
    {
      acquisitionDate: "2025-06-01", regionCode: GANGNAM, acquisitionCause: "gift", donorAcquisitionDate: "2000-06-01", giftDonorRelation: "lineal",
      giftSameHousehold: "no", standardPriceAtTransfer: "1000000000", ...assetOver,
    },
    [SC],
  );
/** 증여 폼 핸드오프 + 이월과세 비교용 가액 칸(증여 취득 칸은 건드리지 않는다). */
const giftHandoff = (f: OneHouseJudgmentFormData, co: Record<string, string>): TransferFormData => {
  const merged = { ...createDefaultTransferFormData(), ...toTransferFormPatch(f, undefined, undefined, "surcharge") } as TransferFormData;
  merged.assets[0] = { ...merged.assets[0], carryover: { ...merged.assets[0].carryover, ...co } } as never;
  return merged;
};
const A_ADOPTED = { donorAcquisitionPrice: "100,000,000", giftDateValuation: "1,000,000,000", giftTaxAmount: "0" };
const B_ADOPTED = { donorAcquisitionPrice: "1,400,000,000", giftDateValuation: "1,450,000,000", giftTaxAmount: "0" };

interface GiftCell { id: string; f: () => OneHouseJudgmentFormData; co: Record<string, string>; checks: boolean; adopted: "A" | "B" }
const GIFT_CELLS: GiftCell[] = [
  // 「창 경계」 실측: 2년 경계(증여 2024-02-29·03-01·03-02 · 양도 2026-03-01 · A 채택)는 메뉴·계산기 모두 유예=true로 같았고 확인 필요 0건 — 갈림 목록이 바뀌지 않아 셀로 두지 않는다. GW(2023-06-01)는 2년 기준에서 9개월 떨어진 창 밖 대조군이다.
  // 한시 유예 반사실 — A 채택이면 계산기는 유예(갈림) · B 채택이면 중과(같음, 확인 필요는 붙는다) · 증여일부터도 2년 이상이면 확인 필요 없음
  { id: "GA 직계존속 A 채택 · 2026-03-01", f: () => giftForm(), co: A_ADOPTED, checks: true, adopted: "A" },
  { id: "GB 직계존속 B 채택 · 2026-03-01", f: () => giftForm(), co: B_ADOPTED, checks: true, adopted: "B" },
  { id: "GW 증여 2023-06-01 창 밖 · A 채택", f: () => giftForm({ acquisitionDate: "2023-06-01" }), co: A_ADOPTED, checks: false, adopted: "A" },
  // 구 12호(2020.6.30.까지 10년 보유 중과 배제) 반사실
  {
    id: "G12 배우자 12호 · A 채택 · 2020-03-01",
    f: () => giftForm({ acquisitionDate: "2019-01-01", donorAcquisitionDate: "2005-01-01", giftDonorRelation: "spouse" }, { transferDate: "2020-03-01" }),
    co: A_ADOPTED,
    checks: true,
    adopted: "A",
  },
];
/** 실제로 갈리는 것으로 측정된 셀 — 이 집합이 실제 갈림 집합과 같은지도 단언한다. */
const KNOWN_DIVERGENT: string[] = ["GA 직계존속 A 채택 · 2026-03-01", "G12 배우자 12호 · A 채택 · 2020-03-01"];
const diverged: string[] = [];

describe("KNOWN_DIVERGENT — 이월과세 증여 주택: 갈림 = 확인 필요가 붙은 셀 (MHS2612-MS-69 · MS-02 소관 갈림(P-03-e))", () => {
  for (const g of GIFT_CELLS) {
    it(`[${g.id}]`, async () => {
      const f = g.f();
      const p = await runPair(f, giftHandoff(f, g.co));
      // 채택 시나리오 라벨 — 시료 사실이 바뀌어 채택이 뒤집히면 셀 이름이 거짓이 된다
      expect((p.calcResult.carryoverTaxationDetail as Any | undefined)?.adoptedScenario, `${g.id} 채택`).toBe(g.adopted);
      const same = JSON.stringify(p.menu) === JSON.stringify(p.calc);
      if (!same) diverged.push(g.id);
      if (!KNOWN_DIVERGENT.includes(g.id)) expect(p.calc, `메뉴 ${JSON.stringify(p.menu)}`).toEqual(p.menu);
      const checks = ((p.menuData.headline as Any).narrative as { checks: string[] }).checks.filter((c) => c.includes(CARRYOVER_CHECK));
      expect(checks.length, `${g.id} 확인 필요`).toBe(g.checks ? 1 : 0);
      // 갈림 방향 — 메뉴는 중과 그대로(결론 불변), 계산기는 이월과세로 증여자 취득일부터 센 결론
      if (g.id.startsWith("GA")) expect([p.menu.isSurchargeSuspended, p.calc.isSurchargeSuspended]).toEqual([false, true]);
      if (g.id.startsWith("G12")) expect([p.menu.surchargeType, p.calc.surchargeType]).toEqual(["multi_house_2", "none"]);
    });
  }
  it("알려진 갈림 목록이 실제 갈림과 같다", () => {
    expect([...diverged].sort()).toEqual([...KNOWN_DIVERGENT].sort());
  });
});
